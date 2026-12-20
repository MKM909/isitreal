/** Pure helpers for the bot's proactive features (follow-ups, saved files, Status posts). */

export interface FollowUpRequest { hours: number; topic: string }

export interface CommunityRiskPattern { owner: string; pattern: string; domains: string[]; at?: string }

/** Community alerts may use only findings from accounts that opted in through their dashboard. */
export function filterOptedInRiskPatterns<T extends { owner: string }>(patterns: T[], optedInOwners: ReadonlySet<string>): T[] {
  return patterns.filter((pattern) => optedInOwners.has(pattern.owner));
}

/** Keeps repeated scam patterns only when at least two distinct opted-in people reported them. */
export function repeatedRiskPatterns<T extends CommunityRiskPattern>(patterns: T[]): T[] {
  const corroborated = new Set<number>();
  for (let left = 0; left < patterns.length; left += 1) {
    for (let right = left + 1; right < patterns.length; right += 1) {
      if (patterns[left]!.owner === patterns[right]!.owner || !sameRiskPattern(patterns[left]!, patterns[right]!)) continue;
      corroborated.add(left);
      corroborated.add(right);
    }
  }
  return [...corroborated].sort((left, right) => left - right).map((index) => patterns[index]!);
}

function sameRiskPattern(left: CommunityRiskPattern, right: CommunityRiskPattern): boolean {
  const leftDomains = new Set(left.domains.map(normalizeDomain).filter((domain) => domain && !isBroadPlatform(domain)));
  if (right.domains.some((domain) => {
    const normalized = normalizeDomain(domain);
    return normalized && !isBroadPlatform(normalized) && leftDomains.has(normalized);
  })) return true;

  const leftWords = riskAnchorWords(left.pattern);
  const rightWords = riskAnchorWords(right.pattern);
  const shared = [...leftWords].filter((word) => rightWords.has(word)).length;
  return shared >= 3 && shared / Math.max(1, Math.min(leftWords.size, rightWords.size)) >= 0.6;
}

const BROAD_PLATFORM_HOSTS = new Set(["facebook.com", "instagram.com", "tiktok.com", "youtube.com", "google.com", "whatsapp.com", "x.com", "twitter.com", "bit.ly", "tinyurl.com", "forms.gle"]);
const RISK_FILLER = new Set(["about", "after", "asks", "asking", "check", "claim", "details", "fake", "for", "from", "has", "have", "here", "into", "link", "message", "offer", "official", "page", "people", "real", "scam", "says", "sent", "site", "suspicious", "that", "the", "their", "this", "they", "them", "there", "was", "were", "what", "when", "with", "your"]);

function riskAnchorWords(value: string): Set<string> {
  return new Set(value.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)?.filter((word) => !RISK_FILLER.has(word)) ?? []);
}

function normalizeDomain(value: string): string {
  return value.toLowerCase().trim().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/:?#]/)[0] ?? "";
}

function isBroadPlatform(domain: string): boolean {
  return [...BROAD_PLATFORM_HOSTS].some((host) => domain === host || domain.endsWith(`.${host}`));
}

const TRUSTED_REPORT_PUBLISHERS: Array<{ domain: string; title: RegExp }> = [
  { domain: "dubawa.org", title: /\bdubawa\b/i },
  { domain: "factcheckhub.com", title: /\bfact\s*check\s*hub\b/i },
  { domain: "africacheck.org", title: /\bafrica\s*check\b/i },
  { domain: "channelstv.com", title: /\bchannels\s*television\b/i },
  { domain: "premiumtimesng.com", title: /\bpremium\s*times\b/i },
  { domain: "guardian.ng", title: /\bthe\s*guardian\s*nigeria\b/i },
  { domain: "punchng.com", title: /\bpunch\s*(?:newspapers|ng)?\b/i },
  { domain: "thecable.ng", title: /\bthe\s*cable\b/i },
  { domain: "vanguardngr.com", title: /\bvanguard\b/i },
  { domain: "leadership.ng", title: /\bleadership\b/i },
  { domain: "dailypost.ng", title: /\bdaily\s*post\b/i },
];

/** Public Status warnings require a dated report from one of the approved Nigerian outlets. */
export function isRecentTrustedReport(
  hit: { title: string; url: string; description: string },
  now: Date = new Date(),
  maxAgeMs = 4 * 86_400_000,
): boolean {
  let host = "";
  try { host = normalizeDomain(new URL(hit.url).hostname); } catch { return false; }
  const publisher = TRUSTED_REPORT_PUBLISHERS.find(({ domain, title }) => host === domain || host.endsWith(`.${domain}`) || title.test(hit.title));
  if (!publisher) return false;
  const published = hit.description.match(/\bPublished (\d{4}-\d{2}-\d{2})\b/i)?.[1];
  if (!published) return false;
  const publishedAt = Date.parse(`${published}T00:00:00.000Z`);
  const age = now.getTime() - publishedAt;
  return Number.isFinite(publishedAt) && age >= 0 && age <= maxAgeMs;
}

/** Parses the chat model's FOLLOWUP line: "24 | ask if the bank blocked the card", "cancel" or "none". */
export function parseFollowUp(value: string): FollowUpRequest | "cancel" | null {
  const text = value.trim();
  if (!text || /^(none|n\/a|-|no)\.?$/i.test(text)) return null;
  if (/^cancel\b/i.test(text)) return "cancel";
  const match = text.match(/^(\d+(?:\.\d+)?)\s*(h|hours?|d|days?)?\s*[|:\-–]\s*(.{4,300})$/i);
  if (!match) return null;
  const amount = Number(match[1]);
  const hours = /^d/i.test(match[2] ?? "") ? amount * 24 : amount;
  if (!Number.isFinite(hours)) return null;
  return { hours: Math.min(14 * 24, Math.max(1, Math.round(hours))), topic: match[3]!.trim() };
}

/** Hour of day in Lagos (UTC+1, no daylight saving). */
export function lagosHour(at: Date = new Date()): number {
  return (at.getUTCHours() + 1) % 24;
}

export function lagosDate(at: Date = new Date()): string {
  return new Date(at.getTime() + 3_600_000).toISOString().slice(0, 10);
}

/** People are only messaged unprompted between 8am and 9pm Lagos time. */
export function isQuietHours(at: Date = new Date()): boolean {
  const hour = lagosHour(at);
  return hour < 8 || hour >= 21;
}

/** Moves a time out of quiet hours to the next 9am Lagos. */
export function outOfQuietHours(at: Date): Date {
  if (!isQuietHours(at)) return at;
  const next = new Date(at);
  next.setUTCMinutes(0, 0, 0);
  next.setUTCHours(8); // 9am Lagos
  if (next <= at) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

export interface SavedFileSummary { id: string; label: string; description: string; fileName: string; kind: string; createdAt: string }

const GENERIC = new Set(["my", "the", "a", "an", "file", "files", "photo", "photos", "picture", "pictures", "pic", "pics", "image", "document", "doc", "send", "me", "that", "this", "one", "i", "saved", "save", "of", "for", "please", "again"]);

/** Ranks saved files against what the person asked for; "all"/"everything" lists the latest. */
export function matchSavedFiles(files: SavedFileSummary[], query: string): SavedFileSummary[] {
  const words = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 2 && !GENERIC.has(word));
  if (/^\s*(all|everything|list|what have i saved|my files)\s*$/i.test(query) || words.length === 0) {
    const kind = /\b(photo|picture|pic|image)s?\b/i.test(query) ? "image" : /\b(doc|document|pdf|file)s?\b/i.test(query) && !/\ball\b/i.test(query) ? "document" : "";
    return files.filter((file) => !kind || file.kind === kind).slice(0, 10);
  }
  return files
    .map((file) => {
      const label = file.label.toLowerCase();
      const haystack = `${label} ${file.description.toLowerCase()} ${file.fileName.toLowerCase()}`;
      const score = words.reduce((sum, word) => sum + (label.includes(word) ? 3 : haystack.includes(word) ? 1 : 0), 0);
      return { file, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || right.file.createdAt.localeCompare(left.file.createdAt))
    .slice(0, 10)
    .map((entry) => entry.file);
}

export function kindFromMime(mimeType: string): "image" | "document" | "video" | "audio" {
  if (/^image\//i.test(mimeType)) return "image";
  if (/^video\//i.test(mimeType)) return "video";
  if (/^audio\//i.test(mimeType)) return "audio";
  return "document";
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "application/pdf": "pdf",
  "video/mp4": "mp4", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "text/plain": "txt",
  "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

/** A file name to show and send back: the original one if it had one, else label + extension. */
export function fileNameFor(label: string, mimeType: string, original?: string): string {
  const clean = (original ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "").trim().slice(0, 120);
  if (clean) return clean;
  const base = label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "file";
  return `${base}.${EXTENSIONS[mimeType.split(";")[0]!.trim().toLowerCase()] ?? "bin"}`;
}

export interface StatusDraft { kind: "alert" | "tip"; topic: string; headline: string; points: string[]; caption: string; basedOn: string }

/** Parses the labelled Status post the model writes; null if it declined or broke the rules. */
export function parseStatusDraft(raw: string, kind: "alert" | "tip"): StatusDraft | null {
  if (/^\s*NONE\b/i.test(raw)) return null;
  const field = (label: string) => raw.match(new RegExp(`^\\s*\\**${label}\\**\\s*:\\s*(.*)$`, "im"))?.[1]?.trim() ?? "";
  const caption = raw.match(/^\s*\**CAPTION\**\s*:\s*([\s\S]*)$/im)?.[1]?.trim() ?? "";
  const points = field("POINTS").split("|").map((point) => point.trim()).filter(Boolean).slice(0, 3);
  const draft = { kind, topic: field("TOPIC").slice(0, 120), headline: field("HEADLINE").slice(0, 70), points: points.map((point) => point.slice(0, 70)), caption: caption.slice(0, 700), basedOn: field("BASED_ON") };
  if (!draft.topic || !draft.headline || draft.points.length < 2 || !draft.caption) return null;
  if (/https?:\/\/|www\.|\b\d{7,}\b/i.test(`${draft.topic} ${draft.headline} ${draft.caption} ${draft.points.join(" ")}`)) return null; // no links or numbers on Status
  return draft;
}

/** True when a topic mostly repeats one already posted. */
export function isRepeatTopic(topic: string, recentTopics: string[]): boolean {
  const words = (value: string) => new Set(value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 3));
  const mine = words(topic);
  return recentTopics.some((other) => {
    const theirs = words(other);
    const shared = [...mine].filter((word) => theirs.has(word)).length;
    return shared >= Math.max(2, Math.ceil(Math.min(mine.size, theirs.size) * 0.6));
  });
}


export interface QuietChat { ownerId: string; jid: string; turns: Array<{ role: string; at: number }> }
export interface FollowUpHistory { jid: string; status: string; topic: string; sentAt: number | null; createdAt: number }

export const QUIET_CHECK_IN_TOPIC = "Quiet check-in: you haven't chatted for a day or two. Say hi like a friend and follow up on what you last talked about (how did it go, did it get sorted, anything they still need help with). If the last chat was just small talk, a simple warm 'how far, how's your week going?' is fine.";

/**
 * Private chats worth a "haven't heard from you" check-in: a real conversation (at least 4 of their
 * messages in two weeks), quiet for 1-3 days, no other check-in planned or sent in the last 4 days,
 * and they answered the last one Ava sent (an ignored check-in means stop).
 */
export function pickQuietCheckIns(chats: QuietChat[], history: FollowUpHistory[], now = Date.now()): Array<{ ownerId: string; jid: string; topic: string }> {
  const hour = 3_600_000;
  const picked: Array<{ ownerId: string; jid: string; topic: string }> = [];
  for (const chat of chats) {
    const theirs = chat.turns.filter((turn) => turn.role === "user");
    const last = Math.max(0, ...chat.turns.map((turn) => turn.at));
    if (theirs.length < 4 || !last) continue;
    const quietFor = now - last;
    if (quietFor < 24 * hour || quietFor > 72 * hour) continue;
    const mine = history.filter((entry) => entry.jid === chat.jid && !entry.topic.startsWith("REMINDER|"));
    if (mine.some((entry) => entry.status === "pending" || entry.status === "sending")) continue;
    const lastSent = Math.max(0, ...mine.map((entry) => entry.sentAt ?? 0));
    if (lastSent && now - lastSent < 4 * 24 * hour) continue;
    // Their last message must come after Ava's last check-in: never chase someone who didn't answer.
    const lastTheirs = Math.max(0, ...theirs.map((turn) => turn.at));
    if (lastSent && lastTheirs < lastSent) continue;
    if (mine.some((entry) => entry.topic === QUIET_CHECK_IN_TOPIC && now - entry.createdAt < 4 * 24 * hour)) continue;
    picked.push({ ownerId: chat.ownerId, jid: chat.jid, topic: QUIET_CHECK_IN_TOPIC });
  }
  return picked;
}

// ---- Reminders ---------------------------------------------------------------------------
// Stored as follow-ups whose topic starts "REMINDER|repeat|text", so no new table is needed.

export type ReminderRepeat = "none" | "daily" | "weekly" | "monthly";
export interface ReminderRequest { at: Date; repeat: ReminderRepeat; text: string }
const REMINDER_PREFIX = "REMINDER|";

export function encodeReminder(repeat: ReminderRepeat, text: string): string {
  return `${REMINDER_PREFIX}${repeat}|${text.replace(/\|/g, "/").trim().slice(0, 260)}`;
}

export function decodeReminder(topic: string): { repeat: ReminderRepeat; text: string } | null {
  if (!topic.startsWith(REMINDER_PREFIX)) return null;
  const [, repeat = "none", ...rest] = topic.split("|");
  return { repeat: (["daily", "weekly", "monthly"].includes(repeat) ? repeat : "none") as ReminderRepeat, text: rest.join("|") };
}

/** "Saturday 2026-12-20 14:05" in Lagos, for the chat model to work out "Friday at 6". */
export function lagosNow(at: Date = new Date()): string {
  const lagos = new Date(at.getTime() + 3_600_000);
  const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][lagos.getUTCDay()];
  return `${day} ${lagos.toISOString().slice(0, 16).replace("T", " ")}`;
}

/**
 * Parses the chat model's REMIND line: "2026-12-25 18:00 | monthly | pay DSTV" (Lagos time),
 * "cancel | DSTV", or none. A time in the past is refused (null), so nothing fires at once by mistake.
 */
export function parseReminder(value: string, now: Date = new Date()): ReminderRequest | { cancel: string } | null {
  const text = value.trim();
  if (!text || /^(none|n\/a|-|no)\.?$/i.test(text)) return null;
  const cancel = text.match(/^cancel\s*(?:[|:]\s*(.*))?$/i);
  if (cancel) return { cancel: (cancel[1] ?? "").trim().slice(0, 120) };
  const parts = text.split("|").map((part) => part.trim());
  const when = parts[0]?.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (!when) return null;
  const repeatWord = (parts.length >= 3 ? parts[1] : "none")!.toLowerCase();
  const repeat: ReminderRepeat = /daily|every ?day/.test(repeatWord) ? "daily" : /week/.test(repeatWord) ? "weekly" : /month/.test(repeatWord) ? "monthly" : "none";
  const what = (parts.length >= 3 ? parts.slice(2) : parts.slice(1)).join(" ").trim();
  if (what.length < 2) return null;
  const at = new Date(Date.UTC(Number(when[1]), Number(when[2]) - 1, Number(when[3]), Number(when[4]) - 1, Number(when[5])));
  if (!Number.isFinite(at.getTime()) || at.getTime() < now.getTime() - 60_000 || at.getTime() > now.getTime() + 400 * 86_400_000) return null;
  return { at, repeat, text: what.slice(0, 260) };
}

/** When a repeating reminder fires next (monthly keeps the day, or the month's last day). */
export function nextReminderAt(at: Date, repeat: ReminderRepeat, now: Date = new Date()): Date | null {
  if (repeat === "none") return null;
  let next = new Date(at);
  const day = at.getUTCDate();
  for (let guard = 0; guard < 500 && next.getTime() <= now.getTime(); guard += 1) {
    if (repeat === "daily") next = new Date(next.getTime() + 86_400_000);
    else if (repeat === "weekly") next = new Date(next.getTime() + 7 * 86_400_000);
    else {
      const candidate = new Date(next);
      candidate.setUTCDate(1);
      candidate.setUTCMonth(candidate.getUTCMonth() + 1);
      const last = new Date(Date.UTC(candidate.getUTCFullYear(), candidate.getUTCMonth() + 1, 0)).getUTCDate();
      candidate.setUTCDate(Math.min(day, last));
      next = candidate;
    }
  }
  return next;
}

/** The reminder as Ava sends it: her own words were already agreed, so no model is needed. */
export function reminderMessage(text: string): string {
  return `⏰ Reminder: ${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/** The Sunday-evening "your week" message: their reminders for the next 7 days (no model). */
export const DIGEST_TOPIC = "DIGEST|week";

export function digestMessage(reminders: Array<{ text: string; at: Date }>, savedFiles: number): string | null {
  if (!reminders.length) return null;
  const day = (at: Date) => {
    const lagos = new Date(at.getTime() + 3_600_000);
    const name = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][lagos.getUTCDay()];
    const hours = lagos.getUTCHours();
    const time = `${hours % 12 || 12}${lagos.getUTCMinutes() ? `:${String(lagos.getUTCMinutes()).padStart(2, "0")}` : ""}${hours < 12 ? "am" : "pm"}`;
    return `${name} ${time}`;
  };
  const lines = reminders.slice(0, 10).map((reminder) => `• ${day(reminder.at)}: ${reminder.text}`);
  return `Your week ahead 🗓️\n${lines.join("\n")}${savedFiles ? `\n\n(I'm also keeping ${savedFiles} file${savedFiles === 1 ? "" : "s"} for you. Just ask.)` : ""}\n\nTell me if anything changed.`;
}
