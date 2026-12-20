import assert from "node:assert/strict";
import test from "node:test";

import { displayNameForModel, formatGroupLinkWarning, personIds, getMessageContext, IntervalScanQueue, isAdminParticipant, isBotAddressed, LinkVerdictCache, mentionTag, parseGroupCommand, stripBotMentions } from "./group-monitor";

test("parses only explicit admin commands", () => {
  assert.equal(parseGroupCommand("!isitreal on"), "on");
  assert.equal(parseGroupCommand(" /IsItReal OFF "), "off");
  assert.equal(parseGroupCommand("is it real on?"), null);
  assert.equal(parseGroupCommand(null), null);
});

test("matches admins by phone or LID id, ignoring device suffix", () => {
  const participants = [
    { id: "111@lid", jid: "234800@s.whatsapp.net", admin: "admin" as const },
    { id: "222@lid", admin: null },
  ];
  assert.ok(isAdminParticipant(participants, "234800:3@s.whatsapp.net"));
  assert.ok(isAdminParticipant(participants, "111@lid"));
  assert.ok(!isAdminParticipant(participants, "222@lid"));
});

test("warns only for suspicious or malicious links", () => {
  assert.equal(formatGroupLinkWarning([{ url: "https://ok.example", risk: "no_known_warning_signs", summary: "" }]), null);
  const warning = formatGroupLinkWarning([{ url: "https://www.bad.example/x", risk: "malicious", summary: "Asks for BVN." }]);
  assert.match(warning!, /bad\.example appears MALICIOUS\. Asks for BVN\./);
});

test("verdict cache expires entries", () => {
  const cache = new LinkVerdictCache<string>(1_000);
  cache.set("a", "x", 0);
  assert.equal(cache.get("a", 500), "x");
  assert.equal(cache.get("a", 1_000), undefined);
});

test("scan queue hands over pending items in one batch and respects its cap", async () => {
  const batches: number[][] = [];
  const queue = new IntervalScanQueue<number>(15_000, 2, async (batch) => { batches.push(batch); });
  assert.ok(queue.push(1));
  assert.ok(queue.push(2));
  assert.ok(!queue.push(3));
  await queue.drain();
  await queue.drain();
  assert.deepEqual(batches, [[1, 2]]);
});

test("scan queue timer processes messages on its interval, not on arrival", async () => {
  const batches: string[][] = [];
  const queue = new IntervalScanQueue<string>(150, 10, async (batch) => { batches.push(batch); });
  queue.start();
  queue.push("a");
  queue.push("b");
  assert.equal(batches.length, 0);
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 220));
  queue.push("c");
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 150));
  queue.stop();
  assert.deepEqual(batches, [["a", "b"], ["c"]]);
});

test("scan queue skips a tick while the previous scan is still running", async () => {
  let running = 0;
  let maxConcurrent = 0;
  const queue = new IntervalScanQueue<number>(20, 10, async () => {
    running += 1; maxConcurrent = Math.max(maxConcurrent, running);
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 80));
    running -= 1;
  });
  queue.start();
  queue.push(1);
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 40));
  queue.push(2);
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 200));
  queue.stop();
  assert.equal(maxConcurrent, 1);
});

test("detects @mentions of the bot and replies to its messages inside wrappers", () => {
  const bot = ["2349135118669:12@s.whatsapp.net", "98765432101:12@lid"];
  const mentioned = getMessageContext({ ephemeralMessage: { message: { extendedTextMessage: { text: "@98765432101 is this real?", contextInfo: { mentionedJid: ["98765432101@lid"] } } } } });
  assert.ok(isBotAddressed(mentioned, bot));
  const reply = getMessageContext({ extendedTextMessage: { text: "why?", contextInfo: { participant: "2349135118669@s.whatsapp.net", quotedMessage: { conversation: "That link is risky." } } } });
  assert.ok(isBotAddressed(reply, bot));
  const statusReply = getMessageContext({ extendedTextMessage: { text: "what was that?", contextInfo: { remoteJid: "status@broadcast", stanzaId: "status-123" } } });
  assert.equal(statusReply.quotedRemoteJid, "status@broadcast");
  assert.equal(statusReply.quotedId, "status-123");
  const other = getMessageContext({ extendedTextMessage: { text: "@555555555 hi", contextInfo: { mentionedJid: ["555555555@s.whatsapp.net"] } } });
  assert.ok(!isBotAddressed(other, bot));
  assert.ok(!isBotAddressed(getMessageContext({ conversation: "plain" }), bot));
});

test("strips only the bot's mention and builds tags", () => {
  assert.equal(stripBotMentions("@98765432101 is this real @555555555?", ["98765432101@lid"]), "is this real @555555555?");
  assert.equal(mentionTag("2348012345678:4@s.whatsapp.net"), "@2348012345678");
});

test("link warning tags the sender", () => {
  assert.match(formatGroupLinkWarning([{ url: "https://bad.example", risk: "malicious", summary: "" }], "@2348012345678")!, /^⚠️ @2348012345678, careful/);
});

test("uses a neutral label when the WhatsApp name is blank, a number or only symbols", () => {
  assert.equal(displayNameForModel("Ngozi 🌸"), "Ngozi 🌸");
  assert.equal(displayNameForModel("Mama T"), "Mama T");
  assert.equal(displayNameForModel("🔥🔥"), "A group member");
  assert.equal(displayNameForModel("+234 801 234 5678"), "A group member");
  assert.equal(displayNameForModel("."), "A group member");
  assert.equal(displayNameForModel(undefined), "A group member");
  assert.equal(displayNameForModel("李"), "A group member");
  assert.equal(displayNameForModel("李明"), "李明");
});

test("collects a person's phone and LID ids from group and DM keys", () => {
  assert.deepEqual(personIds({ remoteJid: "123@g.us", participant: "98765@lid", participantPn: "2348012345678:3@s.whatsapp.net" }), ["2348012345678@s.whatsapp.net", "98765@lid"]);
  assert.deepEqual(personIds({ remoteJid: "2348012345678@s.whatsapp.net", senderLid: "98765@lid" }), ["2348012345678@s.whatsapp.net", "98765@lid"]);
  assert.deepEqual(personIds({ remoteJid: "98765@lid", senderPn: "2348012345678@s.whatsapp.net" }), ["2348012345678@s.whatsapp.net", "98765@lid"]);
  assert.deepEqual(personIds({ remoteJid: "123@g.us" }, "98765@lid"), ["98765@lid"]);
});
