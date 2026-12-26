# Contributing

1. `npm install`, then `npm run dev` and open the printed localhost address (the camera only works on localhost or https). The first run downloads the hand model and checks its SHA-256.
2. Keep logic in the pure modules (`src/core`, `src/ghost`, `src/puppets`, the pure parts of `src/render`) and cover it with a test in `tests/`. Browser glue (camera, Web Audio, the canvas stage, the DOM) stays thin.
3. Changing a pose rule? Run `npm test` and read the accuracy test's output: it reports how many of 200 varied hands each shape recognises, and it fails if any shape is ever mistaken for another. Update docs/RECOGNITION.md with the new numbers.
4. A new puppet needs: a rule in `src/core/poses.ts`, a hand shape in `src/ghost/postures.ts`, an act in the show (`src/ghost/performer.ts`), a drawing in `src/puppets/`, and tests that its rig follows the hand.
5. Before pushing, run `npm run check` (types, lint, formatting, unit tests with coverage thresholds) and `npm run test:e2e` (builds and runs the browser tests; set `HAND_VIDEO` from `scripts/make-hand-video.sh` for the real-hands test).
6. Write in plain words, in code comments and in the UI. Explain why, not what.
