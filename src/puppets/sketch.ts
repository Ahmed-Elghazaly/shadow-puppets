import type { Vec2 } from '../core/vec';
import { ellipse, limb, smoothClosed, type Frame } from './geometry';

/** A frame as a canvas matrix: local units in, screen pixels out. */
export function frameMatrix(f: Frame): DOMMatrix {
  return new DOMMatrix([f.ax.x, f.ax.y, f.ay.x, f.ay.y, f.origin.x, f.origin.y]);
}

/**
 * Collects a silhouette as separate closed shapes, each filled on its own.
 * A shadow is the union of its parts, and filling them one by one gets that
 * right whatever way round each outline runs (one combined path would leave
 * light holes wherever two parts of opposite winding overlap).
 */
export class Sketch {
  readonly parts: Path2D[] = [];
  readonly holes: Path2D[] = [];
  private matrix: DOMMatrix | null = null;

  /** Draws `fn` in a frame (or under a matrix), then restores the previous one. */
  in(frame: Frame | DOMMatrix, fn: () => void): void {
    const saved = this.matrix;
    const m = frame instanceof DOMMatrix ? frame : frameMatrix(frame);
    this.matrix = saved ? saved.multiply(m) : m;
    try {
      fn();
    } finally {
      this.matrix = saved;
    }
  }

  private push(list: Path2D[], build: (p: Path2D) => void): void {
    const local = new Path2D();
    build(local);
    if (!this.matrix) {
      list.push(local);
      return;
    }
    const placed = new Path2D();
    placed.addPath(local, this.matrix);
    list.push(placed);
  }

  /** A smooth closed blob through the points. */
  blob(points: readonly Vec2[], tension = 0.5): void {
    if (points.length >= 3)
      this.push(this.parts, (p) => {
        smoothClosed(p, points, tension);
      });
  }

  /** A tapered, round-ended limb along a spine. */
  limb(spine: readonly Vec2[], widths: readonly number[]): void {
    if (spine.length >= 2)
      this.push(this.parts, (p) => {
        limb(p, spine, widths);
      });
  }

  oval(centre: Vec2, rx: number, ry: number, rotation = 0): void {
    this.push(this.parts, (p) => {
      ellipse(p, centre, rx, ry, rotation);
    });
  }

  /** A hole cut out of the finished silhouette (an eye). */
  hole(centre: Vec2, rx: number, ry: number, rotation = 0): void {
    this.push(this.holes, (p) => {
      ellipse(p, centre, rx, ry, rotation);
    });
  }

  /** A hole of any shape. */
  holeBlob(points: readonly Vec2[], tension = 0.5): void {
    if (points.length >= 3)
      this.push(this.holes, (p) => {
        smoothClosed(p, points, tension);
      });
  }
}
