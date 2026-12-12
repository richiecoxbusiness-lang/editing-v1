import type { EditPlan } from "./plan";
import type { Transcript } from "./transcribe";

/**
 * FAKE_AI=1: a synthetic transcript and plan, so the whole product (upload,
 * queue, render, preview, download) can be tested without Anthropic or
 * ElevenLabs keys. Captions will not match what is actually said.
 */
export const fakeAiEnabled = () => process.env.FAKE_AI === "1";

export function fakeTranscript(duration: number): Transcript {
  const text =
    "so um today I want to show you how this editor works and uh it is honestly wild because it cuts every pause for you and adds captions that line up with each word you say then it zooms in on the important parts so you can post faster".split(" ");
  const words = [];
  let t = 0.5;
  for (let i = 0; i < text.length && t < duration - 0.5; i++) {
    if (i === 10 || i === 25) t += 1.2; // dead air to be cut
    words.push({ index: i, text: text[i], start: t, end: t + 0.3 });
    t += 0.4;
  }
  return { language: "en", words, events: [], durationSeconds: duration };
}

export function fakePlan(wordCount: number): EditPlan {
  const last = Math.max(0, wordCount - 1);
  const hookEnd = Math.min(17, last);
  return {
    title: "Test edit (fake AI)",
    summary:
      "FAKE_AI test run: this used a made-up transcript, so the captions don't match the audio. It moved a line to the front as the hook, cut two pauses and the filler words, and added two zooms.",
    hook: { text: "This is what the editor does", durationSeconds: 2.5 },
    segments: [
      ...(hookEnd >= 12 ? [{ fromWord: 12, toWord: hookEnd, why: "hook" }] : []),
      { fromWord: 0, toWord: Math.min(11, last), why: "intro" },
      ...(last > 17 ? [{ fromWord: 18, toWord: last, why: "rest" }] : []),
    ],
    removeFillers: true,
    zooms: [
      { fromWord: 3, toWord: 5, scale: 1.2 },
      { fromWord: 20, toWord: 22, scale: 1.15 },
    ],
  };
}
