// Runs the real MediaPipe hand model over MediaPipe's own public sample photos
// (plus mirrored, rotated, shrunk and two-hand composites of them) in headless
// Chromium, and saves the landmarks to tests/fixtures/real-hands.json.
//
// The unit tests then check the pose classifier against what the real model
// sees in real photos, not only against the synthetic ghost hand. Only the
// landmarks are saved, never the photos.
//
// Usage: node scripts/extract-landmarks.mjs   (CHROMIUM_PATH=… to use an installed browser)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mp = join(root, 'node_modules', '@mediapipe', 'tasks-vision');
const model = join(root, 'public', 'models', 'hand_landmarker.task');
const SAMPLES = ['victory', 'thumb_up', 'fist', 'pointing_up', 'left_hands', 'right_hands'];

const images = {};
const photos = {};
for (const name of SAMPLES) {
  const res = await fetch(`https://storage.googleapis.com/mediapipe-assets/${name}.jpg`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  images[name] = Buffer.from(await res.arrayBuffer());
  const sha = createHash('sha256').update(images[name]).digest('hex');
  photos[name] = { url: res.url, sha256: sha };
  console.log(`${name}.jpg ${images[name].length} bytes`);
}

const page = `<!doctype html><meta charset="utf-8"><body><script type="module">
import { FilesetResolver, HandLandmarker } from '/mp/vision_bundle.mjs';
const fileset = await FilesetResolver.forVisionTasks('/mp/wasm');
const lm = await HandLandmarker.createFromOptions(fileset, {
  baseOptions: { modelAssetPath: '/model', delegate: 'CPU' },
  runningMode: 'IMAGE', numHands: 2, minHandDetectionConfidence: 0.5,
});
const load = (n) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = '/img/' + n; });
window.detect = async (spec) => {
  const c = document.createElement('canvas');
  c.width = spec.w; c.height = spec.h;
  const g = c.getContext('2d');
  g.fillStyle = spec.bg ?? '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.translate(c.width / 2, c.height / 2);
  g.rotate((spec.rotate ?? 0) * Math.PI / 180);
  if (spec.mirror) g.scale(-1, 1);
  g.scale(spec.scale ?? 1, spec.scale ?? 1);
  g.translate(-c.width / 2, -c.height / 2);
  for (const p of spec.parts) {
    const im = await load(p.img);
    const [sx, sy, sw, sh] = p.crop ?? [0, 0, im.width, im.height];
    g.drawImage(im, sx, sy, sw, sh, p.x, p.y, sw, sh);
  }
  const r = lm.detect(c);
  const round = (v) => Math.round(v * 1e5) / 1e5;
  return r.landmarks.map((hand, i) => ({
    handedness: r.handedness[i]?.[0]?.categoryName ?? 'Unknown',
    score: round(r.handedness[i]?.[0]?.score ?? 0),
    image: hand.map((p) => [round(p.x), round(p.y), round(p.z)]),
    world: r.worldLandmarks[i].map((p) => [round(p.x), round(p.y), round(p.z)]),
  }));
};
window.ready = true;
</script>`;

const server = createServer((req, res) => {
  const url = req.url ?? '/';
  const send = (type, body) => {
    res.setHeader('Content-Type', type);
    res.end(body);
  };
  if (url === '/') return send('text/html', page);
  if (url === '/model') return send('application/octet-stream', readFileSync(model));
  if (url.startsWith('/img/')) return send('image/jpeg', images[url.slice(5).replace(/\.jpg$/, '')]);
  if (url.startsWith('/mp/')) {
    const file = join(mp, url.slice(4));
    const types = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm' };
    return send(types[extname(file)] ?? 'application/octet-stream', readFileSync(file));
  }
  res.statusCode = 404;
  res.end();
});
await new Promise((ok) => server.listen(4190, 'localhost', ok));

const executablePath = process.env.CHROMIUM_PATH;
const browser = await chromium.launch({
  ...(executablePath ? { executablePath, args: ['--no-sandbox', '--headless=new'] } : {}),
});
const tab = await browser.newPage();
await tab.goto('http://localhost:4190/');
await tab.waitForFunction(() => window.ready === true, null, { timeout: 120_000 });

/** One photo, centred on a canvas with room to rotate. */
const single = (img, w, h, extra = {}) => ({
  w: 640,
  h: 640,
  parts: [{ img: `${img}.jpg`, x: (640 - w) / 2, y: (640 - h) / 2 }],
  ...extra,
});
const SIZES = { victory: [342, 362], thumb_up: [382, 406], fist: [358, 354], pointing_up: [358, 376] };
const VARIANTS = [
  ['as is', {}],
  ['mirrored', { mirror: true }],
  ['rotated +25°', { rotate: 25 }],
  ['rotated -25°', { rotate: -25 }],
  ['rotated +50°', { rotate: 50 }],
  ['mirrored, rotated -50°', { mirror: true, rotate: -50 }],
  ['small', { scale: 0.55 }],
];
// Two open hands from two photos, side by side with the thumbs almost touching
// (the classic bird), and the same hands pulled apart (not a bird).
const pair = (gap, extra = {}) => ({
  w: 760 + gap,
  h: 520,
  parts: [
    { img: 'left_hands.jpg', crop: [0, 0, 345, 382], x: 35, y: 70 },
    { img: 'right_hands.jpg', crop: [375, 0, 345, 382], x: 380 + gap, y: 70 },
  ],
  ...extra,
});

const cases = [];
for (const [img, [w, h]] of Object.entries(SIZES)) {
  for (const [label, extra] of VARIANTS)
    cases.push({ id: `${img} (${label})`, photo: img, spec: single(img, w, h, extra) });
}
for (const [img, crop] of [
  ['left_hands', [0, 0, 345, 382]],
  ['right_hands', [375, 0, 345, 382]],
]) {
  for (const [label, extra] of VARIANTS.slice(0, 4)) {
    cases.push({
      id: `open hand from ${img} (${label})`,
      photo: img,
      spec: { w: 640, h: 640, parts: [{ img: `${img}.jpg`, crop, x: 147, y: 129 }], ...extra },
    });
  }
}
cases.push({ id: 'two open hands, thumbs together (as is)', photo: 'pair', spec: pair(0) });
cases.push({ id: 'two open hands, thumbs together (mirrored)', photo: 'pair', spec: pair(0, { mirror: true }) });
cases.push({ id: 'two open hands, thumbs together (rotated +15°)', photo: 'pair', spec: pair(0, { rotate: 15 }) });
cases.push({ id: 'two open hands, thumbs together (rotated -15°)', photo: 'pair', spec: pair(0, { rotate: -15 }) });
cases.push({ id: 'two open hands, apart', photo: 'pair', spec: pair(260) });

const out = [];
for (const c of cases) {
  const hands = await tab.evaluate((spec) => window.detect(spec), c.spec);
  console.log(`${c.id}: ${hands.length} hand(s)`);
  out.push({ id: c.id, photo: c.photo, width: c.spec.w, height: c.spec.h, hands });
}
await browser.close();
server.close();

const target = join(root, 'tests', 'fixtures', 'real-hands.json');
mkdirSync(dirname(target), { recursive: true });
writeFileSync(
  target,
  JSON.stringify(
    {
      about:
        "Landmarks from MediaPipe's hand_landmarker.task (float16, v1) on MediaPipe's public sample photos, made by scripts/extract-landmarks.mjs. x and y are 0..1 across the unmirrored image.",
      photos,
      cases: out,
    },
    null,
    0,
  ) + '\n',
);
console.log(`Wrote ${out.length} cases to tests/fixtures/real-hands.json`);
