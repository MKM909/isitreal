export const INITIAL_INVESTIGATION_ACKNOWLEDGEMENT =
  "Lemme verify that for you and tell you what I find.";

const PROGRESS_MESSAGES: Record<string, string> = {
  fact_check_sources: "I’m checking Nigerian fact-checkers for an existing report.",
  official_sources: "I’m checking the relevant official sources.",
  news_sources: "I’m cross-checking trusted Nigerian news coverage.",
  link_check: "I’m checking where the link goes and looking for phishing warning signs.",
  synthesis: "I found some sources. I’m checking what they actually support.",
};

export function createProgressMessageSelector(): (stage: string) => string | null {
  const sentStages = new Set<string>();
  let checkUpdatesSent = 0;

  return (stage) => {
    const message = PROGRESS_MESSAGES[stage];
    if (!message || sentStages.has(stage)) return null;
    if (stage !== "synthesis" && checkUpdatesSent >= 2) return null;

    sentStages.add(stage);
    if (stage !== "synthesis") checkUpdatesSent += 1;
    return message;
  };
}
