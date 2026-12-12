import { spawn } from "node:child_process";
import { OUTPUT_HEIGHT, OUTPUT_WIDTH } from "./editList";

/** Thin FFmpeg/FFprobe wrappers. Trigger.dev's ffmpeg() extension sets FFMPEG_PATH/FFPROBE_PATH. */
const ffmpegBin = () => process.env.FFMPEG_PATH || "ffmpeg";
const ffprobeBin = () => process.env.FFPROBE_PATH || "ffprobe";

function run(bin: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err = (err + d).slice(-4000)));
    p.on("error", reject);
    p.on("close", (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${bin} exited with ${code}: ${err}`)),
    );
  });
}

export type ProbeResult = {
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  hasVideo: boolean;
};

export async function probe(path: string): Promise<ProbeResult> {
  const json = JSON.parse(
    await run(ffprobeBin(), [
      "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path,
    ]),
  );
  const streams: Array<Record<string, unknown>> = json.streams ?? [];
  const video = streams.find((s) => s.codec_type === "video");
  let width = Number(video?.width ?? 0);
  let height = Number(video?.height ?? 0);
  // Phone footage is often stored landscape with a rotation flag.
  const rotation = Math.abs(
    Number(
      (video?.tags as Record<string, string> | undefined)?.rotate ??
        ((video?.side_data_list as Array<Record<string, unknown>> | undefined)?.find(
          (d) => d.rotation !== undefined,
        )?.rotation ?? 0),
    ),
  );
  if (rotation === 90 || rotation === 270) [width, height] = [height, width];
  return {
    duration: Number(json.format?.duration ?? 0),
    width,
    height,
    hasVideo: Boolean(video),
    hasAudio: streams.some((s) => s.codec_type === "audio"),
  };
}

/**
 * Normalizes any source into a 1080x1920, 30fps, H.264 proxy with frequent
 * keyframes. Cropping to 9:16 once here keeps every later render fast, and the
 * short GOP makes the many seeks of a jump-cut edit cheap.
 */
export async function makeProxy(input: string, output: string, fps = 30) {
  await run(ffmpegBin(), [
    "-y", "-i", input,
    "-vf",
    `scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=increase,` +
      `crop=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT},fps=${fps},setsar=1,format=yuv420p`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-g", String(fps / 2),
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
    "-movflags", "+faststart",
    output,
  ]);
}

/** Mono 16 kHz MP3: small upload, all transcription needs. */
export async function extractAudio(input: string, output: string) {
  await run(ffmpegBin(), [
    "-y", "-i", input, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "64k", output,
  ]);
}
