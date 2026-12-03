import type { NextConfig } from "next";

const isGitHubPages = process.env.GITHUB_PAGES === "true";
const basePath = isGitHubPages ? "/ca-policy-analyzer" : "";

const nextConfig: NextConfig = {
  output: "export",
  // GitHub Pages serves from /ca-policy-analyzer/
  basePath,
  assetPrefix: basePath ? `${basePath}/` : undefined,
  env: {
    // Keep runtime fetches of public assets aligned with Next.js basePath.
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
  images: {
    unoptimized: true, // Required for static export
  },
};

export default nextConfig;
