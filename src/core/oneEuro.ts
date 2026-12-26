/**
 * The 1€ filter (Casiez, Roussel & Vogel, CHI 2012): a low-pass filter whose
 * cut-off rises with speed. Slow movements are smoothed hard (a still puppet
 * does not shiver) and fast ones barely at all (a snapping jaw does not lag).
 * https://gery.casiez.net/1euro/
 */
export interface OneEuroParams {
  /** Cut-off at rest, in Hz. Lower = smoother but laggier when still. */
  readonly minCutoff: number;
  /** How quickly the cut-off rises with speed (per unit/s). */
  readonly beta: number;
  /** Cut-off for the speed estimate itself, in Hz. */
  readonly dCutoff: number;
}

const alpha = (cutoff: number, dt: number): number => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

export class OneEuroFilter {
  private x: number | null = null;
  private dx = 0;
  private lastTime = 0;

  constructor(private readonly params: OneEuroParams) {}

  /** Filters `value` sampled at `timeMs`. Out-of-order or repeated timestamps return the last output. */
  filter(value: number, timeMs: number): number {
    if (this.x === null) {
      this.x = value;
      this.lastTime = timeMs;
      return value;
    }
    const dt = (timeMs - this.lastTime) / 1000;
    if (dt <= 0) return this.x;
    this.lastTime = timeMs;
    const rawDx = (value - this.x) / dt;
    this.dx += alpha(this.params.dCutoff, dt) * (rawDx - this.dx);
    const cutoff = this.params.minCutoff + this.params.beta * Math.abs(this.dx);
    this.x += alpha(cutoff, dt) * (value - this.x);
    return this.x;
  }

  /** The filtered speed estimate, in units per second. */
  get speed(): number {
    return this.dx;
  }

  reset(): void {
    this.x = null;
    this.dx = 0;
  }
}
