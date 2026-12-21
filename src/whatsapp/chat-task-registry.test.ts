import assert from "node:assert/strict";
import test from "node:test";

import { ChatTaskRegistry } from "./chat-task-registry";

test("waits for outstanding file work linked to the forgotten chat or account", async () => {
  const registry = new ChatTaskRegistry();
  let finish: (() => void) | undefined;
  const task = new Promise<void>((resolve) => { finish = resolve; });
  registry.track(["whatsapp-id", "linked-account"], task);
  let deleted = false;

  const forgetting = registry.waitFor(["whatsapp-id"]).then(() => { deleted = true; });
  await Promise.resolve();
  assert.equal(deleted, false);

  finish?.();
  await forgetting;
  assert.equal(deleted, true);
  assert.equal(registry.has("linked-account"), false);
});

test("waits for a follow-up write started by work already in the forgotten chat", async () => {
  const registry = new ChatTaskRegistry();
  let finishInvestigation: (() => void) | undefined;
  let finishSave: (() => void) | undefined;
  const investigation = new Promise<void>((resolve) => { finishInvestigation = resolve; });
  const save = new Promise<void>((resolve) => { finishSave = resolve; });
  registry.track(["chat"], investigation);
  void investigation.then(() => registry.track(["chat"], save));

  let deletionStarted = false;
  const forgetting = registry.waitFor(["chat"]).then(() => { deletionStarted = true; });
  finishInvestigation?.();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(deletionStarted, false);

  finishSave?.();
  await forgetting;
  assert.equal(deletionStarted, true);
});
