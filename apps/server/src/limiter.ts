/** Counts how often each name comes up. All counts start over together after a while, so they never pile up. */
export class Limiter {
  private readonly max: number;
  private readonly windowMs: number;
  private readonly counts = new Map<string, number>();
  private since = 0;

  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }

  /** Counts one more, and returns false if that is too many. */
  allows(name: string): boolean {
    if (Date.now() - this.since >= this.windowMs) {
      this.since = Date.now();
      this.counts.clear();
    }
    const count = (this.counts.get(name) ?? 0) + 1;
    this.counts.set(name, count);
    return count <= this.max;
  }
}
