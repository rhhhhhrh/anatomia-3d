import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Isolated verification build; preserve the currently running application's output.
  distDir: process.env.ANATOMIA_ATLAS_BUILD === "2" ? ".next-atlas-release"
    : process.env.ANATOMIA_ATLAS_BUILD === "1" ? ".next-atlas"
    : process.env.ANATOMIA_COLOR_PEN_BUILD === "1" ? ".next-color-pen" : ".next",
  devIndicators: false,
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;
