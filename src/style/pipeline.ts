/**
 * Conversation-style pipeline: turns an exported WhatsApp chat between real people into short,
 * scrubbed (context → reply) examples plus measured style statistics. The bot retrieves a few of
 * these before replying so it sounds like a person texting, not a customer-service script.
 *
 * Stages: parse → clean → scrub personal data → sessionize → merge bubbles into turns → pair →
 * featurize → classify the moment (intent) → quality filter + dedupe → style profile.
 * Only style is learned: the examples' topics, names and facts are never shown to users as facts.
 */

export interface ChatMessage { at: Date; speaker: string; text: string }
export interface Turn { speaker: string; bubbles: string[]; at: Date }
export type StyleIntent =
  | "greeting" | "farewell" | "thanks" | "apology" | "worry" | "confusion" | "laughter"
  | "good_news" | "bad_news" | "agreement" | "question" | "statement";

export interface StyleExample {
  intent: StyleIntent;
  /** What the other person said (up to two turns, oldest first, bubbles joined by " / "). */
  context: string;
  /** The reply, as the bubbles the person actually sent. */
  reply: string[];
  features: StyleFeatures;
}

export interface StyleFeatures { words: number; bubbles: number; emoji: number; laughter: boolean; question: boolean; lowercaseStart: boolean }

export interface StyleProfile {
  examples: number;
  medianReplyWords: number;
  p90ReplyWords: number;
  multiBubbleShare: number;
  emojiShare: number;
  laughterShare: number;
  questionBackShare: number;
  lowercaseStartShare: number;
  topEmoji: string[];
  intents: Partial<Record<StyleIntent, number>>;
}

// Android ("27/09/2024, 10:57 pm - Name: text") and iOS ("[27/09/2024, 22:57:01] Name: text") exports.
const ANDROID_LINE = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),? (\d{1,2}):(\d{2})(?::\d{2})?[\u202f\s]?([ap]\.?m\.?|AM|PM)? - ([^:]{1,60}): ([\s\S]*)$/i;
const IOS_LINE = /^\u200e?\[(\d{1,2})\/(\d{1,2})\/(\d{2,4}),? (\d{1,2}):(\d{2})(?::\d{2})?[\u202f\s]?([ap]\.?m\.?|AM|PM)?\] ([^:]{1,60}): ([\s\S]*)$/i;
const NEW_ENTRY = /^\u200e?\[?\d{1,2}\/\d{1,2}\/\d{2,4},? \d{1,2}:\d{2}/;

export function parseWhatsAppExport(raw: string): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const line of raw.replace(/\r\n?/g, "\n").split("\n")) {
    const match = line.match(ANDROID_LINE) ?? line.match(IOS_LINE);
    if (match) {
      const [, day, month, yearRaw, hourRaw, minute, meridiem, speaker, text] = match;
      const year = yearRaw!.length === 2 ? 2000 + Number(yearRaw) : Number(yearRaw);
      let hour = Number(hourRaw);
      if (meridiem && /p/i.test(meridiem) && hour < 12) hour += 12;
      if (meridiem && /a/i.test(meridiem) && hour === 12) hour = 0;
      messages.push({ at: new Date(year, Number(month) - 1, Number(day), hour, Number(minute)), speaker: speaker!.trim(), text: text! });
    } else if (messages.length > 0 && line.trim() && !NEW_ENTRY.test(line)) {
      messages[messages.length - 1]!.text += `\n${line}`; // continuation of a multi-line message
    }
  }
  return messages;
}

const SYSTEM_TEXT = /^(?:<media omitted>|<attached:|null$|this message was deleted|you deleted this message|.*omitted>?$|missed (?:voice|video) call|waiting for this message|messages and calls are end-to-end encrypted|.*(?:joined using|changed the (?:subject|group)|added|removed|left)$)/i;
const SENSITIVE = /\b(?:password|passcode|otp|pin|bvn|nin|cvv|card number|account (?:number|no)|acct|sort code|iban|swift|routing|ssn|login|username|token|api key|secret|address|home|hospital|sick|ill|pregnan|died|death|funeral|police|arrest|court|church|mosque|pray|sex|nude|drunk|weed)\b/i;
const URL = /\b(?:https?:\/\/|www\.)\S+/gi;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g;
const PHONE = /(?:\+?\d[\d\s-]{7,}\d)/g;
const LONG_NUMBER = /\b\d{5,}\b/g;
const MENTION = /@\S+/g;

/** Removes links, contact details, long numbers and the participants' names; null drops the message. */
export function scrubText(text: string, names: string[]): string | null {
  const trimmed = text.trim();
  if (!trimmed || SYSTEM_TEXT.test(trimmed)) return null;
  if (SENSITIVE.test(trimmed)) return null;
  let clean = trimmed.replace(/<this message was edited>/gi, "").replace(URL, "").replace(EMAIL, "").replace(PHONE, "").replace(LONG_NUMBER, "").replace(MENTION, "");
  for (const name of names) {
    for (const part of name.split(/\s+/).filter((piece) => piece.length >= 3)) {
      // The name and its short forms ("Tim", "Timo" for "Timothy").
      clean = clean.replace(new RegExp(`\\b${escapeRegExp(part.slice(0, 3))}${escapeRegExp(part.slice(3)).split("").map((char) => `(?:${char}`).join("")}${")?".repeat(Math.max(0, part.length - 3))}\\b`, "gi"), "");
    }
  }
  clean = clean.replace(/\s+/g, " ").replace(/\s+([,.!?])/g, "$1").trim();
  return clean.length >= 1 && /[\p{L}\p{Extended_Pictographic}]/u.test(clean) ? clean : null;
}

/** Splits into conversations at long gaps, merges consecutive bubbles from one person into a turn. */
export function buildTurns(messages: ChatMessage[], gapMinutes = 45): Turn[][] {
  const names = [...new Set(messages.map((message) => message.speaker))];
  const sessions: Turn[][] = [];
  let current: Turn[] = [];
  let lastAt = 0;
  for (const message of messages) {
    const text = scrubText(message.text, names);
    const gap = message.at.getTime() - lastAt > gapMinutes * 60_000;
    lastAt = message.at.getTime();
    if (gap && current.length) { sessions.push(current); current = []; }
    if (text === null) {
      // A dropped (media/sensitive) message breaks the exchange so pairs never skip over it.
      if (current.length) { sessions.push(current); current = []; }
      continue;
    }
    const last = current[current.length - 1];
    if (last && last.speaker === message.speaker && last.bubbles.length < 6) last.bubbles.push(...text.split("\n").map((line) => line.trim()).filter(Boolean));
    else current.push({ speaker: message.speaker, bubbles: text.split("\n").map((line) => line.trim()).filter(Boolean), at: message.at });
  }
  if (current.length) sessions.push(current);
  return sessions.filter((session) => session.length >= 2);
}

const EMOJI = /\p{Extended_Pictographic}/gu;
const LAUGHTER = /😂|🤣|😆|😅|\b(?:lol|lmao|lmfao|haha+|hehe+|kmt|lwkm(?:d)?)\b/i;

export function featurize(bubbles: string[]): StyleFeatures {
  const text = bubbles.join(" ");
  return {
    words: text.split(/\s+/).filter(Boolean).length,
    bubbles: bubbles.length,
    emoji: (text.match(EMOJI) ?? []).length,
    laughter: LAUGHTER.test(text),
    question: /\?\s*$/.test(bubbles[bubbles.length - 1] ?? ""),
    lowercaseStart: /^[a-z]/.test(bubbles[0] ?? ""),
  };
}

const INTENT_RULES: Array<[StyleIntent, RegExp]> = [
  ["greeting", /^(?:hi+|hey+|hello+|good (?:morning|afternoon|evening|day)|morning|how far|how (?:are|r) (?:you|u)|wetin dey|sup|wassup|yo)\b/i],
  ["farewell", /\b(?:good ?night|bye+|talk (?:to you )?later|ttyl|see you|later then|i'?m off|sleep well|gn)\b/i],
  ["thanks", /\b(?:thanks?|thank (?:you|u)|tnx|thx|appreciate|e ?se|dalu|nagode)\b/i],
  ["apology", /\b(?:sorry|my bad|apologi[sz]e|forgive)\b/i],
  ["worry", /\b(?:worried|scared|afraid|panic|wahala|problem|issue|stuck|can'?t|cannot|not working|broke|failed|fear|stress|tired)\b|😟|😩|😢|😭|😰/i],
  ["confusion", /\b(?:what do you mean|i don'?t (?:get|understand)|confus|huh|which one|meaning\??|explain)\b|^\?+$|🤔/i],
  ["laughter", LAUGHTER],
  ["good_news", /\b(?:finally|it worked|works now|done|passed|got (?:it|the)|won|congrat|great news|yay)\b|🎉|🥳|🔥/i],
  ["bad_news", /\b(?:lost|didn'?t work|rejected|failed|bad news|scammed|hacked|stolen)\b/i],
  ["agreement", /^(?:ok+|okay|kk|alright|sure|yes+|yeah|yep|true|exactly|correct|no wahala|bet|fine)\b/i],
  ["question", /\?\s*$/],
];

export function classifyIntent(text: string): StyleIntent {
  const value = text.trim();
  for (const [intent, rule] of INTENT_RULES) if (rule.test(value)) return intent;
  return "statement";
}

/** Builds deduplicated (context → reply) examples from a parsed chat. */
export function buildExamples(messages: ChatMessage[]): StyleExample[] {
  const examples: StyleExample[] = [];
  const seen = new Set<string>();
  // Words people also write in lowercase are ordinary words; capitalised-only words are likely names.
  const lowercaseWords = new Set(messages.flatMap((message) => message.text.match(/\b\p{Ll}[\p{Ll}']+\b/gu) ?? []));
  for (const session of buildTurns(messages)) {
    for (let index = 1; index < session.length; index += 1) {
      const turn = session[index]!;
      const previous = session[index - 1]!;
      if (previous.speaker === turn.speaker) continue;
      // The bot replies in casual English, so it only learns from English replies.
      if (isPidgin(turn.bubbles.join(" "))) continue;
      // Replies that name other people (not the two chatting) are skipped, to keep third parties out.
      if (mentionsSomeone(turn.bubbles, lowercaseWords)) continue;
      const features = featurize(turn.bubbles);
      // Quality: a real reply, short enough to be chat, not a wall of text or a lone emoji spam.
      if (features.words < 1 || features.words > 40 || turn.bubbles.some((bubble) => bubble.length > 220)) continue;
      // Context: the message being answered, plus the turn before it when there is one.
      const context = session.slice(Math.max(0, index - 2), index).map((entry) => entry.bubbles.join(" / ")).join(" // ").slice(-300);
      if (!context || context.split(/\s+/).length > 60) continue;
      const key = `${normalize(previous.bubbles.join(" "))}→${normalize(turn.bubbles.join(" "))}`;
      if (seen.has(key)) continue;
      seen.add(key);
      examples.push({ intent: classifyIntent(previous.bubbles.join(" ")), context, reply: turn.bubbles.slice(0, 4), features });
    }
  }
  return examples;
}

export function buildStyleProfile(examples: StyleExample[]): StyleProfile {
  const words = examples.map((example) => example.features.words).sort((left, right) => left - right);
  const share = (predicate: (example: StyleExample) => boolean) => round(examples.filter(predicate).length / Math.max(1, examples.length));
  const emojiCounts = new Map<string, number>();
  for (const example of examples) for (const emoji of example.reply.join(" ").match(EMOJI) ?? []) emojiCounts.set(emoji, (emojiCounts.get(emoji) ?? 0) + 1);
  const intents: Partial<Record<StyleIntent, number>> = {};
  for (const example of examples) intents[example.intent] = (intents[example.intent] ?? 0) + 1;
  return {
    examples: examples.length,
    medianReplyWords: words[Math.floor(words.length / 2)] ?? 0,
    p90ReplyWords: words[Math.floor(words.length * 0.9)] ?? 0,
    multiBubbleShare: share((example) => example.features.bubbles > 1),
    emojiShare: share((example) => example.features.emoji > 0),
    laughterShare: share((example) => example.features.laughter),
    questionBackShare: share((example) => example.features.question),
    lowercaseStartShare: share((example) => example.features.lowercaseStart),
    topEmoji: [...emojiCounts].sort((left, right) => right[1] - left[1]).slice(0, 6).map(([emoji]) => emoji),
    intents,
  };
}

/** Turns measured statistics into plain instructions for the chat model. */
export function describeStyleProfile(profile: StyleProfile): string {
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  return [
    `Real people's replies here are short: half are ${profile.medianReplyWords} words or fewer, and 9 in 10 are under ${profile.p90ReplyWords + 1} words.`,
    `${percent(profile.multiBubbleShare)} of replies are sent as 2+ quick separate messages instead of one long one.`,
    `${percent(profile.emojiShare)} use an emoji (most often ${profile.topEmoji.slice(0, 3).join(" ") || "none"}); ${percent(profile.laughterShare)} laugh ("😂", "lol").`,
    `${percent(profile.questionBackShare)} end by asking something back. They react to what was said before adding anything new.`,
  ].join(" ");
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Words only Pidgin (or local slang) uses; any one in a reply marks it as Pidgin.
const PIDGIN_STRONG = /\b(?:abeg|wetin|dey|una|wahala|oya|sef|jare|abi|shey|comot|wey|pikin|sabi|yawa|nawa|nko|joor?|jaree?|ehen|mehn|haba|gbam|kuku|o{2,}|sha)\b/i;

/** True when a message is (partly) in Pidgin: any strong marker, or two weaker ones used the Pidgin way. */
export function isPidgin(text: string): boolean {
  if (PIDGIN_STRONG.test(text)) return true;
  // Emphatic "o"/"ohh" after a word ("better read ohh", "wait o") is Pidgin; "Ohh okay" at the start is English.
  if (/\S\s+o+h*\b/i.test(text.replace(/(^|\n|\/ )\s*o+h+\b/gi, "$1")) || /\b(?:wan|chop|dem|jor|fit (?:do|go|come)|don (?:finish|reach|tire)|o boy|omo)\b/i.test(text)) return true;
  if (/\bse+f+\b|(?<![/\w])na(?![/\w])|\bmad o+h*\b|\bo+h+[.!?]*$|^guy\b|\bomo\b|\bwahala\b/im.test(text)) return true;
  // Object pronoun "am" after a verb: "ignore am", "leave am", "check am".
  if (/\b(?:ignore|leave|do|check|send|take|see|open|call|delete|click|tell|give|use|carry|collect) am\b/i.test(text)) return true;
  // Weaker markers are also English words, so look for Pidgin grammar: "na him", "I don go", "e no", "make we", "no be", trailing " o".
  return /\b(?:na (?:him|so|me|you|una|dem|wetin|why|true)|(?:i|we|he|she|they|you|e) don (?:go|come|do|see|finish|tire|reach|call|enter|put|send)|\be (?:no|go|don|dey|be)\b|make (?:we|i|una|you) |no be|i no (?:know|go|fit|sabi|wan)|i wan|you go|how far)\b|[a-z] o[.!?]*$|\bo[.!?]*$/i.test(text.trim());
}

// Capitalised words that are not names: pronouns, days, months, places and common tech/brand words.
const NOT_NAMES = new Set("I I'm I'll I've I'd OK Ok Okay God Lord Jesus Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December Nigeria Nigerian Lagos Abuja Ibadan Africa English Google Gmail YouTube WhatsApp Instagram Facebook Twitter TikTok Telegram Apple iPhone Android Windows Linux Mac Microsoft GitHub Notion Obsidian Python JavaScript TypeScript React Next Node Vercel Render Supabase AI API Chrome Excel Word Christmas Easter Sallah Mr Mrs Ms Dr Sir Ma Bro Sis Mum Mom Dad Guy Guys Btw Lol Yes No Yeah Yup Nah Why What When Where Who How Which Then But And So Or If Because Also Even Just Like Well Sorry Thanks Please Wait Bro".split(" "));

/**
 * True when a reply seems to mention a person by name: a capitalised word that isn't a known
 * non-name and, when the chat's vocabulary is given, never appears in lowercase in the chat.
 * Without the vocabulary, a bubble's first word is given the benefit of the doubt.
 */
export function mentionsSomeone(bubbles: string[], lowercaseWords?: Set<string>): boolean {
  return bubbles.some((bubble) => bubble.split(/\s+/).some((word, index) => {
    const clean = word.replace(/^[^\p{L}]+|[^\p{L}']+$/gu, "");
    if (!/^\p{Lu}\p{Ll}{2,}$/u.test(clean) || NOT_NAMES.has(clean)) return false;
    if (lowercaseWords) return !lowercaseWords.has(clean.toLowerCase());
    return index > 0;
  }));
}

/**
 * Public everyday-conversation datasets (DailyDialog's dialogues_text.txt style: one dialogue per
 * line, turns split by "__eou__") → chat messages between two speakers, so the same example
 * builder can use them. Each dialogue is its own session.
 */
export function parseDialogueLines(raw: string): ChatMessage[] {
  const messages: ChatMessage[] = [];
  let day = Date.UTC(2020, 0, 1);
  for (const line of raw.split(/\r?\n/)) {
    const turns = line.split("__eou__").map((turn) => detokenize(turn)).filter(Boolean);
    if (turns.length < 2) continue;
    turns.forEach((text, index) => messages.push({ at: new Date(day + index * 60_000), speaker: index % 2 === 0 ? "A" : "B", text }));
    day += 24 * 60 * 60_000;
  }
  // Character names ("Hi, Jim.", "Sam, you've got to...") are words never written in lowercase: drop them.
  const lowercase = new Set(messages.flatMap((message) => message.text.match(/\b\p{Ll}[\p{Ll}']+\b/gu) ?? []));
  const isName = (word: string) => !NOT_NAMES.has(word) && !lowercase.has(word.toLowerCase());
  for (const message of messages) {
    message.text = message.text
      .replace(/\b(?:Mr|Mrs|Ms|Miss|Dr)\.?\s+\p{Lu}\p{Ll}+/gu, (match) => (isName(match.split(/\s+/).pop()!) ? "" : match))
      .replace(/\b\p{Lu}\p{Ll}+\b(?!['’])/gu, (word) => (isName(word) ? "" : word))
      .replace(/\s*,\s*([,.!?])/g, "$1").replace(/^[\s,]+/, "").replace(/\s{2,}/g, " ").replace(/\s+([,.!?])/g, "$1").trim();
    if (/^\p{Ll}/u.test(message.text)) message.text = message.text[0]!.toUpperCase() + message.text.slice(1);
  }
  return messages.filter((message) => message.text);
}

/** Undoes dataset tokenisation: "Hello , how are you ?" → "Hello, how are you?", "I ' m" → "I'm". */
export function detokenize(text: string): string {
  return text
    .replace(/[’‘]/g, "'")
    .replace(/\s*'\s*(m|s|re|ve|ll|d|t)\b/gi, (_match, tail: string) => `'${tail.toLowerCase()}`)
    .replace(/\s+n't\b/gi, "n't")
    .replace(/\s+([,.!?;:%)])/g, "$1")
    .replace(/([($])\s+/g, "$1")
    .replace(/([a-z])([.!?])([A-Z])/g, "$1$2 $3")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Keeps the easiest, most chat-like exchanges from a big public dataset: replies of 4-16 words made
 * only of the language's most common words (plain, easy English), with no names or places, and
 * every kind of moment represented.
 */
export function pickCasualExamples(examples: StyleExample[], limit: number, commonWords = 2_500): StyleExample[] {
  const wordsOf = (text: string) => text.toLowerCase().match(/[a-z']+/g) ?? [];
  const counts = new Map<string, number>();
  for (const example of examples) for (const word of wordsOf(`${example.context} ${example.reply.join(" ")}`)) counts.set(word, (counts.get(word) ?? 0) + 1);
  const common = new Set([...counts].sort((left, right) => right[1] - left[1]).slice(0, commonWords).map(([word]) => word));
  const easy = (text: string, share: number) => { const words = wordsOf(text); return words.length > 0 && words.filter((word) => common.has(word)).length / words.length >= share; };
  const plain = examples.filter((example) => {
    const reply = example.reply.join(" ");
    const capitalisedInside = reply.split(/\s+/).slice(1).filter((word) => /^[A-Z][a-z]/.test(word) && !/^(I|I'm|I'll|I've|I'd|OK|Okay)$/.test(word.replace(/[^\w']/g, ""))).length;
    return example.features.words >= 4 && example.features.words <= 16
      && capitalisedInside === 0 && !/[;:"()]/.test(reply)
      && !/(^|\s)'[a-z]|,,|\s[,.]/.test(`${example.context} ${reply}`) // leftovers of dataset clean-up
      && easy(reply, 1) && easy(example.context, 0.92);
  });
  // Mid-length first (about 6-10 words reads most like a natural text), then spread across moments.
  const score = (example: StyleExample) => Math.abs(example.features.words - 8);
  const byIntent = new Map<string, StyleExample[]>();
  for (const example of plain.sort((left, right) => score(left) - score(right))) {
    byIntent.set(example.intent, [...(byIntent.get(example.intent) ?? []), example]);
  }
  const picked: StyleExample[] = [];
  const queues = [...byIntent.values()];
  for (let round = 0; picked.length < limit && queues.some((queue) => queue.length > round); round += 1) {
    for (const queue of queues) if (queue[round] && picked.length < limit) picked.push(queue[round]!);
  }
  return picked;
}
