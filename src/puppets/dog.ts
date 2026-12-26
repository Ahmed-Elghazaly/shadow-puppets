import { add2, clamp, length2, scale2, sub2, type Vec2 } from '../core/vec';
import { LM } from '../core/hand';
import { palmCentreOf } from '../core/features';
import { makeFrame, mirrored, P, toLocal, toScreen, unitOf } from './geometry';
import { palmUnit } from './handShadow';
import type { Puppet, PuppetInput, PuppetRig, Silhouette } from './types';
import type { Life } from './life';

/**
 * The dog. Your flat fingers are its muzzle, out to their tips; the little
 * finger is the lower jaw, so dropping it opens the mouth (and barks); the
 * thumb is the pricked ear and flicks with it. A standing body follows behind,
 * wagging harder while it barks and trotting when you move it along.
 */

export interface DogRig extends PuppetRig {
  /** Muzzle tip, local units. */
  readonly tip: Vec2;
  /** Jaw opening, radians, from the little finger's drop. */
  readonly jaw: number;
  /** Ear direction (base to tip) and length, local units, from the thumb. */
  readonly ear: Vec2;
}

const xy = (p: Vec2): Vec2 => ({ x: p.x, y: p.y });

export const dog: Puppet<DogRig> = {
  rig(input: PuppetInput): DogRig {
    const pts = input.hands[0]!.map(xy);
    const u = palmUnit(pts);
    const centre = palmCentreOf(pts.map((p) => ({ ...p, z: 0 })));
    const tips = scale2(add2(add2(pts[LM.INDEX_TIP]!, pts[LM.MIDDLE_TIP]!), pts[LM.RING_TIP]!), 1 / 3);
    const forward = sub2(tips, pts[LM.WRIST]!);
    const frame = makeFrame(xy(centre), forward, sub2(pts[LM.THUMB_TIP]!, centre), u);
    const drop = clamp(input.features[0]?.pinkyDrop ?? 0, 0, 50);
    const jaw = clamp(((drop - 5) * Math.PI) / 180, 0, 0.7);
    return {
      frame,
      mouth: clamp(jaw / 0.45, 0, 1),
      jaw,
      tip: toLocal(frame, tips),
      ear: sub2(toLocal(frame, pts[LM.THUMB_TIP]!), toLocal(frame, pts[LM.THUMB_MCP]!)),
    };
  },

  draw(out: Silhouette, rig: DogRig, input: PuppetInput, life: Life, dt: number, grow: number): void {
    const f = rig.frame;
    const u = unitOf(f);
    const tx = clamp(rig.tip.x, 0.8, 1.9);
    const ty = clamp(rig.tip.y, -0.25, 0.3);
    out.in(f, () => {
      // Ear: a pricked triangle along the thumb, leaning the way it leans.
      const earLen = length2(rig.ear) || 1;
      const d = scale2(rig.ear, 1 / earLen);
      const n = { x: -d.y, y: d.x };
      const root = P(-0.18, 0.4);
      const apex = add2(root, scale2(d, clamp(earLen * 1.1, 0.4, 0.75)));
      const mid = add2(root, scale2(d, 0.38));
      out.blob(
        [
          add2(root, scale2(n, 0.25)),
          add2(mid, scale2(n, 0.13)),
          apex,
          add2(mid, scale2(n, -0.15)),
          add2(root, scale2(n, -0.22)),
        ],
        0.3,
      );
      // Skull, stop and muzzle: a rounded crown dropping to a long, square muzzle.
      out.blob(
        [
          P(-0.55, 0.05),
          P(-0.42, 0.42),
          P(-0.06, 0.56),
          P(0.3, 0.44),
          P(0.52, 0.27),
          P(tx * 0.8, ty + 0.2),
          P(tx, ty + 0.12),
          P(tx + 0.05, ty - 0.03),
          P(tx * 0.86, ty - 0.11),
          P(0.3, -0.1),
          P(-0.22, -0.3),
          P(-0.52, -0.24),
        ],
        0.42,
      );
      out.oval(P(tx + 0.03, ty + 0.08), 0.1, 0.085);
      // Lower jaw, hinged at the cheek, dropping with the little finger.
      out.in(
        new DOMMatrix()
          .translate(0.1, -0.12)
          .rotate((-rig.jaw * 180) / Math.PI)
          .translate(-0.1, 0.12),
        () => {
          out.limb([P(0.05, -0.12), P(tx * 0.5, ty - 0.14), P(tx * 0.88, ty - 0.12)], [0.34, 0.24, 0.15]);
        },
      );
      // Jowl and throat.
      out.blob([P(-0.3, -0.1), P(0.15, -0.12), P(0.05, -0.38), P(-0.3, -0.42)], 0.5);
      const shut = life.blink.closed(life.clock);
      out.hole(P(0.27, 0.25), 0.075, Math.max(0.008, 0.065 * (1 - shut)), 0.1);
    });

    // Body: standing behind and below the head, tail up and wagging.
    const g = clamp(grow, 0, 1);
    if (g <= 0.02) return;
    const sx = mirrored(f) ? -1 : 1;
    const nape = toScreen(f, P(-0.35, -0.1));
    const target: { x: number; y: number } = add2(nape, { x: -sx * 1.0 * u, y: 0.8 * u });
    target.y = Math.min(target.y, input.stage.height - 1.05 * u);
    const at = life.spring2('body', target, 1.8, 0.6).step(target, dt);
    const wag = Math.sin(life.advance('wag', 1.6 + 4 * rig.mouth, dt));
    const stride = clamp(Math.abs(life.velocity.x) / 2, 0, 1);
    const step = Math.sin(life.advance('trot', 1.6, dt)) * stride;
    const body = makeFrame(at, { x: sx, y: 0 }, { x: 0, y: -1 }, u * (0.5 + 0.5 * g));
    out.in(body, () => {
      // A deep chest, a tucked waist.
      out.blob([
        P(0.78, 0.3),
        P(0.3, 0.42),
        P(-0.4, 0.36),
        P(-0.86, 0.22),
        P(-0.95, -0.1),
        P(-0.6, -0.28),
        P(0.05, -0.24),
        P(0.6, -0.45),
        P(0.88, -0.1),
      ]);
      // Four legs, the pairs out of step when it trots.
      const leg = (x: number, swing: number) => {
        out.limb(
          [P(x, -0.12), P(x + 0.04 + swing * 0.14, -0.58), P(x + 0.06 + swing * 0.24, -1.0)],
          [0.24, 0.14, 0.13],
        );
      };
      leg(0.6, step);
      leg(0.38, -step);
      leg(-0.6, -step);
      leg(-0.8, step);
      // Tail: up and curved, wagging.
      out.limb([P(-0.9, 0.15), P(-1.2, 0.36 + 0.1 * wag), P(-1.3 - 0.1 * wag, 0.7 + 0.12 * wag)], [0.17, 0.13, 0.08]);
    });
    const chest = toScreen(body, P(0.68, 0.2));
    out.limb([nape, scale2(add2(nape, chest), 0.5), chest], [0.62 * u, 0.58 * u, 0.56 * u]);
  },
};
