import type { HandObservation, TrackingFrame } from '../core/hand';
import type { PuppetKind } from '../core/poses';
import { mulberry32, gaussian } from '../core/random';
import { blendPoses, ghostObservation, WEBCAM, type HandPose, type Placement } from './handModel';
import { OPEN, postures, RELAXED } from './postures';

/**
 * The ghost performer: a scripted shadow show played by simulated hands. Its
 * frames go through the same recogniser and rig as a camera's, so the demo is
 * a live run of the real pipeline, and the tests use it to check every puppet
 * appears when it should and nothing appears when it shouldn't.
 *
 * Positions are given as the audience sees them (mirrored, like the camera
 * view): x and y 0..1 across and down the screen, roll in degrees clockwise
 * from fingers-up.
 */

export interface GhostHand {
  readonly pose: HandPose;
  readonly x: number;
  readonly y: number;
  readonly roll: number;
  /** Distance from the camera, metres (nearer = a bigger, softer shadow). */
  readonly distance?: number; // default 0.7 m
  readonly yaw?: number;
  readonly pitch?: number;
  readonly left?: boolean;
}

export interface Act {
  readonly title: string;
  /** A line for the audience while it plays. */
  readonly caption: string;
  readonly duration: number;
  /** The hands at time `t` seconds into the act. */
  readonly hands: (t: number) => readonly GhostHand[];
  /** When each puppet should be fully formed and still (seconds into the act), for the tests. */
  readonly expect: readonly { readonly kind: PuppetKind; readonly from: number; readonly to: number }[];
}

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
/** Smooth 0→1 between a and b seconds. */
const ramp = (t: number, a: number, b: number) => {
  const u = clamp01((t - a) / (b - a));
  return u * u * (3 - 2 * u);
};
/** 1 while inside [a, b], easing in and out over `edge` seconds. */
const window = (t: number, a: number, b: number, edge: number) => ramp(t, a, a + edge) * (1 - ramp(t, b - edge, b));
const wave = (t: number, hz: number, phase = 0) => Math.sin(2 * Math.PI * (hz * t + phase));
const pulse = (t: number, hz: number) => 0.5 - 0.5 * Math.cos(2 * Math.PI * hz * t);

const mixPose = (a: HandPose, b: HandPose, t: number) => blendPoses(a, b, clamp01(t));

/** A hand that rises into view, becomes `shape`, then relaxes and leaves. */
function formAndRelease(t: number, shape: HandPose, formAt: number, releaseAt: number): HandPose {
  const into = ramp(t, formAt, formAt + 0.7);
  const out = ramp(t, releaseAt, releaseAt + 0.6);
  return mixPose(mixPose(RELAXED, shape, into), OPEN, out);
}

function acts(): Act[] {
  const P = postures();
  return [
    {
      title: 'The rabbit',
      caption: 'A V for the ears, the thumb holding the other two fingers down.',
      duration: 8,
      expect: [{ kind: 'rabbit', from: 2.4, to: 6.6 }],
      hands: (t) => {
        const hop = Math.max(0, wave(t, 1.1)) * window(t, 3, 6.4, 0.3);
        const pose = formAndRelease(t, P.rabbit, 1.2, 6.8);
        // Ears twitch: a little sideways flick of each finger, out of step.
        const twitch = window(t, 2.6, 6.4, 0.3);
        const rabbit: HandPose = {
          ...pose,
          index: {
            ...pose.index,
            spread: pose.index.spread + 5 * twitch * wave(t, 2.3),
            mcp: pose.index.mcp + 14 * twitch * pulse(t, 0.7),
          },
          middle: { ...pose.middle, spread: pose.middle.spread - 4 * twitch * wave(t, 1.7, 0.3) },
        };
        return [
          {
            pose: rabbit,
            x: 0.3 + 0.35 * ramp(t, 2.8, 6.6),
            y: 1.0 - 0.52 * ramp(t, 0, 1.4) - 0.09 * hop + 0.52 * ramp(t, 7, 8),
            roll: -30 + 8 * wave(t, 0.4),
          },
        ];
      },
    },
    {
      title: 'The fox',
      caption: 'Index and little finger up; the other two touch the thumb. Open the thumb to talk.',
      duration: 8.5,
      expect: [{ kind: 'fox', from: 2.2, to: 7 }],
      hands: (t) => {
        const talk = window(t, 2.8, 6.6, 0.2) * pulse(t, 1.6);
        const pose = formAndRelease(t, mixPose(P.fox, P.foxOpen, talk), 1.1, 7.3);
        return [
          {
            pose,
            x: 0.6 - 0.12 * ramp(t, 2, 6),
            y: 1.02 - 0.52 * ramp(t, 0, 1.3) + 0.52 * ramp(t, 7.4, 8.5),
            roll: 14 * (1 - ramp(t, 7.2, 8)) + 10 * wave(t, 0.3),
          },
        ];
      },
    },
    {
      title: 'The dog',
      caption: 'A flat hand held sideways, thumb up for the ear. Drop the little finger to bark.',
      duration: 8,
      expect: [{ kind: 'dog', from: 2.2, to: 6.6 }],
      hands: (t) => {
        const bark = window(t, 3, 6.2, 0.15) * Math.max(0, wave(t, 1.8)) ** 0.6;
        const pose = formAndRelease(t, mixPose(P.dog, P.dogOpen, bark), 1, 6.9);
        // Ear flick: the thumb tips back now and then.
        const flick = window(t, 2.5, 6.2, 0.2) * Math.max(0, wave(t, 0.45)) ** 4;
        return [
          {
            pose: { ...pose, thumb: { ...pose.thumb, across: pose.thumb.across - 14 * flick } },
            x: 0.36 + 0.1 * ramp(t, 2.5, 6),
            y: 0.9 - 0.4 * ramp(t, 0, 1.4) + 0.48 * ramp(t, 7, 8),
            // From fingers-up, turn to point right (90°), nodding a little, and back up to leave.
            roll: 90 * (ramp(t, 0.2, 1.6) - ramp(t, 6.8, 7.8)) + 6 * wave(t, 0.5) * window(t, 2, 6.6, 0.4),
          },
        ];
      },
    },
    {
      title: 'The swan',
      caption: 'All the fingertips on the thumb make the beak; your arm is the neck.',
      duration: 8.5,
      expect: [{ kind: 'swan', from: 2.4, to: 7 }],
      hands: (t) => {
        const call = window(t, 4.4, 5.6, 0.2) * pulse(t, 1.4);
        const pose = formAndRelease(t, mixPose(P.swan, P.swanOpen, call), 1.2, 7.3);
        return [
          {
            pose,
            x: 0.66 - 0.32 * ramp(t, 2.2, 7),
            y: 1.0 - 0.58 * ramp(t, 0, 1.5) + 0.03 * wave(t, 0.5) + 0.58 * ramp(t, 7.4, 8.5),
            // The wrist bends so the beak points down and to the left.
            roll: -40 - 82 * ramp(t, 0.6, 1.8) + 8 * wave(t, 0.35),
            pitch: 15,
          },
        ];
      },
    },
    {
      title: 'The bird',
      caption: 'Two open hands, thumbs crossed. Bend your fingers to flap.',
      duration: 9,
      expect: [{ kind: 'bird', from: 2.6, to: 7.4 }],
      hands: (t) => {
        const flap = window(t, 3, 7.2, 0.3) * pulse(t, 1.5);
        const join = ramp(t, 0.4, 2);
        const lift = 0.12 * ramp(t, 3, 7) + 0.03 * wave(t, 0.75) * window(t, 3, 7.2, 0.4);
        const part = ramp(t, 7.6, 8.6);
        // Fingers bend at the knuckles to flap; the wrists stay put.
        const wing = (pose: HandPose): HandPose => ({
          ...pose,
          index: { ...pose.index, mcp: pose.index.mcp + 48 * flap, pip: pose.index.pip + 10 * flap },
          middle: { ...pose.middle, mcp: pose.middle.mcp + 50 * flap, pip: pose.middle.pip + 10 * flap },
          ring: { ...pose.ring, mcp: pose.ring.mcp + 50 * flap, pip: pose.ring.pip + 10 * flap },
          pinky: { ...pose.pinky, mcp: pose.pinky.mcp + 48 * flap, pip: pose.pinky.pip + 10 * flap },
        });
        const open = mixPose(RELAXED, OPEN, ramp(t, 0, 1));
        const cx = 0.5 + 0.06 * wave(t, 0.2) * window(t, 2.5, 7.5, 0.6);
        const cy = 0.78 - lift;
        // Each wrist sits a palm's width out from the centre, turned outwards,
        // so the thumbs meet in the middle.
        const spread = 0.062 + 0.2 * (1 - join) + 0.25 * part;
        return [
          // On a mirrored screen your left hand is on the left, its thumb pointing in.
          { pose: wing(open), x: cx - spread, y: cy + 0.25 * part, roll: -32, left: true },
          { pose: wing(open), x: cx + spread, y: cy + 0.25 * part, roll: 32, left: false },
        ];
      },
    },
    {
      title: 'Two at once',
      caption: 'Each hand can make its own puppet: here a rabbit meets a dog.',
      duration: 9,
      expect: [
        { kind: 'rabbit', from: 2.6, to: 7.4 },
        { kind: 'dog', from: 2.6, to: 7.4 },
      ],
      hands: (t) => {
        const bark = window(t, 4.2, 6.4, 0.15) * Math.max(0, wave(t, 1.6)) ** 0.6;
        const dog = formAndRelease(t, mixPose(P.dog, P.dogOpen, bark), 1.2, 7.8);
        const rabbit = formAndRelease(t, P.rabbit, 1.3, 7.8);
        const rise = (ramp(t, 0, 1.4) - ramp(t, 8, 9)) * 1.18;
        return [
          // The right hand, back to the camera, points left with its thumb up: the dog faces the rabbit.
          {
            pose: dog,
            x: 0.72,
            y: 1 - 0.38 * rise,
            roll: -90 * (ramp(t, 0.3, 1.6) - ramp(t, 7.7, 8.7)),
            yaw: 180,
            left: false,
          },
          // The left hand's rabbit, its thumb on the right on a mirrored screen, faces the dog.
          {
            pose: rabbit,
            x: 0.3,
            y: 1 - 0.4 * rise - 0.06 * Math.max(0, wave(t, 1.2)) * ramp(t, 3, 3.4),
            roll: 28,
            left: true,
          },
        ];
      },
    },
  ];
}

let cachedActs: Act[] | null = null;
/** The show, in order. */
export const SHOW = (): readonly Act[] => (cachedActs ??= acts());

/** Display-space ghost hand to a camera placement (the camera's raw image is not mirrored). */
export function toPlacement(h: GhostHand): Placement {
  return {
    x: 1 - h.x,
    y: h.y,
    distance: h.distance ?? 0.7,
    roll: -h.roll,
    yaw: h.yaw ?? 0,
    pitch: h.pitch ?? 0,
    left: h.left ?? false,
  };
}

/** Drops hands that are mostly off screen, as MediaPipe would not see them. */
export function visible(obs: HandObservation): boolean {
  let inside = 0;
  for (const p of obs.image) if (p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1) inside++;
  return inside >= 15;
}

export interface PerformerOptions {
  /** Standard deviation of per-landmark noise, in frame heights (real tracking jitters by about 0.001–0.003). */
  readonly jitter?: number;
  readonly seed?: number;
}

/** Plays the show as a stream of tracking frames, like a camera at 30 fps. */
export class GhostPerformer {
  private readonly rand: () => number;
  readonly jitter: number;

  constructor(options: PerformerOptions = {}) {
    this.jitter = options.jitter ?? 0;
    this.rand = mulberry32(options.seed ?? 7);
  }

  /** Total length of the show, seconds. */
  static get length(): number {
    return SHOW().reduce((s, a) => s + a.duration, 0);
  }

  /** Which act is on at `seconds` into the (looping) show, and how far into it. */
  static actAt(seconds: number): { readonly act: Act; readonly index: number; readonly t: number } {
    const show = SHOW();
    let t = ((seconds % GhostPerformer.length) + GhostPerformer.length) % GhostPerformer.length;
    for (let i = 0; i < show.length; i++) {
      const a = show[i]!;
      if (t < a.duration) return { act: a, index: i, t };
      t -= a.duration;
    }
    return { act: show[0]!, index: 0, t: 0 };
  }

  /** Seconds into the show at which act `index` starts. */
  static startOf(index: number): number {
    return SHOW()
      .slice(0, index)
      .reduce((s, a) => s + a.duration, 0);
  }

  /** The tracking frame at `seconds` into the show; `time` is the frame's timestamp in ms. */
  frame(seconds: number, time = seconds * 1000): TrackingFrame {
    const { act, t } = GhostPerformer.actAt(seconds);
    const hands = act
      .hands(t)
      .map((h) => ghostObservation(h.pose, toPlacement(h), WEBCAM))
      .filter(visible)
      .map((obs) => (this.jitter > 0 ? this.shake(obs) : obs));
    return { time, aspect: WEBCAM.width / WEBCAM.height, hands };
  }

  private shake(obs: HandObservation): HandObservation {
    const j = this.jitter;
    const aspect = WEBCAM.width / WEBCAM.height;
    const noise = obs.image.map(() => ({
      x: gaussian(this.rand) * j,
      y: gaussian(this.rand) * j,
      z: gaussian(this.rand) * j,
    }));
    return {
      ...obs,
      image: obs.image.map((p, i) => ({
        x: p.x + noise[i]!.x / aspect,
        y: p.y + noise[i]!.y,
        z: p.z + noise[i]!.z / aspect,
      })),
      shape: obs.shape.map((p, i) => ({ x: p.x + noise[i]!.x, y: p.y + noise[i]!.y, z: p.z + noise[i]!.z })),
    };
  }
}
