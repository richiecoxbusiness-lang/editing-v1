import { defineConfig } from "@trigger.dev/sdk";
import { additionalFiles, aptGet, ffmpeg } from "@trigger.dev/build/extensions/core";

export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF!,
  dirs: ["./jobs"],
  maxDuration: 3600,
  build: {
    // Remotion bundles the composition at runtime with webpack, so these must be
    // real packages in the image, not inlined into the task bundle.
    external: [
      "@remotion/bundler",
      "@remotion/renderer",
      "@remotion/google-fonts",
      "remotion",
      "react",
      "react-dom",
    ],
    extensions: [
      ffmpeg(),
      // Libraries headless Chrome needs to run on Debian.
      aptGet({
        packages: [
          "libnss3", "libdbus-1-3", "libatk1.0-0", "libgbm-dev", "libasound2", "libxrandr2",
          "libxkbcommon-dev", "libxfixes3", "libxcomposite1", "libxdamage1",
          "libatk-bridge2.0-0", "libpango-1.0-0", "libcairo2", "libcups2",
        ],
      }),
      // The Remotion entry point and what it imports, bundled at runtime.
      additionalFiles({ files: ["./lib/render/remotion/**", "./lib/editList.ts"] }),
    ],
  },
});
