export interface ParsedWhatsAppMessage {
  text: string | null;
  isImage: boolean;
}

export const MAX_WHATSAPP_TEXT_CHARS = 8_000;

export function limitWhatsAppText(text: string): string {
  return text.slice(0, MAX_WHATSAPP_TEXT_CHARS);
}

/** Splits replies into short WhatsApp bubbles without dropping the end of a long answer. */
export function splitBubbles(reply: string, maxChars = 360, maxWords = 45): string[] {
  const sections = reply.split(/^\s*-{3,}\s*$|[ \t]+-{3}[ \t]+/m).map((part) => part.trim()).filter(Boolean);
  const output: string[] = [];

  for (const section of sections) {
    const sentences = section.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).filter(Boolean);
    let current = "";
    let currentWords = 0;
    let currentSentences = 0;
    const flush = () => {
      if (current) output.push(current);
      current = "";
      currentWords = 0;
      currentSentences = 0;
    };

    for (const sentence of sentences) {
      const fragments: string[] = [];
      let fragment = "";
      let fragmentWords = 0;
      for (const word of sentence.split(/\s+/)) {
        if (fragment && (fragment.length + word.length + 1 > maxChars || fragmentWords >= maxWords)) {
          fragments.push(fragment);
          fragment = "";
          fragmentWords = 0;
        }
        fragment += `${fragment ? " " : ""}${word}`;
        fragmentWords += 1;
      }
      if (fragment) fragments.push(fragment);

      for (const part of fragments) {
        const words = part.split(/\s+/).length;
        if (current && (current.length + part.length + 1 > maxChars || currentWords + words > maxWords || currentSentences >= 3)) flush();
        current += `${current ? " " : ""}${part}`;
        currentWords += words;
        currentSentences += 1;
      }
    }
    flush();
  }

  return output.length ? output : [reply.trim()];
}

/** Returns a real inbound WAMessage for Baileys' quoted-message context; recovery prompts are synthetic. */
export function quoteSourceMessage<T extends { key: { id?: string | null } }>(message: T): T | undefined {
  return message.key.id?.startsWith("catchup-") ? undefined : message;
}

export function parseWhatsAppMessageContent(input: unknown): ParsedWhatsAppMessage {
  let content = asRecord(input);
  for (let depth = 0; depth < 5; depth += 1) {
    const text = firstString(
      content.conversation,
      asRecord(content.extendedTextMessage).text,
      asRecord(content.imageMessage).caption,
      asRecord(content.videoMessage).caption,
      asRecord(content.documentMessage).caption,
      asRecord(asRecord(content.documentWithCaptionMessage).message).conversation,
    );
    const isImage = Boolean(content.imageMessage || asRecord(content.viewOnceMessageV2).imageMessage);
    if (text) return { text: limitWhatsAppText(text.trim()) || null, isImage };

    const wrapped = [content.ephemeralMessage, content.viewOnceMessage, content.viewOnceMessageV2, content.viewOnceMessageV2Extension]
      .map((value) => asRecord(value).message)
      .find((value) => value && typeof value === "object");
    if (!wrapped) return { text: null, isImage };
    content = asRecord(wrapped);
  }
  return { text: null, isImage: Boolean(content.imageMessage) };
}

/** A photo, file, video or audio clip in the message (inside any wrapper) that could be saved, or null. */
export function findMediaMessage(input: unknown): { kind: "image" | "document" | "video" | "audio"; mimeType: string; fileName?: string; caption?: string; voiceNote: boolean } | null {
  let content = asRecord(input);
  for (let depth = 0; depth < 5; depth += 1) {
    const entries: Array<["image" | "document" | "video" | "audio", unknown]> = [
      ["image", content.imageMessage], ["document", content.documentMessage], ["video", content.videoMessage], ["audio", content.audioMessage],
    ];
    for (const [kind, value] of entries) {
      if (!value || typeof value !== "object") continue;
      const media = asRecord(value);
      const fallback = { image: "image/jpeg", document: "application/octet-stream", video: "video/mp4", audio: "audio/ogg" }[kind];
      return {
        kind,
        mimeType: typeof media.mimetype === "string" && /^[\w.+-]+\/[\w.+-]+/.test(media.mimetype) ? media.mimetype.split(";")[0]!.trim() : fallback,
        fileName: typeof media.fileName === "string" ? media.fileName.slice(0, 200) : undefined,
        caption: typeof media.caption === "string" && media.caption.trim() ? media.caption.trim().slice(0, 1_000) : undefined,
        voiceNote: kind === "audio" && media.ptt === true,
      };
    }
    const wrapped = [content.ephemeralMessage, content.viewOnceMessage, content.viewOnceMessageV2, content.viewOnceMessageV2Extension, content.documentWithCaptionMessage]
      .map((value) => asRecord(value).message)
      .find((value) => value && typeof value === "object");
    if (!wrapped) return null;
    content = asRecord(wrapped);
  }
  return null;
}

/** "save this", "keep it for me", "store this picture": a caption or message asking to keep a file. */
export const SAVE_REQUEST = /\b(?:save|keep|store|hold)\b.{0,40}\b(?:this|it|that|for me|pic|picture|photo|file|doc|document|video)\b|^\s*(?:save|keep|store)\b/i;

/** A voice note or audio file in the message (inside any wrapper), or null. */
export function findAudioMessage(input: unknown): { mimeType: string; seconds: number; voiceNote: boolean; forwarded: boolean } | null {
  let content = asRecord(input);
  for (let depth = 0; depth < 5; depth += 1) {
    const audio = asRecord(content.audioMessage);
    if (content.audioMessage) {
      const context = asRecord(audio.contextInfo);
      return {
        mimeType: typeof audio.mimetype === "string" && /^audio\//i.test(audio.mimetype) ? audio.mimetype : "audio/ogg",
        seconds: typeof audio.seconds === "number" ? audio.seconds : 0,
        voiceNote: audio.ptt === true,
        forwarded: context.isForwarded === true || Number(context.forwardingScore ?? 0) > 0,
      };
    }
    const wrapped = [content.ephemeralMessage, content.viewOnceMessage, content.viewOnceMessageV2, content.viewOnceMessageV2Extension]
      .map((value) => asRecord(value).message)
      .find((value) => value && typeof value === "object");
    if (!wrapped) return null;
    content = asRecord(wrapped);
  }
  return null;
}

/** They are asking what a voice note or audio says ("transcribe this", "what is she saying?"). */
export const TRANSCRIPT_REQUEST = /\btranscri(?:be|pt|ption|bing)\b|\b(?:what|wetin)\b.{0,40}\b(?:say|says|said|saying|talk|talking)\b|\b(?:write|type) (?:it|this|that) (?:out|down)\b|\b(?:summari[sz]e|summary|listen)\b/i;

/** The written-out words of a voice note, in messages short enough to read on a phone. */
export function transcriptMessages(transcript: string, maxChars = 3_000): string[] {
  const parts: string[] = [];
  let rest = transcript.trim();
  while (rest.length > maxChars) {
    const window = rest.slice(0, maxChars);
    const sentence = Math.max(window.lastIndexOf(". "), window.lastIndexOf("? "), window.lastIndexOf("! ")) + 1;
    const cut = sentence > maxChars / 2 ? sentence : window.lastIndexOf(" ") > 0 ? window.lastIndexOf(" ") : maxChars;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts.map((part, index) => index === 0 ? `Here's what it says:\n\n${part}` : part);
}

export function collectHttpUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
  return [...new Set(matches.map((url) => url.replace(/[),.!?;:]+$/g, "")))].slice(0, 8);
}

export function formatInvestigationReply(result: {
  summary: string;
  claims: Array<{ claim: string; finding: string; explanation: string; confidence: { level: string; score?: number } }>;
  links: Array<{ url: string; risk: string; summary: string; destinationStatus?: number; officialOrganization?: string; rootDomain?: string; parentSiteReferencesLink?: boolean; sitePage?: { title: string; opening: string; llmsTxt?: string } }>;
  sources: Array<{ title?: string; domain?: string; url: string }>;
  advice: string[];
  limitations: string[];
}): string[] {
  const findingParts = [result.summary.trim()].filter(Boolean);
  const urgentLinks = result.links.filter((link) => link.risk === "malicious" || link.risk === "suspicious");
  const otherLinks = result.links.filter((link) => link.risk !== "malicious" && link.risk !== "suspicious");
  const appendLinkFinding = (link: typeof result.links[number]) => {
    const host = getHostname(link.url);
    const finding = linkRiskMessage(link.risk, host);
    const summary = sentence(link.summary.slice(0, result.links.length > 3 ? 180 : 1_000));
    const official = link.officialOrganization ? `This is on an official ${link.officialOrganization} website. ` : "";
    const referenced = link.parentSiteReferencesLink && link.rootDomain ? `The main ${link.rootDomain} website links to this page. ` : "";
    if (link.risk === "no_known_warning_signs" && link.sitePage?.title) {
      findingParts.push(`${host} is a site that calls itself “${shortenAtWord(link.sitePage.title, 90)}”. ${official}${referenced}${linkRiskMessage(link.risk, host)}`);
      return;
    }
    findingParts.push(official + referenced + (summary ? finding + " " + summary : finding));
  };
  urgentLinks.slice(0, 8).forEach(appendLinkFinding);
  for (const claim of result.claims.slice(0, 8)) {
    const finding = claimFindingMessage(claim.finding);
    const explanation = sentence(claim.explanation.slice(0, result.claims.length > 3 ? 220 : 1_000));
    // Quoted, so a claim is never read as Ava stating it ("…programme is open." looked like a yes).
    const label = result.claims.length > 1 ? `On “${shortenAtWord(claim.claim, 90)}”: ` : "";
    findingParts.push(label + (explanation ? finding + " " + explanation : finding));
  }
  otherLinks.slice(0, Math.max(0, 8 - urgentLinks.length)).forEach(appendLinkFinding);
  const checkedDomains = [...new Set(result.sources.slice(0, 8).map((source) => source.domain || getHostname(source.url)))];
  if (checkedDomains.length > 0) {
    findingParts.push("I checked sources from " + naturalList(checkedDomains) + ".");
  }
  if (findingParts.length === 0) findingParts.push("I couldn’t find enough information to verify this yet.");

  const messages = splitFindingMessages(findingParts);
  const advice = result.advice.slice(0, 4).map(sentence).filter(Boolean);
  if (advice.length > 0) {
    messages.push(...splitFindingMessages(["Here’s what I’d do next:", ...advice]));
  }

  const limitations = result.limitations.slice(0, 2).map(sentence).filter((line) => line && !INTERNAL_JARGON.test(line));
  if (limitations.length > 0) {
    messages.push(...splitFindingMessages(["One thing to keep in mind:", ...limitations]));
  }
  if (result.links.some((link) => link.risk === "malicious" || link.risk === "suspicious")) {
    // Its own message, after the findings, so it reads like a friend checking in.
    messages.push(PHISHING_FOLLOW_UP);
  }
  return messages;
}

function splitFindingMessages(parts: string[]): string[] {
  const messages: string[] = [];
  let current: string[] = [];
  let length = 0;
  for (const part of parts.flatMap((value) => splitLongText(value, 650))) {
    const addedLength = part.length + (current.length ? 1 : 0);
    if (current.length && length + addedLength > 650) {
      messages.push(boundedWhatsAppMessage(uniqueSentences(current.join(" "))));
      current = [];
      length = 0;
    }
    current.push(part);
    length += part.length + (current.length > 1 ? 1 : 0);
  }
  if (current.length) messages.push(boundedWhatsAppMessage(uniqueSentences(current.join(" "))));
  const readable = messages.filter(Boolean).flatMap((message) => splitBubbles(message));
  return readable.length ? readable : ["I couldn’t find enough information to verify this yet."];
}

function splitLongText(value: string, max: number): string[] {
  const sentences = value.trim().split(/(?<=[.!?])\s+/).filter(Boolean);
  const output: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (sentence.length <= max) {
      if (current && current.length + sentence.length + 1 > max) {
        output.push(current);
        current = sentence;
      } else current += `${current ? " " : ""}${sentence}`;
      continue;
    }
    if (current) output.push(current);
    current = "";
    let fragment = "";
    for (const word of sentence.split(/\s+/)) {
      if (fragment && fragment.length + word.length + 1 > max) {
        output.push(fragment);
        fragment = word;
      } else fragment += `${fragment ? " " : ""}${word}`;
    }
    current = fragment;
  }
  if (current) output.push(current);
  return output.length ? output : [value];
}

const INTERNAL_JARGON = /investigator|synthesis|incomplete result|specialist|index|web search|destination retrieval|reliably separated into claims|research plan|retrieval pipeline/i;

function uniqueSentences(text: string): string {
  const seen = new Set<string>();
  return text.split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter((part) => {
      const key = part.toLowerCase().replace(/[’']/g, "'").replace(/couldn't|could not/g, "could not").replace(/\W+/g, " ").trim();
      if (!key || seen.has(key) || INTERNAL_JARGON.test(part)) return false;
      seen.add(key);
      return true;
    })
    .join(" ");
}

function claimFindingMessage(finding: string): string {
  switch (finding) {
    case "supported": return "The sources I checked support this.";
    case "contradicted": return "The sources I checked contradict this.";
    case "mixed": return "The evidence is mixed.";
    case "outdated": return "This information appears to be out of date.";
    default: return "I couldn’t verify this from the sources I checked.";
  }
}

function linkRiskMessage(risk: string, host: string): string {
  switch (risk) {
    case "malicious": return "The link to " + host + " appears malicious.";
    case "suspicious": return "The link to " + host + " has warning signs.";
    case "no_known_warning_signs": return "I didn’t find known warning signs on " + host + " in the checks I ran.";
    default: return "I couldn’t check the destination at " + host + ".";
  }
}

function getHostname(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./i, ""); }
  catch { return "that link"; }
}

function naturalList(items: string[]): string {
  if (items.length === 1) return items[0]!;
  if (items.length === 2) return items[0] + " and " + items[1];
  return items.slice(0, -1).join(", ") + ", and " + items.at(-1);
}

function sentence(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /[.!?]$/.test(trimmed) ? trimmed : trimmed + ".";
}

function boundedWhatsAppMessage(value: string): string {
  const message = value.replace(/\s+/g, " ").trim();
  return message.length <= 3_000
    ? message
    : message.slice(0, 2_960).trimEnd() + "… I shortened some details.";
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) if (typeof value === "string" && value.trim()) return value;
  return null;
}

function asRecord(value: unknown): Record<string, any> {
  return typeof value === "object" && value !== null ? value as Record<string, any> : {};
}

export const PHISHING_FOLLOW_UP = "Have you already opened that link or typed anything into it? Tell me, and I'll help you with what to do next.";

/** The sticker in a message (inside any wrapper), or null. */
export function findStickerMessage(input: unknown): { mimeType: string; animated: boolean; fileSha256?: string } | null {
  let content = asRecord(input);
  for (let depth = 0; depth < 5; depth += 1) {
    const sticker = asRecord(content.stickerMessage);
    if (content.stickerMessage) {
      const sha = sticker.fileSha256;
      const hash = sha instanceof Uint8Array ? Buffer.from(sha).toString("hex") : typeof sha === "string" ? Buffer.from(sha, "base64").toString("hex") : undefined;
      return { mimeType: typeof sticker.mimetype === "string" ? sticker.mimetype : "image/webp", animated: sticker.isAnimated === true, fileSha256: hash };
    }
    const wrapped = [content.ephemeralMessage, content.viewOnceMessage, content.viewOnceMessageV2, content.viewOnceMessageV2Extension]
      .map((value) => asRecord(value).message)
      .find((value) => value && typeof value === "object");
    if (!wrapped) return null;
    content = asRecord(wrapped);
  }
  return null;
}

/** True for something a person actually said or sent (text, picture, voice note, file, sticker), not reactions, edits or receipts. */
export function hasUserContent(input: unknown): boolean {
  const parsed = parseWhatsAppMessageContent(input);
  return Boolean(parsed.text || parsed.isImage || findMediaMessage(input) || findAudioMessage(input) || findStickerMessage(input) || findContacts(input).length);
}

// The ways people write her name: Ava, Eva, Avah, Evaa... (plain text, no model).
const AVA_NAME = /(^|[^\p{L}\p{N}_])@?([ae]va{1,2}h?)(?![\p{L}\p{N}_])/giu;

/**
 * True when a group message calls Ava by name ("Ava", "hey Eva", "@ava") without tagging her.
 * `memberNames` are first names of people in the group: if someone there is called Eva,
 * "Eva" alone means them, not her.
 */
export function mentionsAvaByName(text: string | null | undefined, memberNames: Iterable<string> = []): boolean {
  if (!text) return false;
  const taken = new Set([...memberNames].map((name) => name.toLowerCase().replace(/h$/, "").replace(/a+$/, "a")));
  for (const match of text.matchAll(AVA_NAME)) {
    const said = match[2]!.toLowerCase().replace(/h$/, "").replace(/a+$/, "a");
    if (!taken.has(said)) return true;
  }
  return false;
}

// Real words and names one letter away from Ava/Eva, which are never typos of her name.
const NOT_HER = new Set(["ave", "eve", "era", "eta", "via", "ana", "ada", "aba", "awa", "avo", "evo", "ova", "iva", "uva", "eva", "ava", "ea", "av", "ev", "va", "aa", "ee", "evan", "evas", "aval", "avia", "java", "lava", "diva", "kava", "nova", "deva", "leva", "reva", "neva", "eval", "even", "ever", "eave", "evil", "avid", "aver", "awe", "ewe", "eva's", "ava's", "and", "are", "any", "ago", "age", "via", "vas", "eat", "ear"]);

/** True for a one-letter typo of her name ("eav", "avs", "evq", "Aa") */
function typoOfAva(word: string): boolean {
  const w = word.toLowerCase();
  if (w.length < 2 || w.length > 4 || NOT_HER.has(w) || /^[ae]va{1,2}h?$/.test(w)) return false;
  return ["ava", "eva"].some((name) => editDistanceAtMostOne(w, name));
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length === b.length) {
    const diff = [...a].map((ch, i) => ch !== b[i] ? i : -1).filter((i) => i >= 0);
    return diff.length === 1 || (diff.length === 2 && diff[1] === diff[0]! + 1 && a[diff[0]!] === b[diff[1]!] && a[diff[1]!] === b[diff[0]!]);
  }
  if (Math.abs(a.length - b.length) !== 1) return false;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  for (let i = 0; i < long.length; i += 1) if (long.slice(0, i) + long.slice(i + 1) === short) return true;
  return false;
}

/**
 * True when a group message seems to call her by a mistyped name: the typo stands where a name
 * would ("Eav what do you think", "hey avs", "evq, check this", "is this real evs?").
 */
export function mistypesAvaName(text: string | null | undefined): boolean {
  const said = text?.trim() ?? "";
  if (!said) return false;
  const words = said.split(/\s+/);
  const bare = (word: string) => word.replace(/^[@"'(]+|[.,!?:;"')]+$/g, "");
  const candidates = [
    bare(words[0]!),
    ...(/^(hey|hi|hello|yo|ok|okay|oya|abeg|pls|please|dear|thanks)$/i.test(bare(words[0]!)) && words[1] ? [bare(words[1])] : []),
    ...(words.length > 1 && /[?!]$/.test(words.at(-1)!) ? [bare(words.at(-1)!)] : []),
    ...words.filter((word) => /,$/.test(word)).map(bare),
  ];
  return candidates.some(typoOfAva);
}

/** A person's first name from their WhatsApp display name, when it is one of Ava's spellings. */
export function avaLikeFirstName(pushName: string | null | undefined): string | null {
  const first = pushName?.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^\p{L}]/gu, "") ?? "";
  return /^[ae]va{1,2}h?$/.test(first) ? first : null;
}

/**
 * After Ava answers someone in a group, their next message (within a few minutes) that is
 * aimed back at her: a question, "you"/"u", thanks, "what about...". Plain text rules only.
 */
export function looksLikeFollowUp(text: string | null | undefined): boolean {
  const said = text?.trim() ?? "";
  if (!said || said.split(/\s+/).length > 60) return false;
  return /\?/.test(said)
    || /(^|[^\p{L}])(yes|yeah|yh|ya|yep|sure|you|your|u|ur|una|yourself|thanks|thank you|thank u|thx|tnx|nice one|what about|how about|and if|but if|explain|tell me|abeg|pls|please)(?![\p{L}])/iu.test(said);
}

/** Whether a sender's short-lived group conversation with Ava is still active. */
export function isGroupFollowUp(input: {
  windowOpen: boolean;
  hasContent: boolean;
  quotedMessage: boolean;
  repliedToBot: boolean;
  text: string | null | undefined;
}): boolean {
  return input.windowOpen && input.hasContent
    && (!input.quotedMessage || input.repliedToBot || looksLikeFollowUp(input.text));
}

/** Contact cards in a message: name and international phone digits (from the vCard). */
export function findContacts(input: unknown): Array<{ name: string; phone: string }> {
  let content = asRecord(input);
  for (let depth = 0; depth < 5; depth += 1) {
    const cards = [asRecord(content.contactMessage), ...((asRecord(content.contactsArrayMessage).contacts as unknown[] | undefined) ?? []).map(asRecord)]
      .filter((card) => typeof card.vcard === "string");
    if (cards.length) {
      return cards.slice(0, 10).flatMap((card) => {
        const vcard = String(card.vcard);
        const name = (typeof card.displayName === "string" && card.displayName.trim()) || vcard.match(/^FN:(.*)$/m)?.[1]?.trim() || "Contact";
        const waid = vcard.match(/waid=(\d{7,15})/)?.[1];
        const tel = vcard.match(/^TEL[^:]*:(.*)$/m)?.[1]?.replace(/[^\d+]/g, "");
        const phone = normalizePhone(waid ?? tel ?? "");
        return phone ? [{ name: name.slice(0, 80), phone }] : [];
      });
    }
    const wrapped = [content.ephemeralMessage, content.viewOnceMessage, content.viewOnceMessageV2]
      .map((value) => asRecord(value).message).find((value) => value && typeof value === "object");
    if (!wrapped) return [];
    content = asRecord(wrapped);
  }
  return [];
}

/** International digits for a phone number; Nigerian local numbers (0803...) become 234803... */
export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/[^\d]/g, "");
  if (/^0\d{10}$/.test(digits)) digits = `234${digits.slice(1)}`;
  return /^\d{8,15}$/.test(digits) ? digits : null;
}

/** Edit distance between two short strings (letters added, dropped, swapped or changed). */
export function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      // A swap of two neighbours ("tubnde" / "tunbde") counts as one slip.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, diagonal);
      diagonal = above;
    }
  }
  return row[b.length]!;
}

/**
 * How well what someone typed ("tubnde", "chioma", "Mama Tobi") names a person:
 * 3 the whole name, 2 one of its words, 1 a word with a typo or two, 0 not them.
 */
export function nameMatchScore(typed: string, name: string): number {
  const clean = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
  const wanted = clean(typed);
  const full = clean(name);
  if (!wanted || !full) return 0;
  if (wanted === full) return 3;
  const words = full.split(" ");
  if (words.includes(wanted) || (wanted.includes(" ") && full.includes(wanted))) return 2;
  if (wanted.length < 3) return 0;
  const allowed = wanted.length <= 5 ? 1 : 2;
  return words.some((word) => word.length >= 3 && editDistance(wanted, word) <= allowed) ? 1 : 0;
}

/** Stops runaway bot loops per sender without silencing a fast, ordinary group chat. */
export function createGroupLoopGuard(maxAttempts = 12, windowMs = 3 * 60_000): (chatId: string, sender: string | undefined, now?: number) => boolean {
  const attempts = new Map<string, number[]>();
  return (chatId, sender, now = Date.now()) => {
    const key = `${chatId}|${sender ?? "?"}`;
    const recent = (attempts.get(key) ?? []).filter((at) => now - at < windowMs);
    if (recent.length >= maxAttempts) { attempts.set(key, recent); return true; }
    attempts.set(key, [...recent, now]);
    if (attempts.size > 1_000) attempts.delete(attempts.keys().next().value as string);
    return false;
  };
}

function shortenAtWord(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), Math.floor(max * 0.6))).replace(/[,;:\s]+$/, "")}…`;
}
