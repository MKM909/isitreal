export type ProductQuestionIntent = "greeting" | "capabilities" | "evidence_process" | "finding_limits" | "privacy_scopes";

export interface CacheableQuestion {
  intent: ProductQuestionIntent;
  text: string;
  knowledge: string;
  factIds: string[];
  factTexts: Record<string, string>;
  requiredFactIds: string[];
}

const KNOWLEDGE: Record<ProductQuestionIntent, Record<string, string>> = {
  greeting: {
    greeting: "Greet the person warmly and invite them to send a message, claim, link, or screenshot for an evidence check.",
  },
  capabilities: {
    "text-input": "The portal accepts message text for investigation.",
    "link-input": "It checks supplied links for phishing indicators and destination risks.",
    "claim-investigation": "It checks factual claims against relevant sources.",
    "screenshot-status": "The portal accepts PNG, JPEG, and WebP screenshots up to 4 MB, reads visible text for checking, and stores the original as a private authenticated image.",
    "no-credential-entry": "The service does not ask users to open links or enter credentials.",
  },
  evidence_process: {
    "specialist-investigators": "Separate investigators check claims, official sources, and link risk.",
    "source-records": "The system records relevant sources, when they were checked, and the limits of each check.",
    confidence: "Findings include confidence based on evidence quality and coverage.",
    "unverified-is-not-false": "If evidence is thin, it says unverified; a missing official result alone does not prove a claim false.",
  },
  finding_limits: {
    "link-risk-separate": "A link result describes only the checks that were run.",
    "no-safe-guarantee": "No warning signs found is not a guarantee that a link is safe.",
    "limited-checks": "If a destination could not be inspected, the result should say so.",
    "independent-domain-check": "Check the exact destination independently before entering data.",
  },
  privacy_scopes: {
    "personal-scope": "A user's case history stays in their private scope.",
    "family-summary": "Family alerts share a summary, findings, sources, and advice, not the original message or screenshot by default.",
    "group-isolation": "Group memory stays in its group.",
    "group-setup": "A WhatsApp group admin can turn on link checks by sending !isitreal on in the group. A group admin can send !isitreal off to stop them.",
    "community-opt-in": "Community contribution is a separate opt-in and uses minimized, source-backed signals.",
  },
};

const SAFE_CACHE_ANCHORS = new Set([
  "claim", "community", "confidence", "contact", "destination", "domain", "evidence",
  "family", "factcheck", "false", "group", "investigator", "link", "memory", "message",
  "official", "phishing", "private", "privacy", "risk", "safe", "screenshot", "share",
  "source", "store", "text", "trusted", "unverified", "url", "verify", "warning",
]);

export function classifyCacheableProductQuestion(value: string): CacheableQuestion | null {
  const text = value.trim().replace(/\s+/g, " ");
  if (text.length > 360 || text.split(/\s+/).length > 55) return null;
  if (/(https?:\/\/|www\.|\b[\w.-]+\.(?:com|org|net|ng|gov)\b|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\+?\d[\d ()-]{7,})/i.test(text)) return null;
  if (/\b(this message|this link|this offer|this case|someone sent|my friend|my mum|my mom|my dad|my account|bvn|nin|otp|password|bank account|transfer|paid|clicked|submitted|latest|today|yesterday|tomorrow|currently|right now|at the moment|still true|new grant|open recruitment|deadline)\b/i.test(text)) return null;
  if (isGreeting(text)) return createQuestion("greeting", text);
  if (text.length < 8) return null;
  if (!/\b(what|which|how|why|does|do|can|is|are|will|would|should|where|who)\b/i.test(text)) return null;

  let intent: ProductQuestionIntent | null = null;
  if (/\b(private|privacy|store|stored|remember|memory|share|sharing|family|group|community|trusted contact|original message|screenshot.*private)\b/i.test(text)) intent = "privacy_scopes";
  else if (/\b(safe|warning signs|link check|check links|phishing|risk|click a link|link result)\b/i.test(text)) intent = "finding_limits";
  else if (/\b(source|sources|evidence|verify|verification|confidence|fact.check|official|investigator|agents|how.*check)\b/i.test(text)) intent = "evidence_process";
  else if (/\b(check|send|submit|investigate|inspect|screenshots?|message|claim|link|what can)\b/i.test(text)) intent = "capabilities";
  if (!intent) return null;

  return createQuestion(intent, text);
}

export function getCachedFactContext(
  question: CacheableQuestion,
  cachedFactIds: unknown,
): Array<{ id: string; text: string }> | null {
  if (!Array.isArray(cachedFactIds) || cachedFactIds.some((id) => typeof id !== "string")) return null;
  const available = new Set(cachedFactIds as string[]);
  if (question.requiredFactIds.some((id) => !available.has(id))) return null;
  return question.requiredFactIds.map((id) => ({ id, text: question.factTexts[id] }));
}

export function extractSafeCacheAnchors(value: string): string[] {
  if (isGreeting(value.trim().replace(/\s+/g, " "))) return ["greeting"];
  const tokens = value.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return [...new Set(tokens.map((token) => token.endsWith("s") ? token.slice(0, -1) : token)
    .filter((token) => SAFE_CACHE_ANCHORS.has(token)))].slice(0, 24);
}

export function hasLexicalAnchorAgreement(left: string, right: string[]): boolean {
  const a = new Set(extractSafeCacheAnchors(left));
  const b = new Set(extractSafeCacheAnchors(right.join(" ")));
  if (a.size === 0 || b.size === 0) return false;
  const intersection = [...a].filter((token) => b.has(token)).length;
  return intersection / Math.max(a.size, b.size) >= 0.6;
}

function getRequiredFactIds(intent: ProductQuestionIntent, text: string): string[] {
  const required = new Set<string>();
  const add = (...ids: string[]) => ids.forEach((id) => required.add(id));

  if (intent === "greeting") {
    add("greeting");
  } else if (intent === "capabilities") {
    if (/screenshot/i.test(text)) add("screenshot-status");
    if (/\b(link|url|phish)/i.test(text)) add("link-input", "no-credential-entry");
    if (/\b(message|text|forward|whatsapp)/i.test(text)) add("text-input");
    if (/\b(claim|true|false|fact)/i.test(text)) add("claim-investigation");
    if (required.size === 0) add("claim-investigation", "link-input");
  } else if (intent === "evidence_process") {
    if (/\b(source|official)/i.test(text)) add("source-records");
    if (/\b(confidence|sure|certain)/i.test(text)) add("confidence");
    if (/\b(false|unverified|proof|prove)/i.test(text)) add("unverified-is-not-false");
    if (/\b(agent|investigator|how.*check|verify)/i.test(text)) add("specialist-investigators");
    if (required.size === 0) add("specialist-investigators", "source-records");
  } else if (intent === "finding_limits") {
    if (/\b(safe|warning|risk)/i.test(text)) add("no-safe-guarantee");
    if (/\b(inspect|destination|check|result)/i.test(text)) add("limited-checks", "link-risk-separate");
    if (/\b(domain|enter|data)/i.test(text)) add("independent-domain-check");
    if (required.size === 0) add("no-safe-guarantee", "link-risk-separate");
  } else {
    if (/\b(personal|private|privacy|store|stored|remember)/i.test(text)) add("personal-scope");
    if (/\bfamily\b/i.test(text)) add("family-summary");
    if (/\bgroup\b/i.test(text)) add("group-isolation");
    if (/\b(add|join|invite|put).{0,40}\b(group|whatsapp)\b|\b(group|whatsapp).{0,40}\b(add|join|invite)\b/i.test(text)) add("group-setup");
    if (/\bcommunity\b/i.test(text)) add("community-opt-in");
    if (required.size === 0) add("personal-scope", "family-summary", "group-isolation", "community-opt-in");
  }

  return [...required];
}

function createQuestion(intent: ProductQuestionIntent, text: string): CacheableQuestion {
  const factTexts = KNOWLEDGE[intent];
  const factIds = Object.keys(factTexts);
  return {
    intent,
    text,
    knowledge: Object.values(factTexts).join(" "),
    factIds,
    factTexts,
    requiredFactIds: getRequiredFactIds(intent, text),
  };
}

function isGreeting(value: string): boolean {
  return /^(?:hi|hello|hey|howdy|good morning|good afternoon|good evening|how are you)(?: there)?[!.?]*$/i.test(value);
}
