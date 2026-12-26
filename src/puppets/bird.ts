import { add2, clamp, scale2, sub2, type Vec2 } from '../core/vec';
import { LM } from '../core/hand';
import { makeFrame, normalize2, P, toScreen, unitOf } from './geometry';
import { convexHull, inflate, palmUnit } from './handShadow';
import type { Puppet, PuppetInput, PuppetRig, Silhouette } from './types';
import type { Life } from './life';

/**
 * The bird, made of both hands. Each of your fingers is one of its long
 * flight feathers, so bending them folds the wings and spreading them fans
 * the feathers; each palm is the covert feathers at a wing's root. The
 * thumbs, crossed in the middle, are its neck and head, and a tail fans out
 * between your wrists.
 */

export interface BirdRig extends PuppetRig {
  /** Screen landmarks of the hand on the left of the screen, then the right. */
  readonly left: readonly Vec2[];
  readonly right: readonly Vec2[];
}

const xy = (p: Vec2): Vec2 => ({ x: p.x, y: p.y });
const FEATHERS = [
  [LM.INDEX_MCP, LM.INDEX_PIP, LM.INDEX_DIP, LM.INDEX_TIP],
  [LM.MIDDLE_MCP, LM.MIDDLE_PIP, LM.MIDDLE_DIP, LM.MIDDLE_TIP],
  [LM.RING_MCP, LM.RING_PIP, LM.RING_DIP, LM.RING_TIP],
  [LM.PINKY_MCP, LM.PINKY_PIP, LM.PINKY_DIP, LM.PINKY_TIP],
] as const;

export const bird: Puppet<BirdRig> = {
  rig(input: PuppetInput): BirdRig {
    const [a, b] = input.hands.map((h) => h.map(xy)) as [Vec2[], Vec2[]];
    const [left, right] = a[LM.WRIST]!.x <= b[LM.WRIST]!.x ? [a, b] : [b, a];
    const u = (palmUnit(left) + palmUnit(right)) / 2;
    const thumbs = scale2(add2(left[LM.THUMB_TIP]!, right[LM.THUMB_TIP]!), 0.5);
    const wrists = scale2(add2(left[LM.WRIST]!, right[LM.WRIST]!), 0.5);
    const up = sub2(thumbs, wrists);
    // Looks to the right, banking with the hands.
    const frame = makeFrame(
      thumbs,
      { x: -up.y, y: up.x }.x >= 0 ? { x: -up.y, y: up.x } : { x: up.y, y: -up.x },
      up,
      u,
    );
    const fold =
      input.features.reduce((s, f) => s + (f.flex.index + f.flex.middle + f.flex.ring + f.flex.pinky) / 4, 0) /
      Math.max(1, input.features.length);
    return { frame, mouth: clamp((fold - 30) / 70, 0, 1), left, right };
  },

  draw(out: Silhouette, rig: BirdRig, _input: PuppetInput, life: Life, dt: number, grow: number): void {
    const f = rig.frame;
    const u = unitOf(f);
    const g = clamp(grow, 0, 1);
    for (const hand of [rig.left, rig.right]) wing(out, hand, u, g);
    // Body: from between the thumbs' roots down towards the wrists.
    const shoulders = scale2(add2(rig.left[LM.THUMB_MCP]!, rig.right[LM.THUMB_MCP]!), 0.5);
    const wrists = scale2(add2(rig.left[LM.WRIST]!, rig.right[LM.WRIST]!), 0.5);
    const along = sub2(wrists, shoulders);
    const len = Math.max(u * 0.6, Math.hypot(along.x, along.y));
    const down = normalize2(along);
    const body = makeFrame(shoulders, down, { x: -down.y, y: down.x }, len);
    out.in(body, () => {
      out.blob([
        P(-0.35, 0),
        P(0.05, 0.3),
        P(0.55, 0.26),
        P(0.95, 0.12),
        P(1.05, 0),
        P(0.95, -0.12),
        P(0.55, -0.26),
        P(0.05, -0.3),
      ]);
    });
    // Tail: five feathers fanning out past the wrists, swaying as it flies.
    if (g > 0.02) {
      const sway = life.spring('tail', 0, 1.5, 0.5).step(clamp(life.velocity.x * 0.15, -0.35, 0.35), dt);
      const root = toScreen(body, P(0.9, 0));
      for (let i = -2; i <= 2; i++) {
        const angle = Math.atan2(down.y, down.x) + i * 0.17 + sway;
        const tip = add2(
          root,
          scale2({ x: Math.cos(angle), y: Math.sin(angle) }, u * (0.75 + 0.1 * (2 - Math.abs(i))) * g),
        );
        out.limb([root, scale2(add2(root, tip), 0.5), tip], [u * 0.16, u * 0.19, u * 0.1]);
      }
    }
    // Head on the crossed thumbs: round, with a short beak.
    out.in(f, () => {
      out.oval(P(0, 0.24), 0.3, 0.27);
      out.blob([P(0.2, 0.34), P(0.56, 0.22), P(0.22, 0.13)], 0.2);
      out.limb([P(0, -0.25), P(0, 0.05), P(0, 0.2)], [0.36, 0.3, 0.3]);
      const shut = life.blink.closed(life.clock);
      out.hole(P(0.1, 0.3), 0.055, Math.max(0.008, 0.055 * (1 - shut)));
    });
  },
};

/**
 * One wing: covert feathers over the palm, a long flight feather along each
 * finger with a shorter one fanned in between each pair (so four fingers make
 * seven primaries), and secondaries back towards the body.
 */
function wing(out: Silhouette, hand: readonly Vec2[], u: number, g: number): void {
  const palmIds = [LM.WRIST, LM.THUMB_CMC, LM.THUMB_MCP, LM.INDEX_MCP, LM.MIDDLE_MCP, LM.RING_MCP, LM.PINKY_MCP];
  out.blob(inflate(convexHull(palmIds.map((i) => hand[i]!)), u * 0.16), 0.4);
  const spines = FEATHERS.map((ids) => ids.map((i) => hand[i]!));
  const feather = (spine: readonly Vec2[], reach: number, width: number) => {
    const [, , c, d] = spine as [Vec2, Vec2, Vec2, Vec2];
    // Each feather reaches a little past its fingertip, more so as the bird appears.
    const tip = add2(d, scale2(normalize2(sub2(d, c)), u * reach * (0.4 + 0.6 * g)));
    out.limb([...spine, tip], [0.22 * width * u, 0.3 * width * u, 0.3 * width * u, 0.24 * width * u, 0.03 * u]);
  };
  spines.forEach((spine) => {
    feather(spine, 0.45, 1);
  });
  for (let k = 0; k < spines.length - 1; k++) {
    const between = spines[k]!.map((p, i) => scale2(add2(p, spines[k + 1]![i]!), 0.5));
    feather(between, 0.25, 0.9);
  }
  // Secondaries: shorter feathers from the little-finger side of the palm back towards the wrist.
  const knuckle = hand[LM.PINKY_MCP]!;
  const wrist = hand[LM.WRIST]!;
  const outward = normalize2(sub2(hand[LM.PINKY_TIP]!, knuckle));
  for (let k = 1; k <= 3; k++) {
    const root = add2(knuckle, scale2(sub2(wrist, knuckle), k * 0.25));
    const length = u * (0.7 - k * 0.12) * g;
    if (length <= 1) continue;
    const tip = add2(root, scale2(outward, length));
    out.limb([root, scale2(add2(root, tip), 0.5), tip], [0.24 * u, 0.24 * u, 0.04 * u]);
  }
}
