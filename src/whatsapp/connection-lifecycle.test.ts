import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import { waitForConnectionClose } from "./connection-lifecycle";

test("keeps the WhatsApp socket open after pairing and waits for a close event", async () => {
  const events = new EventEmitter();
  const closed = waitForConnectionClose((listener) => {
    events.on("connection.update", (update: { connection?: string }) => listener(update.connection));
  });
  let settled = false;
  void closed.then(() => { settled = true; });

  events.emit("connection.update", { connection: "open" });
  await Promise.resolve();
  assert.equal(settled, false, "an open connection must keep the worker socket alive");

  events.emit("connection.update", { connection: "close" });
  await closed;
  assert.equal(settled, true, "a close event must let the reconnect loop continue");
});
