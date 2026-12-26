# Privacy

Umbra uses your camera to see your hands. Here is exactly what happens to the
picture, and how that is enforced rather than promised.

## What happens to the camera picture

- The picture goes from the camera into a `<video>` element in the page, and
  from there into MediaPipe's hand model, which runs in WebAssembly (and WebGL,
  where available) on your device.
- The model returns 21 points per hand. Umbra keeps only the latest few frames
  of those points, in memory, to draw the shadows. It never stores the camera
  picture, never draws it anywhere but the optional small preview, and keeps
  nothing when you leave.
- Snapshots and recordings are of the shadow screen, not the camera, and are
  saved only to your own downloads, when you ask.

## How "nothing leaves your device" is enforced

Production builds include a Content-Security-Policy:

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:;
connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:;
style-src 'self' 'unsafe-inline'; font-src 'self'; object-src 'none';
base-uri 'self'; form-action 'none'
```

`connect-src 'self'` means the browser itself refuses every network request to
any other origin, whatever the code tries to do. The model, the WebAssembly
runtime and the font are all served from the app's own origin.

This matters in practice. MediaPipe Tasks Vision 1.5 tries to send usage
metrics (the task type and timings, not images) to
`odml.pa.googleapis.com` about once a minute and when it is closed. In Umbra
those requests are blocked by the policy; you may see "refused to connect"
lines in the browser console, which is the policy working.

The end-to-end test "the camera and hand-tracking model start, and nothing
leaves the device" starts the camera and the real model, stops them (which is
when MediaPipe tries to flush its metrics), and fails if any request went to
another origin.

## Settings

Four on/off settings (sound, joints, camera preview, calm mode) are kept in
your browser's local storage under `umbra.settings.v1`. Nothing else is stored.

## The demo page

The demo page on claude.ai runs inside a sandboxed frame that does not allow
the camera at all, so there it offers the ghost show and the mouse puppets
only, and loads no tracking model.
