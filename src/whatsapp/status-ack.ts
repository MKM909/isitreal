import type { EventEmitter } from "node:events";

const MESSAGE_ACK_EVENT = "CB:ack,class:message";

export class StatusAckError extends Error {
  constructor(readonly outcome: "rejected" | "unknown", message: string, readonly code?: string) {
    super(message);
    this.name = "StatusAckError";
  }
}

export interface StatusAckWaiter {
  promise: Promise<void>;
  cancel(): void;
}

/** Waits for WhatsApp's server acknowledgement for the exact message stanza we sent. */
export function createStatusAckWaiter(ws: EventEmitter, messageId: string, timeoutMs = 15_000): StatusAckWaiter {
  let settled = false;
  let rejectWaiter: ((error: Error) => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAck: ((node: unknown) => void) | undefined;

  const promise = new Promise<void>((resolve, reject) => {
    rejectWaiter = reject;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (onAck) ws.off(MESSAGE_ACK_EVENT, onAck);
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    onAck = (node) => {
      if (!isRecord(node) || !isRecord(node.attrs) || node.attrs.id !== messageId) return;
      finish(node.attrs.error
        ? new StatusAckError("rejected", `WhatsApp rejected the Status message (error ${String(node.attrs.error)}).`, String(node.attrs.error))
        : undefined);
    };
    ws.on(MESSAGE_ACK_EVENT, onAck);
    timer = setTimeout(() => finish(new StatusAckError("unknown", "WhatsApp did not confirm the Status message in time.")), timeoutMs);
    timer.unref?.();
  });

  // The caller may fail to write the stanza before awaiting the acknowledgement promise.
  void promise.catch(() => undefined);
  return {
    promise,
    cancel: () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (onAck) ws.off(MESSAGE_ACK_EVENT, onAck);
      rejectWaiter?.(new StatusAckError("unknown", "The Status send ended before WhatsApp confirmed it."));
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
