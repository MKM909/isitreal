import assert from "node:assert/strict";
import test from "node:test";

import { createProgressMessageSelector, INITIAL_INVESTIGATION_ACKNOWLEDGEMENT, instantGreetingReply } from "./progress-messages";

test("acknowledges an investigation before sending stage updates", () => {
  assert.equal(INITIAL_INVESTIGATION_ACKNOWLEDGEMENT, "Lemme verify that for you and tell you what I find.");
});

test("sends one update per stage, in order, without repeats", () => {
  const nextMessage = createProgressMessageSelector();
  assert.match(nextMessage("fact_check_sources")!, /fact-checkers/);
  assert.match(nextMessage("official_sources")!, /official sources/);
  assert.match(nextMessage("news_sources")!, /news coverage/);
  assert.equal(nextMessage("news_sources"), null);
  assert.match(nextMessage("synthesis")!, /support/);
  assert.equal(nextMessage("synthesis"), null);
});

test("answers plain greetings instantly and leaves everything else to the model", () => {
  assert.ok(instantGreetingReply("hi"));
  assert.ok(instantGreetingReply("Good morning!"));
  assert.ok(instantGreetingReply("how far"));
  assert.equal(instantGreetingReply("hi, I'm Ngozi from Abuja"), null);
  assert.equal(instantGreetingReply("is this true?"), null);
});

test("does not invent a progress update for an unknown stage", () => {
  assert.equal(createProgressMessageSelector()("unknown"), null);
});
