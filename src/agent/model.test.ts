import assert from "node:assert/strict";
import test from "node:test";

import { DeepSeekClient } from "./model";

test("sends screenshot extraction as a private inline image input to the configured Flash model", async () => {
  let payload: Record<string, unknown> | undefined;
  const client = new DeepSeekClient({
    apiKey: "test-key",
    model: "deepseek-flash",
    fetchImpl: async (_input, init) => {
      payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return Response.json({ choices: [{ message: { content: '{"visibleText":"Grant notice"}' }, finish_reason: "stop" }] });
    },
  });

  const result = await client.generateJson({
    purpose: "extract_screenshot",
    systemPrompt: "Extract visible text only.",
    userPrompt: "Return JSON.",
    image: { mimeType: "image/png", base64: "aGVsbG8=" },
  });

  const messages = payload?.messages as Array<{ content: unknown }>;
  const userContent = messages[1]?.content as Array<Record<string, unknown>>;
  assert.equal(payload?.model, "deepseek-flash");
  assert.equal(userContent[1]?.type, "image_url");
  assert.deepEqual(userContent[1]?.image_url, {
    url: "data:image/png;base64,aGVsbG8=",
    detail: "original",
  });
  assert.deepEqual(result, { visibleText: "Grant notice" });
});
