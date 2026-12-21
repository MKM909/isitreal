import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

import type { InvestigationResponse } from "../src/agent/contracts";
import { createInvestigationHandler } from "../src/agent/http";
import { createInvestigationHarness } from "../src/agent/investigation";
import type { ModelJsonRequest } from "../src/agent/model";

const requestCount = parseRequestCount(process.argv[2]);
const testToken = "local-stress-test-token";
const delay = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

let caseSequence = 0;
let modelCalls = 0;
let searchCalls = 0;
let fetchCalls = 0;
let activeInvestigations = 0;
let maxActiveInvestigations = 0;
let activeSearches = 0;
let maxActiveSearches = 0;
let activeFetches = 0;
let maxActiveFetches = 0;

const harness = createInvestigationHarness({
  threatIntel: async () => ({ blocklisted: false, warnings: [], cleanChecks: [] }),
  id: () => `stress-${String(++caseSequence).padStart(5, "0")}`,
  model: {
    async generateJson(request: ModelJsonRequest) {
      modelCalls += 1;
      await delay(2);

      if (request.purpose === "extract_claims") {
        const submission = JSON.parse(request.userPrompt) as { text: string };
        return { claims: [submission.text.split(" Visit ")[0]!] };
      }

      if (request.purpose === "claim_investigator" || request.purpose === "official_source_investigator") {
        const input = JSON.parse(request.userPrompt) as { sources: Array<{ id: string }> };
        return {
          finding: "unverified",
          summary: "The synthetic sources do not establish this claim.",
          confidenceScore: 0.5,
          evidenceSourceIds: input.sources.map((source) => source.id).slice(0, 4),
          limitations: ["This load run uses synthetic source content."],
        };
      }

      if (request.purpose === "link_risk_investigator") {
        const input = JSON.parse(request.userPrompt) as { sources: Array<{ id: string }> };
        return {
          risk: "no_known_warning_signs",
          summary: "The synthetic link check found no configured warning indicators.",
          confidenceScore: 0.5,
          evidenceSourceIds: input.sources.map((source) => source.id).slice(0, 4),
          indicators: [],
          limitations: ["This is a synthetic load run, not a live reputation lookup."],
        };
      }

      const input = JSON.parse(request.userPrompt) as {
        claims: string[];
        submission: { urls: string[] };
        investigators: Array<{ targetClaim?: string; evidenceSourceIds?: string[] }>;
      };
      const claim = input.claims[0] ?? "No claim extracted.";
      const evidenceSourceIds = input.investigators
        .filter((investigator) => investigator.targetClaim === claim)
        .flatMap((investigator) => investigator.evidenceSourceIds ?? []);
      return {
        summary: "Synthetic load investigation completed.",
        assessments: input.claims.map((item) => ({
          claim: item,
          finding: "unverified",
          explanation: "The synthetic load sources are not intended to verify real-world claims.",
          confidenceScore: 0.4,
          evidenceSourceIds,
          advice: ["Treat this synthetic result as a load-test response only."],
          limitations: ["No live model or search provider was called."],
        })),
        linkAssessments: input.submission.urls.map((url) => ({
          url,
          risk: "no_known_warning_signs",
          summary: "Synthetic destination check completed.",
          confidenceScore: 0.4,
          evidenceSourceIds: [],
          indicators: [],
          limitations: ["No live threat-intelligence provider was called."],
        })),
        advice: ["This synthetic response is only for measuring the local harness."],
        limitations: ["All model output and evidence in this run are synthetic."],
      };
    },
  },
  search: {
    async search(query) {
      searchCalls += 1;
      activeSearches += 1;
      maxActiveSearches = Math.max(maxActiveSearches, activeSearches);
      await delay(2);
      activeSearches -= 1;

      const caseId = query.match(/case-\d{4}/i)?.[0]?.toLowerCase();
      if (!caseId || query.includes("phishtank.org")) return [];

      if (query.includes("site:dubawa.org")) {
        return [{
          title: `Synthetic fact-check ${caseId}`,
          url: `https://factcheckhub.com/check/${caseId}`,
          description: `${caseId} synthetic fact-check evidence.`,
          provider: "brave",
        }];
      }
      if (query.includes("site:gov.ng")) {
        return [{
          title: `Synthetic government notice ${caseId}`,
          url: `https://services.gov.ng/news/${caseId}`,
          description: `${caseId} synthetic official-source evidence.`,
          provider: "brave",
        }];
      }
      if (query.includes("site:premiumtimesng.com")) {
        return [{
          title: `Synthetic newsroom report ${caseId}`,
          url: `https://premiumtimesng.com/news/${caseId}`,
          description: `${caseId} synthetic newsroom evidence.`,
          provider: "brave",
        }];
      }
      return [];
    },
  },
  fetcher: {
    async fetch(url) {
      fetchCalls += 1;
      activeFetches += 1;
      maxActiveFetches = Math.max(maxActiveFetches, activeFetches);
      await delay(2);
      activeFetches -= 1;

      const caseId = url.match(/case-\d{4}/i)?.[0]?.toLowerCase() ?? "case-missing";
      return {
        url,
        status: 200,
        contentType: "text/html",
        title: `Synthetic page ${caseId}`,
        text: `${caseId} synthetic page evidence for the local stress test.`,
        redirects: [url],
        indicators: [],
      };
    },
  },
});

const handler = createInvestigationHandler({
  token: testToken,
  nodeEnv: "production",
  run: async (input, options) => {
    activeInvestigations += 1;
    maxActiveInvestigations = Math.max(maxActiveInvestigations, activeInvestigations);
    try {
      return await harness.run(input, options);
    } finally {
      activeInvestigations -= 1;
    }
  },
});

async function main(): Promise<void> {
  const rssBefore = process.memoryUsage().rss;
  let peakRss = rssBefore;
  const rssSampler = setInterval(() => {
    peakRss = Math.max(peakRss, process.memoryUsage().rss);
  }, 10);
  const startedAt = performance.now();
  let samples: Array<{ caseId: string; responseCaseId: string; latencyMs: number }>;
  try {
    samples = await Promise.all(Array.from({ length: requestCount }, async (_, index) => {
      const caseId = `case-${String(index).padStart(4, "0")}`;
      // Each synthetic URL is its own registered domain. A shared parent domain would be
      // correctly fetched as context by every investigation and trip the isolation assertion.
      const url = `https://${caseId}.example/verify`;
      const request = new Request("http://localhost/api/investigations", {
        method: "POST",
        headers: {
          authorization: `Bearer ${testToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          text: `${caseId}: The federal government announced a grant on 1 January 2027. Visit ${url}`,
          urls: [url],
          region: "Nigeria",
        }),
      });
      const requestStartedAt = performance.now();
      const response = await handler(request);
      assert.equal(response.status, 200, `request ${caseId} should be accepted`);
      assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/i);
      const body = await response.text();
      const resultEvent = body.split("\n\n").find((event) => event.startsWith("event: result\n"));
      const resultJson = resultEvent?.split("\n").find((line) => line.startsWith("data: "))?.slice(6);
      assert.ok(resultJson, `request ${caseId} should emit one result event`);
      assert.equal((body.match(/event: result/g) ?? []).length, 1, `request ${caseId} should emit exactly one result`);
      const result = JSON.parse(resultJson) as InvestigationResponse;
      assert.ok(body.includes("event: progress"), `request ${caseId} should stream progress`);
      assert.ok(result.sources.every((source) => source.url.toLowerCase().includes(caseId)), `request ${caseId} must not contain another case's sources`);
      const sourceTypes = new Set(result.sources.map((source) => source.sourceType));
      assert.ok(sourceTypes.has("fact_check"), `request ${caseId} should include a fact-check source`);
      assert.ok(sourceTypes.has("official"), `request ${caseId} should include an official source`);
      assert.ok(sourceTypes.has("news"), `request ${caseId} should include a newsroom source`);
      assert.ok(result.links.length === 1, `request ${caseId} should return one link assessment`);
      return { caseId, responseCaseId: result.caseId, latencyMs: performance.now() - requestStartedAt };
    }));
  } finally {
    clearInterval(rssSampler);
  }
  const elapsedMs = performance.now() - startedAt;
  const rssAfter = process.memoryUsage().rss;

  const caseIds = new Set(samples.map((sample) => sample.caseId));
  assert.equal(samples.length, requestCount);
  assert.equal(caseIds.size, requestCount, "every request should have a unique case key");
  assert.equal(new Set(samples.map((sample) => sample.responseCaseId)).size, requestCount, "every response should have a unique case id");

  console.log(`Synthetic local stress run: ${requestCount} concurrent SSE investigations`);
  console.log(`Completed: ${samples.length}/${requestCount}; elapsed: ${elapsedMs.toFixed(1)} ms; throughput: ${(requestCount / (elapsedMs / 1_000)).toFixed(1)} requests/s`);
  console.log(`Response latency: p50 ${percentile(samples.map((sample) => sample.latencyMs), 0.5).toFixed(1)} ms; p95 ${percentile(samples.map((sample) => sample.latencyMs), 0.95).toFixed(1)} ms; max ${Math.max(...samples.map((sample) => sample.latencyMs)).toFixed(1)} ms`);
  console.log(`Calls: ${modelCalls} model, ${searchCalls} search, ${fetchCalls} fetch; peak active: ${maxActiveInvestigations} investigations, ${maxActiveSearches} searches, ${maxActiveFetches} fetches`);
  console.log(`RSS: ${(rssBefore / 1024 / 1024).toFixed(1)} MiB before, ${(peakRss / 1024 / 1024).toFixed(1)} MiB sampled peak, ${(rssAfter / 1024 / 1024).toFixed(1)} MiB after`);
  console.log("All model, search, and page-fetch responses were synthetic; this does not measure provider or Render capacity.");
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

function parseRequestCount(raw: string | undefined): number {
  if (!raw) return 100;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 1_000) {
    throw new Error("Pass a request count from 1 to 1000.");
  }
  return value;
}

function percentile(values: number[], percentileValue: number): number {
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil(sorted.length * percentileValue) - 1);
  return sorted[index] ?? 0;
}
