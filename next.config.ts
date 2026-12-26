import type { NextConfig } from "next";

const STATIC_ASSETS = "/:file*\\.(webp|png|jpg|jpeg|svg|ico|avif|woff2)";

const supabaseOrigin = (() => {
  try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin; } catch { return ""; }
})();

// Inline scripts stay allowed because Next.js bootstraps pages with them; everything else is locked
// to this site plus the few services it really uses. Dev mode also needs eval for hot reload.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""} https://cloud.umami.is`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://res.cloudinary.com",
  "font-src 'self' data:",
  `connect-src 'self' https://cloud.umami.is https://api-gateway.umami.dev ${supabaseOrigin} ${supabaseOrigin.replace(/^https:/, "wss:")}`.trim(),
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(process.env.NODE_ENV === "development" ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  // PDF page OCR uses this native addon at runtime; Turbopack cannot place its .node file in an ESM chunk.
  // pdfjs-dist loads its worker file from beside itself, so bundling it breaks every PDF read.
  serverExternalPackages: ["@napi-rs/canvas", "pdfjs-dist"],
  poweredByHeader: false,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }],
    // AVIF first, then WebP: the smallest files the browser accepts.
    formats: ["image/avif", "image/webp"],
    // Optimised images are cached for a year; once loaded they are not downloaded again.
    minimumCacheTTL: 31536000,
    deviceSizes: [360, 480, 640, 750, 828, 1080, 1280, 1920],
    imageSizes: [48, 64, 96, 128, 256, 384],
  },

  async rewrites() {
    return [{ source: "/blogs/:slug.md", destination: "/blog-markdown/:slug" }];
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
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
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
      {
        // X should revalidate the share image when its page card is fetched again.
        source: "/og-image-x.png",
        headers: [{ key: "Cache-Control", value: "public, max-age=0, must-revalidate" }],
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
