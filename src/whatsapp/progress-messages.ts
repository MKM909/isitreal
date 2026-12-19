export const INITIAL_INVESTIGATION_ACKNOWLEDGEMENT =
  "Okay, let me check this for you. Give me a moment.";

// One message per investigation stage, sent as each stage starts, so the person can follow the work.
const PROGRESS_MESSAGES: Record<string, string> = {
  fact_check_sources: "Looking at what fact-checkers have said about it…",
  official_sources: "Checking official government and company pages…",
  news_sources: "Checking trusted Nigerian news…",
  link_check: "Checking the link for danger signs…",
  synthesis: "Almost done, putting it together…",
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
