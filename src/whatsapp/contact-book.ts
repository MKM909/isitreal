/**
 * Ava's own address book: who has talked to her, whether she has saved their number, whether they
 * have seen her Status (proof they saved hers), and when she last asked them to save her number.
 *
 * WhatsApp only shows a Status to people who have the poster's number in their contacts, and it never
 * says whether someone saved yours. A view receipt on one of her Status posts is the only signal, so
 * "hasn't viewed a Status yet" stands in for "hasn't saved her number".
 */

export interface ContactRecord {
  version: 1;
  /** Bare user id this record is stored under (phone digits when known, else the LID digits). */
  key: string;
  pn?: string;
  lid?: string;
  name?: string;
  firstSeenAt: number;
  /** Last private message from them (they chat with her in DM). */
  lastDmAt?: number;
  /** Times they spoke to her directly in a group (tag, reply, her name), newest last. */
  groupTalks: number[];
  /** The group they last spoke to her in, for the intro DM. */
  groupJid?: string;
  savedAt?: number;
  savedName?: string;
  saveFailedAt?: number;
  introAt?: number;
  /** Failed hello attempts; after a few she stops trying instead of retrying every 20 minutes. */
  introFailures?: number;
  nudges: number[];
  viewedStatusAt?: number;
}

export interface ContactBookStore {
  readMany(keys: string[]): Promise<Map<string, unknown>>;
  writeMany(entries: Array<[string, unknown]>): Promise<void>;
  keysWithPrefix(prefix: string): Promise<string[]>;
}

const PREFIX = "contact-book-";
const DAY = 86_400_000;
/** Direct words with her in a group, within a week, that count as "vibing" with her. */
export const VIBE_TALKS = 3;
export const VIBE_WINDOW_MS = 7 * DAY;
export const NUDGE_EVERY_MS = 7 * DAY;
/** Weekly asks stop after this many unanswered ones; a Status view stops them for good. */
export const MAX_NUDGES = 4;
const RETRY_SAVE_AFTER_MS = DAY;

export function bareUser(jid: string): string {
  return jid.split("@")[0]!.split(":")[0]!;
}

export function vibesWithAva(record: ContactRecord, now = Date.now()): boolean {
  return record.groupTalks.filter((at) => now - at <= VIBE_WINDOW_MS).length >= VIBE_TALKS;
}

/**
 * A number is saved for people who DM her, and for people who clearly vibe with her in a group, but
 * only once, only under their own WhatsApp name, and never over a contact already in her address
 * book (whatever it's called there is the owner's choice).
 */
export function needsSaving(record: ContactRecord, inAddressBook: (pn: string) => boolean, now = Date.now()): boolean {
  if (!record.pn || !record.name) return false;
  if (record.savedAt !== undefined || inAddressBook(record.pn)) return false;
  if (record.lastDmAt === undefined && !vibesWithAva(record, now)) return false;
  return record.saveFailedAt === undefined || now - record.saveFailedAt >= RETRY_SAVE_AFTER_MS;
}

/** One private hello, ever, to someone who vibed with her in a group but has never DMed her. */
export function dueForIntro(record: ContactRecord, now = Date.now()): boolean {
  return record.introAt === undefined && record.lastDmAt === undefined && (record.introFailures ?? 0) < 3 && vibesWithAva(record, now);
}

/** A weekly "save my number" ask, until they view a Status or have been asked MAX_NUDGES times. */
export function dueForNudge(record: ContactRecord, now = Date.now()): boolean {
  if (record.viewedStatusAt !== undefined || record.nudges.length >= MAX_NUDGES) return false;
  if (record.lastDmAt === undefined && record.introAt === undefined) return false;
  // Not in the middle of a conversation, and not in their first day with her.
  if (record.lastDmAt !== undefined && now - record.lastDmAt < 2 * 60 * 60_000) return false;
  if (now - record.firstSeenAt < DAY) return false;
  const lastAsk = Math.max(record.introAt ?? record.firstSeenAt, ...record.nudges);
  return now - lastAsk >= NUDGE_EVERY_MS;
}

export function nudgeMessage(name: string | undefined): string {
  const hi = name ? `Hey ${name.split(" ")[0]} 😊` : "Hey 😊";
  return `${hi} Did you get a chance to save my number yet? Once you do, you'll see my Status, where I share the latest scams going round so you can spot them early.\n\nMy contact card is below if that helps. And if you've already saved it, thank you! 🙏`;
}

export function introMessage(name: string | undefined, groupName: string | undefined): string {
  const hi = name ? `Hey ${name.split(" ")[0]} 👋` : "Hey 👋";
  const where = groupName ? ` from ${groupName}` : " from the group";
  return `${hi} It's Ava${where}. I enjoyed chatting with you there!\n\nQuick intro: I check whether messages, links, job offers, investment plans and payment requests are real or scams. I can also set reminders, sum up long voice notes and help you write messages. Just send me anything here, any time.\n\nI've saved your number. Save mine too (contact card below) so you can see my Status, where I post the latest scams going round 🙏`;
}

export function avaVcard(number: string): string {
  return ["BEGIN:VCARD", "VERSION:3.0", "FN:Ava - Is It Real", "ORG:Is It Real;", `TEL;type=CELL;type=VOICE;waid=${number}:+${number}`, "END:VCARD"].join("\n");
}

function isRecord(value: unknown): value is ContactRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<ContactRecord>;
  return record.version === 1 && typeof record.key === "string" && typeof record.firstSeenAt === "number"
    && Array.isArray(record.groupTalks) && Array.isArray(record.nudges);
}

/** In-memory book, loaded once and written back in batches. */
export class ContactBook {
  private readonly records = new Map<string, ContactRecord>();
  /** Any known id's bare user (phone or LID digits) -> record key. */
  private readonly aliases = new Map<string, string>();
  private readonly dirty = new Set<string>();
  private loaded: Promise<void> | null = null;

  constructor(private readonly store?: ContactBookStore) {}

  load(): Promise<void> {
    if (!this.store) return Promise.resolve();
    this.loaded ??= (async () => {
      const keys = await this.store!.keysWithPrefix(PREFIX);
      for (let index = 0; index < keys.length; index += 200) {
        const values = await this.store!.readMany(keys.slice(index, index + 200));
        for (const value of values.values()) if (isRecord(value)) this.index(value);
      }
    })().catch((error) => { this.loaded = null; throw error; });
    return this.loaded;
  }

  private index(record: ContactRecord): void {
    this.records.set(record.key, record);
    this.aliases.set(record.key, record.key);
    if (record.pn) this.aliases.set(bareUser(record.pn), record.key);
    if (record.lid) this.aliases.set(bareUser(record.lid), record.key);
  }

  find(id: string): ContactRecord | undefined {
    const key = this.aliases.get(bareUser(id));
    return key ? this.records.get(key) : undefined;
  }

  /** Finds or creates the record for a person, merging their phone and LID ids. */
  private upsert(ids: string[], name: string | undefined, now: number): ContactRecord | undefined {
    const pn = ids.find((id) => id.endsWith("@s.whatsapp.net"));
    const lid = ids.find((id) => id.endsWith("@lid"));
    if (!pn && !lid) return undefined;
    let record = ids.map((id) => this.find(id)).find(Boolean);
    if (record && pn && record.key !== bareUser(pn) && !record.pn) {
      // First time we learn their phone number: re-key the record under it.
      this.records.delete(record.key);
      this.dirty.add(record.key);
      record = { ...record, key: bareUser(pn) };
    }
    record ??= { version: 1, key: bareUser(pn ?? lid!), firstSeenAt: now, groupTalks: [], nudges: [] };
    if (pn) record.pn = `${bareUser(pn)}@s.whatsapp.net`;
    if (lid) record.lid = `${bareUser(lid)}@lid`;
    const clean = name?.trim().slice(0, 60);
    if (clean && clean !== "Someone") record.name = clean;
    this.index(record);
    this.dirty.add(record.key);
    return record;
  }

  noteDm(ids: string[], name?: string, now = Date.now()): ContactRecord | undefined {
    const record = this.upsert(ids, name, now);
    if (record) record.lastDmAt = now;
    return record;
  }

  noteGroupTalk(ids: string[], name: string | undefined, groupJid: string, now = Date.now()): ContactRecord | undefined {
    const record = this.upsert(ids, name, now);
    if (!record) return undefined;
    record.groupTalks = [...record.groupTalks.filter((at) => now - at <= VIBE_WINDOW_MS), now].slice(-10);
    record.groupJid = groupJid;
    return record;
  }

  /** People who messaged her before the book existed (from the Status audience). */
  noteKnown(pn: string, lastSeenAt: number): void {
    if (this.find(pn)) return;
    const record = this.upsert([pn], undefined, lastSeenAt);
    if (record) record.lastDmAt = lastSeenAt;
  }

  /** Fills in the WhatsApp display name of someone already in the book who has none yet. */
  learnName(ids: string[], name: string | undefined): boolean {
    const record = ids.map((id) => this.find(id)).find(Boolean);
    const clean = name?.trim().slice(0, 60);
    if (!record || record.name || !clean || clean === "Someone") return false;
    this.upsert(ids, clean, record.firstSeenAt);
    return true;
  }

  markViewedStatus(id: string, now = Date.now()): boolean {
    const record = this.find(id);
    if (!record || record.viewedStatusAt !== undefined) return false;
    record.viewedStatusAt = now;
    this.dirty.add(record.key);
    return true;
  }

  update(record: ContactRecord, change: Partial<ContactRecord>): void {
    Object.assign(record, change);
    this.dirty.add(record.key);
  }

  all(): ContactRecord[] {
    return [...this.records.values()];
  }

  async flush(): Promise<void> {
    if (!this.store || !this.dirty.size) return;
    const keys = [...this.dirty];
    this.dirty.clear();
    // A re-keyed record leaves its old key behind as null so it is not loaded twice.
    const entries = keys.map((key) => [`${PREFIX}${key}`, this.records.get(key) ?? null] as [string, unknown]);
    try {
      await this.store.writeMany(entries);
    } catch (error) {
      for (const key of keys) this.dirty.add(key);
      throw error;
    }
  }
}
