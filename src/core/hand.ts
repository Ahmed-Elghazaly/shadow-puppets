import { angleBetween, sub, type Vec3 } from './vec';

/**
 * The 21 hand landmarks, in the order MediaPipe's Hand Landmarker returns them.
 * https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker
 */
export const LM = {
  WRIST: 0,
  THUMB_CMC: 1,
  THUMB_MCP: 2,
  THUMB_IP: 3,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_DIP: 7,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_DIP: 11,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_DIP: 15,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_DIP: 19,
  PINKY_TIP: 20,
} as const;

export const LANDMARK_COUNT = 21;

export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
export const FINGERS: readonly FingerName[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];
/** The four fingers, without the thumb. */
export const LONG_FINGERS = ['index', 'middle', 'ring', 'pinky'] as const;
export type LongFinger = (typeof LONG_FINGERS)[number];

/** Each finger's joints from its base to its tip. */
export const FINGER_JOINTS: Readonly<Record<FingerName, readonly [number, number, number, number]>> = {
  thumb: [LM.THUMB_CMC, LM.THUMB_MCP, LM.THUMB_IP, LM.THUMB_TIP],
  index: [LM.INDEX_MCP, LM.INDEX_PIP, LM.INDEX_DIP, LM.INDEX_TIP],
  middle: [LM.MIDDLE_MCP, LM.MIDDLE_PIP, LM.MIDDLE_DIP, LM.MIDDLE_TIP],
  ring: [LM.RING_MCP, LM.RING_PIP, LM.RING_DIP, LM.RING_TIP],
  pinky: [LM.PINKY_MCP, LM.PINKY_PIP, LM.PINKY_DIP, LM.PINKY_TIP],
};

export const tipOf = (finger: FingerName): number => FINGER_JOINTS[finger][3];
export const baseOf = (finger: FingerName): number => FINGER_JOINTS[finger][0];

/** Bones, for drawing a skeleton or a hand's own shadow. */
export const HAND_BONES: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [9, 10], [10, 11], [11, 12],
  [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
]; // prettier-ignore

/** One tracked hand in one video frame. */
export interface HandObservation {
  /**
   * Landmarks in display space: x and y run 0..1 across the mirrored video
   * frame (y downwards), so the shadow moves the way a mirror image would.
   */
  readonly image: readonly Vec3[];
  /**
   * The same landmarks with every axis in one unit, the frame's height: x is
   * 0..aspect, y is 0..1, and z is MediaPipe's relative depth on the x scale.
   * Angles and distance ratios are measured on these. (MediaPipe's metric
   * "world" landmarks fold badly for some views of the back of the hand; see
   * docs/RECOGNITION.md.)
   */
  readonly shape: readonly Vec3[];
  /** MediaPipe's handedness guess as the person sees themselves: "Left", "Right" or "Unknown". */
  readonly handedness: string;
  readonly score: number;
}

export interface TrackingFrame {
  /** Milliseconds, monotonic (performance.now() or a simulated clock). */
  readonly time: number;
  /** Width / height of the video frame the landmarks came from. */
  readonly aspect: number;
  readonly hands: readonly HandObservation[];
}

/**
 * How bent a finger is, in degrees: about 10–40 for a straight finger and
 * 170–260 for a tight fist. It sums the bend at each joint. For the four
 * fingers the first segment is measured against the wrist→knuckle line, so
 * bending at the knuckle counts. For the thumb, whose base moves with the
 * palm, only the two outer joints count.
 */
export function fingerFlexion(points: readonly Vec3[], finger: FingerName): number {
  const [a, b, c, d] = FINGER_JOINTS[finger];
  const pa = points[a]!;
  const pb = points[b]!;
  const pc = points[c]!;
  const pd = points[d]!;
  const bc = sub(pc, pb);
  const cd = sub(pd, pc);
  if (finger === 'thumb') return angleBetween(sub(pb, pa), bc) + angleBetween(bc, cd);
  const ab = sub(pb, pa);
  return angleBetween(sub(pa, points[LM.WRIST]!), ab) + angleBetween(ab, bc) + angleBetween(bc, cd);
}

/**
 * Converts landmarks from MediaPipe's raw (unmirrored) image coordinates, x
 * and y 0..1, into an observation. Used for the camera and for test fixtures.
 */
export function observe(
  raw: readonly { readonly x: number; readonly y: number; readonly z: number }[],
  aspect: number,
  rawHandedness: string,
  score: number,
): HandObservation {
  return {
    image: raw.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })),
    shape: raw.map((p) => ({ x: (1 - p.x) * aspect, y: p.y, z: p.z * aspect })),
    // MediaPipe labels handedness as if the image were already mirrored; a raw
    // front-camera image is not, so swap the labels for the mirrored view.
    handedness: rawHandedness === 'Left' ? 'Right' : rawHandedness === 'Right' ? 'Left' : 'Unknown',
    score,
  };
}
