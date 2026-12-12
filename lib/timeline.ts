import {
  type Caption,
  type CaptionStyle,
  type Clip,
  type EditList,
  type Zoom,
} from "./editList";
import type { TranscriptWord } from "./transcribe";
import type { EditPlan } from "./plan";

/**
 * Turns Claude's word-level plan into a precise edit list.
 *
 * Claude decides WHAT to keep (by word index). This module decides exactly
 * WHERE to cut (from word timestamps), removes dead air and filler words, and
 * builds frame-accurate captions from the words that survive. Keeping the
 * timing math out of the model is what makes captions line up.
 */

const FILLERS = new Set(["um", "uh", "erm", "uhm", "ah", "er", "hmm", "mm", "umm"]);
const MAX_PAUSE = 0.45; // seconds of silence allowed inside a clip before we cut it out
const PAD_IN = 0.08; // breathing room before the first word of a clip
const PAD_OUT = 0.15; // and after the last word
const MIN_CLIP = 0.25;

export type TimedWord = TranscriptWord & { outStart: number; outEnd: number; segment: number };

export function normalizeWord(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
}

export function isFiller(w: TranscriptWord) {
  return FILLERS.has(normalizeWord(w.text));
}

export function buildEditList(args: {
  sourceId: string;
  words: TranscriptWord[]; // spoken words only, index === position in this array
  sourceDuration: number;
  plan: EditPlan;
  captionStyle: CaptionStyle;
  version: number;
  fps?: number;
}): { edit: EditList; timedWords: TimedWord[] } {
  const { words, plan, sourceId, sourceDuration } = args;
  const fps = args.fps ?? 30;

  // 1. Expand the planned segments into runs of consecutive spoken words.
  type Run = { first: number; last: number; segment: number };
  const runs: Run[] = [];
  plan.segments.forEach((seg, segIndex) => {
    const from = Math.max(0, Math.min(seg.fromWord, seg.toWord));
    const to = Math.min(words.length - 1, Math.max(seg.fromWord, seg.toWord));
    let current: Run | null = null;
    for (let i = from; i <= to; i++) {
      const w = words[i];
      if (plan.removeFillers && isFiller(w)) {
        current = null; // cut the filler out
        continue;
      }
      if (current && w.start - words[current.last].end > MAX_PAUSE) current = null;
      if (!current) {
        current = { first: i, last: i, segment: segIndex };
        runs.push(current);
      } else {
        current.last = i;
      }
    }
  });
  if (runs.length === 0) throw new Error("The plan kept no words, so there is nothing to render.");

  // 2. Convert runs to source-time clips with padding that never eats into a
  //    neighbouring (dropped) word.
  const clips: Clip[] = [];
  const runClipIndex: number[] = [];
  for (const run of runs) {
    const first = words[run.first];
    const last = words[run.last];
    const prev = words[run.first - 1];
    const next = words[run.last + 1];
    const minStart = prev ? (prev.end + first.start) / 2 : 0;
    const maxEnd = next ? (last.end + next.start) / 2 : sourceDuration;
    const start = Math.max(minStart, first.start - PAD_IN, 0);
    const end = Math.min(maxEnd, last.end + PAD_OUT, sourceDuration);

    const prevClip = clips[clips.length - 1];
    // Merge with the previous clip when it is contiguous in the source.
    if (prevClip && Math.abs(prevClip.end - start) < 0.05 && prevClip.sourceId === sourceId) {
      prevClip.end = end;
    } else {
      clips.push({ sourceId, start: round(start), end: round(end) });
    }
    runClipIndex.push(clips.length - 1);
  }
  for (const c of clips) {
    c.start = round(c.start);
    c.end = round(Math.max(c.end, c.start + MIN_CLIP));
  }

  // 3. Map every kept word onto the output timeline.
  const clipOffsets: number[] = [];
  let acc = 0;
  for (const c of clips) {
    clipOffsets.push(acc);
    acc += c.end - c.start;
  }
  const total = acc;
  const timedWords: TimedWord[] = [];
  runs.forEach((run, r) => {
    const ci = runClipIndex[r];
    const clip = clips[ci];
    for (let i = run.first; i <= run.last; i++) {
      const w = words[i];
      if (plan.removeFillers && isFiller(w)) continue;
      const outStart = clipOffsets[ci] + Math.max(0, w.start - clip.start);
      const outEnd = clipOffsets[ci] + Math.min(clip.end - clip.start, w.end - clip.start);
      timedWords.push({ ...w, outStart: round(outStart), outEnd: round(outEnd), segment: run.segment });
    }
  });
  const outTimeOfWord = new Map(timedWords.map((w) => [w.index, w]));

  // 4. Captions from the surviving words.
  const captions = buildCaptions(timedWords, args.captionStyle, total);

  // 5. Zooms: word-anchored in the plan, mapped to output time here.
  const zooms: Zoom[] = [];
  for (const z of plan.zooms) {
    const a = nearestKept(outTimeOfWord, z.fromWord, 1, words.length);
    const b = nearestKept(outTimeOfWord, z.toWord, -1, words.length);
    if (!a || !b || b.outEnd <= a.outStart) continue;
    zooms.push({
      start: round(a.outStart),
      end: round(Math.min(total, b.outEnd + 0.1)),
      scale: clamp(z.scale, 1.05, 1.5),
    });
  }

  const hookText = plan.hook?.text?.trim();
  const edit: EditList = {
    version: args.version,
    aspect: "9:16",
    fps,
    clips,
    captions,
    captionStyle: args.captionStyle,
    zooms: dedupeZooms(zooms),
    overlays: [],
    music: null,
    hook: hookText
      ? { text: hookText, start: 0, end: round(Math.min(total, plan.hook?.durationSeconds ?? 2.5)) }
      : null,
  };
  return { edit, timedWords };
}

export function buildCaptions(words: TimedWord[], style: CaptionStyle, total: number): Caption[] {
  const maxWords = style.wordsPerLine;
  const maxChars = maxWords <= 2 ? 14 : 18;
  const lines: TimedWord[][] = [];
  let line: TimedWord[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = line[line.length - 1];
    const chars = line.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length;
    const breakBefore =
      line.length >= maxWords ||
      (line.length > 0 && chars > maxChars) ||
      (prev && w.outStart - prev.outEnd > 0.3) ||
      (prev && /[.!?]$/.test(prev.text)) ||
      (prev && prev.segment !== w.segment); // never span a reordered cut
    if (breakBefore && line.length) {
      lines.push(line);
      line = [];
    }
    line.push(w);
  }
  if (line.length) lines.push(line);

  return lines.map((l, i) => {
    const start = l[0].outStart;
    const next = lines[i + 1];
    let end = l[l.length - 1].outEnd;
    // Hold the line until the next one if the gap is small, so captions don't flicker.
    if (next && next[0].outStart - end < 0.35) end = next[0].outStart;
    end = Math.min(total, Math.max(end, start + 0.2));
    return { start: round(start), end: round(end), text: formatCaption(l.map((w) => w.text), style) };
  });
}

export function formatCaption(tokens: string[], style: Pick<CaptionStyle, "punctuation" | "uppercase">) {
  let text = tokens.join(" ").replace(/\s+/g, " ").trim();
  if (!style.punctuation) {
    // Strip punctuation but keep apostrophes inside words (don't, it's) and
    // symbols that carry meaning ($, %, &, #).
    text = text.replace(/[.,!?;:"“”…()\[\]{}]|(?<!\p{L})['‘’]|['‘’](?!\p{L})|(?<=\s)-+(?=\s)|—|–/gu, "");
    text = text.replace(/\s+/g, " ").trim();
  }
  return style.uppercase ? text.toUpperCase() : text;
}

function nearestKept(map: Map<number, TimedWord>, index: number, dir: 1 | -1, n: number) {
  for (let i = index; i >= 0 && i < n; i += dir) {
    const w = map.get(i);
    if (w) return w;
  }
  return undefined;
}

function dedupeZooms(zooms: Zoom[]): Zoom[] {
  const sorted = [...zooms].sort((a, b) => a.start - b.start);
  const out: Zoom[] = [];
  for (const z of sorted) {
    const last = out[out.length - 1];
    if (last && z.start < last.end) continue; // drop overlapping zooms
    out.push(z);
  }
  return out;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
