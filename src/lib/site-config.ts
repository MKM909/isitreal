const whatsappNumber = (
  process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "2349135118669"
).replace(/\D/g, "");

export const siteConfig = {
  name: "Is It Real?",
  tagline: "Check it before you trust it.",
  description:
    "Send a message, screenshot, link, or claim to an AI investigation agent. See what it checked, where it looked, and what to do next.",
  /** Canonical origin. Every absolute URL (canonical, og:image, sitemap) is built from it. */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "https://isitreal.micahokoh.cv").replace(/\/$/, ""),
  author: { name: "Micah Okoh", url: "https://micahokoh.cv", x: "@micah_okoh" },
  whatsappNumber,
  whatsappUrl: `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    "Hi, I want to check something suspicious."
  )}`,
};

/** Longer pitch used for search snippets and link previews. */
export const seoDescription =
  "Is It Real? is a free AI fact-checker on WhatsApp. Forward Ava a suspicious message, link, screenshot or claim and she checks it against real sources, shows you where she looked and how sure she is, and tells you what to do next. Catch scams, fake news and phishing links before you share them.";

export const ogImage = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: "Is It Real? — Ava, the detective cat that fact-checks WhatsApp messages",
  type: "image/png",
};
