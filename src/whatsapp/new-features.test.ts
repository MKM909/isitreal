import assert from "node:assert/strict";
import test from "node:test";

import { parseStickerReview } from "@/agent/sticker-frames";
import { pickTrustPages } from "@/agent/web-fetch";
import { findContacts, findStickerMessage, hasUserContent, mentionsAvaByName, normalizePhone } from "./message-utils";

test("notices when a group message calls Ava by name", () => {
  for (const text of ["Ava", "Ava what do you think?", "hey ava", "@Ava", "@Ava help", "thanks Ava!", "AVA."]) assert.equal(mentionsAvaByName(text), true, text);
  for (const text of ["lava cake", "Avalanche", "java", "nobody here", ""]) assert.equal(mentionsAvaByName(text), false, text);
});

test("keeps an open group conversation across normal messages, whether or not they quote Ava", async () => {
  const { isGroupFollowUp } = await import("./message-utils");
  const active = { windowOpen: true, hasContent: true, text: "wait, what about the second one?", quotedMessage: false, repliedToBot: false };
  assert.equal(isGroupFollowUp(active), true);
  assert.equal(isGroupFollowUp({ ...active, windowOpen: false }), false);
  assert.equal(isGroupFollowUp({ ...active, hasContent: false }), false);
  assert.equal(isGroupFollowUp({ ...active, quotedMessage: true, repliedToBot: true }), true);
  assert.equal(isGroupFollowUp({ ...active, quotedMessage: true, repliedToBot: false, text: "what about the second one?" }), true);
  assert.equal(isGroupFollowUp({ ...active, quotedMessage: true, repliedToBot: false, text: "Tunde, send me the photo" }), false);
});

test("reactions, edits and receipts are not new messages; stickers and contacts are", () => {
  assert.equal(hasUserContent({ reactionMessage: { text: "👍" } }), false);
  assert.equal(hasUserContent({ protocolMessage: { type: 14 } }), false);
  assert.equal(hasUserContent({ conversation: "hi" }), true);
  assert.equal(hasUserContent({ stickerMessage: { mimetype: "image/webp" } }), true);
  assert.ok(findStickerMessage({ ephemeralMessage: { message: { stickerMessage: { isAnimated: true } } } })?.animated);
  assert.equal(hasUserContent({ contactMessage: { displayName: "David", vcard: "BEGIN:VCARD\nFN:David\nTEL;type=CELL;waid=2348031234567:+234 803 123 4567\nEND:VCARD" } }), true);
});

test("reads contact cards and normalises Nigerian numbers", () => {
  assert.deepEqual(findContacts({ contactMessage: { displayName: "David O", vcard: "BEGIN:VCARD\nFN:David O\nTEL;waid=2348031234567:+234 803 123 4567\nEND:VCARD" } }), [{ name: "David O", phone: "2348031234567" }]);
  assert.deepEqual(findContacts({ contactsArrayMessage: { contacts: [{ displayName: "Mum", vcard: "BEGIN:VCARD\nFN:Mum\nTEL:0803 765 4321\nEND:VCARD" }] } }), [{ name: "Mum", phone: "2348037654321" }]);
  assert.equal(normalizePhone("12"), null);
});

test("picks a site's own privacy, terms and contact pages to crawl", () => {
  const picked = pickTrustPages({
    url: "https://example.com/",
    links: [
      { url: "https://example.com/pricing", text: "Pricing" },
      { url: "https://example.com/privacy", text: "Privacy policy" },
      { url: "https://example.com/terms", text: "Terms" },
      { url: "https://example.com/contact-us", text: "Get in touch" },
      { url: "https://example.com/about", text: "About" },
      { url: "https://example.com/legal.pdf", text: "Legal" },
    ],
  });
  assert.deepEqual(picked, ["https://example.com/privacy", "https://example.com/terms", "https://example.com/contact-us"]);
});

test("sticker reviews: approve needs a mood; anything else is a reject", () => {
  assert.deepEqual(parseStickerReview("VERDICT: approve\nMOOD: Laughing!\nDESCRIPTION: a cat laughing\nUSE_WHEN: something is funny"), { approved: true, mood: "laughing", description: "a cat laughing", useWhen: "something is funny" });
  assert.equal(parseStickerReview("VERDICT: reject\nMOOD: sassy").approved, false);
  assert.equal(parseStickerReview("I can't tell").approved, false);
});

test("recognizes short legacy sticker notes that need a richer description", async () => {
  const { needsRicherStickerDescription, parseStickerDescription } = await import("@/agent/sticker-frames");
  assert.equal(needsRicherStickerDescription("a cat laughing", "something is funny"), true);
  assert.equal(needsRicherStickerDescription("A cute sticker", "funny"), true);
  assert.equal(needsRicherStickerDescription("A cartoon woman raises one eyebrow and looks unimpressed, with a hand on her hip.", "A gentle tease between friends, when someone says something cheeky."), false);
  assert.deepEqual(parseStickerDescription("MOOD: side-eye\nDESCRIPTION: A cartoon woman raises one eyebrow, with one hand on her hip.\nUSE_WHEN: A gentle tease between friends when someone says something cheeky."), {
    mood: "side-eye", description: "A cartoon woman raises one eyebrow, with one hand on her hip.", useWhen: "A gentle tease between friends when someone says something cheeky.",
  });
  assert.equal(parseStickerDescription("MOOD: laugh\nDESCRIPTION: funny\nUSE_WHEN: joke"), null);
});

test("safety warnings on a page aren't mistaken for requests for secrets", async () => {
  const { SafeWebFetcher } = await import("@/agent/web-fetch");
  const page = (html: string) => new SafeWebFetcher({
    resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
    request: async () => ({ status: 200, headers: { "content-type": "text/html" }, body: html }),
  }).fetch("https://example.com/");
  const warning = await page("<main><p>Don\u2019t open it or share your PIN, OTP, or BVN.</p><p>We will never ask for your password.</p></main>");
  assert.ok(!warning.indicators.some((item) => /sensitive/.test(item)));
  const phishing = await page("<main><p>Enter your BVN and OTP below to unlock your account.</p></main>");
  assert.ok(phishing.indicators.some((item) => /sensitive/.test(item)));
});

test("hears Eva and other spellings, but not a group member who is called Eva", async () => {
  const { mentionsAvaByName, looksLikeFollowUp, avaLikeFirstName } = await import("./message-utils");
  for (const text of ["hey Eva", "Evah abeg check this", "Avaa!", "eva what do you think", "ask ava"]) assert.equal(mentionsAvaByName(text), true, text);
  for (const text of ["evaluate it", "Evans said", "lava", "Java", "Ave Maria"]) assert.equal(mentionsAvaByName(text), false, text);
  assert.equal(mentionsAvaByName("Eva are you coming?", ["eva"]), false);
  assert.equal(mentionsAvaByName("Ava are you there?", ["eva"]), true);
  assert.equal(avaLikeFirstName("Evah Johnson"), "evah");
  assert.equal(avaLikeFirstName("Tunde"), null);
  for (const text of ["what about the second one?", "thanks", "can u explain", "abeg how"]) assert.equal(looksLikeFollowUp(text), true, text);
  for (const text of ["lol", "I'm going home now", "ok guys see you tomorrow lol".replace("you", "")]) assert.equal(looksLikeFollowUp(text), false, text);
});

test("notices a mistyped name where a name would go, and leaves ordinary words alone", async () => {
  const { mistypesAvaName } = await import("./message-utils");
  for (const text of ["Eav what do you think", "hey avs", "evq, check this", "is this true Evs?", "Aca abeg"]) assert.equal(mistypesAvaName(text), true, text);
  for (const text of ["eve is coming", "via the bank app", "Ada said hi", "we are going", "I ate rice", "how far guys", "era don end"]) assert.equal(mistypesAvaName(text), false, text);
});

test("reads one emoji reaction from the model's answer", async () => {
  const { singleEmoji, parseTurnText } = await import("./conversation");
  assert.equal(singleEmoji("😂"), "😂");
  assert.equal(singleEmoji("😂 (it was funny)"), "😂");
  assert.equal(singleEmoji("❤️"), "❤️");
  assert.equal(singleEmoji("👍🏽"), "👍🏽");
  assert.equal(singleEmoji("none"), "");
  const parsed = parseTurnText("ACTION: reply\nCLAIM: none\nREPORTED: none\nREMEMBER: none\nFOLLOWUP: none\nSTICKER: none\nREACT: 😂\nREPLY:");
  assert.equal(parsed.react, "😂");
  assert.equal(parsed.reply, "");
});

test("playful examples only show up when the chat is light", async () => {
  const { banterExamples, isLightMoment } = await import("../style/banter");
  assert.ok(banterExamples("light don go again 😩").length > 0);
  assert.equal(isLightMoment("I think I was scammed, I paid 50k"), false);
  assert.equal(banterExamples("they hacked my account, help me").length, 0);
});

test("matches a typed name to a group member, typos included, without matching strangers", async () => {
  const { nameMatchScore } = await import("./message-utils");
  assert.equal(nameMatchScore("Tunde Bakare", "Tunde Bakare"), 3);
  assert.equal(nameMatchScore("tunde", "Tunde Bakare"), 2);
  assert.equal(nameMatchScore("tubnde", "Tunde"), 1);
  assert.equal(nameMatchScore("tunde", "Tundé"), 3);
  assert.equal(nameMatchScore("chiomma", "Chioma Obi"), 1);
  assert.equal(nameMatchScore("tobi", "Tunde"), 0);
  assert.equal(nameMatchScore("jo", "Joy"), 0);
  assert.equal(nameMatchScore("ade", "Adebayo"), 0);
});

test("a short message said to Ava gets a fitting reaction instead of silence", async () => {
  const { reactionFor } = await import("./conversation");
  assert.equal(reactionFor("lol"), "😂");
  assert.equal(reactionFor("[They sent a sticker: a cat rolling its eyes (sassy)]"), "😏");
  assert.equal(reactionFor("thanks Ava"), "🙏");
  assert.equal(reactionFor("[The last messages in the group:\nTunde: lol]\n\nok"), "👍");
});

test("sticker moods match by meaning and still reject unrelated moods", async () => {
  const { scoreStickerMatch, selectStickerCandidate } = await import("./sticker-matching");
  assert.equal(scoreStickerMatch("lol", "laughing"), 2);
  assert.equal(scoreStickerMatch("taunting", "sassy eye roll"), 2);
  assert.equal(scoreStickerMatch("thanks", "grateful bow"), 2);
  assert.equal(scoreStickerMatch("sad", "laughing"), 0);
  const stickers = [
    { id: "same-again", mood: "laughing", description: "A laughing cartoon face", useWhen: "A funny joke", uses: 1 },
    { id: "fresh-laugh", mood: "laughing", description: "A person laughing with tears", useWhen: "A hilarious message", uses: 1 },
    { id: "side-eye", mood: "sassy", description: "A cartoon gives a playful side-eye", useWhen: "A light tease", uses: 0 },
  ];
  assert.equal(selectStickerCandidate("lol", stickers, ["same-again"])?.id, "fresh-laugh");
  assert.equal(selectStickerCandidate("taunting", stickers, ["side-eye"])?.id, "side-eye");
  assert.equal(selectStickerCandidate("sad", stickers), undefined);
});

test("group reply loop protection lets active chats continue and resets by time and sender", async () => {
  const { createGroupLoopGuard } = await import("./message-utils");
  const shouldStop = createGroupLoopGuard(12, 180_000);
  for (let turn = 0; turn < 12; turn += 1) assert.equal(shouldStop("group", "person-a", turn * 1_000), false);
  assert.equal(shouldStop("group", "person-a", 12_001), true);
  assert.equal(shouldStop("group", "person-b", 12_001), false);
  assert.equal(shouldStop("other-group", "person-a", 12_001), false);
  assert.equal(shouldStop("group", "person-a", 200_001), false);
});

test("checks in on quiet chats once, and never chases someone who ignored the last check-in", async () => {
  const { pickQuietCheckIns } = await import("./proactive");
  const now = Date.parse("2026-12-20T12:00:00Z");
  const hour = 3_600_000;
  const talk = (lastAt: number, count = 5) => Array.from({ length: count }, (_, index) => ({ role: index % 2 ? "assistant" : "user", at: lastAt - index * 60_000 }))
    .concat(Array.from({ length: count }, (_, index) => ({ role: "user", at: lastAt - (index + 10) * 60_000 })));
  const chat = (jid: string, lastAt: number, count?: number) => ({ ownerId: jid, jid, turns: talk(lastAt, count) });
  const picked = pickQuietCheckIns([
    chat("quiet-2-days", now - 40 * hour),
    chat("active-today", now - 2 * hour),
    chat("gone-a-week", now - 7 * 24 * hour),
    { ownerId: "one-hi", jid: "one-hi", turns: [{ role: "user", at: now - 30 * hour }, { role: "assistant", at: now - 30 * hour }] },
    chat("ignored-last-check-in", now - 40 * hour),
    chat("already-planned", now - 40 * hour),
  ], [
    { jid: "ignored-last-check-in", status: "sent", topic: "bank visit", sentAt: now - 30 * hour, createdAt: now - 31 * hour },
    { jid: "already-planned", status: "pending", topic: "interview", sentAt: null, createdAt: now - hour },
  ], now);
  assert.deepEqual(picked.map((entry) => entry.jid), ["quiet-2-days"]);
});
