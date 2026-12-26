import { add, cross, dot, length, normalize, scale, sub, vec3, type Vec3 } from '../core/vec';
import { LONG_FINGERS, observe, type HandObservation, type LongFinger } from '../core/hand';

/**
 * A kinematic model of a right hand that produces the same 21 landmarks as
 * MediaPipe. It drives the demo and the tests: the ghost hands go through the
 * very same recogniser and rig as a real camera.
 *
 * Model space is in metres with the wrist at the origin, the fingers along +y,
 * the thumb on the +x side and the palm facing +z. Joint angles are degrees.
 */

/** Joint angles for one of the four fingers. */
export interface FingerPose {
  /** Bend at the knuckle (MCP), towards the palm. */
  readonly mcp: number;
  /** Bend at the middle joint (PIP). */
  readonly pip: number;
  /** Bend at the end joint (DIP); defaults to two-thirds of the PIP, as real tendons couple them. */
  readonly dip?: number;
  /** Sideways swing at the knuckle, towards the thumb when positive. */
  readonly spread: number;
}

export interface ThumbPose {
  /** Swing of the thumb's base across the palm, towards the little finger. */
  readonly across: number;
  /** Swing of the thumb's base away from the palm, out of its plane (towards +z). */
  readonly lift: number;
  /** Bend at the thumb's knuckle (MCP). */
  readonly mcp: number;
  /** Bend at the thumb's end joint (IP). */
  readonly ip: number;
}

export interface HandPose {
  readonly thumb: ThumbPose;
  readonly index: FingerPose;
  readonly middle: FingerPose;
  readonly ring: FingerPose;
  readonly pinky: FingerPose;
}

/** Bone lengths in metres, from published hand anthropometry, rounded (an adult hand of average size). */
const BONES: Readonly<Record<LongFinger, readonly [number, number, number]>> = {
  index: [0.041, 0.024, 0.019],
  middle: [0.045, 0.028, 0.02],
  ring: [0.042, 0.027, 0.019],
  pinky: [0.033, 0.02, 0.018],
};
/** Knuckle positions and the direction each finger points at rest (degrees from +y, towards the thumb). */
const KNUCKLES: Readonly<Record<LongFinger, { readonly at: Vec3; readonly splay: number }>> = {
  index: { at: vec3(0.025, 0.086, 0), splay: 5 },
  middle: { at: vec3(0.004, 0.09, 0), splay: 0 },
  ring: { at: vec3(-0.015, 0.084, 0), splay: -5 },
  pinky: { at: vec3(-0.031, 0.074, 0), splay: -11 },
};
const THUMB_CMC = vec3(0.021, 0.026, 0.006);
const THUMB_BONES = [0.046, 0.034, 0.027] as const;

const D = Math.PI / 180;

/** Rotates v about the unit axis k by `deg` degrees (Rodrigues). */
function rotateAbout(v: Vec3, k: Vec3, deg: number): Vec3 {
  const a = deg * D;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)));
}

/** The 21 landmarks of a pose, in model space. */
export function handLandmarks(pose: HandPose): Vec3[] {
  const out: Vec3[] = new Array<Vec3>(21);
  out[0] = vec3(0, 0, 0);

  // Thumb. At rest it points up and out at 42° from the fingers, a little in front of the palm.
  let dir = normalize(vec3(Math.sin(42 * D), Math.cos(42 * D), 0.35));
  const palmNormal = vec3(0, 0, 1);
  // "across" turns it about the palm normal towards the little finger; "lift" raises it off the palm.
  dir = rotateAbout(dir, palmNormal, pose.thumb.across);
  const liftAxis = normalize(cross(dir, palmNormal));
  dir = normalize(rotateAbout(dir, liftAxis, -pose.thumb.lift));
  // The thumb bends towards the palm, about an axis across its nail.
  const bendAxis = normalize(cross(palmNormal, dir));
  out[1] = THUMB_CMC;
  out[2] = add(out[1], scale(dir, THUMB_BONES[0]));
  let d2 = rotateAbout(dir, bendAxis, -pose.thumb.mcp);
  out[3] = add(out[2], scale(d2, THUMB_BONES[1]));
  d2 = rotateAbout(d2, bendAxis, -pose.thumb.ip);
  out[4] = add(out[3], scale(d2, THUMB_BONES[2]));

  LONG_FINGERS.forEach((finger, n) => {
    const f = pose[finger];
    const { at, splay } = KNUCKLES[finger];
    const bones = BONES[finger];
    // Direction at rest, swung sideways in the palm plane.
    let d = rotateAbout(vec3(0, 1, 0), palmNormal, -(splay + f.spread));
    // Fingers curl towards the palm (+z), about the axis across the knuckle.
    const axis = normalize(cross(d, palmNormal));
    const base = 5 + n * 4;
    out[base] = at;
    d = rotateAbout(d, axis, -f.mcp);
    out[base + 1] = add(at, scale(d, bones[0]));
    d = rotateAbout(d, axis, -f.pip);
    out[base + 2] = add(out[base + 1]!, scale(d, bones[1]));
    d = rotateAbout(d, axis, -(f.dip ?? (f.pip * 2) / 3));
    out[base + 3] = add(out[base + 2]!, scale(d, bones[2]));
  });
  return out;
}

/** Where a hand is and which way it faces, relative to the camera. */
export interface Placement {
  /** Wrist position on screen, 0..1 across and down the raw (unmirrored) camera image. */
  readonly x: number;
  readonly y: number;
  /** Distance from the camera, metres. */
  readonly distance: number;
  /** Turn of the hand in the image plane, degrees, clockwise as the camera sees it (0: fingers up). */
  readonly roll: number;
  /** Turn about the vertical axis, degrees (0: palm to the camera). */
  readonly yaw: number;
  /** Tilt about the horizontal axis, degrees (positive: fingertips towards the camera). */
  readonly pitch: number;
  /** A left hand is a mirrored right hand. */
  readonly left: boolean;
}

export interface Camera {
  readonly width: number;
  readonly height: number;
  /** Horizontal field of view, degrees. Laptop webcams are about 60–70°. */
  readonly fov: number;
}

export const WEBCAM: Camera = { width: 1280, height: 720, fov: 65 };

/**
 * Places and projects model landmarks into raw camera image coordinates (x and
 * y 0..1, z MediaPipe-style relative depth with the wrist at 0, on the x
 * scale), exactly what MediaPipe's landmarker returns.
 */
export function project(model: readonly Vec3[], place: Placement, camera: Camera = WEBCAM): Vec3[] {
  const f = camera.width / 2 / Math.tan((camera.fov * D) / 2); // focal length, pixels
  // The camera looks down -z in its own frame; the palm faces +z, i.e. the camera.
  const yaw = place.yaw * D;
  const pitch = place.pitch * D;
  const roll = -place.roll * D;
  const placed = model.map((p0) => {
    let p = place.left ? vec3(-p0.x, p0.y, p0.z) : p0;
    // pitch about x, yaw about y, roll about z (the camera axis).
    p = vec3(p.x, p.y * Math.cos(pitch) - p.z * Math.sin(pitch), p.y * Math.sin(pitch) + p.z * Math.cos(pitch));
    p = vec3(p.x * Math.cos(yaw) + p.z * Math.sin(yaw), p.y, -p.x * Math.sin(yaw) + p.z * Math.cos(yaw));
    p = vec3(p.x * Math.cos(roll) - p.y * Math.sin(roll), p.x * Math.sin(roll) + p.y * Math.cos(roll), p.z);
    return p;
  });
  // Put the wrist where asked: back-project the screen position to the hand's distance.
  const cx = (place.x - 0.5) * camera.width;
  const cy = (place.y - 0.5) * camera.height;
  const wx = (cx * place.distance) / f;
  const wy = (-cy * place.distance) / f;
  // The camera looks along -z with +x to its right, so a right hand facing it
  // shows its thumb on the right of the raw image, as a real front camera does.
  const wristDepth = place.distance;
  return placed.map((p) => {
    const X = wx + p.x;
    const Y = wy + p.y;
    const depth = wristDepth - p.z;
    const u = camera.width / 2 + (f * X) / depth;
    const v = camera.height / 2 - (f * Y) / depth;
    return vec3(u / camera.width, v / camera.height, ((depth - wristDepth) * f) / wristDepth / camera.width);
  });
}

/** Linear blend of two poses, joint by joint. */
export function blendPoses(a: HandPose, b: HandPose, t: number): HandPose {
  const m = (x: number, y: number) => x + (y - x) * t;
  const finger = (fa: FingerPose, fb: FingerPose): FingerPose => ({
    mcp: m(fa.mcp, fb.mcp),
    pip: m(fa.pip, fb.pip),
    dip: m(fa.dip ?? (fa.pip * 2) / 3, fb.dip ?? (fb.pip * 2) / 3),
    spread: m(fa.spread, fb.spread),
  });
  return {
    thumb: {
      across: m(a.thumb.across, b.thumb.across),
      lift: m(a.thumb.lift, b.thumb.lift),
      mcp: m(a.thumb.mcp, b.thumb.mcp),
      ip: m(a.thumb.ip, b.thumb.ip),
    },
    index: finger(a.index, b.index),
    middle: finger(a.middle, b.middle),
    ring: finger(a.ring, b.ring),
    pinky: finger(a.pinky, b.pinky),
  };
}

export function blendPlacements(a: Placement, b: Placement, t: number): Placement {
  const m = (x: number, y: number) => x + (y - x) * t;
  return {
    x: m(a.x, b.x),
    y: m(a.y, b.y),
    distance: m(a.distance, b.distance),
    roll: m(a.roll, b.roll),
    yaw: m(a.yaw, b.yaw),
    pitch: m(a.pitch, b.pitch),
    left: t < 0.5 ? a.left : b.left,
  };
}

const THUMB_KEYS = ['across', 'lift', 'mcp', 'ip'] as const;

/**
 * Bends the thumb so its tip lands on `target` (model space), by coordinate
 * descent over its four angles within human limits. Used to make the fox's
 * snout, the rabbit's held fingers and the swan's beak actually meet.
 * Returns the pose and the remaining gap in metres.
 */
export function reachWithThumb(pose: HandPose, target: Vec3): { pose: HandPose; gap: number } {
  const limits: Readonly<Record<(typeof THUMB_KEYS)[number], readonly [number, number]>> = {
    across: [-25, 75],
    lift: [-30, 70],
    mcp: [-10, 70],
    ip: [-15, 85],
  };
  const gapOf = (t: ThumbPose) => length(sub(handLandmarks({ ...pose, thumb: t })[4]!, target));
  const descend = (start: ThumbPose): { thumb: ThumbPose; gap: number } => {
    let thumb = { ...start };
    let gap = gapOf(thumb);
    for (let step = 16; step >= 0.25; step /= 2) {
      let improved = true;
      while (improved) {
        improved = false;
        for (const key of THUMB_KEYS) {
          for (const sign of [1, -1]) {
            const [lo, hi] = limits[key];
            const trial = { ...thumb, [key]: Math.min(hi, Math.max(lo, thumb[key] + sign * step)) };
            const g = gapOf(trial);
            if (g < gap - 1e-7) {
              thumb = trial;
              gap = g;
              improved = true;
            }
          }
        }
      }
    }
    return { thumb, gap };
  };
  // A few starting points, as coordinate descent can stall in a local minimum.
  let best = descend(pose.thumb);
  for (const start of [
    { across: 40, lift: 20, mcp: 20, ip: 20 },
    { across: 10, lift: 40, mcp: 40, ip: 50 },
  ]) {
    if (best.gap < 0.002) break;
    const tried = descend(start);
    if (tried.gap < best.gap) best = tried;
  }
  return { pose: { ...pose, thumb: best.thumb }, gap: best.gap };
}

/**
 * A ghost hand as the app would see it from the camera: projected, then
 * converted exactly like a MediaPipe result (mirrored for display).
 */
export function ghostObservation(pose: HandPose, place: Placement, camera: Camera = WEBCAM): HandObservation {
  const raw = project(handLandmarks(pose), place, camera);
  // MediaPipe names handedness as if the raw image were mirrored, so a right hand reads "Left".
  return observe(raw, camera.width / camera.height, place.left ? 'Right' : 'Left', 0.98);
}
