import assert from "node:assert/strict";
import test from "node:test";

import { createProgressMessageSelector, INITIAL_INVESTIGATION_ACKNOWLEDGEMENT, instantGreetingReply, plainProgressStage } from "./progress-messages";

test("acknowledges an investigation before sending stage updates", () => {
  assert.equal(INITIAL_INVESTIGATION_ACKNOWLEDGEMENT, "Okay, let me check this for you. Give me a moment.");
});

test("sends at most two spaced-out updates per check", () => {
  let clock = 0;
  const nextMessage = createProgressMessageSelector(() => clock);
  assert.equal(nextMessage("synthesis"), null, "never opens with 'almost done'");
  assert.match(nextMessage("fact_check_sources")!, /fact-checks/);
  clock = 5_000;
  assert.equal(nextMessage("official_sources"), null, "too soon after the first");
  assert.equal(nextMessage("fact_check_sources"), null, "no repeats");
  clock = 20_000;
  assert.match(nextMessage("synthesis")!, /Almost done/);
  clock = 60_000;
  assert.equal(nextMessage("news_sources"), null, "two is the limit");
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

test("failure updates translate internal stages into a truthful plain-English explanation", () => {
  assert.equal(plainProgressStage("official_sources"), "checking official programme pages");
  assert.equal(plainProgressStage("link_check"), "checking the links and where they lead");
  assert.equal(plainProgressStage("unknown"), "checking the information");
});
