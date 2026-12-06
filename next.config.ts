import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  distDir: "dist",
  // Route contracts and canonical URLs are normalized to a trailing slash by
  // the engine, so the exported file layout has to match them exactly.
  trailingSlash: true,
  turbopack: {
    root: process.cwd(),
    // The AAC plug-in and conversion pipeline must share a codec registry.
    resolveAlias: { mediabunny: "./node_modules/mediabunny/dist/modules/src/index.js" },
  },
  experimental: {
    cpus: 2,
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
