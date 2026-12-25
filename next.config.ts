import type { NextConfig } from "next";

export default {
  devIndicators: false,
  poweredByHeader: false,
  output: process.env.STANDALONE === "1" ? "standalone" : undefined,
} satisfies NextConfig;
