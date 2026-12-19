import "server-only";

import { randomUUID } from "node:crypto";

import type { InvestigationInput, InvestigationResponse } from "@/agent/contracts";
import type { RetrievedMemory } from "./contracts";
import { EmbeddingClient } from "./embeddings";
import { CloudinaryScreenshotStore } from "@/lib/cloudinary-screenshots";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type DatabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface SavedCaseSummary {
  id: string;
  title: string;
  status: InvestigationResponse["status"];
  createdAt: string;
  lastCheckedAt: string | null;
  response: InvestigationResponse | null;
  originalSubmission?: string;
}

export interface CaseConversationMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citationNodeIds: string[];
  createdAt: string;
}

export class SupabaseMemoryStore {
  constructor(
    private readonly client: DatabaseClient,
    private readonly embeddings = new EmbeddingClient(),
  ) {}

  static async forCurrentUser(): Promise<SupabaseMemoryStore> {
    return new SupabaseMemoryStore(await createSupabaseServerClient());
  }

  async getPersonalScopeId(userId: string): Promise<string> {
    const db = this.client as any;
    const { data, error } = await db.from("memory_scopes")
      .select("id")
      .eq("kind", "user")
      .eq("owner_user_id", userId)
      .single();
    if (error || !data?.id) throw new Error("Your personal memory scope is not available yet.");
    return data.id as string;
  }

  async getReadableScopeIds(userId: string): Promise<string[]> {
    const db = this.client as any;
    const { data, error } = await db.from("scope_memberships")
      .select("scope_id")
      .eq("user_id", userId)
      .not("accepted_at", "is", null);
    if (error) throw new Error("Your memory scopes could not be loaded.");
    return (data ?? []).map((row: { scope_id: string }) => row.scope_id);
  }

  async saveInvestigation(
    userId: string,
    input: InvestigationInput,
    response: InvestigationResponse,
    channel: "portal" | "whatsapp" = "portal",
    attachment?: {
      publicId: string;
      mimeType: "image/jpeg" | "image/png" | "image/webp";
      byteSize: number;
      sha256: string;
      extractedText: string;
    },
  ): Promise<void> {
    const db = this.client as any;
    const scopeId = await this.getPersonalScopeId(userId);
    const title = getCaseTitle(input);
    const { error: caseError } = await db.from("investigation_cases").insert({
      id: response.caseId,
      scope_id: scopeId,
      owner_user_id: userId,
      channel,
      status: response.status,
      title,
      original_submission: input.text,
      submitted_urls: input.urls ?? [],
      response,
      last_checked_at: response.checkedAt,
    });
    if (caseError) throw new Error("The investigation could not be saved to your private case history.");

    try {
      if (attachment) {
        const { error: attachmentError } = await db.from("case_attachments").insert({
          scope_id: scopeId,
          case_id: response.caseId,
          owner_user_id: userId,
          asset_public_id: attachment.publicId,
          mime_type: attachment.mimeType,
          byte_size: attachment.byteSize,
          sha256: attachment.sha256,
          extracted_text: attachment.extractedText,
        });
        if (attachmentError) throw new Error("The screenshot could not be attached to this private case.");
      }
      await this.saveGraph(userId, scopeId, input, response);
    } catch (error) {
      // Keep case creation atomic from the user's perspective; graph records cascade with the case.
      await db.from("investigation_cases").delete().eq("id", response.caseId).eq("owner_user_id", userId);
      throw error;
    }
  }

  async listCases(userId: string, page = 1, pageSize = 20): Promise<{ cases: SavedCaseSummary[]; total: number }> {
    const db = this.client as any;
    const safePage = Math.max(1, Math.floor(page));
    const safeSize = Math.max(1, Math.min(50, Math.floor(pageSize)));
    const start = (safePage - 1) * safeSize;
    const { data, count, error } = await db.from("investigation_cases")
      .select("id,title,status,created_at,last_checked_at,response", { count: "exact" })
      .eq("owner_user_id", userId)
      .order("created_at", { ascending: false })
      .range(start, start + safeSize - 1);
    if (error) throw new Error("Your case history could not be loaded.");
    return {
      cases: (data ?? []).map((row: Record<string, unknown>) => ({
        id: String(row.id),
        title: String(row.title),
        status: row.status as InvestigationResponse["status"],
        createdAt: String(row.created_at),
        lastCheckedAt: typeof row.last_checked_at === "string" ? row.last_checked_at : null,
        response: (row.response as InvestigationResponse | null) ?? null,
      })),
      total: count ?? 0,
    };
  }

  async getCase(userId: string, caseId: string): Promise<SavedCaseSummary | null> {
    const db = this.client as any;
    const { data, error } = await db.from("investigation_cases")
      .select("id,title,status,created_at,last_checked_at,response,original_submission")
      .eq("id", caseId)
      .eq("owner_user_id", userId)
      .maybeSingle();
    if (error) throw new Error("The requested case could not be loaded.");
    if (!data) return null;
    return {
      id: data.id,
      title: data.title,
      status: data.status,
      createdAt: data.created_at,
      lastCheckedAt: data.last_checked_at,
      response: data.response,
      originalSubmission: data.original_submission,
    };
  }

  async listMessages(userId: string, caseId: string): Promise<CaseConversationMessage[]> {
    const db = this.client as any;
    const { data, error } = await db.from("case_messages")
      .select("id,role,content,citation_node_ids,created_at")
      .eq("case_id", caseId)
      .eq("owner_user_id", userId)
      .order("created_at", { ascending: true })
      .limit(40);
    if (error) throw new Error("The case conversation could not be loaded.");
    return (data ?? []).map((row: Record<string, unknown>) => ({
      id: String(row.id),
      role: row.role as CaseConversationMessage["role"],
      content: String(row.content),
      citationNodeIds: Array.isArray(row.citation_node_ids) ? row.citation_node_ids as string[] : [],
      createdAt: String(row.created_at),
    }));
  }

  async saveFollowUp(
    userId: string,
    caseId: string,
    userMessage: string,
    assistantMessage: string,
    citationNodeIds: string[],
  ): Promise<CaseConversationMessage[]> {
    const db = this.client as any;
    const scopeId = await this.getPersonalScopeId(userId);
    const { data: caseNode, error: caseNodeError } = await db.from("memory_nodes")
      .select("id")
      .eq("case_id", caseId)
      .eq("node_type", "case")
      .maybeSingle();
    if (caseNodeError || !caseNode?.id) throw new Error("The saved case graph is not available for this follow-up.");
    const nodeRows = [
      { id: randomUUID(), role: "user", content: userMessage, citationNodeIds: [] as string[] },
      { id: randomUUID(), role: "assistant", content: assistantMessage, citationNodeIds },
    ];
    let vectors: number[][] | undefined;
    try { vectors = await this.embeddings.embedMany(nodeRows.map((row) => row.content)); } catch { /* Full-text fallback. */ }
    const nodes = nodeRows.map((row, index) => ({
      id: row.id,
      scope_id: scopeId,
      owner_user_id: userId,
      case_id: caseId,
      node_type: "conversation",
      label: row.role === "user" ? "User follow-up" : "Assistant follow-up",
      content: row.content,
      properties: { role: row.role, citationNodeIds: row.citationNodeIds },
      ...(vectors ? { embedding: vectors[index] } : {}),
    }));
    const { error: nodeError } = await db.from("memory_nodes").insert(nodes);
    if (nodeError) throw new Error("The follow-up was saved, but could not be added to graph memory.");
    {
      const { error: edgeError } = await db.from("memory_edges").insert(nodes.map((node) => ({
        scope_id: scopeId,
        owner_user_id: userId,
        from_node_id: caseNode.id,
        to_node_id: node.id,
        relation: "has_follow_up",
      })));
      if (edgeError) {
        await db.from("memory_nodes").delete().in("id", nodes.map((node) => node.id)).eq("owner_user_id", userId);
        throw new Error("The follow-up could not be linked into graph memory.");
      }
    }
    const createdAt = new Date().toISOString();
    const messages: CaseConversationMessage[] = [
      { id: randomUUID(), role: "user", content: userMessage, citationNodeIds: [], createdAt },
      { id: randomUUID(), role: "assistant", content: assistantMessage, citationNodeIds, createdAt },
    ];
    const { error: messageError } = await db.from("case_messages").insert(messages.map((message) => ({
      id: message.id,
      scope_id: scopeId,
      case_id: caseId,
      owner_user_id: userId,
      role: message.role,
      content: message.content,
      citation_node_ids: message.citationNodeIds,
      created_at: message.createdAt,
    })));
    if (messageError) {
      await db.from("memory_nodes").delete().in("id", nodes.map((node) => node.id)).eq("owner_user_id", userId);
      throw new Error("The follow-up could not be saved to this case.");
    }
    return messages;
  }

  async getCaseSourceNodes(userId: string, caseId: string): Promise<Array<{ id: string; label: string; url: string | null; sourceId: string | null; content: string }>> {
    const db = this.client as any;
    const { data, error } = await db.from("memory_nodes")
      .select("id,label,content,properties")
      .eq("case_id", caseId)
      .eq("node_type", "source")
      .eq("owner_user_id", userId)
      .limit(40);
    if (error) return [];
    return (data ?? []).map((row: Record<string, unknown>) => ({
      id: String(row.id),
      label: String(row.label ?? "Source"),
      url: isRecord(row.properties) && typeof row.properties.url === "string" ? row.properties.url : null,
      sourceId: isRecord(row.properties) && typeof row.properties.sourceId === "string" ? row.properties.sourceId : null,
      content: String(row.content ?? ""),
    }));
  }

  async deleteCase(userId: string, caseId: string): Promise<void> {
    const db = this.client as any;
    const { data: attachments, error: attachmentError } = await db.from("case_attachments")
      .select("asset_public_id")
      .eq("case_id", caseId)
      .eq("owner_user_id", userId);
    if (attachmentError) throw new Error("The screenshot attachment could not be prepared for deletion.");
    if (attachments?.length) {
      const cloudinary = new CloudinaryScreenshotStore();
      for (const attachment of attachments as Array<{ asset_public_id: string }>) {
        await cloudinary.delete(attachment.asset_public_id);
      }
    }
    const { error } = await db.from("investigation_cases").delete()
      .eq("id", caseId)
      .eq("owner_user_id", userId);
    if (error) throw new Error("The case could not be deleted.");
  }

  async search(
    userId: string,
    query: string,
    options: { scopeIds?: string[]; matchCount?: number } = {},
  ): Promise<RetrievedMemory[]> {
    const db = this.client as any;
    const readableScopeIds = await this.getReadableScopeIds(userId);
    const requestedScopeIds = options.scopeIds ?? readableScopeIds;
    const allowedScopeIds = requestedScopeIds.filter((id) => readableScopeIds.includes(id));
    if (allowedScopeIds.length === 0) return [];

    let embedding: number[] | null = null;
    try {
      embedding = (await this.embeddings.embedMany([query]))?.[0] ?? null;
    } catch {
      // Keyword search remains available when the configured embedding service is down.
    }

    const { data, error } = await db.rpc("search_scoped_memory", {
      query_text: query.slice(0, 2_000),
      query_embedding: embedding,
      allowed_scope_ids: allowedScopeIds,
      match_count: Math.max(1, Math.min(12, options.matchCount ?? 8)),
      rrf_k: 50,
    });
    if (error) throw new Error("Scoped memory retrieval failed.");
    const matches = (data ?? []) as Array<Record<string, unknown>>;
    const initial: RetrievedMemory[] = matches.map((row) => ({
      id: String(row.node_id),
      scopeId: String(row.scope_id),
      caseId: typeof row.case_id === "string" ? row.case_id : null,
      type: row.node_type as RetrievedMemory["type"],
      label: String(row.label ?? ""),
      content: String(row.content ?? ""),
      properties: isRecord(row.properties) ? row.properties : {},
      relevance: Number(row.relevance ?? 0),
      createdAt: String(row.created_at),
      graphDepth: 0,
    }));
    if (initial.length === 0) return [];

    return this.expandOneGraphHop(initial, allowedScopeIds);
  }

  private async saveGraph(
    userId: string,
    scopeId: string,
    input: InvestigationInput,
    response: InvestigationResponse,
  ): Promise<void> {
    const db = this.client as any;
    const nodes: Array<Record<string, unknown>> = [];
    const edges: Array<Record<string, unknown>> = [];
    const caseNodeId = randomUUID();
    const submissionNodeId = randomUUID();

    const addNode = (node: {
      id: string;
      type: string;
      label: string;
      content: string;
      properties?: Record<string, unknown>;
    }) => nodes.push({
      id: node.id,
      scope_id: scopeId,
      owner_user_id: userId,
      case_id: response.caseId,
      node_type: node.type,
      label: node.label.slice(0, 500),
      content: node.content.slice(0, 6_000),
      properties: node.properties ?? {},
    });
    const addEdge = (from: string, to: string, relation: string, confidence?: number, evidenceId?: string) =>
      edges.push({
        scope_id: scopeId,
        owner_user_id: userId,
        from_node_id: from,
        to_node_id: to,
        relation,
        confidence,
        source_evidence_id: evidenceId,
      });

    addNode({
      id: caseNodeId,
      type: "case",
      label: getCaseTitle(input),
      content: response.summary,
      properties: { status: response.status, checkedAt: response.checkedAt, confidence: response.confidence },
    });
    addNode({
      id: submissionNodeId,
      type: "submission",
      label: "Original submission",
      content: input.text || (input.urls ?? []).join(" "),
      properties: { urls: input.urls ?? [], language: input.language ?? "English", region: input.region ?? "Nigeria" },
    });
    addEdge(caseNodeId, submissionNodeId, "contains");

    const sourceNodeIds = new Map<string, string>();
    for (const source of response.sources) {
      const id = randomUUID();
      if (source.id) sourceNodeIds.set(source.id, id);
      addNode({
        id,
        type: "source",
        label: source.title || source.domain || source.url,
        content: `${source.evidenceSummary}\n${source.title ?? ""}`.trim(),
        properties: {
          url: source.url,
          sourceId: source.id,
          domain: source.domain,
          publisher: source.publisher,
          checkedAt: source.checkedAt,
          sourceType: source.sourceType,
          retrieval: source.retrieval,
        },
      });
      addEdge(caseNodeId, id, "checked_source");
    }

    for (const claim of response.claims) {
      const id = randomUUID();
      addNode({
        id,
        type: "claim",
        label: claim.claim,
        content: `${claim.explanation}\nAdvice: ${claim.advice.join(" ")}`,
        properties: {
          finding: claim.finding,
          confidence: claim.confidence,
          checkedAt: response.checkedAt,
          evidenceSourceIds: claim.evidenceSourceIds,
        },
      });
      addEdge(caseNodeId, id, "assessed_claim", claim.confidence.score);
      for (const sourceId of claim.evidenceSourceIds) {
        const sourceNodeId = sourceNodeIds.get(sourceId);
        if (sourceNodeId) addEdge(id, sourceNodeId, "cites_source", claim.confidence.score, sourceNodeId);
      }
    }

    const caseDomainIds = new Map<string, string>();
    for (const link of response.links) {
      const id = randomUUID();
      let hostname = "";
      try { hostname = new URL(link.url).hostname.toLowerCase(); } catch { /* URLs are validated at intake; preserve case result if parsing is unavailable. */ }
      addNode({
        id,
        type: "url",
        label: link.url,
        content: `${link.summary}\nIndicators: ${link.indicators.join(" ")}`,
        properties: { risk: link.risk, confidence: link.confidence, redirects: link.redirects, checkedAt: response.checkedAt },
      });
      addEdge(caseNodeId, id, "checked_link", link.confidence.score);
      if (hostname) {
        let domainId = caseDomainIds.get(hostname);
        if (!domainId) {
          domainId = randomUUID();
          caseDomainIds.set(hostname, domainId);
          addNode({
            id: domainId,
            type: "domain",
            label: hostname,
            content: `Domain checked in this investigation. Link risk: ${link.risk}.`,
            properties: { domain: hostname, risk: link.risk, checkedAt: response.checkedAt },
          });
        }
        addEdge(id, domainId, "uses_domain", link.confidence.score);
      }
      for (const sourceId of link.evidenceSourceIds) {
        const sourceNodeId = sourceNodeIds.get(sourceId);
        if (sourceNodeId) addEdge(id, sourceNodeId, "supported_by", link.confidence.score, sourceNodeId);
      }
    }

    for (const investigator of response.investigators) {
      const id = randomUUID();
      addNode({
        id,
        type: "finding",
        label: investigator.investigator,
        content: investigator.summary,
        properties: {
          targetClaim: investigator.targetClaim,
          targetUrl: investigator.targetUrl,
          status: investigator.status,
          confidence: investigator.confidence,
          limitations: investigator.confidence.limitations,
          checkedAt: response.checkedAt,
        },
      });
      addEdge(caseNodeId, id, "has_investigator_finding", investigator.confidence.score);
      for (const evidence of investigator.evidence.slice(0, 8)) {
        const evidenceNodeId = randomUUID();
        addNode({
          id: evidenceNodeId,
          type: "evidence",
          label: `${investigator.investigator} evidence`,
          content: evidence,
          properties: { investigator: investigator.investigator, targetClaim: investigator.targetClaim, targetUrl: investigator.targetUrl },
        });
        addEdge(id, evidenceNodeId, "records_evidence", investigator.confidence.score);
      }
      for (const sourceId of investigator.evidenceSourceIds ?? []) {
        const sourceNodeId = sourceNodeIds.get(sourceId);
        if (sourceNodeId) addEdge(id, sourceNodeId, "cites_source", investigator.confidence.score, sourceNodeId);
      }
    }

    let vectors: number[][] | undefined;
    try {
      vectors = await this.embeddings.embedMany(nodes.map((node) => `${node.label}\n${node.content}`));
    } catch {
      // Persisted text stays retrievable with full-text search when embeddings are unavailable.
    }
    if (vectors) nodes.forEach((node, index) => { node.embedding = vectors?.[index]; });

    for (let offset = 0; offset < nodes.length; offset += 50) {
      const { error } = await db.from("memory_nodes").insert(nodes.slice(offset, offset + 50));
      if (error) throw new Error("The case was created, but its graph memory could not be saved.");
    }
    for (let offset = 0; offset < edges.length; offset += 100) {
      const { error } = await db.from("memory_edges").insert(edges.slice(offset, offset + 100));
      if (error) throw new Error("The case was created, but its graph relationships could not be saved.");
    }
  }

  private async expandOneGraphHop(initial: RetrievedMemory[], allowedScopeIds: string[]): Promise<RetrievedMemory[]> {
    const db = this.client as any;
    const ids = initial.map((node) => node.id);
    const idFilter = ids.join(",");
    const { data: edgeRows, error: edgeError } = await db.from("memory_edges")
      .select("scope_id,from_node_id,to_node_id,relation,confidence,source_evidence_id")
      .in("scope_id", allowedScopeIds)
      .or(`from_node_id.in.(${idFilter}),to_node_id.in.(${idFilter})`)
      .limit(32);
    if (edgeError || !edgeRows?.length) return initial;

    const initialIds = new Set(ids);
    const neighborIds = [...new Set((edgeRows as Array<Record<string, string>>)
      .flatMap((edge) => [edge.from_node_id, edge.to_node_id])
      .filter((id) => !initialIds.has(id)))].slice(0, 16);
    if (neighborIds.length === 0) return initial;

    const { data: neighborRows, error } = await db.from("memory_nodes")
      .select("id,scope_id,case_id,node_type,label,content,properties,created_at")
      .in("id", neighborIds)
      .in("scope_id", allowedScopeIds)
      .limit(16);
    if (error) return initial;

    const initialById = new Map(initial.map((node) => [node.id, node]));
    const edgeRelevance = new Map<string, number>();
    for (const edge of edgeRows as Array<Record<string, unknown>>) {
      const initialNode = initialById.get(String(edge.from_node_id)) ?? initialById.get(String(edge.to_node_id));
      const neighborId = initialNode?.id === edge.from_node_id ? String(edge.to_node_id) : String(edge.from_node_id);
      edgeRelevance.set(neighborId, Math.max(edgeRelevance.get(neighborId) ?? 0, (initialNode?.relevance ?? 0) * 0.65));
    }
    const neighbors: RetrievedMemory[] = (neighborRows ?? []).map((row: Record<string, unknown>) => ({
      id: String(row.id),
      scopeId: String(row.scope_id),
      caseId: typeof row.case_id === "string" ? row.case_id : null,
      type: row.node_type as RetrievedMemory["type"],
      label: String(row.label ?? ""),
      content: String(row.content ?? ""),
      properties: isRecord(row.properties) ? row.properties : {},
      relevance: edgeRelevance.get(String(row.id)) ?? 0,
      createdAt: String(row.created_at),
      graphDepth: 1,
    }));
    return [...initial, ...neighbors].sort((left, right) => right.relevance - left.relevance);
  }
}

function getCaseTitle(input: InvestigationInput): string {
  const firstLine = input.text.trim().split(/\r?\n/, 1)[0]?.trim();
  return (firstLine || input.urls?.[0] || "Investigation").slice(0, 140);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
