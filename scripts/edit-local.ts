/**
 * Runs the Phase 1 pipeline on a local file, with no Supabase, R2 or Trigger.dev:
 *   proxy -> transcribe -> plan -> edit list -> render.
 *
 *   npx tsx scripts/edit-local.ts path/to/raw.mp4 [--note "tighter intro"] [--fake]
 *
 * Needs ELEVENLABS_API_KEY and ANTHROPIC_API_KEY in .env.local (unless --fake,
 * which uses a synthetic transcript and plan to test rendering only).
 * Writes out/<name>.edit.json, out/<name>.transcript.json and out/<name>.mp4.
 */
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { DEFAULT_CAPTION_STYLE } from "../lib/editList";
import { extractAudio, makeProxy, probe } from "../lib/media";
import { planEdit, type EditPlan } from "../lib/plan";
import { renderEditList } from "../lib/render/renderEditList";
import { buildEditList } from "../lib/timeline";
import { transcribe, type Transcript } from "../lib/transcribe";
import { serveFile } from "../lib/localServer";

async function main() {
  const args = process.argv.slice(2);
  const input = args.find((a) => !a.startsWith("--"));
  const fake = args.includes("--fake");
  const noteIdx = args.indexOf("--note");
  const note = noteIdx >= 0 ? args[noteIdx + 1] : null;
  if (!input) throw new Error("Usage: npx tsx scripts/edit-local.ts <video> [--note text] [--fake]");

  const name = path.basename(input, path.extname(input));
  const out = path.resolve("out");
  await mkdir(out, { recursive: true });

  const info = await probe(input);
  console.log(`source: ${info.duration.toFixed(1)}s ${info.width}x${info.height}`);

  const proxy = path.join(out, `${name}.proxy.mp4`);
  if (!existsSync(proxy)) {
    console.log("making 1080x1920 proxy...");
    await makeProxy(input, proxy);
  }

  const transcriptPath = path.join(out, `${name}.transcript.json`);
  let transcript: Transcript;
  if (fake) {
    transcript = fakeTranscript(info.duration);
  } else if (existsSync(transcriptPath)) {
    transcript = JSON.parse(await readFile(transcriptPath, "utf8"));
    console.log("using cached transcript");
  } else {
    const audio = path.join(out, `${name}.mp3`);
    await extractAudio(input, audio);
    console.log("transcribing...");
    transcript = await transcribe(audio, info.duration);
    await writeFile(transcriptPath, JSON.stringify(transcript, null, 2));
  }
  console.log(`${transcript.words.length} words`);

  let plan: EditPlan;
  if (fake) {
    plan = {
      title: "Render test",
      summary: "Synthetic plan.",
      hook: { text: "This render test proves captions work", durationSeconds: 2.5 },
      segments: [
        { fromWord: 12, toWord: 17, why: "hook" },
        { fromWord: 0, toWord: 11, why: "intro" },
        { fromWord: 18, toWord: transcript.words.length - 1, why: "rest" },
      ],
      removeFillers: true,
      zooms: [{ fromWord: 3, toWord: 5, scale: 1.2 }, { fromWord: 20, toWord: 22, scale: 1.15 }],
    };
  } else {
    console.log("planning with Claude...");
    const res = await planEdit({
      transcript,
      captionStyle: DEFAULT_CAPTION_STYLE,
      savedStyleRules: [],
      userNote: note,
    });
    plan = res.plan;
    console.log(`plan: ${plan.title}\n${plan.summary}`);
    console.log(`tokens: in ${res.usage.inputTokens}, out ${res.usage.outputTokens}`);
  }

  const { edit } = buildEditList({
    sourceId: "local",
    words: transcript.words,
    sourceDuration: info.duration,
    plan,
    captionStyle: DEFAULT_CAPTION_STYLE,
    version: 1,
  });
  await writeFile(path.join(out, `${name}.edit.json`), JSON.stringify({ plan, edit }, null, 2));
  const total = edit.clips.reduce((s, c) => s + c.end - c.start, 0);
  console.log(`edit: ${edit.clips.length} clips, ${total.toFixed(1)}s, ${edit.captions.length} captions`);

  const server = await serveFile(proxy);
  try {
    const output = path.join(out, `${name}.mp4`);
    const { renderSeconds } = await renderEditList({
      edit,
      sources: { local: server.url },
      outputPath: output,
      onProgress: (p) => process.stdout.write(`\rrendering ${Math.round(p * 100)}%`),
    });
    console.log(`\nwrote ${output} in ${renderSeconds.toFixed(1)}s`);
  } finally {
    server.close();
  }
}

/** A word every ~0.4s with a few long pauses and fillers, for render-only tests. */
function fakeTranscript(duration: number): Transcript {
  const text =
    "so um today I want to show you how this editor works and uh it is honestly wild because it cuts every pause for you and adds captions that line up with each word you say then it zooms in on the important parts".split(" ");
  const words = [];
  let t = 0.5;
  for (let i = 0; i < text.length && t < duration - 0.5; i++) {
    if (i === 10 || i === 25) t += 1.2; // dead air to be cut
    words.push({ index: i, text: text[i], start: t, end: t + 0.3 });
    t += 0.4;
  }
  return { language: "en", words, events: [], durationSeconds: duration };
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
