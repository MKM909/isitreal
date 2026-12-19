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

export function formatGroupLinkWarning(links: Array<{ url: string; risk: string; summary: string }>): string | null {
  const risky = links.filter((link) => link.risk === "malicious" || link.risk === "suspicious");
  if (risky.length === 0) return null;
  const lines = risky.slice(0, 3).map((link) => {
    const label = link.risk === "malicious" ? "appears MALICIOUS" : "has warning signs";
    const host = safeHost(link.url);
    const summary = link.summary.trim().replace(/\s+/g, " ").slice(0, 400);
    return `• ${host} ${label}.${summary ? " " + summary : ""}`;
  });
  return [
    "⚠️ Is It Real? warning about a link shared above:",
    ...lines,
    "Don't enter passwords, BVN, card details or OTPs on this site, and don't forward it until it's confirmed.",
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
