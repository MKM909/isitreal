import assert from "node:assert/strict";
import test from "node:test";

import type { InvestigationResponse } from "./contracts";
import { createInvestigationHandler } from "./http";

const result: InvestigationResponse = {
  caseId: "case-http-test",
  status: "complete",
  summary: "I checked the claim.",
  claims: [],
  links: [],
  investigators: [],
  sources: [],
  confidence: {
    level: "low",
    score: 0.2,
    rationale: "No external evidence was used.",
    freshness: "unknown",
    limitations: [],
  },
  advice: [],
  limitations: [],
  checkedAt: "2026-12-18T12:00:00.000Z",
};

test("requires the configured bearer token in production", async () => {
  let runs = 0;
  const handler = createInvestigationHandler({
    token: "secret-token",
    nodeEnv: "production",
    run: async () => { runs += 1; return result; },
  });
  const response = await handler(new Request("https://isitreal.example/api/investigations", {
    method: "POST",
    body: JSON.stringify({ text: "Check this claim." }),
  }));

  assert.equal(response.status, 401);
  assert.equal(runs, 0);
});

test("streams progress events before the completed investigation result", async () => {
  const handler = createInvestigationHandler({
    token: "secret-token",
    nodeEnv: "production",
    run: async (input, options) => {
      assert.equal(input.text, "Check this claim.");
      options?.onProgress?.({
        caseId: result.caseId,
        stage: "official_sources",
        message: "Checking official sources.",
        createdAt: result.checkedAt,
      });
      return result;
    },
  });
  const response = await handler(new Request("https://isitreal.example/api/investigations", {
    method: "POST",
    headers: { authorization: "Bearer secret-token", "content-type": "application/json" },
    body: JSON.stringify({ text: "Check this claim." }),
  }));
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/i);
  assert.ok(body.indexOf("event: progress") < body.indexOf("event: result"));
  assert.match(body, /"stage":"official_sources"/);
  assert.match(body, /"caseId":"case-http-test"/);
});

test("rejects non-HTTP links before starting an investigation", async () => {
  let runs = 0;
  const handler = createInvestigationHandler({
    token: "secret-token",
    nodeEnv: "production",
    run: async () => { runs += 1; return result; },
  });
  const response = await handler(new Request("https://isitreal.example/api/investigations", {
    method: "POST",
    headers: { authorization: "Bearer secret-token", "content-type": "application/json" },
    body: JSON.stringify({ text: "Check this link.", urls: ["javascript:alert(1)"] }),
  }));

  assert.equal(response.status, 400);
  assert.equal(runs, 0);
});

test("aborts the active investigation when the streaming client disconnects", async () => {
  let investigationSignal: AbortSignal | undefined;
  const handler = createInvestigationHandler({
    token: "secret-token",
    nodeEnv: "production",
    run: async (_input, options) => new Promise<InvestigationResponse>((_resolve, reject) => {
      investigationSignal = options?.signal;
      investigationSignal?.addEventListener("abort", () => reject(investigationSignal?.reason), { once: true });
    }),
  });
  const response = await handler(new Request("https://isitreal.example/api/investigations", {
    method: "POST",
    headers: { authorization: "Bearer secret-token", "content-type": "application/json" },
    body: JSON.stringify({ text: "Check this claim." }),
  }));

  await response.body?.cancel();

  assert.equal(investigationSignal?.aborted, true);
});
