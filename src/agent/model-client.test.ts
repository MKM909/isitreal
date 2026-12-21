import assert from "node:assert/strict";
import test from "node:test";

import type { ModelJsonRequest } from "./model";
import { HedgedModelGateway, LimitedModelGateway, ModelRequestGate } from "./model-client";

const request: ModelJsonRequest = { purpose: "whatsapp_chat", systemPrompt: "s", userPrompt: "u" };

test("uses the backup immediately when the preferred model fails", async () => {
  const gateway = new HedgedModelGateway(
    { generateJson: async () => { throw new Error("provider down"); }, generateText: async () => { throw new Error("provider down"); } },
    { generateJson: async () => ({ ok: true }), generateText: async () => "backup reply" },
    { hedgeDelayMs: 50 },
  );

  assert.equal(await gateway.generateText(request), "backup reply");
});

test("starts a backup for a slow provider and cancels the slower request after success", async () => {
  let primaryAborted = false;
  const gateway = new HedgedModelGateway(
    {
      generateJson: async () => ({}),
      generateText: async (input) => new Promise<string>((_resolve, reject) => {
        input.signal?.addEventListener("abort", () => { primaryAborted = true; reject(input.signal?.reason); }, { once: true });
      }),
    },
    { generateJson: async () => ({}), generateText: async () => "quick backup" },
    { hedgeDelayMs: 5 },
  );

  assert.equal(await gateway.generateText(request), "quick backup");
  assert.equal(primaryAborted, true);
});

test("does not start the backup when the preferred model answers within the hedge delay", async () => {
  let backupCalls = 0;
  const gateway = new HedgedModelGateway(
    { generateJson: async () => ({}), generateText: async () => "primary reply" },
    { generateJson: async () => ({}), generateText: async () => { backupCalls += 1; return "backup reply"; } },
    { hedgeDelayMs: 30 },
  );

  assert.equal(await gateway.generateText(request), "primary reply");
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(backupCalls, 0);
});

test("serves 50 chats while keeping each provider at its configured concurrency limit", async () => {
  const gate = new ModelRequestGate(8);
  let active = 0;
  let peak = 0;
  const limited = new LimitedModelGateway({
    generateJson: async () => ({}),
    generateText: async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active -= 1;
      return "done";
    },
  }, gate);

  const replies = await Promise.all(Array.from({ length: 50 }, () => limited.generateText(request)));
  assert.equal(replies.length, 50);
  assert.ok(replies.every((reply) => reply === "done"));
  assert.equal(peak, 8);
  assert.equal(gate.active, 0);
  assert.equal(gate.waiting, 0);
});

test("cancels a model request waiting behind the provider concurrency limit", async () => {
  const gate = new ModelRequestGate(1);
  let unblock!: () => void;
  const blocker = gate.run(undefined, () => new Promise<void>((resolve) => { unblock = resolve; }));
  await new Promise((resolve) => setImmediate(resolve));
  const controller = new AbortController();
  const cancelled = gate.run(controller.signal, async () => "should not run");
  controller.abort(new Error("cancelled by user"));

  await assert.rejects(cancelled, /cancelled by user/);
  unblock();
  await blocker;
  assert.equal(gate.active, 0);
  assert.equal(gate.waiting, 0);
});
