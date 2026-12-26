import { describe, expect, it } from 'vitest';
import { measureHand } from '../src/core/features';
import { POSE_RULES, SOLO_PUPPETS, type SoloPuppet } from '../src/core/poses';
import { mulberry32, gaussian } from '../src/core/random';
import {
  ghostObservation,
  handLandmarks,
  reachWithThumb,
  type FingerPose,
  type HandPose,
} from '../src/ghost/handModel';
import { toPlacement } from '../src/ghost/performer';
import { FIST, OPEN, POINTING, postures, RELAXED, THUMB_TARGETS, V_THUMB_OUT } from '../src/ghost/postures';
import type { HandObservation } from '../src/core/hand';

/**
 * How reliably each shadow is recognised across people and positions, and
 * that nothing else is ever mistaken for one. Each shape is made 200 times
 * by the ghost hand with random differences a real person would bring:
 * every joint off by up to ±8° (the thumb ±5°, then bent back to touch
 * where the shape needs a touch, as a person would), the hand turned ±25° in the
 * picture and ±25° away from the camera, tilted ±15°, 45 cm to 1 m away,
 * anywhere on screen, either hand, and 2 mm of tracking jitter on every
 * landmark. The numbers are written up in docs/RECOGNITION.md.
 */

const N = 200;
const ENTER = 0.6;

/** The roll (display, degrees) each shape is naturally held at, for a right hand. */
const NATURAL_ROLL: Readonly<Record<SoloPuppet, number>> = { rabbit: -20, fox: 8, dog: 90, swan: -135 };

function wobble(pose: HandPose, rand: () => number): HandPose {
  const j = (deg: number) => (rand() * 2 - 1) * deg;
  const finger = (f: FingerPose): FingerPose => ({
    mcp: Math.max(-5, f.mcp + j(8)),
    pip: Math.max(0, f.pip + j(8)),
    dip: Math.max(0, (f.dip ?? (f.pip * 2) / 3) + j(6)),
    spread: f.spread + j(4),
  });
  return {
    thumb: {
      across: pose.thumb.across + j(5),
      lift: pose.thumb.lift + j(5),
      mcp: pose.thumb.mcp + j(5),
      ip: pose.thumb.ip + j(5),
    },
    index: finger(pose.index),
    middle: finger(pose.middle),
    ring: finger(pose.ring),
    pinky: finger(pose.pinky),
  };
}

type Touch = keyof typeof THUMB_TARGETS;

function sample(pose: HandPose, roll: number, rand: () => number, touch: Touch | null): HandObservation {
  const left = rand() < 0.5;
  let shaped = wobble(pose, rand);
  if (touch) shaped = reachWithThumb(shaped, THUMB_TARGETS[touch](handLandmarks(shaped))).pose;
  const obs = ghostObservation(
    shaped,
    toPlacement({
      pose,
      x: 0.25 + rand() * 0.5,
      y: 0.45 + rand() * 0.3,
      // A left hand makes the mirror image of the shape.
      roll: (left ? -roll : roll) + (rand() * 2 - 1) * 25,
      yaw: (rand() * 2 - 1) * 25,
      pitch: (rand() * 2 - 1) * 15 + (roll === NATURAL_ROLL.swan ? 15 : 0),
      distance: 0.45 + rand() * 0.55,
      left,
    }),
  );
  const j = 0.002;
  return {
    ...obs,
    shape: obs.shape.map((p) => ({
      x: p.x + gaussian(rand) * j,
      y: p.y + gaussian(rand) * j,
      z: p.z + gaussian(rand) * j,
    })),
  };
}

/** For each shape: how often each puppet's entry score passes the threshold. */
function survey(pose: HandPose, roll: number, seed: number, touch: Touch | null = null): Record<SoloPuppet, number> {
  const rand = mulberry32(seed);
  const hits: Record<SoloPuppet, number> = { rabbit: 0, fox: 0, dog: 0, swan: 0 };
  for (let i = 0; i < N; i++) {
    const f = measureHand(sample(pose, roll, rand, touch));
    for (const p of SOLO_PUPPETS) if (POSE_RULES[p].enter(f) >= ENTER) hits[p]++;
  }
  return hits;
}

describe('recognition accuracy over 200 varied hands per shape', () => {
  const P = postures();
  for (const kind of SOLO_PUPPETS) {
    it(`recognises the ${kind} and never mistakes it for another puppet`, () => {
      const hits = survey(P[kind], NATURAL_ROLL[kind], 100 + kind.length, kind === 'dog' ? null : kind);
      console.info(`${kind}: ${hits[kind]}/${N} recognised`, hits);
      expect(hits[kind] / N).toBeGreaterThanOrEqual(0.9);
      for (const other of SOLO_PUPPETS) if (other !== kind) expect(hits[other], other).toBe(0);
    });
  }

  const negatives: [string, HandPose, number][] = [
    ['an open hand', OPEN, 0],
    ['a relaxed hand', RELAXED, 0],
    ['a fist', FIST, 0],
    ['a pointing finger', POINTING, 0],
    ['a V with the thumb out', V_THUMB_OUT, 0],
  ];
  for (const [name, pose, roll] of negatives) {
    it(`never sees a puppet in ${name}`, () => {
      const hits = survey(pose, roll, 7 + name.length);
      expect(hits).toEqual({ rabbit: 0, fox: 0, dog: 0, swan: 0 });
    });
  }

  it('rarely sees the dog in an open hand held sideways (which is the dog, once the fingers close up)', () => {
    // The dog is a flat hand held sideways, thumb up, fingers together, so
    // the only thing between it and an open sideways hand is how far apart
    // the fingers are. With ±4° of random spread per finger, a few open hands
    // end up with their fingers nearly together.
    const hits = survey(OPEN, 90, 21);
    console.info('open hand sideways:', hits);
    expect(hits.dog / N).toBeLessThanOrEqual(0.02);
    expect(hits.rabbit + hits.fox + hits.swan).toBe(0);
  });
});
