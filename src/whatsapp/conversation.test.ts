import assert from "node:assert/strict";
import test from "node:test";

import { buildConversationPrompt, decideConversationTurn, FORGET_COMMAND } from "./conversation";

test("prompt includes remembered facts, past checks and recent turns", () => {
  const prompt = buildConversationPrompt({
    facts: ["Name is Ada"],
    cases: [{ at: "t", submission: "Free data from MTN", summary: "Likely scam", claims: [], links: [], advice: [] }],
    turns: [{ role: "assistant", text: "That offer looks fake.", at: "t" }],
  }, "why?");
  assert.match(prompt, /Name is Ada/);
  assert.match(prompt, /Free data from MTN/);
  assert.match(prompt, /You: That offer looks fake\./);
  assert.match(prompt, /New user message:\nwhy\?/);
});

test("decision falls back to the raw message when the model gives no claim", async () => {
  const model = { generateJson: async () => ({ action: "investigate", reply: "", claimToCheck: "", remember: [] }) };
  const decision = await decideConversationTurn(model, { facts: [], cases: [], turns: [] }, "Is the CBN grant real?");
  assert.equal(decision.claimToCheck, "Is the CBN grant real?");
  await assert.rejects(decideConversationTurn({ generateJson: async () => ({ action: "reply", reply: "" }) }, { facts: [], cases: [], turns: [] }, "hi"));
});

test("decision retries a blank model response", async () => {
  let calls = 0;
  const model = { generateJson: async () => {
    calls += 1;
    if (calls < 3) throw new Error("DeepSeek returned incomplete JSON.");
    return { action: "reply", reply: "Hello!", remember: [] };
  } };
  const decision = await decideConversationTurn(model, { facts: [], cases: [], turns: [] }, "hi");
  assert.equal(decision.reply, "Hello!");
  assert.equal(calls, 3);
});

test("forget command", () => {
  assert.ok(FORGET_COMMAND.test("!forget"));
  assert.ok(FORGET_COMMAND.test("/reset"));
  assert.ok(!FORGET_COMMAND.test("please forget the last link"));
});
