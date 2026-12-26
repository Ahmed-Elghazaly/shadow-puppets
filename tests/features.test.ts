import { describe, expect, it } from 'vitest';
import { fingerFlexion, LM, observe } from '../src/core/hand';
import { measureHand } from '../src/core/features';
import { tiltFromHorizontal } from '../src/core/poses';
import { FIST, OPEN, postures } from '../src/ghost/postures';
import { features, observeGhost } from './helpers';

describe('observe', () => {
  const raw = Array.from({ length: 21 }, (_, i) => ({ x: 0.1 + i * 0.01, y: 0.5, z: -0.01 * i }));

  it('mirrors x for display, and scales every axis to frame heights for shape', () => {
    const o = observe(raw, 16 / 9, 'Left', 0.9);
    expect(o.image[0]!.x).toBeCloseTo(0.9);
    expect(o.shape[0]!.x).toBeCloseTo(0.9 * (16 / 9));
    expect(o.shape[20]!.z).toBeCloseTo(-0.2 * (16 / 9));
    expect(o.image[20]!.z).toBeCloseTo(-0.2);
  });

  it('swaps the handedness label, since MediaPipe names it as if the raw image were mirrored', () => {
    expect(observe(raw, 1, 'Left', 1).handedness).toBe('Right');
    expect(observe(raw, 1, 'Right', 1).handedness).toBe('Left');
    expect(observe(raw, 1, 'Other', 1).handedness).toBe('Unknown');
  });
});

describe('finger flexion', () => {
  it('is small for straight fingers and large for curled ones', () => {
    const open = observeGhost(OPEN).shape;
    const fist = observeGhost(FIST).shape;
    for (const f of ['index', 'middle', 'ring', 'pinky'] as const) {
      expect(fingerFlexion(open, f)).toBeLessThan(25);
      expect(fingerFlexion(fist, f)).toBeGreaterThan(200);
    }
  });
});

describe('measureHand', () => {
  const P = postures();
  const close = (a: number, b: number, tol: number) => {
    expect(Math.abs(a - b)).toBeLessThan(tol);
  };

  // Within the small differences perspective makes: MediaPipe's image
  // coordinates (and the ghost's) are projected in x and y but not in z.
  it('does not depend on where the hand is, how big it is, or which hand it is', () => {
    const base = features(P.fox);
    for (const place of [{ x: 0.2 }, { x: 0.8, y: 0.4 }, { distance: 1.1 }, { distance: 0.4 }, { left: true }]) {
      const f = features(P.fox, place);
      for (const k of ['index', 'middle', 'ring', 'pinky'] as const) close(f.flex[k], base.flex[k], 6);
      close(f.thumbToTip.middle, base.thumbToTip.middle, 0.1);
      close(f.tipSpread, base.tipSpread, 0.1);
      close(f.pinchReach, base.pinchReach, 0.12);
    }
  });

  it('does not depend on turning the hand in the picture', () => {
    const base = features(P.swan);
    for (const roll of [-60, -20, 30, 75]) {
      const f = features(P.swan, { roll });
      close(f.flex.index, base.flex.index, 6);
      close(f.thumbToTip.index, base.thumbToTip.index, 0.03);
    }
  });

  it('measures the palm on screen shrinking with distance', () => {
    expect(features(OPEN, { distance: 1 }).palmOnScreen).toBeLessThan(
      features(OPEN, { distance: 0.5 }).palmOnScreen * 0.6,
    );
  });

  it('sees which way the fingers point, and whether the thumb is above them', () => {
    // Raw camera roll −90°: on the mirrored screen the fingers point right.
    const dog = features(P.dog, { roll: -90 });
    expect(tiltFromHorizontal(dog)).toBeLessThan(10);
    expect(dog.thumbAboveFingers).toBeGreaterThan(0.5);
    const upsideDown = features(P.dog, { roll: 90 });
    expect(upsideDown.thumbAboveFingers).toBeLessThan(-0.3);
    expect(tiltFromHorizontal(features(OPEN))).toBeGreaterThan(80);
  });

  it('sees the dog drop its jaw as the little finger swings away', () => {
    const closed = features(P.dog, { roll: -90 });
    const open = features(P.dogOpen, { roll: -90 });
    expect(Math.abs(closed.pinkyDrop)).toBeLessThan(8);
    expect(open.pinkyDrop).toBeGreaterThan(25);
    expect(features(P.dogOpen, { roll: 90, left: true }).pinkyDrop).toBeGreaterThan(25);
  });

  it('puts the palm centre between the wrist and the knuckles', () => {
    const h = observeGhost(OPEN);
    const f = measureHand(h);
    expect(f.palmCentre.y).toBeLessThan(h.shape[LM.WRIST]!.y);
    expect(f.palmCentre.y).toBeGreaterThan(h.shape[LM.MIDDLE_MCP]!.y);
  });
});

describe('toObservations', () => {
  it('turns a MediaPipe result into mirrored observations', async () => {
    const { toObservations } = await import('../src/tracking/convert');
    const lm = Array.from({ length: 21 }, (_, i) => ({ x: 0.2 + i * 0.01, y: 0.4, z: 0, visibility: 1 }));
    const obs = toObservations(
      { landmarks: [lm], handedness: [[{ categoryName: 'Left', score: 0.8, index: 0, displayName: '' }]] },
      4 / 3,
    );
    expect(obs).toHaveLength(1);
    expect(obs[0]!.handedness).toBe('Right');
    expect(obs[0]!.image[0]!.x).toBeCloseTo(0.8);
    expect(obs[0]!.shape[0]!.x).toBeCloseTo(0.8 * (4 / 3));
    expect(toObservations({ landmarks: [lm], handedness: [] }, 1)[0]!.handedness).toBe('Unknown');
  });
});
