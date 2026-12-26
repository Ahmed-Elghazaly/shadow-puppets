# Third-party notices

Umbra's own code is MIT licensed (see `LICENSE`). It ships or uses:

| Component                                                                                                                                             | Use                                                                                                  | Licence                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 1.5.0 (JavaScript and WebAssembly runtime)                            | Hand tracking, bundled and served from the app's origin                                              | Apache 2.0 (its `LICENSE` and `NOTICE` files list the libraries inside the runtime) |
| [MediaPipe Hand Landmarker model](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) (`hand_landmarker.task`, float16, version 1) | Downloaded at build time by `scripts/fetch-model.mjs`, checksum-pinned, served from the app's origin | Apache 2.0                                                                          |
| [Fraunces](https://github.com/undercasetype/Fraunces) via `@fontsource-variable/fraunces`                                                             | Interface font                                                                                       | SIL Open Font License 1.1                                                           |

**About MediaPipe's metrics.** MediaPipe's notice says its Tasks APIs send
usage metrics (not input data) to Google. In Umbra's production builds the
page's Content-Security-Policy blocks all requests to other origins, so these
are not sent. See `docs/PRIVACY.md`.

**Test data.** `tests/fixtures/real-hands.json` holds hand landmarks that
MediaPipe's model reported for MediaPipe's own public sample photos
(`victory.jpg`, `thumb_up.jpg`, `fist.jpg`, `pointing_up.jpg`,
`left_hands.jpg`, `right_hands.jpg` from `storage.googleapis.com/mediapipe-assets`),
made by `scripts/extract-landmarks.mjs`; the optional end-to-end camera test
builds a video from three of the same photos with `scripts/make-hand-video.sh`.
The photos themselves are not included in the repository or the app.

**The animals.** The five puppets are original drawings made for Umbra. The
hand shapes are the traditional ones of hand shadow play (shadowgraphy), which
belong to no one.

Development tools (Vite, TypeScript, Vitest, Playwright, ESLint, Prettier) are
not shipped in the built app.
