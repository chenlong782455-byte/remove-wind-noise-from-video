import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  distDir: "dist",
  // Route contracts and canonical URLs are normalized to a trailing slash by
  // the engine, so the exported file layout has to match them exactly.
  trailingSlash: true,
  turbopack: {
    root: process.cwd(),
  },
  experimental: {
    cpus: 2,
  },
  images: {
    unoptimized: true,
  },
};

const nextConfigWithWebpack: NextConfig = {
  ...nextConfig,
  // mediabunny and @mediabunny/aac-encoder must share one module instance:
  // when webpack splits them across async chunks each copy evaluates its own
  // module state and the browser warns "Mediabunny was loaded twice" (and the
  // two copies can race on the shared worker URL).
  webpack: (config) => {
    config.optimization.splitChunks = {
      ...config.optimization.splitChunks,
      cacheGroups: {
        ...((config.optimization.splitChunks as { cacheGroups?: Record<string, unknown> } | undefined)?.cacheGroups ?? {}),
        mediabunny: {
          test: /[\\/]node_modules[\\/](mediabunny|@mediabunny)[\\/]/,
          name: "mediabunny",
          chunks: "all",
          priority: 30,
          enforce: true,
        },
      },
    };
    return config;
  },
};

export default nextConfigWithWebpack;
