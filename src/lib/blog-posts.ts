import { siteConfig } from "@/lib/site-config";

export type BlogSection = {
  heading: string;
  paragraphs?: string[];
  steps?: string[];
  bullets?: string[];
};

export type BlogFaq = { question: string; answer: string };

export type BlogArticle = {
  slug: string;
  title: string;
  description: string;
  excerpt: string;
  publishedAt: string;
  updatedAt: string;
  readingMinutes: number;
  tags: string[];
  image: { src: string; alt: string };
  answer: string;
  sections: BlogSection[];
  faqs: BlogFaq[];
  sources: { title: string; url: string }[];
};

const chatImage = "https://res.cloudinary.com/drstfd8gs/image/upload/f_auto,q_auto,w_720/isitreal/hero/ava-chat-forward.webp";
const resultImage = "https://res.cloudinary.com/drstfd8gs/image/upload/f_auto,q_auto,w_720/isitreal/hero/ava-chat-scam.webp";
const today = "2026-12-21";

export const BLOG_POSTS: BlogArticle[] = [
  {
    slug: "check-whatsapp-link-real",
    title: "How to Check If a WhatsApp Link Is Real Before You Click",
    description: "Not sure if a WhatsApp link is real? Check the sender and full domain without opening it. Learn the warning signs and when to ask Ava.",
    excerpt: "A link can look familiar and still lead somewhere fake. Here is how to check the full domain, spot pressure tactics, and verify the message without opening it.",
    publishedAt: today,
    updatedAt: today,
    readingMinutes: 4,
    tags: ["WhatsApp safety", "phishing links", "Nigeria"],
    image: { src: chatImage, alt: "Ava on WhatsApp reviewing a forwarded message with a suspicious claim link" },
    answer: "Do not open an unexpected WhatsApp link just to see where it goes. Check the full domain, confirm the claim through the organisation's official website or app, and ask Ava to inspect the link if you are still unsure. HTTPS by itself does not prove a site is genuine.",
    sections: [
      {
        heading: "Read the whole web address, not just the message around it",
        paragraphs: [
          "Scammers can put a convincing name next to a link while the actual web address points somewhere else. A familiar logo, a friend's forwarded message, or words like “official claim” do not verify the destination.",
          "Look at the part immediately before the first single slash after the domain. For example, in `https://support.example.com/claim`, the host is `support.example.com`. A longer address such as `example.com.fake-site.test` belongs to `fake-site.test`, not `example.com`.",
          "Shortened links hide the destination. Do not click one to expand it. If the offer matters, open the organisation's official app or type its known website address yourself, then look for the same announcement there.",
        ],
      },
      {
        heading: "Check the sender and the claim separately",
        paragraphs: [
          "A message can come from someone you know and still be wrong: their account may be compromised, or they may have forwarded a rumour without checking it. Contact the person through a separate chat if the message is unusual.",
          "Then verify the claim on the organisation's own website, app, or verified communication channel. Do not use a phone number or support link supplied only by the suspicious message.",
        ],
        bullets: [
          "Be cautious when a message says you must act immediately or lose an offer.",
          "Treat requests for a PIN, password, OTP, BVN, card details, or an upfront fee as a serious warning sign.",
          "Compare the exact domain with the organisation's real domain. Small spelling changes and extra words can be meaningful.",
        ],
      },
      {
        heading: "Does HTTPS mean the link is safe?",
        paragraphs: [
          "No. HTTPS encrypts the connection between your browser and a website; it does not prove who owns the website or whether its offer is honest. A scam site can also use HTTPS.",
          "The Central Bank of Nigeria advises people not to click suspicious message links and to verify senders directly. If you paste a link to Ava, she can look for warning signs and explain what she found, but no automated check can guarantee a link is safe.",
        ],
      },
    ],
    faqs: [
      { question: "Can I check a WhatsApp link without opening it?", answer: "Yes. Inspect or copy the address without visiting it, verify the claim using the organisation's official site or app, or send the link to Ava for a second look." },
      { question: "Can Ava guarantee that a link is safe?", answer: "No. Ava can identify warning signs and explain evidence she finds, but a check cannot guarantee that a website is safe." },
    ],
    sources: [
      { title: "Central Bank of Nigeria: Fraud and Scam Awareness", url: "https://www.cbn.gov.ng/supervision/cpdfraudandscam.html" },
      { title: "Central Bank of Nigeria: Safety Tips", url: "https://www.cbn.gov.ng/neff/safetytips.html" },
    ],
  },
  {
    slug: "is-this-nigerian-grant-message-real",
    title: "Is This Nigerian Grant Message Real? Check the WhatsApp Claim First",
    description: "A WhatsApp message promises a Nigerian government grant or free ₦50,000. Learn how to check the programme and link without sharing your details.",
    excerpt: "An amount or government logo cannot prove a grant is genuine. Verify the exact programme through the responsible agency before following a claim link or sharing information.",
    publishedAt: today,
    updatedAt: today,
    readingMinutes: 4,
    tags: ["government grant scam", "WhatsApp scams", "Nigeria"],
    image: { src: chatImage, alt: "Ava checking a WhatsApp message that claims a government grant is available through a link" },
    answer: "A WhatsApp claim about a government grant is not verified just because it names an agency, shows a logo, or promises ₦50,000. Find the exact programme on the responsible agency's official website or verified channel. Do not pay a fee or share an OTP, PIN, BVN, password, or bank details through a forwarded link.",
    sections: [
      {
        heading: "The amount alone cannot tell you whether a grant is real",
        paragraphs: [
          "Real public programmes can change, and a forwarded message may leave out important eligibility details. A claim that says “the government is giving everyone ₦50,000” needs to be checked against a specific, current programme announcement. Do not treat an old post, screenshot, or forwarded link as proof.",
          "Scammers often borrow government names and logos to make a message feel official. The EFCC has warned about phishing messages and fake websites that impersonate organisations and government agencies to collect sensitive or financial information.",
        ],
      },
      {
        heading: "How to verify a Nigerian grant offer safely",
        steps: [
          "Write down the exact programme name and the agency said to be running it.",
          "Open the agency's official website yourself or use its verified public channel. Do not follow the link in the forwarded message.",
          "Check that the announcement explains eligibility, dates, and how selected applicants are contacted. If you cannot find the same programme there, treat the message as unverified.",
          "If the message asks for a processing fee, PIN, password, OTP, BVN, or card details, stop and contact the agency using details from its official website.",
        ],
      },
      {
        heading: "Red flags in a grant message",
        bullets: [
          "“Claim now” language and a countdown meant to stop you checking.",
          "A web address that is shortened, misspelled, or unrelated to the named agency.",
          "A request to pay to register, unlock the money, or reserve a place.",
          "A request for an OTP, PIN, password, BVN, or bank-card details through a link or chat.",
          "An instruction to forward the message to several groups before you can apply.",
        ],
        paragraphs: [
          "Ava can check a forwarded grant message or its link and explain the warning signs she finds. Her result is a second look; confirm any real application through the responsible agency's official channel.",
        ],
      },
    ],
    faqs: [
      { question: "Is every WhatsApp grant message fake?", answer: "Not necessarily. The message needs to be checked against a current announcement from the responsible agency. A forwarded claim or logo by itself is not proof." },
      { question: "Should I pay a fee to claim a government grant?", answer: "Do not pay based only on a forwarded message. Verify the programme and its application process on the responsible agency's official website or verified channel." },
    ],
    sources: [
      { title: "EFCC: Beware of Rising Phishing Activities", url: "https://www.efcc.gov.ng/news/beware-of-rising-phishing-activities" },
      { title: "Central Bank of Nigeria: Fraud and Scam Awareness", url: "https://www.cbn.gov.ng/supervision/cpdfraudandscam.html" },
      { title: "Central Bank of Nigeria: Alert about fraudulent messages", url: "https://www.cbn.gov.ng/Out/2026/CCD/Press%20Release%20on%20Cyber%20Security.pdf" },
    ],
  },
  {
    slug: "clicked-whatsapp-phishing-link-what-to-do",
    title: "Clicked a WhatsApp Phishing Link? What to Do Next in Nigeria",
    description: "If you clicked a suspicious WhatsApp link, act calmly. Here are steps to take if you entered banking details, shared an OTP, or sent money.",
    excerpt: "Clicking a link does not automatically mean your account is compromised. The right next step depends on whether you entered details, downloaded anything, or sent money.",
    publishedAt: today,
    updatedAt: today,
    readingMinutes: 5,
    tags: ["phishing response", "online banking safety", "Nigeria"],
    image: { src: resultImage, alt: "Ava's WhatsApp reply explaining warning signs in a suspicious link" },
    answer: "Close the page and do not enter anything else. If you submitted bank details, a PIN, password, or OTP, contact your bank immediately through its official app, card number, or website. If you downloaded a file, do not open it; update your device security and run a scan. Save the message and transaction evidence.",
    sections: [
      {
        heading: "If you clicked but did not enter information",
        steps: [
          "Close the page. Do not download anything, approve a prompt, or continue a form.",
          "If a file downloaded, do not open it. Remove it and use your phone's built-in security tools or trusted security software to scan the device.",
          "Update your browser and phone operating system. Watch for unexpected sign-in prompts or account activity.",
          "Keep the WhatsApp message in case you need to report it, but do not forward the suspicious link as a warning to other people.",
        ],
        paragraphs: [
          "A click by itself does not tell you whether information was stolen. The risk is higher if you entered details, approved a login, installed an app, or downloaded and opened a file.",
        ],
      },
      {
        heading: "If you entered bank details, a password, or an OTP",
        paragraphs: [
          "Contact your bank immediately using its official app, a number printed on your bank card, or the bank's website that you type yourself. Tell them exactly what information you entered and ask what account or card protections they can apply. Do not call a number shown only in the suspicious message.",
          "Change any exposed password from the official service, not from the link you clicked. If you reused that password elsewhere, change it there too. Turn on two-step verification where it is available, and never share a new OTP with someone who calls you.",
          "The CBN advises customers to promptly report suspected fraud or compromised account information to their financial institution. If money moved, tell the bank the amount, time, and destination and ask about its fraud-reporting process.",
        ],
      },
      {
        heading: "If you sent money or installed an app",
        paragraphs: [
          "Call your bank through an official channel as soon as possible and request help with the transaction. Keep the receipt, recipient details, messages, and timestamps. Report suspected fraud to the appropriate authorities using contact information from their official websites.",
          "If you installed an app from the link, disconnect from sensitive accounts on that device, remove the app if you can do so safely, and get help from your phone manufacturer or a trusted technician. Do not install a “recovery” app recommended by the same person who sent the link.",
        ],
      },
    ],
    faqs: [
      { question: "Can my account be stolen just because I opened a link?", answer: "Not always. The risk depends on what happened next, such as entering credentials, approving a login, installing an app, or opening a downloaded file. Close the page and contact your bank if you entered financial details." },
      { question: "What if I shared an OTP?", answer: "Contact your bank immediately using its official app, card number, or website. Explain that you shared an OTP and ask them to secure the account. Do not share any more codes." },
    ],
    sources: [
      { title: "Central Bank of Nigeria: Fraud and Scam Awareness", url: "https://www.cbn.gov.ng/supervision/cpdfraudandscam.html" },
      { title: "Central Bank of Nigeria: Consumer Education and fraud reporting", url: "https://www.cbn.gov.ng/supervision/cpdconedu.html" },
      { title: "US Federal Trade Commission: Protect against, detect, and remove malware", url: "https://consumer.ftc.gov/articles/malware-how-protect-against-detect-and-remove-it" },
    ],
  },
  {
    slug: "check-whatsapp-bank-alert-real",
    title: "How to Check If a Bank Alert on WhatsApp Is Real",
    description: "Do not rely on a WhatsApp screenshot or forwarded bank alert. Check your account in your bank's official app and verify messages safely.",
    excerpt: "A screenshot or message that says money arrived is not proof of a deposit. Check the transaction in your own bank account through an official channel.",
    publishedAt: today,
    updatedAt: today,
    readingMinutes: 3,
    tags: ["fake bank alert", "WhatsApp scams", "Nigeria"],
    image: { src: resultImage, alt: "Ava checking a suspicious bank alert message and its shortened link" },
    answer: "Open your bank's official app or use a bank channel you already trust and check the account transaction history. Do not release goods, share an OTP, or click a verification link because of a screenshot or WhatsApp message alone.",
    sections: [
      {
        heading: "Check your own account, not the screenshot",
        paragraphs: [
          "A screenshot can be edited, and a message can be copied or impersonated. A claimed transfer is not confirmed until you can see the credit in your own account through your bank's official app, USSD service, website, or branch.",
          "If you are selling something, wait until the money appears in your account and confirm the amount and transaction status. Do not hand over goods because someone shows you an alert image or says the transfer is pending.",
        ],
      },
      {
        heading: "Spot pressure and link tricks",
        bullets: [
          "The sender says you must click a link to receive, reverse, or verify money.",
          "The link is shortened or the domain does not match your bank's real website.",
          "Someone asks you to read out an OTP, PIN, password, or card security code.",
          "The person pressures you to act before you have checked your balance or transaction history.",
        ],
        paragraphs: [
          "Banks do not need your OTP or PIN in a WhatsApp chat to confirm that a transfer reached your account. If a message claims to be from your bank, open the bank app yourself or use a number from the bank's official website or your card.",
        ],
      },
      {
        heading: "What to do if you already shared details",
        paragraphs: [
          "Contact your bank immediately through its official channel. Explain what you shared and ask how to secure your account. Save the message and report suspected fraud to the bank and relevant authorities.",
          "You can forward the message or link to Ava for a second look. She can explain the warning signs, but your bank's own account record is the source of truth for whether money was received.",
        ],
      },
    ],
    faqs: [
      { question: "Is a bank alert screenshot proof that money was paid?", answer: "No. Check the credit in your own account using your bank's official app, USSD service, website, or branch." },
      { question: "Should I send an OTP to confirm a transfer?", answer: "No. Never share your OTP, PIN, password, or card security code in WhatsApp or with someone who contacts you." },
    ],
    sources: [
      { title: "Central Bank of Nigeria: Fraud and Scam Awareness", url: "https://www.cbn.gov.ng/supervision/cpdfraudandscam.html" },
      { title: "Central Bank of Nigeria: Important BVN customer safety notice", url: "https://www.cbn.gov.ng/PaymentsSystem/BVN.html" },
    ],
  },
  {
    slug: "check-whatsapp-screenshot-or-voice-note",
    title: "Can I Check If a WhatsApp Screenshot, Image, or Voice Note Is Fake?",
    description: "Learn how Ava can read a WhatsApp screenshot, image, or voice note, what an AI check can reveal, and what still needs official verification.",
    excerpt: "Ava can read WhatsApp images and screenshots and transcribe voice notes. Use her findings as a starting point, then verify important claims with the original source.",
    publishedAt: today,
    updatedAt: today,
    readingMinutes: 4,
    tags: ["image fact-checking", "WhatsApp screenshots", "voice notes"],
    image: { src: chatImage, alt: "Ava reading a WhatsApp message screenshot and checking its linked claim" },
    answer: "Yes. Send Ava a WhatsApp screenshot or image and she can read visible text and check the claim. Send a voice note and she can transcribe it for a check. An AI can point out inconsistencies and search for corroboration, but it cannot prove who created an image or that every claim in it is true.",
    sections: [
      {
        heading: "What Ava can check in an image or screenshot",
        paragraphs: [
          "Ava can read visible words in a WhatsApp screenshot, poster, alert, or offer, then check the claim and any link she can identify. She can point out mismatched names, suspicious web addresses, urgent wording, or claims that do not match available sources.",
          "Send the clearest version you have, including the sender name and date when they matter. Keep surrounding context if it explains who sent the claim or what action it asks you to take. Cover private account details before you share an image.",
        ],
      },
      {
        heading: "What Ava can check in a voice note",
        paragraphs: [
          "Ava can turn a voice note into text and help check the claim being made. Transcription can get names, amounts, and accents wrong, so correct any important detail before relying on the answer.",
          "A confident voice is not proof that the speaker is who they claim to be. If someone asks for money, a code, or personal information, contact the person through a number you already know instead of replying to the request.",
        ],
      },
      {
        heading: "A useful AI check has limits",
        paragraphs: [
          "Image analysis can find clues, but it cannot guarantee that a photo is original, identify a person from their face, or confirm every event shown. Screenshots can be cropped or edited, and real images can be shared with false captions.",
          "For a money, health, or public-service claim, find the original announcement from the responsible organisation. Ava can provide a second look and show the evidence she found; confirm important decisions with the official source.",
        ],
      },
    ],
    faqs: [
      { question: "Can Ava check a screenshot sent on WhatsApp?", answer: "Yes. Send the screenshot to Ava and she can read its visible text and check the claim or link. You can also submit an image through the Is It Real? web portal." },
      { question: "Can an AI prove that an image is real?", answer: "No. Ava can describe what she sees and look for corroborating evidence, but an image check cannot prove who created a picture or that it has not been edited." },
    ],
    sources: [
      { title: "NITDA CERRT: Mobile phishing and messaging-app safety guidance", url: "https://cybersecurity.nitda.gov.ng/wp-content/uploads/2022/03/NITDA-CERRT-1.pdf" },
      { title: "Central Bank of Nigeria: Fraud and Scam Awareness", url: "https://www.cbn.gov.ng/supervision/cpdfraudandscam.html" },
    ],
  },
];

export function blogArticleMarkdown(post: BlogArticle): string {
  const sections = post.sections.flatMap((section) => [
    `## ${section.heading}`,
    ...(section.paragraphs ?? []),
    ...(section.steps?.length ? [section.steps.map((item, index) => `${index + 1}. ${item}`).join("\n")] : []),
    ...(section.bullets?.length ? [section.bullets.map((item) => `- ${item}`).join("\n")] : []),
  ]);
  const faqs = post.faqs.flatMap((faq) => [`### ${faq.question}`, faq.answer]);
  const sources = post.sources.map((source) => `- [${source.title}](${source.url})`);

  return [
    `# ${post.title}`,
    post.description,
    `By Micah Okoh · Published ${post.publishedAt} · Updated ${post.updatedAt} · ${post.readingMinutes} min read`,
    `Canonical HTML: ${siteConfig.url}/blogs/${post.slug}`,
    "## Short answer",
    post.answer,
    ...sections,
    "## Common questions",
    ...faqs,
    "## Sources and further reading",
    ...sources,
  ].join("\n\n");
}
