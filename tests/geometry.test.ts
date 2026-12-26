import { beforeAll, describe, expect, it } from 'vitest';
import { bend, lerpFrame, limbOutline, makeFrame, mirrored, toLocal, toScreen, unitOf } from '../src/puppets/geometry';
import { convexHull, inflate, palmUnit } from '../src/puppets/handShadow';
import { Blinker, Life, Spring, Spring2 } from '../src/puppets/life';
import { installCanvasShim } from './canvasShim';

beforeAll(installCanvasShim);

describe('frames', () => {
  it('maps local units to the screen and back', () => {
    const f = makeFrame({ x: 100, y: 200 }, { x: 1, y: 1 }, { x: 1, y: -1 }, 50);
    expect(unitOf(f)).toBeCloseTo(50);
    const p = toScreen(f, { x: 0.3, y: -0.7 });
    const q = toLocal(f, p);
    expect(q.x).toBeCloseTo(0.3);
    expect(q.y).toBeCloseTo(-0.7);
  });

  it('knows when an animal faces left', () => {
    expect(mirrored(makeFrame({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 }, 1))).toBe(false);
    expect(mirrored(makeFrame({ x: 0, y: 0 }, { x: -1, y: 0 }, { x: 0, y: -1 }, 1))).toBe(true);
  });

  it('straightens "up" to be at right angles to the facing, keeping its side', () => {
    const f = makeFrame({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: -1 }, 2);
    expect(f.ay.x).toBeCloseTo(0);
    expect(f.ay.y).toBeCloseTo(-2);
    expect(lerpFrame(f, f, 0.5)).toEqual(f);
  });
});

describe('shapes', () => {
  it('outlines a limb at the given widths with round ends', () => {
    const outline = limbOutline(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 20, y: 0 },
      ],
      [4, 2, 2],
    );
    const ys = outline.map((p) => p.y);
    expect(Math.max(...ys)).toBeCloseTo(2);
    expect(Math.min(...ys)).toBeCloseTo(-2);
    expect(Math.max(...outline.map((p) => p.x))).toBeGreaterThan(20.5); // the tip's cap
    expect(limbOutline([{ x: 0, y: 0 }], [1])).toEqual([]);
  });

  it('bends a spine along a smooth curve through its ends', () => {
    const pts = bend({ x: 0, y: 0 }, { x: 5, y: 10 }, { x: 10, y: 0 }, 5);
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[4]).toEqual({ x: 10, y: 0 });
    expect(pts[2]!.y).toBeCloseTo(5);
  });

  it('wraps points in a hull and puffs it out', () => {
    const hull = convexHull([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 5, y: 5 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ]);
    expect(hull).toHaveLength(4);
    const big = inflate(hull, 1);
    expect(Math.min(...big.map((p) => p.x))).toBeLessThan(0);
    expect(convexHull([{ x: 1, y: 1 }])).toHaveLength(1);
  });

  it('measures the palm', () => {
    const pts = Array.from({ length: 21 }, () => ({ x: 0, y: 0 }));
    pts[9] = { x: 0, y: -80 };
    expect(palmUnit(pts)).toBe(80);
  });
});

describe('springs and life', () => {
  it('settles on its target without overshoot when critically damped', () => {
    const s = new Spring(0, 2);
    let max = 0;
    for (let i = 0; i < 240; i++) max = Math.max(max, s.step(1, 1 / 60));
    expect(s.value).toBeCloseTo(1, 2);
    expect(max).toBeLessThanOrEqual(1.0001);
    const bouncy = new Spring(0, 2, 0.3);
    let peak = 0;
    for (let i = 0; i < 120; i++) peak = Math.max(peak, bouncy.step(1, 1 / 60));
    expect(peak).toBeGreaterThan(1.2);
    expect(s.step(5, 0)).toBe(s.value);
    s.reset(3);
    expect(s.value).toBe(3);
  });

  it('runs the same however the time is sliced', () => {
    const a = new Spring2({ x: 0, y: 0 }, 1.5);
    const b = new Spring2({ x: 0, y: 0 }, 1.5);
    for (let i = 0; i < 60; i++) a.step({ x: 1, y: 2 }, 1 / 60);
    for (let i = 0; i < 20; i++) b.step({ x: 1, y: 2 }, 1 / 20);
    expect(a.value.x).toBeCloseTo(b.value.x, 2);
    b.reset({ x: 9, y: 9 });
    expect(b.value).toEqual({ x: 9, y: 9 });
  });

  it('blinks every few seconds, and the blink is brief', () => {
    const b = new Blinker(3, 0);
    let shutFrames = 0;
    let blinks = 0;
    let wasShut = false;
    for (let t = 0; t < 30; t += 1 / 60) {
      const shut = b.closed(t) > 0.5;
      if (shut) shutFrames++;
      if (shut && !wasShut) blinks++;
      wasShut = shut;
    }
    expect(blinks).toBeGreaterThanOrEqual(5);
    expect(blinks).toBeLessThanOrEqual(18);
    expect(shutFrames / 60).toBeLessThan(2);
  });

  it('appears over a third of a second, and tracks how fast the head moves', () => {
    const life = new Life(1, 0);
    for (let i = 0; i < 10; i++) life.tick(1 / 60, { x: i * 10, y: 0 }, 100, 1);
    expect(life.presence).toBeCloseTo(10 / 60 / 0.35, 2);
    expect(life.velocity.x).toBeGreaterThan(2);
    for (let i = 0; i < 60; i++) life.tick(1 / 60, { x: 100, y: 0 }, 100, 0);
    expect(life.presence).toBe(0);
    expect(life.spring('a', 0, 1)).toBe(life.spring('a', 5, 1));
    expect(life.spring2('b', { x: 0, y: 0 }, 1)).toBe(life.spring2('b', { x: 1, y: 1 }, 1));
    const p1 = life.advance('wag', 1, 0.25);
    expect(life.advance('wag', 1, 0.25) - p1).toBeCloseTo(Math.PI / 2);
  });
});
