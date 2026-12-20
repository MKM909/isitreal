import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site-config";

// Search engines and AI answer engines are welcome; private app routes are not.
const PRIVATE = ["/portal", "/auth", "/api/"];

const ALLOWED_BOTS = [
  // Search engines
  "Googlebot",
  "Google-Favicon",
  "Googlebot-Image",
  "Bingbot",
  // AI search / citation crawlers (ChatGPT Search, Claude, Perplexity, Copilot)
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Applebot",
  "Amazonbot",
  // Model-training crawlers, left open for discovery
  "GPTBot",
  "Google-Extended",
  "Applebot-Extended",
  "meta-externalagent",
  // Link-preview fetchers (WhatsApp, Facebook, X, LinkedIn, Slack, Telegram, Discord)
  "facebookexternalhit",
  "Facebot",
  "WhatsApp",
  "Twitterbot",
  "LinkedInBot",
  "Slackbot-LinkExpanding",
  "TelegramBot",
  "Discordbot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: ALLOWED_BOTS, allow: "/", disallow: PRIVATE },
      { userAgent: ["Bytespider", "CCBot"], disallow: "/" },
      { userAgent: "*", allow: ["/", "/llms.txt", "/llms-full.txt"], disallow: PRIVATE },
    ],
    sitemap: `${siteConfig.url}/sitemap.xml`,
    host: siteConfig.url,
  };
}
