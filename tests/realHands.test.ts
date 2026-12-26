import { describe, expect, it } from 'vitest';
import { REAL_CASES } from './fixtures';
import { measureHand } from '../src/core/features';
import { BIRD_RULE, POSE_RULES, SOLO_PUPPETS } from '../src/core/poses';
import { PoseRecogniser, pairGeometry, type Scene } from '../src/core/recogniser';
import type { TrackingFrame } from '../src/core/hand';
import { hold } from './helpers';

/**
 * The recogniser against what MediaPipe's real model reports for real photos
 * (MediaPipe's public sample images, plus mirrored, rotated, shrunk and
 * two-hand composites of them; see scripts/extract-landmarks.mjs). The V sign
 * in "victory" is exactly the rabbit shadow: two fingers up, the thumb
 * holding the other two down. Every other photo must make no puppet at all.
 */

const solo = REAL_CASES.filter((c) => c.hands.length === 1);

describe('real photos, one hand', () => {
  it('has the expected set of photos', () => {
    expect(solo.length).toBeGreaterThanOrEqual(36);
    expect(solo.filter((c) => c.photo === 'victory')).toHaveLength(7);
  });

  for (const c of solo) {
    const f = measureHand(c.hands[0]!);
    if (c.photo === 'victory') {
      it(`sees the rabbit in ${c.id}`, () => {
        expect(POSE_RULES.rabbit.enter(f)).toBeGreaterThan(0.9);
        for (const other of SOLO_PUPPETS.filter((p) => p !== 'rabbit'))
          expect(POSE_RULES[other].enter(f)).toBeLessThan(0.05);
      });
    } else {
      it(`sees no puppet in ${c.id}`, () => {
        for (const p of SOLO_PUPPETS) expect(POSE_RULES[p].enter(f), p).toBeLessThan(0.1);
      });
    }
  }
});

describe('real photos, two hands', () => {
  const pairs = REAL_CASES.filter((c) => c.hands.length === 2);
  it('has the composites', () => {
    expect(pairs).toHaveLength(5);
  });
  for (const c of pairs) {
    const [a, b] = c.hands as [NonNullable<(typeof c.hands)[0]>, NonNullable<(typeof c.hands)[0]>];
    const fa = measureHand(a);
    const fb = measureHand(b);
    const track = (hand: typeof a, features: typeof fa) => ({
      id: 0,
      hand,
      features,
      shape: 'hand' as const,
      scores: { rabbit: 0, fox: 0, dog: 0, swan: 0 },
      lost: false,
    });
    const g = pairGeometry(track(a, fa), track(b, fb));
    if (c.id.includes('apart')) {
      it(`sees no bird when the hands are apart (${c.id})`, () => {
        expect(g.thumbGap).toBeGreaterThan(1.5);
        expect(BIRD_RULE.enter(fa, fb, g)).toBe(0);
      });
    } else {
      it(`sees the bird in ${c.id}`, () => {
        expect(g.thumbGap).toBeLessThan(0.4);
        expect(BIRD_RULE.enter(fa, fb, g)).toBeGreaterThan(0.9);
      });
    }
  }
});

/** Feeds every frame and returns the last scene. */
function settle(rec: PoseRecogniser, frames: Iterable<TrackingFrame>): Scene {
  let scene: Scene | undefined;
  for (const frame of frames) scene = rec.update(frame);
  if (!scene) throw new Error('no frames');
  return scene;
}

describe('the recogniser on real photos held still', () => {
  const byId = (id: string) => REAL_CASES.find((c) => c.id === id)!;

  it('turns the V-sign photo into a rabbit, and only a rabbit', () => {
    const rec = new PoseRecogniser();
    const scene = settle(rec, hold(byId('victory (as is)').hands, 0, 600, 1));
    expect(scene.actors.map((a) => a.kind)).toEqual(['rabbit']);
  });

  it('turns two open hands with touching thumbs into one bird', () => {
    const rec = new PoseRecogniser();
    const c = byId('two open hands, thumbs together (as is)');
    const scene = settle(rec, hold(c.hands, 0, 600, c.aspect));
    expect(scene.actors.map((a) => a.kind)).toEqual(['bird']);
    expect(scene.actors[0]!.hands).toHaveLength(2);
  });

  it('leaves a fist, a thumbs-up, a pointing finger and open hands as plain hands', () => {
    for (const id of ['fist (as is)', 'thumb_up (as is)', 'pointing_up (as is)', 'two open hands, apart']) {
      const rec = new PoseRecogniser();
      const c = byId(id);
      const scene = settle(rec, hold(c.hands, 0, 1500, c.aspect));
      expect(
        scene.actors.every((a) => a.kind === 'hand'),
        id,
      ).toBe(true);
    }
  });
});
