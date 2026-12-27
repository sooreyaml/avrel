import path from "node:path";
import type { NextConfig } from "next";

const release = process.env["AVREL_RELEASE_TAG"];

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.resolve(import.meta.dirname, "../.."),
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@avrel/protocol", "@avrel/adapters", "@avrel/ui"],
  webpack(config) {
    // TypeScript sources use ESM-style .js specifiers for relative imports.
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      ".js": [".ts", ".tsx", ".js"],
    };
    return config;
  },
  async headers() {
    return [
      {
        source: "/r/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, HEAD, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type" },
          {
            key: "Cache-Control",
            value: release
              ? "public, max-age=31536000, immutable"
              : "public, max-age=0, must-revalidate",
          },
          ...(release ? [{ key: "X-Avrel-Release", value: release }] : []),
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default config;
