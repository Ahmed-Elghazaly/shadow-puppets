import { centroid, cross2, distance, dot2, heading, length2, sub2, type Vec2, type Vec3 } from './vec';
import { fingerFlexion, LM, LONG_FINGERS, type FingerName, type HandObservation, type LongFinger } from './hand';

/**
 * Everything the pose recogniser needs to know about one hand, measured once
 * per frame. Distances are in palm lengths, so they do not depend on how big
 * the hand is or how far it is from the camera; angles are in degrees, except
 * screen headings, which are radians.
 */
export interface HandFeatures {
  /** Wrist to middle knuckle in shape units (frame heights): the hand's size. */
  readonly palm: number;
  /** The same length on screen only (x and y): how big the shadow is. */
  readonly palmOnScreen: number;
  /** Bend of each finger, degrees (see fingerFlexion). */
  readonly flex: Readonly<Record<FingerName, number>>;
  /** Thumb tip to each fingertip, in palm lengths. */
  readonly thumbToTip: Readonly<Record<LongFinger, number>>;
  /** Thumb tip to the nearest of each finger's middle joint, end joint or tip, in palm lengths. */
  readonly thumbToFinger: Readonly<Record<LongFinger, number>>;
  /** Thumb tip to the index knuckle, in palm lengths: small when the thumb is tucked in, large when it sticks out. */
  readonly thumbReach: number;
  /** Centre of the thumb, index and middle tips to the centre of the palm, in palm lengths: how far forward a pinch is. */
  readonly pinchReach: number;
  /** Mean distance of the index, middle and ring tips from their own centre, in palm lengths: how tightly they are bunched. */
  readonly tipSpread: number;
  /** Screen heading of the four fingers (knuckles to tips, averaged), radians, y down. */
  readonly fingerHeading: number;
  /** Screen heading of the palm (wrist to the middle knuckle), radians, y down. */
  readonly palmHeading: number;
  /**
   * How far the thumb tip sits above the line of the index finger, in palm
   * lengths, measured towards the top of the screen. Positive: above.
   */
  readonly thumbAboveFingers: number;
  /** Signed spread between the ring and little fingers in the screen plane, degrees: the dog's jaw. */
  readonly pinkyDrop: number;
  /** Palm centre on screen, in shape units. */
  readonly palmCentre: Vec2;
}

const xy = (p: Vec3): Vec2 => ({ x: p.x, y: p.y });

/** Mean of the wrist and the four knuckles, the steadiest point on a hand. */
export function palmCentreOf(points: readonly Vec3[]): Vec3 {
  return centroid([LM.WRIST, LM.INDEX_MCP, LM.MIDDLE_MCP, LM.RING_MCP, LM.PINKY_MCP].map((i) => points[i]!));
}

const JOINTS_NEAR_TIP: Readonly<Record<LongFinger, readonly number[]>> = {
  index: [LM.INDEX_PIP, LM.INDEX_DIP, LM.INDEX_TIP],
  middle: [LM.MIDDLE_PIP, LM.MIDDLE_DIP, LM.MIDDLE_TIP],
  ring: [LM.RING_PIP, LM.RING_DIP, LM.RING_TIP],
  pinky: [LM.PINKY_PIP, LM.PINKY_DIP, LM.PINKY_TIP],
};
const TIP: Readonly<Record<LongFinger, number>> = {
  index: LM.INDEX_TIP,
  middle: LM.MIDDLE_TIP,
  ring: LM.RING_TIP,
  pinky: LM.PINKY_TIP,
};
const MCP: Readonly<Record<LongFinger, number>> = {
  index: LM.INDEX_MCP,
  middle: LM.MIDDLE_MCP,
  ring: LM.RING_MCP,
  pinky: LM.PINKY_MCP,
};

export function measureHand(hand: HandObservation): HandFeatures {
  const p = hand.shape;
  const at = (i: number) => p[i]!;
  const palm = Math.max(1e-6, distance(at(LM.WRIST), at(LM.MIDDLE_MCP)));
  const palmOnScreen = Math.max(1e-6, length2(sub2(at(LM.MIDDLE_MCP), at(LM.WRIST))));
  const thumb = at(LM.THUMB_TIP);

  const flex = {
    thumb: fingerFlexion(p, 'thumb'),
    index: fingerFlexion(p, 'index'),
    middle: fingerFlexion(p, 'middle'),
    ring: fingerFlexion(p, 'ring'),
    pinky: fingerFlexion(p, 'pinky'),
  };
  const perFinger = (f: (finger: LongFinger) => number): Record<LongFinger, number> => ({
    index: f('index'),
    middle: f('middle'),
    ring: f('ring'),
    pinky: f('pinky'),
  });
  const thumbToTip = perFinger((f) => distance(thumb, at(TIP[f])) / palm);
  const thumbToFinger = perFinger((f) => Math.min(...JOINTS_NEAR_TIP[f].map((i) => distance(thumb, at(i)))) / palm);

  const centre = palmCentreOf(p);
  const pinch = centroid([thumb, at(LM.INDEX_TIP), at(LM.MIDDLE_TIP)]);
  const tips = [at(LM.INDEX_TIP), at(LM.MIDDLE_TIP), at(LM.RING_TIP)];
  const tipCentre = centroid(tips);
  const tipSpread = tips.reduce((s, t) => s + distance(t, tipCentre), 0) / tips.length / palm;

  // Average finger direction on screen: sum of unit vectors, so a bent finger
  // (short on screen) counts as much as a straight one.
  let fx = 0;
  let fy = 0;
  for (const f of LONG_FINGERS) {
    const d = sub2(xy(at(TIP[f])), xy(at(MCP[f])));
    const l = length2(d) || 1;
    fx += d.x / l;
    fy += d.y / l;
  }
  const fingerHeading = Math.atan2(fy, fx);
  const palmHeading = heading(sub2(xy(at(LM.MIDDLE_MCP)), xy(at(LM.WRIST))));

  // Thumb above the index line, measured towards the top of the screen.
  const indexBase = xy(at(LM.INDEX_MCP));
  const along = { x: Math.cos(fingerHeading), y: Math.sin(fingerHeading) };
  let up = { x: along.y, y: -along.x }; // a perpendicular…
  if (up.y > 0) up = { x: -up.x, y: -up.y }; // …the one that points up the screen
  const thumbAboveFingers = dot2(sub2(xy(thumb), indexBase), up) / palm;

  const ringDir = sub2(xy(at(LM.RING_TIP)), xy(at(LM.RING_MCP)));
  const pinkyDir = sub2(xy(at(LM.PINKY_TIP)), xy(at(LM.PINKY_MCP)));
  // Positive when the little finger has swung away from the ring finger on the
  // side away from the thumb (downwards, for a dog facing either way).
  const thumbSide = Math.sign(cross2(along, sub2(xy(thumb), indexBase))) || 1;
  const pinkyDrop = (-thumbSide * Math.atan2(cross2(ringDir, pinkyDir), dot2(ringDir, pinkyDir)) * 180) / Math.PI;

  return {
    palm,
    palmOnScreen,
    flex,
    thumbToTip,
    thumbToFinger,
    thumbReach: distance(thumb, at(LM.INDEX_MCP)) / palm,
    pinchReach: distance(pinch, centre) / palm,
    tipSpread,
    fingerHeading,
    palmHeading,
    thumbAboveFingers,
    pinkyDrop,
    palmCentre: xy(centre),
  };
}
