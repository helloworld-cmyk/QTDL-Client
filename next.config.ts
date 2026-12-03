import path from "node:path";
import type { NextConfig } from "next";

// The Data LakeHouse server serves no CORS headers, so the Next server proxies the
// collector endpoints to it. Point SERVER_ORIGIN at the real origin to change the target.
const serverOrigin =
  process.env.SERVER_ORIGIN ??
  process.env.NEXT_PUBLIC_SERVER_ORIGIN ??
  "http://127.0.0.1:8000";

const proxyTargets = ["/livez", "/readyz", "/health", "/upload", "/uploads"];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    proxyClientMaxBodySize: "24mb",
  },
  async rewrites() {
    return proxyTargets.map((path) => ({
      source: path,
      destination: `${serverOrigin}${path}`,
    }));
  },
  turbopack: {
    root: path.resolve("."),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;