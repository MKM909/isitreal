import type { BinaryNode } from "@whiskeysockets/baileys";

/**
 * WhatsApp stops sending an account new messages while something it already sent is unacknowledged,
 * and only starts again after dropping the connection (about every 50 minutes, "Stream Errored (ack)").
 * Baileys 6.7 leaves three gaps, all handled upstream in 7.x. This closes them:
 *
 * 1. Contacts' Status posts now also arrive as a <status> stanza, which 6.7 ignores completely.
 * 2. After a reconnect the backlog comes in batches, and 6.7 only ever asks for the first one.
 * 3. A message that still can't be decrypted after the last retry is dropped without an answer.
 */
export interface GuardedSocket {
  ws: {
    on(event: string, listener: (node: BinaryNode) => void): unknown;
    readonly isOpen?: boolean;
  };
  sendNode(node: BinaryNode): Promise<unknown>;
  sendMessageAck(node: BinaryNode): Promise<unknown>;
}

export interface RetryCounterCache {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T): void;
  del(key: string): void;
  flushAll(): void;
}

const OFFLINE_BATCH_SIZE = 100;
const OFFLINE_BATCH_QUIET_MS = 100;
const REMEMBERED_MESSAGES = 1_000;

export function createStanzaGuard(baseCache: RetryCounterCache, log: (line: string) => void = console.info) {
  const messages = new Map<string, BinaryNode>();
  let socket: GuardedSocket | undefined;
  let statusAcks = 0;
  let failedAcks = 0;

  const acknowledge = (node: BinaryNode): void => {
    if (!socket || socket.ws.isOpen === false) return;
    void Promise.resolve().then(() => socket!.sendMessageAck(node)).catch(() => {
      // A closed connection has nothing left to acknowledge; WhatsApp sends the item again.
      failedAcks += 1;
    });
  };

  return {
    /** Give this to Baileys. It clears a counter only when it gives up on a message, without telling WhatsApp. */
    retryCache: {
      get: <T>(key: string) => baseCache.get<T>(key),
      set: <T>(key: string, value: T) => baseCache.set(key, value),
      flushAll: () => baseCache.flushAll(),
      del: (key: string) => {
        baseCache.del(key);
        const id = key.split(":")[0]!;
        const node = messages.get(id);
        if (!node) return;
        messages.delete(id);
        log("Gave up on a WhatsApp message that could not be decrypted, and told WhatsApp so newer messages keep coming.");
        acknowledge(node);
      },
    } satisfies RetryCounterCache,

    attach(target: GuardedSocket): void {
      socket = target;
      let catchingUp = false;
      let received = 0;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const stop = () => { catchingUp = false; received = 0; clearTimeout(timer); };

      const requestBatch = () => {
        timer = undefined;
        if (!catchingUp || !received || target.ws.isOpen === false) return;
        const waiting = received;
        received = 0;
        void Promise.resolve().then(() => target.sendNode({
          tag: "ib", attrs: {}, content: [{ tag: "offline_batch", attrs: { count: String(OFFLINE_BATCH_SIZE) } }],
        })).catch(() => {
          // Without another request the rest of the backlog, and new messages, would never arrive.
          if (!catchingUp) return;
          received += waiting;
          clearTimeout(timer);
          timer = setTimeout(requestBatch, OFFLINE_BATCH_QUIET_MS * 10);
        });
      };

      target.ws.on("CB:status", (node) => { statusAcks += 1; acknowledge(node); });
      target.ws.on("CB:message", (node) => {
        const id = node.attrs?.id;
        if (!id) return;
        messages.delete(id);
        messages.set(id, node);
        if (messages.size > REMEMBERED_MESSAGES) messages.delete(messages.keys().next().value as string);
      });
      // Baileys itself asks for the first batch on this event.
      target.ws.on("CB:ib,,offline_preview", () => { stop(); catchingUp = true; });
      target.ws.on("CB:ib,,offline", stop);
      target.ws.on("close", stop);
      target.ws.on("frame", (node) => {
        if (!catchingUp || node?.attrs?.offline === undefined) return;
        received += 1;
        clearTimeout(timer);
        timer = setTimeout(requestBatch, OFFLINE_BATCH_QUIET_MS);
      });
    },

    /** Counts since the last call, for the half-hourly log line. */
    takeStats(): { statusAcks: number; failedAcks: number } {
      const stats = { statusAcks, failedAcks };
      statusAcks = 0;
      failedAcks = 0;
      return stats;
    },
  };
}
