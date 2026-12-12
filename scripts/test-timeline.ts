/** Quick checks for the timing math: npx tsx scripts/test-timeline.ts */
import assert from "node:assert/strict";
import { DEFAULT_CAPTION_STYLE } from "../lib/editList";
import { buildEditList, formatCaption } from "../lib/timeline";
import { sanitizePlan } from "../lib/plan";

const style = DEFAULT_CAPTION_STYLE;
assert.equal(formatCaption(["Don't", "stop,", "it's"], style), "Don't stop it's");
assert.equal(formatCaption(["Wait...", "what?!"], style), "Wait what");
assert.equal(formatCaption(["$100", "—", "100%"], style), "$100 100%");
assert.equal(formatCaption(["'quoted'", "words."], style), "quoted words");
assert.equal(formatCaption(["Hi,", "there."], { punctuation: true, uppercase: true }), "HI, THERE.");

const words = "so um today I want to show you this".split(" ").map((text, index) => ({
  index, text, start: index * 0.5, end: index * 0.5 + 0.35,
}));
const { edit, timedWords } = buildEditList({
  sourceId: "s",
  words,
  sourceDuration: 5,
  plan: {
    title: "t", summary: "s", hook: null, removeFillers: true, zooms: [],
    segments: [{ fromWord: 6, toWord: 8, why: "hook" }, { fromWord: 0, toWord: 5, why: "rest" }],
  },
  captionStyle: style,
  version: 1,
});
assert.ok(!timedWords.some((w) => w.text === "um"), "filler removed");
assert.equal(edit.captions[0].text, "show you this");
assert.ok(edit.captions.every((c) => c.end > c.start));
// No two clips overlap in the source, and output time is continuous.
const sorted = [...edit.clips].sort((a, b) => a.start - b.start);
for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i].start >= sorted[i - 1].end - 1e-6);
assert.equal(new Set(timedWords.map((w) => w.index)).size, timedWords.length);

const p = sanitizePlan(
  { title: "", summary: "", hook: null, removeFillers: true, zooms: [],
    segments: [{ fromWord: 0, toWord: 5, why: "" }, { fromWord: 3, toWord: 9, why: "" }] },
  8,
);
assert.deepEqual(p.segments.map((s) => [s.fromWord, s.toWord]), [[0, 5], [6, 7]]);
console.log("timeline tests passed");
