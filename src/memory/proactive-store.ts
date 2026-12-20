import "server-only";

import type { InvestigationResponse } from "@/agent/contracts";
import { CloudinaryFileStore, type CloudinaryResourceType } from "@/lib/cloudinary-files";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { filterOptedInRiskPatterns, outOfQuietHours, type FollowUpRequest, type SavedFileSummary } from "@/whatsapp/proactive";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export interface DueFollowUp { id: string; ownerId: string; jid: string; isGroup: boolean; topic: string; createdAt: string }
export interface SavedFileRow extends SavedFileSummary { mimeType: string; publicId: string; resourceType: CloudinaryResourceType; format: string; bytes: number }
export interface StatusPost { id: string; kind: "alert" | "tip"; topic: string; caption: string; details: Record<string, unknown>; postedAt: string | null; createdAt: string }

const MAX_PENDING_PER_CHAT = 3;
const MIN_HOURS_BETWEEN_CHECK_INS = 20;

/** Database side of the bot's proactive features. Service role only. */
export class ProactiveStore {
  constructor(private readonly db: AdminClient = createSupabaseAdminClient()) {}

  // ---- Follow-ups -------------------------------------------------------------------------

  async scheduleFollowUp(ownerId: string, jid: string, request: FollowUpRequest, now = new Date()): Promise<boolean> {
    const { data: pending } = await this.db.from("whatsapp_followups").select("id,topic").eq("jid", jid).eq("status", "pending");
    if ((pending ?? []).length >= MAX_PENDING_PER_CHAT) return false;
    const dueAt = outOfQuietHours(new Date(now.getTime() + request.hours * 3_600_000));
    const { error } = await this.db.from("whatsapp_followups").insert({
      owner_user_id: ownerId, jid, is_group: jid.endsWith("@g.us"), topic: request.topic.slice(0, 300), due_at: dueAt.toISOString(),
    });
    if (error) throw storeError(error, "The follow-up could not be scheduled.");
    return true;
  }

  async cancelFollowUps(jid: string): Promise<void> {
    const { error } = await this.db.from("whatsapp_followups").update({ status: "cancelled" }).eq("jid", jid).eq("status", "pending");
    if (error) throw storeError(error, "The chat's pending follow-ups could not be cancelled.");
  }

  async pendingTopics(jid: string): Promise<string[]> {
    const { data } = await this.db.from("whatsapp_followups").select("topic,due_at").eq("jid", jid).eq("status", "pending").order("due_at").limit(5);
    return (data ?? []).map((row) => `${row.topic} (around ${String(row.due_at).slice(0, 16).replace("T", " ")} UTC)`);
  }

  /** Claims follow-ups that are due, spacing check-ins so no chat gets more than one a day. */
  async claimDue(limit = 5, now = new Date()): Promise<DueFollowUp[]> {
    const { data, error } = await this.db.from("whatsapp_followups").select("id,owner_user_id,jid,is_group,topic,created_at")
      .eq("status", "pending").lte("due_at", now.toISOString()).order("due_at").limit(limit * 2);
    if (error) throw storeError(error, "Follow-ups are not available. Apply the whatsapp_proactive migration.");
    const claimed: DueFollowUp[] = [];
    const claimedChats = new Set<string>();
    for (const row of data ?? []) {
      if (claimed.length >= limit) break;
      const jid = String(row.jid);
      if (claimedChats.has(jid)) {
        const later = outOfQuietHours(new Date(now.getTime() + MIN_HOURS_BETWEEN_CHECK_INS * 3_600_000));
        await this.db.from("whatsapp_followups").update({ due_at: later.toISOString() }).eq("id", row.id).eq("status", "pending");
        continue;
      }
      const { data: last } = await this.db.from("whatsapp_followups").select("sent_at").eq("jid", row.jid).eq("status", "sent")
        .order("sent_at", { ascending: false }).limit(1).maybeSingle();
      const lastSent = last?.sent_at ? Date.parse(String(last.sent_at)) : 0;
      if (now.getTime() - lastSent < MIN_HOURS_BETWEEN_CHECK_INS * 3_600_000) {
        const later = outOfQuietHours(new Date(lastSent + MIN_HOURS_BETWEEN_CHECK_INS * 3_600_000));
        await this.db.from("whatsapp_followups").update({ due_at: later.toISOString() }).eq("id", row.id);
        continue;
      }
      const { data: won } = await this.db.from("whatsapp_followups").update({ status: "sending" })
        .eq("id", row.id).eq("status", "pending").select("id").maybeSingle();
      if (won) {
        claimed.push({ id: String(row.id), ownerId: String(row.owner_user_id), jid, isGroup: Boolean(row.is_group), topic: String(row.topic), createdAt: String(row.created_at) });
        claimedChats.add(jid);
      }
    }
    return claimed;
  }

  async finishFollowUp(id: string, status: "sent" | "skipped" | "failed", message?: string): Promise<void> {
    await this.db.from("whatsapp_followups").update({
      status, message: message?.slice(0, 2_000) ?? null, ...(status === "sent" ? { sent_at: new Date().toISOString() } : {}),
    }).eq("id", id).eq("status", "sending");
  }

  /** Follow-ups stuck in "sending" (the bot restarted mid-send) go back to pending after 10 minutes. */
  async releaseStuck(): Promise<void> {
    await this.db.from("whatsapp_followups").update({ status: "pending" }).eq("status", "sending")
      .lt("due_at", new Date(Date.now() - 10 * 60_000).toISOString());
  }

  // ---- Saved files ------------------------------------------------------------------------

  async saveFile(ownerId: string, file: Omit<SavedFileRow, "id" | "createdAt">): Promise<string> {
    const { data, error } = await this.db.from("whatsapp_saved_files").insert({
      owner_user_id: ownerId, label: file.label, description: file.description, kind: file.kind, mime_type: file.mimeType,
      file_name: file.fileName, public_id: file.publicId, resource_type: file.resourceType, format: file.format, bytes: file.bytes,
    }).select("id").single();
    if (error || !data) throw storeError(error, "The saved file could not be recorded.");
    return String(data.id);
  }

  async listFiles(ownerId: string, limit = 200, offset = 0): Promise<SavedFileRow[]> {
    const { data, error } = await this.db.from("whatsapp_saved_files")
      .select("id,label,description,kind,mime_type,file_name,public_id,resource_type,format,bytes,created_at")
      .eq("owner_user_id", ownerId).order("created_at", { ascending: false }).range(offset, offset + limit - 1);
    if (error) throw storeError(error, "Saved files are not available. Apply the whatsapp_proactive migration.");
    return (data ?? []).map((row) => ({
      id: String(row.id), label: String(row.label), description: String(row.description ?? ""), kind: String(row.kind),
      mimeType: String(row.mime_type), fileName: String(row.file_name ?? ""), publicId: String(row.public_id),
      resourceType: row.resource_type as CloudinaryResourceType, format: String(row.format ?? ""), bytes: Number(row.bytes ?? 0),
      createdAt: String(row.created_at),
    }));
  }

  async updateFile(ownerId: string, id: string, changes: { label?: string; description?: string }): Promise<boolean> {
    const patch = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
    if (Object.keys(patch).length === 0) return false;
    const { data, error } = await this.db.from("whatsapp_saved_files").update(patch).eq("id", id).eq("owner_user_id", ownerId).select("id");
    if (error) throw storeError(error, "The saved file could not be updated.");
    return (data ?? []).length > 0;
  }

  async deleteFile(ownerId: string, id: string): Promise<SavedFileRow | null> {
    const file = (await this.listFiles(ownerId)).find((entry) => entry.id === id);
    if (!file) return null;
    await new CloudinaryFileStore().delete(file);
    const { error } = await this.db.from("whatsapp_saved_files").delete().eq("id", id).eq("owner_user_id", ownerId);
    if (error) throw storeError(error, "The saved file could not be removed from memory.");
    return file;
  }

  /** Removes every stored file of an owner from Cloudinary before deleting the database rows. */
  async deleteAllFiles(ownerId: string): Promise<number> {
    const files: SavedFileRow[] = [];
    for (let offset = 0; ; offset += 1_000) {
      const page = await this.listFiles(ownerId, 1_000, offset);
      files.push(...page);
      if (page.length < 1_000) break;
    }
    if (files.length === 0) return 0;
    const store = new CloudinaryFileStore();
    for (let offset = 0; offset < files.length; offset += 10) {
      await Promise.all(files.slice(offset, offset + 10).map((file) => store.delete(file)));
    }
    const { error } = await this.db.from("whatsapp_saved_files").delete().eq("owner_user_id", ownerId);
    if (error) throw storeError(error, "The saved files could not be removed from memory.");
    return files.length;
  }

  // ---- Status audience and posts ----------------------------------------------------------

  async touchAudience(jid: string): Promise<void> {
    if (jid.endsWith("@g.us") || jid.endsWith("@broadcast")) return;
    await this.db.from("whatsapp_status_audience").upsert({ jid, last_seen_at: new Date().toISOString() }, { onConflict: "jid" });
  }

  async removeAudience(jid: string): Promise<void> {
    const { error } = await this.db.from("whatsapp_status_audience").delete().eq("jid", jid);
    if (error) throw storeError(error, "The chat could not be removed from Status updates.");
  }

  async audience(limit = 500): Promise<string[]> {
    // Status goes to phone-number ids; WhatsApp rejects the newer "lid" ids in a Status viewer list.
    const { data } = await this.db.from("whatsapp_status_audience").select("jid").like("jid", "%@s.whatsapp.net").order("last_seen_at", { ascending: false }).limit(limit);
    return (data ?? []).map((row) => String(row.jid));
  }

  async recentPosts(days = 10): Promise<StatusPost[]> {
    const { data, error } = await this.db.from("whatsapp_status_posts").select("id,kind,topic,caption,details,posted_at,created_at")
      .in("status", ["posted", "draft"]).gte("created_at", new Date(Date.now() - days * 86_400_000).toISOString()).order("created_at", { ascending: false }).limit(40);
    if (error) throw storeError(error, "Status posts are not available. Apply the whatsapp_proactive migration.");
    return (data ?? []).map(toPost);
  }

  /** Every post attempt (posted, draft or failed) since a time, newest first: for pacing retries. */
  async attemptsSince(since: Date): Promise<Array<{ kind: string; status: string; createdAt: string }>> {
    const { data, error } = await this.db.from("whatsapp_status_posts").select("kind,status,created_at")
      .gte("created_at", since.toISOString()).order("created_at", { ascending: false }).limit(50);
    if (error) throw storeError(error, "Status posts are not available. Apply the whatsapp_proactive migration.");
    return (data ?? []).map((row) => ({ kind: String(row.kind), status: String(row.status), createdAt: String(row.created_at) }));
  }

  async createPost(post: { kind: "alert" | "tip"; topic: string; caption: string; details: Record<string, unknown> }): Promise<string> {
    const { data, error } = await this.db.from("whatsapp_status_posts").insert({ ...post, status: "draft" }).select("id").single();
    if (error || !data) throw storeError(error, "The Status post could not be saved.");
    return String(data.id);
  }

  async markPosted(id: string, messageId: string | null, ok: boolean): Promise<void> {
    await this.db.from("whatsapp_status_posts").update(ok
      ? { status: "posted", message_id: messageId, posted_at: new Date().toISOString() }
      : { status: "failed" }).eq("id", id);
  }

  /** Drafts older than an hour never made it to WhatsApp; they stop counting as posted. */
  async expireDrafts(): Promise<void> {
    await this.db.from("whatsapp_status_posts").update({ status: "failed" }).eq("status", "draft").lt("created_at", new Date(Date.now() - 3_600_000).toISOString());
  }

  async postByMessageId(messageId: string): Promise<StatusPost | null> {
    const { data } = await this.db.from("whatsapp_status_posts").select("id,kind,topic,caption,details,posted_at,created_at")
      .eq("message_id", messageId).maybeSingle();
    return data ? toPost(data) : null;
  }

  async latestPost(): Promise<StatusPost | null> {
    const { data } = await this.db.from("whatsapp_status_posts").select("id,kind,topic,caption,details,posted_at,created_at")
      .eq("status", "posted").order("posted_at", { ascending: false }).limit(1).maybeSingle();
    return data ? toPost(data) : null;
  }

  /**
   * Recent risky checks as minimised patterns (verdict summaries, never the person's message).
   * Only portal accounts with community_opt_in enabled contribute. Unlinked WhatsApp chats have no
   * explicit opt-in and are therefore excluded, even when their case summary is anonymized.
   */
  async recentRiskPatterns(hours = 72): Promise<Array<{ at: string; owner: string; pattern: string; domains: string[] }>> {
    const { data } = await this.db.from("investigation_cases").select("owner_user_id,response,created_at")
      .gte("created_at", new Date(Date.now() - hours * 3_600_000).toISOString()).not("response", "is", null)
      .order("created_at", { ascending: false }).limit(200);
    const rows = (data ?? []).filter((row) => isRisky(row.response as InvestigationResponse));
    const owners = [...new Set(rows.map((row) => String(row.owner_user_id)))];
    if (owners.length === 0) return [];
    const { data: profiles } = await this.db.from("profiles").select("id,community_opt_in").in("id", owners);
    const optedIn = new Set((profiles ?? []).filter((row) => row.community_opt_in === true).map((row) => String(row.id)));
    const patterns = rows.map((row) => {
        const response = row.response as InvestigationResponse;
        const claim = response.claims?.[0];
        const risky = (response.links ?? []).filter((link) => link.risk === "malicious" || link.risk === "suspicious");
        return {
          at: String(row.created_at),
          owner: String(row.owner_user_id),
          pattern: [response.summary, claim ? `${claim.claim} → ${claim.finding}` : "", ...risky.map((link) => link.summary)].filter(Boolean).join(" | ").slice(0, 500),
          domains: risky.map((link) => { try { return new URL(link.url).hostname; } catch { return ""; } }).filter(Boolean),
        };
      });
    return filterOptedInRiskPatterns(patterns, optedIn);
  }
}

function isRisky(response: InvestigationResponse | null): boolean {
  if (!response) return false;
  return (response.links ?? []).some((link) => link.risk === "malicious" || link.risk === "suspicious")
    || (response.claims ?? []).some((claim) => claim.finding === "contradicted");
}

function toPost(row: Record<string, unknown>): StatusPost {
  return {
    id: String(row.id), kind: row.kind as "alert" | "tip", topic: String(row.topic), caption: String(row.caption),
    details: (row.details as Record<string, unknown>) ?? {}, postedAt: row.posted_at ? String(row.posted_at) : null, createdAt: String(row.created_at),
  };
}

/** A missing table means the whatsapp_proactive migration hasn't been applied yet; say so plainly. */
function storeError(error: { code?: string; message?: string } | null, message: string): Error {
  const missing = error && (error.code === "PGRST205" || error.code === "42P01" || /does not exist|could not find the table/i.test(error.message ?? ""));
  return new Error(missing && !/migration/.test(message) ? `${message} Apply the whatsapp_proactive migration.` : message);
}
