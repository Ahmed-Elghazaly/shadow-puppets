import type { Vec2 } from '../core/vec';
import { mulberry32 } from '../core/random';

/**
 * A critically damped spring: follows a target smoothly, without overshoot
 * unless `damping` < 1. Used for the parts of a puppet that are not driven by
 * a finger (bodies, tails, legs), so they lag and settle like real weight.
 */
export class Spring {
  value: number;
  velocity = 0;

  /**
   * @param frequency Natural frequency in Hz: how quickly it follows.
   * @param damping 1 is critical; below 1 it bounces.
   */
  constructor(
    initial: number,
    private readonly frequency: number,
    private readonly damping = 1,
  ) {
    this.value = initial;
  }

  /** Advances by `dt` seconds towards `target` and returns the new value. */
  step(target: number, dt: number): number {
    if (dt <= 0) return this.value;
    // Semi-implicit Euler in small sub-steps: stable at any frame rate.
    const w = 2 * Math.PI * this.frequency;
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const accel = w * w * (target - this.value) - 2 * this.damping * w * this.velocity;
      this.velocity += accel * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }

  reset(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
}

export class Spring2 {
  readonly x: Spring;
  readonly y: Spring;
  constructor(initial: Vec2, frequency: number, damping = 1) {
    this.x = new Spring(initial.x, frequency, damping);
    this.y = new Spring(initial.y, frequency, damping);
  }
  step(target: Vec2, dt: number): Vec2 {
    return { x: this.x.step(target.x, dt), y: this.y.step(target.y, dt) };
  }
  get value(): Vec2 {
    return { x: this.x.value, y: this.y.value };
  }
  reset(v: Vec2): void {
    this.x.reset(v.x);
    this.y.reset(v.y);
  }
}

/**
 * Eyes blink on their own, every 2–6 s, sometimes twice. Returns how closed
 * the eye is (0 open, 1 shut) at a time in seconds.
 */
export class Blinker {
  private next: number;
  private double = false;
  private readonly rand: () => number;
  private start = -10;

  constructor(seed: number, now = 0) {
    this.rand = mulberry32(seed);
    this.next = now + 1 + this.rand() * 3;
  }

  closed(now: number): number {
    if (now >= this.next) {
      this.start = this.next;
      this.double = this.rand() < 0.2;
      this.next = this.start + 2 + this.rand() * 4;
    }
    const BLINK = 0.16;
    const t = now - this.start;
    const one = (u: number) => (u < 0 || u > BLINK ? 0 : Math.sin((Math.PI * u) / BLINK));
    return Math.max(one(t), this.double ? one(t - BLINK * 1.4) : 0);
  }
}

/**
 * Everything a puppet remembers between frames: how far it has appeared, its
 * springs, its blink, how fast it is moving. One per actor on the screen.
 */
export class Life {
  /** 0 → 1 as the hand's shadow turns into the animal (and back when it leaves). */
  presence = 0;
  /** Seconds since this actor appeared. */
  age = 0;
  /** Smoothed screen velocity of the puppet's head, in palm lengths per second. */
  velocity: Vec2 = { x: 0, y: 0 };
  /** Free-running phase for idle motion (breathing, tail swish), seconds. */
  clock = 0;
  readonly blink: Blinker;
  readonly springs = new Map<string, Spring | Spring2>();
  private readonly phases = new Map<string, number>();
  private lastHead: Vec2 | null = null;

  constructor(
    readonly seed: number,
    now: number,
  ) {
    this.blink = new Blinker(seed, now);
  }

  /** A named spring, created on first use. */
  spring(name: string, initial: number, frequency: number, damping = 1): Spring {
    let s = this.springs.get(name);
    if (!(s instanceof Spring)) {
      s = new Spring(initial, frequency, damping);
      this.springs.set(name, s);
    }
    return s;
  }

  spring2(name: string, initial: Vec2, frequency: number, damping = 1): Spring2 {
    let s = this.springs.get(name);
    if (!(s instanceof Spring2)) {
      s = new Spring2(initial, frequency, damping);
      this.springs.set(name, s);
    }
    return s;
  }

  /** A named phase (radians) that advances at `hz` cycles per second: a wag whose speed can change smoothly. */
  advance(name: string, hz: number, dt: number): number {
    const phase = (this.phases.get(name) ?? 0) + 2 * Math.PI * hz * dt;
    this.phases.set(name, phase % (2 * Math.PI * 1000));
    return phase;
  }

  /** Advances time and the head-velocity estimate (head in pixels, unit = palm length in pixels). */
  tick(dt: number, head: Vec2, unit: number, target: number): void {
    this.age += dt;
    this.clock += dt;
    const rate = dt > 0 ? 1 - Math.exp(-dt / 0.12) : 0;
    if (this.lastHead && dt > 0) {
      const vx = (head.x - this.lastHead.x) / unit / dt;
      const vy = (head.y - this.lastHead.y) / unit / dt;
      this.velocity = {
        x: this.velocity.x + (vx - this.velocity.x) * rate,
        y: this.velocity.y + (vy - this.velocity.y) * rate,
      };
    }
    this.lastHead = head;
    // Appear over ~0.35 s, vanish over ~0.25 s.
    const speed = target > this.presence ? 1 / 0.35 : 1 / 0.25;
    const step = speed * dt;
    this.presence =
      target > this.presence ? Math.min(target, this.presence + step) : Math.max(target, this.presence - step);
  }
}
