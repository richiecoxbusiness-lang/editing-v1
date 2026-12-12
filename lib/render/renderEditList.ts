import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import path from "node:path";
import type { EditList } from "../editList";
import type { EditVideoProps } from "./remotion/EditVideo";

/**
 * Renders an edit list to an MP4 with Remotion.
 * Sources are URLs of the normalized 1080x1920 proxies (see lib/media.ts).
 */

let bundlePromise: Promise<string> | null = null;

/** Bundle the Remotion project once per process (warm machines reuse it). */
function getServeUrl(): Promise<string> {
  if (process.env.REMOTION_SERVE_URL) return Promise.resolve(process.env.REMOTION_SERVE_URL);
  bundlePromise ??= bundle({
    entryPoint: path.resolve(process.cwd(), "lib/render/remotion/index.ts"),
    webpackOverride: (config) => config,
  }).catch((e) => {
    bundlePromise = null;
    throw e;
  });
  return bundlePromise;
}

export async function renderEditList(args: {
  edit: EditList;
  sources: Record<string, string>;
  outputPath: string;
  onProgress?: (progress: number) => void;
}): Promise<{ renderSeconds: number }> {
  const started = Date.now();
  const serveUrl = await getServeUrl();
  const inputProps: EditVideoProps = { edit: args.edit, sources: args.sources };
  const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE || null;

  const composition = await selectComposition({
    serveUrl,
    id: "Edit",
    inputProps,
    browserExecutable,
  });

  let lastReported = -1;
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: "h264",
    crf: 20,
    audioCodec: "aac",
    audioBitrate: "192k",
    pixelFormat: "yuv420p",
    outputLocation: args.outputPath,
    browserExecutable,
    chromiumOptions: { gl: "swangle" },
    licenseKey: process.env.REMOTION_LICENSE_KEY || null,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 20) / 20; // report in 5% steps
      if (pct !== lastReported) {
        lastReported = pct;
        args.onProgress?.(pct);
      }
    },
  });
  return { renderSeconds: (Date.now() - started) / 1000 };
}
