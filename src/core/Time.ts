/**
 * Time — frame timing. Delta is clamped so that a stalled tab (or a
 * debugger pause) does not produce a huge simulation step on resume.
 */
export class Time {
  /** Seconds since the previous frame (clamped). */
  delta = 0;
  /** Accumulated simulation seconds. */
  elapsed = 0;
  /** Frames since start. */
  frame = 0;

  private lastMs: number | null = null;

  private readonly maxDelta: number;

  constructor(maxDelta = 0.1) {
    this.maxDelta = maxDelta;
  }

  /** Advance the clock using a high-resolution timestamp in milliseconds. */
  tick(nowMs: number): void {
    const rawDelta = this.lastMs === null ? 0 : (nowMs - this.lastMs) / 1000;
    this.lastMs = nowMs;
    this.delta = Math.min(Math.max(rawDelta, 0), this.maxDelta);
    this.elapsed += this.delta;
    this.frame += 1;
  }

  /** Forget the previous timestamp (call when resuming from a stopped loop). */
  reset(): void {
    this.lastMs = null;
    this.delta = 0;
  }
}
