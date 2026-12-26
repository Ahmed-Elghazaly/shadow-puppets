/**
 * Just enough of Path2D and DOMMatrix for the puppets' drawing code to run in
 * Node. The fake path records every point it is given (control points
 * included, transformed by any matrix), so tests can check where a
 * silhouette's parts are: whether a rabbit's ear really reaches the fingertip,
 * whether an eye is inside its head.
 */

type Pt = { x: number; y: number };

export class FakeMatrix {
  constructor(public readonly m: readonly number[] = [1, 0, 0, 1, 0, 0]) {}
  get a() {
    return this.m[0]!;
  }
  get b() {
    return this.m[1]!;
  }
  get c() {
    return this.m[2]!;
  }
  get d() {
    return this.m[3]!;
  }
  get e() {
    return this.m[4]!;
  }
  get f() {
    return this.m[5]!;
  }
  apply(p: Pt): Pt {
    return { x: this.a * p.x + this.c * p.y + this.e, y: this.b * p.x + this.d * p.y + this.f };
  }
  /** this × other (other applied first), as DOMMatrix.multiply. */
  multiply(o: FakeMatrix): FakeMatrix {
    const [a, b, c, d, e, f] = this.m as [number, number, number, number, number, number];
    const [A, B, C, D, E, F] = o.m as [number, number, number, number, number, number];
    return new FakeMatrix([
      a * A + c * B,
      b * A + d * B,
      a * C + c * D,
      b * C + d * D,
      a * E + c * F + e,
      b * E + d * F + f,
    ]);
  }
  translate(x = 0, y = 0): FakeMatrix {
    return this.multiply(new FakeMatrix([1, 0, 0, 1, x, y]));
  }
  rotate(deg = 0): FakeMatrix {
    const r = (deg * Math.PI) / 180;
    return this.multiply(new FakeMatrix([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]));
  }
}

export class FakePath {
  readonly points: Pt[] = [];
  moveTo(x: number, y: number) {
    this.points.push({ x, y });
  }
  lineTo(x: number, y: number) {
    this.points.push({ x, y });
  }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) {
    this.points.push({ x: a, y: b }, { x: c, y: d }, { x, y });
  }
  quadraticCurveTo(a: number, b: number, x: number, y: number) {
    this.points.push({ x: a, y: b }, { x, y });
  }
  ellipse(x: number, y: number, rx: number, ry: number, rot: number) {
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * Math.PI * 2;
      const ex = rx * Math.cos(t);
      const ey = ry * Math.sin(t);
      this.points.push({
        x: x + ex * Math.cos(rot) - ey * Math.sin(rot),
        y: y + ex * Math.sin(rot) + ey * Math.cos(rot),
      });
    }
  }
  arc(x: number, y: number, r: number) {
    this.ellipse(x, y, r, r, 0);
  }
  closePath() {}
  addPath(p: FakePath, m?: FakeMatrix) {
    for (const q of p.points) this.points.push(m ? m.apply(q) : q);
  }
}

export function installCanvasShim(): void {
  const g = globalThis as Record<string, unknown>;
  g.Path2D ??= FakePath;
  g.DOMMatrix ??= FakeMatrix;
}

export interface Box {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export function boxOf(paths: readonly unknown[]): Box {
  const pts = paths.flatMap((p) => (p as FakePath).points);
  return {
    minX: Math.min(...pts.map((p) => p.x)),
    maxX: Math.max(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxY: Math.max(...pts.map((p) => p.y)),
  };
}

/** Shortest distance from a point to any recorded point of the paths. */
export function nearest(paths: readonly unknown[], q: Pt): number {
  let best = Infinity;
  for (const p of paths)
    for (const r of (p as FakePath).points) best = Math.min(best, Math.hypot(r.x - q.x, r.y - q.y));
  return best;
}
