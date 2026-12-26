import { createReadStream, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * MediaPipe's WebAssembly runtime is served from our own origin instead of a
 * CDN: no third-party requests, and it works offline and in sandboxes that
 * block outside fetches. Dev serves it straight from node_modules; builds
 * copy it into `mediapipe/`.
 */
function mediapipeRuntime(emit: boolean): Plugin {
  const require = createRequire(import.meta.url);
  const wasmDir = join(dirname(require.resolve('@mediapipe/tasks-vision')), 'wasm');
  const files = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];
  return {
    name: 'mediapipe-runtime',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split('?')[0]?.match(/\/mediapipe\/([\w.]+)$/)?.[1];
        if (!name || !files.includes(name)) return next();
        res.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        createReadStream(join(wasmDir, name)).pipe(res);
      });
    },
    generateBundle() {
      if (!emit) return;
      for (const name of files) {
        this.emitFile({ type: 'asset', fileName: `mediapipe/${name}`, source: readFileSync(join(wasmDir, name)) });
      }
    },
  };
}

/**
 * A Content-Security-Policy that only lets the page talk to its own origin.
 * MediaPipe Tasks (1.5) posts usage metrics to a Google endpoint once a
 * minute; this blocks that, and anything else, at the browser level, which
 * is what makes "nothing leaves your device" a guarantee rather than a hope.
 * Production builds only: Vite's dev server needs inline scripts and a
 * websocket, and the artifact host's sandbox applies its own policy.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function contentSecurityPolicy(enabled: boolean): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml(html) {
      if (!enabled) return html;
      return html.replace(
        '<meta charset="utf-8" />',
        `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`,
      );
    },
  };
}

/**
 * The artifact build runs inside claude.ai's sandboxed frame, which refuses
 * the camera. It ships without the 22 MB of tracker runtime and model (the app
 * explains that the camera is blocked and offers the show and mouse puppets),
 * and with a search description for the artifact gallery.
 */
function artifactExtras(enabled: boolean): Plugin {
  return {
    name: 'artifact-extras',
    apply: 'build',
    transformIndexHtml(html) {
      if (!enabled) return html;
      return html.replace(
        '</title>',
        '</title>\n    <meta name="claude:search" content="Umbra, a shadow puppet theatre: make hand shadows in front of a webcam and they turn into animated animals (rabbit, fox, dog, swan, bird) that move with your fingers, with hand tracking in the browser. A ghost-hand show demonstrates every shadow; play the puppets with a mouse or touch, take snapshots and record video. Warm lantern-lit paper screen with soft shadows. Also called hand shadow puppets or shadowgraphy." />',
      );
    },
    closeBundle() {
      if (enabled) rmSync(join(import.meta.dirname, 'dist-artifact', 'models'), { recursive: true, force: true });
    },
  };
}

/**
 * `npm run build` makes the production site in dist/.
 * `npm run build:artifact` makes a relative-path, unminified build for
 * hosting under a sub-path (such as a Claude artifact), where the published
 * code should stay readable.
 */
export default defineConfig(({ mode }) => ({
  base: mode === 'artifact' ? './' : '/',
  plugins: [
    mediapipeRuntime(mode !== 'artifact'),
    contentSecurityPolicy(mode !== 'artifact'),
    artifactExtras(mode === 'artifact'),
  ],
  build: {
    target: 'es2022',
    sourcemap: mode !== 'artifact',
    minify: mode !== 'artifact',
    outDir: mode === 'artifact' ? 'dist-artifact' : 'dist',
    chunkSizeWarningLimit: 700,
  },
}));
