/** Tracks background work by chat and account so deletion can wait for in-flight writes. */
export class ChatTaskRegistry {
  private readonly tasks = new Map<string, Set<Promise<unknown>>>();

  track(keys: string[], task: Promise<unknown>): void {
    const uniqueKeys = [...new Set(keys.filter(Boolean))];
    for (const key of uniqueKeys) {
      const current = this.tasks.get(key) ?? new Set<Promise<unknown>>();
      current.add(task);
      this.tasks.set(key, current);
    }
    const finish = () => {
      for (const key of uniqueKeys) {
        const current = this.tasks.get(key);
        current?.delete(task);
        if (current?.size === 0) this.tasks.delete(key);
      }
    };
    void task.then(finish, finish);
  }

  has(key: string): boolean {
    return (this.tasks.get(key)?.size ?? 0) > 0;
  }

  async waitFor(keys: string[]): Promise<void> {
    const uniqueKeys = [...new Set(keys.filter(Boolean))];
    for (;;) {
      const pending = new Set(uniqueKeys.flatMap((key) => [...(this.tasks.get(key) ?? [])]));
      if (pending.size === 0) return;
      await Promise.allSettled(pending);
    }
  }
}
