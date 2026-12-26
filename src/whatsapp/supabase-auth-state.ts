import { BufferJSON, initAuthCreds, proto, type AuthenticationState, type SignalDataTypeMap } from "@whiskeysockets/baileys";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const TABLE = "whatsapp_session_store";
const STORE_TIMEOUT_MS = 20_000;

export function createSessionStoreClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const secret = (process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!url || !secret) return null;
  return createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    // Baileys handles messages one at a time and waits for these reads and writes: a request that
    // never finished would hold up every chat behind it.
    global: {
      fetch: (input, init) => fetch(input, {
        ...init,
        signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(STORE_TIMEOUT_MS)]) : AbortSignal.timeout(STORE_TIMEOUT_MS),
      }),
    },
  });
}

/** Key/value rows for one WhatsApp session, using the same key names as Baileys' multi-file auth files. */
export class SessionKeyValueStore {
  constructor(private readonly client: SupabaseClient, private readonly sessionId: string) {}

  async read(key: string): Promise<unknown> {
    const { data, error } = await this.client.from(TABLE).select("value").eq("session_id", this.sessionId).eq("key", key).maybeSingle();
    if (error) throw new Error(`WhatsApp session read failed: ${error.message}`);
    return data ? JSON.parse(data.value, BufferJSON.reviver) as unknown : null;
  }

  async readMany(keys: string[]): Promise<Map<string, unknown>> {
    const result = new Map<string, unknown>();
    for (let index = 0; index < keys.length; index += 200) {
      const { data, error } = await this.client.from(TABLE).select("key,value").eq("session_id", this.sessionId).in("key", keys.slice(index, index + 200));
      if (error) throw new Error(`WhatsApp session read failed: ${error.message}`);
      for (const row of data ?? []) result.set(row.key as string, JSON.parse(row.value as string, BufferJSON.reviver));
    }
    return result;
  }

  async writeMany(entries: Array<[string, unknown]>): Promise<void> {
    const upserts = entries.filter(([, value]) => value != null)
      .map(([key, value]) => ({ session_id: this.sessionId, key, value: JSON.stringify(value, BufferJSON.replacer), updated_at: new Date().toISOString() }));
    const deletes = entries.filter(([, value]) => value == null).map(([key]) => key);
    for (let index = 0; index < upserts.length; index += 200) {
      const { error } = await this.client.from(TABLE).upsert(upserts.slice(index, index + 200));
      if (error) throw new Error(`WhatsApp session write failed: ${error.message}`);
    }
    if (deletes.length) {
      const { error } = await this.client.from(TABLE).delete().eq("session_id", this.sessionId).in("key", deletes);
      if (error) throw new Error(`WhatsApp session delete failed: ${error.message}`);
    }
  }

  /** Key names starting with a prefix (e.g. "session-": every chat the bot has an encryption session with). */
  async keysWithPrefix(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    for (let from = 0; ; from += 1_000) {
      const { data, error } = await this.client.from(TABLE).select("key").eq("session_id", this.sessionId).like("key", `${prefix}%`).range(from, from + 999);
      if (error) throw new Error(`WhatsApp session read failed: ${error.message}`);
      keys.push(...(data ?? []).map((row) => row.key as string));
      if (!data || data.length < 1_000) return keys;
    }
  }

  /** Raw upsert of already-serialized values (used by the one-time local import). */
  async importRaw(rows: Array<{ key: string; value: string }>): Promise<void> {
    const upserts = rows.map((row) => ({ session_id: this.sessionId, ...row, updated_at: new Date().toISOString() }));
    for (let index = 0; index < upserts.length; index += 200) {
      const { error } = await this.client.from(TABLE).upsert(upserts.slice(index, index + 200));
      if (error) throw new Error(`WhatsApp session import failed: ${error.message}`);
    }
  }
}

export function sessionKeyName(file: string): string {
  return file.replace(/\//g, "__").replace(/:/g, "-");
}

/** Drop-in replacement for useMultiFileAuthState that persists to Supabase. */
export async function useSupabaseAuthState(store: SessionKeyValueStore): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> {
  const creds = (await store.read("creds") as AuthenticationState["creds"] | null) ?? initAuthCreds();
  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const names = ids.map((id) => sessionKeyName(`${type}-${id}`));
          const found = await store.readMany(names);
          const data: { [id: string]: SignalDataTypeMap[typeof type] } = {};
          ids.forEach((id, index) => {
            let value = found.get(names[index]!);
            if (type === "app-state-sync-key" && value) value = proto.Message.AppStateSyncKeyData.fromObject(value as object);
            if (value) data[id] = value as SignalDataTypeMap[typeof type];
          });
          return data;
        },
        set: async (data) => {
          const entries: Array<[string, unknown]> = [];
          for (const category of Object.keys(data) as Array<keyof SignalDataTypeMap>) {
            for (const [id, value] of Object.entries(data[category] ?? {})) entries.push([sessionKeyName(`${category}-${id}`), value]);
          }
          await store.writeMany(entries);
        },
      },
    },
    saveCreds: () => store.writeMany([["creds", creds]]),
  };
}

interface Lease { owner: string; expiresAt: number }

/**
 * Single-owner lock for the WhatsApp session. Render starts a new instance before stopping the old
 * one; without this both would connect with the same keys, fighting over messages and receipts.
 */
export class SessionLease {
  private heartbeat: NodeJS.Timeout | undefined;
  constructor(private readonly store: SessionKeyValueStore, private readonly owner: string, private readonly ttlMs = 45_000) {}

  /** Waits until no other live instance holds the session, then takes it. */
  async acquire(isStopping: () => boolean, log: (message: string) => void): Promise<boolean> {
    let waitingLogged = false;
    while (!isStopping()) {
      const current = await this.store.read("owner-lease").catch(() => null) as Lease | null;
      if (!current || current.owner === this.owner || current.expiresAt < Date.now()) {
        await this.write();
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 1_500));
        const confirmed = await this.store.read("owner-lease").catch(() => null) as Lease | null;
        if (confirmed?.owner === this.owner) {
          this.heartbeat = setInterval(() => { void this.write().catch(() => undefined); }, Math.floor(this.ttlMs / 3));
          this.heartbeat.unref();
          return true;
        }
      } else if (!waitingLogged) {
        log("Another instance still holds the WhatsApp session; waiting for it to hand over.");
        waitingLogged = true;
      }
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 3_000));
    }
    return false;
  }

  async release(): Promise<void> {
    clearInterval(this.heartbeat);
    const current = await this.store.read("owner-lease").catch(() => null) as Lease | null;
    if (current?.owner === this.owner) await this.store.writeMany([["owner-lease", null]]).catch(() => undefined);
  }

  private write(): Promise<void> {
    return this.store.writeMany([["owner-lease", { owner: this.owner, expiresAt: Date.now() + this.ttlMs } satisfies Lease]]);
  }
}
