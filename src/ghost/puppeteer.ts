import type { TrackingFrame } from '../core/hand';
import type { PuppetKind } from '../core/poses';
import { blendPoses, ghostObservation, WEBCAM, type HandPose } from './handModel';
import { toPlacement, visible, type GhostHand } from './performer';
import { OPEN, postures } from './postures';

/**
 * Puppets without a camera: a ghost hand that follows the mouse or a finger
 * on the screen, making the chosen shadow. Pressing opens the mouth (or flaps
 * the wings). Its frames go through the same recogniser as a camera's.
 */
export interface PuppeteerState {
  readonly kind: PuppetKind;
  /** Where the puppet's head should be, 0..1 across and down the screen. */
  readonly x: number;
  readonly y: number;
  /** 0 closed … 1 wide open (eased by the caller). */
  readonly open: number;
  /** 0.6 (small, far from the lantern) … 1.6 (big, near it). */
  readonly size: number;
}

/** Wrist offsets that put each puppet's head near the pointer, in screen fractions at size 1. */
const OFFSET: Readonly<Record<PuppetKind, { readonly dx: number; readonly dy: number; readonly roll: number }>> = {
  rabbit: { dx: 0.02, dy: 0.16, roll: -20 },
  fox: { dx: 0, dy: 0.17, roll: 10 },
  dog: { dx: -0.12, dy: 0.02, roll: 90 },
  swan: { dx: 0.09, dy: -0.05, roll: -135 },
  bird: { dx: 0.062, dy: 0.13, roll: 32 },
};

function flap(pose: HandPose, amount: number): HandPose {
  const bend = (f: HandPose['index'], deg: number) => ({ ...f, mcp: f.mcp + deg * amount, pip: f.pip + 10 * amount });
  return {
    ...pose,
    index: bend(pose.index, 48),
    middle: bend(pose.middle, 50),
    ring: bend(pose.ring, 50),
    pinky: bend(pose.pinky, 48),
  };
}

export function puppeteerHands(state: PuppeteerState): GhostHand[] {
  const P = postures();
  const o = OFFSET[state.kind];
  const distance = 0.7 / state.size;
  const s = state.size;
  const x = state.x + o.dx * s;
  const y = state.y + o.dy * s;
  switch (state.kind) {
    case 'rabbit':
      return [
        {
          pose: blendPoses(P.rabbit, { ...P.rabbit, thumb: blendPoses(P.rabbit, OPEN, 0.5).thumb }, state.open),
          x,
          y,
          roll: o.roll,
          distance,
        },
      ];
    case 'fox':
      return [{ pose: blendPoses(P.fox, P.foxOpen, state.open), x, y, roll: o.roll, distance }];
    case 'dog':
      return [{ pose: blendPoses(P.dog, P.dogOpen, state.open), x, y, roll: o.roll, distance }];
    case 'swan':
      return [{ pose: blendPoses(P.swan, P.swanOpen, state.open), x, y, roll: o.roll, distance, pitch: 15 }];
    case 'bird': {
      const pose = flap(OPEN, state.open);
      return [
        { pose, x: state.x - o.dx * s, y, roll: -o.roll, distance, left: true },
        { pose, x: state.x + o.dx * s, y, roll: o.roll, distance, left: false },
      ];
    }
  }
}

export function puppeteerFrame(state: PuppeteerState, time: number): TrackingFrame {
  const hands = puppeteerHands(state)
    .map((h) => ghostObservation(h.pose, toPlacement(h), WEBCAM))
    .filter(visible);
  return { time, aspect: WEBCAM.width / WEBCAM.height, hands };
}
