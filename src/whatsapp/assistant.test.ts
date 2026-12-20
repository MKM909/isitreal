import assert from "node:assert/strict";
import test from "node:test";

import { asksForContactNumber, phoneNumbersIn } from "../agent/research";
import { decodeReminder, digestMessage, encodeReminder, lagosNow, nextReminderAt, parseReminder } from "./proactive";

const now = new Date("2026-12-20T13:00:00Z"); // Sunday 2pm in Lagos

test("reads a reminder in Lagos time, and refuses one in the past", () => {
  const reminder = parseReminder("2026-12-25 18:00 | none | pay NEPA", now);
  assert.ok(reminder && "at" in reminder);
  assert.equal(reminder.at.toISOString(), "2026-12-25T17:00:00.000Z");
  assert.equal(reminder.repeat, "none");
  assert.equal(reminder.text, "pay NEPA");
  const monthly = parseReminder("2027-01-25 09:00 | monthly | renew DSTV", now);
  assert.ok(monthly && "at" in monthly && monthly.repeat === "monthly");
  assert.equal(parseReminder("2026-12-19 09:00 | none | too late", now), null);
  assert.deepEqual(parseReminder("cancel | DSTV", now), { cancel: "DSTV" });
  assert.equal(parseReminder("none", now), null);
  assert.equal(lagosNow(now), "Sunday 2026-12-20 14:00");
});

test("repeating reminders book their next date, monthly keeping the day", () => {
  assert.equal(nextReminderAt(new Date("2026-12-20T08:00:00Z"), "daily", new Date("2026-12-20T08:01:00Z"))!.toISOString(), "2026-12-21T08:00:00.000Z");
  assert.equal(nextReminderAt(new Date("2027-01-31T08:00:00Z"), "monthly", new Date("2027-01-31T08:01:00Z"))!.toISOString(), "2027-02-28T08:00:00.000Z");
  assert.equal(nextReminderAt(new Date("2026-12-20T08:00:00Z"), "none"), null);
  const topic = encodeReminder("weekly", "call mum | Sunday");
  assert.deepEqual(decodeReminder(topic), { repeat: "weekly", text: "call mum / Sunday" });
  assert.equal(decodeReminder("ask if the bank blocked the card"), null);
});

test("spots requests for a customer care number and reads phone numbers", () => {
  assert.equal(asksForContactNumber("What is GTBank customer care number?"), true);
  assert.equal(asksForContactNumber("how do I call MTN"), true);
  assert.equal(asksForContactNumber("who is the CBN governor"), false);
  assert.deepEqual(phoneNumbersIn("Call 0700 482 6666 or +234 1 448 0000"), ["07004826666", "014480000"]);
});

test("the weekly digest lists the coming week's reminders", () => {
  const text = digestMessage([{ text: "pay NEPA", at: new Date("2026-12-25T17:00:00Z") }], 2)!;
  assert.match(text, /Fri 6pm: pay NEPA/);
  assert.match(text, /2 files/);
  assert.equal(digestMessage([], 3), null);
});
