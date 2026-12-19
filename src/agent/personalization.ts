export type SupportedResponseLanguage = "English" | "Nigerian Pidgin";
export type ExplanationDetail = "brief" | "balanced" | "detailed";

export interface PresentationPreferences {
  language: SupportedResponseLanguage;
  detail: ExplanationDetail;
}

export function normalizePresentationPreferences(language: unknown, detail: unknown): PresentationPreferences {
  const normalizedLanguage = typeof language === "string" ? language.trim().toLowerCase() : "";
  const normalizedDetail = typeof detail === "string" ? detail.trim().toLowerCase() : "";
  return {
    language: normalizedLanguage === "nigerian pidgin" ? "Nigerian Pidgin" : "English",
    detail: normalizedDetail === "brief" || normalizedDetail === "detailed" ? normalizedDetail : "balanced",
  };
}

export function normalizeRegion(value: unknown): string {
  if (typeof value !== "string") return "Nigeria";
  const region = value
    .replace(/[^\p{L}\p{M}\s,.'-]/gu, " ")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return region || "Nigeria";
}
