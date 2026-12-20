import "server-only";
import { createHash } from "node:crypto";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const chatHash = (jid: string) => createHash("sha256").update(`isitreal:whatsapp:${jid}`).digest("hex");

/**
 * Of the chat ids the bot can see, the ones Ava has actually talked to, one per person (a phone-number
 * id and a "lid" can belong to the same person), keyed by their memory user id. Nothing is stored.
 */
export async function chatOwners(jids: string[]): Promise<Map<string, string> | null> {
  const db = createSupabaseAdminClient();
  const byHash = new Map(jids.map((jid) => [chatHash(jid), jid]));
  const hashes = [...byHash.keys()];
  const owner = new Map<string, string>();
  for (let index = 0; index < hashes.length; index += 200) {
    const slice = hashes.slice(index, index + 200);
    const [identities, aliases] = await Promise.all([
      db.from("whatsapp_identities").select("chat_hash,user_id").in("chat_hash", slice),
      db.from("whatsapp_identity_aliases").select("alias_hash,user_id").in("alias_hash", slice),
    ]);
    if (identities.error || aliases.error) return null;
    for (const row of identities.data ?? []) owner.set(row.chat_hash as string, row.user_id as string);
    for (const row of aliases.data ?? []) if (!owner.has(row.alias_hash as string)) owner.set(row.alias_hash as string, row.user_id as string);
  }
  // Prefer the phone-number id, which is the chat they see.
  const chosen = new Map<string, string>();
  for (const [hash, userId] of owner) {
    const jid = byHash.get(hash)!;
    const current = chosen.get(userId);
    if (!current || (current.endsWith("@lid") && !jid.endsWith("@lid"))) chosen.set(userId, jid);
  }
  return chosen;
}
