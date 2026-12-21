/**
 * Privacy policy content. One source for the /privacy page and llms-full.txt, so what
 * people read and what agents read never drift apart. Keep it true to the code: when a
 * new processor or data type is added, update this file.
 */
export const PRIVACY_UPDATED = "21 December 2026";
export const PRIVACY_UPDATED_ISO = "2026-12-21";

export type PrivacySection = { id: string; title: string; paragraphs?: string[]; items?: string[] };

export const PRIVACY_SUMMARY =
  "Ava only sees what you send her. Your checks are private to you, they are never sold or used for ads, and you can delete everything at any time: send !forget to Ava on WhatsApp, or delete cases in the portal.";

export const PRIVACY_SECTIONS: PrivacySection[] = [
  {
    id: "who-we-are",
    title: "Who we are",
    paragraphs: [
      "Is It Real? is an independent project built by Micah Okoh in Nigeria. It runs Ava, an AI assistant that checks suspicious messages, links and claims on WhatsApp and on this website. This policy explains what we collect, why, who helps us process it, and the control you have over it. It is written to meet the Nigeria Data Protection Act 2023.",
    ],
  },
  {
    id: "what-we-collect",
    title: "What we collect",
    items: [
      "What you send Ava: the messages, links, claims, screenshots and voice notes you forward or paste, and Ava's replies.",
      "WhatsApp details: your phone number or WhatsApp ID and display name, so Ava can reply to you and keep your checks together.",
      "Account details, if you use the portal: your email address and a securely hashed password, plus the preferences you set.",
      "Files you ask Ava to keep: photos and documents you send with “keep this”, with the names you give them.",
      "PDFs and Word documents you ask Ava to read: their extracted text, plus page or embedded images sent for OCR when needed. Ava does not read them until you ask.",
      "Reminders you set and check-ins Ava plans, such as “remind me on the 25th to renew DSTV”, with the time they are due.",
      "Contacts you ask Ava to message for you: the names and numbers you share, and the message she sends after you confirm it.",
      "Trusted contacts and family alerts you choose to set up, including the names and email addresses or numbers you enter.",
      "Family groups where an admin has turned Ava on: Ava reads new messages to spot suspicious or harmful links. She does not keep a record of the group's conversation. When someone talks to Ava directly in a group, that exchange is saved to their own private history so they can follow up in a private chat.",
      "Basic technical logs (such as request times and errors) kept by our hosting provider to keep the service running and secure.",
    ],
  },
  {
    id: "what-we-dont-collect",
    title: "What we never ask for",
    paragraphs: [
      "Ava will never ask for your PIN, OTP, BVN, card details or passwords. Do not send them. If something claiming to be Ava asks for them, it is a scam. We do not run advertising trackers on this site.",
    ],
  },
  {
    id: "how-we-use-it",
    title: "How we use it",
    items: [
      "To investigate what you send and reply with a verdict, sources and next steps.",
      "To remember context from earlier checks so Ava can answer follow-up questions without you repeating yourself.",
      "To keep the files you save, find them again when you ask, and send you reminders and check-ins.",
      "To post scam alerts and safety tips to Ava's WhatsApp Status. Alerts describe a general trick that several people reported. They never name you, quote your messages or include your number. Everyone who has chatted with Ava can see her Status, the same way your contacts see yours.",
      "If we publish a specific scam-pattern guide, it will rely on public evidence. We will not reproduce a private message or publish a sender's name, phone number, or other identifying details.",
      "To send family alerts, invitations and messages to contacts that you ask for.",
      "To keep the service secure, prevent abuse and fix problems.",
    ],
    paragraphs: [
      "We do not sell your data, use it for advertising, or share it with anyone except the service providers below, who process it only to run Is It Real?. We may disclose information if the law requires it.",
    ],
  },
  {
    id: "providers",
    title: "Who helps us run it",
    paragraphs: ["Parts of what you send pass through these providers to make a check work:"],
    items: [
      "WhatsApp (Meta): carries messages between you and Ava.",
      "Google Gemini, with DeepSeek as a backup: the AI models that read your messages and, when you ask Ava to read a PDF or Word document, the extracted document text and page images needed to read it. We use Google's free Gemini API tier, under which Google may use what is sent to improve its products, and human reviewers may read it. This is one more reason never to send Ava passwords, PINs or OTPs.",
      "Groq: turns voice notes into text.",
      "Brave Search: runs the web searches Ava uses to find sources. Search queries are built from your claim, not your identity.",
      "Google Safe Browsing: checks links against known phishing and malware lists.",
      "Supabase: stores accounts, cases and Ava's memory, and handles sign-in.",
      "Cloudinary: stores screenshots, Status cards and the files you ask Ava to keep.",
      "Vercel: hosts this website and its servers.",
    ],
  },
  {
    id: "international-transfers",
    title: "Where your data goes",
    paragraphs: [
      "Some of these providers process data outside Nigeria, including in the United States, the European Union and China (DeepSeek, when it is used as the backup model). We use providers that protect data in transit with encryption and only send them what a check needs.",
    ],
  },
  {
    id: "retention",
    title: "How long we keep it",
    paragraphs: [
      "We keep your checks, Ava's memory of them, your saved files and your reminders until you delete them, so they stay useful to you. Portal accounts stay until you ask us to close them. Hosting logs are kept for a short time by the hosting provider and then removed.",
    ],
  },
  {
    id: "your-rights",
    title: "Your control and your rights",
    items: [
      "Delete everything from WhatsApp: send !forget to Ava. This removes your WhatsApp identity, your cases, Ava's memory of you, your saved files and reminders, and takes you off her Status audience.",
      "Delete a single saved file by asking Ava, for example “delete my NIN slip”.",
      "Delete individual cases from the portal at any time.",
      "Ask for a copy of your data, a correction, or for your portal account to be closed, using the contact details below.",
      "Under the Nigeria Data Protection Act 2023 you can also object to processing, withdraw consent, and complain to the Nigeria Data Protection Commission (ndpc.gov.ng).",
    ],
  },
  {
    id: "security",
    title: "Security",
    paragraphs: [
      "Data is encrypted in transit, portal passwords are hashed by our sign-in provider, and each person's cases are only readable by them. No system is perfectly secure, so please do not send Ava anything you would not want stored.",
    ],
  },
  {
    id: "children",
    title: "Children",
    paragraphs: ["Is It Real? is not meant for children under 13, and we do not knowingly collect their data."],
  },
  {
    id: "accuracy",
    title: "Ava can be wrong",
    paragraphs: [
      "Ava is an AI assistant, not a legal, medical or financial adviser. She shows her sources and confidence so you can judge for yourself. For anything involving money, health or voting, confirm with the official source.",
    ],
  },
  {
    id: "contact",
    title: "Contact us",
    paragraphs: [
      "Questions about your data, a request to see, correct or delete it, or something that looks wrong? Email okohmicah00@gmail.com or message Ava on WhatsApp. We aim to reply within a few days.",
    ],
  },
  {
    id: "changes",
    title: "Changes to this policy",
    paragraphs: [
      "If we change how we handle data, we will update this page and the date at the top. Big changes will be announced on the site before they take effect.",
    ],
  },
];
