import { clamp, type Vec2 } from '../core/vec';

/**
 * Smooth pseudo-random noise in −1..1: a sum of incommensurate sines, so it
 * never visibly repeats and costs nothing.
 */
export function flickerNoise(t: number, seed = 0): number {
  return (
    0.5 * Math.sin(t * 1.7 + seed) + 0.3 * Math.sin(t * 4.3 + 1.3 + seed * 2) + 0.2 * Math.sin(t * 9.1 + 2.1 + seed * 3)
  );
}

/**
 * A lantern's light: brightness dips by up to about 6 %, with the occasional
 * gutter, and the flame sways a few millimetres, which moves every shadow a
 * little (more for hands nearer the flame).
 */
export function lanternFlicker(t: number): { readonly brightness: number; readonly sway: Vec2 } {
  const n = flickerNoise(t);
  const gutter = Math.max(0, flickerNoise(t * 0.37, 5) - 0.75) * 0.25;
  return {
    brightness: clamp(1 - 0.03 * (n + 1) - gutter, 0.85, 1),
    sway: { x: flickerNoise(t * 0.8, 9), y: 0.5 * flickerNoise(t * 0.6, 13) },
  };
}

/**
 * Penumbra width in CSS pixels for a hand whose palm is `unit` device pixels
 * long on a stage `height` device pixels tall. A shadow grows and softens
 * together as the hand moves towards the lantern (away from the screen), so
 * the blur follows the shadow's size: about 1 px for a small, sharp shadow,
 * up to 7 px for a hand right at the flame.
 */
export function shadowBlur(unit: number, height: number): number {
  const relative = unit / Math.max(1, height); // 0.1 small … 0.35 huge
  return clamp(0.7 + (relative - 0.1) * 22, 0.7, 7);
}
