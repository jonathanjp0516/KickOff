/**
 * Minimum-interval pacer: callers await `slot()` and are released no faster
 * than one per `intervalMs`, in FIFO order.
 */
export class Pacer {
  private next = 0;
  constructor(
    private readonly intervalMs: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Reserve the next slot; returns how long the caller waited (ms). */
  async slot(): Promise<number> {
    const t = this.now();
    const at = Math.max(t, this.next);
    this.next = at + this.intervalMs;
    const wait = at - t;
    if (wait > 0) await this.sleep(wait);
    return wait;
  }

  /** Push the next slot back (e.g. after an upstream 503). */
  backoff(ms: number): void {
    this.next = Math.max(this.next, this.now() + ms);
  }

  /** How long a new caller would wait right now. */
  queueDelay(): number {
    return Math.max(0, this.next - this.now());
  }
}
