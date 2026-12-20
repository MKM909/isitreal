/**
 * In-memory sliding-window limits. The app runs as one instance, so memory is enough; a restart
 * only resets the counts (which errs on the side of letting people in).
 */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  constructor(private readonly limits: Array<{ max: number; windowMs: number }>, private readonly now: () => number = Date.now) {}

  /** Records a hit and returns true when it is within every limit. Hits over the limit aren't counted. */
  take(key: string): boolean {
    const now = this.now();
    const longest = Math.max(...this.limits.map((limit) => limit.windowMs));
    const recent = (this.hits.get(key) ?? []).filter((time) => now - time < longest);
    const allowed = this.limits.every((limit) => recent.filter((time) => now - time < limit.windowMs).length < limit.max);
    if (allowed) recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 20_000) this.hits.delete(this.hits.keys().next().value as string);
    return allowed;
  }

  /** True when the key is already over a limit, without recording a hit. */
  blocked(key: string): boolean {
    const now = this.now();
    const recent = this.hits.get(key) ?? [];
    return this.limits.some((limit) => recent.filter((time) => now - time < limit.windowMs).length >= limit.max);
  }
}
