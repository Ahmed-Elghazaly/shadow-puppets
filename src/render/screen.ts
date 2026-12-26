import { mulberry32 } from '../core/random';

/**
 * Paints the paper screen once per size: a warm pool of lantern light, paper
 * fibres and mottling, a vignette, and the dark wooden edge of the frame.
 */
export function paintScreen(width: number, height: number, dpr: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d')!;
  const big = Math.max(width, height);

  const light = g.createRadialGradient(width * 0.5, height * 0.4, 0, width * 0.5, height * 0.45, big * 0.78);
  light.addColorStop(0, '#fff0cf');
  light.addColorStop(0.28, '#f9dca2');
  light.addColorStop(0.62, '#e0a861');
  light.addColorStop(0.88, '#9c6130');
  light.addColorStop(1, '#5b3417');
  g.fillStyle = light;
  g.fillRect(0, 0, width, height);

  const rand = mulberry32(2024);
  // Mottling: large, faint, soft blotches, as in hand-made paper.
  for (let i = 0; i < 26; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const r = big * (0.05 + rand() * 0.16);
    const blot = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = rand() < 0.5;
    blot.addColorStop(0, dark ? 'rgba(120, 70, 20, 0.05)' : 'rgba(255, 245, 220, 0.06)');
    blot.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = blot;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Fibres: thousands of short, faint, curved strokes.
  const fibres = Math.round((width * height) / (1400 * dpr * dpr));
  g.lineCap = 'round';
  for (let i = 0; i < fibres; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const len = (4 + rand() * 18) * dpr;
    const a = rand() * Math.PI * 2;
    g.strokeStyle =
      rand() < 0.6 ? `rgba(110, 62, 18, ${0.025 + rand() * 0.04})` : `rgba(255, 250, 235, ${0.04 + rand() * 0.05})`;
    g.lineWidth = (0.4 + rand() * 0.7) * dpr;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(
      x + Math.cos(a + 0.6) * len * 0.5,
      y + Math.sin(a + 0.6) * len * 0.5,
      x + Math.cos(a) * len,
      y + Math.sin(a) * len,
    );
    g.stroke();
  }
  // Vignette.
  const v = g.createRadialGradient(width / 2, height / 2, big * 0.3, width / 2, height / 2, big * 0.75);
  v.addColorStop(0, 'rgba(30, 12, 2, 0)');
  v.addColorStop(1, 'rgba(30, 12, 2, 0.55)');
  g.fillStyle = v;
  g.fillRect(0, 0, width, height);
  // The frame: a dark band with a thin lit bevel on its inner edge.
  const edge = Math.max(6 * dpr, Math.min(width, height) * 0.014);
  g.strokeStyle = '#1d0f07';
  g.lineWidth = edge * 2;
  g.strokeRect(0, 0, width, height);
  g.strokeStyle = 'rgba(255, 214, 150, 0.18)';
  g.lineWidth = Math.max(1, dpr);
  g.strokeRect(edge + 0.5, edge + 0.5, width - edge * 2 - 1, height - edge * 2 - 1);
  return c;
}
