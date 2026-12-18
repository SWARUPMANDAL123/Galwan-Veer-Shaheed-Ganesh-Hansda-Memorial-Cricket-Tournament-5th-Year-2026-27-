import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },

  // Images served from Neon Object Storage are proxied through /api/uploads/
  // so no additional remotePatterns are needed. If you later serve image URLs
  // directly from the S3 endpoint (without the proxy), add the hostname here.
  // images: {
  //   remotePatterns: [
  //     { protocol: "https", hostname: "*.storage.*.neon.tech" },
  //   ],
  // },

  // Ensure AUTH_SECRET is never sent to the browser bundle
  serverExternalPackages: ["bcryptjs"],
};

export default nextConfig;
