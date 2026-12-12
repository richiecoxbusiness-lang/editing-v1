import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AgentStatus, Json } from "./db.types";
import { CaptionStyle, DEFAULT_CAPTION_STYLE, editDuration } from "./editList";
import { estimateUsd } from "./costs";
import { fakeAiEnabled, fakePlan, fakeTranscript } from "./fakeAi";
import { downloadToFile, keys, renderSourceUrl, uploadFile } from "./files";
import { extractAudio, makeProxy, probe } from "./media";
import { planEdit, type ClaudeUsage, type EditPlan } from "./plan";
import { renderEditList } from "./render/renderEditList";
import { getStore } from "./store";
import { buildEditList } from "./timeline";
import { transcribe, type Transcript, type TranscriptWord } from "./transcribe";

/**
 * One agent run: footage in, rendered version out. Runs inside a Trigger.dev
 * job in production, or inside the Next.js process when testing locally
 * (see lib/queue.ts). It only talks to storage through lib/store and lib/files.
 */
export async function runAgentPipeline(agentId: string, runId: string | null, log = console.log) {
  const store = getStore();
  const setStatus = (status: AgentStatus, detail: string | null = null) =>
    store.updateAgent(agentId, { status, status_detail: detail, error: null });

  const agent = await store.getAgentById(agentId);
  if (!agent) throw new Error(`Agent ${agentId} not found`);
  const userId = agent.user_id;
  if (runId) await store.updateAgent(agentId, { run_id: runId });

  const profile = await store.getProfile(userId);
  const style = CaptionStyle.safeParse(profile?.caption_style);
  const captionStyle = style.success ? style.data : DEFAULT_CAPTION_STYLE;
  const savedStyleRules = Array.isArray(profile?.saved_style_rules)
    ? profile.saved_style_rules.filter((r): r is string => typeof r === "string")
    : [];

  const sourceId = agent.source_asset_ids[0];
  if (!sourceId) throw new Error("This agent has no footage attached.");
  const asset = await store.getAsset(userId, sourceId);
  if (!asset) throw new Error("The uploaded footage could not be found.");

  const work = await mkdtemp(path.join(tmpdir(), `agent-${agentId}-`));
  try {
    // 1. Normalize to a 9:16 proxy (cached on the asset).
    await setStatus("transcribing", "Preparing footage");
    let proxyKey = asset.proxy_r2_key;
    let duration = Number(asset.duration ?? 0);
    let original: string | null = null;
    const getOriginal = async () => {
      if (!original) {
        original = path.join(work, "original" + (path.extname(asset.r2_key) || ".mp4"));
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
      await store.updateAsset(asset.id, {
        proxy_r2_key: proxyKey, duration, width: info.width, height: info.height, status: "ready",
      });
    }

    // 2. Transcribe with word timestamps (cached per source file).
    let transcript: Transcript;
    let transcriptionSeconds = 0;
    const cached = fakeAiEnabled() ? null : await store.getTranscript(asset.id);
    if (fakeAiEnabled()) {
      transcript = fakeTranscript(duration);
    } else if (cached) {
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
      await store.saveTranscript({
        user_id: userId,
        asset_id: asset.id,
        language: transcript.language,
        words: transcript.words as unknown as Json,
        events: transcript.events as unknown as Json,
      });
    }
    log(`transcript: ${transcript.words.length} words${cached ? " (cached)" : ""}`);

    // 3. Claude plans at the word level; code turns it into an exact edit list.
    await setStatus("planning", "Planning the edit");
    let plan: EditPlan;
    let usage: ClaudeUsage | null = null;
    if (fakeAiEnabled()) {
      plan = fakePlan(transcript.words.length);
    } else {
      const res = await planEdit({ transcript, captionStyle, savedStyleRules, userNote: agent.note });
      plan = res.plan;
      usage = res.usage;
    }

    const versionNumber = (await store.latestVersionNumber(agentId)) + 1;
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
    const source = await renderSourceUrl(proxyKey);
    let renderSeconds: number;
    try {
      ({ renderSeconds } = await renderEditList({
        edit,
        sources: { [asset.id]: source.url },
        outputPath: outPath,
        onProgress: (p) => void setStatus("rendering", `Rendering ${Math.round(p * 100)}%`),
      }));
    } finally {
      source.close();
    }
    const renderKey = keys.render(userId, agentId, versionNumber);
    await uploadFile(renderKey, outPath, "video/mp4");

    // 5. Save the version, the agent's note, and the cost of the run.
    const version = await store.createVersion({
      agent_id: agentId,
      user_id: userId,
      number: versionNumber,
      edit_list: edit as unknown as Json,
      plan: plan as unknown as Json,
      render_r2_key: renderKey,
      duration: editDuration(edit),
    });
    await store.createMessage({ agent_id: agentId, user_id: userId, role: "agent", content: plan.summary, version_id: version.id });
    await store.updateAgent(agentId, {
      status: "ready",
      status_detail: null,
      error: null,
      current_version_id: version.id,
      ...(agent.title === "Untitled edit" || !agent.title || fakeAiEnabled() ? {} : { title: plan.title }),
    });
    await store.insertRunCost({
      user_id: userId,
      agent_id: agentId,
      version_id: version.id,
      run_id: runId,
      kind: "initial",
      transcription_seconds: transcriptionSeconds,
      claude_model: usage?.model ?? null,
      claude_input_tokens: usage?.inputTokens ?? 0,
      claude_output_tokens: usage?.outputTokens ?? 0,
      claude_cache_read_tokens: usage?.cacheReadTokens ?? 0,
      claude_cache_write_tokens: usage?.cacheWriteTokens ?? 0,
      render_seconds: renderSeconds,
      output_seconds: editDuration(edit),
      estimated_usd: estimateUsd({ transcriptionSeconds, claude: usage, renderSeconds }),
    });
    return { versionId: version.id, versionNumber };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** Marks the agent failed with a message a creator can act on. */
export async function markFailed(agentId: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  await getStore().updateAgent(agentId, { status: "failed", status_detail: null, error: readableError(message) });
}

export function readableError(message: string): string {
  if (/ANTHROPIC_API_KEY|apiKey|authentication_error|x-api-key/i.test(message))
    return "Claude rejected the request: check ANTHROPIC_API_KEY.";
  if (/ELEVENLABS_API_KEY|Transcription failed \((401|403)\)/.test(message))
    return "Transcription rejected our key: check ELEVENLABS_API_KEY.";
  if (/Transcription failed/.test(message)) return "Transcription failed. Please retry in a minute.";
  if (/ffmpeg|ffprobe|ENOENT.*ff/i.test(message))
    return "We couldn't read that video file (or ffmpeg isn't installed). Try exporting it as MP4.";
  if (/rate_limit|overloaded|529|429/i.test(message)) return "The AI is busy right now. Please retry in a minute.";
  return message.length > 300 ? message.slice(0, 300) + "…" : message;
}
