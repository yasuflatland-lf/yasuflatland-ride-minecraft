import type { NextConfig } from "next";

export default {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  basePath: process.env.SITE_BASE_PATH ?? "",
} satisfies NextConfig;
