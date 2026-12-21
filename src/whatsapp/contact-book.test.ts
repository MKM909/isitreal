import assert from "node:assert/strict";
import test from "node:test";

import { avaVcard, ContactBook, dueForIntro, dueForNudge, introMessage, MAX_NUDGES, needsSaving, nudgeMessage, type ContactBookStore } from "./contact-book";

const DAY = 86_400_000;
const PN = "2348012345678@s.whatsapp.net";
const LID = "98765@lid";
const none = () => false;

function memoryStore(): ContactBookStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async readMany(keys) { return new Map(keys.filter((key) => data.has(key)).map((key) => [key, JSON.parse(JSON.stringify(data.get(key)))])); },
    async writeMany(entries) { for (const [key, value] of entries) value == null ? data.delete(key) : data.set(key, value); },
    async keysWithPrefix(prefix) { return [...data.keys()].filter((key) => key.startsWith(prefix)); },
  };
}

test("someone who DMs her is saved by phone number with their name", () => {
  const book = new ContactBook();
  const record = book.noteDm([PN, LID], "Chioma Obi", 0)!;
  assert.equal(record.pn, PN);
  assert.equal(record.lid, LID);
  assert.equal(needsSaving(record, none, 0), true);
  book.update(record, { savedAt: 1, savedName: "Chioma Obi" });
  assert.equal(needsSaving(record, none, 2), false);
  // A new display name never renames a contact she already saved.
  book.noteDm([LID], "Chioma O.", 3);
  assert.equal(needsSaving(record, none, 3), false);
});

test("a LID-only sender is not saved until their phone number is known, then merged", () => {
  const book = new ContactBook();
  const first = book.noteDm([LID], "Tunde", 0)!;
  assert.equal(needsSaving(first, none, 0), false);
  const merged = book.noteDm([PN, LID], "Tunde", 1)!;
  assert.equal(merged.key, "2348012345678");
  assert.equal(book.all().length, 1);
  assert.equal(book.find(LID), merged);
});

test("a group member is saved and introduced only after vibing with her (3 direct talks in a week)", () => {
  const book = new ContactBook();
  let record = book.noteGroupTalk([PN], "Bola", "g@g.us", 0)!;
  book.noteGroupTalk([PN], "Bola", "g@g.us", 1_000);
  assert.equal(needsSaving(record, none, 1_000), false);
  assert.equal(dueForIntro(record, 1_000), false);
  record = book.noteGroupTalk([PN], "Bola", "g@g.us", 2_000)!;
  assert.equal(needsSaving(record, none, 2_000), true);
  assert.equal(dueForIntro(record, 2_000), true);
  book.update(record, { introAt: 2_000 });
  assert.equal(dueForIntro(record, 3_000), false);
  // Talks spread over more than a week don't count as vibing.
  const slow = book.noteGroupTalk(["111@s.whatsapp.net"], "Slow", "g@g.us", 0)!;
  book.noteGroupTalk(["111@s.whatsapp.net"], "Slow", "g@g.us", 4 * DAY);
  book.noteGroupTalk(["111@s.whatsapp.net"], "Slow", "g@g.us", 9 * DAY);
  assert.equal(dueForIntro(slow, 9 * DAY), false);
});

test("someone who already DMs her never gets the group intro", () => {
  const book = new ContactBook();
  book.noteDm([PN], "Ada", 0);
  for (const at of [1, 2, 3]) book.noteGroupTalk([PN], "Ada", "g@g.us", at);
  assert.equal(dueForIntro(book.find(PN)!, 4), false);
});

test("weekly save-my-number asks stop at a Status view or after the cap", () => {
  const book = new ContactBook();
  const record = book.noteDm([PN], "Ngozi", 0)!;
  assert.equal(dueForNudge(record, DAY / 2), false, "not in their first day");
  assert.equal(dueForNudge(record, 7 * DAY), true);
  book.update(record, { nudges: [7 * DAY] });
  assert.equal(dueForNudge(record, 10 * DAY), false, "only once a week");
  assert.equal(dueForNudge(record, 14 * DAY), true);
  book.update(record, { nudges: Array.from({ length: MAX_NUDGES }, (_, index) => index * 7 * DAY) });
  assert.equal(dueForNudge(record, 60 * DAY), false);
  const viewer = book.noteDm(["222@s.whatsapp.net", "333@lid"], "Viewer", 0)!;
  assert.equal(book.markViewedStatus("333@lid", DAY), true);
  assert.equal(dueForNudge(viewer, 30 * DAY), false);
});

test("not asked while they're mid-conversation", () => {
  const book = new ContactBook();
  const record = book.noteDm([PN], "Kemi", 0)!;
  book.noteDm([PN], "Kemi", 8 * DAY);
  assert.equal(dueForNudge(record, 8 * DAY + 60_000), false);
  assert.equal(dueForNudge(record, 8 * DAY + 3 * 60 * 60_000), true);
});

test("the book survives a restart, and a re-keyed record leaves no duplicate", async () => {
  const store = memoryStore();
  const book = new ContactBook(store);
  await book.load();
  book.noteDm([LID], "Tunde", 0);
  await book.flush();
  book.noteDm([PN, LID], "Tunde", 1);
  book.noteKnown("444@s.whatsapp.net", 5);
  await book.flush();
  const again = new ContactBook(store);
  await again.load();
  assert.equal(again.all().length, 2);
  assert.equal(again.find(LID)?.pn, PN);
  assert.equal(again.find("444@s.whatsapp.net")?.lastDmAt, 5);
});

test("messages are friendly and the vCard carries her WhatsApp number", () => {
  assert.match(nudgeMessage("Chioma Obi"), /^Hey Chioma 😊 Did you get a chance to save my number yet\?/);
  assert.match(introMessage("Bola", "Lekki Moms"), /It's Ava from Lekki Moms/);
  assert.match(avaVcard("2349000000000"), /waid=2349000000000:\+2349000000000/);
});

test("never saves over a contact already in her address book, or without a real name", () => {
  const book = new ContactBook();
  const known = book.noteDm([PN], "Chioma", 0)!;
  assert.equal(needsSaving(known, (pn) => pn === PN, 0), false);
  const nameless = book.noteDm(["555@s.whatsapp.net"], undefined, 0)!;
  assert.equal(needsSaving(nameless, none, 0), false);
  book.noteKnown("666@s.whatsapp.net", 0);
  assert.equal(needsSaving(book.find("666@s.whatsapp.net")!, none, 0), false);
});

test("a backfilled person gets their WhatsApp name from an old message, and can then be saved", () => {
  const book = new ContactBook();
  book.noteKnown(PN, 0);
  assert.equal(book.learnName([LID, PN], "Funke Adeyemi"), true);
  const record = book.find(LID)!;
  assert.equal(record.name, "Funke Adeyemi");
  assert.equal(needsSaving(record, none, 0), true);
  // A name she already knows isn't replaced, and strangers aren't added.
  assert.equal(book.learnName([PN], "Someone Else"), false);
  assert.equal(book.learnName(["777@s.whatsapp.net"], "Stranger"), false);
});
