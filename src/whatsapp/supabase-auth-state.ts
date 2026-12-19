import { BufferJSON, initAuthCreds, proto, type AuthenticationState, type SignalDataTypeMap } from "@whiskeysockets/baileys";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const TABLE = "whatsapp_session_store";

export function createSessionStoreClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const secret = (process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!url || !secret) return null;
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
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
