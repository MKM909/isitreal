import { FAQS, faqPlainText } from "@/lib/faq";
import { PRIVACY_SECTIONS, PRIVACY_SUMMARY, PRIVACY_UPDATED } from "@/lib/privacy";
import { seoDescription, siteConfig } from "@/lib/site-config";

/**
 * llms.txt (llmstxt.org) and its full dossier, built from the same data the pages render,
 * so AI crawlers and agents always read what people see.
 */
const U = siteConfig.url;
const author = `${siteConfig.author.name} (${siteConfig.author.url})`;

const FEATURES = [
  "Spots phishing: catches fake links and look-alike sites before you tap them.",
  "Checks the right sources: official sites and news outlets from your country.",
  "Always on: awake 24/7, even when the scam lands at 3 AM.",
  "Family group mode: add Ava to a WhatsApp group; a group admin sends !isitreal on. She stays quiet and only speaks up when someone shares a suspicious or harmful link.",
  "Voice notes: send a voice note and Ava transcribes and checks the claim.",
  "Scam alerts on Status: when the same scam keeps turning up in what people forward, Ava posts a scam alert card to her WhatsApp Status so everyone who chats with her is warned. Quiet days get a short safety tip.",
  "Personal assistant: send a photo or document and say \"keep this\"; later ask \"send me my NIN slip\" and Ava sends it back. She also sets reminders (\"remind me every month on the 25th to renew DSTV\") and checks in on plans you mention.",
  "Messages for you: \"tell David I'll be late\". Ava drafts the message and only sends it after you say yes.",
  "Web portal: screenshot checks, private case history, family alerts and trusted contacts.",
];

export function llmsIndex(): string {
  return `# ${siteConfig.name}

> ${seoDescription}

Website: ${U}
Built by ${author}.

## Docs
- [Full product dossier (llms-full.txt)](${U}/llms-full.txt): How Ava works, features, FAQ, limits and the full privacy policy in one plain-text file.

## Pages
- [Home](${U}/): What Is It Real? does, a sample conversation with Ava, features, platforms and FAQ.
- [Privacy policy](${U}/privacy): What is collected, which providers process it, retention, and how to delete your data.
- [Message Ava on WhatsApp](${siteConfig.whatsappUrl}): Start a check by forwarding or pasting the suspicious message. No app or sign-up needed.
- [Web portal](${U}/portal): Signed-in area for screenshot checks, case history, family alerts and trusted contacts (private, not indexed).

## Optional
- [Sitemap](${U}/sitemap.xml)
- [Builder's portfolio](${siteConfig.author.url}): Other projects by ${siteConfig.author.name}.
`;
}

export function llmsFull(): string {
  const faq = FAQS.map((f) => `### ${f.q}\n${faqPlainText(f.a)}`).join("\n\n");
  const privacy = PRIVACY_SECTIONS.map((s) => {
    const items = s.items?.map((i) => `- ${i}`).join("\n") ?? "";
    const paras = s.paragraphs?.join("\n\n") ?? "";
    return `### ${s.title}\n${[paras, items].filter(Boolean).join("\n\n")}`;
  }).join("\n\n");

  return `# ${siteConfig.name}: full product dossier

> ${seoDescription}

Website: ${U}
Built by ${author}.
Index: ${U}/llms.txt

## Quick facts
- Product: ${siteConfig.name}, an AI fact-checking assistant named Ava.
- Where it runs: WhatsApp (primary) and the web portal at ${U}/portal.
- Who it is for: people in Nigeria dealing with WhatsApp scams, fake government grants, fake job offers, phishing links and health misinformation.
- Price: free.
- Languages: English today; Nigerian Pidgin is being tested.
- Start a check: ${siteConfig.whatsappUrl}

## The problem
Every day, many Nigerians fall for WhatsApp messages promising free money and gifts, such as fake federal government grants, fake job offers that ask for a "processing fee", and fake bank verification pages that steal OTPs. These scams steal data, account details and money. Health misinformation spreads the same way through family groups.

## How it works
1. Message Ava on WhatsApp.
2. Forward or paste the message, link or claim you are unsure about (or send a voice note).
3. Ava investigates: she checks official government and company sites and trusted news outlets from your country, and inspects links against phishing and malware lists and for look-alike domains.
4. She replies with a verdict, the sources she used, how confident she is, and what to do next.

## Features
${FEATURES.map((f) => `- ${f}`).join("\n")}

## FAQ

${faq}

## Limits
Ava can be wrong. She always shows her sources and confidence. For anything involving money, health or voting, confirm with the official source she points you to. Ava will never ask for a PIN, OTP, BVN or password.

## Privacy policy (last updated ${PRIVACY_UPDATED})
Full page: ${U}/privacy

${PRIVACY_SUMMARY}

${privacy}
`;
}

export function textResponse(body: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400",
    },
  });
}
