import assert from "node:assert/strict";
import test from "node:test";

import { GeminiClient, geminiKeys, KeyPool, restForError } from "./gemini";

const KEYS = ["AIzaKEYONE-aaaaaaaaaaaaaaaaaaaa", "AIzaKEYTWO-bbbbbbbbbbbbbbbbbbbb", "AIzaKEYTHREE-cccccccccccccccccc"];
const ok = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] }), { status: 200 });

test("reads keys from the environment format", () => {
  assert.deepEqual(geminiKeys(`${KEYS[0]}, ${KEYS[1]}\n${KEYS[0]} short`), [KEYS[0], KEYS[1]]);
});

test("rotates keys across requests and skips resting ones", () => {
  let now = 0;
  const pool = new KeyPool(KEYS, () => now);
  assert.equal(pool.order()[0], KEYS[0]);
  assert.equal(pool.order()[0], KEYS[1]);
  pool.rest(KEYS[2], 60_000);
  assert.deepEqual(pool.order(), [KEYS[0], KEYS[1]]);
  now = 61_000;
  assert.equal(pool.order().length, 3);
});

test("knows how long a key should rest", () => {
  assert.equal(restForError(429, '{"error":{"details":[{"retryDelay":"20s"}]}}'), 21_000);
  assert.ok(restForError(429, "Quota exceeded for quota metric GenerateRequestsPerDayPerProjectPerModel")! >= 3_600_000);
  assert.equal(restForError(403, ""), 24 * 3_600_000);
  assert.equal(restForError(400, "API key not valid"), 24 * 3_600_000);
  assert.equal(restForError(400, "bad request"), null);
});

test("moves to the next key when one is rate limited, with the key in a header only", async () => {
  const used: string[] = [];
  const client = new GeminiClient({
    keys: [`${KEYS[0]}x`, `${KEYS[1]}x`],
    fetchImpl: async (url, init) => {
      assert.ok(!String(url).includes("AIza"), "key must not be in the URL");
      const key = new Headers(init?.headers).get("x-goog-api-key")!;
      used.push(key);
      return used.length === 1 ? new Response('{"error":{"status":"RESOURCE_EXHAUSTED"}}', { status: 429 }) : ok("hello");
    },
  });
  assert.equal(await client.generateText({ purpose: "whatsapp_chat", systemPrompt: "s", userPrompt: "u" }), "hello");
  assert.equal(used.length, 2);
  assert.notEqual(used[0], used[1]);
});

test("parses JSON mode and reports cut-off output", async () => {
  const json = new GeminiClient({ keys: [`${KEYS[2]}y`], fetchImpl: async () => ok('```json\n{"a":1}\n```') });
  assert.deepEqual(await json.generateJson({ purpose: "extract_claims", systemPrompt: "s", userPrompt: "u" }), { a: 1 });
  const cut = new GeminiClient({ keys: [`${KEYS[2]}z`], fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "half" }] }, finishReason: "MAX_TOKENS" }] })) });
  await assert.rejects(cut.generateText({ purpose: "whatsapp_chat", systemPrompt: "s", userPrompt: "u" }), /incomplete/);
});
