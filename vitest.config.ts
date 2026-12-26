import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Browser-only glue (camera, MediaPipe, Web Audio, the canvas stage, DOM
      // wiring) is exercised by the Playwright tests; the logic it calls,
      // including every puppet's drawing, is covered here.
      exclude: [
        'src/main.ts',
        'src/app/App.ts',
        'src/app/ui.ts',
        'src/app/guideIcons.ts',
        'src/render/Stage.ts',
        'src/render/screen.ts',
        'src/audio/voices.ts',
        'src/tracking/HandTracker.ts',
        'src/tracking/capabilities.ts',
      ],
      thresholds: { lines: 90, functions: 90, branches: 80, statements: 90 },
    },
  },
});
