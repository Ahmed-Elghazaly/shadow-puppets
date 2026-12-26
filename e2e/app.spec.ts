import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { expect, test, type Page } from '@playwright/test';

/** Collects console errors and uncaught exceptions; GPU driver chatter is ignored. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    // MediaPipe's blocked metrics upload (see "nothing leaves the device") is expected.
    if (
      m.type() === 'error' &&
      !/GL Driver|WebGL|TensorFlow|Content Security Policy|odml|Logging failed/.test(m.text())
    ) {
      errors.push(m.text());
    }
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

const puppets = (page: Page) => page.getAttribute('#app', 'data-puppets');

test('the start screen loads cleanly with the shadow show playing behind it', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Umbra' })).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'intro');
  await expect(page.locator('#app')).toHaveAttribute('data-hands', '1');
  // The attract loop reaches its rabbit behind the card.
  await expect.poll(() => puppets(page), { timeout: 10_000 }).toBe('rabbit');
  expect(errors).toEqual([]);
});

test('the show plays every act through the recogniser', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Watch the show' }).click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'demo');
  await expect(page.locator('#captionTitle')).toHaveText('The rabbit');
  await expect.poll(() => puppets(page), { timeout: 10_000 }).toBe('rabbit');
  await expect(page.locator('#announce')).toHaveText('Rabbit appeared.');
  const expected = ['fox', 'dog', 'swan', 'bird', 'dog,rabbit'];
  for (const kinds of expected) {
    await page.getByRole('button', { name: 'Next act' }).click();
    await expect.poll(() => puppets(page), { timeout: 12_000 }).toBe(kinds);
  }
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'intro');
  expect(errors).toEqual([]);
});

test('mouse puppets follow the pointer, change with the number keys and call out', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Play with the mouse' }).click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'mouse');
  await page.mouse.move(640, 380);
  await expect.poll(() => puppets(page)).toBe('rabbit');
  await page.keyboard.press('3');
  await expect(page.getByRole('radio', { name: 'Dog' })).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => puppets(page)).toBe('dog');
  // Holding the button opens the jaw: the dog barks.
  await page.mouse.down();
  await expect.poll(async () => Number(await page.getAttribute('#app', 'data-calls'))).toBeGreaterThan(0);
  await page.mouse.up();
  await page.getByRole('radio', { name: 'Bird' }).click();
  await expect.poll(() => puppets(page)).toBe('bird');
  expect(errors).toEqual([]);
});

test('a snapshot downloads as a PNG and a recording as a video', async ({ page }) => {
  await page.goto('/?demo');
  await expect.poll(() => puppets(page), { timeout: 10_000 }).toBe('rabbit');
  const [png] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Snapshot' }).click(),
  ]);
  expect(png.suggestedFilename()).toMatch(/^umbra-\d{8}-\d{6}\.png$/);
  const bytes = await readFile(await png.path());
  expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  expect(bytes.length).toBeGreaterThan(50_000);

  await page.getByRole('button', { name: 'Record' }).click();
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await page.waitForTimeout(1500);
  const [video] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Stop recording' }).click(),
  ]);
  expect(video.suggestedFilename()).toMatch(/^umbra-\d{8}-\d{6}\.(webm|mp4)$/);
  const clip = await readFile(await video.path());
  expect(clip.length).toBeGreaterThan(10_000);
  // WebM files start with the EBML magic number.
  if (video.suggestedFilename().endsWith('.webm')) expect([...clip.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
});

test('the guide shows a picture of every hand shape, and settings are remembered', async ({ page }) => {
  await page.goto('/?demo');
  await page.getByRole('button', { name: 'Shapes' }).click();
  await expect(page.getByRole('dialog', { name: 'The five shadows' })).toBeVisible();
  await expect(page.locator('#guideList li')).toHaveCount(5);
  // Each picture has been drawn (not blank).
  const inked = await page.$$eval('#guideList canvas', (cs) =>
    cs.map((el) => {
      const c = el as HTMLCanvasElement;
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]! > 200) n++;
      return n;
    }),
  );
  for (const n of inked) expect(n).toBeGreaterThan(1500);
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByLabel('Calm mode (no flicker or dust)').check();
  await page.getByRole('button', { name: 'Sound on' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'More' }).click();
  await expect(page.getByLabel('Calm mode (no flicker or dust)')).toBeChecked();
  await expect(page.getByRole('button', { name: 'Sound off' })).toBeVisible();
});

test('the camera and hand-tracking model start, and nothing leaves the device', async ({ page }) => {
  const errors = watchErrors(page);
  const outside: string[] = [];
  page.on('request', (r) => {
    if (!/^(http:\/\/localhost:4173|data:|blob:)/.test(r.url())) outside.push(`${r.method()} ${r.url()}`);
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Make shadows with my hands' }).click();
  await expect(page.locator('#app')).toHaveAttribute('data-camera', 'on', { timeout: 60_000 });
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'camera');
  // Leaving closes MediaPipe, which tries to flush its usage metrics to Google; the CSP refuses it.
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.locator('#app')).toHaveAttribute('data-camera', 'off');
  await page.waitForTimeout(500);
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test('a page that blocks the camera gets a clear message, and the show still works', async ({ page }) => {
  // Another site (a second local server, so another origin) embeds the app
  // in an iframe without allow="camera".
  const server = createServer((_, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end('<iframe src="http://localhost:4173/" style="width:1200px;height:760px;border:0"></iframe>');
  });
  await new Promise<void>((resolve) => server.listen(4174, 'localhost', resolve));
  try {
    await page.goto('http://localhost:4174/');
    const frame = page.frameLocator('iframe');
    await frame.getByRole('button', { name: 'Make shadows with my hands' }).click();
    await expect(frame.locator('#app')).toHaveAttribute('data-camera', 'error:blocked-by-page');
    await expect(frame.getByRole('alert')).toContainText('The camera is blocked here');
    await frame.getByRole('button', { name: 'Watch the show' }).click();
    await expect(frame.locator('#app')).toHaveAttribute('data-mode', 'demo');
  } finally {
    await new Promise<void>((resolve) =>
      server.close(() => {
        resolve();
      }),
    );
  }
});

test('real hands on camera become a rabbit, then a bird', async ({ page }) => {
  test.skip(!process.env.HAND_VIDEO, 'Set HAND_VIDEO to a .y4m of hands (scripts/make-hand-video.sh)');
  await page.goto('/');
  await page.getByRole('button', { name: 'Make shadows with my hands' }).click();
  await expect(page.locator('#app')).toHaveAttribute('data-camera', 'on', { timeout: 60_000 });
  // The fake camera loops: 5 s of the V-sign photo, then 5 s of two open hands with touching thumbs.
  await expect.poll(() => puppets(page), { timeout: 30_000, intervals: [100] }).toBe('rabbit');
  await expect.poll(() => puppets(page), { timeout: 30_000, intervals: [100] }).toBe('bird');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 393, height: 851 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test('lays out and plays a puppet by touch', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Play with the mouse' }).tap();
    await expect(page.locator('.bar')).toBeVisible();
    const box = (await page.locator('#stage').boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height * 0.45);
    await expect.poll(() => puppets(page)).toBe('rabbit');
    // The controls fit on the screen.
    const bar = (await page.locator('.bar').boundingBox())!;
    expect(bar.x).toBeGreaterThanOrEqual(0);
    expect(bar.x + bar.width).toBeLessThanOrEqual(393);
  });
});
