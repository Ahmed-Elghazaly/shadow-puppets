import type { Vec2 } from '../core/vec';

/**
 * Where the camera frame lands on the stage when it is scaled to cover it
 * (like CSS object-fit: cover): the shadows line up with the hands, and a
 * hand at the edge of the frame is at the edge of the screen.
 */
export interface Cover {
  /** Pixels per frame height. */
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly aspect: number;
}

export function coverTransform(aspect: number, width: number, height: number): Cover {
  const scale = Math.max(width / aspect, height);
  return { scale, aspect, offsetX: (width - aspect * scale) / 2, offsetY: (height - scale) / 2 };
}

/** A display-space point (x and y 0..1 across the mirrored frame) to stage pixels. */
export function toStage(c: Cover, p: { readonly x: number; readonly y: number }): Vec2 {
  return { x: c.offsetX + p.x * c.aspect * c.scale, y: c.offsetY + p.y * c.scale };
}

/** A stage pixel back to display space (used by the mouse puppets). */
export function fromStage(c: Cover, p: Vec2): Vec2 {
  return { x: (p.x - c.offsetX) / (c.aspect * c.scale), y: (p.y - c.offsetY) / c.scale };
}
