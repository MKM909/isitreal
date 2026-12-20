import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { selectStickerCandidate } from "@/whatsapp/sticker-matching";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;
export interface StickerRow { id: string; status: "approved" | "rejected"; mood: string; description: string; useWhen: string; publicId: string | null; format: string }

const MAX_LIBRARY = 300;
const MAX_NEW_PER_DAY = 40;

/** Ava's sticker library (service role only). */
export class StickerStore {
  constructor(private readonly db: AdminClient = createSupabaseAdminClient()) {}

  async byHash(sha256: string): Promise<StickerRow | null> {
    const { data, error } = await this.db.from("whatsapp_stickers").select("id,status,mood,description,use_when,public_id,format").eq("sha256", sha256).maybeSingle();
    if (error) throw new Error("Stickers are not available. Apply the whatsapp_stickers migration.");
    return data ? toRow(data) : null;
  }

  /** False once the library is full or enough new stickers were reviewed today (bounds cost). */
  async canLearn(): Promise<boolean> {
    const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    const [total, today] = await Promise.all([
      this.db.from("whatsapp_stickers").select("id", { count: "exact", head: true }).eq("status", "approved"),
      this.db.from("whatsapp_stickers").select("id", { count: "exact", head: true }).gte("created_at", since),
    ]);
    return (total.count ?? 0) < MAX_LIBRARY && (today.count ?? 0) < MAX_NEW_PER_DAY;
  }

  async add(row: { sha256: string; status: "approved" | "rejected"; mood: string; description: string; useWhen: string; animated: boolean; publicId: string | null; format: string }): Promise<void> {
    const { error } = await this.db.from("whatsapp_stickers").upsert({
      sha256: row.sha256, status: row.status, mood: row.mood, description: row.description, use_when: row.useWhen,
      animated: row.animated, public_id: row.publicId, format: row.format,
    }, { onConflict: "sha256", ignoreDuplicates: true });
    if (error) throw new Error("The sticker could not be recorded.");
  }

  /** Refreshes the meaning metadata of an already-approved sticker without replacing its asset or safety status. */
  async updateDescription(sha256: string, update: { mood: string; description: string; useWhen: string }): Promise<void> {
    const { error } = await this.db.from("whatsapp_stickers").update({
      mood: update.mood, description: update.description, use_when: update.useWhen,
    }).eq("sha256", sha256).eq("status", "approved");
    if (error) throw new Error("The sticker description could not be refreshed.");
  }

  /** Short visual descriptions help the conversation model select by meaning, not a broad mood. */
  async catalog(limit = 15): Promise<Array<{ mood: string; description: string; useWhen: string }>> {
    const { data } = await this.db.from("whatsapp_stickers").select("mood,description,use_when,uses")
      .eq("status", "approved").not("public_id", "is", null).limit(MAX_LIBRARY);
    return (data ?? []).map((row) => ({
      mood: String(row.mood ?? ""), description: String(row.description ?? ""), useWhen: String(row.use_when ?? ""), uses: Number(row.uses ?? 0),
    })).sort((left, right) => left.uses - right.uses).slice(0, limit)
      .map(({ mood, description, useWhen }) => ({ mood, description, useWhen }));
  }

  /** An approved relevant sticker, avoiding the last few sent in this chat where possible. */
  async pick(mood: string, recentlyUsedIds: readonly string[] = []): Promise<StickerRow | null> {
    const { data } = await this.db.from("whatsapp_stickers").select("id,status,mood,description,use_when,public_id,format,uses")
      .eq("status", "approved").not("public_id", "is", null).limit(MAX_LIBRARY);
    const rows = (data ?? []).map((row) => ({ ...toRow(row), uses: Number(row.uses ?? 0) }));
    const chosen = selectStickerCandidate(mood, rows, recentlyUsedIds);
    if (chosen) await this.db.from("whatsapp_stickers").update({ uses: chosen.uses + 1 }).eq("id", chosen.id);
    return chosen ?? null;
  }
}

function toRow(row: Record<string, unknown>): StickerRow {
  return {
    id: String(row.id), status: row.status === "approved" ? "approved" : "rejected", mood: String(row.mood ?? ""),
    description: String(row.description ?? ""), useWhen: String(row.use_when ?? ""),
    publicId: row.public_id ? String(row.public_id) : null, format: String(row.format ?? "webp"),
  };
}
