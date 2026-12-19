import assert from "node:assert/strict";
import test from "node:test";

import { calibrateConfidence } from "./confidence";

test("confidence stays medium when it rests on one cited source", () => {
  const confidence = calibrateConfidence({
    modelScore: 0.98,
    citedSourceIds: ["S1"],
    sources: [
      {
        id: "S1",
        url: "https://example.gov.ng/announcement",
        domain: "example.gov.ng",
        sourceType: "official",
        retrieval: "page_content",
      },
    ],
    investigatorFindings: ["contradicted", "contradicted"],
  });

  assert.equal(confidence.level, "medium");
  assert.ok((confidence.score ?? 1) <= 0.6);
});

test("confidence is low when no citation survives source validation", () => {
  const confidence = calibrateConfidence({
    modelScore: 0.99,
    citedSourceIds: ["invented-source"],
    sources: [],
    investigatorFindings: ["supported"],
  });

  assert.equal(confidence.level, "low");
  assert.ok((confidence.score ?? 1) <= 0.3);
  assert.match(confidence.rationale, /no valid cited sources/i);
});
