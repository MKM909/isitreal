export interface DmInboxStore {
  readMany(keys: string[]): Promise<Map<string, unknown>>;
  writeMany(entries: Array<[string, unknown]>): Promise<void>;
  keysWithPrefix(prefix: string): Promise<string[]>;
}

export interface DmInboxEntry<T> {
  key: string;
  jid: string;
  id: string;
  receivedAt: number;
  attempts: number;
  nextAttemptAt: number;
  stored: T;
}

interface StoredDmInboxEntry<T> extends Omit<DmInboxEntry<T>, "key"> {
  version: 1;
}

interface LegacyPending<T> {
  id: string;
  at: number;
  stored: T;
}

const PREFIX = "pending-dm-";
const LEGACY_PREFIX = "pending-";

/** Synchronous claim guard shared by live delivery and the periodic recovery scan. */
export class ActiveDmInboxWork {
  private readonly activeKeys = new Set<string>();

  has(key: string): boolean { return this.activeKeys.has(key); }

  hasForChat(jid: string): boolean {
    const chatPrefix = `${PREFIX}${encodeURIComponent(jid)}--`;
    return [...this.activeKeys].some((key) => key.startsWith(chatPrefix));
  }

  claim(key: string): boolean {
    if (this.activeKeys.has(key)) return false;
    this.activeKeys.add(key);
    return true;
  }

  release(key: string): void { this.activeKeys.delete(key); }
}

function inboxKey(jid: string, id: string): string {
  return `${PREFIX}${encodeURIComponent(jid)}--${encodeURIComponent(id)}`;
}

function isStoredEntry<T>(value: unknown): value is StoredDmInboxEntry<T> {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<StoredDmInboxEntry<T>>;
  return entry.version === 1 && typeof entry.jid === "string" && typeof entry.id === "string"
    && typeof entry.receivedAt === "number" && typeof entry.attempts === "number"
    && typeof entry.nextAttemptAt === "number" && entry.stored !== undefined;
}

/**
 * Durable, per-message DM recovery. An entry stays in the store until its reply has completed,
 * so another message from the same chat cannot overwrite it. Retries use exponential backoff.
 */
export class DurableDmInbox<T = unknown> {
  private readonly forgottenAt = new Map<string, number>();

  constructor(
    private readonly store: DmInboxStore,
    private readonly retryBaseMs = 30_000,
    private readonly retryMaxMs = 15 * 60_000,
  ) {}

  isForgottenMessage(jid: string, receivedAt: number): boolean {
    const boundary = this.forgottenAt.get(jid);
    return boundary !== undefined && receivedAt <= boundary;
  }

  async save(jid: string, id: string, stored: T, receivedAt: number): Promise<DmInboxEntry<T> | null> {
    if (this.isForgottenMessage(jid, receivedAt)) return null;
    const key = inboxKey(jid, id);
    const existing = (await this.store.readMany([key])).get(key);
    if (isStoredEntry<T>(existing)) return { key, ...existing };

    const entry: StoredDmInboxEntry<T> = {
      version: 1,
      jid,
      id,
      receivedAt,
      attempts: 0,
      nextAttemptAt: receivedAt,
      stored,
    };
    await this.store.writeMany([[key, entry]]);
    // A concurrent forget may have started while the store write was in flight. Remove the
    // stale record after the write too, so it cannot survive or be recovered later.
    if (this.isForgottenMessage(jid, receivedAt)) {
      await this.store.writeMany([[key, null]]);
      return null;
    }
    return { key, ...entry };
  }

  async forgetChat(jid: string, at = Date.now()): Promise<void> {
    this.forgottenAt.set(jid, Math.max(at, this.forgottenAt.get(jid) ?? at));
    const prefix = `${PREFIX}${encodeURIComponent(jid)}--`;
    const keys = await this.store.keysWithPrefix(prefix);
    await this.store.writeMany([...new Set([...keys, `${LEGACY_PREFIX}${jid}`])].map((key) => [key, null]));
  }

  async listDue(now = Date.now(), limit = 200): Promise<DmInboxEntry<T>[]> {
    return (await this.listPending()).filter((entry) => entry.nextAttemptAt <= now).slice(0, Math.max(0, limit));
  }

  async listPending(): Promise<DmInboxEntry<T>[]> {
    const currentKeys = await this.store.keysWithPrefix(PREFIX);
    const legacyKeys = (await this.store.keysWithPrefix(LEGACY_PREFIX)).filter((key) => !key.startsWith(PREFIX));
    const keys = [...new Set([...currentKeys, ...legacyKeys])];
    if (!keys.length) return [];

    const values = await this.store.readMany(keys);
    const entries: DmInboxEntry<T>[] = [];
    const migrated: Array<[string, unknown]> = [];
    const forgottenKeys: Array<[string, null]> = [];
    for (const key of keys) {
      const value = values.get(key);
      if (isStoredEntry<T>(value)) {
        if (this.isForgottenMessage(value.jid, value.receivedAt)) {
          forgottenKeys.push([key, null]);
          continue;
        }
        entries.push({ key, ...value });
        continue;
      }
      if (!key.startsWith(LEGACY_PREFIX) || key.startsWith(PREFIX) || !value || typeof value !== "object") continue;

      const legacy = value as Partial<LegacyPending<T>>;
      const jid = key.slice(LEGACY_PREFIX.length);
      if (!jid || typeof legacy.id !== "string" || !legacy.id || typeof legacy.at !== "number" || legacy.stored === undefined) continue;
      if (this.isForgottenMessage(jid, legacy.at)) {
        forgottenKeys.push([key, null]);
        continue;
      }
      const canonicalKey = inboxKey(jid, legacy.id);
      const canonical: StoredDmInboxEntry<T> = {
        version: 1,
        jid,
        id: legacy.id,
        receivedAt: legacy.at,
        attempts: 0,
        nextAttemptAt: legacy.at,
        stored: legacy.stored,
      };
      migrated.push([canonicalKey, canonical], [key, null]);
      entries.push({ key: canonicalKey, ...canonical });
    }

    // Move old one-message-per-chat records to unique keys before returning them for processing.
    if (migrated.length) await this.store.writeMany(migrated);
    const staleAfterMigration = entries.filter((entry) => this.isForgottenMessage(entry.jid, entry.receivedAt)).map((entry) => [entry.key, null] as [string, null]);
    if (forgottenKeys.length || staleAfterMigration.length) await this.store.writeMany([...forgottenKeys, ...staleAfterMigration]);
    return entries.filter((entry) => !this.isForgottenMessage(entry.jid, entry.receivedAt))
      .sort((a, b) => a.receivedAt - b.receivedAt || a.key.localeCompare(b.key));
  }

  async hasPendingForChat(jid: string, exceptId?: string): Promise<boolean> {
    const prefix = `${PREFIX}${encodeURIComponent(jid)}--`;
    const keys = await this.store.keysWithPrefix(prefix);
    const exceptKey = exceptId ? inboxKey(jid, exceptId) : undefined;
    return keys.some((key) => key !== exceptKey);
  }

  async noteAttempt(key: string, now = Date.now()): Promise<void> {
    const value = (await this.store.readMany([key])).get(key);
    if (!isStoredEntry<T>(value)) return;
    const attempts = value.attempts + 1;
    await this.store.writeMany([[key, { ...value, attempts, nextAttemptAt: now + this.retryDelay(attempts) } satisfies StoredDmInboxEntry<T>]]);
  }

  /** Moves a failed in-flight attempt's retry time without counting it as a second attempt. */
  async reschedule(key: string, now = Date.now()): Promise<void> {
    const value = (await this.store.readMany([key])).get(key);
    if (!isStoredEntry<T>(value)) return;
    await this.store.writeMany([[key, { ...value, nextAttemptAt: now + this.retryDelay(Math.max(1, value.attempts)) } satisfies StoredDmInboxEntry<T>]]);
  }

  private retryDelay(attempts: number): number {
    return Math.min(this.retryMaxMs, this.retryBaseMs * 2 ** Math.min(20, attempts - 1));
  }

  async complete(key: string): Promise<void> {
    await this.store.writeMany([[key, null]]);
  }
}
