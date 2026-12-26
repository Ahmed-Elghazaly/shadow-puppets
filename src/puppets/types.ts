import type { Vec2 } from '../core/vec';
import type { HandFeatures } from '../core/features';
import type { Frame } from './geometry';
import type { Life } from './life';

/** What a puppet is made from: its hand(s), in screen pixels, and their measured features. */
export interface PuppetInput {
  /** One array of 21 landmarks per hand, in stage pixels (y down). */
  readonly hands: readonly (readonly Vec2[])[];
  readonly features: readonly HandFeatures[];
  /** Stage size in pixels, for things that live in the scene (water, the floor). */
  readonly stage: { readonly width: number; readonly height: number };
}

import type { Sketch } from './sketch';

/** A puppet's silhouette for one frame. */
export type Silhouette = Sketch;

/** How a puppet is posed this frame, measured from the hand. */
export interface PuppetRig {
  /** The head's frame. */
  readonly frame: Frame;
  /** How open the mouth, beak or jaw is, 0..1 (for the bird: how far the wings are folded). */
  readonly mouth: number;
}

export interface Puppet<R extends PuppetRig = PuppetRig> {
  /** Measures the pose from the hand(s). Pure. */
  rig(input: PuppetInput): R;
  /**
   * Adds the silhouette to `out`, advancing the puppet's springs by `dt`
   * seconds. `grow` (0..1) is how far the animal has appeared: bodies and
   * tails grow in from the hand as it rises.
   */
  draw(out: Silhouette, rig: R, input: PuppetInput, life: Life, dt: number, grow: number): void;
}
