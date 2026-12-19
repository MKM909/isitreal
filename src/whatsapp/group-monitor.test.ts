import assert from "node:assert/strict";
import test from "node:test";

import { formatGroupLinkWarning, IntervalScanQueue, isAdminParticipant, LinkVerdictCache, parseGroupCommand } from "./group-monitor";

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
