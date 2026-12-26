/**
 * Fires once each time a value rises through `on`, and re-arms only after it
 * falls back below `off`, so a jaw held half open, or trembling around the
 * threshold, does not chatter. A minimum gap stops machine-gun barking.
 */
export class CallDetector {
  private armed = true;
  private lastFire = -Infinity;

  constructor(
    private readonly on = 0.55,
    private readonly off = 0.3,
    private readonly minGapMs = 180,
  ) {}

  /** Returns true when a call should play now. */
  update(value: number, timeMs: number): boolean {
    if (this.armed && value >= this.on && timeMs - this.lastFire >= this.minGapMs) {
      this.armed = false;
      this.lastFire = timeMs;
      return true;
    }
    if (!this.armed && value <= this.off) this.armed = true;
    return false;
  }
}
