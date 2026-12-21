import assert from "node:assert/strict";
import test from "node:test";

import { ActiveConversationTurns } from "./conversation-turns";

test("a newer message cancels only the unfinished turn in its own chat", () => {
  const turns = new ActiveConversationTurns();
  const controllers = Array.from({ length: 50 }, (_, index) => {
    const chatId = `chat-${index}`;
    return turns.begin(chatId, turns.reserve(chatId), { inboxKey: `inbox-${index}`, messageId: `message-${index}` });
  });

  turns.reserve("chat-17");

  assert.equal(controllers[17]!.signal.aborted, true);
  assert.equal(controllers[16]!.signal.aborted, false);
  assert.equal(controllers[18]!.signal.aborted, false);
  assert.deepEqual(turns.takeSuperseded("chat-17"), [{ inboxKey: "inbox-17", messageId: "message-17" }]);
  assert.deepEqual(turns.takeSuperseded("chat-17"), []);
});

test("superseded inbox messages stay pending until a later conversation turn covers them", () => {
  const turns = new ActiveConversationTurns();
  const first = turns.begin("chat", turns.reserve("chat"), { inboxKey: "first", messageId: "m1" });
  turns.reserve("chat");
  const second = turns.begin("chat", turns.reserve("chat"), { inboxKey: "second", messageId: "m2" });
  turns.reserve("chat");

  assert.equal(first.signal.aborted, true);
  assert.equal(second.signal.aborted, true);
  const covered = turns.takeSuperseded("chat");
  assert.deepEqual(covered, [
    { inboxKey: "first", messageId: "m1" },
    { inboxKey: "second", messageId: "m2" },
  ]);
  turns.restoreSuperseded("chat", covered);
  assert.deepEqual(turns.takeSuperseded("chat"), covered);
});

test("a message arriving during preprocessing invalidates the older turn before it reaches the model", () => {
  const turns = new ActiveConversationTurns();
  const olderGeneration = turns.reserve("chat");
  const newerGeneration = turns.reserve("chat");

  const stale = turns.begin("chat", olderGeneration, { inboxKey: "older", messageId: "m1" });
  const current = turns.begin("chat", newerGeneration, { inboxKey: "newer", messageId: "m2" });

  assert.equal(stale.signal.aborted, true);
  assert.equal(current.signal.aborted, false);
});

test("texts from cancelled replies are carried into the next one, once", () => {
  const turns = new ActiveConversationTurns();
  turns.holdUnanswered("a@s.whatsapp.net", ["www.gifmi.site"]);
  turns.holdUnanswered("a@s.whatsapp.net", ["  ", "and this one"]);
  assert.deepEqual(turns.takeUnanswered("a@s.whatsapp.net"), ["www.gifmi.site", "and this one"]);
  assert.deepEqual(turns.takeUnanswered("a@s.whatsapp.net"), []);
});

test("a late message can start its own turn once nothing newer is in hand", () => {
  const turns = new ActiveConversationTurns();
  const older = turns.reserve("a");
  const newer = turns.reserve("a");
  assert.equal(turns.begin("a", older).signal.aborted, true);
  assert.equal(turns.isBusy("a"), true);
  const controller = turns.begin("a", newer);
  turns.finish("a", controller);
  turns.releaseReservation("a", newer);
  assert.equal(turns.isBusy("a"), false);
  const late = turns.restart("a");
  assert.equal(late.signal.aborted, false);
  turns.finish("a", late);
  assert.equal(turns.isBusy("a"), false);
});
