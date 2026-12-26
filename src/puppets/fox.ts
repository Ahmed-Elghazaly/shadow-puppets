import { add2, angleDiff, clamp, cross2, heading, length2, scale2, sub2, type Vec2 } from '../core/vec';
import { LM } from '../core/hand';
import { palmCentreOf } from '../core/features';
import { makeFrame, mirrored, P, toLocal, toScreen, unitOf } from './geometry';
import { palmUnit } from './handShadow';
import type { Puppet, PuppetInput, PuppetRig, Silhouette } from './types';
import type { Life } from './life';

/**
 * The fox. Its ears are your index and little fingers; the snout is where your
 * middle and ring fingers meet the thumb, and the lower jaw is the thumb
 * itself: open the thumb and the fox talks. A sitting body with a big brush
 * of a tail follows on springs.
 *
 * Held side-on, the snout points where your fingers do. Held facing the
 * camera, the snout points at the camera and is too short to aim by, so the
 * head then faces the thumb's side, level with the ears.
 */

export interface FoxRig extends PuppetRig {
  /** Ear knuckle and tip, local units. */
  readonly ears: readonly (readonly [Vec2, Vec2])[];
  /** How far the snout reaches, local units. */
  readonly reach: number;
  /** Jaw opening, radians. */
  readonly jaw: number;
}

const xy = (p: Vec2): Vec2 => ({ x: p.x, y: p.y });

export const fox: Puppet<FoxRig> = {
  rig(input: PuppetInput): FoxRig {
    const pts = input.hands[0]!.map(xy);
    const u = palmUnit(pts);
    const centre = palmCentreOf(pts.map((p) => ({ ...p, z: 0 })));
    const earTips = scale2(add2(pts[LM.INDEX_TIP]!, pts[LM.PINKY_TIP]!), 0.5);
    const earBases = scale2(add2(pts[LM.INDEX_MCP]!, pts[LM.PINKY_MCP]!), 0.5);
    const up = sub2(earTips, earBases);
    const snoutTip = scale2(add2(pts[LM.MIDDLE_TIP]!, pts[LM.RING_TIP]!), 0.5);
    const snout = sub2(snoutTip, centre);
    const aimable = length2(snout) > 0.35 * u;
    // Which side the snout is on; when it points at the camera, the thumb's base decides.
    const side = cross2(up, aimable ? snout : sub2(pts[LM.THUMB_CMC]!, centre));
    const level = side >= 0 ? { x: -up.y, y: up.x } : { x: up.y, y: -up.x };
    // Tilt the head towards where the snout really points, at most about 35° off level.
    const tilt = aimable ? clamp(angleDiff(heading(level), heading(snout)), -0.6, 0.6) : 0;
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const forward = { x: level.x * c - level.y * s, y: level.x * s + level.y * c };
    const frame = makeFrame(xy(centre), forward, up, u);
    const local = (i: number) => toLocal(frame, pts[i]!);
    // The jaw opens with the thumb's distance from the snout's fingertips.
    const thumb = pts[LM.THUMB_TIP]!;
    const gap = Math.min(length2(sub2(thumb, pts[LM.MIDDLE_TIP]!)), length2(sub2(thumb, pts[LM.RING_TIP]!))) / u;
    const jaw = clamp((gap - 0.18) * 1.1, 0, 0.7);
    return {
      frame,
      mouth: clamp(jaw / 0.55, 0, 1),
      ears: [
        [local(LM.INDEX_MCP), local(LM.INDEX_TIP)],
        [local(LM.PINKY_MCP), local(LM.PINKY_TIP)],
      ],
      reach: clamp(length2(snout) / u, 0.75, 1.3),
      jaw,
    };
  },

  draw(out: Silhouette, rig: FoxRig, input: PuppetInput, life: Life, dt: number, grow: number): void {
    const f = rig.frame;
    const u = unitOf(f);
    const r = rig.reach + 0.2;
    out.in(f, () => {
      // Ears: tall triangles rising from the crown, pointing along the fingers.
      rig.ears.forEach(([base, tip]) => {
        const dir = sub2(tip, base);
        const len = length2(dir) || 1;
        const d = scale2(dir, 1 / len);
        const n = { x: -d.y, y: d.x };
        const root = P(clamp(base.x * 0.6, -0.3, 0.25), 0.3);
        const apex = add2(root, scale2(d, clamp(len * 0.7, 0.45, 0.95)));
        const mid = add2(root, scale2(d, 0.45));
        out.blob(
          [
            add2(root, scale2(n, 0.2)),
            add2(mid, scale2(n, 0.12)),
            apex,
            add2(mid, scale2(n, -0.12)),
            add2(root, scale2(n, -0.2)),
          ],
          0.25,
        );
      });
      // Skull and upper jaw: a long wedge out to the snout.
      out.blob(
        [
          P(-0.48, 0.06),
          P(-0.28, 0.38),
          P(0.1, 0.42),
          P(0.42, 0.24),
          P(r * 0.86, 0.04),
          P(r, -0.02),
          P(r * 0.93, -0.11),
          P(0.3, -0.14),
          P(-0.1, -0.3),
          P(-0.42, -0.22),
        ],
        0.45,
      );
      out.oval(P(r - 0.02, -0.03), 0.075, 0.065);
      // Cheek ruff: soft tufts under the jaw.
      out.blob([P(-0.44, -0.12), P(-0.24, -0.44), P(-0.12, -0.34), P(0.0, -0.5), P(0.12, -0.32), P(0.02, -0.16)], 0.35);
      // Lower jaw, hinged under the eye, opening with the thumb.
      out.in(
        new DOMMatrix()
          .translate(0.05, -0.12)
          .rotate((-rig.jaw * 180) / Math.PI)
          .translate(-0.05, 0.12),
        () => {
          out.blob([P(0, -0.04), P(r * 0.5, -0.1), P(r * 0.84, -0.14), P(r * 0.5, -0.25), P(0.04, -0.28)], 0.4);
        },
      );
      const shut = life.blink.closed(life.clock);
      out.hole(P(0.24, 0.13), 0.095, Math.max(0.008, 0.045 * (1 - shut)), 0.35);
    });

    // Body: sitting, chest out, with a long brush of a tail that sways, and swishes when it talks.
    const g = clamp(grow, 0, 1);
    if (g <= 0.02) return;
    const sx = mirrored(f) ? -1 : 1;
    const nape = toScreen(f, P(-0.25, -0.2));
    const target: { x: number; y: number } = add2(nape, { x: -sx * 0.45 * u, y: 1.15 * u });
    target.y = Math.min(target.y, input.stage.height - 0.95 * u);
    const at = life.spring2('body', target, 2, 0.6).step(target, dt);
    const swish = life
      .spring('swish', 0, 1.2, 0.35)
      .step(Math.sin(life.clock * 1.3) * 0.3 + rig.mouth * 0.4 - clamp(life.velocity.x * sx, -1, 1) * 0.4, dt);
    const body = makeFrame(at, { x: sx, y: 0 }, { x: 0, y: -1 }, u * (0.5 + 0.5 * g));
    out.in(body, () => {
      out.blob([
        P(0.42, 0.5),
        P(0.05, 0.62),
        P(-0.42, 0.36),
        P(-0.62, -0.2),
        P(-0.42, -0.72),
        P(0.15, -0.76),
        P(0.5, -0.42),
        P(0.58, 0.12),
      ]);
      // Front legs straight down, with neat paws.
      out.limb([P(0.28, -0.25), P(0.33, -0.62), P(0.4, -0.92)], [0.2, 0.13, 0.13]);
      out.limb([P(0.08, -0.3), P(0.12, -0.66), P(0.18, -0.92)], [0.2, 0.13, 0.13]);
      // Tail: a thick brush curling up behind.
      out.limb(
        [
          P(-0.45, -0.55),
          P(-0.95, -0.6 + 0.25 * swish),
          P(-1.3, -0.2 + 0.5 * swish),
          P(-1.32 - 0.1 * swish, 0.25 + 0.45 * swish),
        ],
        [0.28, 0.44, 0.38, 0.12],
      );
    });
    const chest = toScreen(body, P(0.28, 0.42));
    out.limb([nape, scale2(add2(nape, chest), 0.5), chest], [0.58 * u, 0.58 * u, 0.6 * u]);
  },
};
