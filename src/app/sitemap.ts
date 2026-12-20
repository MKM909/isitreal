import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site-config";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: siteConfig.url, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${siteConfig.url}/privacy`, lastModified: new Date("2026-12-20"), changeFrequency: "yearly", priority: 0.5 },
    { url: `${siteConfig.url}/llms.txt`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${siteConfig.url}/llms-full.txt`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
  ];
}
