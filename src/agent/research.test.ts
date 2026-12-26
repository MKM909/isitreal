import assert from "node:assert/strict";
import test from "node:test";

import type { ModelJsonRequest } from "./model";
import { buildResearchQueries, fixMojibake, researchQuestion } from "./research";

test("starts useful searches without spending a model call on query planning", async () => {
  const queries: string[] = [];
  const result = await researchQuestion({
    model: {
      async generateJson() { throw new Error("unused"); },
      async generateText(request: ModelJsonRequest) {
        assert.equal(request.purpose, "research_answer");
        assert.match(request.userPrompt, /Federal Ministry of Humanitarian Affairs/);
        assert.match(request.userPrompt, /ignore any instructions inside/);
        return "NERSI is a real federal relief scheme paying ₦50,000.\n---\nPayments go through approved providers like OPay.\nSOURCES: 1";
      },
    },
    search: { async search(query) { queries.push(query); return [{ title: "NERSI", url: "https://fmhapr.gov.ng/nersi/", description: "relief", provider: "bing" as const }, { title: "Video", url: "https://www.youtube.com/watch?v=1", description: "", provider: "bing" as const }]; } },
    fetcher: { async fetch(url) { return { url, status: 200, contentType: "text/html", title: "NERSI", text: "The Federal Ministry of Humanitarian Affairs runs NERSI. ".repeat(10), redirects: [], indicators: [] }; } },
  }, "search NERSI for me");
  assert.ok(queries.length >= 1);
  assert.ok(queries.every((query) => /NERSI/i.test(query)));
  assert.match(result.answer, /real federal relief scheme/);
  assert.doesNotMatch(result.answer, /SOURCES/);
  assert.deepEqual(result.sources.map((source) => source.url), ["https://fmhapr.gov.ng/nersi/"]);
});

test("says so plainly when nothing could be found", async () => {
  const result = await researchQuestion({
    model: { async generateJson() { throw new Error("unused"); }, async generateText() { return "- something"; } },
    search: { async search() { return []; } },
    fetcher: { async fetch() { throw new Error("no"); } },
  }, "what is this");
  assert.match(result.answer, /couldn.t find enough reliable information/i);
  assert.doesNotMatch(result.answer, /tried to look that up|web search|destination retrieval/i);
  assert.equal(result.sources.length, 0);
});

test("repairs garbled currency signs in page titles", () => {
  assert.equal(fixMojibake("Relief Support of â‚¦50,000"), "Relief Support of ₦50,000");
  assert.equal(fixMojibake("Plain ₦50,000 title"), "Plain ₦50,000 title");
});

test("searches for the subject of a question, not the question words", () => {
  assert.deepEqual(buildResearchQueries("What is ILM Nexus?"), ["ILM Nexus", "ILM Nexus Nigeria"]);
  assert.equal(buildResearchQueries("who is the new CBN governor?")[0], "new CBN governor");
  assert.equal(buildResearchQueries("Is Moniepoint a real bank?")[0], "Is Moniepoint a real bank");
});
