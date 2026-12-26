import type { PuppetKind } from '../core/poses';
import { ghostObservation, WEBCAM, type HandPose } from '../ghost/handModel';
import { toPlacement, type GhostHand } from '../ghost/performer';
import { OPEN, postures } from '../ghost/postures';
import { handShadow } from '../puppets/handShadow';
import { Sketch } from '../puppets/sketch';

/** How each shape is held for its picture: as you would hold it, facing the camera. */
function handsFor(kind: PuppetKind): GhostHand[] {
  const P = postures();
  const one = (pose: HandPose, roll: number, extra: Partial<GhostHand> = {}): GhostHand[] => [
    { pose, x: 0.5, y: 0.6, roll, ...extra },
  ];
  switch (kind) {
    case 'rabbit':
      return one(P.rabbit, -20);
    case 'fox':
      return one(P.fox, 8);
    case 'dog':
      return one(P.dog, 90);
    case 'swan':
      return one(P.swan, -135, { pitch: 15 });
    case 'bird':
      return [
        { pose: OPEN, x: 0.44, y: 0.6, roll: -32, left: true },
        { pose: OPEN, x: 0.56, y: 0.6, roll: 32, left: false },
      ];
  }
}

/**
 * Draws the hand shape for a puppet as a small shadow picture, from the same
 * hand model the demo uses, so the pictures always match what the
 * recogniser expects.
 */
export function drawGuideIcon(canvas: HTMLCanvasElement, kind: PuppetKind): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const hands = handsFor(kind).map((h) => ghostObservation(h.pose, toPlacement(h), WEBCAM).image);
  // Fit the landmarks (plus a margin for finger width) into the canvas.
  const aspect = WEBCAM.width / WEBCAM.height;
  const pts = hands.flat().map((p) => ({ x: p.x * aspect, y: p.y }));
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const scale = (Math.min(canvas.width, canvas.height) * 0.72) / Math.max(maxX - minX, maxY - minY);
  const ox = canvas.width / 2 - ((minX + maxX) / 2) * scale;
  const oy = canvas.height / 2 - ((minY + maxY) / 2) * scale;
  const sketch = new Sketch();
  for (const hand of hands) {
    handShadow(
      sketch,
      hand.map((p) => ({ x: ox + p.x * aspect * scale, y: oy + p.y * scale })),
      { armLength: canvas.height },
    );
  }
  g.fillStyle = '#2a170b';
  for (const part of sketch.parts) g.fill(part);
}
