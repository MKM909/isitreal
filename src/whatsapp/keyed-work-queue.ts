/** Serializes work inside each chat while letting independent chats run at the same time. */
export class KeyedWorkQueue {
  private readonly tails = new Map<string, Promise<void>>();
  private pendingCount = 0;
  private activeCount = 0;
  private readonly waitingForSlot: Array<() => void> = [];

  constructor(private readonly maxPending: number, private readonly maxConcurrent = Number.POSITIVE_INFINITY) {
    if (!Number.isInteger(maxPending) || maxPending < 1) throw new Error("maxPending must be a positive integer.");
    if (maxConcurrent !== Number.POSITIVE_INFINITY && (!Number.isInteger(maxConcurrent) || maxConcurrent < 1)) {
      throw new Error("maxConcurrent must be a positive integer.");
    }
  }

  get pending(): number { return this.pendingCount; }
  get active(): number { return this.activeCount; }
  has(key: string): boolean { return this.tails.has(key); }

  enqueue<T>(key: string, task: () => Promise<T> | T):
    | { accepted: true; done: Promise<T> }
    | { accepted: false; done: null } {
    if (this.pendingCount >= this.maxPending) return { accepted: false, done: null };

    this.pendingCount += 1;
    const done = (this.tails.get(key) ?? Promise.resolve()).then(async () => {
      if (this.activeCount >= this.maxConcurrent) {
        await new Promise<void>((resolve) => this.waitingForSlot.push(resolve));
      }
      this.activeCount += 1;
      try {
        return await task();
      } finally {
        this.activeCount = Math.max(0, this.activeCount - 1);
        this.waitingForSlot.shift()?.();
      }
    });
    let tail: Promise<void>;
    tail = done.then(() => undefined, () => undefined).finally(() => {
      this.pendingCount = Math.max(0, this.pendingCount - 1);
      if (this.tails.get(key) === tail) this.tails.delete(key);
    });
    this.tails.set(key, tail);
    return { accepted: true, done };
  }
}
