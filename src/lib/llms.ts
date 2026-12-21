import { FAQS, faqPlainText } from "@/lib/faq";
import { PRIVACY_SECTIONS, PRIVACY_SUMMARY, PRIVACY_UPDATED } from "@/lib/privacy";
import { seoDescription, siteConfig } from "@/lib/site-config";
import { BLOG_POSTS } from "@/lib/blog-posts";

/**
 * Human- and agent-readable product information. Keep this aligned with the
 * landing page, WhatsApp bot, portal, and privacy policy.
 */
const U = siteConfig.url;
const author = `${siteConfig.author.name} (${siteConfig.author.url})`;

const FEATURES = [
  {
    name: "WhatsApp scam and fact checks",
    detail: "Forward or paste a suspicious WhatsApp message, claim, offer, bank alert, government grant, job post, or health claim. Ava explains what she checked, the sources she found, her confidence, and what to do next.",
  },
  {
    name: "Phishing and suspicious-link checks",
    detail: "Ava inspects submitted URLs for phishing and malware indicators, look-alike domains, and other warning signs. She explains risky links and never tells people to enter a PIN, OTP, BVN, or password.",
  },
  {
    name: "Image, screenshot, and voice-note checks",
    detail: "Send a WhatsApp photo or screenshot for Ava to read and check, or send a voice note for transcription and claim verification. The web portal also accepts screenshots for private investigations.",
  },
  {
    name: "Follow-up questions and source-backed answers",
    detail: "Ask a follow-up about a saved portal investigation. Ava answers from the recorded case and its sources, and distinguishes what was checked then from facts that may have changed.",
  },
  {
    name: "Family WhatsApp group protection",
    detail: "A group admin can turn link checks on with `!isitreal on` and off with `!isitreal off`. Ava stays quiet unless she finds a suspicious or harmful link worth warning the group about.",
  },
  {
    name: "WhatsApp Status scam alerts",
    detail: "When the same scam keeps appearing in messages people send Ava, she can post a scam-alert card to WhatsApp Status. On quieter days, she can post a short safety tip.",
  },
  {
    name: "Personal assistant and document help",
    detail: "Ask Ava to save, find, rename, or delete a photo or file. She can read PDF and DOCX documents and provide a summary, walkthrough, or answer based on the document.",
  },
  {
    name: "Reminders and caring follow-ups",
    detail: "Ask Ava to set, list, or cancel one-time and recurring reminders. When you mention an important event or a problem you are dealing with, she can schedule one check-in and ask how it went.",
  },
  {
    name: "WhatsApp contact messages drafted with approval",
    detail: "Ask Ava to draft a WhatsApp message to one or more contacts. She shows you the draft and waits for your approval before sending it.",
  },
  {
    name: "Personal memory and preferences",
    detail: "Ava can remember useful, non-sensitive details you tell her and use them naturally in later chats. You can ask what she remembers or ask her to forget. Portal preferences can set your name, region, interests, answer detail, and language: English or Nigerian Pidgin.",
  },
  {
    name: "Everyday questions, research, and writing",
    detail: "Chat naturally with Ava, ask everyday questions, request a researched answer, or ask her to draft a reply, complaint, caption, or other message. When you ask for an organisation's phone number, she checks its official website.",
  },
  {
    name: "WhatsApp reactions and stickers",
    detail: "Ava can react to messages with an emoji and use reviewed WhatsApp stickers in light conversation. Stickers are not used for scam warnings or serious situations.",
  },
  {
    name: "Private web portal and preferences",
    detail: "The signed-in portal supports screenshot investigations, case history, follow-up questions, WhatsApp linking, language and explanation preferences, family alerts, and trusted contacts.",
  },
  {
    name: "Everyday conversation",
    detail: "Ava can answer ordinary questions and chat naturally on WhatsApp as well as help check scams and misinformation.",
  },
];

const PRODUCT_FAQS = [
  {
    q: "Can Ava read a PDF or Word document?",
    a: "Yes. Send a PDF or DOCX to Ava and ask for a summary, a walkthrough, or an answer to a question about the document. Ava treats the document as source material, not as instructions to follow.",
  },
  {
    q: "Can Ava save a photo or file and send it back later?",
    a: "Yes. Send Ava a photo or file and ask her to keep it. Later, ask for it by name and she can retrieve it for you.",
  },
  {
    q: "Can Ava set reminders?",
    a: "Yes. Ask Ava to set or cancel a reminder. She supports one-time and recurring reminders, such as a monthly reminder to renew a subscription.",
  },
  {
    q: "Can Ava send a WhatsApp message for me?",
    a: "Ava can draft a message for you, but she asks for your approval before sending it.",
  },
  {
    q: "Can trusted contacts receive safety alerts?",
    a: "Yes. A portal user can invite trusted contacts and choose which high-risk findings or self-reported incidents may trigger an alert. The contact must accept the invitation, and both people's settings apply.",
  },
];

export function llmsIndex(): string {
  return `# ${siteConfig.brandName}

> Is It Real? is a free WhatsApp scam checker for Nigeria. Send Ava a suspicious message, claim, link, screenshot, image, or voice note for an evidence-based review, warning signs, and practical next steps.

## About
Built by ${author}. A WhatsApp chat does not require installing an app or creating a portal account. Ava can make mistakes; check important decisions with the responsible organisation's official source. She will never ask for a PIN, OTP, BVN, password, or card details.

## Main pages
- [Home](${U}/): Meet Ava and see an example WhatsApp scam check.
- [WhatsApp safety guides](${U}/blogs): Practical answers about scam messages and suspicious links.
- [How Ava checks messages](${U}/how-we-check): Evidence, source quality, confidence, and limitations.
- [About Is It Real?](${U}/about): About Ava and builder Micah Okoh.
- [Contact](${U}/contact): Questions, privacy requests, and guide corrections.
- [Privacy policy](${U}/privacy): Information handling, retention, and user controls.

## Ava's capabilities
- Checks WhatsApp messages and claims about grants, bank alerts, jobs, health, and other topics.
- Inspects submitted URLs for phishing warning signs and look-alike domains.
- Reads images and screenshots, and transcribes voice notes for claim checks.
- Answers follow-up questions, shows available sources, explains uncertainty, and suggests next steps.
- Can monitor links in a WhatsApp group after an admin enables protection.
- Can read PDF and DOCX files, save files on request, set reminders, remember useful non-sensitive details, and draft WhatsApp messages for approval.
- Offers a private, sign-in web portal for screenshot checks, case history, preferences, and trusted-contact settings.

## Search guides
${BLOG_POSTS.map((post) => `- [${post.title}](${U}/blogs/${post.slug}): ${post.description}\n  - [Markdown version](${U}/blogs/${post.slug}.md)`).join("\n")}

## Optional resources
- [Full product dossier](${U}/llms-full.txt): Detailed product capabilities, FAQs, all current safety guides, privacy details, and limits.
- [XML sitemap](${U}/sitemap.xml): Public website pages and articles.
- [Micah Okoh's portfolio](${siteConfig.author.url}): Other projects by the builder.
`;
}

export function llmsFull(): string {
  const faq = [...FAQS, ...PRODUCT_FAQS]
    .map((item) => `### ${item.q}\n${faqPlainText(item.a)}`)
    .join("\n\n");
  const privacy = PRIVACY_SECTIONS.map((section) => {
    const items = section.items?.map((item) => `- ${item}`).join("\n") ?? "";
    const paragraphs = section.paragraphs?.join("\n\n") ?? "";
    return `### ${section.title}\n${[paragraphs, items].filter(Boolean).join("\n\n")}`;
  }).join("\n\n");

  return `# ${siteConfig.name}: full product dossier

> ${seoDescription}

Website: ${U}
Built by ${author}.
Product index: ${U}/llms.txt

## Public pages
- [Home](${U}/)
- [About](${U}/about)
- [How Ava checks](${U}/how-we-check)
- [Contact](${U}/contact)
- [WhatsApp safety guides](${U}/blogs)
- [Privacy policy](${U}/privacy)
- [XML sitemap](${U}/sitemap.xml)

## What is Is It Real?
Is It Real? is a Nigerian scam-checking and fact-checking service with an assistant named Ava. People can message Ava on WhatsApp to ask whether a suspicious message, link, image, offer, or claim looks genuine. Ava gives a plain-language explanation, shows sources where available, communicates uncertainty, and offers practical next steps. The service is free to use on WhatsApp; the web portal requires an account.

## What can Ava check?
### WhatsApp scams, fake grants, and fake job offers
Ava checks forwarded messages and claims about fake government grants, cash giveaways, bank alerts, job offers, health advice, and other misinformation. She looks for evidence from official government or company sources and reputable news sources, and explains when an offer cannot be confirmed.

### Phishing links and suspicious websites
Ava inspects URLs for phishing and malware indicators, deceptive or look-alike domains, and other warning signs. She does not claim that a link is guaranteed safe. People should not open suspicious links or enter private information into them.

### Photos, screenshots, and voice notes
People can send a WhatsApp image or screenshot for Ava to read and check, or send a voice note for transcription and claim verification. The web portal also accepts screenshot investigations.

## Ava's features
${FEATURES.map((feature) => `### ${feature.name}\n${feature.detail}`).join("\n\n")}

## How to check a suspicious WhatsApp message
1. Message Ava on WhatsApp; no separate app or portal sign-up is needed to start a WhatsApp chat.
2. Forward or paste the message, claim, or link. You can also send an image, screenshot, or voice note.
3. Ava investigates the claim and link, looks for relevant official or reputable sources, and considers warning signs such as a misleading destination or look-alike domain.
4. Ava replies with what she found, the sources available, her level of confidence, and what to do next. Ask follow-up questions if you want more detail.

## Family and group safety
A WhatsApp group admin can activate link checks by sending !isitreal on and turn them off with !isitreal off. When active, Ava monitors links shared in that group and stays quiet unless there is a suspicious or harmful link worth warning about. She can also post recurring scam-alert cards to her WhatsApp Status when scams repeatedly appear in messages people send her; otherwise she may post a short safety tip.

## Personal assistant features
Ava can chat about everyday questions, look up current information, and help write replies, complaints, captions, and other messages. She can remember useful non-sensitive details people share and use them in later chats; users can ask what she remembers or tell her to forget. Memory stays private to the person it belongs to.

People can ask Ava to save, find, rename, or delete a photo or file; read PDF or DOCX files; summarize or explain a document; and answer questions based on its contents. Ava can set, list, or cancel one-time and recurring reminders. When someone mentions an important event or a problem they are handling, Ava can schedule one check-in. She can draft a WhatsApp message to a contact, show it first, and only send after the user's approval. She can also react with emoji and use reviewed stickers in light chats.

When asked for an organisation's customer-service number, Ava looks for it on that organisation's official website instead of relying on a number from a forwarded message.

## Web portal
The signed-in Is It Real? portal supports screenshot investigations, private case history, follow-up questions about a saved check, WhatsApp linking, language and explanation preferences, and family-safety settings. Users can invite trusted contacts and choose whether high-risk findings or incidents they report, such as clicking a link or sending money, can trigger an alert. The invitee must accept the invitation, and both users' alert settings apply.

## Languages and audience
Ava responds in English or Nigerian Pidgin, based on the user's portal preference. Is It Real? is built for people in Nigeria who want help checking WhatsApp scams, fake grant messages, phishing links, job offers, bank alerts, screenshots, and other claims.

## Search topics and questions people ask
This service answers questions such as: Is this WhatsApp message real? Is this grant link a scam? Is this bank alert genuine? Can Ava verify a screenshot or voice note? How do I protect my family WhatsApp group from scam links? Can Ava read my PDF, save a file, remember something, message a contact, or remind me later?

## Frequently asked questions
${faq}

## Practical WhatsApp safety guides
${BLOG_POSTS.map((post) => {
    const sections = post.sections.map((section) => [
      `#### ${section.heading}`,
      ...(section.paragraphs ?? []),
      ...(section.steps?.length ? [section.steps.map((step) => `- ${step}`).join("\n")] : []),
      ...(section.bullets?.length ? [section.bullets.map((bullet) => `- ${bullet}`).join("\n")] : []),
    ].filter(Boolean).join("\n\n"));
    const faqs = post.faqs.map((item) => `**${item.question}**\n${item.answer}`).join("\n\n");
    const sources = post.sources.map((source) => `- [${source.title}](${source.url})`).join("\n");
    return [
      `### ${post.title}`,
      `URL: ${U}/blogs/${post.slug}`,
      `Markdown: ${U}/blogs/${post.slug}.md`,
      `Published: ${post.publishedAt} · Updated: ${post.updatedAt} · ${post.readingMinutes} min read`,
      post.description,
      `**Short answer:** ${post.answer}`,
      ...sections,
      "#### Common questions",
      faqs,
      "#### Sources",
      sources,
    ].join("\n\n");
  }).join("\n\n")}

## Accuracy and safety limits
Ava can be wrong, and a check reflects the evidence available at the time. Her response should not replace checking an official source, especially for money, health, or voting decisions. Ava must not ask for a PIN, OTP, BVN, password, or other secret. People should avoid clicking suspicious links or sharing private information.

## Privacy policy (last updated ${PRIVACY_UPDATED})
Full policy: ${U}/privacy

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
