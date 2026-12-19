import assert from "node:assert/strict";
import test from "node:test";

import { buildConversationPrompt, decideConversationTurn, FORGET_COMMAND, parseTurnText } from "./conversation";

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
  const model = { generateJson: async () => ({}), generateText: async () => "ACTION: investigate\nCLAIM: none\nREMEMBER: none\nREPLY:" };
  const decision = await decideConversationTurn(model, { facts: [], cases: [], turns: [] }, "Is the CBN grant real?");
  assert.equal(decision.claimToCheck, "Is the CBN grant real?");
  await assert.rejects(decideConversationTurn({ generateJson: async () => ({}), generateText: async () => "ACTION: reply\nCLAIM: none\nREMEMBER: none\nREPLY:" }, { facts: [], cases: [], turns: [] }, "hi"));
});

test("decision retries a blank model response", async () => {
  let calls = 0;
  const model = { generateJson: async () => ({}), generateText: async () => {
    calls += 1;
    if (calls < 2) throw new Error("DeepSeek returned an incomplete reply.");
    return "ACTION: reply\nCLAIM: none\nREMEMBER: none\nREPLY: Hello!";
  } };
  const decision = await decideConversationTurn(model, { facts: [], cases: [], turns: [] }, "hi");
  assert.equal(decision.reply, "Hello!");
  assert.equal(calls, 2);
});

test("forget command", () => {
  assert.ok(FORGET_COMMAND.test("!forget"));
  assert.ok(FORGET_COMMAND.test("/reset"));
  assert.ok(!FORGET_COMMAND.test("please forget the last link"));
});

test("parses the labelled chat format, including multi-line replies and remembered facts", () => {
  assert.deepEqual(parseTurnText("ACTION: reply\nCLAIM: none\nREMEMBER: Name: Ada | Lives in Jos\nREPLY: Nice to meet you, Ada!\nHow can I help?"), {
    action: "reply", reply: "Nice to meet you, Ada!\nHow can I help?", claimToCheck: "", remember: ["Name: Ada", "Lives in Jos"], reported: "none",
  });
  assert.deepEqual(parseTurnText("ACTION: investigate\nCLAIM: FG is sharing N30,000 to students.\nREMEMBER: none\nREPLY:"), {
    action: "investigate", reply: "", claimToCheck: "FG is sharing N30,000 to students.", remember: [], reported: "none",
  });
  assert.equal(parseTurnText("Just a plain reply without labels").reply, "Just a plain reply without labels");
  assert.equal(parseTurnText("ACTION: reply\nCLAIM: none\nREPORTED: paid_money\nREMEMBER: none\nREPLY: Call your bank now.").reported, "paid_money");
});
