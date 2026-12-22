import { groundedClaims } from "../agent/investigation";
import { relatedNotes } from "./related-notes";
import type { ToneProfile } from "@/style/tone";
import "server-only";

import { createHash } from "node:crypto";

import type { InvestigationResponse } from "@/agent/contracts";
import { notifyTrustedContacts, type ReportedAction } from "@/agent/trusted-contact-alerts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ConversationContext } from "@/whatsapp/conversation";
import { EmbeddingClient } from "./embeddings";
import { SupabaseMemoryStore } from "./supabase-store";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** The portal account a WhatsApp chat is linked to, if any. */
export interface LinkedAccount {
  userId: string;
  email?: string;
  displayName: string;
  language: string;
  region: string;
  explanationDetail: string;
  topics: string[];
  communityOptIn: boolean;
  alerts: { highRiskFindings: boolean; reportedInteractions: boolean };
}

export function linkCodeHash(code: string): string {
  return createHash("sha256").update(`isitreal:whatsapp-link:${code.trim()}`).digest("hex");
}

/** Long-term memory for one WhatsApp chat, stored in the graph memory tables under its own private scope. */
export class WhatsAppChatMemory {
  private constructor(
    private readonly db: AdminClient,
    readonly userId: string,
    readonly scopeId: string,
    private readonly store: SupabaseMemoryStore,
    private readonly embeddings: EmbeddingClient,
    readonly account: LinkedAccount | null,
  ) {}

  /** Who owns this chat's checks: the linked portal account, or the chat's own identity. */
  private get caseOwnerId(): string { return this.account?.userId ?? this.userId; }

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
    return new WhatsAppChatMemory(db, userId, scopeId, store, new EmbeddingClient(), await loadLinkedAccount(db, userId));
  }

  async loadContext(message: string): Promise<ConversationContext> {
    const [turnsResult, factsResult, related] = await Promise.all([
      this.db.from("memory_nodes").select("content,properties,created_at")
        .eq("owner_user_id", this.userId).eq("node_type", "conversation").is("case_id", null)
        .or("properties->>source.is.null,properties->>source.neq.group")
        .order("created_at", { ascending: false }).limit(20),
      this.db.from("memory_nodes").select("content")
        .eq("owner_user_id", this.userId).eq("node_type", "preference").is("valid_until", null)
        .order("created_at", { ascending: false }).limit(40),
      this.store.search(this.userId, message, { scopeIds: [this.scopeId], matchCount: 10 }).catch(() => []),
    ]);
    if (turnsResult.error || factsResult.error) throw new Error("WhatsApp chat memory could not be loaded.");
    const groupNotes = await this.db.from("memory_nodes").select("content,created_at")
      .eq("owner_user_id", this.userId).eq("node_type", "conversation").eq("properties->>source", "group")
      .order("created_at", { ascending: false }).limit(8);

    const caseIds = [...new Set(related.map((item) => item.caseId).filter((id): id is string => Boolean(id)))];
    const recentCases = await this.db.from("investigation_cases").select("id,original_submission,response,created_at")
      .in("owner_user_id", [...new Set([this.userId, this.caseOwnerId])]).order("created_at", { ascending: false }).limit(3);
    const relatedCases = caseIds.length
      ? await this.db.from("investigation_cases").select("id,original_submission,response,created_at").in("owner_user_id", [...new Set([this.userId, this.caseOwnerId])]).in("id", caseIds.slice(0, 4))
      : { data: [] as Array<Record<string, unknown>>, error: null };
    const caseRows = new Map<string, Record<string, unknown>>();
    for (const row of [...(relatedCases.data ?? []), ...(recentCases.data ?? []).reverse()]) caseRows.set(String(row.id), row);

    return {
      profile: this.account ? {
        name: this.account.displayName,
        language: this.account.language,
        region: this.account.region,
        detail: this.account.explanationDetail,
        topics: this.account.topics,
        communityOptIn: this.account.communityOptIn,
        alerts: this.account.alerts,
      } : undefined,
      groupNotes: (groupNotes.data ?? []).reverse().map((row) => `[${String(row.created_at).slice(0, 16).replace("T", " ")}] ${String(row.content)}`),
      facts: (factsResult.data ?? []).reverse().map((row) => String(row.content)),
      related: relatedNotes(related, (factsResult.data ?? []).map((row) => String(row.content))),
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
          // Only claims the checked message actually made: older checks could hold claims a model invented.
          claims: groundedCaseClaims(response?.claims ?? [], String(row.original_submission ?? ""), (response?.links ?? []).map((link) => link.url)).slice(0, 3).map((claim) => ({ claim: claim.claim, finding: claim.finding, explanation: claim.explanation })),
          links: (response?.links ?? []).slice(0, 3).map((link) => ({ url: link.url, risk: link.risk, summary: link.summary, cleanChecks: link.cleanChecks ?? [] })),
          advice: (response?.advice ?? []).slice(0, 4),
          sources: (response?.sources ?? []).slice(0, 4).map((source) => ({ title: source.title || source.domain || source.url, url: source.url })),
        };
      }),
    };
  }

  /**
   * This person's own memory for use in a group they're speaking in: what they told Ava (newest
   * first, plus whatever matches the message by meaning). Only ever shown for their own messages.
   */
  async recall(message: string): Promise<{ facts: string[]; related: string[]; recentPrivate: string[] }> {
    const [factsResult, related, recent] = await Promise.all([
      this.db.from("memory_nodes").select("content")
        .eq("owner_user_id", this.userId).eq("node_type", "preference").is("valid_until", null)
        .order("created_at", { ascending: false }).limit(25),
      this.store.search(this.userId, message, { scopeIds: [this.scopeId], matchCount: 8 }).catch(() => []),
      // Their private chat with Ava in the last few hours, so "do what I asked you earlier" in a
      // group makes sense to her.
      this.db.from("memory_nodes").select("content,properties,created_at")
        .eq("owner_user_id", this.userId).eq("node_type", "conversation").is("case_id", null)
        .or("properties->>source.is.null,properties->>source.neq.group")
        .gte("created_at", new Date(Date.now() - 6 * 60 * 60_000).toISOString())
        .order("created_at", { ascending: false }).limit(10),
    ]);
    const facts = (factsResult.data ?? []).reverse().map((row) => String(row.content));
    const recentPrivate = (recent.data ?? []).reverse().map((row) => `${(row.properties as { role?: string })?.role === "assistant" ? "You" : "Them"} (${String(row.created_at).slice(11, 16)} UTC): ${String(row.content).replace(/\s+/g, " ").slice(0, 400)}`);
    return { facts, related: relatedNotes(related, facts), recentPrivate };
  }

  /** Saves a contact card the person shared (private to them). Returns false if it was already saved. */
  async saveContact(name: string, phone: string): Promise<boolean> {
    const { data: existing } = await this.db.from("memory_nodes").select("id")
      .eq("owner_user_id", this.userId).eq("node_type", "preference").eq("properties->>kind", "contact").eq("properties->>phone", phone).limit(1);
    if ((existing ?? []).length) return false;
    const content = `The user saved a contact: ${name}`;
    let vectors: number[][] | undefined;
    try { vectors = await this.embeddings.embedMany([content]); } catch { /* full-text fallback */ }
    const { error } = await this.db.from("memory_nodes").insert({
      scope_id: this.scopeId, owner_user_id: this.userId, node_type: "preference", label: "Saved contact",
      content, properties: { channel: "whatsapp", source: "user_stated", kind: "contact", name, phone },
      ...(vectors?.[0] ? { embedding: vectors[0] } : {}),
    });
    if (error) throw new Error("The contact could not be saved.");
    return true;
  }

  /** How this person texts (see src/style/tone.ts): a small private summary, never their messages. */
  async loadTone(): Promise<ToneProfile | null> {
    const { data } = await this.db.from("memory_nodes").select("properties")
      .eq("owner_user_id", this.userId).eq("node_type", "preference").eq("properties->>kind", "tone").limit(1).maybeSingle();
    return ((data?.properties as { tone?: ToneProfile } | undefined)?.tone) ?? null;
  }

  async saveTone(tone: ToneProfile): Promise<void> {
    const { data } = await this.db.from("memory_nodes").select("id")
      .eq("owner_user_id", this.userId).eq("node_type", "preference").eq("properties->>kind", "tone").limit(1).maybeSingle();
    const properties = { channel: "whatsapp", source: "observed", kind: "tone", tone };
    if (data?.id) await this.db.from("memory_nodes").update({ properties }).eq("id", data.id);
    else await this.db.from("memory_nodes").insert({ scope_id: this.scopeId, owner_user_id: this.userId, node_type: "preference", label: "Texting style", content: "How the user likes to text", properties });
  }

  /** The person's saved contacts whose name matches (all of them for an empty query). */
  async findContacts(query: string): Promise<Array<{ name: string; phone: string }>> {
    const { data, error } = await this.db.from("memory_nodes").select("properties")
      .eq("owner_user_id", this.userId).eq("node_type", "preference").eq("properties->>kind", "contact").limit(500);
    if (error) throw new Error("Saved contacts could not be loaded.");
    const contacts = (data ?? []).map((row) => row.properties as { name: string; phone: string });
    const words = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 2);
    if (!words.length) return contacts.slice(0, 20);
    return contacts.map((contact) => ({ contact, score: words.filter((word) => contact.name.toLowerCase().includes(word)).length }))
      .filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score).slice(0, 5).map((entry) => entry.contact);
  }

  async addTurns(turns: Array<{ role: "user" | "assistant"; text: string }>): Promise<void> {
    // Explicit, increasing timestamps: rows inserted together otherwise tie, and the reply can sort before the question.
    const base = Date.now();
    const rows = turns.filter((turn) => turn.text.trim()).map((turn, index) => ({
      created_at: new Date(base + index).toISOString(),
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
    await this.store.saveInvestigation(this.caseOwnerId, {
      text: submission,
      urls,
      language: this.account?.language || "English",
      region: this.account?.region || "Nigeria",
    }, response, "whatsapp");
  }

  /**
   * Trusted-contact alerts for a linked account, following the portal rules: only alert types the
   * person enabled and each contact accepted; summaries only, never the original message.
   */
  async notifyFamily(action: ReportedAction, result: InvestigationResponse, includeHighRiskFinding = true): Promise<number> {
    if (!this.account) return 0;
    return notifyTrustedContacts(this.db, this.account.userId, this.account.email, action, result, { includeHighRiskFinding });
  }

  /** The most recent finished check in this chat, for follow-ups such as "I clicked it". */
  async latestCase(): Promise<InvestigationResponse | null> {
    const { data } = await this.db.from("investigation_cases").select("response")
      .in("owner_user_id", [...new Set([this.userId, this.caseOwnerId])])
      .not("response", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
    return (data?.response as InvestigationResponse | undefined) ?? null;
  }

  /** Links this chat to the portal account that created `code`. Returns that account's name, or null. */
  async linkWithCode(code: string): Promise<string | null> {
    const { data: row } = await this.db.from("whatsapp_link_codes").select("user_id,expires_at")
      .eq("code_hash", linkCodeHash(code)).maybeSingle();
    if (!row || Date.parse(String(row.expires_at)) < Date.now()) return null;
    await this.db.from("whatsapp_link_codes").delete().eq("code_hash", linkCodeHash(code));
    const { error } = await this.db.from("whatsapp_identities").update({ linked_user_id: row.user_id }).eq("user_id", this.userId);
    if (error) throw new Error("The account link could not be saved.");
    const account = await loadLinkedAccount(this.db, this.userId);
    return account?.displayName || "your account";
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

async function loadLinkedAccount(db: AdminClient, chatUserId: string): Promise<LinkedAccount | null> {
  const { data: identity, error } = await db.from("whatsapp_identities").select("linked_user_id").eq("user_id", chatUserId).maybeSingle();
  if (error || !identity?.linked_user_id) return null; // no link, or the link migration isn't applied yet
  const accountId = String(identity.linked_user_id);
  const [{ data: profile }, { data: user }] = await Promise.all([
    db.from("profiles").select("display_name,language,region,explanation_detail,topics,community_opt_in,alert_preferences").eq("id", accountId).maybeSingle(),
    db.auth.admin.getUserById(accountId),
  ]);
  return {
    userId: accountId,
    email: user?.user?.email ?? undefined,
    displayName: String(profile?.display_name ?? "").trim(),
    language: String(profile?.language ?? "English"),
    region: String(profile?.region ?? "Nigeria"),
    explanationDetail: String(profile?.explanation_detail ?? ""),
    topics: Array.isArray(profile?.topics) ? (profile!.topics as string[]).slice(0, 12) : [],
    communityOptIn: profile?.community_opt_in === true,
    alerts: {
      highRiskFindings: (profile?.alert_preferences as Record<string, unknown> | null)?.highRiskFindings === true,
      reportedInteractions: (profile?.alert_preferences as Record<string, unknown> | null)?.reportedInteractions === true,
    },
  };
}


function groundedCaseClaims<T extends { claim: string }>(claims: T[], submission: string, urls: string[]): T[] {
  const kept = new Set(groundedClaims(claims.map((claim) => claim.claim), submission, urls));
  return claims.filter((claim) => kept.has(claim.claim));
}
