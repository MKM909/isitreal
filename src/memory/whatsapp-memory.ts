import "server-only";

import { createHash } from "node:crypto";

import type { InvestigationResponse } from "@/agent/contracts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ConversationContext } from "@/whatsapp/conversation";
import { EmbeddingClient } from "./embeddings";
import { SupabaseMemoryStore } from "./supabase-store";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** Long-term memory for one WhatsApp chat, stored in the graph memory tables under its own private scope. */
export class WhatsAppChatMemory {
  private constructor(
    private readonly db: AdminClient,
    readonly userId: string,
    readonly scopeId: string,
    private readonly store: SupabaseMemoryStore,
    private readonly embeddings: EmbeddingClient,
  ) {}

  static chatHash(chatId: string): string {
    return createHash("sha256").update(`isitreal:whatsapp:${chatId}`).digest("hex");
  }

  /**
   * Opens the memory for a chat. `aliases` are the person's other WhatsApp ids (phone-number jid,
   * LID jid); any of them already known resolves to the same memory, so group and DM connect.
   */
  static async open(chatId: string, aliases: string[] = []): Promise<WhatsAppChatMemory> {
    const db = createSupabaseAdminClient();
    const chatHash = WhatsAppChatMemory.chatHash(chatId);
    const aliasHashes = [...new Set(aliases.filter((alias) => alias && alias !== chatId).map((alias) => WhatsAppChatMemory.chatHash(alias)))];
    let userId = await findIdentity(db, chatHash) ?? await findAlias(db, [chatHash, ...aliasHashes]);
    if (!userId) {
      const { data, error } = await db.auth.admin.createUser({
        email: `wa-${chatHash.slice(0, 24)}@whatsapp.isitreal.invalid`,
        email_confirm: true,
        user_metadata: { channel: "whatsapp", display_name: "WhatsApp chat" },
      });
      if (error || !data.user) {
        // A concurrent first message may have created it already.
        userId = await findIdentity(db, chatHash);
        if (!userId) throw new Error("The WhatsApp memory identity could not be created.");
      } else {
        const { error: linkError } = await db.from("whatsapp_identities").insert({ chat_hash: chatHash, user_id: data.user.id });
        if (linkError) {
          await db.auth.admin.deleteUser(data.user.id);
          userId = await findIdentity(db, chatHash);
          if (!userId) throw new Error("The WhatsApp memory identity could not be linked.");
        } else {
          userId = data.user.id;
        }
      }
    } else {
      void db.from("whatsapp_identities").update({ last_seen_at: new Date().toISOString() }).eq("chat_hash", chatHash).then(() => undefined);
    }
    if (aliasHashes.length || userId) {
      // Best effort: without the aliases migration, chats simply stay unlinked.
      void db.from("whatsapp_identity_aliases")
        .upsert([chatHash, ...aliasHashes].map((alias_hash) => ({ alias_hash, user_id: userId })), { onConflict: "alias_hash", ignoreDuplicates: true })
        .then(() => undefined);
    }
    const store = new SupabaseMemoryStore(db as never);
    const scopeId = await store.getPersonalScopeId(userId);
    return new WhatsAppChatMemory(db, userId, scopeId, store, new EmbeddingClient());
  }

  async loadContext(message: string): Promise<ConversationContext> {
    const [turnsResult, factsResult, related] = await Promise.all([
      this.db.from("memory_nodes").select("content,properties,created_at")
        .eq("owner_user_id", this.userId).eq("node_type", "conversation").is("case_id", null)
        .or("properties->>source.is.null,properties->>source.neq.group")
        .order("created_at", { ascending: false }).limit(20),
      this.db.from("memory_nodes").select("content")
        .eq("owner_user_id", this.userId).eq("node_type", "preference").is("valid_until", null)
        .order("created_at", { ascending: true }).limit(30),
      this.store.search(this.userId, message, { scopeIds: [this.scopeId], matchCount: 6 }).catch(() => []),
    ]);
    if (turnsResult.error || factsResult.error) throw new Error("WhatsApp chat memory could not be loaded.");
    const groupNotes = await this.db.from("memory_nodes").select("content,created_at")
      .eq("owner_user_id", this.userId).eq("node_type", "conversation").eq("properties->>source", "group")
      .order("created_at", { ascending: false }).limit(8);

    const caseIds = [...new Set(related.map((item) => item.caseId).filter((id): id is string => Boolean(id)))];
    const recentCases = await this.db.from("investigation_cases").select("id,original_submission,response,created_at")
      .eq("owner_user_id", this.userId).order("created_at", { ascending: false }).limit(3);
    const relatedCases = caseIds.length
      ? await this.db.from("investigation_cases").select("id,original_submission,response,created_at").eq("owner_user_id", this.userId).in("id", caseIds.slice(0, 4))
      : { data: [] as Array<Record<string, unknown>>, error: null };
    const caseRows = new Map<string, Record<string, unknown>>();
    for (const row of [...(relatedCases.data ?? []), ...(recentCases.data ?? []).reverse()]) caseRows.set(String(row.id), row);

    return {
      groupNotes: (groupNotes.data ?? []).reverse().map((row) => `[${String(row.created_at).slice(0, 16).replace("T", " ")}] ${String(row.content)}`),
      facts: (factsResult.data ?? []).map((row) => String(row.content)),
      turns: (turnsResult.data ?? []).reverse().map((row) => ({
        role: (row.properties as { role?: string })?.role === "assistant" ? "assistant" as const : "user" as const,
        text: String(row.content),
        at: String(row.created_at),
      })),
      cases: [...caseRows.values()].slice(-5).map((row) => {
        const response = row.response as InvestigationResponse;
        return {
          at: String(row.created_at),
          submission: String(row.original_submission ?? "").slice(0, 2_000),
          summary: response?.summary ?? "",
          claims: (response?.claims ?? []).slice(0, 3).map((claim) => ({ claim: claim.claim, finding: claim.finding, explanation: claim.explanation })),
          links: (response?.links ?? []).slice(0, 3).map((link) => ({ url: link.url, risk: link.risk, summary: link.summary })),
          advice: (response?.advice ?? []).slice(0, 4),
        };
      }),
    };
  }

  async addTurns(turns: Array<{ role: "user" | "assistant"; text: string }>): Promise<void> {
    const rows = turns.filter((turn) => turn.text.trim()).map((turn) => ({
      scope_id: this.scopeId,
      owner_user_id: this.userId,
      node_type: "conversation",
      label: turn.role === "user" ? "WhatsApp message" : "WhatsApp reply",
      content: turn.text.slice(0, 4_000),
      properties: { role: turn.role, channel: "whatsapp" },
    }));
    if (rows.length === 0) return;
    const { error } = await this.db.from("memory_nodes").insert(rows);
    if (error) throw new Error("The WhatsApp conversation could not be saved.");
  }

  /** Records, in this person's own memory, an exchange they had with the bot in a group. */
  async addGroupNote(note: string, groupLabel: string): Promise<void> {
    let vectors: number[][] | undefined;
    try { vectors = await this.embeddings.embedMany([note]); } catch { /* full-text fallback */ }
    const { error } = await this.db.from("memory_nodes").insert({
      scope_id: this.scopeId,
      owner_user_id: this.userId,
      node_type: "conversation",
      label: `In the group ${groupLabel}`.slice(0, 120),
      content: note.slice(0, 4_000),
      properties: { role: "note", channel: "whatsapp", source: "group", group: groupLabel.slice(0, 120) },
      ...(vectors?.[0] ? { embedding: vectors[0] } : {}),
    });
    if (error) throw new Error("The group note could not be saved.");
  }

  async remember(facts: string[]): Promise<void> {
    const clean = [...new Set(facts.map((fact) => fact.trim().slice(0, 200)).filter(Boolean))];
    if (clean.length === 0) return;
    const { data: existing } = await this.db.from("memory_nodes").select("content")
      .eq("owner_user_id", this.userId).eq("node_type", "preference").is("valid_until", null);
    const known = new Set((existing ?? []).map((row) => String(row.content).toLowerCase()));
    const fresh = clean.filter((fact) => !known.has(fact.toLowerCase()));
    if (fresh.length === 0) return;
    let vectors: number[][] | undefined;
    try { vectors = await this.embeddings.embedMany(fresh); } catch { /* full-text fallback */ }
    const { error } = await this.db.from("memory_nodes").insert(fresh.map((fact, index) => ({
      scope_id: this.scopeId,
      owner_user_id: this.userId,
      node_type: "preference",
      label: "Remembered about the user",
      content: fact,
      properties: { channel: "whatsapp", source: "user_stated" },
      ...(vectors?.[index] ? { embedding: vectors[index] } : {}),
    })));
    if (error) throw new Error("The remembered facts could not be saved.");
  }

  async saveInvestigation(submission: string, urls: string[], response: InvestigationResponse): Promise<void> {
    await this.store.saveInvestigation(this.userId, { text: submission, urls, language: "English", region: "Nigeria" }, response, "whatsapp");
  }

  /** Deletes the chat's identity; every case, node and edge cascades with the Auth user. */
  async forget(): Promise<void> {
    const { error } = await this.db.auth.admin.deleteUser(this.userId);
    if (error) throw new Error("The WhatsApp memory could not be deleted.");
  }
}

async function findIdentity(db: AdminClient, chatHash: string): Promise<string | null> {
  const { data, error } = await db.from("whatsapp_identities").select("user_id").eq("chat_hash", chatHash).maybeSingle();
  if (error) throw new Error("WhatsApp memory is not available. Apply the whatsapp_memory migration.");
  return data?.user_id ? String(data.user_id) : null;
}

async function findAlias(db: AdminClient, hashes: string[]): Promise<string | null> {
  if (hashes.length === 0) return null;
  const { data: identity } = await db.from("whatsapp_identities").select("user_id").in("chat_hash", hashes).limit(1).maybeSingle();
  if (identity?.user_id) return String(identity.user_id);
  const { data, error } = await db.from("whatsapp_identity_aliases").select("user_id").in("alias_hash", hashes).limit(1).maybeSingle();
  if (error) return null;
  return data?.user_id ? String(data.user_id) : null;
}
