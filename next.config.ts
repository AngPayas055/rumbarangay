import type { NextConfig } from "next";

export default {
  devIndicators: false,
  async headers() {
    return [
      "/",
      "/sw.js",
      "/manifest.webmanifest",
      "/version",
      "/geo/:path*",
    ].map((source) => ({
      source,
      headers: [{ key: "Cache-Control", value: "no-store" }],
    }));
  },
  poweredByHeader: false,
  output: process.env.STANDALONE === "1" ? "standalone" : undefined,
} satisfies NextConfig;
