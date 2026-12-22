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

test("ordinary replies ask for everyday English and short, easy-to-read WhatsApp bubbles", async () => {
  let systemPrompt = "";
  const model = {
    generateJson: async () => ({}),
    generateText: async (request: { systemPrompt: string }) => {
      systemPrompt = request.systemPrompt;
      return "ACTION: reply\nCLAIM: none\nREMEMBER: none\nREPLY: Let me explain.";
    },
  };
  await decideConversationTurn(model, { facts: [], cases: [], turns: [] }, "Can you explain this?");

  assert.match(systemPrompt, /everyday English/i);
  assert.match(systemPrompt, /one idea at a time/i);
  assert.match(systemPrompt, /45 words/i);
  assert.match(systemPrompt, /split.*---/i);
});

test("accepts the full 8,000-character forwarded claim allowance", async () => {
  const claim = `Opportunity list: ${"x".repeat(5_900)}`;
  const model = {
    generateJson: async () => ({}),
    generateText: async () => `ACTION: investigate\nCLAIM: ${claim}\nREMEMBER: none\nREPLY:`,
  };

  const decision = await decideConversationTurn(model, { facts: [], cases: [], turns: [] }, "Please check these opportunities");

  assert.equal(decision.claimToCheck, claim);
});

test("keeps a sticker control field out of the WhatsApp reply text", () => {
  const turn = parseTurnText("ACTION: reply\nCLAIM: none\nREPLY: That one is perfect 😂\nSTICKER:side-eye");
  assert.equal(turn.reply, "That one is perfect 😂");
  assert.equal(turn.sticker, "side-eye");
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

test("passes every item in a long investigation list to Ava's natural reply writer", async () => {
  const claims = Array.from({ length: 8 }, (_, index) => ({
    claim: `Opportunity ${index + 1}`,
    finding: index === 3 ? "outdated" : "supported",
    explanation: `Opportunity ${index + 1} evidence summary.`,
  }));
  const links = Array.from({ length: 8 }, (_, index) => ({
    url: `https://program-${index + 1}.example/apply`,
    risk: "no_known_warning_signs",
    summary: `Destination ${index + 1} was checked.`,
  }));
  let prompt = "";
  const model = {
    generateJson: async () => ({}),
    generateText: async (request: { userPrompt: string }) => {
      prompt = request.userPrompt;
      return "I checked each one and found a mix.";
    },
  };

  await writeResultReply(model, { facts: [], cases: [], turns: [] }, "Check this opportunity list", {
    summary: "I checked the list.", claims, links, advice: [], sources: [],
  });

  assert.match(prompt, /Opportunity 8 evidence summary/);
  assert.match(prompt, /program-8\.example/);
  assert.match(prompt, /outdated/);
});

test("keeps investigation replies in plain, readable WhatsApp bubbles and explains official pages separately", async () => {
  let systemPrompt = "";
  let userPrompt = "";
  const longAnswer = Array.from({ length: 40 }, () => "The page says you can apply if you meet the listed requirements.").join(" ");
  const model = {
    generateJson: async () => ({}),
    generateText: async (request: { systemPrompt: string; userPrompt: string }) => {
      systemPrompt = request.systemPrompt;
      userPrompt = request.userPrompt;
      return longAnswer;
    },
  };

  const replies = await writeResultReply(model, { facts: [], cases: [], turns: [] }, "Is this Claude?", {
    summary: "This page is hosted by Claude.", claims: [],
    links: [{ url: "https://claude.com/contact-sales/claude-for-oss", risk: "no_known_warning_signs",
      summary: "The official page is available.", officialOrganization: "Claude / Anthropic", destinationStatus: 200,
      limitations: ["The offer's eligibility still needs to be checked."] }],
    advice: [], sources: [],
  });

  assert.match(systemPrompt, /simple everyday English/i);
  assert.match(systemPrompt, /1–3 short sentences/i);
  assert.match(userPrompt, /Claude \/ Anthropic/);
  assert.ok(replies.length > 1);
  assert.ok(replies.every((reply) => reply.length <= 360));
  assert.ok(replies.every((reply) => reply.split(/\s+/).length <= 45));
  assert.ok(replies.every((reply) => (reply.match(/[.!?](?:\s|$)/g) ?? []).length <= 3));
});

test("decision falls back to the raw message when the model gives no claim", async () => {
  const model = { generateJson: async () => ({}), generateText: async () => "ACTION: investigate\nCLAIM: none\nREMEMBER: none\nREPLY:" };
  const decision = await decideConversationTurn(model, { facts: [], cases: [], turns: [] }, "Is the CBN grant real?");
  assert.equal(decision.claimToCheck, "Is the CBN grant real?");
  await assert.rejects(decideConversationTurn({ generateJson: async () => ({}), generateText: async () => "ACTION: reply\nCLAIM: none\nREMEMBER: none\nREPLY:" }, { facts: [], cases: [], turns: [] }, "hi"));
});

test("a brief thanks never starts a new investigation", async () => {
  const model = {
    generateJson: async () => ({}),
    generateText: async () => { throw new Error("ordinary thanks must not reach the model"); },
  };
  const decision = await decideConversationTurn(model, {
    facts: [], cases: [],
    turns: [{ role: "assistant", text: "I checked it. Don’t enter any details there.", at: "now" }],
  }, "Thx");

  assert.equal(decision.action, "reply");
  assert.match(decision.reply, /anytime|no problem/i);
});

test("answers a reply to Ava's link safety question without treating it as a new claim", async () => {
  const model = {
    generateJson: async () => ({}),
    generateText: async () => { throw new Error("a safety follow-up must not reach the model"); },
  };
  const decision = await decideConversationTurn(model, {
    facts: [], cases: [],
    turns: [{ role: "assistant", text: "Have you opened the link or typed anything into it?", at: "now" }],
  }, "No I didn’t");

  assert.equal(decision.action, "reply");
  assert.match(decision.reply, /delete|leave it alone/i);
  assert.equal(decision.claimToCheck, "");
});

test("a question mark while an investigation is running asks for an update instead of starting another check", async () => {
  const model = {
    generateJson: async () => ({}),
    generateText: async () => { throw new Error("a check-status nudge must not call the model"); },
  };
  const decision = await decideConversationTurn(model, {
    facts: [], cases: [], turns: [],
    inProgress: [{ claim: "Several startup programme links", seconds: 42 }],
  }, "???");

  assert.equal(decision.action, "reply");
  assert.equal(decision.claimToCheck, "");
  assert.match(decision.reply, /still checking|send what I can confirm/i);

  const delayQuestion = await decideConversationTurn(model, {
    facts: [], cases: [], turns: [], inProgress: [{ claim: "Several links", seconds: 42 }],
  }, "It's taking long 😂");
  assert.equal(delayQuestion.action, "reply");
  assert.equal(delayQuestion.claimToCheck, "");
});

test("a question mark after a failed check never replays the previous claim", async () => {
  const model = {
    generateJson: async () => ({}),
    generateText: async () => { throw new Error("a bare follow-up must not start another model turn"); },
  };
  const decision = await decideConversationTurn(model, {
    facts: [], cases: [],
    turns: [{ role: "assistant", text: "I couldn't complete the check just now.", at: "now" }],
  }, "???");

  assert.equal(decision.action, "reply");
  assert.equal(decision.claimToCheck, "");
  assert.match(decision.reply, /couldn't finish|send the original message again/i);
});

test("a standalone 'check this' invites the attachment instead of complaining or inventing a claim", async () => {
  const model = {
    generateJson: async () => ({}),
    generateText: async () => { throw new Error("the upload invitation is deterministic"); },
  };
  const decision = await decideConversationTurn(model, { facts: [], cases: [], turns: [] }, "Check this");

  assert.equal(decision.action, "reply");
  assert.equal(decision.claimToCheck, "");
  assert.match(decision.reply, /send it over/i);
});

test("in a group, a safety follow-up goes to the model with the thread, never a canned line", async () => {
  let prompt = "";
  const model = {
    generateJson: async () => ({}),
    generateText: async (request: { userPrompt: string }) => { prompt = request.userPrompt; return "ACTION: reply\nCLAIM: none\nREMEMBER: none\nREPLY: Good, then just leave it alone."; },
  };
  const decision = await decideConversationTurn(model as never, {
    facts: [], cases: [],
    turns: [{ role: "assistant", text: "Have you opened that link or typed anything into it?", at: "now" }],
  }, "Forgelabs Assistant: [The last messages in the group before this one, oldest first:\nM: I entered my account/card details and 20million is gone\n]\n\nM, stop reading, start dialing.", undefined, { group: true });
  assert.equal(decision.reply, "Good, then just leave it alone.");
  assert.match(prompt, /stop reading, start dialing/);
});

test("a DM safety follow-up answers only straight after the question, and never loops on its own answer", async () => {
  let modelCalls = 0;
  const model = { generateJson: async () => ({}), generateText: async () => { modelCalls += 1; return "ACTION: reply\nCLAIM: none\nREMEMBER: none\nREPLY: Okay."; } };
  const asked = await decideConversationTurn(model, { facts: [], cases: [], turns: [{ role: "assistant", text: "Have you opened that link or typed anything into it?", at: "now" }] }, "I typed my card details");
  assert.match(asked.reply, /Call your bank/);
  assert.equal(modelCalls, 0);
  const again = await decideConversationTurn(model, { facts: [], cases: [], turns: [{ role: "assistant", text: asked.reply, at: "now" }] }, "I typed my card details and they took 20million");
  assert.equal(again.reply, "Okay.");
  // A risky check an hour ago no longer turns every message into a safety follow-up.
  const later = await decideConversationTurn(model, { facts: [], turns: [], cases: [{ at: new Date().toISOString(), submission: "https://example.invalid", summary: "Suspicious", claims: [], links: [{ url: "https://example.invalid", risk: "suspicious", summary: "Odd." }], advice: [] }] }, "No I didn't");
  assert.equal(later.reply, "Okay.");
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
    action: "reply", reply: "Nice to meet you, Ada!\nHow can I help?", claimToCheck: "", remember: ["Name: Ada", "Lives in Jos"], reported: "none", followUp: null, sticker: "", react: "", remind: "", to: "",
  });
  assert.deepEqual(parseTurnText("ACTION: investigate\nCLAIM: FG is sharing N30,000 to students.\nREMEMBER: none\nREPLY:"), {
    action: "investigate", reply: "", claimToCheck: "FG is sharing N30,000 to students.", remember: [], reported: "none", followUp: null, sticker: "", react: "", remind: "", to: "",
  });
  assert.equal(parseTurnText("Just a plain reply without labels").reply, "Just a plain reply without labels");
  assert.equal(parseTurnText("ACTION: reply\nCLAIM: none\nREPORTED: paid_money\nREMEMBER: none\nREPLY: Call your bank now.").reported, "paid_money");
});

test("status nudges are recognised without the model", async () => {
  const { isStatusNudge } = await import("./conversation");
  for (const yes of ["???", "?", "its taking long 😩", "any update?", "how far with the check", "Hello??", "you dey there?", "it's taking too long"]) assert.equal(isStatusNudge(yes), true, yes);
  for (const no of ["is this real?", "check this link https://x.com", "what about MTN?", "remind me tomorrow", "lol"]) assert.equal(isStatusNudge(no), false, no);
});

test("the group thread is stripped, so rules and link checks see only what this person said", async () => {
  const { currentGroupMessage, onlyOwnSite } = await import("./conversation");
  const text = "Forgelabs Assistant: [You're mid-conversation with them in this group and they didn't tag you this time. If this isn't meant for you or about your chat, ignore it.]\n[The last messages in the group before this one, oldest first:\nM: I entered my card details at https://fake.example and 20million is gone\nAva: https://isitreal.cv\n]\n\nM, stop reading, start dialing.";
  assert.equal(currentGroupMessage(text), "M, stop reading, start dialing.");
  assert.equal(onlyOwnSite("https://isitreal.cv check for safety??"), true);
  assert.equal(onlyOwnSite("is isitreal.cv the same as isitreal-ng.com?"), false);
  assert.equal(onlyOwnSite("hello"), false);
});

test("a one-off message is written by the model from a brief, with the chat as background", async () => {
  const { composeOneOffMessage } = await import("./conversation");
  let seen = "";
  let calls = 0;
  const model = { generateJson: async () => ({}), generateText: async (request: { systemPrompt: string; userPrompt: string }) => {
    calls += 1;
    if (calls === 1) throw new Error("DeepSeek returned an incomplete reply.");
    seen = request.userPrompt;
    return "\"Sorry about earlier, everyone. I flagged my own site and repeated myself. That's fixed now.\"";
  } };
  const text = await composeOneOffMessage(model as never, { turns: [{ role: "assistant", text: "Call your bank…", at: "" }] }, "Apologise for flagging your own site and repeating yourself.", { group: true });
  assert.equal(text, "Sorry about earlier, everyone. I flagged my own site and repeated myself. That's fixed now.");
  assert.match(seen, /Brief:\nApologise/);
  assert.match(seen, /You: Call your bank/);
  assert.equal(calls, 2, "retries once after an incomplete reply");
});
