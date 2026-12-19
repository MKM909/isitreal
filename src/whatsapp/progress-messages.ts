export const INITIAL_INVESTIGATION_ACKNOWLEDGEMENT =
  "Lemme verify that for you and tell you what I find.";

// One message per investigation stage, sent as each stage starts, so the person can follow the work.
const PROGRESS_MESSAGES: Record<string, string> = {
  claim_research: "🔎 Searching for evidence on this claim…",
  fact_check_sources: "📰 Checking Nigerian fact-checkers for an existing report…",
  official_sources: "🏛️ Checking the relevant official sources…",
  news_sources: "🗞️ Cross-checking trusted Nigerian news coverage…",
  link_check: "🔗 Checking where the link goes and looking for phishing warning signs…",
  synthesis: "🧠 Got some sources. Weighing what they actually support…",
};

export function createProgressMessageSelector(): (stage: string) => string | null {
  const sentStages = new Set<string>();
  return (stage) => {
    const message = PROGRESS_MESSAGES[stage];
    if (!message || sentStages.has(stage)) return null;
    sentStages.add(stage);
    return message;
  };
}

/** Greetings that need no model call: answered instantly. */
export function instantGreetingReply(text: string): string | null {
  if (!/^(?:hi|hello|hey|hiya|howdy|yo|good (?:morning|afternoon|evening)|how far|wetin dey)(?: there| o| oo| bot)?[\s!.?👋]*$/i.test(text.trim())) return null;
  return "Hey! 👋 I'm Is It Real? Send me any message, claim, offer or link you're not sure about and I'll check it for you.";
}
