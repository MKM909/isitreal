import assert from "node:assert/strict";
import test from "node:test";

import { currentContacts, planContactRestore, type ContactChange } from "./contact-history";

const CUT = 1_000;
const placeholder = (name: string) => /^Is It Real user \d{4}$/.test(name);
const change = (jid: string, at: number, version: number, fullName?: string): ContactChange =>
  ({ jid, at, version, removed: !fullName, action: fullName ? { fullName } : undefined });

test("a contact Ava renamed gets its earlier name back", () => {
  const changes = [change("1@s.whatsapp.net", 100, 5, "Mummy Chioma"), change("1@s.whatsapp.net", 1_500, 9, "Is It Real user 0001")];
  const plan = planContactRestore(changes, ["1@s.whatsapp.net"], CUT, 5, placeholder);
  assert.deepEqual(plan.restore.map((item) => item.action.fullName), ["Mummy Chioma"]);
  assert.deepEqual(plan.remove, []);
});

test("a contact Ava created under a placeholder is removed; one with a real name is kept", () => {
  const changes = [change("0@s.whatsapp.net", 50, 5, "Old friend"), change("2@s.whatsapp.net", 1_500, 9, "Is It Real user 0002"), change("3@s.whatsapp.net", 1_600, 10, "Bola Ade")];
  const plan = planContactRestore(changes, ["2@s.whatsapp.net", "3@s.whatsapp.net"], CUT, 5, placeholder);
  assert.deepEqual(plan.remove, ["2@s.whatsapp.net"]);
  assert.equal(plan.keep, 1);
});

test("when the snapshot is newer than Ava's edits, she doesn't guess", () => {
  const changes = [change("4@s.whatsapp.net", 1_500, 20, "Is It Real user 0004")];
  const plan = planContactRestore(changes, ["4@s.whatsapp.net"], CUT, 20, placeholder);
  assert.equal(plan.unknown, 1);
  assert.deepEqual(plan.remove, []);
});

test("a LID-indexed earlier entry still matches the phone-number contact by user digits only when equal", () => {
  const changes = [change("5@s.whatsapp.net", 100, 3, "Uncle Tayo"), change("5@s.whatsapp.net", 1_200, 8, "Tayo")];
  const plan = planContactRestore(changes, ["5@s.whatsapp.net"], CUT, 3, placeholder);
  assert.deepEqual(plan.restore.map((item) => item.action.fullName), ["Uncle Tayo"]);
});

test("the current address book follows each contact's latest change", () => {
  const book = currentContacts([change("1@s.whatsapp.net", 1, 1, "A"), change("2@s.whatsapp.net", 1, 1, "B"), change("2@s.whatsapp.net", 2, 2)]);
  assert.deepEqual([...book], ["1"]);
});
