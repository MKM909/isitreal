import assert from "node:assert/strict";
import test from "node:test";

import {
  DmActivityLedger,
  DM_ACTIVITY_RETENTION_MS,
  UNATTENDED_DM_SCAN_INTERVAL_MS,
  dmActivityMessageKey,
  planUnattendedDmRecovery,
  type DmActivityStore,
} from "./dm-activity";

class MemoryStore implements DmActivityStore {
  readonly values = new Map<string, unknown>();

  async readMany(keys: string[]): Promise<Map<string, unknown>> {
    return new Map(keys.flatMap((key) => this.values.has(key) ? [[key, this.values.get(key)] as const] : []));
  }

  async writeMany(entries: Array<[string, unknown]>): Promise<void> {
    for (const [key, value] of entries) {
      if (value == null) this.values.delete(key);
      else this.values.set(key, value);
    }
  }

  async keysWithPrefix(prefix: string): Promise<string[]> {
    return [...this.values.keys()].filter((key) => key.startsWith(prefix));
  }
}

const jid = "2348000000000@s.whatsapp.net";
const msg = (id: string) => ({ key: { id }, message: { conversation: id } });

test("keeps the latest ten DM messages in order and uses their activity time", async () => {
  const store = new MemoryStore();
  const ledger = new DmActivityLedger<ReturnType<typeof msg>>(store);
  for (let index = 0; index < 12; index += 1) {
    await ledger.recordInbound(jid, `m${index}`, msg(`m${index}`), 1_000 + index);
  }

  const active = await ledger.listActive(2_000);
  assert.equal(active.length, 1);
  assert.deepEqual(active[0]?.messages.map((entry) => entry.id), ["m2", "m3", "m4", "m5", "m6", "m7", "m8", "m9", "m10", "m11"]);
  assert.equal(active[0]?.lastActivityAt, 1_011);
});

test("keeps an older unanswered message recoverable after many later handled turns", async () => {
  const store = new MemoryStore();
  const ledger = new DmActivityLedger<ReturnType<typeof msg>>(store);
  await ledger.recordInbound(jid, "missed-first", msg("missed-first"), 1_000);
  for (let index = 0; index < 40; index += 1) {
    const id = `answered-${index}`;
    await ledger.recordInbound(jid, id, msg(id), 2_000 + index * 2);
    await ledger.recordOutbound(jid, `reply-${index}`, id, 2_001 + index * 2);
    await ledger.markHandled(jid, id);
  }

  const active = await ledger.listActive(10_000);
  assert.deepEqual(active[0]?.unattended.map((entry) => entry.id), ["missed-first"]);
  assert.equal(active[0]?.messages.length, 10);
});

test("marks only inbound messages with no completed handling or later quoted reply as unattended", async () => {
  const store = new MemoryStore();
  const ledger = new DmActivityLedger<ReturnType<typeof msg>>(store);
  await ledger.recordInbound(jid, "answered", msg("answered"), 1_000);
  await ledger.recordOutbound(jid, "reply-1", "answered", 1_100);
  await ledger.recordInbound(jid, "handled", msg("handled"), 1_200);
  await ledger.markHandled(jid, "handled");
  await ledger.recordInbound(jid, "missed-1", msg("missed-1"), 1_300);
  await ledger.recordInbound(jid, "missed-2", msg("missed-2"), 1_400);

  const active = await ledger.listActive(2_000);
  assert.deepEqual(active[0]?.unattended.map((entry) => entry.id), ["missed-1", "missed-2"]);
});

test("deduplicates repeated upserts without losing the original message or handled state", async () => {
  const store = new MemoryStore();
  const ledger = new DmActivityLedger<ReturnType<typeof msg>>(store);
  await ledger.recordInbound(jid, "same", msg("original"), 1_000);
  await ledger.markHandled(jid, "same");
  await ledger.recordInbound(jid, "same", msg("duplicate"), 1_500);

  const active = await ledger.listActive(2_000);
  assert.equal(active[0]?.messages[0]?.message?.message.conversation, "original");
  assert.equal(active[0]?.messages[0]?.handled, true);
  assert.deepEqual(active[0]?.unattended, []);
});

test("concurrent messages in one DM are serialized without overwriting each other", async () => {
  const store = new MemoryStore();
  const ledger = new DmActivityLedger<ReturnType<typeof msg>>(store);

  await Promise.all([
    ledger.recordInbound(jid, "one", msg("one"), 1_000),
    ledger.recordInbound(jid, "two", msg("two"), 1_001),
    ledger.recordInbound(jid, "three", msg("three"), 1_002),
  ]);

  const active = await ledger.listActive(2_000);
  assert.deepEqual(active[0]?.messages.map((entry) => entry.id), ["one", "two", "three"]);
  assert.deepEqual(active[0]?.unattended.map((entry) => entry.id), ["one", "two", "three"]);
});

test("only considers activity from the past week and deletes expired chat records", async () => {
  const store = new MemoryStore();
  const ledger = new DmActivityLedger<ReturnType<typeof msg>>(store);
  const now = 10 * DM_ACTIVITY_RETENTION_MS;
  await ledger.recordInbound(jid, "old", msg("old"), now - DM_ACTIVITY_RETENTION_MS - 1);
  await ledger.recordInbound("2348111111111@s.whatsapp.net", "recent", msg("recent"), now - 1);

  const active = await ledger.listActive(now);
  assert.deepEqual(active.map((entry) => entry.jid), ["2348111111111@s.whatsapp.net"]);
  assert.equal(await store.keysWithPrefix("dm-activity-").then((keys) => keys.length), 1);
});

test("uses a separate fifteen-minute unattended DM scan cadence", () => {
  assert.equal(UNATTENDED_DM_SCAN_INTERVAL_MS, 15 * 60_000);
});

test("forgetting a chat removes every retained inbound message from the activity ledger", async () => {
  const store = new MemoryStore();
  const ledger = new DmActivityLedger<ReturnType<typeof msg>>(store);
  await ledger.recordInbound(jid, "private-message", msg("private-message"), 1_000);
  await ledger.recordOutbound(jid, "reply", "private-message", 1_100);

  await ledger.forgetChat(jid);

  assert.deepEqual(await ledger.listActive(2_000), []);
  assert.equal((await store.keysWithPrefix("dm-activity-")).length, 0);
});

test("does not restore an old replayed DM after the person forgets the chat", async () => {
  const store = new MemoryStore();
  const ledger = new DmActivityLedger<ReturnType<typeof msg>>(store);
  await ledger.recordInbound(jid, "before-forget", msg("before-forget"), 1_000);

  await ledger.forgetChat(jid, 2_000);
  await ledger.recordInbound(jid, "before-forget", msg("replayed old message"), 1_000);
  await ledger.recordInbound(jid, "after-forget", msg("new message"), 2_100);

  const active = await ledger.listActive(3_000);
  assert.deepEqual(active[0]?.unattended.map((entry) => entry.id), ["after-forget"]);
});

test("recovery plans retain multiple DMs, skip already pending messages, and preserve arrival order", async () => {
  const store = new MemoryStore();
  const ledger = new DmActivityLedger<ReturnType<typeof msg>>(store);
  const otherJid = "2348222222222@s.whatsapp.net";
  await ledger.recordInbound(jid, "late", msg("late"), 2_000);
  await ledger.recordInbound(otherJid, "early", msg("early"), 1_000);
  await ledger.recordInbound(jid, "already-pending", msg("already-pending"), 3_000);
  const active = await ledger.listActive(4_000);

  const plan = planUnattendedDmRecovery(active, new Set([dmActivityMessageKey(jid, "already-pending")]));

  assert.deepEqual(plan.map((entry) => [entry.jid, entry.id]), [[otherJid, "early"], [jid, "late"]]);
  assert.deepEqual(plan.map((entry) => entry.message.message.conversation), ["early", "late"]);
});
