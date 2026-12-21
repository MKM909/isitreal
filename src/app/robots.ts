import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site-config";

// Search engines and AI answer engines are welcome; private app routes are not.
const PRIVATE = ["/portal", "/auth", "/api/"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/llms.txt", "/llms-full.txt"], disallow: PRIVATE },
    sitemap: `${siteConfig.url}/sitemap.xml`,
    host: new URL(siteConfig.url).host,
  };
}
