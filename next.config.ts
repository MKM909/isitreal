import type { NextConfig } from "next";

const STATIC_ASSETS = "/:file*\\.(webp|png|jpg|jpeg|svg|ico|avif|woff2)";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }],
    // AVIF first, then WebP: the smallest files the browser accepts.
    formats: ["image/avif", "image/webp"],
    // Optimised images are cached for a year; once loaded they are not downloaded again.
    minimumCacheTTL: 31536000,
    deviceSizes: [360, 480, 640, 750, 828, 1080, 1280, 1920],
    imageSizes: [48, 64, 96, 128, 256, 384],
  },

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
      {
        // Files in /public are not content-hashed, so browsers revalidate after a week
        // while the CDN keeps serving its copy (and refreshes it in the background).
        source: STATIC_ASSETS,
        headers: [
          { key: "Cache-Control", value: "public, max-age=604800, s-maxage=31536000, stale-while-revalidate=31536000" },
        ],
      },
    ];
  },

  async redirects() {
    return [
      { source: "/privacy-policy", destination: "/privacy", permanent: true },
      { source: "/llm.txt", destination: "/llms.txt", permanent: true },
    ];
  },
};

export default nextConfig;
