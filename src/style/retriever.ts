import { classifyIntent, type StyleExample, type StyleIntent } from "./pipeline";

/**
 * Picks the few human exchanges most like the incoming message: BM25 over the earlier message,
 * boosted when the "moment" (greeting, worry, thanks...) matches, with a little variety so the bot
 * doesn't lean on the same examples every time.
 */
export class StyleRetriever {
  private readonly docs: Array<{ example: StyleExample; terms: Map<string, number>; length: number }>;
  private readonly documentFrequency = new Map<string, number>();
  private readonly averageLength: number;

  constructor(examples: StyleExample[]) {
    this.docs = examples.map((example) => {
      const tokens = tokenize(example.context);
      const terms = new Map<string, number>();
      for (const token of tokens) terms.set(token, (terms.get(token) ?? 0) + 1);
      for (const token of terms.keys()) this.documentFrequency.set(token, (this.documentFrequency.get(token) ?? 0) + 1);
      return { example, terms, length: tokens.length };
    });
    this.averageLength = this.docs.reduce((sum, doc) => sum + doc.length, 0) / Math.max(1, this.docs.length);
  }

  get size(): number { return this.docs.length; }

  retrieve(message: string, count = 4, random: () => number = Math.random): StyleExample[] {
    if (this.docs.length === 0) return [];
    const intent: StyleIntent = classifyIntent(message);
    const query = [...new Set(tokenize(message))];
    const n = this.docs.length;
    const scored = this.docs.filter((doc) =>
      // Short replies carry tone without dragging in the original chat's topics.
      doc.example.features.words <= 15
      && (intent === "statement" || doc.example.intent === intent),
    ).map((doc) => {
      let score = 0;
      for (const term of query) {
        const frequency = doc.terms.get(term);
        if (!frequency) continue;
        const df = this.documentFrequency.get(term) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        score += idf * (frequency * 2.2) / (frequency + 1.2 * (0.25 + 0.75 * doc.length / this.averageLength));
      }
      if (doc.example.intent === intent && intent !== "statement") score += 2.5;
      return { doc, score: score + random() * 0.8 };
    }).filter((entry) => entry.score > 0.8).sort((left, right) => right.score - left.score);
    // Variety: at most one example per reply length band, so they show a range of natural replies.
    const picked: StyleExample[] = [];
    const bands = new Set<number>();
    for (const { doc } of scored) {
      const band = Math.min(3, Math.floor(doc.example.features.words / 5)) * 10 + Math.min(2, doc.example.features.bubbles);
      if (bands.has(band) && picked.length < count - 1) continue;
      bands.add(band);
      picked.push(doc.example);
      if (picked.length >= count) break;
    }
    return picked;
  }
}

export function formatStyleExamples(examples: StyleExample[]): string {
  return examples.map((example) => `Them: ${example.context}\nReply: ${example.reply.join(" / ")}`).join("\n\n");
}

function tokenize(text: string): string[] {
  return text.toLowerCase().replace(/[’']/g, "").split(/[^\p{L}\p{N}]+/u).filter((token) => token.length >= 2 || /\p{Extended_Pictographic}/u.test(token));
}
