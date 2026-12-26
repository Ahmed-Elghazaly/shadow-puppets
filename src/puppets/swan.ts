import { add2, angleDiff, centroid, clamp, heading, length2, scale2, sub2, type Vec2 } from '../core/vec';
import { LM } from '../core/hand';
import { bend, makeFrame, mirrored, P, toScreen, unitOf } from './geometry';
import { palmUnit } from './handShadow';
import type { Puppet, PuppetInput, PuppetRig, Silhouette } from './types';
import type { Life } from './life';

/**
 * The swan. Your fingertips are the upper beak and your thumb the lower one,
 * so it opens when you part them; your knuckles are the back of its head and
 * your forearm its long neck, curving down to a body that floats on a water
 * line near the foot of the screen and glides after you.
 */

export interface SwanRig extends PuppetRig {
  /** Beak opening, radians. */
  readonly beak: number;
  /** How far the beak reaches, local units. */
  readonly reach: number;
  /** The wrist, screen pixels: where the neck runs down from. */
  readonly wrist: Vec2;
}

const xy = (p: Vec2): Vec2 => ({ x: p.x, y: p.y });

export const swan: Puppet<SwanRig> = {
  rig(input: PuppetInput): SwanRig {
    const pts = input.hands[0]!.map(xy);
    const u = palmUnit(pts);
    const crown = centroid([LM.INDEX_MCP, LM.MIDDLE_MCP, LM.RING_MCP, LM.PINKY_MCP].map((i) => ({ ...pts[i]!, z: 0 })));
    const upper = scale2(add2(pts[LM.INDEX_TIP]!, pts[LM.MIDDLE_TIP]!), 0.5);
    const thumb = pts[LM.THUMB_TIP]!;
    const tip = scale2(add2(upper, thumb), 0.5);
    const forward = sub2(tip, crown);
    // The top of the head is the side away from the thumb.
    const away = sub2(upper, thumb);
    const across = { x: -forward.y, y: forward.x };
    const up = across.x * away.x + across.y * away.y >= 0 ? across : scale2(across, -1);
    const frame = makeFrame(xy(crown), forward, up, u * 0.85);
    const beak = clamp(Math.abs(angleDiff(heading(sub2(upper, crown)), heading(sub2(thumb, crown)))) - 0.1, 0, 0.6);
    return {
      frame,
      mouth: clamp(beak / 0.45, 0, 1),
      beak,
      reach: clamp(length2(forward) / (u * 0.85), 0.9, 1.7),
      wrist: pts[LM.WRIST]!,
    };
  },

  draw(out: Silhouette, rig: SwanRig, input: PuppetInput, life: Life, dt: number, grow: number): void {
    const f = rig.frame;
    const r = rig.reach;
    out.in(f, () => {
      // Head: a smooth oval and the knob at the root of the beak.
      out.blob([
        P(-0.42, 0.0),
        P(-0.25, 0.3),
        P(0.15, 0.36),
        P(0.45, 0.2),
        P(0.55, -0.05),
        P(0.3, -0.28),
        P(-0.1, -0.3),
        P(-0.38, -0.2),
      ]);
      out.oval(P(0.5, 0.14), 0.1, 0.09);
      // A long beak in two halves, parting at the hinge.
      const hinge = (deg: number) => new DOMMatrix().translate(0.42, -0.04).rotate(deg).translate(-0.42, 0.04);
      out.in(hinge((rig.beak * 0.25 * 180) / Math.PI), () => {
        out.blob([P(0.38, 0.17), P(r * 0.75, 0.05), P(r, -0.04), P(r * 0.75, -0.05), P(0.42, -0.05)], 0.35);
      });
      out.in(hinge((-rig.beak * 0.45 * 180) / Math.PI), () => {
        out.blob([P(0.42, -0.04), P(r * 0.7, -0.06), P(r * 0.9, -0.1), P(r * 0.65, -0.16), P(0.38, -0.2)], 0.35);
      });
      const shut = life.blink.closed(life.clock);
      out.hole(P(0.18, 0.08), 0.06, Math.max(0.008, 0.06 * (1 - shut)));
    });

    // The neck runs from the back of the head through the wrist into a body that floats on the water.
    const u = unitOf(f) / 0.85;
    const g = clamp(grow, 0, 1);
    const sx = mirrored(f) ? -1 : 1;
    const nape = toScreen(f, P(-0.3, -0.05));
    const water = Math.max(input.stage.height * 0.86, rig.wrist.y + u * 0.9);
    const glideTo = { x: rig.wrist.x - sx * u * 0.55, y: water + Math.sin(life.clock * 1.2) * u * 0.03 };
    const at = life.spring2('body', glideTo, 0.8, 0.85).step(glideTo, dt);
    const body = makeFrame(at, { x: sx, y: 0 }, { x: 0, y: -1 }, u * (0.6 + 0.4 * g));
    const breast = toScreen(body, P(0.5, 0.42));
    const mid = scale2(add2(rig.wrist, breast), 0.5);
    const spine = [
      ...bend(nape, add2(rig.wrist, { x: 0, y: -u * 0.1 }), mid, 5),
      ...bend(mid, add2(breast, { x: sx * u * 0.35, y: -u * 0.25 }), breast, 5).slice(1),
    ];
    out.limb(
      spine,
      spine.map((_, i) => u * (0.3 + 0.3 * (i / (spine.length - 1)) ** 2.2)),
    );
    if (g <= 0.02) return;
    const lift = 0.06 * Math.sin(life.clock * 0.9);
    out.in(body, () => {
      // A full breast, flat on the water, the folded wings arching up to a lifted tail.
      out.blob(
        [
          P(0.8, 0.22),
          P(0.64, -0.03),
          P(0.2, -0.13),
          P(-0.5, -0.11),
          P(-0.96, 0.07),
          P(-1.22, 0.34 + lift),
          P(-0.92, 0.42 + lift),
          P(-0.62, 0.74 + lift),
          P(-0.2, 0.84 + lift),
          P(0.18, 0.64),
          P(0.5, 0.5),
        ],
        0.45,
      );
      // The tips of the folded flight feathers, overlapping at the back of the wing.
      for (const [x, y, r] of [
        [-0.72, 0.62, 0.14],
        [-0.9, 0.48, 0.12],
        [-0.48, 0.74, 0.15],
      ] as const) {
        out.oval(P(x, y + lift), r * 1.5, r * 0.7, -0.6);
      }
      // Ripples where the body meets the water.
      for (const [x0, x1, y] of [
        [-1.35, -0.45, -0.2],
        [0.35, 1.15, -0.2],
        [-0.95, 0.55, -0.3],
      ] as const) {
        out.limb(
          [P(x0, y), P((x0 + x1) / 2, y + 0.015 * Math.sin(life.clock * 2 + x0)), P(x1, y)],
          [0.035, 0.04, 0.03],
        );
      }
    });
  },
};
