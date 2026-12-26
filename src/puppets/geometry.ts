import { add2, length2, scale2, sub2, type Vec2 } from '../core/vec';

/**
 * A puppet's own coordinate frame on the screen: an origin, a unit length (the
 * hand's palm length, in pixels) and two axes. Puppets are drawn in local
 * units with +x the way the animal faces and +y up; the frame maps that onto
 * the screen, where y points down. A frame whose axes are mirrored draws the
 * animal facing the other way, which is how one drawing serves both hands.
 */
export interface Frame {
  readonly origin: Vec2;
  /** Screen vector of one local unit along +x (facing). */
  readonly ax: Vec2;
  /** Screen vector of one local unit along +y (up). */
  readonly ay: Vec2;
}

/** A frame from an origin, a facing direction, an up direction (both on screen) and a unit length. */
export function makeFrame(origin: Vec2, facing: Vec2, up: Vec2, unit: number): Frame {
  const f = normalize2(facing);
  // Make "up" exactly perpendicular to facing, keeping its side.
  let u = { x: -f.y, y: f.x };
  if (u.x * up.x + u.y * up.y < 0) u = { x: -u.x, y: -u.y };
  return { origin, ax: scale2(f, unit), ay: scale2(u, unit) };
}

export function normalize2(v: Vec2): Vec2 {
  const l = length2(v);
  return l === 0 ? { x: 1, y: 0 } : { x: v.x / l, y: v.y / l };
}

export const unitOf = (f: Frame): number => length2(f.ax);

/** True when the frame is mirrored, i.e. the animal faces left on the screen. */
export const mirrored = (f: Frame): boolean => f.ax.x * f.ay.y - f.ax.y * f.ay.x > 0;

export function toScreen(f: Frame, p: Vec2): Vec2 {
  return add2(f.origin, add2(scale2(f.ax, p.x), scale2(f.ay, p.y)));
}

export function toLocal(f: Frame, p: Vec2): Vec2 {
  const d = sub2(p, f.origin);
  const det = f.ax.x * f.ay.y - f.ax.y * f.ay.x;
  return {
    x: (d.x * f.ay.y - d.y * f.ay.x) / det,
    y: (f.ax.x * d.y - f.ax.y * d.x) / det,
  };
}

/** Sets a 2D context's transform so that drawing in local units lands in the frame. */
export function applyFrame(ctx: CanvasRenderingContext2D, f: Frame, base: DOMMatrix | null = null): void {
  const m = new DOMMatrix([f.ax.x, f.ax.y, f.ay.x, f.ay.y, f.origin.x, f.origin.y]);
  ctx.setTransform(base ? base.multiply(m) : m);
}

/** Linear interpolation between two frames (for morphing between puppets). */
export function lerpFrame(a: Frame, b: Frame, t: number): Frame {
  const l = (p: Vec2, q: Vec2) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  return { origin: l(a.origin, b.origin), ax: l(a.ax, b.ax), ay: l(a.ay, b.ay) };
}

// ── Paths ────────────────────────────────────────────────────────────────────

/**
 * A closed, smooth curve through the points (a Catmull-Rom spline drawn as
 * cubic Béziers). `tension` 0.5 is the classic spline; lower is tighter.
 */
export function smoothClosed(path: Path2D | CanvasRenderingContext2D, pts: readonly Vec2[], tension = 0.5): void {
  const n = pts.length;
  if (n < 3) return;
  path.moveTo(pts[0]!.x, pts[0]!.y);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!;
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % n]!;
    const p3 = pts[(i + 2) % n]!;
    const k = tension / 3;
    path.bezierCurveTo(
      p1.x + (p2.x - p0.x) * k,
      p1.y + (p2.y - p0.y) * k,
      p2.x - (p3.x - p1.x) * k,
      p2.y - (p3.y - p1.y) * k,
      p2.x,
      p2.y,
    );
  }
  path.closePath();
}

/** An open smooth curve through the points, continuing a path already begun at pts[0]. */
export function smoothOpen(path: Path2D | CanvasRenderingContext2D, pts: readonly Vec2[], tension = 0.5): void {
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(n - 1, i + 2)]!;
    const k = tension / 3;
    path.bezierCurveTo(
      p1.x + (p2.x - p0.x) * k,
      p1.y + (p2.y - p0.y) * k,
      p2.x - (p3.x - p1.x) * k,
      p2.y - (p3.y - p1.y) * k,
      p2.x,
      p2.y,
    );
  }
}

/**
 * The outline of a limb that runs along `spine` and is `widths[i]` wide at
 * spine point i, with rounded ends: ears, legs, tails, necks and fingers.
 * Returns the outline points (left side out, right side back) so callers can
 * fill them with {@link smoothClosed}.
 */
export function limbOutline(spine: readonly Vec2[], widths: readonly number[], capSteps = 3): Vec2[] {
  const n = spine.length;
  if (n < 2) return [];
  const normals: Vec2[] = spine.map((_, i) => {
    const a = spine[Math.max(0, i - 1)]!;
    const b = spine[Math.min(n - 1, i + 1)]!;
    const d = normalize2(sub2(b, a));
    return { x: -d.y, y: d.x };
  });
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const w = (widths[Math.min(i, widths.length - 1)] ?? 0) / 2;
    left.push(add2(spine[i]!, scale2(normals[i]!, w)));
    right.push(add2(spine[i]!, scale2(normals[i]!, -w)));
  }
  // Round caps: points on a half circle around each end.
  const cap = (centre: Vec2, normal: Vec2, w: number, outward: Vec2): Vec2[] => {
    const out: Vec2[] = [];
    for (let s = 1; s < capSteps; s++) {
      const a = (Math.PI * s) / capSteps;
      out.push(add2(centre, add2(scale2(normal, Math.cos(a) * w), scale2(outward, Math.sin(a) * w))));
    }
    return out;
  };
  const tipDir = normalize2(sub2(spine[n - 1]!, spine[n - 2]!));
  const baseDir = normalize2(sub2(spine[0]!, spine[1]!));
  const wTip = (widths[Math.min(n - 1, widths.length - 1)] ?? 0) / 2;
  const wBase = (widths[0] ?? 0) / 2;
  return [
    ...left,
    ...cap(spine[n - 1]!, normals[n - 1]!, wTip, tipDir),
    ...right.reverse(),
    ...cap(spine[0]!, scale2(normals[0]!, -1), wBase, baseDir),
  ];
}

/** Adds a smooth limb to a path. */
export function limb(path: Path2D, spine: readonly Vec2[], widths: readonly number[]): void {
  const outline = limbOutline(spine, widths);
  if (outline.length >= 3) smoothClosed(path, outline, 0.45);
}

/** Adds an ellipse to a path as its own closed sub-path. */
export function ellipse(path: Path2D, c: Vec2, rx: number, ry: number, rotation = 0): void {
  path.moveTo(c.x + rx * Math.cos(rotation), c.y + rx * Math.sin(rotation));
  path.ellipse(c.x, c.y, rx, ry, rotation, 0, Math.PI * 2);
  path.closePath();
}

/** Points along a quadratic Bézier, for spines that should bend smoothly. */
export function bend(a: Vec2, control: Vec2, b: Vec2, count: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const u = 1 - t;
    out.push({
      x: u * u * a.x + 2 * u * t * control.x + t * t * b.x,
      y: u * u * a.y + 2 * u * t * control.y + t * t * b.y,
    });
  }
  return out;
}

export const P = (x: number, y: number): Vec2 => ({ x, y });
