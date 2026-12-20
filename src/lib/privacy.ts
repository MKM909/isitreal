/**
 * Privacy policy content. One source for the /privacy page and llms-full.txt, so what
 * people read and what agents read never drift apart. Keep it true to the code: when a
 * new processor or data type is added, update this file.
 */
export const PRIVACY_UPDATED = "20 December 2026";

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
      "To send family alerts and invitations you ask for.",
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
      "DeepSeek: the AI model that reads your message and writes Ava's answer.",
      "Groq: turns voice notes into text.",
      "Brave Search: runs the web searches Ava uses to find sources. Search queries are built from your claim, not your identity.",
      "Google Safe Browsing: checks links against known phishing and malware lists.",
      "Supabase: stores accounts, cases and Ava's memory, and handles sign-in.",
      "Cloudinary: stores screenshots and files you send.",
      "Vercel: hosts this website and its servers.",
    ],
  },
  {
    id: "international-transfers",
    title: "Where your data goes",
    paragraphs: [
      "Some of these providers process data outside Nigeria, including in the United States, the European Union and China. We use providers that protect data in transit with encryption and only send them what a check needs.",
    ],
  },
  {
    id: "retention",
    title: "How long we keep it",
    paragraphs: [
      "We keep your checks and Ava's memory of them until you delete them, so your history stays useful to you. Portal accounts stay until you ask us to close them. Hosting logs are kept for a short time by the hosting provider and then removed.",
    ],
  },
  {
    id: "your-rights",
    title: "Your control and your rights",
    items: [
      "Delete everything from WhatsApp: send !forget to Ava. This removes your WhatsApp identity, your cases, Ava's memory of you and files you sent.",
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
