const whatsappNumber = (
  process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "2349135118669"
).replace(/\D/g, "");

export const siteConfig = {
  name: "Is It Real?",
  tagline: "Check it before you trust it.",
  description:
    "Send a message, screenshot, link, or claim to an AI investigation agent. See what it checked, where it looked, and what to do next.",
  whatsappNumber,
  whatsappUrl: `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    "Hi, I want to check something suspicious."
  )}`,
};
