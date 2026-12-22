import { readFile, rename, writeFile } from "node:fs/promises";

export type GroupCommand = "on" | "off" | "status";

export const GROUP_ACTIVATION_NOTICE =
  "Is It Real? link checks are now ON for this group. I'll check links shared here and post a warning in this group only when a link looks suspicious or malicious. A group admin can send \"!isitreal off\" to stop.";
export const GROUP_DEACTIVATION_NOTICE = "Is It Real? link checks are now OFF for this group. I won't read or check links here until an admin sends \"!isitreal on\".";
export const GROUP_ADMIN_ONLY_NOTICE = "Only a group admin can turn Is It Real? link checks on or off.";

/** Parses "!isitreal on|off|status" (also "/isitreal"). */
export function parseGroupCommand(text: string | null): GroupCommand | null {
  const match = text?.trim().match(/^[!/]isitreal\s+(on|off|status)\s*$/i);
  return match ? (match[1]!.toLowerCase() as GroupCommand) : null;
}

export function isGroupJid(jid: string): boolean {
  return jid.endsWith("@g.us");
}

export function isAdminParticipant(
  participants: Array<{ id: string; lid?: string; jid?: string; admin?: string | null }>,
  sender: string,
): boolean {
  const senderUser = bareUser(sender);
  return participants.some((participant) =>
    Boolean(participant.admin)
    && [participant.id, participant.lid, participant.jid].some((id) => id && (id === sender || bareUser(id) === senderUser)));
}

function bareUser(jid: string): string {
  return jid.split("@")[0]!.split(":")[0]!;
}

export function formatGroupLinkWarning(links: Array<{ url: string; risk: string; summary: string }>, senderTag = ""): string | null {
  const risky = links.filter((link) => link.risk === "malicious" || link.risk === "suspicious");
  if (risky.length === 0) return null;
  const lines = risky.slice(0, 3).map((link) => {
    const label = link.risk === "malicious" ? "appears MALICIOUS" : "has warning signs";
    const host = safeHost(link.url);
    const summary = link.summary.trim().replace(/\s+/g, " ").slice(0, 400);
    return `• ${host} ${label}.${summary ? " " + summary : ""}`;
  });
  return [
    `⚠️ ${senderTag ? senderTag + ", careful" : "Careful"}: the link you shared looks risky.`,
    ...lines,
    "Everyone: please don't open it or enter passwords, BVN, card details or codes there, and don't forward it.",
    "If you already opened it or typed anything in, message me privately and I'll help you.",
  ].join("\n");
}

function safeHost(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./i, ""); } catch { return "This link"; }
}

export interface GroupListPersistence {
  load(): Promise<unknown>;
  save(groups: string[]): Promise<void>;
}

export function fileGroupPersistence(path: string): GroupListPersistence {
  return {
    load: async () => JSON.parse(await readFile(path, "utf8")) as unknown,
    save: async (groups) => {
      const temporaryPath = `${path}.tmp`;
      await writeFile(temporaryPath, JSON.stringify(groups), { encoding: "utf8", mode: 0o600 });
      await rename(temporaryPath, path);
    },
  };
}

/** Remembers which groups an admin has activated. */
export class MonitoredGroupStore {
  private groups = new Set<string>();
  constructor(private readonly persistence: GroupListPersistence) {}

  async load(): Promise<void> {
    try {
      const parsed = await this.persistence.load();
      if (Array.isArray(parsed)) this.groups = new Set(parsed.filter((value): value is string => typeof value === "string" && isGroupJid(value)));
    } catch { this.groups = new Set(); }
  }

  has(jid: string): boolean { return this.groups.has(jid); }

  async set(jid: string, enabled: boolean): Promise<void> {
    if (enabled) this.groups.add(jid); else this.groups.delete(jid);
    await this.persistence.save([...this.groups]);
  }
}

/** Remembers recent link verdicts so a link reshared in groups is not re-investigated. */
export class LinkVerdictCache<T> {
  private entries = new Map<string, { value: T; expiresAt: number }>();
  constructor(private readonly ttlMs: number, private readonly maxEntries = 2_000) {}

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) { this.entries.delete(key); return undefined; }
    return entry.value;
  }

  set(key: string, value: T, now = Date.now()): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: now + this.ttlMs });
    if (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value as string);
  }
}

/** Collects incoming items and hands them over in batches on a fixed interval. */
export class IntervalScanQueue<T> {
  private pending: T[] = [];
  private timer: NodeJS.Timeout | undefined;
  private draining = false;

  constructor(
    private readonly intervalMs: number,
    private readonly maxPending: number,
    private readonly handle: (batch: T[]) => Promise<void>,
  ) {}

  push(item: T): boolean {
    if (this.pending.length >= this.maxPending) return false;
    this.pending.push(item);
    return true;
  }

  get size(): number { return this.pending.length; }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => { void this.drain(); }, this.intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** Runs one scan; skipped when the previous scan is still running. */
  async drain(): Promise<void> {
    if (this.draining || this.pending.length === 0) return;
    this.draining = true;
    const batch = this.pending;
    this.pending = [];
    try { await this.handle(batch); } catch { /* handler reports its own failures */ } finally { this.draining = false; }
  }
}

export interface MessageContext {
  mentionedJids: string[];
  /** Author of the message being replied to, if this is a reply. */
  quotedAuthor?: string;
  quotedMessage?: unknown;
  /** Where the quoted message lives ("status@broadcast" for a reply to a Status post). */
  quotedRemoteJid?: string;
  quotedId?: string;
}

/** Finds WhatsApp's contextInfo (mentions, quoted reply) inside any message wrapper. */
export function getMessageContext(content: unknown, depth = 0): MessageContext {
  if (!content || typeof content !== "object" || depth > 5) return { mentionedJids: [] };
  const record = content as Record<string, unknown>;
  const info = record.contextInfo as Record<string, unknown> | undefined;
  if (info && typeof info === "object") {
    return {
      mentionedJids: Array.isArray(info.mentionedJid) ? info.mentionedJid.filter((jid): jid is string => typeof jid === "string") : [],
      quotedAuthor: typeof info.participant === "string" ? info.participant : undefined,
      quotedMessage: info.quotedMessage ?? undefined,
      quotedRemoteJid: typeof info.remoteJid === "string" ? info.remoteJid : undefined,
      quotedId: typeof info.stanzaId === "string" ? info.stanzaId : undefined,
    };
  }
  for (const value of Object.values(record)) {
    if (value && typeof value === "object") {
      const found = getMessageContext(value, depth + 1);
      if (found.mentionedJids.length || found.quotedAuthor || found.quotedMessage || found.quotedRemoteJid || found.quotedId) return found;
    }
  }
  return { mentionedJids: [] };
}

function sameUser(a: string, b: string): boolean {
  return bareUser(a) === bareUser(b);
}

/** True when a group message @mentions the bot or replies to one of the bot's messages. */
export function isBotAddressed(context: MessageContext, botIds: string[]): boolean {
  const ids = botIds.filter(Boolean);
  return context.mentionedJids.some((jid) => ids.some((id) => sameUser(jid, id)))
    || Boolean(context.quotedAuthor && ids.some((id) => sameUser(context.quotedAuthor!, id)));
}

/** Removes the bot's own @mention tokens from the text. */
export function stripBotMentions(text: string, botIds: string[]): string {
  const users = new Set(botIds.filter(Boolean).map(bareUser));
  return text.replace(/@(\d{5,})/g, (token, user: string) => (users.has(user) ? "" : token)).replace(/\s{2,}/g, " ").trim();
}

/** The "@123…" text WhatsApp renders as a tag when the jid is also passed in `mentions`. */
export function mentionTag(jid: string): string {
  return `@${bareUser(jid)}`;
}

/**
 * A name safe to show the model. WhatsApp names can be blank, a phone number, or only symbols/emoji;
 * those become a neutral label (the reply still tags the person by their WhatsApp id, so it reaches them).
 */
export function displayNameForModel(pushName: string | null | undefined): string {
  const name = (pushName ?? "").replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202f]/g, "").trim().slice(0, 40);
  const letters = name.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 2 || /^[+\d\s()-]+$/.test(name)) return "A group member";
  return name;
}

function normalizeJid(jid: string | null | undefined): string | null {
  if (!jid || !jid.includes("@")) return null;
  const [user, server] = jid.split("@");
  return `${user!.split(":")[0]}@${server}`;
}

/**
 * Every WhatsApp id this message's author is known by (phone-number jid first, then LID jid).
 * Used to recognise the same person across a group and their private chat.
 */
export function personIds(key: { remoteJid?: string | null; participant?: string | null; senderPn?: string; senderLid?: string; participantPn?: string; participantLid?: string }, fallbackParticipant?: string | null): string[] {
  const group = Boolean(key.remoteJid?.endsWith("@g.us"));
  const ids = group
    ? [key.participantPn, key.participant ?? fallbackParticipant, key.participantLid]
    : [key.senderPn, key.remoteJid, key.senderLid];
  const normalized = ids.map(normalizeJid).filter((id): id is string => Boolean(id));
  const phoneFirst = [...normalized.filter((id) => id.endsWith("@s.whatsapp.net")), ...normalized.filter((id) => !id.endsWith("@s.whatsapp.net"))];
  return [...new Set(phoneFirst)];
}

/** Ava's own website: never auto-checked (a new domain, so she'd warn people about herself). */
export function isOwnSiteUrl(url: string, ownHosts: string[] = ["isitreal.cv"]): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    return ownHosts.some((own) => host === own || host.endsWith(`.${own}`));
  } catch { return false; }
}

/**
 * Someone in the last few messages asked for a link ("send the link", "what's the site?", "web url
 * for X"): a link that follows is an answer between friends, not a forwarded offer, so the group is
 * only interrupted if it is actually malicious.
 */
export function linkWasRequested(thread: Array<{ text: string; at: number }>, now = Date.now()): boolean {
  return thread
    .filter((entry) => now - entry.at <= 10 * 60_000)
    .slice(-6)
    .some((entry) => /\b(?:send|drop|share|give|post|paste|forward)\b[^.?!]{0,25}\b(?:the |your |that |a |me )?(?:link|url|site|website|address)\b/i.test(entry.text)
      || /\b(?:link|url|website|site|web address)\b[^.?!]{0,30}\?/i.test(entry.text)
      || /\b(?:web ?url|website|site|link) (?:for|to|of)\b/i.test(entry.text)
      || /\bwhat(?:'s| is) (?:the|your|their) (?:link|url|site|website)\b/i.test(entry.text));
}
