import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import makeWASocket, { initAuthCreds, type BinaryNode } from "@whiskeysockets/baileys";
import pino from "pino";

import { createStanzaGuard, type GuardedSocket, type RetryCounterCache } from "./stanza-guard";

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function memoryCache(): RetryCounterCache {
  const values = new Map<string, unknown>();
  return { get: <T>(key: string) => values.get(key) as T | undefined, set: (key, value) => { values.set(key, value); }, del: (key) => { values.delete(key); }, flushAll: () => values.clear() };
}

function setup(failFirstBatch = false) {
  const ws = Object.assign(new EventEmitter(), { isOpen: true });
  const acks: BinaryNode[] = [];
  const sent: BinaryNode[] = [];
  let fail = failFirstBatch;
  const socket = {
    ws,
    sendMessageAck: async (node: BinaryNode) => { acks.push(node); },
    sendNode: async (node: BinaryNode) => { if (fail) { fail = false; throw new Error("not sent"); } sent.push(node); },
  } as unknown as GuardedSocket;
  const guard = createStanzaGuard(memoryCache(), () => undefined);
  guard.attach(socket);
  return { ws, acks, sent, guard };
}

const node = (tag: string, attrs: Record<string, string>): BinaryNode => ({ tag, attrs, content: undefined });

test("acknowledges a contact's Status post so WhatsApp keeps delivering messages", async () => {
  const { ws, acks, guard } = setup();
  const status = node("status", { id: "S1", from: "status@broadcast", participant: "1@lid" });
  ws.emit("CB:status", status);
  await settle();
  assert.deepEqual(acks, [status]);
  assert.deepEqual(guard.takeStats(), { statusAcks: 1, failedAcks: 0 });
  ws.isOpen = false;
  ws.emit("CB:status", status);
  await settle();
  assert.equal(acks.length, 1, "nothing is sent on a closed connection");
});

test("acknowledges a message once Baileys gives up on decrypting it, and not before", async () => {
  const { ws, acks, guard } = setup();
  const message = node("message", { id: "M1", from: "1@s.whatsapp.net" });
  ws.emit("CB:message", message);
  guard.retryCache.set("M1:undefined", 5);
  await settle();
  assert.equal(acks.length, 0);
  guard.retryCache.del("M1:undefined");
  guard.retryCache.del("M1:undefined");
  await settle();
  assert.deepEqual(acks, [message]);
  assert.equal(guard.retryCache.get("M1:undefined"), undefined);
});

test("keeps asking for the backlog in batches until WhatsApp says it is finished", async () => {
  const { ws, sent } = setup();
  ws.emit("frame", node("message", { id: "live" }));
  ws.emit("CB:ib,,offline_preview", node("ib", {}));
  for (let index = 0; index < 100; index += 1) ws.emit("frame", node("message", { id: `a${index}`, offline: "0" }));
  await settle(160);
  assert.equal(sent.length, 1);
  assert.deepEqual((sent[0]!.content as BinaryNode[])[0], { tag: "offline_batch", attrs: { count: "100" } });
  await settle(160);
  assert.equal(sent.length, 1, "no request without new items");
  ws.emit("frame", node("receipt", { id: "b", offline: "0" }));
  ws.emit("CB:ib,,offline", node("ib", {}));
  await settle(160);
  assert.equal(sent.length, 1, "stops at the end marker");
});

test("asks again when a backlog request could not be sent", async () => {
  const { ws, sent } = setup(true);
  ws.emit("CB:ib,,offline_preview", node("ib", {}));
  ws.emit("frame", node("message", { id: "a", offline: "0" }));
  await settle(1_300);
  assert.equal(sent.length, 1);
});

test("fits the installed Baileys: Status posts have no handler there and the needed calls exist", async () => {
  const socket = makeWASocket({
    auth: { creds: initAuthCreds(), keys: { get: async () => ({}), set: async () => undefined } },
    logger: pino({ level: "silent" }),
    waWebSocketUrl: "ws://127.0.0.1:9",
    // Baileys' own caches keep timers running, which would stop the test process from ending.
    msgRetryCounterCache: memoryCache(), callOfferCache: memoryCache(), placeholderResendCache: memoryCache(), userDevicesCache: memoryCache(),
  });
  socket.ev.on("connection.update", () => undefined);
  try {
    const ws = socket.ws as unknown as EventEmitter;
    assert.equal(ws.listenerCount("CB:status"), 0, "Baileys now handles Status posts itself: remove this guard");
    createStanzaGuard(memoryCache()).attach(socket as unknown as GuardedSocket);
    assert.equal(ws.listenerCount("CB:status"), 1);
    assert.equal(typeof socket.sendMessageAck, "function");
    assert.equal(typeof socket.sendNode, "function");
  } finally { socket.end(undefined); }
});
