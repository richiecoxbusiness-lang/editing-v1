import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { envOr } from "./env";
import type { CaptionStyle } from "./editList";
import type { Transcript, TranscriptWord } from "./transcribe";

/**
 * Claude plans the edit at the WORD level: which words to keep, in what order,
 * which line is the hook, where to punch in. lib/timeline.ts turns this into
 * exact cut points and captions. Claude never sees or emits raw timestamps it
 * would have to get exactly right.
 */
export const EditPlan = z.object({
  title: z.string().describe("Short title for this video, 2-6 words"),
  summary: z
    .string()
    .describe("2-4 sentences to the creator: what you cut, the hook you picked and why"),
  hook: z
    .object({
      text: z.string().describe("On-screen hook text, max 8 words, no emojis"),
      durationSeconds: z.number().describe("How long the text hook stays on screen, 1.5-3.5"),
    })
    .nullable(),
  segments: z
    .array(
      z.object({
        fromWord: z.number().int().describe("Index of the first word to keep (inclusive)"),
        toWord: z.number().int().describe("Index of the last word to keep (inclusive)"),
        why: z.string().describe("A few words, e.g. 'hook', 'best take of intro', 'payoff'"),
      }),
    )
    .describe("Kept word ranges, in the order they should play in the final video"),
  removeFillers: z.boolean().describe("Cut standalone um/uh filler words inside kept ranges"),
  zooms: z
    .array(
      z.object({
        fromWord: z.number().int(),
        toWord: z.number().int(),
        scale: z.number().describe("1.08-1.35; bigger = more emphasis"),
      }),
    )
    .describe("Punch-in zooms on emphasis moments, anchored to kept words"),
});
export type EditPlan = z.infer<typeof EditPlan>;

export type PlanInput = {
  transcript: Transcript;
  captionStyle: CaptionStyle;
  savedStyleRules: string[];
  userNote: string | null;
};

export type ClaudeUsage = {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

const SYSTEM = `You are an expert short-form video editor (TikTok, Reels, Shorts). You edit raw talking-head footage into a tight, post-ready vertical video.

You receive a word-indexed transcript of the raw footage. You decide which words to keep, in which order. Software then cuts the footage on the exact word timestamps, removes silences longer than about half a second inside kept ranges, and burns in captions from the kept words. So your job is editorial judgement, not timing.

How to edit:
- Bad takes: speakers often restart a sentence ("so today I want- so today I'm going to show you"). Keep only the best (usually the last complete) take. Never keep two versions of the same line.
- Cut rambling, repetition, off-topic asides, "is this recording?", sign-offs to the camera operator, and anything said before the real start or after the real end.
- Filler: set removeFillers true unless the creator asks otherwise. Also leave out filler phrases ("you know", "like", "basically") when they are not doing work, by splitting ranges around them.
- The hook: the first 2-3 seconds decide whether people keep watching. Open with the strongest, most curiosity-provoking or bold line. If that line is said later in the raw footage, move it to the front (list it as the first segment) and do not repeat it later. Also write short on-screen hook text (max 8 words) that teases the payoff; set hook to null only if the creator asks for no text hook.
- Keep the story coherent: after reordering, the video must still make sense from start to finish and end on a clean payoff or call to action.
- Pace: short-form is tight. Typically keep 40-80% of the raw words; never cut words that carry the point. If the creator's note asks for a length, follow it.
- Zooms: add a punch-in roughly every 4-8 seconds of final video on emphasis words, reveals, numbers, and punchlines. Each zoom spans 1-6 kept words. Scale 1.08-1.2 normally, up to 1.35 for big moments. Zooms must not overlap.
- Segment ranges are inclusive, must reference indices that exist, and must not overlap each other.
- Never invent words: you can only keep or drop what was said.

Follow the creator's saved style rules and note. If they conflict with the guidance above, the creator wins.`;

export function formatTranscript(words: TranscriptWord[], events: Transcript["events"]): string {
  // One line per phrase (split on pauses and sentence ends), each word tagged with its index.
  const lines: string[] = [];
  let cur: TranscriptWord[] = [];
  const flush = () => {
    if (!cur.length) return;
    lines.push(`${cur[0].start.toFixed(2)}s  ${cur.map((w) => `[${w.index}]${w.text}`).join(" ")}`);
    cur = [];
  };
  words.forEach((w, i) => {
    const prev = words[i - 1];
    if (prev) {
      const gap = w.start - prev.end;
      if (gap > 0.35 || /[.!?]$/.test(prev.text) || cur.length >= 18) flush();
      if (gap > 0.8) lines.push(`        (pause ${gap.toFixed(1)}s)`);
    }
    cur.push(w);
  });
  flush();
  if (events.length) {
    lines.push("", "Non-speech sounds:", ...events.map((e) => `${e.start.toFixed(2)}s ${e.text}`));
  }
  return lines.join("\n");
}

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic());

export async function planEdit(input: PlanInput): Promise<{ plan: EditPlan; usage: ClaudeUsage }> {
  const { transcript } = input;
  if (transcript.words.length === 0) {
    throw new Error("No speech was found in this video, so there is nothing to edit around.");
  }
  const model = envOr("CLAUDE_MODEL", "claude-opus-5-5");
  const last = transcript.words[transcript.words.length - 1];

  const userContent = [
    `Raw footage: ${transcript.durationSeconds.toFixed(1)}s, ${transcript.words.length} words (indices 0-${last.index}).`,
    "",
    "<transcript>",
    formatTranscript(transcript.words, transcript.events),
    "</transcript>",
    "",
    "<saved_style_rules>",
    input.savedStyleRules.length ? input.savedStyleRules.map((r) => `- ${r}`).join("\n") : "(none)",
    "</saved_style_rules>",
    "",
    `<creator_note>${input.userNote?.trim() || "(none)"}</creator_note>`,
  ].join("\n");

  const response = await anthropic().beta.messages.parse({
    model,
    max_tokens: 16000,
    // On a safety-classifier refusal, the API retries on a fallback model inside the same call.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: userContent }],
    output_config: { effort: "high", format: zodOutputFormat(EditPlan) },
  });

  if (response.stop_reason === "refusal") {
    throw new Error("The AI declined to plan this video. Try a different clip or note.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("The edit plan was cut off. Try a shorter clip.");
  }
  const plan = response.parsed_output;
  if (!plan) throw new Error("The AI returned an edit plan we could not read. Please retry.");

  return {
    plan: sanitizePlan(plan, transcript.words.length),
    usage: {
      model,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
    },
  };
}

/** Clamp indices and drop any word the model kept twice. */
export function sanitizePlan(plan: EditPlan, wordCount: number): EditPlan {
  const used = new Set<number>();
  const segments: EditPlan["segments"] = [];
  for (const s of plan.segments) {
    const a = clampInt(Math.min(s.fromWord, s.toWord), 0, wordCount - 1);
    const b = clampInt(Math.max(s.fromWord, s.toWord), 0, wordCount - 1);
    // Split the range around already-used words.
    let start: number | null = null;
    for (let i = a; i <= b + 1; i++) {
      const free = i <= b && !used.has(i);
      if (free && start === null) start = i;
      if (!free && start !== null) {
        segments.push({ fromWord: start, toWord: i - 1, why: s.why });
        start = null;
      }
      if (i <= b) used.add(i);
    }
  }
  return { ...plan, segments };
}

const clampInt = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));
