import assert from "node:assert/strict";
import test from "node:test";

import { buildConversationPrompt, decideConversationTurn, FORGET_COMMAND, parseTurnText, writeResultReply } from "./conversation";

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

test("prompt gives Ava visual sticker descriptions and use cases, not just broad moods", () => {
  const prompt = buildConversationPrompt({
    facts: [], cases: [], turns: [],
    stickerOptions: [{ mood: "side-eye", description: "A cartoon woman raises one eyebrow and looks unimpressed", useWhen: "A playful tease, not a serious complaint" }],
  }, "that was a funny one");
  assert.match(prompt, /A cartoon woman raises one eyebrow/);
  assert.match(prompt, /A playful tease, not a serious complaint/);
});

test("save-file decisions are based on the newest request, not an old group turn", () => {
  let systemPrompt = "";
  const model = { generateJson: async () => ({}), generateText: async (request: { systemPrompt: string }) => {
    systemPrompt = request.systemPrompt;
    return "ACTION: reply\nCLAIM: none\nREMEMBER: none\nREPLY: I saw that.";
  } };
  return decideConversationTurn(model, { facts: [], cases: [], turns: [] }, "Faith, another bug", undefined, { group: true }).then(() => {
    assert.match(systemPrompt, /only when the NEWEST user message itself asks you to keep a photo or file/);
    assert.match(systemPrompt, /Do not choose save_file because an earlier message in the thread asked to save a file/);
  });
});

test("dashboard voice settings reach both ordinary and investigation reply prompts", async () => {
  const context = {
    facts: [], cases: [], turns: [],
    profile: { name: "Ada", language: "Nigerian Pidgin", region: "Lagos", detail: "brief", topics: ["jobs"], communityOptIn: false, alerts: { highRiskFindings: true, reportedInteractions: false } },
  };
  const conversationPrompt = buildConversationPrompt(context, "Can you check this job offer?");
  assert.match(conversationPrompt, /Reply language: Nigerian Pidgin/);
  assert.match(conversationPrompt, /Detail: brief/);
  assert.match(conversationPrompt, /They are in Lagos/);
  assert.match(conversationPrompt, /They care about: jobs/);

  let resultPrompt = "";
  const model = {
    generateJson: async () => ({}),
    generateText: async (request: { userPrompt: string }) => { resultPrompt = request.userPrompt; return "E fit be fake. --- Don't send them money."; },
  };
  await writeResultReply(model, context, "Can you check this job offer?", {
    summary: "The offer looks suspicious.", claims: [], links: [], advice: ["Do not pay a fee."], sources: [],
  });
  assert.match(resultPrompt, /Reply language: Nigerian Pidgin/);
  assert.match(resultPrompt, /Detail: brief/);
  assert.match(resultPrompt, /Family alerts: their trusted contacts are told about high-risk results/);
  assert.match(resultPrompt, /They did not opt in to sharing scam patterns/);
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

test("group silence guard reacts when short banter is actually addressed to Ava", async () => {
  const { groupAcknowledgement } = await import("./conversation");
  for (const [text, reaction] of [["lol", "😂"], ["ok", "👍"], ["👍", "👍"]]) {
    assert.deepEqual(groupAcknowledgement(text!, false), { action: "ignore", reply: "", claimToCheck: "" });
    assert.deepEqual(groupAcknowledgement(text!, true), { action: "ignore", reply: "", claimToCheck: "", react: reaction });
  }
  assert.equal(groupAcknowledgement("I can't stop laughing at that", true), null);
  assert.equal(groupAcknowledgement("I clicked the link, what should I do?", true), null);
  assert.equal(groupAcknowledgement("can you help me please", true), null);

  const model = { generateJson: async () => ({}), generateText: async () => "ACTION: ignore\nCLAIM: none\nREMEMBER: none\nREPLY:" };
  const decision = await decideConversationTurn(model, { facts: [], cases: [], turns: [] }, "[They sent a sticker: an eye-roll (sassy)]", undefined, { group: true, addressed: true });
  assert.equal(decision.action, "ignore");
  assert.equal(decision.react, "😏");
});

test("forget command", () => {
  assert.ok(FORGET_COMMAND.test("!forget"));
  assert.ok(FORGET_COMMAND.test("/reset"));
  assert.ok(!FORGET_COMMAND.test("please forget the last link"));
});

test("parses the labelled chat format, including multi-line replies and remembered facts", () => {
  assert.deepEqual(parseTurnText("ACTION: reply\nCLAIM: none\nREMEMBER: Name: Ada | Lives in Jos\nREPLY: Nice to meet you, Ada!\nHow can I help?"), {
    action: "reply", reply: "Nice to meet you, Ada!\nHow can I help?", claimToCheck: "", remember: ["Name: Ada", "Lives in Jos"], reported: "none", followUp: null, sticker: "", react: "", remind: "",
  });
  assert.deepEqual(parseTurnText("ACTION: investigate\nCLAIM: FG is sharing N30,000 to students.\nREMEMBER: none\nREPLY:"), {
    action: "investigate", reply: "", claimToCheck: "FG is sharing N30,000 to students.", remember: [], reported: "none", followUp: null, sticker: "", react: "", remind: "",
  });
  assert.equal(parseTurnText("Just a plain reply without labels").reply, "Just a plain reply without labels");
  assert.equal(parseTurnText("ACTION: reply\nCLAIM: none\nREPORTED: paid_money\nREMEMBER: none\nREPLY: Call your bank now.").reported, "paid_money");
});
