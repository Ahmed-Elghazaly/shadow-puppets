import { add2, clamp, distance2, scale2, sub2, type Vec2 } from '../core/vec';
import { LM } from '../core/hand';
import { palmCentreOf } from '../core/features';
import { makeFrame, mirrored, P, toLocal, toScreen, unitOf } from './geometry';
import { palmUnit } from './handShadow';
import type { Puppet, PuppetInput, PuppetRig, Silhouette } from './types';
import type { Life } from './life';

/**
 * The rabbit. Its ears are your index and middle fingers, joint for joint: the
 * ear tips are where your fingertips are, and bending a finger folds its ear.
 * The head is your fist, facing the side your thumb is on; the thumb sliding
 * off the held fingers opens the mouth. Below the head sits a body on a
 * spring, which hops when you lift your hand quickly.
 */

export interface RabbitRig extends PuppetRig {
  /** Ear spines (knuckle to tip) in local units. */
  readonly ears: readonly (readonly Vec2[])[];
}

const xy = (p: Vec2): Vec2 => ({ x: p.x, y: p.y });

export const rabbit: Puppet<RabbitRig> = {
  rig(input: PuppetInput): RabbitRig {
    const pts = input.hands[0]!.map(xy);
    const u = palmUnit(pts);
    const centre = palmCentreOf(pts.map((p) => ({ ...p, z: 0 })));
    const knuckles = scale2(add2(pts[LM.INDEX_MCP]!, pts[LM.MIDDLE_MCP]!), 0.5);
    const up = sub2(knuckles, pts[LM.WRIST]!);
    // Face the side the thumb is on. (Its base, not its tip: in this shape the
    // tip lies across the palm, holding the other two fingers.)
    const across = { x: -up.y, y: up.x };
    const toThumb = sub2(pts[LM.THUMB_MCP]!, centre);
    const facing = across.x * toThumb.x + across.y * toThumb.y >= 0 ? across : scale2(across, -1);
    const frame = makeFrame(xy(centre), facing, up, u);
    const local = (i: number) => toLocal(frame, pts[i]!);
    const ears = [
      [LM.INDEX_MCP, LM.INDEX_PIP, LM.INDEX_DIP, LM.INDEX_TIP].map(local),
      [LM.MIDDLE_MCP, LM.MIDDLE_PIP, LM.MIDDLE_DIP, LM.MIDDLE_TIP].map(local),
    ];
    const mouth = clamp((distance2(pts[LM.THUMB_TIP]!, pts[LM.RING_PIP]!) / u - 0.3) / 0.5, 0, 1);
    return { frame, mouth, ears };
  },

  draw(out: Silhouette, rig: RabbitRig, input: PuppetInput, life: Life, dt: number, grow: number): void {
    const f = rig.frame;
    const u = unitOf(f);
    out.in(f, () => {
      // Ears: long leaves along the fingers, widest a third of the way up,
      // rooted inside the skull and reaching a little past the fingertip.
      for (const spine of rig.ears) {
        const [a, b, c, d] = spine as [Vec2, Vec2, Vec2, Vec2];
        const base = add2(a, scale2(sub2(a, b), 0.3));
        const tip = add2(d, scale2(sub2(d, c), 0.3));
        out.limb([base, a, b, c, d, tip], [0.2, 0.25, 0.28, 0.24, 0.16, 0.07]);
      }
      // Skull and cheeks: an egg, fuller at the back, with a soft muzzle towards +x.
      out.blob([
        P(-0.44, 0.26),
        P(-0.12, 0.5),
        P(0.28, 0.42),
        P(0.56, 0.17),
        P(0.68, -0.06),
        P(0.52, -0.27),
        P(0.2, -0.42),
        P(-0.24, -0.4),
        P(-0.52, -0.13),
      ]);
      out.oval(P(0.69, -0.02), 0.075, 0.065);
      // The chin drops a little as the mouth opens.
      const chin = rig.mouth;
      out.blob([P(0.22, -0.24), P(0.5, -0.27 - 0.1 * chin), P(0.6, -0.17 - 0.06 * chin), P(0.38, -0.12)]);
      const shut = life.blink.closed(life.clock);
      out.hole(P(0.27, 0.15), 0.075, Math.max(0.008, 0.088 * (1 - shut)), -0.2);
      if (chin > 0.15) out.holeBlob([P(0.46, -0.17), P(0.62, -0.13), P(0.56, -0.17 - 0.07 * chin)], 0.3);
    });

    // Body: sits below and behind the head on a springy neck, upright whatever the head does.
    const g = clamp(grow, 0, 1);
    if (g <= 0.02) return;
    const sx = mirrored(f) ? -1 : 1;
    const nape = toScreen(f, P(-0.2, -0.3));
    // Keep the feet on the screen.
    const target: { x: number; y: number } = add2(nape, { x: -sx * 0.5 * u, y: 1.05 * u });
    target.y = Math.min(target.y, input.stage.height - 0.85 * u);
    const at = life.spring2('body', target, 2.2, 0.55).step(target, dt);
    // Lifting the hand quickly makes it hop: the legs stretch out under it.
    const hop = life.spring('hop', 0, 3, 0.7).step(clamp(-life.velocity.y / 2.5, 0, 1), dt);
    const breathe = 1 + 0.02 * Math.sin(life.clock * 2 * Math.PI * 0.35);
    const body = makeFrame(at, { x: sx, y: 0 }, { x: 0, y: -1 }, u * (0.5 + 0.5 * g) * breathe);
    out.in(body, () => {
      // Haunch, back and chest in one rounded crouch.
      out.blob([
        P(0.45, 0.42),
        P(0.12, 0.62),
        P(-0.36, 0.52),
        P(-0.72, 0.14),
        P(-0.8, -0.3),
        P(-0.55, -0.62),
        P(0.0, -0.66),
        P(0.42, -0.42),
        P(0.55, 0.02),
      ]);
      // The big round thigh.
      out.oval(P(-0.32, -0.3), 0.42, 0.36, 0.2);
      // Tail puff.
      out.oval(P(-0.88, -0.08), 0.17, 0.15);
      // Hind foot: long and flat, kicking back on a hop.
      out.limb(
        [P(-0.3, -0.55), P(0.0 - 0.35 * hop, -0.76 - 0.2 * hop), P(0.42 - 0.75 * hop, -0.8 - 0.32 * hop)],
        [0.26, 0.16, 0.12],
      );
      // Front paw: tucked under the chest, reaching forward on a hop.
      out.limb(
        [P(0.32, -0.1), P(0.42 + 0.15 * hop, -0.48), P(0.5 + 0.25 * hop, -0.66 + 0.06 * hop)],
        [0.18, 0.12, 0.11],
      );
    });
    // Neck: from the back of the head down into the chest.
    const chest = toScreen(body, P(0.22, 0.35));
    out.limb([nape, scale2(add2(nape, chest), 0.5), chest], [0.62 * u, 0.6 * u, 0.62 * u]);
  },
};
