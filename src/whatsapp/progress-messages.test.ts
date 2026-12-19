import assert from "node:assert/strict";
import test from "node:test";

import { createProgressMessageSelector, INITIAL_INVESTIGATION_ACKNOWLEDGEMENT } from "./progress-messages";

test("acknowledges an investigation before sending stage updates", () => {
  assert.equal(INITIAL_INVESTIGATION_ACKNOWLEDGEMENT, "Lemme verify that for you and tell you what I find.");
});

test("sends two distinct check updates and a source-backed synthesis update", () => {
  const nextMessage = createProgressMessageSelector();

  assert.equal(nextMessage("fact_check_sources"), "I’m checking Nigerian fact-checkers for an existing report.");
  assert.equal(nextMessage("official_sources"), "I’m checking the relevant official sources.");
  assert.equal(nextMessage("news_sources"), null);
  assert.equal(nextMessage("synthesis"), "I found some sources. I’m checking what they actually support.");
  assert.equal(nextMessage("synthesis"), null);
});

test("does not invent a progress update for an unknown stage", () => {
  assert.equal(createProgressMessageSelector()("unknown"), null);
});
