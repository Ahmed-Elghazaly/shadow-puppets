# Changelog

## 1.0.0 (2026-12-20)

First release.

- Five hand shadows recognised from a webcam with MediaPipe's hand model, in the browser: rabbit, fox, dog, swan, and a two-handed bird. Each hand can make its own puppet.
- Puppets move with the fingers: ears, jaws, beaks and flight feathers are measured from the tracked joints; bodies and tails follow on springs.
- A lantern-lit paper screen with penumbra that grows with the shadow, a flickering flame and drifting dust (calm mode turns them off).
- A six-act ghost show that plays every shadow through the real recogniser, and mouse or touch puppets for when there is no camera.
- Synthesised voices: woof, yip, honk, chirp and wing beats, rabbit thumps.
- Snapshots (PNG) and recordings (WebM or MP4, with sound).
- A guide with a picture of each hand shape, help, keyboard shortcuts and diagnostics.
- Privacy enforced by a Content-Security-Policy that blocks every outside connection, including MediaPipe's usage metrics.
- 126 unit tests (including real photos through the real model, and 200 varied hands per shape) and 9 browser tests (including real photos through a fake camera).
