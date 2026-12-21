/** Landing-page FAQ. Text in `backticks` renders as code; the schema gets it without them. */
export const FAQS: { q: string; a: string }[] = [
  {
    q: "What is Is It Real?",
    a: "A fact-checking assistant called Ava that lives on WhatsApp. Forward her a message, link or claim and she tells you what she checked, where she looked, how sure she is, and what to do next.",
  },
  {
    q: "How do I use it?",
    a: "Message Ava on WhatsApp and forward or paste the thing you're unsure about. No app to install and no sign-up needed to chat.",
  },
  {
    q: "Can Ava check screenshots?",
    a: "Yes. Send Ava an image or screenshot on WhatsApp and she can read and check it. You can also submit a screenshot through the web portal.",
  },
  {
    q: "Can I add Ava to my family group?",
    a: "Yes. Add Ava to the group, then a group admin sends `!isitreal on`. She stays quiet and only speaks up when someone shares a suspicious or harmful link. Send `!isitreal off` to stop.",
  },
  {
    q: "Is Ava always right?",
    a: "No checker is. Ava shows you her sources and how confident she is. For anything involving money, health or voting, confirm with the official source she points you to.",
  },
  {
    q: "What happens to what I send?",
    a: "Your checks are private to you, and you can delete them from the portal at any time. Never send Ava your PIN, OTP, BVN or passwords. She will never ask for them.",
  },
  {
    q: "What languages does Ava speak?",
    a: "Ava can reply in English or Nigerian Pidgin. Choose your preferred language in the web portal.",
  },
];

export const faqPlainText = (a: string) => a.replace(/`/g, "");
