import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Rendering runs in Trigger.dev, not on Vercel: keep these out of the web bundle.
  serverExternalPackages: ["@remotion/bundler", "@remotion/renderer"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
