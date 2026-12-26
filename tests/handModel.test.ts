import { describe, expect, it } from 'vitest';
import { distance } from '../src/core/vec';
import { LM } from '../src/core/hand';
import { blendPlacements, blendPoses, handLandmarks, project, reachWithThumb, WEBCAM } from '../src/ghost/handModel';
import { FIST, OPEN, postures, THUMB_TARGETS } from '../src/ghost/postures';
import { UPRIGHT } from './helpers';

describe('the ghost hand', () => {
  it('keeps its bone lengths whatever the pose', () => {
    const a = handLandmarks(OPEN);
    const b = handLandmarks(FIST);
    for (const [i, j] of [
      [5, 6],
      [6, 7],
      [7, 8],
      [9, 10],
      [17, 18],
      [2, 3],
      [3, 4],
    ] as const) {
      expect(distance(a[i]!, a[j]!)).toBeCloseTo(distance(b[i]!, b[j]!), 6);
    }
  });

  it('is about the size of an adult hand', () => {
    const lm = handLandmarks(OPEN);
    expect(distance(lm[LM.WRIST]!, lm[LM.MIDDLE_TIP]!)).toBeGreaterThan(0.17);
    expect(distance(lm[LM.WRIST]!, lm[LM.MIDDLE_TIP]!)).toBeLessThan(0.2);
  });

  it('really makes the touches each shadow needs', () => {
    const P = postures();
    for (const kind of ['rabbit', 'fox', 'swan'] as const) {
      const lm = handLandmarks(P[kind]);
      expect(distance(lm[LM.THUMB_TIP]!, THUMB_TARGETS[kind](lm)), kind).toBeLessThan(0.006);
    }
  });

  it('reports how far the thumb falls short of an unreachable target', () => {
    const { gap } = reachWithThumb(OPEN, { x: 0, y: -0.2, z: 0 });
    expect(gap).toBeGreaterThan(0.1);
  });

  it('projects the wrist where it is placed, with MediaPipe-style relative depth', () => {
    const lm = project(handLandmarks(OPEN), { ...UPRIGHT, x: 0.3, y: 0.6 });
    expect(lm[0]!.x).toBeCloseTo(0.3, 6);
    expect(lm[0]!.y).toBeCloseTo(0.6, 6);
    expect(lm[0]!.z).toBeCloseTo(0, 6);
    // Tilting the fingertips towards the camera brings them nearer (smaller z).
    const tilted = project(handLandmarks(OPEN), { ...UPRIGHT, pitch: 40 });
    expect(tilted[LM.MIDDLE_TIP]!.z).toBeLessThan(-0.01);
  });

  it('shows a right hand palm-on with its thumb on the right of the raw image, like a real camera', () => {
    const lm = project(handLandmarks(OPEN), UPRIGHT);
    expect(lm[LM.THUMB_TIP]!.x).toBeGreaterThan(lm[LM.PINKY_TIP]!.x);
    const left = project(handLandmarks(OPEN), { ...UPRIGHT, left: true });
    expect(left[LM.THUMB_TIP]!.x).toBeLessThan(left[LM.PINKY_TIP]!.x);
  });

  it('gets smaller with distance, by the camera model', () => {
    const near = project(handLandmarks(OPEN), { ...UPRIGHT, distance: 0.5 });
    const far = project(handLandmarks(OPEN), { ...UPRIGHT, distance: 1 });
    const size = (lm: typeof near) => Math.abs(lm[LM.MIDDLE_TIP]!.y - lm[0]!.y);
    expect(size(near) / size(far)).toBeCloseTo(2, 1);
    expect(WEBCAM.fov).toBeGreaterThan(50);
  });

  it('blends poses and placements', () => {
    const half = blendPoses(OPEN, FIST, 0.5);
    expect(half.index.mcp).toBeCloseTo((OPEN.index.mcp + FIST.index.mcp) / 2);
    const p = blendPlacements(UPRIGHT, { ...UPRIGHT, x: 1, left: true }, 0.75);
    expect(p.x).toBeCloseTo(0.875);
    expect(p.left).toBe(true);
  });
});
