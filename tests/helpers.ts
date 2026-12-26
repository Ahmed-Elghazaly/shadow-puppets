import type { HandObservation, TrackingFrame } from '../src/core/hand';
import { measureHand } from '../src/core/features';
import { ghostObservation, WEBCAM, type HandPose, type Placement } from '../src/ghost/handModel';
import { toPlacement, type GhostHand } from '../src/ghost/performer';
import { coverTransform, toStage } from '../src/render/viewport';
import type { PuppetInput } from '../src/puppets/types';

/** A hand at a typical place in front of a laptop camera: centred, upright, 70 cm away. */
export const UPRIGHT: Placement = { x: 0.5, y: 0.7, distance: 0.7, roll: 0, yaw: 0, pitch: 0, left: false };

export const observeGhost = (pose: HandPose, place: Partial<Placement> = {}): HandObservation =>
  ghostObservation(pose, { ...UPRIGHT, ...place });

export const features = (pose: HandPose, place: Partial<Placement> = {}) => measureHand(observeGhost(pose, place));

/** A frame of ghost hands placed as the audience sees them (see GhostHand). */
export function ghostFrame(hands: readonly GhostHand[], timeMs: number): TrackingFrame {
  return {
    time: timeMs,
    aspect: WEBCAM.width / WEBCAM.height,
    hands: hands.map((h) => ghostObservation(h.pose, toPlacement(h))),
  };
}

/** A repeated frame, as a camera would deliver a held pose, at 30 fps. */
export function* hold(hands: readonly HandObservation[], fromMs: number, forMs: number, aspect = 16 / 9) {
  for (let t = fromMs; t < fromMs + forMs; t += 1000 / 30) yield { time: t, aspect, hands } as TrackingFrame;
}

export const STAGE = { width: 1280, height: 720 };

/** What a puppet would be drawn from: the hands in 1280×720 stage pixels. */
export function puppetInput(hands: readonly HandObservation[], aspect = 16 / 9): PuppetInput {
  const cover = coverTransform(aspect, STAGE.width, STAGE.height);
  return {
    hands: hands.map((h) => h.image.map((p) => toStage(cover, p))),
    features: hands.map(measureHand),
    stage: STAGE,
  };
}
