# Architecture

Umbra is a single-page TypeScript app with no framework and no server. It is
split so that everything with logic in it is pure and tested, and the
browser-only glue is thin.

```
            ┌──────────────────── input sources ─────────────────────┐
 camera ──▶ HandTracker (MediaPipe, on device) ──┐                   │
 ghost show ──▶ GhostPerformer (kinematic hands) ┼──▶ TrackingFrame ──▶ PoseRecogniser ──▶ Scene
 mouse / touch ──▶ puppeteer (a ghost hand)  ────┘                                         │
                                                                                            ▼
                                                    Stage (Canvas 2D): per actor, every animation frame
                                                    ├─ the hand's own shadow, or the puppet's rig + drawing
                                                    ├─ Life: springs, blinks, appearing and fading
                                                    ├─ shadow mask → penumbra blur → multiplied onto paper
                                                    └─ stats → voices, screen-reader announcements, test hooks
```

All three ways of playing produce the same `TrackingFrame` (21 landmarks per
hand), so the demo and the mouse puppets run the very same recogniser, rig
and drawing as a camera. That makes the demo a live test of the pipeline, not
a recording.

## Folders

| Folder          | What                                                                                                               | DOM?                    |
| --------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------- |
| `src/core/`     | Vectors, landmarks, features, pose rules, the recogniser, hand ids, the 1€ filter, settings, camera error messages | No                      |
| `src/ghost/`    | The kinematic hand model with thumb inverse kinematics, the hand shapes, the six-act show, the mouse puppeteer     | No                      |
| `src/puppets/`  | Frames and curves, the `Sketch` collector, springs and `Life`, the hand's own shadow, the five animals             | Uses `Path2D` only      |
| `src/render/`   | Viewport maths, lantern light and penumbra (pure), the paper, the `Stage` renderer                                 | `Stage.ts`, `screen.ts` |
| `src/audio/`    | The call detector (pure) and the synthesised voices (Web Audio)                                                    | `voices.ts`             |
| `src/tracking/` | Camera + MediaPipe, result conversion, capability checks                                                           | not `convert.ts`        |
| `src/app/`      | The controller, DOM lookups, guide pictures, file names                                                            | Yes                     |

The puppets' drawing code builds `Path2D`s and nothing else, so the unit tests
run it in Node with a small stand-in for `Path2D` and `DOMMatrix` that records
every point (`tests/canvasShim.ts`). That is how they can check that a rabbit's
ear really reaches the fingertip.

## Coordinate spaces

There are four, and each conversion lives in one function:

1. **Raw camera image**: MediaPipe's 0..1 across the unmirrored frame.
2. **Display space** (`HandObservation.image`): mirrored, like a mirror, so
   the shadows move the way the hands do. `observe()` mirrors x.
3. **Shape space** (`HandObservation.shape`): the same points with x, y and z
   all in frame heights. Every angle and distance ratio is measured here (see
   [RECOGNITION.md](RECOGNITION.md) for why not MediaPipe's metric landmarks).
4. **Stage pixels**: the camera frame scaled to cover the canvas, like CSS
   `object-fit: cover` (`coverTransform`, `toStage`). Puppets are rigged and
   drawn here, each in its own local frame of palm lengths.

## Timing

- The tracker runs on `requestVideoFrameCallback`: one inference per new
  camera frame, no repeats. The recogniser updates inside that callback.
- Ghost and mouse frames are fed at a camera-like 30 fps from the animation
  loop, with at most a few catch-up frames after a stall, never a burst.
- Drawing runs on `requestAnimationFrame` and only reads the latest scene.

## Loading

The first screen needs about 67 kB of JavaScript (25 kB gzipped).
MediaPipe's JavaScript (166 kB), its WebAssembly runtime (13.8 MB, 3.9 MB
gzipped) and the hand model (7.8 MB) load only when the camera starts. All of
them are served from the app's own origin (a small Vite plugin copies the
runtime into builds; `scripts/fetch-model.mjs` downloads the model with its
SHA-256 pinned). No CDN; it works offline after the first visit, and in
sandboxes that block outside requests.

## Privacy, enforced

Camera frames go from a `<video>` element straight into WebAssembly/WebGL and
are never sent anywhere. Production builds carry a Content-Security-Policy with
`connect-src 'self'`, so the browser refuses any request to another origin.
That matters because MediaPipe Tasks 1.5 tries to send usage metrics to a
Google endpoint once a minute and when it closes; the CSP blocks it, and an
end-to-end test checks that no request leaves the page. See
[PRIVACY.md](PRIVACY.md).

## Failing gracefully

- Camera problems are classified (`classifyCameraError`) into messages a
  person can act on: insecure page, no camera API, blocked by the embedding
  page (told apart from a declined permission by the Permissions Policy),
  declined, no camera, camera busy, tracker failed.
- On software-rendered WebGL, where MediaPipe's GPU path is several times
  slower, the tracker starts on the CPU path instead.
- Without canvas filters the penumbra is made by downscaling; without Web
  Audio the theatre is silent; without `MediaRecorder` it says so and
  snapshots still work; without storage, settings last for the visit.
