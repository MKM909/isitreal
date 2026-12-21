import assert from "node:assert/strict";
import test from "node:test";

import { ActiveDmInboxWork, DurableDmInbox, type DmInboxStore } from "./dm-inbox";

class MemoryStore implements DmInboxStore {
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

const message = (id: string) => ({ key: { id }, message: { conversation: `message ${id}` } });

test("stores every unfinished message separately, even when they share a chat", async () => {
  const store = new MemoryStore();
  const inbox = new DurableDmInbox<ReturnType<typeof message>>(store);

  await inbox.save("2341@s.whatsapp.net", "m1", message("m1"), 100);
  await inbox.save("2341@s.whatsapp.net", "m2", message("m2"), 200);

  const pending = await inbox.listDue(1_000);
  assert.deepEqual(pending.map((entry) => entry.id), ["m1", "m2"]);
  assert.deepEqual(pending.map((entry) => entry.stored.message.conversation), ["message m1", "message m2"]);
});

test("completing one message does not clear another message from the same chat", async () => {
  const store = new MemoryStore();
  const inbox = new DurableDmInbox<ReturnType<typeof message>>(store);
  const first = await inbox.save("2341@s.whatsapp.net", "m1", message("m1"), 100);
  await inbox.save("2341@s.whatsapp.net", "m2", message("m2"), 200);

  await inbox.complete(first!.key);

  assert.deepEqual((await inbox.listDue(1_000)).map((entry) => entry.id), ["m2"]);
});

test("backs off failed work so the regular scan does not retry it every tick", async () => {
  const store = new MemoryStore();
  const inbox = new DurableDmInbox<ReturnType<typeof message>>(store, 30_000);
  const item = await inbox.save("2341@s.whatsapp.net", "m1", message("m1"), 100);

  await inbox.noteAttempt(item!.key, 10_000);

  assert.equal((await inbox.listDue(39_999)).length, 0);
  assert.equal((await inbox.listDue(40_000)).length, 1);
});

test("lists a chat's pending messages even while their retry backoff is active", async () => {
  const store = new MemoryStore();
  const inbox = new DurableDmInbox<ReturnType<typeof message>>(store);
  const item = await inbox.save("2341@s.whatsapp.net", "m1", message("m1"), 100);
  await inbox.noteAttempt(item!.key, 10_000);

  const pending = await inbox.listPending();

  assert.equal(pending.some((entry) => entry.jid === "2341@s.whatsapp.net" && entry.id === "m1"), true);
  assert.equal((await inbox.listDue(20_000)).length, 0);
});

test("migrates a legacy one-message-per-chat pending record into a per-message record", async () => {
  const store = new MemoryStore();
  store.values.set("pending-2341@s.whatsapp.net", { id: "old1", at: 500, stored: message("old1") });
  const inbox = new DurableDmInbox<ReturnType<typeof message>>(store);

  const pending = await inbox.listDue(1_000);

  assert.equal(pending.length, 1);
  assert.equal(pending[0]?.jid, "2341@s.whatsapp.net");
  assert.equal(pending[0]?.id, "old1");
  assert.equal(store.values.has("pending-2341@s.whatsapp.net"), false);
  assert.equal(store.values.has(pending[0]!.key), true);
});

test("a duplicate delivery does not reset retry backoff or replace the original message", async () => {
  const store = new MemoryStore();
  const inbox = new DurableDmInbox<ReturnType<typeof message>>(store);
  const original = await inbox.save("2341@s.whatsapp.net", "m1", message("m1"), 100);
  await inbox.noteAttempt(original!.key, 10_000);
  await inbox.save("2341@s.whatsapp.net", "m1", message("duplicate"), 200);

  assert.equal((await inbox.listDue(39_999)).length, 0);
  assert.equal((await inbox.listDue(40_000))[0]?.stored.message.conversation, "message m1");
});

test("reschedules an in-flight failure without counting the same attempt twice", async () => {
  const store = new MemoryStore();
  const inbox = new DurableDmInbox<ReturnType<typeof message>>(store);
  const item = await inbox.save("2341@s.whatsapp.net", "m1", message("m1"), 100);

  await inbox.noteAttempt(item!.key, 10_000);
  await inbox.reschedule(item!.key, 50_000);

  assert.equal((await inbox.listDue(79_999)).length, 0);
  const due = await inbox.listDue(80_000);
  assert.equal(due.length, 1);
  assert.equal(due[0]?.attempts, 1);
});

test("forgetting a chat deletes all current and legacy pending records for that chat", async () => {
  const store = new MemoryStore();
  const inbox = new DurableDmInbox<ReturnType<typeof message>>(store);
  await inbox.save("2341@s.whatsapp.net", "m1", message("m1"), 100);
  await inbox.save("2341@s.whatsapp.net", "m2", message("m2"), 200);
  store.values.set("pending-2341@s.whatsapp.net", { id: "legacy", at: 50, stored: message("legacy") });
  await inbox.listPending(); // migrate the legacy record too

  await inbox.forgetChat("2341@s.whatsapp.net");

  assert.deepEqual(await inbox.listPending(), []);
  assert.equal((await store.keysWithPrefix("pending-dm-")).length, 0);
  assert.equal(store.values.has("pending-2341@s.whatsapp.net"), false);
});

test("an in-flight inbox write cannot bring a forgotten message back", async () => {
  const store = new MemoryStore();
  const write = store.writeMany.bind(store);
  let finishWrite: (() => void) | undefined;
  let startedWrite: (() => void) | undefined;
  const started = new Promise<void>((resolve) => { startedWrite = resolve; });
  const blocked = new Promise<void>((resolve) => { finishWrite = resolve; });
  store.writeMany = async (entries) => {
    if (entries.some(([key, value]) => key.startsWith("pending-dm-") && value !== null)) {
      startedWrite?.();
      await blocked;
    }
    await write(entries);
  };
  const inbox = new DurableDmInbox<ReturnType<typeof message>>(store);
  const saving = inbox.save("2341@s.whatsapp.net", "m1", message("m1"), 100);
  await started;

  const forgetting = inbox.forgetChat("2341@s.whatsapp.net", 200);
  finishWrite?.();
  await forgetting;

  assert.equal(await saving, null);
  assert.deepEqual(await inbox.listPending(), []);
});

test("admits one worker for the same persisted message while allowing different message IDs", () => {
  const active = new ActiveDmInboxWork();

  assert.equal(active.claim("pending-m1"), true);
  assert.equal(active.claim("pending-m1"), false);
  assert.equal(active.claim("pending-m2"), true);
  active.release("pending-m1");
  assert.equal(active.claim("pending-m1"), true);
});

test("detects another durable item for a chat while excluding a synthetic fallback item", async () => {
  const store = new MemoryStore();
  const inbox = new DurableDmInbox<ReturnType<typeof message>>(store);
  await inbox.save("2341@s.whatsapp.net", "real-message", message("real-message"), 100);
  await inbox.save("2341@s.whatsapp.net", "catchup-old", message("catchup-old"), 200);

  assert.equal(await inbox.hasPendingForChat("2341@s.whatsapp.net"), true);
  assert.equal(await inbox.hasPendingForChat("2341@s.whatsapp.net", "catchup-old"), true);
  await inbox.complete(inboxKeyForTest("2341@s.whatsapp.net", "real-message"));
  assert.equal(await inbox.hasPendingForChat("2341@s.whatsapp.net", "catchup-old"), false);
});

function inboxKeyForTest(jid: string, id: string): string {
  return `pending-dm-${encodeURIComponent(jid)}--${encodeURIComponent(id)}`;
}
