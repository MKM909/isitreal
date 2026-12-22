/**
 * Memories found by meaning that aren't already in the fact list, short, each labelled with where it
 * came from. Ava's own past words are marked as hers, never as facts: a wrong reply must not come
 * back later as something she "knows". A check's claim is only what a message said, so unconfirmed
 * ones and the checkers' internal notes are left out (the past checks list has the real results).
 */
export function relatedNotes(found: Array<{ type: string; content: string; label: string; createdAt: string; properties?: Record<string, unknown> }>, known: string[]): string[] {
  const seen = new Set(known.map((fact) => fact.toLowerCase()));
  return found
    .filter((item) => item.content && !seen.has(item.content.toLowerCase()))
    .filter((item) => item.type !== "finding" && item.type !== "source" && item.type !== "submission")
    .filter((item) => item.type !== "claim" || ["supported", "contradicted", "misleading", "outdated"].includes(String(item.properties?.finding ?? "")))
    .slice(0, 6)
    .map((item) => {
      const day = item.createdAt.slice(0, 10);
      const text = item.content.replace(/\s+/g, " ").slice(0, 300);
      if (item.type === "conversation") {
        return item.properties?.role === "assistant"
          ? `${day} (something YOU said earlier; may have been wrong, not a fact) ${text}`
          : `${day} (they said) ${text}`;
      }
      if (item.type === "claim") return `${day} (an earlier check found the claim "${item.label.slice(0, 200)}" ${String(item.properties?.finding)}) ${text}`;
      return `${day} ${item.type === "preference" ? "" : `(${item.label})`} ${text}`;
    })
    .map((line) => line.replace(/\s+/g, " ").trim());
}
