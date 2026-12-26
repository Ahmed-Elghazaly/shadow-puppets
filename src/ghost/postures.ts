import { add, centroid, lerp, vec3 } from '../core/vec';
import type { SoloPuppet } from '../core/poses';
import { blendPoses, handLandmarks, reachWithThumb, type FingerPose, type HandPose } from './handModel';

/**
 * The hand shapes the ghost performer makes: the four one-hand shadows, the
 * open hand (for the bird and for "your own hand"), and a few in-between
 * shapes the tests use as things that must not become puppets.
 */

const straight = (spread: number): FingerPose => ({ mcp: 3, pip: 4, spread });
const curled: FingerPose = { mcp: 78, pip: 100, dip: 68, spread: 0 };

export const OPEN: HandPose = {
  thumb: { across: -6, lift: 10, mcp: 6, ip: 6 },
  index: straight(8),
  middle: straight(0),
  ring: straight(-6),
  pinky: straight(-12),
};

export const RELAXED: HandPose = {
  thumb: { across: 8, lift: 18, mcp: 15, ip: 15 },
  index: { mcp: 18, pip: 22, spread: 2 },
  middle: { mcp: 20, pip: 26, spread: 0 },
  ring: { mcp: 22, pip: 28, spread: -2 },
  pinky: { mcp: 24, pip: 30, spread: -4 },
};

const FIST_FINGERS: HandPose = {
  thumb: { across: 30, lift: 20, mcp: 20, ip: 20 },
  index: curled,
  middle: curled,
  ring: curled,
  pinky: curled,
};

/** A fist, the thumb wrapped across the front of the middle finger. */
export const FIST: HandPose = reachWithThumb(
  FIST_FINGERS,
  add(lerp(handLandmarks(FIST_FINGERS)[10]!, handLandmarks(FIST_FINGERS)[11]!, 0.5), vec3(0, 0, 0.012)),
).pose;

/** Pointing up, the thumb holding the middle finger. */
export const POINTING: HandPose = { ...FIST, index: straight(0) };

/** A "V" with the thumb out to the side: three fingers out, so not the rabbit. */
export const V_THUMB_OUT: HandPose = { ...OPEN, ring: curled, pinky: curled, index: straight(9), middle: straight(-9) };

/** The flat dog hand with the fingers together and the thumb up. */
const DOG_BASE: HandPose = {
  thumb: { across: -18, lift: 20, mcp: 2, ip: 0 },
  index: { mcp: 4, pip: 4, spread: -4 },
  middle: { mcp: 4, pip: 4, spread: 0 },
  ring: { mcp: 4, pip: 4, spread: 4 },
  pinky: { mcp: 6, pip: 4, spread: 9 },
};

type Landmarks = ReturnType<typeof handLandmarks>;

/**
 * Where the thumb tip goes in each shape that needs a touch: on top of the
 * curled ring finger (rabbit), between the middle and ring tips (fox), on the
 * index and middle tips (swan). Exported so tests can re-make the touch after
 * jiggling the other joints, as a person would.
 */
export const THUMB_TARGETS = {
  rabbit: (lm: Landmarks) => add(lerp(lm[14]!, lm[15]!, 0.2), vec3(0, 0, 0.006)),
  fox: (lm: Landmarks) => lerp(lm[12]!, lm[16]!, 0.5),
  swan: (lm: Landmarks) => centroid([lm[8]!, lm[12]!]),
} as const;

function solve(base: HandPose, target: (landmarks: Landmarks) => ReturnType<typeof vec3>) {
  return reachWithThumb(base, target(handLandmarks(base))).pose;
}

let cache: Readonly<Record<SoloPuppet | 'swanOpen' | 'foxOpen' | 'dogOpen', HandPose>> | null = null;

/** The shapes, with the thumb bent (by inverse kinematics) so that the contacts each shadow needs really happen. */
export function postures(): Readonly<Record<SoloPuppet | 'swanOpen' | 'foxOpen' | 'dogOpen', HandPose>> {
  if (cache) return cache;
  const rabbit = solve(
    { ...OPEN, index: straight(9), middle: straight(-9), ring: { ...curled, spread: -2 }, pinky: curled },
    THUMB_TARGETS.rabbit,
  );
  const foxBase: HandPose = {
    ...OPEN,
    index: straight(7),
    pinky: straight(-10),
    middle: { mcp: 58, pip: 52, spread: -2 },
    ring: { mcp: 58, pip: 52, spread: 2 },
  };
  const fox = solve(foxBase, THUMB_TARGETS.fox);
  const swanBase: HandPose = {
    ...OPEN,
    index: { mcp: 65, pip: 42, spread: -7 },
    middle: { mcp: 63, pip: 40, spread: 0 },
    ring: { mcp: 67, pip: 42, spread: 6 },
    pinky: { mcp: 73, pip: 46, spread: 11 },
  };
  const swan = solve(swanBase, THUMB_TARGETS.swan);
  cache = {
    rabbit,
    fox,
    dog: DOG_BASE,
    swan,
    // Open mouths and beaks: the same hands with the thumb dropped away.
    foxOpen: { ...fox, thumb: blendPoses(fox, OPEN, 0.55).thumb },
    swanOpen: {
      ...swan,
      thumb: blendPoses(swan, { ...swan, thumb: { across: -10, lift: 5, mcp: 0, ip: 0 } }, 0.6).thumb,
    },
    dogOpen: { ...DOG_BASE, pinky: { mcp: 8, pip: 6, spread: -26 } },
  };
  return cache;
}
