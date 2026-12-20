import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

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

  /** Moods Ava can send, most common first. */
  async moods(limit = 25): Promise<string[]> {
    const { data } = await this.db.from("whatsapp_stickers").select("mood").eq("status", "approved").limit(MAX_LIBRARY);
    const counts = new Map<string, number>();
    for (const row of data ?? []) counts.set(String(row.mood), (counts.get(String(row.mood)) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([mood]) => mood);
  }

  /** An approved sticker for the mood (exact mood first, then a word match), favouring the less used. */
  async pick(mood: string): Promise<StickerRow | null> {
    const wanted = mood.toLowerCase().trim();
    const { data } = await this.db.from("whatsapp_stickers").select("id,status,mood,description,use_when,public_id,format,uses")
      .eq("status", "approved").not("public_id", "is", null).limit(MAX_LIBRARY);
    const rows = (data ?? []).map((row) => ({ row: toRow(row), uses: Number(row.uses ?? 0) }));
    const words = wanted.split(/[\s-]+/).filter((word) => word.length > 2);
    const score = (entry: { row: StickerRow }) => entry.row.mood === wanted ? 3
      : words.some((word) => entry.row.mood.includes(word)) ? 2
      : words.some((word) => `${entry.row.description} ${entry.row.useWhen}`.toLowerCase().includes(word)) ? 1 : 0;
    const best = rows.filter((entry) => score(entry) > 0).sort((a, b) => score(b) - score(a) || a.uses - b.uses + (Math.random() - 0.5));
    const chosen = best[0]?.row ?? null;
    if (chosen) await this.db.from("whatsapp_stickers").update({ uses: (best[0]!.uses ?? 0) + 1 }).eq("id", chosen.id);
    return chosen;
  }
}

function toRow(row: Record<string, unknown>): StickerRow {
  return {
    id: String(row.id), status: row.status === "approved" ? "approved" : "rejected", mood: String(row.mood ?? ""),
    description: String(row.description ?? ""), useWhen: String(row.use_when ?? ""),
    publicId: row.public_id ? String(row.public_id) : null, format: String(row.format ?? "webp"),
  };
}
