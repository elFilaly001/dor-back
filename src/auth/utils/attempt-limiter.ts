// Counts attempts per key (an email, a business id) inside a time window.
// Unlike the IP throttle, changing address does not get around it.
// Kept in memory: a restart resets it, and each instance counts on its own.
export class AttemptLimiter {
  private readonly entries = new Map<
    string,
    { count: number; resetAt: number }
  >();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  // Counts one attempt and says whether it is still allowed. Counting before the
  // slow work means parallel requests cannot all slip through.
  hit(key: string, now = Date.now()): boolean {
    let entry = this.entries.get(key);

    if (!entry || entry.resetAt <= now) {
      if (this.entries.size >= 10_000) this.prune(now);
      entry = { count: 0, resetAt: now + this.windowMs };
      this.entries.set(key, entry);
    }

    entry.count++;
    return entry.count <= this.max;
  }

  clear(key: string): void {
    this.entries.delete(key);
  }

  private prune(now: number): void {
    for (const [key, entry] of this.entries) {
      if (entry.resetAt <= now) this.entries.delete(key);
    }
  }
}
