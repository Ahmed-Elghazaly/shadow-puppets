import { beforeAll, describe, expect, it } from 'vitest';
import { distance2 } from '../src/core/vec';
import { LM } from '../src/core/hand';
import { blendPoses } from '../src/ghost/handModel';
import { OPEN, postures } from '../src/ghost/postures';
import { mirrored } from '../src/puppets/geometry';
import { Life } from '../src/puppets/life';
import { installCanvasShim, boxOf, nearest } from './canvasShim';
import { ghostFrame, puppetInput, STAGE } from './helpers';
import type { GhostHand } from '../src/ghost/performer';
import type { PuppetKind } from '../src/core/poses';

beforeAll(installCanvasShim);

const P = postures();
const inputFor = (hands: GhostHand[]) => puppetInput(ghostFrame(hands, 0).hands);

async function drawings() {
  return (await import('../src/puppets')).PUPPET_DRAWINGS;
}

async function draw(kind: PuppetKind, hands: GhostHand[], grow = 1, seconds = 1) {
  const { Sketch } = await import('../src/puppets/sketch');
  const puppet = (await drawings())[kind];
  const input = inputFor(hands);
  const life = new Life(1, 0);
  let sketch = new Sketch();
  // Let the springs settle.
  for (let t = 0; t < seconds; t += 1 / 60) {
    sketch = new Sketch();
    life.tick(1 / 60, input.hands[0]![9]!, 100, 1);
    puppet.draw(sketch, puppet.rig(input), input, life, 1 / 60, grow);
  }
  return { sketch, input, rig: puppet.rig(input) };
}

describe('puppet rigs follow the hand', () => {
  it('rabbit: each ear reaches its fingertip, and the head faces the thumb', async () => {
    const hands: GhostHand[] = [{ pose: P.rabbit, x: 0.45, y: 0.65, roll: -20 }];
    const { sketch, input, rig } = await draw('rabbit', hands);
    const pts = input.hands[0]!;
    const u = distance2(pts[LM.WRIST]!, pts[LM.MIDDLE_MCP]!);
    expect(nearest(sketch.parts, pts[LM.INDEX_TIP]!)).toBeLessThan(0.12 * u);
    expect(nearest(sketch.parts, pts[LM.MIDDLE_TIP]!)).toBeLessThan(0.12 * u);
    // Thumb on the left of the screen → faces left.
    const thumbLeft = pts[LM.THUMB_MCP]!.x < pts[LM.PINKY_MCP]!.x;
    expect(mirrored(rig.frame)).toBe(thumbLeft);
  });

  it('fox: the jaw opens as the thumb drops away, and closes again', async () => {
    const pup = (await drawings()).fox;
    const jaw = (t: number) =>
      pup.rig(inputFor([{ pose: blendPoses(P.fox, P.foxOpen, t), x: 0.5, y: 0.7, roll: 8 }])).mouth;
    expect(jaw(0)).toBeLessThan(0.15);
    expect(jaw(0.5)).toBeGreaterThan(jaw(0));
    expect(jaw(1)).toBeGreaterThan(0.7);
  });

  it('dog: the jaw follows the little finger, and the dog faces the way the fingers point', async () => {
    const pup = (await drawings()).dog;
    const right = pup.rig(inputFor([{ pose: P.dog, x: 0.4, y: 0.6, roll: 90 }]));
    const open = pup.rig(inputFor([{ pose: P.dogOpen, x: 0.4, y: 0.6, roll: 90 }]));
    expect(right.mouth).toBeLessThan(0.1);
    expect(open.mouth).toBeGreaterThan(0.7);
    expect(mirrored(right.frame)).toBe(false);
    const left = pup.rig(inputFor([{ pose: P.dog, x: 0.6, y: 0.6, roll: -90, left: true }]));
    expect(mirrored(left.frame)).toBe(true);
  });

  it('swan: the beak opens with the thumb, and the neck runs down to a body on the water', async () => {
    const pup = (await drawings()).swan;
    const hands = (t: number): GhostHand[] => [
      { pose: blendPoses(P.swan, P.swanOpen, t), x: 0.6, y: 0.5, roll: -135, pitch: 15 },
    ];
    expect(pup.rig(inputFor(hands(0))).mouth).toBeLessThan(0.15);
    expect(pup.rig(inputFor(hands(1))).mouth).toBeGreaterThan(0.5);
    const { sketch } = await draw('swan', hands(0), 1, 3);
    const box = boxOf(sketch.parts);
    expect(box.maxY).toBeGreaterThan(STAGE.height * 0.8); // the body floats low
    expect(box.maxY).toBeLessThan(STAGE.height * 1.02);
  });

  it('bird: one flight feather per finger, folding as the fingers bend', async () => {
    const pair = (bend: number): GhostHand[] => {
      const flap = {
        ...OPEN,
        index: { ...OPEN.index, mcp: bend },
        middle: { ...OPEN.middle, mcp: bend },
        ring: { ...OPEN.ring, mcp: bend },
        pinky: { ...OPEN.pinky, mcp: bend },
      };
      return [
        { pose: flap, x: 0.438, y: 0.75, roll: -32, left: true },
        { pose: flap, x: 0.562, y: 0.75, roll: 32, left: false },
      ];
    };
    const pup = (await drawings()).bird;
    expect(pup.rig(inputFor(pair(60))).mouth).toBeGreaterThan(pup.rig(inputFor(pair(0))).mouth + 0.3);
    const { sketch, input } = await draw('bird', pair(0));
    for (const hand of input.hands) {
      for (const tip of [LM.INDEX_TIP, LM.MIDDLE_TIP, LM.RING_TIP, LM.PINKY_TIP]) {
        expect(nearest(sketch.parts, hand[tip]!)).toBeLessThan(20);
      }
    }
  });

  it('every puppet draws a silhouette with an eye, and a body only once it has grown in', async () => {
    const cases: [PuppetKind, GhostHand[]][] = [
      ['rabbit', [{ pose: P.rabbit, x: 0.4, y: 0.55, roll: -20 }]],
      ['fox', [{ pose: P.fox, x: 0.5, y: 0.55, roll: 8 }]],
      ['dog', [{ pose: P.dog, x: 0.5, y: 0.5, roll: 90 }]],
      ['swan', [{ pose: P.swan, x: 0.6, y: 0.5, roll: -135, pitch: 15 }]],
      [
        'bird',
        [
          { pose: OPEN, x: 0.438, y: 0.75, roll: -32, left: true },
          { pose: OPEN, x: 0.562, y: 0.75, roll: 32, left: false },
        ],
      ],
    ];
    for (const [kind, hands] of cases) {
      const small = await draw(kind, hands, 0);
      const full = await draw(kind, hands, 1);
      expect(full.sketch.holes.length, kind).toBeGreaterThanOrEqual(1);
      expect(full.sketch.parts.length, kind).toBeGreaterThan(small.sketch.parts.length);
      const box = boxOf(full.sketch.parts);
      for (const v of [box.minX, box.maxX, box.minY, box.maxY]) expect(Number.isFinite(v), kind).toBe(true);
      // An eye is inside the drawing's extent.
      const eye = boxOf(full.sketch.holes);
      expect(eye.minX).toBeGreaterThan(box.minX);
      expect(eye.maxX).toBeLessThan(box.maxX);
    }
  });
});
