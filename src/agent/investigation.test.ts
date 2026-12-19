import assert from "node:assert/strict";
import test from "node:test";

import { createInvestigationHarness } from "./investigation";
import type { ModelJsonRequest } from "./model";

test("does not ask investigators or synthesis to invent findings when every source check fails", async () => {
  const purposes: string[] = [];
  const claim = "The Central Bank of Nigeria is giving every citizen a cash grant today.";
  const harness = createInvestigationHarness({
  threatIntel: async () => ({ blocklisted: false, warnings: [], cleanChecks: [] }),
    model: {
      async generateJson(request: ModelJsonRequest) {
        purposes.push(request.purpose);
        if (request.purpose === "extract_claims") return { claims: [claim] };
        throw new Error(`Unexpected model call: ${request.purpose}`);
      },
    },
    search: { async search() { return []; } },
    fetcher: { async fetch() { throw new Error("Network unavailable."); } },
    id: () => "case-no-source-evidence",
    now: () => new Date("2026-12-19T00:00:00.000Z"),
  });

  const result = await harness.run({ text: claim, urls: ["https://example.com/"] });

  assert.deepEqual(purposes, ["extract_claims"]);
  assert.equal(result.claims[0]?.finding, "unverified");
  assert.equal(result.claims[0]?.evidenceSourceIds.length, 0);
  assert.equal(result.links[0]?.risk, "not_checked");
  assert.equal(result.sources.length, 0);
});

test("uses Nigerian fact-check, agency, and newsroom searches for a grant claim", async () => {
  const queries: string[] = [];
  const claim = "The federal government is giving every citizen a grant tomorrow.";
  const harness = createInvestigationHarness({
  threatIntel: async () => ({ blocklisted: false, warnings: [], cleanChecks: [] }),
    model: {
      async generateJson(request: ModelJsonRequest) {
        if (request.purpose === "extract_claims") return { claims: [claim] };
        if (request.purpose === "claim_investigator" || request.purpose === "official_source_investigator") {
          const input = JSON.parse(request.userPrompt) as { sources: Array<{ id: string }> };
          return {
            finding: "unverified",
            summary: "The available sources do not confirm this grant.",
            confidenceScore: 0.55,
            evidenceSourceIds: input.sources.map((source) => source.id),
            limitations: [],
          };
        }
        return {
          summary: "I could not confirm this grant from the sources checked.",
          assessments: [{
            claim,
            finding: "unverified",
            explanation: "The checked sources do not confirm the claim.",
            confidenceScore: 0.5,
            evidenceSourceIds: ["S1", "S2", "S3"],
            advice: [],
            limitations: [],
          }],
          linkAssessments: [],
          advice: [],
          limitations: [],
        };
      },
    },
    search: {
      async search(query) {
        queries.push(query);
        if (query.includes("site:dubawa.org")) {
          return [
            { title: "Fact check", url: "https://factcheckhub.com/grant-check", description: "A fact-check result.", provider: "brave" },
            { title: "Related fact check", url: "https://dubawa.org/grant-check", description: "Another fact-check result.", provider: "brave" },
          ];
        }
        if (query.includes("site:services.gov.ng")) {
          return [{ title: "Government services", url: "https://services.gov.ng/news/grant", description: "Official service portal result.", provider: "brave" }];
        }
        return [
          { title: "News report", url: "https://channelstv.com/news/grant", description: "A newsroom result.", provider: "brave" },
          { title: "Related news report", url: "https://premiumtimesng.com/news/grant", description: "Another newsroom result.", provider: "brave" },
        ];
      },
    },
    fetcher: {
      async fetch(url) {
        return {
          url,
          status: 200,
          contentType: "text/html",
          title: "Source page",
          text: "This source page contains contextual information about the grant claim.",
          redirects: [url],
          indicators: [],
        };
      },
    },
    id: () => "case-nigerian-sources",
    now: () => new Date("2026-12-18T12:00:00.000Z"),
  });

  const result = await harness.run({ text: claim });

  assert.equal(queries.length, 3);
  assert.ok(queries.some((query) => query.includes("site:dubawa.org") && query.includes("site:factcheckhub.com")));
  assert.ok(queries.some((query) => query.includes("site:services.gov.ng") && query.includes("site:statehouse.gov.ng")));
  assert.ok(queries.some((query) => query.includes("site:channelstv.com") && query.includes("site:premiumtimesng.com")));
  assert.ok(result.sources.some((source) => source.sourceType === "fact_check"));
  assert.ok(result.sources.some((source) => source.sourceType === "official"));
  assert.ok(result.sources.some((source) => source.sourceType === "news"));
  assert.ok(result.sources.some((source) => source.sourceType === "fact_check" && source.retrieval === "page_content"));
  assert.ok(result.sources.some((source) => source.sourceType === "news" && source.retrieval === "page_content"));
});

test("runs claim and official-source investigators, then caps an unsupported verdict", async () => {
  const purposes: string[] = [];
  const harness = createInvestigationHarness({
  threatIntel: async () => ({ blocklisted: false, warnings: [], cleanChecks: [] }),
    model: {
      async generateJson(request: ModelJsonRequest) {
        purposes.push(request.purpose);
        if (request.purpose === "extract_claims") {
          return { claims: ["The government is giving every citizen a grant tomorrow."] };
        }
        if (request.purpose === "claim_investigator") {
          return {
            finding: "unverified",
            summary: "The available results do not establish the claim.",
            confidenceScore: 0.96,
            evidenceSourceIds: ["S1"],
            limitations: ["Search snippets are limited."],
          };
        }
        if (request.purpose === "official_source_investigator") {
          return {
            finding: "unverified",
            summary: "No matching official announcement was found in the checked results.",
            confidenceScore: 0.92,
            evidenceSourceIds: [],
            limitations: ["Search absence does not prove the claim false."],
          };
        }
        return {
          summary: "I could not verify this grant announcement from the sources checked.",
          assessments: [
            {
              claim: "The government is giving every citizen a grant tomorrow.",
              finding: "unverified",
              explanation: "The checked sources do not confirm the announcement.",
              confidenceScore: 0.98,
              evidenceSourceIds: ["S1"],
              advice: ["Do not share identity or bank details based on this message."],
              limitations: [],
            },
          ],
          linkAssessments: [],
          advice: ["Do not share identity or bank details based on this message."],
          limitations: [],
        };
      },
    },
    search: {
      async search(query) {
        const isOfficial = query.includes("site:gov.ng");
        return [
          {
            title: isOfficial ? "Government portal" : "News search result",
            url: isOfficial ? "https://example.gov.ng/" : "https://news.example.org/report",
            description: isOfficial ? "Official portal landing page." : "A report that does not mention this grant.",
            provider: "brave",
          },
        ];
      },
    },
    fetcher: {
      async fetch(url) {
        return {
          url,
          status: 200,
          contentType: "text/html",
          title: "Source page",
          text: "This page does not contain an announcement about the grant.",
          redirects: [url],
          indicators: [],
        };
      },
    },
    id: () => "case-test",
    now: () => new Date("2026-12-18T12:00:00.000Z"),
  });

  const progress: string[] = [];
  const result = await harness.run(
    { text: "The government is giving every citizen a grant tomorrow." },
    { onProgress: (event) => progress.push(event.stage) },
  );

  assert.equal(result.caseId, "case-test");
  assert.equal(result.claims[0]?.finding, "unverified");
  assert.ok((result.claims[0]?.confidence.score ?? 1) <= 0.6);
  assert.ok(purposes.includes("claim_investigator"));
  assert.ok(purposes.includes("official_source_investigator"));
  assert.ok(progress.includes("official_sources"));
  assert.ok(progress.includes("synthesis"));
});

test("reports link redirects and sensitive-data phishing indicators in the final result", async () => {
  const originalUrl = "https://bit.ly/grant-check";
  const finalUrl = "https://claim-grant.example/verify";
  const claim = "This link gives every citizen a government grant.";
  const harness = createInvestigationHarness({
  threatIntel: async () => ({ blocklisted: false, warnings: [], cleanChecks: [] }),
    model: {
      async generateJson(request: ModelJsonRequest) {
        if (request.purpose === "extract_claims") return { claims: [claim] };
        const prompt = JSON.parse(request.userPrompt) as { evidence?: Array<{ id: string }> };
        const evidenceSourceIds = prompt.evidence?.map((source) => source.id) ?? ["S1"];
        if (request.purpose === "claim_investigator" || request.purpose === "official_source_investigator") {
          return {
            finding: "unverified",
            summary: "No reliable source confirms this claim.",
            confidenceScore: 0.7,
            evidenceSourceIds,
            limitations: [],
          };
        }
        if (request.purpose === "link_risk_investigator") {
          return {
            risk: "no_known_warning_signs",
            summary: "No warning signs were identified.",
            confidenceScore: 0.9,
            evidenceSourceIds,
            indicators: [],
            limitations: [],
          };
        }
        if (request.purpose === "synthesize_investigation") {
          return {
            summary: "The grant claim is unverified, and the link needs caution.",
            assessments: [{
              claim,
              finding: "unverified",
              explanation: "The checked sources do not confirm this grant.",
              confidenceScore: 0.6,
              evidenceSourceIds,
              advice: ["Do not enter personal or banking details."],
              limitations: [],
            }],
            linkAssessments: [{
              url: originalUrl,
              risk: "no_known_warning_signs",
              summary: "The destination was fetched.",
              confidenceScore: 0.8,
              evidenceSourceIds,
              indicators: [],
              limitations: [],
            }],
            advice: [],
            limitations: [],
          };
        }
        return { claims: [claim] };
      },
    },
    search: {
      async search(query) {
        const isReputation = query.includes("phishtank.org");
        return [{
          title: isReputation ? "URL reputation result" : "Report about grant claims",
          url: isReputation ? "https://urlhaus.abuse.ch/host/claim-grant.example/" : "https://news.example.org/grant-check",
          description: isReputation ? "Public reputation listing." : "A report about grant messages.",
          provider: "brave",
        }];
      },
    },
    fetcher: {
      async fetch(url) {
        if (url === originalUrl) {
          return {
            url: finalUrl,
            status: 200,
            contentType: "text/html",
            title: "Grant verification",
            text: "Enter your BVN and one-time password to receive your grant.",
            redirects: [finalUrl],
            indicators: ["The page text or form fields appear to request sensitive identity, banking, or sign-in information."],
          };
        }
        return {
          url,
          status: 200,
          contentType: "text/html",
          title: "Search evidence",
          text: "Available source content.",
          redirects: [],
          indicators: [],
        };
      },
    },
    id: () => "case-link-test",
    now: () => new Date("2026-12-18T12:00:00.000Z"),
  });

  const result = await harness.run({ text: `${claim} ${originalUrl}` });
  const link = result.links[0];

  assert.equal(link?.risk, "suspicious");
  assert.deepEqual(link?.redirects, [finalUrl]);
  assert.ok(link?.indicators.some((indicator) => /sensitive identity/i.test(indicator)));
  assert.ok(result.sources.some((source) => source.url === finalUrl));
});

test("does not let one claim borrow another claim's sources", async () => {
  const claimA = "The first bridge opened in 2024.";
  const claimB = "The second bridge opened in 2025.";
  const harness = createInvestigationHarness({
  threatIntel: async () => ({ blocklisted: false, warnings: [], cleanChecks: [] }),
    model: {
      async generateJson(request: ModelJsonRequest) {
        if (request.purpose === "extract_claims") return { claims: [claimA, claimB] };
        if (request.purpose === "claim_investigator" || request.purpose === "official_source_investigator") {
          const prompt = JSON.parse(request.userPrompt) as { claim: string; sources: Array<{ id: string }> };
          return {
            finding: "supported",
            summary: "The source mentions this bridge.",
            confidenceScore: 0.8,
            evidenceSourceIds: [prompt.sources[0]?.id ?? ""],
            limitations: [],
          };
        }
        if (request.purpose === "synthesize_investigation") {
          const prompt = JSON.parse(request.userPrompt) as { evidence: Array<{ id: string; url: string }> };
          const claimASourceId = prompt.evidence.find((source) => source.url.includes("bridge-a"))?.id ?? "S1";
          return {
            summary: "I found evidence about the first claim only.",
            assessments: [
              { claim: claimA, finding: "supported", explanation: "The source supports this date.", confidenceScore: 0.8, evidenceSourceIds: [claimASourceId], advice: [], limitations: [] },
              { claim: claimB, finding: "supported", explanation: "The same source supports this date.", confidenceScore: 0.8, evidenceSourceIds: [claimASourceId], advice: [], limitations: [] },
            ],
            linkAssessments: [],
            advice: [],
            limitations: [],
          };
        }
        return { claims: [] };
      },
    },
    search: {
      async search(query) {
        const isA = query.toLowerCase().includes("first bridge");
        return [{
          title: isA ? "First bridge report" : "Second bridge report",
          url: isA ? "https://news.example.org/bridge-a" : "https://news.example.org/bridge-b",
          description: isA ? "The first bridge opened in 2024." : "The second bridge opened in 2025.",
          provider: "brave",
        }];
      },
    },
    fetcher: {
      async fetch(url) {
        return { url, status: 200, contentType: "text/html", title: "Bridge report", text: "A source for the bridge claim.", redirects: [], indicators: [] };
      },
    },
  });

  const result = await harness.run({ text: `${claimA} ${claimB}` });

  assert.equal(result.claims[0]?.finding, "supported");
  assert.equal(result.claims[1]?.finding, "unverified");
  assert.deepEqual(result.claims[1]?.evidenceSourceIds, []);
});

test("asks for a claim or link instead of investigating a non-factual message", async () => {
  const purposes: string[] = [];
  const harness = createInvestigationHarness({
  threatIntel: async () => ({ blocklisted: false, warnings: [], cleanChecks: [] }),
    model: {
      async generateJson(request: ModelJsonRequest) {
        purposes.push(request.purpose);
        return { claims: [] };
      },
    },
    search: { async search() { throw new Error("No search should run."); } },
    fetcher: { async fetch() { throw new Error("No URL should be fetched."); } },
  });

  const result = await harness.run({ text: "Can you check this for me?" });

  assert.equal(result.status, "needs_follow_up");
  assert.deepEqual(result.claims, []);
  assert.match(result.summary, /specific.*claim|link/i);
  assert.deepEqual(purposes, ["extract_claims"]);
});

test("does not pass through a model's assurance that a checked link is safe to click", async () => {
  const url = "https://example.org/offer";
  const harness = createInvestigationHarness({
  threatIntel: async () => ({ blocklisted: false, warnings: [], cleanChecks: [] }),
    model: {
      async generateJson(request: ModelJsonRequest) {
        if (request.purpose === "extract_claims") return { claims: [] };
        const prompt = JSON.parse(request.userPrompt) as { evidence?: Array<{ id: string }> };
        const evidenceSourceIds = prompt.evidence?.map((source) => source.id) ?? [];
        if (request.purpose === "link_risk_investigator") {
          return {
            risk: "no_known_warning_signs",
            summary: "The link is safe to click.",
            confidenceScore: 0.8,
            evidenceSourceIds,
            indicators: ["This link is safe to click."],
            limitations: ["No risk; safe to click."],
          };
        }
        return {
          summary: "The link is safe to click.",
          assessments: [],
          linkAssessments: [{
            url,
            risk: "no_known_warning_signs",
            summary: "The link is safe to click.",
            confidenceScore: 0.8,
            evidenceSourceIds,
            indicators: ["This link is safe to click."],
            limitations: ["No risk; safe to click."],
          }],
          advice: ["Go ahead and click the link."],
          limitations: [],
        };
      },
    },
    search: {
      async search() {
        return [{ title: "Offer page", url, description: "Offer details.", provider: "brave" }];
      },
    },
    fetcher: {
      async fetch(target) {
        return { url: target, status: 200, contentType: "text/html", title: "Offer", text: "Offer details.", redirects: [], indicators: [] };
      },
    },
  });

  const result = await harness.run({ text: `Check this offer: ${url}` });
  const linkSpecialist = result.investigators.find((investigator) => investigator.investigator === "link-risk-investigator");

  assert.doesNotMatch(result.summary, /safe to click/i);
  assert.doesNotMatch(result.links[0]?.summary ?? "", /safe to click/i);
  assert.doesNotMatch(linkSpecialist?.summary ?? "", /safe to click/i);
  assert.ok(!result.advice.some((advice) => /go ahead and click/i.test(advice)));
  assert.ok(!result.links[0]?.indicators.some((indicator) => /safe|click/i.test(indicator)));
  assert.ok(!result.links[0]?.limitations.some((limitation) => /safe|click/i.test(limitation)));
  assert.ok(!linkSpecialist?.evidence.some((item) => /safe|click/i.test(item)));
  assert.ok(!linkSpecialist?.recommendedNextChecks.some((item) => /safe|click/i.test(item)));
});

test("stops after claim extraction is cancelled instead of falling back into research", async () => {
  const controller = new AbortController();
  const searched: string[] = [];
  const harness = createInvestigationHarness({
  threatIntel: async () => ({ blocklisted: false, warnings: [], cleanChecks: [] }),
    model: {
      async generateJson() {
        controller.abort(new Error("Investigation cancelled."));
        throw new Error("The model request was cancelled.");
      },
    },
    search: {
      async search(query) {
        searched.push(query);
        return [];
      },
    },
    fetcher: { async fetch() { throw new Error("No page should be fetched."); } },
  });

  await assert.rejects(harness.run({ text: "The government made an announcement." }, { signal: controller.signal }), /cancelled/i);
  assert.deepEqual(searched, []);
});

test("requires reputation evidence to name the link host before returning malicious", async () => {
  const maliciousUrl = "https://known-malicious.example/login";
  const unrelatedUrl = "https://lookalike.example/login";
  const reputationUrl = "https://urlhaus.abuse.ch/host/known-malicious.example/";
  const harness = createInvestigationHarness({
  threatIntel: async () => ({ blocklisted: false, warnings: [], cleanChecks: [] }),
    model: {
      async generateJson(request: ModelJsonRequest) {
        if (request.purpose === "extract_claims") return { claims: [] };
        const prompt = JSON.parse(request.userPrompt) as {
          evidence?: Array<{ id: string }>;
          submission?: { urls?: string[] };
        };
        const evidenceSourceIds = prompt.evidence?.map((source) => source.id) ?? [];
        if (request.purpose === "link_risk_investigator") {
          return {
            risk: "malicious",
            summary: "The reputation result reports a phishing host.",
            confidenceScore: 0.9,
            evidenceSourceIds,
            indicators: [],
            limitations: [],
          };
        }
        return {
          summary: "I checked both destinations.",
          assessments: [],
          linkAssessments: (prompt.submission?.urls ?? []).map((url) => ({
            url,
            risk: "malicious",
            summary: "The reputation result reports this host.",
            confidenceScore: 0.9,
            evidenceSourceIds,
            indicators: [],
            limitations: [],
          })),
          advice: [],
          limitations: [],
        };
      },
    },
    search: {
      async search() {
        return [{
          title: "URLhaus listing",
          url: reputationUrl,
          description: "Known-malicious.example is listed as a phishing host.",
          provider: "brave",
        }];
      },
    },
    fetcher: {
      async fetch(url) {
        return { url, status: 200, contentType: "text/html", title: "Sign in", text: "Sign in to continue.", redirects: [], indicators: [] };
      },
    },
  });

  const result = await harness.run({ text: `Review ${maliciousUrl} and ${unrelatedUrl}` });

  assert.equal(result.links.find((link) => link.url === maliciousUrl)?.risk, "malicious");
  assert.equal(result.links.find((link) => link.url === unrelatedUrl)?.risk, "suspicious");
});

test("a hanging search provider can't hold the answer past the evidence budget", async () => {
  const claim = "The federal government is paying every pensioner N100,000 this week.";
  let searches = 0;
  const harness = createInvestigationHarness({
    threatIntel: async () => ({ blocklisted: false, warnings: [], cleanChecks: [] }),
    budget: { gatherMs: 300, maxSearches: 3, searchTimeoutMs: 5_000, analysisGraceMs: 200 },
    model: {
      async generateJson(request: ModelJsonRequest) {
        if (request.purpose === "extract_claims") return { claims: [claim] };
        throw new Error(`Unexpected model call: ${request.purpose}`);
      },
    },
    search: {
      // Never answers; only gives up when the budget aborts it.
      search(_query, options) {
        searches += 1;
        return new Promise((_resolve, reject) => options?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
      },
    },
    fetcher: { async fetch() { throw new Error("Network unavailable."); } },
    id: () => "case-budget",
    now: () => new Date("2026-12-19T00:00:00.000Z"),
  });

  const started = Date.now();
  const result = await harness.run({ text: claim, urls: ["https://example.com/"] });
  assert.ok(Date.now() - started < 2_000, `took ${Date.now() - started}ms`);
  assert.ok(searches <= 3, `ran ${searches} searches`);
  assert.equal(result.claims[0]?.finding, "unverified");
  assert.ok(result.limitations.some((limitation) => /stopped looking/.test(limitation)));
});
