import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests against the production build.
 *
 * `npm run test:e2e` builds the app, serves it with `vite preview`, and drives
 * it in Chromium with a fake camera (Chromium's built-in test pattern). Set
 * CHROMIUM_PATH to use a browser that is already installed instead of
 * Playwright's own download, and HAND_VIDEO to a .y4m of real hands (see
 * scripts/make-hand-video.sh) to run the full camera-to-puppet test.
 */
const executablePath = process.env.CHROMIUM_PATH;
const handVideo = process.env.HAND_VIDEO;

const args = [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  '--autoplay-policy=no-user-gesture-required',
  ...(handVideo ? [`--use-file-for-fake-video-capture=${handVideo}`] : []),
  ...(executablePath ? ['--no-sandbox', '--headless=new'] : []),
];

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 800 },
    acceptDownloads: true,
    launchOptions: { args, ...(executablePath ? { executablePath } : {}) },
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
