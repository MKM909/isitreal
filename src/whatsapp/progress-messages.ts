export const INITIAL_INVESTIGATION_ACKNOWLEDGEMENT =
  "Okay, let me check this for you. Give me a moment.";

// One message per investigation stage, sent as each stage starts, so the person can follow the work.
const PROGRESS_MESSAGES: Record<string, string> = {
  fact_check_sources: "Looking for existing fact-checks…",
  official_sources: "Checking official sources and programme pages…",
  news_sources: "Checking independent reporting…",
  link_check: "Checking the link for danger signs…",
  synthesis: "Almost done, putting it together…",
};

/**
 * At most two updates per check, at least 15s apart, and "almost done" only as the second one: four or
 * five bubbles in a row read like spam. Typing dots cover the gaps.
 */
export function createProgressMessageSelector(now: () => number = Date.now): (stage: string) => string | null {
  const sentStages = new Set<string>();
  let lastSentAt = -Infinity;
  return (stage) => {
    const message = PROGRESS_MESSAGES[stage];
    if (!message || sentStages.has(stage) || sentStages.size >= 2) return null;
    if (sentStages.size === 1 && now() - lastSentAt < 15_000) return null;
    if (sentStages.size === 0 && stage === "synthesis") return null;
    sentStages.add(stage);
    lastSentAt = now();
    return message;
  };
}

/** Short plain-English description used when a check stops before it can return findings. */
export function plainProgressStage(stage: string | undefined): string {
  switch (stage) {
    case "understanding": return "reading the message and separating the different offers";
    case "fact_check_sources": return "looking for earlier fact-checks";
    case "official_sources": return "checking official programme pages";
    case "news_sources": return "checking trusted news reports";
    case "link_check": return "checking the links and where they lead";
    case "synthesis": return "putting the findings together";
    case "search": return "looking up the answer";
    default: return "checking the information";
  }
}

/** Greetings that need no model call: answered instantly. */
export function instantGreetingReply(text: string): string | null {
  if (!/^(?:hi|hello|hey|hiya|howdy|yo|good (?:morning|afternoon|evening)|how far|wetin dey)(?: there| o| oo| bot)?[\s!.?👋]*$/i.test(text.trim())) return null;
  return "Hey! 👋 I'm Is It Real? Send me any message, claim, offer or link you're not sure about and I'll check it for you.";
}
