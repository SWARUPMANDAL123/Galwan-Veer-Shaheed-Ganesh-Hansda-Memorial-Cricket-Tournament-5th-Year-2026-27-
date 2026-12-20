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

  // Legacy Neon images are proxied through /api/uploads/. Team logos uploaded
  // to Vercel Blob use unoptimized images, so no remotePatterns are needed.
  // images: {
  //   remotePatterns: [
  //     { protocol: "https", hostname: "*.storage.*.neon.tech" },
  //   ],
  // },

  // Ensure AUTH_SECRET is never sent to the browser bundle
  serverExternalPackages: ["bcryptjs"],
};

export default nextConfig;
