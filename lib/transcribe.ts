import { readFile } from "node:fs/promises";
import { env, envOr } from "./env";

export type TranscriptWord = {
  index: number; // position among spoken words (stable id Claude refers to)
  text: string;
  start: number; // seconds, source time
  end: number;
  speaker?: string;
};

export type Transcript = {
  language: string | null;
  words: TranscriptWord[]; // spoken words only
  events: { text: string; start: number; end: number }[]; // (laughter), (music)...
  durationSeconds: number; // audio length billed for transcription
};

type ScribeWord = {
  text: string;
  start?: number;
  end?: number;
  type: "word" | "spacing" | "audio_event";
  speaker_id?: string;
};

/**
 * Transcribes an audio file with ElevenLabs Scribe, word-level timestamps.
 * Verbatim on purpose: we want the "um"s and false starts so the planner can cut them.
 */
export async function transcribe(audioPath: string, durationSeconds: number): Promise<Transcript> {
  const form = new FormData();
  form.append("model_id", envOr("ELEVENLABS_STT_MODEL", "scribe_v3"));
  form.append("timestamps_granularity", "word");
  form.append("tag_audio_events", "true");
  form.append("diarize", "false");
  const bytes = await readFile(audioPath);
  form.append("file", new Blob([bytes], { type: "audio/mpeg" }), "audio.mp3");

  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": env("ELEVENLABS_API_KEY") },
    body: form,
  });
  if (!res.ok) {
    throw new Error(`Transcription failed (${res.status}): ${(await res.text()).slice(0, 500)}`);
  }
  const data = (await res.json()) as { language_code?: string; words?: ScribeWord[] };
  return parseScribe(data, durationSeconds);
}

export function parseScribe(
  data: { language_code?: string; words?: ScribeWord[] },
  durationSeconds: number,
): Transcript {
  const words: TranscriptWord[] = [];
  const events: Transcript["events"] = [];
  for (const w of data.words ?? []) {
    if (w.start === undefined || w.end === undefined) continue;
    if (w.type === "word" && w.text.trim()) {
      words.push({
        index: words.length,
        text: w.text.trim(),
        start: w.start,
        end: Math.max(w.end, w.start + 0.01),
        speaker: w.speaker_id,
      });
    } else if (w.type === "audio_event") {
      events.push({ text: w.text, start: w.start, end: w.end });
    }
  }
  return { language: data.language_code ?? null, words, events, durationSeconds };
}
