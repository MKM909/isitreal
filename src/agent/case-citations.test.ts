import assert from "node:assert/strict";
import test from "node:test";

import { selectCaseCitationIds } from "./case-citations";

test("follow-up citations are limited to source nodes from the current case", () => {
  const currentCaseSources = new Set(["source-a", "source-b"]);
  assert.deepEqual(
    selectCaseCitationIds(["source-a", "other-case-node", "source-b", "source-a"], currentCaseSources),
    ["source-a", "source-b"],
  );
});

test("follow-up citation output is bounded", () => {
  const ids = Array.from({ length: 12 }, (_, index) => `source-${index}`);
  assert.equal(selectCaseCitationIds(ids, new Set(ids)).length, 8);
});
