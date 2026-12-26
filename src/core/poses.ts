import { smoothstep } from './vec';
import type { HandFeatures } from './features';
import type { LongFinger } from './hand';

/** The puppets one hand can make. */
export const SOLO_PUPPETS = ['rabbit', 'fox', 'dog', 'swan'] as const;
export type SoloPuppet = (typeof SOLO_PUPPETS)[number];
/** Every puppet, including the two-handed bird. */
export const PUPPETS = [...SOLO_PUPPETS, 'bird'] as const;
export type PuppetKind = (typeof PUPPETS)[number];

/**
 * Soft truth values in 0..1 for the statements the poses are made of. Each
 * ramp's edges come from measurements on MediaPipe's own sample photos and
 * on the ghost hand (see docs/RECOGNITION.md): a straight finger reads
 * 10–45° and a relaxed one 60–80°, a curled one 170–260°, a tucked thumb sits about 0.2–0.5 palm
 * lengths from the index knuckle and an outstretched one 0.65–0.9.
 */
export const is = {
  /** The finger is straight. */
  straight: (f: HandFeatures, finger: LongFinger) => 1 - smoothstep(45, 90, f.flex[finger]),
  /** The finger is at least clearly bent (a snout, a beak, a folded ear). */
  bent: (f: HandFeatures, finger: LongFinger) => smoothstep(50, 95, f.flex[finger]),
  /** The finger is curled into the palm. */
  curled: (f: HandFeatures, finger: LongFinger) => smoothstep(105, 155, f.flex[finger]),
  /** Not curled into the palm (straight or only a little bent). */
  uncurled: (f: HandFeatures, finger: LongFinger) => 1 - smoothstep(130, 170, f.flex[finger]),
  /** The thumb tip touches the finger (its tip, end joint or middle joint). */
  touching: (f: HandFeatures, finger: LongFinger) => 1 - smoothstep(0.3, 0.52, f.thumbToFinger[finger]),
  /** The thumb tip touches that fingertip. */
  tipToTip: (f: HandFeatures, finger: LongFinger) => 1 - smoothstep(0.3, 0.55, f.thumbToTip[finger]),
  /** The thumb sticks out from the side of the hand. */
  thumbOut: (f: HandFeatures) => smoothstep(0.42, 0.6, f.thumbReach),
};

/** Degrees between the fingers' direction and the horizontal, 0..90. */
export const tiltFromHorizontal = (f: HandFeatures): number =>
  (Math.asin(Math.min(1, Math.abs(Math.sin(f.fingerHeading)))) * 180) / Math.PI;

const sideways = (f: HandFeatures, from: number, to: number) => 1 - smoothstep(from, to, tiltFromHorizontal(f));

/** Fuzzy AND: a pose is only as true as its least true statement. */
const all = (...terms: number[]): number => Math.min(...terms);

/** Mean bend of some fingers, degrees. */
const meanFlex = (f: HandFeatures, ...fingers: LongFinger[]): number =>
  fingers.reduce((s, finger) => s + f.flex[finger], 0) / fingers.length;

/**
 * The shape's fingers are clearly more bent than its other fingers. Comparing
 * fingers with each other keeps working when the whole hand relaxes or the
 * camera sees it at an angle, and it is what tells a rabbit from a hand that
 * is just loosely half-closed.
 */
const moreBent = (f: HandFeatures, bentOnes: readonly LongFinger[], straightOnes: readonly LongFinger[]) =>
  smoothstep(35, 75, meanFlex(f, ...bentOnes) - meanFlex(f, ...straightOnes));

const max = Math.max;

/** For the swan's beak: bent, however far, but not into a fist. */
const notFist = (f: HandFeatures, finger: LongFinger) => 1 - smoothstep(170, 210, f.flex[finger]);

export interface PoseRule {
  /** How surely the hand is starting this pose, 0..1. Strict, so a puppet never appears by accident. */
  readonly enter: (f: HandFeatures) => number;
  /**
   * How surely the hand is still in it, 0..1. Looser, so the puppet can move
   * (open its mouth, fold its ears) without the recogniser losing it.
   */
  readonly hold: (f: HandFeatures) => number;
  /** What to do, in a few words, for the help screen. */
  readonly how: string;
}

export const POSE_RULES: Readonly<Record<SoloPuppet, PoseRule>> = {
  // A "V" with the thumb holding the other two fingers down: the two fingers are the ears.
  rabbit: {
    enter: (f) =>
      all(
        is.straight(f, 'index'),
        is.straight(f, 'middle'),
        is.curled(f, 'ring'),
        is.curled(f, 'pinky'),
        max(is.touching(f, 'ring'), is.touching(f, 'pinky'), 1 - is.thumbOut(f)),
      ),
    hold: (f) =>
      all(
        is.uncurled(f, 'index'),
        is.uncurled(f, 'middle'),
        smoothstep(80, 125, f.flex.ring),
        smoothstep(80, 125, f.flex.pinky),
        moreBent(f, ['ring', 'pinky'], ['index', 'middle']),
      ),
    how: 'Make a V, and hold the other two fingers down with your thumb.',
  },
  // Index and little finger up as ears; the middle and ring fingers meet the thumb to make the snout.
  fox: {
    enter: (f) =>
      all(
        is.straight(f, 'index'),
        is.straight(f, 'pinky'),
        is.bent(f, 'middle'),
        is.bent(f, 'ring'),
        max(is.touching(f, 'middle'), is.touching(f, 'ring')),
      ),
    hold: (f) =>
      all(
        is.uncurled(f, 'index'),
        is.uncurled(f, 'pinky'),
        is.bent(f, 'middle'),
        is.bent(f, 'ring'),
        moreBent(f, ['middle', 'ring'], ['index', 'pinky']),
      ),
    how: 'Point your index and little fingers up, and touch the other two to your thumb.',
  },
  // A flat hand held sideways, thumb up for the ear; drop the little finger to open the jaw.
  dog: {
    enter: (f) =>
      all(
        is.straight(f, 'index'),
        is.straight(f, 'middle'),
        is.straight(f, 'ring'),
        is.uncurled(f, 'pinky'),
        is.thumbOut(f),
        // Fingers together: an open hand's tips are 0.31–0.35 palm lengths apart, the dog's about 0.2.
        1 - smoothstep(0.24, 0.3, f.tipSpread),
        smoothstep(0.08, 0.3, f.thumbAboveFingers),
        sideways(f, 38, 58),
      ),
    hold: (f) =>
      all(
        1 - smoothstep(80, 125, f.flex.index),
        1 - smoothstep(80, 125, f.flex.middle),
        1 - smoothstep(80, 125, f.flex.ring),
        1 - smoothstep(0.28, 0.34, f.tipSpread),
        smoothstep(-0.05, 0.12, f.thumbAboveFingers),
        sideways(f, 48, 66),
      ),
    how: 'Hold your hand flat and sideways with the thumb up. Drop your little finger to open the jaw.',
  },
  // All the fingertips together on the thumb, pointing forward: a beak at the end of your arm's neck.
  swan: {
    enter: (f) =>
      all(
        // The thumb on the index or middle tip, with the fingertips bunched together.
        max(is.tipToTip(f, 'index'), is.tipToTip(f, 'middle')),
        1 - smoothstep(0.22, 0.4, f.tipSpread),
        // Bent well over to meet the thumb (130–155°), but not curled into a fist (240° and more).
        notFist(f, 'index'),
        notFist(f, 'middle'),
        smoothstep(0.5, 0.75, f.pinchReach),
      ),
    hold: (f) =>
      all(
        notFist(f, 'index'),
        notFist(f, 'middle'),
        smoothstep(65, 95, meanFlex(f, 'index', 'middle')),
        1 - smoothstep(0.32, 0.5, f.tipSpread),
        smoothstep(0.4, 0.6, f.pinchReach),
      ),
    how: 'Touch all your fingertips to your thumb, like a beak, and bend your wrist.',
  },
};

export const BIRD_HOW = 'Two open hands, palms out, with the thumbs crossed or touching. Bend your fingers to flap.';

/** How open a hand is, 0..1: the mean straightness of the four fingers. */
export const openness = (f: HandFeatures): number =>
  (is.straight(f, 'index') + is.straight(f, 'middle') + is.straight(f, 'ring') + is.straight(f, 'pinky')) / 4;

/** How "uncurled" a hand is: open, or only bent at the knuckles (a wing mid-flap). */
const unfurled = (f: HandFeatures): number =>
  (is.uncurled(f, 'index') + is.uncurled(f, 'middle') + is.uncurled(f, 'ring') + is.uncurled(f, 'pinky')) / 4;

/** What the bird needs from a pair of hands: both shapes, plus how far apart the thumbs are on screen. */
export interface PairGeometry {
  /** Thumb tip to thumb tip on screen, in mean on-screen palm lengths. */
  readonly thumbGap: number;
  /** Larger on-screen palm over the smaller: about 1 when both hands are at the same distance. */
  readonly sizeRatio: number;
}

export const BIRD_RULE = {
  enter: (a: HandFeatures, b: HandFeatures, g: PairGeometry): number =>
    all(
      smoothstep(0.55, 0.85, openness(a)),
      smoothstep(0.55, 0.85, openness(b)),
      1 - smoothstep(0.45, 0.8, g.thumbGap),
      1 - smoothstep(1.5, 2.2, g.sizeRatio),
    ),
  hold: (a: HandFeatures, b: HandFeatures, g: PairGeometry): number =>
    all(
      smoothstep(0.35, 0.65, unfurled(a)),
      smoothstep(0.35, 0.65, unfurled(b)),
      1 - smoothstep(0.9, 1.4, g.thumbGap),
      1 - smoothstep(1.8, 2.6, g.sizeRatio),
    ),
};
