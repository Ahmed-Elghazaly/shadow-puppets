# Umbra

**A shadow puppet theatre for your webcam.** Make the classic hand shadows (a rabbit, a fox, a dog, a swan, and with both hands a bird) and they come alive on a lantern-lit paper screen: ears that are your fingers, jaws that open with your thumb, wings whose feathers are your fingers. All in the browser.

![A rabbit meets a dog on the lantern-lit screen: two hands, two puppets](docs/images/hero.jpg)

**[Open the live site](https://ahmed-elghazaly.github.io/shadow-puppets/)**: it works on a phone or laptop, camera included, because it is served over https.

No server, no uploads, no images. Hand tracking runs on your device with MediaPipe; every animal is drawn from your tracked joints; the page's security policy stops it talking to anything but its own origin.

|                                                                                                                           |                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| ![A real photo of a V sign through the real hand model becomes a rabbit, its ears on the fingers](docs/images/camera.jpg) | ![Two real open hands with touching thumbs become a bird, one flight feather per finger](docs/images/camera-bird.jpg) |

_Real photos through Chromium's fake camera and MediaPipe's real model, with the tracked joints shown: the V sign is the rabbit, two open hands with touching thumbs are the bird. This is one of the end-to-end tests._

---

## Contents

- [What you can do](#what-you-can-do)
- [Quick start](#quick-start)
- [The five shadows](#the-five-shadows)
- [How it works, in one minute](#how-it-works-in-one-minute)
- [The interesting problems](#the-interesting-problems)
- [How accurate is it?](#how-accurate-is-it)
- [Tech stack and why](#tech-stack-and-why)
- [Project layout](#project-layout)
- [Scripts](#scripts)
- [Testing](#testing)
- [Browser support and graceful failure](#browser-support-and-graceful-failure)
- [Privacy](#privacy)
- [Accessibility](#accessibility)
- [Limitations and ideas](#limitations-and-ideas)
- [Licence](#licence)

Deep dives in [`docs/`](docs): [Recognising hand shadows](docs/RECOGNITION.md) · [Puppets, light and shadow](docs/PUPPETS.md) · [Architecture](docs/ARCHITECTURE.md) · [Privacy](docs/PRIVACY.md)

---

## What you can do

- **Make five hand shadows** and watch each turn into an animal. Hold a plain open hand and you see your own hand's shadow, forearm and all.
- **Move them with your fingers.** The rabbit's ears are your index and middle fingers, joint by joint. The fox talks when you open your thumb. The dog barks when you drop your little finger. The swan opens its beak as you part your thumb, its neck your own arm. The bird flaps when you bend your fingers.
- **Two at once.** Each hand makes its own puppet, so a rabbit can meet a dog.
- **Light and shadow that behave.** Bring your hand nearer the camera (nearer the lantern) and its shadow grows and softens together, as a real shadow does. The lantern flickers; dust drifts in its beam.
- **Hear them.** Synthesised woofs, yips, honks, chirps and wing beats, and a rabbit's thump when it hops.
- **Watch the ghost hands.** A six-act show in which simulated hands make every shadow, through the very same recogniser your hands use.
- **No camera? Use the mouse or a finger.** Pick a puppet, lead it around, hold the button to open its mouth, scroll to resize.
- **Keep it.** Snapshots (PNG) and recordings (WebM or MP4, with sound).
- **Learn the shapes** from a guide with a picture of each one, drawn from the same hand model.

![The five puppets and the mouse puppets](docs/images/puppets.jpg)

## Quick start

Requirements: Node.js 20.19 or newer (22 recommended, see `.nvmrc`).

```bash
npm install
npm run dev
```

Open the address Vite prints (usually <http://localhost:5173>). The first run downloads MediaPipe's hand model (7.8 MB) into `public/models/` and checks its SHA-256.

**The camera needs a secure page.** Browsers only share the camera with `https://` pages and `localhost`, so the dev server works as is. To play on a phone, deploy it: the included GitHub Pages workflow (`.github/workflows/pages.yml`) builds and publishes the site on every push to `main`. Embedded inside another site, the camera works only if the embedding page allows it (`<iframe allow="camera">`); otherwise Umbra says so and offers the show and the mouse puppets.

```bash
npm run build     # production site in dist/
npm run preview
```

**For the best shadows:** light on your hands, a plain background behind them, hands about an arm's length from the camera, and hold a shape still for a moment the first time.

## The five shadows

![The shape guide: a picture of each hand shape](docs/images/guide.jpg)

| Puppet     | Make it                                                                          | Move it                                                                |
| ---------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| **Rabbit** | A V with your index and middle fingers; hold the other two down with your thumb. | The fingers are the ears. Lift your hand quickly to hop.               |
| **Fox**    | Index and little fingers up; touch the middle and ring fingertips to your thumb. | Open the thumb to talk.                                                |
| **Dog**    | A flat hand held sideways, fingers together, thumb up.                           | Drop the little finger to open the jaw and bark. The thumb is the ear. |
| **Swan**   | All your fingertips on your thumb, like a beak; bend your wrist.                 | Part the thumb to open the beak. Your arm is the neck.                 |
| **Bird**   | Two open hands, thumbs crossed or touching.                                      | Bend your fingers to flap.                                             |

| Key                     | Does                                                |
| ----------------------- | --------------------------------------------------- |
| `1`–`5`                 | Choose a puppet (mouse mode)                        |
| `Space` or click (hold) | Open the mouth, flap the wings (mouse mode)         |
| Scroll                  | Bigger or smaller (mouse mode)                      |
| `P` · `R` · `M` · `J`   | Snapshot · record · sound · show the tracked joints |
| `←` `→`                 | Previous or next act (the show)                     |
| `?` · `` ` `` · `Esc`   | Help · diagnostics · close                          |

## How it works, in one minute

```
camera ─▶ MediaPipe Hand Landmarker (WebAssembly + WebGL, on device)
              │ 21 landmarks per hand
              ▼
        observe() ── mirrored for display; x, y, z on one scale
              ▼
        measureHand() ── finger bends, thumb contacts, tip spread, which way the hand points
              ▼
        pose rules ── soft truth values: a strict "enter" and a looser "hold" score per puppet
              ▼
        PoseRecogniser ── smoothing · threshold + margin + dwell · hold + grace · the two-hand bird
              ▼
        Scene: "rabbit:3", "bird:1+2", "hand:4"
              ▼
        Stage ── each puppet's head rigged from the joints, its body on springs,
                 drawn into a shadow mask, blurred by depth, multiplied onto lantern-lit paper
```

The ghost show and the mouse puppets don't fake any of this: they are a kinematic hand model that produces the same 21 landmarks, fed through the same recogniser, rig and drawing.

## The interesting problems

**Which landmarks to trust.** MediaPipe's metric "world" landmarks look like the obvious thing to measure joint angles on, but on its own sample photos they fold badly for some views of the back of the hand: a flat open hand read its index finger as bent 148°. A hand shadow is a projection anyway, so Umbra measures on the image landmarks with x, y and z on one scale, where straight fingers read 10–30° and curled ones 175–260° in every photo. Details: [docs/RECOGNITION.md](docs/RECOGNITION.md).

**Poses that can move.** A fox that disappears the moment it opens its mouth is no good, but a thumb away from the snout is exactly what its pose rule forbids. So every puppet has two rules: a strict one to appear, and a looser one to stay, which also compares fingers with each other ("the snout fingers are clearly more bent than the ears") so a relaxed hand doesn't keep a puppet alive.

**Not flashing puppets.** On the way from one shape to another a hand passes through others for a frame or two. A puppet appears only when its score passes 0.6, beats the current shape by 0.15 and keeps doing so for 140 ms; it stays through 220 ms of doubt and 300 ms of lost tracking.

**The hand drives the head, physics the rest.** Ears, jaws, beaks and feathers are drawn from the joints themselves (the tests check the rabbit's ear passes within 0.12 palm lengths of each fingertip). Bodies and tails hang from the head on critically damped springs, sub-stepped so they behave the same at any frame rate. Details: [docs/PUPPETS.md](docs/PUPPETS.md).

**A shadow that looks like a shadow.** Each puppet is drawn solid, blurred by a penumbra that grows with the shadow's size (as a real one does when the hand nears the light), then multiplied onto painted paper so the grain shows through. The lantern breathes and its flame sways, nudging every shadow.

**Union, not winding.** A silhouette made of one path with overlapping parts leaves light holes wherever two parts wind opposite ways; Umbra collects each part separately and fills them one by one, so a shadow is always the union of its parts.

**A hand model that can really touch.** For the fox's snout or the swan's beak the thumb must actually meet the fingertips, so the ghost hand bends its thumb by inverse kinematics (coordinate descent over four joints, with restarts) until the gap is under a few millimetres.

## How accurate is it?

| Test                                                                                                                                                                                  | Result                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MediaPipe's real model on its real sample photos (41 variants: mirrored, rotated ±25° and ±50°, shrunk, two-hand composites)                                                          | The V-sign photos: all 7 a rabbit (score ≥ 0.9). Fists, thumbs-up, pointing and open hands: all 29 no puppet (every score < 0.1). Two hands, thumbs together: all 4 a bird; pulled apart: none. |
| Each shape made 200 times by the ghost hand with real-world variation (every joint ±8°, turned ±25° in and out of the picture, tilted ±15°, 45 cm–1 m away, either hand, 2 mm jitter) | Rabbit 200/200, fox 200/200, dog 198/200, swan 199/200. **Never** mistaken for another puppet. Open, relaxed, fist, pointing and V-thumb-out hands: never a puppet.                             |
| The 51-second show at 30 fps, with 0, 1.5 mm and 3 mm of jitter                                                                                                                       | Every act's puppets present throughout; no other puppet ever appears.                                                                                                                           |
| Real photos through Chromium's fake camera into the running app                                                                                                                       | A rabbit, then a bird.                                                                                                                                                                          |

What this does **not** prove: no test has seen a live person on a real webcam, and the fox, dog and swan have no real-photo test (no suitable public photos could be fetched here). See [docs/RECOGNITION.md](docs/RECOGNITION.md#6-what-is-not-verified).

## Tech stack and why

| Choice                                                         | Why                                                                                                                                                                                                      |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TypeScript (strict)**, no framework                          | A canvas app with a handful of controls; a framework would add weight and no clarity. `noUncheckedIndexedAccess` catches the landmark-index bugs this code invites.                                      |
| **MediaPipe Hand Landmarker** (Tasks Vision 1.5)               | Accurate 21-point hands, two at once, GPU and CPU paths, fully on device. Loaded only when the camera starts.                                                                                            |
| **Canvas 2D**                                                  | Runs on every phone. Shadows are filled paths, blurred with canvas filters (or by downscaling where those are missing) and multiplied onto the paper.                                                    |
| **Web Audio**                                                  | Voices synthesised from tiny recipes: no samples to download or license.                                                                                                                                 |
| **Vite 8**                                                     | Fast dev server; a small plugin serves MediaPipe's WebAssembly from the app's own origin and copies it into builds; another adds the CSP.                                                                |
| **Vitest 5 + Playwright**                                      | Pure logic, including every puppet's drawing (run in Node with a recording stand-in for `Path2D`), is unit-tested with coverage thresholds; the browser parts are tested in Chromium with a fake camera. |
| **ESLint (typescript-eslint strict, type-checked) + Prettier** | One style; the type-aware rules catch floating promises and unnecessary conditions.                                                                                                                      |

## Project layout

```
src/
  core/       vectors, landmarks, features, pose rules, the recogniser, hand ids, 1€ filter, settings, camera errors
  ghost/      kinematic hand model with thumb IK, hand shapes, the six-act show, the mouse puppeteer
  puppets/    frames and curves, the Sketch collector, springs and Life, the hand's own shadow, five animals
  render/     viewport maths, lantern light and penumbra, the paper, the Stage renderer
  audio/      call detection and synthesised voices
  tracking/   camera + MediaPipe, result conversion, capability checks
  app/        the controller, DOM lookups, guide pictures, file names
tests/        unit tests (Vitest) and the real-photo landmark fixture
e2e/          browser tests (Playwright)
scripts/      model download with checksum, landmark extraction from real photos, fake-camera video builder
docs/         deep dives and screenshots
```

## Scripts

| Command                              | Does                                                                                     |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| `npm run dev`                        | Dev server (downloads the model first if needed)                                         |
| `npm run build`                      | Production build in `dist/`, with the CSP                                                |
| `npm run build:artifact`             | A relative-path, unminified build without the tracker model, for the claude.ai demo page |
| `npm run check`                      | Types, lint, formatting, unit tests with coverage thresholds (what CI runs)              |
| `npm test` · `npm run coverage`      | Unit tests · with coverage                                                               |
| `npm run test:e2e`                   | Builds, serves and runs the browser tests                                                |
| `node scripts/extract-landmarks.mjs` | Re-makes `tests/fixtures/real-hands.json` from MediaPipe's sample photos                 |
| `scripts/make-hand-video.sh out.y4m` | Builds the fake-camera video for the real-hands browser test (needs ffmpeg)              |

## Testing

- **126 unit tests**, about 93 % line coverage of the logic (browser glue is excluded and covered by the browser tests): features and their invariance to position, size, rotation and handedness; every pose rule against real photos; recogniser timing, hysteresis, lost hands, switching and the bird; the hand model's bone lengths, projection and contacts; 200-sample accuracy surveys; the whole show; each puppet's rig (ears on fingertips, jaws and beaks that open, facing the right way) and drawing; springs, blinks, the lantern, viewport maths, settings, file names, voices.
- **9 browser tests** in Chromium: the start screen and the show behind it; every act of the show; mouse puppets, number keys and barking; snapshot PNG and recorded WebM; the guide's pictures and remembered settings; the camera and model starting with **no request leaving the page**; a blocked camera in a foreign iframe; **real photos through the fake camera becoming a rabbit, then a bird**; the phone layout and touch.

```bash
npm run check
npm run test:e2e   # set HAND_VIDEO=$PWD/hands.y4m (from scripts/make-hand-video.sh) for the real-hands test
```

CI (`.github/workflows/ci.yml`) runs both on every push and pull request, including the real-hands test.

## Browser support and graceful failure

Made for current Chrome, Edge, Safari and Firefox, desktop and mobile. Tested here in Chromium only.

- Camera problems get specific, actionable messages: not https, no camera API, blocked by the embedding page (told apart from a declined permission), declined, no camera, camera busy, tracker failed.
- On software-rendered WebGL (no GPU), the tracker uses MediaPipe's CPU path, which is then several times faster.
- No canvas filters: the penumbra is made by downscaling. No Web Audio: silent. No `MediaRecorder`: it says so; snapshots still work. No storage: settings last for the visit.

## Privacy

Video never leaves your device, and that is enforced: production builds carry a Content-Security-Policy with `connect-src 'self'`, so the browser refuses every request to another origin. That matters, because MediaPipe Tasks 1.5 tries to send usage metrics to Google once a minute; the policy blocks them, and a browser test checks nothing leaves the page. See [docs/PRIVACY.md](docs/PRIVACY.md).

## Accessibility

- Every control is a real button or checkbox, reachable by keyboard, with visible focus; dialogs are native `<dialog>`s.
- A live region announces each puppet as it appears ("Fox appeared."), and act changes in the show.
- Calm mode, and the system's reduced-motion setting, stop the lantern flicker and the dust.
- The mouse puppets make every animal playable without a camera, or with one hand.

![On a phone: the start screen and the swan](docs/images/phone.jpg)

## Limitations and ideas

- Hand shadows are traditionally made side-on to the light; webcams track hands best palm-on. The rules work both ways, but some shapes are clearer palm-on.
- MediaPipe tracks two hands at most, so one bird or two solo puppets at a time.
- Ideas: more shadows (a crocodile from two hands, a snail, a deer), a story mode with scenery, sharing a recorded show as a GIF.

## Licence

MIT, see [LICENSE](LICENSE). Third-party components and their licences are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
