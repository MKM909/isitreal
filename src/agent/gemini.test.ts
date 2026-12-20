import assert from "node:assert/strict";
import test from "node:test";

import { classifyGeminiError, GeminiClient, geminiKeys, KeyPool } from "./gemini";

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

test("decides retry, next model or next key from the error", () => {
  assert.deepEqual(classifyGeminiError(429, '{"error":{"details":[{"retryDelay":"3s"}]}}'), { kind: "retry", waitMs: 3_500 });
  assert.equal(classifyGeminiError(429, '{"error":{"details":[{"retryDelay":"40s"}]}}').kind, "next_model");
  assert.equal(classifyGeminiError(429, "Quota exceeded for quota metric GenerateRequestsPerDayPerProjectPerModel").kind, "next_model");
  assert.equal(classifyGeminiError(503, "high demand").kind, "retry");
  assert.equal(classifyGeminiError(404, "no longer available to new users").kind, "model_gone");
  assert.equal(classifyGeminiError(403, "").kind, "next_key");
  assert.equal(classifyGeminiError(400, "API key not valid").kind, "next_key");
  assert.equal(classifyGeminiError(400, "bad request").kind, "fatal");
});

test("retries a busy model 3 times, then the next model on the same key, then the next key", async () => {
  const calls: string[] = [];
  const client = new GeminiClient({
    keys: [`${KEYS[0]}r`, `${KEYS[1]}r`],
    models: ["model-a", "model-b"],
    fetchImpl: async (url, init) => {
      assert.ok(!String(url).includes("AIza"), "key must not be in the URL");
      const key = new Headers(init?.headers).get("x-goog-api-key")!.slice(4, 10);
      const model = String(url).match(/models\/([^:]+)/)![1]!;
      calls.push(`${key}/${model}`);
      if (key === "KEYONE" && model === "model-a") return new Response('{"error":{"details":[{"retryDelay":"0s"}]}}', { status: 429 });
      if (key === "KEYONE" && model === "model-b") return new Response("Quota exceeded: GenerateRequestsPerDay", { status: 429 });
      return ok("hello");
    },
  });
  assert.equal(await client.generateText({ purpose: "whatsapp_chat", systemPrompt: "s", userPrompt: "u" }), "hello");
  assert.deepEqual(calls, ["KEYONE/model-a", "KEYONE/model-a", "KEYONE/model-a", "KEYONE/model-b", "KEYTWO/model-a"]);
});

test("parses JSON mode and reports cut-off output", async () => {
  const json = new GeminiClient({ keys: [`${KEYS[2]}y`], fetchImpl: async () => ok('```json\n{"a":1}\n```') });
  assert.deepEqual(await json.generateJson({ purpose: "extract_claims", systemPrompt: "s", userPrompt: "u" }), { a: 1 });
  const cut = new GeminiClient({ keys: [`${KEYS[2]}z`], fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "half" }] }, finishReason: "MAX_TOKENS" }] })) });
  await assert.rejects(cut.generateText({ purpose: "whatsapp_chat", systemPrompt: "s", userPrompt: "u" }), /incomplete/);
});
