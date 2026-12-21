import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site-config";
import { BLOG_POSTS } from "@/lib/blog-posts";
import { PRIVACY_UPDATED_ISO } from "@/lib/privacy";

const sitePages = ["/about", "/how-we-check", "/contact"] as const;
const siteContentUpdated = "2026-12-21";

export default function sitemap(): MetadataRoute.Sitemap {
  const latestBlogUpdate = BLOG_POSTS.reduce(
    (latest, post) => (post.updatedAt > latest ? post.updatedAt : latest),
    BLOG_POSTS[0]?.updatedAt ?? "1970-01-01",
  );
  return [
    { url: siteConfig.url, lastModified: new Date(siteContentUpdated) },
    { url: `${siteConfig.url}/privacy`, lastModified: new Date(PRIVACY_UPDATED_ISO) },
    { url: `${siteConfig.url}/blogs`, lastModified: new Date(latestBlogUpdate) },
    ...sitePages.map((path) => ({ url: `${siteConfig.url}${path}`, lastModified: new Date(siteContentUpdated) })),
    ...BLOG_POSTS.map((post) => ({
      url: `${siteConfig.url}/blogs/${post.slug}`,
      lastModified: new Date(post.updatedAt),
      images: [post.image.src],
    })),
  ];
}
