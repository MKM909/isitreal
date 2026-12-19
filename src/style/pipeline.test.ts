import assert from "node:assert/strict";
import test from "node:test";

import { buildExamples, buildStyleProfile, classifyIntent, parseWhatsAppExport, scrubText } from "./pipeline";
import { StyleRetriever } from "./retriever";

const EXPORT = [
  "01/02/2025, 9:00\u202fam - Messages and calls are end-to-end encrypted. Only people in this chat can read them.",
  "01/02/2025, 9:01\u202fam - Ada Obi: Good morning",
  "01/02/2025, 9:02\u202fam - Bayo: Morning o",
  "01/02/2025, 9:02\u202fam - Bayo: How far",
  "01/02/2025, 9:03\u202fam - Ada Obi: I dey. Call me on 0803 123 4567",
  "01/02/2025, 9:04\u202fam - Bayo: <Media omitted>",
  "01/02/2025, 9:05\u202fam - Ada Obi: thanks Bayo",
  "01/02/2025, 9:06\u202fam - Bayo: no wahala 😂",
  "with a second line",
  "[02/02/2025, 21:15:03] Ada Obi: my password is hunter2",
  "[02/02/2025, 21:16:00] Bayo: ok",
].join("\n");

test("parses Android and iOS export lines, including multi-line messages", () => {
  const messages = parseWhatsAppExport(EXPORT);
  assert.equal(messages[0]?.speaker, "Ada Obi"); // the encryption notice has no sender, so it is skipped
  assert.equal(messages[6]?.text, "no wahala 😂\nwith a second line");
  assert.equal(messages[7]?.at.getHours(), 21);
  assert.equal(messages.length, 9);
});

test("scrubs names, numbers and links, and drops media, system and sensitive messages", () => {
  assert.equal(scrubText("thanks Bayo see https://x.test now", ["Ada Obi", "Bayo"]), "thanks see now");
  assert.equal(scrubText("Call me on 0803 123 4567", []), "Call me on");
  assert.equal(scrubText("<Media omitted>", []), null);
  assert.equal(scrubText("my password is hunter2", []), null);
});

test("pairs replies with what they answered and measures style", () => {
  const examples = buildExamples(parseWhatsAppExport(EXPORT));
  const greeting = examples.find((example) => example.intent === "greeting");
  assert.deepEqual(greeting?.reply, ["Morning o", "How far"]);
  assert.equal(greeting?.features.bubbles, 2);
  assert.ok(!examples.some((example) => /hunter2|0803|Bayo|Ada/.test(example.context + example.reply.join(" "))));
  const profile = buildStyleProfile(examples);
  assert.ok(profile.multiBubbleShare > 0);
  assert.equal(classifyIntent("thank you so much"), "thanks");
});

test("retrieves exchanges for the same kind of moment", () => {
  const retriever = new StyleRetriever(buildExamples(parseWhatsAppExport(EXPORT)));
  const [top] = retriever.retrieve("good morning", 1, () => 0);
  assert.equal(top?.intent, "greeting");
});
