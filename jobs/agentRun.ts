import { logger, task } from "@trigger.dev/sdk";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { CaptionStyle, DEFAULT_CAPTION_STYLE, editDuration } from "../lib/editList";
import { estimateUsd } from "../lib/costs";
import { extractAudio, makeProxy, probe } from "../lib/media";
import { planEdit } from "../lib/plan";
import { downloadToFile, keys, presignGet, uploadFile } from "../lib/r2";
import { renderEditList } from "../lib/render/renderEditList";
import { supabaseAdmin } from "../lib/supabase/admin";
import { buildEditList } from "../lib/timeline";
import { transcribe, type Transcript, type TranscriptWord } from "../lib/transcribe";
import type { AgentStatus, Json } from "../lib/db.types";

export type AgentRunPayload = { agentId: string };


/**
 * One agent run = one job: footage in, rendered version out.
 * Every edit goes through here on the queue; the web app never blocks on it.
 * Runs are keyed by user (concurrencyKey) so each user gets their own lane.
 */
export const agentRun = task({
  id: "agent-run",
  machine: "large-1x",
  maxDuration: 60 * 60,
  concurrency: { perKey: Number(process.env.AGENT_CONCURRENCY_PER_USER ?? 3) },
  retry: { maxAttempts: 2 },
  run: async (payload: AgentRunPayload, { ctx }) => {
    const db = supabaseAdmin();
    const { agentId } = payload;

    const setStatus = async (status: AgentStatus, detail: string | null = null) => {
      await db.from("agents").update({ status, status_detail: detail, error: null }).eq("id", agentId);
    };

    const { data: agent, error: agentErr } = await db.from("agents").select("*").eq("id", agentId).single();
    if (agentErr || !agent) throw new Error(`Agent ${agentId} not found`);
    const userId: string = agent.user_id;
    await db.from("agents").update({ run_id: ctx.run.id }).eq("id", agentId);

    const { data: profile } = await db.from("profiles").select("*").eq("id", userId).single();
    const captionStyle = CaptionStyle.safeParse(profile?.caption_style).success
      ? CaptionStyle.parse(profile?.caption_style)
      : DEFAULT_CAPTION_STYLE;
    const savedStyleRules = Array.isArray(profile?.saved_style_rules)
      ? profile.saved_style_rules.filter((r): r is string => typeof r === "string")
      : [];

    const sourceId: string | undefined = agent.source_asset_ids?.[0];
    if (!sourceId) throw new Error("This agent has no footage attached.");
    const { data: asset } = await db.from("assets").select("*").eq("id", sourceId).single();
    if (!asset) throw new Error("The uploaded footage could not be found.");

    const work = await mkdtemp(path.join(tmpdir(), `agent-${agentId}-`));
    try {
      // 1. Pull footage, normalize to a 9:16 proxy (cached on the asset).
      await setStatus("transcribing", "Preparing footage");
      let proxyKey: string | null = asset.proxy_r2_key;
      let duration = Number(asset.duration ?? 0);
      let original: string | null = null;
      const getOriginal = async () => {
        if (!original) {
          original = path.join(work, "original" + path.extname(asset.r2_key || ".mp4"));
          await downloadToFile(asset.r2_key, original);
        }
        return original;
      };

      if (!proxyKey) {
        const src = await getOriginal();
        const info = await probe(src);
        if (!info.hasVideo) throw new Error("That file has no video track.");
        if (!info.hasAudio) throw new Error("That video has no audio, so there is no speech to edit around.");
        duration = info.duration;
        const proxyPath = path.join(work, "proxy.mp4");
        await makeProxy(src, proxyPath);
        proxyKey = keys.proxy(userId, asset.id);
        await uploadFile(proxyKey, proxyPath, "video/mp4");
        await db
          .from("assets")
          .update({ proxy_r2_key: proxyKey, duration, width: info.width, height: info.height, status: "ready" })
          .eq("id", asset.id);
      }

      // 2. Transcribe with word timestamps (cached per source file).
      let transcript: Transcript;
      let transcriptionSeconds = 0;
      const { data: cached } = await db.from("transcripts").select("*").eq("asset_id", asset.id).maybeSingle();
      if (cached) {
        transcript = {
          language: cached.language,
          words: cached.words as unknown as TranscriptWord[],
          events: cached.events as unknown as Transcript["events"],
          durationSeconds: duration,
        };
      } else {
        await setStatus("transcribing", "Transcribing speech");
        const audioPath = path.join(work, "audio.mp3");
        await extractAudio(await getOriginal(), audioPath);
        transcript = await transcribe(audioPath, duration);
        transcriptionSeconds = duration;
        await db.from("transcripts").insert({
          user_id: userId,
          asset_id: asset.id,
          language: transcript.language,
          words: transcript.words as unknown as Json,
          events: transcript.events as unknown as Json,
        });
      }
      logger.info("transcript", { words: transcript.words.length, cached: Boolean(cached) });

      // 3. Claude plans the edit; code turns the plan into an exact edit list.
      await setStatus("planning", "Planning the edit");
      const { plan, usage } = await planEdit({ transcript, captionStyle, savedStyleRules, userNote: agent.note });

      const { data: last } = await db
        .from("versions")
        .select("number")
        .eq("agent_id", agentId)
        .order("number", { ascending: false })
        .limit(1)
        .maybeSingle();
      const versionNumber = (last?.number ?? 0) + 1;

      const { edit } = buildEditList({
        sourceId: asset.id,
        words: transcript.words,
        sourceDuration: duration,
        plan,
        captionStyle,
        version: versionNumber,
      });

      // 4. Render.
      await setStatus("rendering", "Rendering 0%");
      const outPath = path.join(work, "render.mp4");
      const { renderSeconds } = await renderEditList({
        edit,
        sources: { [asset.id]: await presignGet(proxyKey) },
        outputPath: outPath,
        onProgress: (p) => void setStatus("rendering", `Rendering ${Math.round(p * 100)}%`),
      });
      const renderKey = keys.render(userId, agentId, versionNumber);
      await uploadFile(renderKey, outPath, "video/mp4");

      // 5. Save the version and tell the dashboard.
      const { data: version, error: vErr } = await db
        .from("versions")
        .insert({
          agent_id: agentId,
          user_id: userId,
          number: versionNumber,
          edit_list: edit as unknown as Json,
          plan: plan as unknown as Json,
          render_r2_key: renderKey,
          duration: editDuration(edit),
        })
        .select("id")
        .single();
      if (vErr || !version) throw new Error(`Could not save version: ${vErr?.message}`);

      await db.from("messages").insert({
        agent_id: agentId,
        user_id: userId,
        role: "agent",
        content: plan.summary,
        version_id: version.id,
      });

      await db
        .from("agents")
        .update({
          status: "ready",
          status_detail: null,
          error: null,
          current_version_id: version.id,
          ...(agent.title === "Untitled edit" || !agent.title ? { title: plan.title } : {}),
        })
        .eq("id", agentId);

      const costInput = { transcriptionSeconds, claude: usage, renderSeconds };
      await db.from("run_costs").insert({
        user_id: userId,
        agent_id: agentId,
        version_id: version.id,
        run_id: ctx.run.id,
        kind: "initial",
        transcription_seconds: transcriptionSeconds,
        claude_model: usage.model,
        claude_input_tokens: usage.inputTokens,
        claude_output_tokens: usage.outputTokens,
        claude_cache_read_tokens: usage.cacheReadTokens,
        claude_cache_write_tokens: usage.cacheWriteTokens,
        render_seconds: renderSeconds,
        output_seconds: editDuration(edit),
        estimated_usd: estimateUsd(costInput),
      });

      return { versionId: version.id, versionNumber };
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  },
  onFailure: async ({ payload, error }) => {
    const message = error instanceof Error ? error.message : String(error);
    await supabaseAdmin()
      .from("agents")
      .update({ status: "failed", status_detail: null, error: readableError(message) })
      .eq("id", payload.agentId);
  },
});

function readableError(message: string): string {
  if (/ffmpeg|ffprobe/i.test(message)) return "We couldn't read that video file. Try exporting it as MP4 and uploading again.";
  if (/Transcription failed \(401|403\)/.test(message)) return "Transcription service rejected our key. (Admin: check ELEVENLABS_API_KEY.)";
  if (/Transcription failed/.test(message)) return "Transcription failed. Please retry in a minute.";
  if (/rate_limit|overloaded|529|429/i.test(message)) return "The AI is busy right now. Please retry in a minute.";
  return message.length > 300 ? message.slice(0, 300) + "…" : message;
}
