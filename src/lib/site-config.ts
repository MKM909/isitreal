const whatsappNumber = (
  process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "2349135118669"
).replace(/\D/g, "");

export const siteBasePath = "";

export const CANONICAL_SITE_URL = "https://isitreal.cv";

/** The public site address. The old Render host is only where the server runs, never what people see. */
export function canonicalSiteUrl(configured: string | undefined): string {
  const value = configured?.trim().replace(/\/$/, "");
  if (!value || /\.onrender\.com$/i.test(value)) return CANONICAL_SITE_URL;
  return value;
}

/** Prefix an app-local path with the production mount point. */
export function sitePath(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (!siteBasePath) return normalized;
  if (normalized === siteBasePath || normalized.startsWith(`${siteBasePath}/`)) return normalized;
  return normalized === "/" ? siteBasePath : `${siteBasePath}${normalized}`;
}

export const siteConfig = {
  name: "Is It Real?",
  brandName: "Is It Real? WhatsApp scam checker",
  productDescription: "Ava is Is It Real?'s WhatsApp scam checker for Nigeria.",
  tagline: "Check it before you trust it.",
  description:
    "Send a message, screenshot, link, or claim to an AI investigation agent. See what it checked, where it looked, and what to do next.",
  /** Canonical standalone domain. */
  url: canonicalSiteUrl(process.env.NEXT_PUBLIC_SITE_URL),
  author: { name: "Micah Okoh", url: "https://micahokoh.cv", x: "@micah_okoh" },
  whatsappNumber,
  whatsappUrl: `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    "Hi, I want to check something suspicious."
  )}`,
};

export function absoluteSiteUrl(path: string): string {
  const origin = new URL(siteConfig.url).origin;
  return new URL(sitePath(path), origin).toString();
}

/** Longer pitch used for search snippets and link previews. */
export const seoDescription =
  "Is It Real? WhatsApp scam checker for Nigeria. Send a suspicious message, link, screenshot, or voice note to Ava for evidence, warning signs, and next steps.";

export const ogImage = {
  url: absoluteSiteUrl("/og-image-x.png"),
  width: 1200,
  height: 630,
  alt: "Is It Real? — Ava, the detective cat that fact-checks WhatsApp messages",
  type: "image/png",
};
