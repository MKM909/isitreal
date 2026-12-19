import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { EmbeddingClient } from "@/memory/embeddings";
import type { CacheableQuestion } from "./product-knowledge";
import { extractSafeCacheAnchors, getCachedFactContext, hasLexicalAnchorAgreement } from "./product-knowledge";

export const PRODUCT_KNOWLEDGE_VERSION = "isitreal-product-2026-12-v5";
export const SEMANTIC_CACHE_SIMILARITY_THRESHOLD = 0.975;

export type SemanticContextLookup =
  | { status: "hit"; factIds: string[]; ttlSeconds: number }
  | { status: "miss"; embedding: number[] }
  | { status: "unavailable" };

export async function lookupSemanticContext(question: CacheableQuestion): Promise<SemanticContextLookup> {
  try {
    const embedding = (await new EmbeddingClient().embedMany([question.text]))?.[0];
    if (!embedding) return { status: "unavailable" };
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc("match_semantic_context_cache", {
      query_embedding: embedding,
      query_intent: question.intent,
      query_knowledge_version: PRODUCT_KNOWLEDGE_VERSION,
      similarity_threshold: SEMANTIC_CACHE_SIMILARITY_THRESHOLD,
    });
    if (error || !Array.isArray(data) || data.length === 0) return { status: "miss", embedding };
    const first = data[0] as { similarity?: unknown; expires_at?: unknown; query_terms?: unknown; fact_ids?: unknown };
    if (typeof first.similarity !== "number" || first.similarity < SEMANTIC_CACHE_SIMILARITY_THRESHOLD) {
      return { status: "miss", embedding };
    }

    const storedTerms = Array.isArray(first.query_terms) && first.query_terms.every((term) => typeof term === "string")
      ? first.query_terms as string[]
      : [];
    if (!hasLexicalAnchorAgreement(question.text, storedTerms)) {
      return { status: "miss", embedding };
    }
    const storedFactIds = Array.isArray(first.fact_ids) && first.fact_ids.every((id) => typeof id === "string")
      ? first.fact_ids as string[]
      : [];
    if (!getCachedFactContext(question, storedFactIds)) return { status: "miss", embedding };
    const expiresAt = typeof first.expires_at === "string" ? Date.parse(first.expires_at) : Number.NaN;
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return { status: "miss", embedding };
    return { status: "hit", factIds: storedFactIds, ttlSeconds: Math.max(0, Math.floor((expiresAt - Date.now()) / 1_000)) };
  } catch {
    return { status: "unavailable" };
  }
}

export async function storeSemanticContext(
  question: CacheableQuestion,
  embedding: number[],
): Promise<boolean> {
  try {
    const ttlSeconds = getCacheTtlSeconds();
    const admin = createSupabaseAdminClient();
    const expiresAt = new Date(Date.now() + ttlSeconds * 1_000).toISOString();
    const { error } = await admin.from("semantic_context_cache").insert({
      intent: question.intent,
      query_terms: extractSafeCacheAnchors(question.text),
      fact_ids: question.requiredFactIds,
      knowledge_version: PRODUCT_KNOWLEDGE_VERSION,
      embedding,
      approved: true,
      expires_at: expiresAt,
    });
    return !error;
  } catch {
    return false;
  }
}

export function getCacheTtlSeconds(): number {
  const raw = Number(process.env.SEMANTIC_CONTEXT_CACHE_TTL_SECONDS ?? 86_400);
  if (!Number.isFinite(raw)) return 86_400;
  return Math.max(300, Math.min(86_400, Math.floor(raw)));
}
