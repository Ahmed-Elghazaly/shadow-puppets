import { add2, centroid, distance2, scale2, sub2, type Vec2 } from '../core/vec';
import { LM } from '../core/hand';
import { normalize2 } from './geometry';
import type { Sketch } from './sketch';

/**
 * The shadow of the hand itself: what you see before (and between) puppets,
 * and what each puppet grows out of. Fingers are tapered limbs along the
 * tracked joints, the palm a smoothed hull, and the forearm runs off the edge
 * of the screen the way a real arm's shadow does.
 */

/** Finger widths at the knuckle, as a fraction of the palm length (wrist to middle knuckle). */
const WIDTH = { thumb: 0.24, index: 0.2, middle: 0.205, ring: 0.19, pinky: 0.165 } as const;

const xy = (p: { readonly x: number; readonly y: number }): Vec2 => ({ x: p.x, y: p.y });

/** Palm length on screen, in pixels: the unit every puppet is sized by. */
export const palmUnit = (pts: readonly Vec2[]): number => Math.max(1, distance2(pts[LM.WRIST]!, pts[LM.MIDDLE_MCP]!));

/** Convex hull (Andrew's monotone chain), counter-clockwise on a y-down screen. */
export function convexHull(points: readonly Vec2[]): Vec2[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Vec2[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Vec2[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** Pushes each point of a closed outline away from its centre by `by` pixels. */
export function inflate(points: readonly Vec2[], by: number): Vec2[] {
  const c = centroid(points.map((p) => ({ ...p, z: 0 })));
  return points.map((p) => add2(p, scale2(normalize2(sub2(p, c)), by)));
}

export interface HandShadowOptions {
  /** Draw the forearm out to the edge (true) or stop at the wrist. */
  readonly arm?: boolean;
  /** How far to extend the arm, in pixels. */
  readonly armLength?: number;
}

/** Adds the whole hand silhouette to a sketch. Points are in screen pixels. */
export function handShadow(out: Sketch, points: readonly Vec2[], options: HandShadowOptions = {}): void {
  const pts = points.map(xy);
  const u = palmUnit(pts);
  const at = (i: number) => pts[i]!;

  // Palm: the hull of the wrist, thumb base and knuckles, a little fuller than the joints.
  const palmIds = [LM.WRIST, LM.THUMB_CMC, LM.THUMB_MCP, LM.INDEX_MCP, LM.MIDDLE_MCP, LM.RING_MCP, LM.PINKY_MCP];
  const hull = inflate(convexHull(palmIds.map(at)), u * 0.11);
  out.blob(hull, 0.35);

  const finger = (ids: readonly number[], w: number) => {
    const spine = ids.map(at);
    out.limb(spine, [w * u, w * 0.95 * u, w * 0.86 * u, w * 0.76 * u]);
  };
  finger([LM.THUMB_CMC, LM.THUMB_MCP, LM.THUMB_IP, LM.THUMB_TIP], WIDTH.thumb);
  finger([LM.INDEX_MCP, LM.INDEX_PIP, LM.INDEX_DIP, LM.INDEX_TIP], WIDTH.index);
  finger([LM.MIDDLE_MCP, LM.MIDDLE_PIP, LM.MIDDLE_DIP, LM.MIDDLE_TIP], WIDTH.middle);
  finger([LM.RING_MCP, LM.RING_PIP, LM.RING_DIP, LM.RING_TIP], WIDTH.ring);
  finger([LM.PINKY_MCP, LM.PINKY_PIP, LM.PINKY_DIP, LM.PINKY_TIP], WIDTH.pinky);

  if (options.arm !== false) arm(out, pts, options.armLength ?? u * 8);
}

/** The forearm: from the wrist, away from the knuckles, widening a little towards the elbow. */
export function arm(out: Sketch, pts: readonly Vec2[], length: number): void {
  const u = palmUnit(pts);
  const wrist = pts[LM.WRIST]!;
  const knuckles = centroid(
    [LM.INDEX_MCP, LM.MIDDLE_MCP, LM.RING_MCP, LM.PINKY_MCP].map((i) => ({ ...pts[i]!, z: 0 })),
  );
  const dir = normalize2(sub2(wrist, knuckles));
  const start = add2(wrist, scale2(dir, -u * 0.15));
  const spine = [0, 0.33, 0.66, 1].map((t) => add2(start, scale2(dir, t * length)));
  out.limb(spine, [u * 0.72, u * 0.86, u * 0.98, u * 1.08]);
}
