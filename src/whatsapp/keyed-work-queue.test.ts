import assert from "node:assert/strict";
import test from "node:test";

import { KeyedWorkQueue } from "./keyed-work-queue";

test("keeps messages in arrival order within a chat while allowing other chats to run", async () => {
  const queue = new KeyedWorkQueue(10);
  const releaseFirst = deferred();
  const started: string[] = [];

  const first = queue.enqueue("group", async () => {
    started.push("group:first:start");
    await releaseFirst.promise;
    started.push("group:first:end");
  });
  const second = queue.enqueue("group", async () => { started.push("group:second"); });
  const otherChat = queue.enqueue("dm", async () => { started.push("dm"); });

  assert.equal(first.accepted, true);
  assert.equal(second.accepted, true);
  assert.equal(otherChat.accepted, true);
  await otherChat.done;
  await Promise.resolve();
  assert.deepEqual(started, ["group:first:start", "dm"]);

  releaseFirst.resolve();
  await Promise.all([first.done, second.done]);
  assert.deepEqual(started, ["group:first:start", "dm", "group:first:end", "group:second"]);
  assert.equal(queue.pending, 0);
  assert.equal(queue.has("group"), false);
});

test("bounds queued work and keeps the lane usable after a rejected task", async () => {
  const queue = new KeyedWorkQueue(2);
  const gate = deferred();
  const first = queue.enqueue("busy", () => gate.promise);
  const second = queue.enqueue("busy", async () => undefined);
  const rejected = queue.enqueue("other", async () => undefined);

  assert.equal(first.accepted, true);
  assert.equal(second.accepted, true);
  assert.equal(rejected.accepted, false);
  assert.equal(queue.pending, 2);

  gate.resolve();
  await Promise.all([first.done, second.done]);
  const after = queue.enqueue("busy", async () => { throw new Error("synthetic failure"); });
  const recovery = queue.enqueue("busy", async () => "recovered");
  assert.equal(after.accepted, true);
  assert.equal(recovery.accepted, true);
  await assert.rejects(after.done, /synthetic failure/);
  assert.equal(await recovery.done, "recovered");
  await Promise.resolve();
  assert.equal(queue.pending, 0);
});

test("handles a burst across many chats without overlapping work inside any chat", async () => {
  const queue = new KeyedWorkQueue(500);
  const active = new Map<string, number>();
  const maxActive = new Map<string, number>();
  let globalActive = 0;
  let maxGlobalActive = 0;
  let completed = 0;

  const jobs = Array.from({ length: 240 }, (_, index) => {
    const chat = `chat-${index % 24}`;
    return queue.enqueue(chat, async () => {
      const inChat = (active.get(chat) ?? 0) + 1;
      active.set(chat, inChat);
      maxActive.set(chat, Math.max(maxActive.get(chat) ?? 0, inChat));
      globalActive += 1;
      maxGlobalActive = Math.max(maxGlobalActive, globalActive);
      await Promise.resolve();
      globalActive -= 1;
      active.set(chat, (active.get(chat) ?? 1) - 1);
      completed += 1;
    });
  });

  assert.ok(jobs.every((job) => job.accepted));
  await Promise.all(jobs.map((job) => job.done));
  assert.equal(completed, 240);
  assert.ok([...maxActive.values()].every((count) => count === 1));
  assert.ok(maxGlobalActive > 1, "different chats should make progress concurrently");
  assert.equal(queue.pending, 0);
});

test("limits simultaneous chats while preserving accepted work and per-chat order", async () => {
  const queue = new KeyedWorkQueue(100, 3);
  const releases: Array<ReturnType<typeof deferred<void>>> = [];
  let active = 0;
  let peak = 0;
  let completed = 0;
  const jobs = Array.from({ length: 30 }, (_, index) => queue.enqueue(`chat-${index}`, async () => {
    active += 1;
    peak = Math.max(peak, active);
    const gate = deferred();
    releases.push(gate);
    await gate.promise;
    active -= 1;
    completed += 1;
  }));

  assert.ok(jobs.every((job) => job.accepted));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(peak, 3);
  while (completed < jobs.length) {
    for (const release of releases.splice(0)) release.resolve(undefined);
    await new Promise((resolve) => setImmediate(resolve));
  }
  await Promise.all(jobs.map((job) => job.done));
  assert.equal(completed, 30);
  assert.equal(peak, 3);
  assert.equal(queue.pending, 0);
});

test("accepts and runs 50 simultaneous DM lanes without dropping a chat", async () => {
  const queue = new KeyedWorkQueue(500, 50);
  const release = deferred();
  let active = 0;
  let peak = 0;
  const completed: string[] = [];
  const jobs = Array.from({ length: 50 }, (_, index) => {
    const jid = `new-number-${String(index).padStart(2, "0")}@s.whatsapp.net`;
    return queue.enqueue(jid, async () => {
      active += 1;
      peak = Math.max(peak, active);
      await release.promise;
      active -= 1;
      completed.push(jid);
    });
  });

  assert.ok(jobs.every((job) => job.accepted));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(peak, 50);
  assert.equal(queue.pending, 50);
  release.resolve();
  await Promise.all(jobs.map((job) => job.done));
  assert.equal(completed.length, 50);
  assert.equal(new Set(completed).size, 50);
  assert.equal(queue.pending, 0);
});

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((accept) => { resolve = accept; });
  return { promise, resolve };
}
