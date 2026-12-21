import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import { createStatusAckWaiter, StatusAckError } from "./status-ack";

test("waits for the matching WhatsApp message acknowledgement", async () => {
  const socket = new EventEmitter();
  const waiter = createStatusAckWaiter(socket, "status-123", 100);
  socket.emit("CB:ack,class:message", { attrs: { id: "unrelated", from: "server" } });
  socket.emit("CB:ack,class:message", { attrs: { id: "status-123", from: "server" } });
  await waiter.promise;
});

test("reports an explicit WhatsApp rejection separately from an unknown timeout", async () => {
  const rejected = new EventEmitter();
  const rejectedWaiter = createStatusAckWaiter(rejected, "status-bad", 100);
  rejected.emit("CB:ack,class:message", { attrs: { id: "status-bad", error: "500" } });
  await assert.rejects(rejectedWaiter.promise, (error: unknown) => error instanceof StatusAckError && error.outcome === "rejected" && error.code === "500");

  const missing = new EventEmitter();
  const missingWaiter = createStatusAckWaiter(missing, "status-missing", 5);
  await assert.rejects(missingWaiter.promise, (error: unknown) => error instanceof StatusAckError && error.outcome === "unknown");
});

test("cancel removes the listener when a local send fails before an acknowledgement", async () => {
  const socket = new EventEmitter();
  const waiter = createStatusAckWaiter(socket, "status-cancel", 100);
  waiter.cancel();
  assert.equal(socket.listenerCount("CB:ack,class:message"), 0);
  await assert.rejects(waiter.promise, (error: unknown) => error instanceof StatusAckError && error.outcome === "unknown");
});
