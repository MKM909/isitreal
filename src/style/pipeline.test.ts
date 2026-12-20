import assert from "node:assert/strict";
import test from "node:test";

import { buildExamples, buildStyleProfile, classifyIntent, isPidgin, mentionsSomeone, parseWhatsAppExport, scrubText } from "./pipeline";
import { StyleRetriever } from "./retriever";

const EXPORT = [
  "01/02/2025, 9:00\u202fam - Messages and calls are end-to-end encrypted. Only people in this chat can read them.",
  "01/02/2025, 9:01\u202fam - Ada Obi: Good morning",
  "01/02/2025, 9:02\u202fam - Bayo: Morning!",
  "01/02/2025, 9:02\u202fam - Bayo: How are you",
  "01/02/2025, 9:03\u202fam - Ada Obi: I dey. Call me on 0803 123 4567",
  "01/02/2025, 9:04\u202fam - Bayo: <Media omitted>",
  "01/02/2025, 9:05\u202fam - Ada Obi: thanks Bayo",
  "01/02/2025, 9:06\u202fam - Bayo: no problem 😂",
  "with a second line",
  "[02/02/2025, 21:15:03] Ada Obi: my password is hunter2",
  "[02/02/2025, 21:16:00] Bayo: ok",
].join("\n");

test("parses Android and iOS export lines, including multi-line messages", () => {
  const messages = parseWhatsAppExport(EXPORT);
  assert.equal(messages[0]?.speaker, "Ada Obi"); // the encryption notice has no sender, so it is skipped
  assert.equal(messages[6]?.text, "no problem 😂\nwith a second line");
  assert.equal(messages[7]?.at.getHours(), 21);
  assert.equal(messages.length, 9);
});

test("scrubs names, numbers and links, and drops media, system and sensitive messages", () => {
  assert.equal(scrubText("thanks Bayo see https://x.test now", ["Ada Obi", "Bayo"]), "thanks see now");
  assert.equal(scrubText("Call me on 0803 123 4567", []), "Call me on");
  assert.equal(scrubText("ok Tim, see you Timo", ["Timothy"]), "ok, see you");
  assert.equal(scrubText("time to go", ["Timothy"]), "time to go");
  assert.equal(scrubText("<Media omitted>", []), null);
  assert.equal(scrubText("my password is hunter2", []), null);
});

test("pairs replies with what they answered and measures style", () => {
  const examples = buildExamples(parseWhatsAppExport(EXPORT));
  const greeting = examples.find((example) => example.intent === "greeting");
  assert.deepEqual(greeting?.reply, ["Morning!", "How are you"]);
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

test("spots Pidgin so only English replies are learned", () => {
  for (const pidgin of ["abeg wetin I go do", "Morning o", "I don go there", "na so e be", "e no work", "no wahala", "how far", "i dont even know seff", "As how na", "mad ohh", "even if na later in the day", "Better read ohh", "wait o", "e don finish", "o boy... i havent read"]) assert.equal(isPidgin(pidgin), true, pidgin);
  for (const english of ["Good morning", "I'm going to sleep", "Don't pay them", "So what do we do now?", "Go and check", "That's a scam, I know", "Status: N/A", "Ghana and Kenya", "Ohh okay", "ohh true / Or use Notion"]) assert.equal(isPidgin(english), false, english);
});

test("skips replies that name other people", () => {
  assert.equal(mentionsSomeone(["Brian will explain it all"]), false); // first word: can't tell, kept
  assert.equal(mentionsSomeone(["Don't worry, Brian will explain"]), true);
  assert.equal(mentionsSomeone(["I'll call you on Monday from Lagos"]), false);
  const vocabulary = new Set(["will", "explain", "don't", "worry"]);
  assert.equal(mentionsSomeone(["Brian will explain it all"], vocabulary), true);
  assert.equal(mentionsSomeone(["Will explain later"], vocabulary), false);
});

test("reads a public everyday-dialogue dataset and keeps the easy exchanges", async () => {
  const { buildExamples, detokenize, parseDialogueLines, pickCasualExamples } = await import("./pipeline");
  assert.equal(detokenize("Hello , how are you ? I ' m fine . It isn ' t bad"), "Hello, how are you? I'm fine. It isn't bad");
  const raw = "Hi , how are you ? __eou__ Not bad , thanks . You ? __eou__ Pretty good . __eou__\nWant to grab lunch ? __eou__ Sure , where ? __eou__\nyou know it ' s not bad , pretty sure . __eou__ ok __eou__\nsolo line __eou__";
  const messages = parseDialogueLines(raw);
  assert.equal(messages.length, 7);
  const examples = buildExamples(messages);
  assert.ok(examples.some((example) => example.reply.join(" ") === "Not bad, thanks. You?"));
  assert.ok(pickCasualExamples(examples, 2).length <= 2);
});
