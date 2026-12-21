export interface DmActivityStore {
  readMany(keys: string[]): Promise<Map<string, unknown>>;
  writeMany(entries: Array<[string, unknown]>): Promise<void>;
  keysWithPrefix(prefix: string): Promise<string[]>;
}

export interface DmActivityMessage<T> {
  direction: "inbound" | "outbound";
  id: string;
  at: number;
  /** The original inbound Baileys message, retained briefly for a missed-message recovery. */
  message?: T;
  /** For an outgoing reply, the incoming WhatsApp message it quoted. */
  quotedId?: string;
  /** Set only once the inbound message's work completed successfully. */
  handled?: boolean;
}

export interface DmActivitySnapshot<T> {
  jid: string;
  lastActivityAt: number;
  messages: DmActivityMessage<T>[];
  unattended: Array<DmActivityMessage<T> & { message: T }>;
}

export interface UnattendedDmRecoveryTask<T> {
  jid: string;
  id: string;
  receivedAt: number;
  message: T;
}

interface StoredDmActivity<T> {
  version: 1;
  jid: string;
  lastActivityAt: number;
  messages: DmActivityMessage<T>[];
}

const PREFIX = "dm-activity-";
const MAX_RECENT_MESSAGES = 10;
export const DM_ACTIVITY_RETENTION_MS = 7 * 24 * 60 * 60_000;
export const UNATTENDED_DM_SCAN_INTERVAL_MS = 15 * 60_000;
export const dmActivityMessageKey = (jid: string, id: string) => `${jid}\u0000${id}`;

const activityKey = (jid: string) => `dm-activity-${encodeURIComponent(jid)}`;

function isStoredActivity<T>(value: unknown): value is StoredDmActivity<T> {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<StoredDmActivity<T>>;
  return record.version === 1 && typeof record.jid === "string"
    && typeof record.lastActivityAt === "number" && Array.isArray(record.messages);
}

/**
 * A short-lived audit of private DMs. The durable inbox remains the retry queue; this ledger
 * lets the slower sweep detect a message that fell out of that queue after a processing bug.
 */
export class DmActivityLedger<T = unknown> {
  private readonly tails = new Map<string, Promise<void>>();
  private readonly forgottenAt = new Map<string, number>();

  constructor(private readonly store: DmActivityStore) {}

  isForgottenMessage(jid: string, receivedAt: number): boolean {
    const boundary = this.forgottenAt.get(jid);
    return boundary !== undefined && receivedAt <= boundary;
  }

  recordInbound(jid: string, id: string, message: T, at = Date.now()): Promise<void> {
    if (this.isForgottenMessage(jid, at)) return Promise.resolve();
    return this.mutate(jid, (record) => {
      if (record.messages.some((entry) => entry.id === id && entry.direction === "inbound")) return record;
      record.messages.push({ direction: "inbound", id, at, message, handled: false });
      record.lastActivityAt = Math.max(record.lastActivityAt, at);
      return this.trim(record);
    });
  }

  recordOutbound(jid: string, id: string, quotedId?: string, at = Date.now()): Promise<void> {
    return this.mutate(jid, (record) => {
      const existing = record.messages.find((entry) => entry.id === id && entry.direction === "outbound");
      if (existing) {
        if (!existing.quotedId && quotedId) existing.quotedId = quotedId;
      } else {
        record.messages.push({ direction: "outbound", id, at, ...(quotedId ? { quotedId } : {}) });
      }
      record.lastActivityAt = Math.max(record.lastActivityAt, at);
      return this.trim(record);
    }, false);
  }

  markHandled(jid: string, id: string): Promise<void> {
    return this.mutate(jid, (record) => {
      const inbound = record.messages.find((entry) => entry.direction === "inbound" && entry.id === id);
      if (inbound) inbound.handled = true;
      return record;
    }, false);
  }

  async forgetChat(jid: string, at = Date.now()): Promise<void> {
    this.forgottenAt.set(jid, Math.max(at, this.forgottenAt.get(jid) ?? at));
    const previous = this.tails.get(jid) ?? Promise.resolve();
    const operation = previous.then(() => this.store.writeMany([[activityKey(jid), null]]));
    const tail = operation.then(() => undefined, () => undefined);
    this.tails.set(jid, tail);
    void tail.then(() => { if (this.tails.get(jid) === tail) this.tails.delete(jid); });
    await operation;
  }

  /** Lists DMs active in the last week, with at most ten recent messages and missed inbound turns. */
  async listActive(now = Date.now()): Promise<Array<DmActivitySnapshot<T>>> {
    const keys = await this.store.keysWithPrefix(PREFIX);
    if (!keys.length) return [];
    const values = await this.store.readMany(keys);
    const cutoff = now - DM_ACTIVITY_RETENTION_MS;
    const expired: Array<[string, null]> = [];
    const active: Array<DmActivitySnapshot<T>> = [];
    for (const key of keys) {
      const value = values.get(key);
      if (!isStoredActivity<T>(value)) continue;
      if (value.lastActivityAt < cutoff) {
        expired.push([key, null]);
        continue;
      }
      const messages = value.messages.slice(-MAX_RECENT_MESSAGES);
      const repliedIds = new Set(value.messages.filter((entry) => entry.direction === "outbound" && entry.quotedId).map((entry) => entry.quotedId));
      const unattended = value.messages.flatMap((entry, index) => {
        if (entry.direction !== "inbound" || entry.handled || entry.at < cutoff || entry.message === undefined) return [];
        return repliedIds.has(entry.id) ? [] : [{ ...entry, message: entry.message }];
      });
      active.push({ jid: value.jid, lastActivityAt: value.lastActivityAt, messages, unattended });
    }
    if (expired.length) await this.store.writeMany(expired);
    return active.sort((a, b) => a.lastActivityAt - b.lastActivityAt || a.jid.localeCompare(b.jid));
  }

  private trim(record: StoredDmActivity<T>): StoredDmActivity<T> {
    record.messages.sort((a, b) => a.at - b.at);
    const latest = record.messages.slice(-MAX_RECENT_MESSAGES);
    const repliedIds = new Set(record.messages.filter((entry) => entry.direction === "outbound" && entry.quotedId).map((entry) => entry.quotedId));
    const unfinished = record.messages.filter((entry) => entry.direction === "inbound" && !entry.handled && !repliedIds.has(entry.id));
    const keep = new Set([...unfinished, ...latest]);
    record.messages = record.messages.filter((entry) => keep.has(entry));
    return record;
  }

  private mutate(jid: string, update: (record: StoredDmActivity<T>) => StoredDmActivity<T>, createIfMissing = true): Promise<void> {
    const previous = this.tails.get(jid) ?? Promise.resolve();
    const operation = previous.then(async () => {
      const key = activityKey(jid);
      const stored = (await this.store.readMany([key])).get(key);
      if (!isStoredActivity<T>(stored) && !createIfMissing) return;
      const record: StoredDmActivity<T> = isStoredActivity<T>(stored)
        ? { ...stored, messages: [...stored.messages] }
        : { version: 1, jid, lastActivityAt: 0, messages: [] };
      await this.store.writeMany([[key, update(record)]]);
    });
    const tail = operation.then(() => undefined, () => undefined);
    this.tails.set(jid, tail);
    void tail.then(() => { if (this.tails.get(jid) === tail) this.tails.delete(jid); });
    return operation;
  }
}

/** Excludes work already in the durable retry queue and preserves per-chat arrival order. */
export function planUnattendedDmRecovery<T>(
  chats: Array<DmActivitySnapshot<T>>,
  pendingMessageKeys: ReadonlySet<string>,
): Array<UnattendedDmRecoveryTask<T>> {
  return chats.flatMap((chat) => chat.unattended
    .filter((entry) => !pendingMessageKeys.has(dmActivityMessageKey(chat.jid, entry.id)))
    .map((entry) => ({ jid: chat.jid, id: entry.id, receivedAt: entry.at, message: entry.message })))
    .sort((a, b) => a.receivedAt - b.receivedAt || a.jid.localeCompare(b.jid));
}
