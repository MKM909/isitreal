/** Serializes work inside each chat while letting independent chats run at the same time. */
export class KeyedWorkQueue {
  private readonly tails = new Map<string, Promise<void>>();
  private pendingCount = 0;

  constructor(private readonly maxPending: number) {
    if (!Number.isInteger(maxPending) || maxPending < 1) throw new Error("maxPending must be a positive integer.");
  }

  get pending(): number { return this.pendingCount; }
  has(key: string): boolean { return this.tails.has(key); }

  enqueue<T>(key: string, task: () => Promise<T> | T):
    | { accepted: true; done: Promise<T> }
    | { accepted: false; done: null } {
    if (this.pendingCount >= this.maxPending) return { accepted: false, done: null };

    this.pendingCount += 1;
    const done = (this.tails.get(key) ?? Promise.resolve()).then(task);
    let tail: Promise<void>;
    tail = done.then(() => undefined, () => undefined).finally(() => {
      this.pendingCount = Math.max(0, this.pendingCount - 1);
      if (this.tails.get(key) === tail) this.tails.delete(key);
    });
    this.tails.set(key, tail);
    return { accepted: true, done };
  }
}
