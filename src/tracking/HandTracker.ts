import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { TrackingFrame } from '../core/hand';
import { toObservations } from './convert';

export interface TrackerStats {
  /** Tracked frames per second. */
  fps: number;
  /** Milliseconds per MediaPipe inference (smoothed). */
  inferenceMs: number;
  delegate: 'GPU' | 'CPU';
  width: number;
  height: number;
}

export interface TrackerOptions {
  /** Base URL that holds `mediapipe/` (the wasm runtime) and `models/hand_landmarker.task`. */
  readonly assetBase: string;
  readonly onFrame: (frame: TrackingFrame) => void;
  readonly onStatus?: (message: string) => void;
  /** Start on the CPU (WebAssembly) path instead of trying the GPU first. */
  readonly preferCpu?: boolean;
}

/** An error the app reports as "hand tracking could not start" rather than a camera problem. */
export class TrackerError extends Error {
  override readonly name = 'TrackerError';
}

/**
 * Camera + MediaPipe Hand Landmarker, entirely on the device: frames go from
 * the <video> element straight into WebAssembly/WebGL and are never sent
 * anywhere. Landmarks come back mirrored, so the shadows move like a mirror image.
 */
export class HandTracker {
  readonly stats: TrackerStats = { fps: 0, inferenceMs: 0, delegate: 'GPU', width: 0, height: 0 };
  private running = true;
  private lastVideoTime = -1;
  private lastFrameAt = 0;
  private frameHandle = 0;

  private constructor(
    readonly video: HTMLVideoElement,
    private readonly stream: MediaStream,
    private readonly landmarker: HandLandmarker,
    private readonly options: TrackerOptions,
    delegate: 'GPU' | 'CPU',
  ) {
    this.stats.delegate = delegate;
    this.stats.width = video.videoWidth;
    this.stats.height = video.videoHeight;
    this.schedule();
  }

  /**
   * Asks for the camera, loads the model (in parallel), and starts tracking.
   * Camera errors are thrown as the browser's DOMException; model errors as {@link TrackerError}.
   */
  static async start(options: TrackerOptions): Promise<HandTracker> {
    const media = navigator.mediaDevices as MediaDevices | undefined;
    if (!media?.getUserMedia) throw new DOMException('No camera API', 'NotSupportedError');
    const stream = await media.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
    });
    try {
      options.onStatus?.('Loading the hand-tracking model…');
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      video.srcObject = stream;
      const [{ landmarker, delegate }] = await Promise.all([
        HandTracker.loadModel(options.assetBase, options.preferCpu ?? false),
        video.play(),
      ]);
      return new HandTracker(video, stream, landmarker, options, delegate);
    } catch (err) {
      stream.getTracks().forEach((t) => {
        t.stop();
      });
      if (err instanceof TrackerError) throw err;
      throw new TrackerError(err instanceof Error ? err.message : String(err));
    }
  }

  private static async loadModel(
    base: string,
    preferCpu: boolean,
  ): Promise<{ landmarker: HandLandmarker; delegate: 'GPU' | 'CPU' }> {
    // Loaded on demand so the demo, keys and touch play start without it.
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks(`${base}mediapipe`);
    const create = (delegate: 'GPU' | 'CPU') =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${base}models/hand_landmarker.task`, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    const order: ('GPU' | 'CPU')[] = preferCpu ? ['CPU', 'GPU'] : ['GPU', 'CPU'];
    let lastError: unknown;
    for (const delegate of order) {
      try {
        return { landmarker: await create(delegate), delegate };
      } catch (err) {
        lastError = err; // e.g. no WebGL2: fall back to the other path
      }
    }
    throw new TrackerError(lastError instanceof Error ? lastError.message : String(lastError));
  }

  stop(): void {
    this.running = false;
    const v = this.video as HTMLVideoElement & { cancelVideoFrameCallback?: (h: number) => void };
    if (typeof v.cancelVideoFrameCallback === 'function') v.cancelVideoFrameCallback(this.frameHandle);
    else cancelAnimationFrame(this.frameHandle);
    this.stream.getTracks().forEach((t) => {
      t.stop();
    });
    this.video.srcObject = null;
    this.landmarker.close();
  }

  private schedule(): void {
    if (!this.running) return;
    // requestVideoFrameCallback fires once per new camera frame: no wasted
    // inferences on repeated frames, and no missed ones.
    if (typeof this.video.requestVideoFrameCallback === 'function') {
      this.frameHandle = this.video.requestVideoFrameCallback(() => {
        this.tick();
      });
    } else {
      this.frameHandle = requestAnimationFrame(() => {
        this.tick();
      });
    }
  }

  private tick(): void {
    if (!this.running) return;
    const v = this.video;
    if (v.readyState >= 2 && v.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = v.currentTime;
      const now = performance.now();
      const result = this.landmarker.detectForVideo(v, now);
      const spent = performance.now() - now;
      this.stats.inferenceMs += (spent - this.stats.inferenceMs) * 0.1;
      if (this.lastFrameAt > 0) {
        const fps = 1000 / Math.max(1, now - this.lastFrameAt);
        this.stats.fps += (fps - this.stats.fps) * 0.1;
      }
      this.lastFrameAt = now;
      this.stats.width = v.videoWidth;
      this.stats.height = v.videoHeight;
      const aspect = v.videoWidth > 0 && v.videoHeight > 0 ? v.videoWidth / v.videoHeight : 16 / 9;
      this.options.onFrame({ time: now, aspect, hands: toObservations(result, aspect) });
    }
    this.schedule();
  }
}
