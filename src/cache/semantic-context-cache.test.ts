import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { classifyCacheableProductQuestion, extractSafeCacheAnchors, getCachedFactContext, hasLexicalAnchorAgreement } from "./product-knowledge";

const migrationUrl = new URL("../../supabase/migrations/202612190001_initial_memory.sql", import.meta.url);

test("semantic cache stores canonical fact IDs and lexical terms rather than replaying generated answers", async () => {
  const migration = await readFile(migrationUrl, "utf8");
  const table = migration.match(/create table public\.semantic_context_cache \(([\s\S]*?)\n\);/)?.[1];
  const lookup = migration.match(/create or replace function public\.match_semantic_context_cache\([\s\S]*?\n\$\$;/)?.[0];

  assert.ok(table, "semantic context cache table exists");
  assert.match(table, /query_terms\s+text\[\]\s+not null/);
  assert.match(table, /fact_ids\s+text\[\]\s+not null/);
  assert.doesNotMatch(table, /\banswer\s+text\b/);
  assert.ok(lookup, "semantic cache lookup function exists");
  assert.match(lookup, /returns table\s*\([^)]*query_terms\s+text\[\][^)]*fact_ids\s+text\[\]/i);
  assert.match(lookup, /select[\s\S]*?c\.query_terms[\s\S]*?c\.fact_ids/i);
});

test("a semantic hit supplies verified facts for a fresh answer to the current wording", () => {
  const question = classifyCacheableProductQuestion("Can you inspect screenshots?");
  assert.ok(question);

  const context = getCachedFactContext(question, ["screenshot-status"]);
  assert.deepEqual(context, [{ id: "screenshot-status", text: "The portal accepts PNG, JPEG, and WebP screenshots up to 4 MB, reads visible text for checking, and stores the original as a private authenticated image." }]);
  assert.equal("answer" in (context ?? {}), false);
  assert.ok(context!.map((fact) => fact.text).join(" ").length < question.knowledge.length);
});

test("a semantic match misses when its facts cannot answer the current query", () => {
  const question = classifyCacheableProductQuestion("Can you inspect screenshots?");
  assert.ok(question);

  assert.equal(getCachedFactContext(question, ["link-input"]), null);
  assert.equal(getCachedFactContext(question, ["made-up-fact"]), null);
});

test("shared cache anchors drop names and retain only allowlisted product topics", () => {
  assert.deepEqual(
    extractSafeCacheAnchors("How does Beatrice's family memory store screenshots?"),
    ["family", "memory", "store", "screenshot"],
  );
});

test("semantic cache requires agreement on most of the product-topic anchors", () => {
  assert.equal(hasLexicalAnchorAgreement("Can you check if this link is safe?", ["link"]), false);
  assert.equal(hasLexicalAnchorAgreement("Can you check if this link is safe?", ["link", "safe"]), true);
});

test("maps short greetings to a reusable fact without caching personal safety questions", () => {
  const greeting = classifyCacheableProductQuestion("hi");
  assert.ok(greeting);
  assert.equal(greeting.intent, "greeting");
  assert.deepEqual(getCachedFactContext(greeting, ["greeting"]), [{
    id: "greeting",
    text: "Greet the person warmly and invite them to send a message, claim, link, or screenshot for an evidence check.",
  }]);
  assert.deepEqual(extractSafeCacheAnchors("Hello there!"), ["greeting"]);
  assert.equal(classifyCacheableProductQuestion("Hi, I clicked a link and entered my BVN. What should I do?"), null);
});
