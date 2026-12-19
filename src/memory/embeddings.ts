import "server-only";

const EMBEDDING_DIMENSIONS = 1024;

export class EmbeddingServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmbeddingServiceError";
  }
}

export class EmbeddingClient {
  constructor(private readonly options: { fetchImpl?: typeof fetch; endpoint?: string; apiKey?: string; model?: string } = {}) {}

  isConfigured(): boolean {
    return Boolean((this.options.endpoint ?? process.env.EMBEDDING_API_URL)?.trim());
  }

  async embedMany(inputs: string[]): Promise<number[][] | undefined> {
    if (!this.isConfigured() || inputs.length === 0) return undefined;
    const endpoint = (this.options.endpoint ?? process.env.EMBEDDING_API_URL)?.trim();
    if (!endpoint) return undefined;

    const results: number[][] = [];
    for (let offset = 0; offset < inputs.length; offset += 32) {
      const batch = inputs.slice(offset, offset + 32);
      const response = await (this.options.fetchImpl ?? fetch)(endpoint, {
        method: "POST",
        headers: {
          ...(this.options.apiKey ?? process.env.EMBEDDING_API_KEY
            ? { authorization: `Bearer ${(this.options.apiKey ?? process.env.EMBEDDING_API_KEY)?.trim()}` }
            : {}),
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          model: this.options.model ?? process.env.EMBEDDING_MODEL ?? "Qwen/Qwen3-Embedding-0.6B",
          input: batch,
          dimensions: EMBEDDING_DIMENSIONS,
        }),
        signal: AbortSignal.timeout(20_000),
      }).catch(() => {
        throw new EmbeddingServiceError("The embedding service could not be reached.");
      });

      if (!response.ok) throw new EmbeddingServiceError(`The embedding service returned HTTP ${response.status}.`);
      let payload: unknown;
      try { payload = await response.json(); } catch {
        throw new EmbeddingServiceError("The embedding service returned invalid JSON.");
      }
      const data = isRecord(payload) && Array.isArray(payload.data) ? payload.data : undefined;
      if (!data || data.length !== batch.length) {
        throw new EmbeddingServiceError("The embedding service returned an unexpected number of vectors.");
      }

      const ordered = data.map((item) => {
        if (!isRecord(item) || !Array.isArray(item.embedding) || !item.embedding.every(isFiniteNumber)) {
          throw new EmbeddingServiceError("The embedding service returned an invalid vector.");
        }
        return item.embedding;
      });
      if (ordered.some((vector) => vector.length !== EMBEDDING_DIMENSIONS)) {
        throw new EmbeddingServiceError(`The embedding service must return ${EMBEDDING_DIMENSIONS}-dimension vectors.`);
      }
      results.push(...ordered);
    }
    return results;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
