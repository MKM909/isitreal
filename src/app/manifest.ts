import type { MetadataRoute } from "next";
import { siteConfig, sitePath } from "@/lib/site-config";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteConfig.brandName,
    short_name: siteConfig.name,
    description: siteConfig.description,
    start_url: sitePath("/"),
    display: "standalone",
    background_color: "#f7f7f7",
    theme_color: "#f7f7f7",
    icons: [
      { src: sitePath("/icon-192.png"), sizes: "192x192", type: "image/png" },
      { src: sitePath("/icon-512.png"), sizes: "512x512", type: "image/png" },
    ],
  };
}
