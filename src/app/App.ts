import { CallDetector } from '../audio/calls';
import { Voices } from '../audio/voices';
import { CAMERA_MESSAGES, classifyCameraError } from '../core/cameraErrors';
import type { TrackingFrame } from '../core/hand';
import { BIRD_HOW, POSE_RULES, PUPPETS, type PuppetKind } from '../core/poses';
import { PoseRecogniser, type Scene } from '../core/recogniser';
import { loadSettings, saveSettings, type Settings } from '../core/settings';
import { GhostPerformer, SHOW } from '../ghost/performer';
import { puppeteerFrame } from '../ghost/puppeteer';
import { PUPPET_NAMES } from '../puppets';
import { Stage, type RenderStats } from '../render/Stage';
import { coverTransform, fromStage } from '../render/viewport';
import { cameraContext, inFrame, prefersReducedMotion, softwareWebGl } from '../tracking/capabilities';
import type { HandTracker } from '../tracking/HandTracker';
import { drawGuideIcon } from './guideIcons';
import { fileStamp, recordingType } from './files';
import { ui } from './ui';

type Mode = 'intro' | 'demo' | 'camera' | 'mouse';

/** Ghost and mouse frames are fed to the recogniser at a camera-like rate. */
const FRAME_MS = 1000 / 30;
/** In camera mode, after this long with no hands, offer a hint. */
const HINT_AFTER_MS = 4000;
const MAX_RECORDING_MS = 60_000;

/**
 * The controller: owns the modes (start screen, the ghost show, the camera,
 * mouse puppets), feeds frames to the recogniser, renders the stage every
 * animation frame, and wires up the controls. All the logic it calls is pure
 * and tested; this is the browser glue.
 */
export class App {
  private readonly stage: Stage;
  private readonly recogniser = new PoseRecogniser();
  private readonly performer = new GhostPerformer({ jitter: 0.0012, seed: 3 });
  private settings: Settings = loadSettings();
  private mode: Mode = 'intro';
  private scene: Scene | null = null;
  private tracker: HandTracker | null = null;
  private voices: Voices | null = null;
  private readonly detectors = new Map<string, CallDetector>();
  private showClock = 0;
  private feedClock = 0;
  private lastNow = 0;
  private lastHandsAt = 0;
  private cameraStartedAt = 0;
  private lastStats: RenderStats = { puppets: 0, actors: [] };
  private announced = new Set<string>();
  private recorder: MediaRecorder | null = null;
  private recordTimer = 0;
  private toastTimer = 0;
  private diagnostics = false;
  private fps = 0;
  private readonly mouse = { kind: 'rabbit' as PuppetKind, x: 0.5, y: 0.45, open: 0, pressed: false, size: 1 };
  private readonly params = new URLSearchParams(location.search);

  constructor() {
    this.stage = new Stage(ui.stage);
    this.stage.resize();
    this.buildGuide();
    this.buildMouseChips();
    this.wire();
    this.applySettings();
    if (this.params.has('clean')) ui.app.classList.add('clean');
    const start = this.params.get('t');
    if (start !== null) this.showClock = Number(start) || 0;
    if (this.params.has('demo')) this.enter('demo');
    else if (this.params.has('mouse')) this.enter('mouse');
    else this.enter('intro');
    if (this.params.has('freeze')) {
      this.warmUpAndFreeze();
      return;
    }
    requestAnimationFrame((t) => {
      this.lastNow = t;
      this.frame(t);
    });
  }

  // ── Modes ──────────────────────────────────────────────────────────────────

  private enter(mode: Mode): void {
    if (mode !== 'camera') this.stopCamera();
    this.mode = mode;
    this.recogniser.reset();
    this.stage.clear();
    this.scene = null;
    this.detectors.clear();
    this.announced.clear();
    ui.app.dataset.mode = mode;
    ui.intro.hidden = mode !== 'intro';
    ui.bar.hidden = mode === 'intro';
    ui.caption.hidden = mode !== 'demo' && mode !== 'mouse';
    ui.demoControls.hidden = mode !== 'demo';
    ui.mouseControls.hidden = mode !== 'mouse';
    ui.hint.hidden = true;
    ui.more.hidden = true;
    ui.moreButton.setAttribute('aria-expanded', 'false');
    if (mode === 'demo') this.updateCaption();
    if (mode === 'mouse') this.updateMouseCaption();
    if (mode === 'intro') ui.startCamera.focus({ preventScroll: true });
  }

  private async startCamera(): Promise<void> {
    this.ensureVoices();
    ui.cameraError.hidden = true;
    ui.loading.hidden = false;
    ui.loading.textContent = 'Asking for the camera…';
    ui.app.dataset.camera = 'starting';
    ui.startCamera.disabled = true;
    try {
      const { HandTracker } = await import('../tracking/HandTracker');
      this.tracker = await HandTracker.start({
        assetBase: import.meta.env.BASE_URL,
        preferCpu: softwareWebGl(),
        onStatus: (m) => (ui.loading.textContent = m),
        onFrame: (f) => {
          this.onCameraFrame(f);
        },
      });
      this.enter('camera');
      this.cameraStartedAt = performance.now();
      this.lastHandsAt = this.cameraStartedAt;
      ui.app.dataset.camera = 'on';
      this.toast('The lantern is lit. Raise a hand.');
    } catch (err) {
      const problem = classifyCameraError(err, cameraContext());
      const message = CAMERA_MESSAGES[problem];
      ui.app.dataset.camera = `error:${problem}`;
      ui.cameraErrorTitle.textContent = message.title;
      ui.cameraErrorBody.textContent = message.body;
      ui.cameraError.hidden = false;
      console.warn('Camera could not start:', err);
    } finally {
      ui.loading.hidden = true;
      ui.startCamera.disabled = false;
    }
  }

  private stopCamera(): void {
    if (!this.tracker) return;
    this.tracker.stop();
    this.tracker = null;
    ui.app.dataset.camera = 'off';
  }

  private onCameraFrame(frame: TrackingFrame): void {
    if (this.mode !== 'camera') return;
    this.scene = this.recogniser.update(frame);
    if (frame.hands.length > 0) this.lastHandsAt = frame.time;
  }

  // ── The loop ───────────────────────────────────────────────────────────────

  private frame(now: number): void {
    const dt = Math.min(0.1, Math.max(0, (now - this.lastNow) / 1000));
    this.lastNow = now;
    if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05;
    this.stage.resize();
    this.feed(now, dt);
    const reduced = this.settings.calm || prefersReducedMotion();
    this.lastStats = this.stage.render(this.scene, now, dt, {
      skeleton: this.settings.skeleton,
      video: this.mode === 'camera' && this.settings.preview ? (this.tracker?.video ?? null) : null,
      reducedMotion: reduced,
    });
    this.afterRender(now);
    requestAnimationFrame((t) => {
      this.frame(t);
    });
  }

  /** Feeds the recogniser from the ghost show or the mouse at 30 fps (the camera feeds itself). */
  private feed(now: number, dt: number): void {
    if (this.mode === 'camera') return;
    if (this.mode === 'intro' || this.mode === 'demo') {
      this.showClock += dt;
      if (this.mode === 'demo') this.updateCaption();
    }
    if (this.mode === 'mouse') {
      const target = this.mouse.pressed ? 1 : 0;
      this.mouse.open += (target - this.mouse.open) * (1 - Math.exp(-dt / 0.06));
    }
    this.feedClock += dt * 1000;
    // At most a few catch-up frames after a stall, never a burst.
    let steps = 0;
    while (this.feedClock >= FRAME_MS && steps++ < 3) {
      this.feedClock -= FRAME_MS;
      this.scene = this.recogniser.update(this.nextFrame(now));
    }
    if (this.feedClock > FRAME_MS) this.feedClock = 0;
  }

  private nextFrame(now: number): TrackingFrame {
    if (this.mode === 'mouse') return puppeteerFrame(this.mouse, now);
    return this.performer.frame(this.showClock, now);
  }

  private afterRender(now: number): void {
    const stats = this.lastStats;
    const tracks = this.scene?.tracks.filter((t) => !t.lost).length ?? 0;
    ui.app.dataset.hands = String(tracks);
    const live = stats.actors.filter((a) => a.kind !== 'hand' && a.presence >= 0.99).map((a) => a.kind);
    ui.app.dataset.puppets = [...live].sort().join(',');
    this.announceNewPuppets(stats);
    this.playVoices(stats, now);
    if (this.mode === 'camera') {
      const quiet = now - this.lastHandsAt > HINT_AFTER_MS;
      ui.hint.hidden = !quiet;
    }
    if (this.diagnostics) this.updateDiagnostics();
  }

  /** Announces each new puppet once, for screen readers, and shows its name in demo and mouse captions. */
  private announceNewPuppets(stats: RenderStats): void {
    const now = new Set<string>();
    for (const a of stats.actors) {
      if (a.kind === 'hand' || a.presence < 0.99) continue;
      now.add(a.key);
      if (!this.announced.has(a.key)) {
        this.announced.add(a.key);
        ui.announce.textContent = `${PUPPET_NAMES[a.kind]} appeared.`;
      }
    }
    for (const key of [...this.announced]) if (!now.has(key)) this.announced.delete(key);
  }

  /** Puppets call out when their mouth opens: dogs bark, foxes yip, swans honk, birds chirp and whoosh. */
  private playVoices(stats: RenderStats, now: number): void {
    // The silent attract loop behind the start screen makes no sound.
    if (!this.voices || this.mode === 'intro' || !this.settings.sound) return;
    const keys = new Set<string>();
    for (const a of stats.actors) {
      if (a.kind === 'hand' || a.presence < 0.9) continue;
      keys.add(a.key);
      let d = this.detectors.get(a.key);
      if (!d) {
        d = a.kind === 'rabbit' ? new CallDetector(0.6, 0.2, 400) : new CallDetector();
        this.detectors.set(a.key, d);
      }
      // A rabbit thumps when it hops; everyone else uses their mouth.
      const value = a.kind === 'rabbit' ? Math.max(0, -a.velocity.y / 2.5) : a.mouth;
      if (d.update(value, now)) {
        const voice = a.kind === 'rabbit' ? 'thump' : a.kind;
        this.voices.play(voice, 1, a.pan * 0.7);
        if (a.kind === 'bird') this.voices.play('wings', 0.9, a.pan * 0.7);
        ui.app.dataset.calls = String(Number(ui.app.dataset.calls ?? '0') + 1);
      }
    }
    for (const key of [...this.detectors.keys()]) if (!keys.has(key)) this.detectors.delete(key);
  }

  private ensureVoices(): void {
    if (this.voices) {
      void this.voices.resume();
      return;
    }
    try {
      this.voices = new Voices();
      this.voices.muted = !this.settings.sound;
      void this.voices.resume();
    } catch {
      this.voices = null; // no Web Audio: the theatre is silent
    }
  }

  // ── Captions ──────────────────────────────────────────────────────────────

  private updateCaption(): void {
    const { act, index } = GhostPerformer.actAt(this.showClock);
    if (ui.app.dataset.act !== String(index)) {
      ui.app.dataset.act = String(index);
      ui.captionTitle.textContent = act.title;
      ui.captionText.textContent = act.caption;
      ui.actLabel.textContent = `${index + 1} of ${SHOW().length}`;
    }
  }

  private updateMouseCaption(): void {
    const kind = this.mouse.kind;
    ui.captionTitle.textContent = `The ${PUPPET_NAMES[kind].toLowerCase()}`;
    ui.captionText.textContent =
      kind === 'bird'
        ? 'Move the mouse to fly. Hold the button (or Space) to flap.'
        : 'Move the mouse to lead it. Hold the button (or Space) to open its mouth. Scroll to resize.';
    for (const chip of ui.mouseControls.querySelectorAll<HTMLButtonElement>('button')) {
      chip.setAttribute('aria-checked', String(chip.dataset.kind === kind));
    }
  }

  private jumpAct(by: number): void {
    const { index } = GhostPerformer.actAt(this.showClock);
    const count = SHOW().length;
    const next = (index + by + count) % count;
    this.showClock = GhostPerformer.startOf(next);
    this.recogniser.reset();
    this.stage.clear();
    this.updateCaption();
  }

  // ── Snapshots and recordings ───────────────────────────────────────────────

  private snapshot(): void {
    ui.stage.toBlob((blob) => {
      if (!blob) return;
      void download(blob, `umbra-${fileStamp(new Date())}.png`).then((ok) => {
        this.toast(ok ? 'Snapshot saved.' : 'The snapshot was not saved.');
      });
    }, 'image/png');
  }

  private toggleRecording(): void {
    if (this.recorder) {
      this.recorder.stop();
      return;
    }
    const type = recordingType((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t));
    const canvas = ui.stage as HTMLCanvasElement & { captureStream?: (fps: number) => MediaStream };
    if (!type || typeof canvas.captureStream !== 'function') {
      this.toast('This browser cannot record the canvas. Snapshots still work.');
      return;
    }
    const stream = canvas.captureStream(30);
    const audio = this.settings.sound ? this.voices?.stream?.stream.getAudioTracks()[0] : undefined;
    if (audio) stream.addTrack(audio);
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream, { mimeType: type.mime, videoBitsPerSecond: 6_000_000 });
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => {
      clearTimeout(this.recordTimer);
      this.recorder = null;
      ui.recordButton.textContent = 'Record';
      ui.recordButton.classList.remove('recording');
      ui.recordButton.setAttribute('aria-pressed', 'false');
      stream.getVideoTracks().forEach((t) => {
        t.stop();
      });
      void download(new Blob(chunks, { type: type.mime }), `umbra-${fileStamp(new Date())}.${type.extension}`).then(
        (ok) => {
          this.toast(ok ? 'Recording saved.' : 'The recording was not saved.');
        },
      );
    };
    rec.start(250);
    this.recorder = rec;
    ui.recordButton.textContent = 'Stop recording';
    ui.recordButton.classList.add('recording');
    ui.recordButton.setAttribute('aria-pressed', 'true');
    this.recordTimer = window.setTimeout(() => {
      rec.stop();
    }, MAX_RECORDING_MS);
  }

  private toast(text: string): void {
    ui.toast.textContent = text;
    ui.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      ui.toast.hidden = true;
    }, 2600);
  }

  // ── Settings ──────────────────────────────────────────────────────────────

  private applySettings(): void {
    ui.skeletonToggle.checked = this.settings.skeleton;
    ui.previewToggle.checked = this.settings.preview;
    ui.motionToggle.checked = this.settings.calm;
    ui.soundButton.textContent = this.settings.sound ? 'Sound on' : 'Sound off';
    ui.soundButton.setAttribute('aria-pressed', String(this.settings.sound));
    if (this.voices) this.voices.muted = !this.settings.sound;
    saveSettings(this.settings);
  }

  private update(change: Partial<Settings>): void {
    this.settings = { ...this.settings, ...change };
    this.applySettings();
  }

  // ── Building and wiring the UI ─────────────────────────────────────────────

  private buildGuide(): void {
    for (const kind of PUPPETS) {
      const li = document.createElement('li');
      const canvas = document.createElement('canvas');
      canvas.width = 184;
      canvas.height = 184;
      canvas.setAttribute('aria-hidden', 'true');
      drawGuideIcon(canvas, kind);
      const text = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = PUPPET_NAMES[kind];
      const how = document.createElement('span');
      how.textContent = kind === 'bird' ? BIRD_HOW : POSE_RULES[kind].how;
      text.append(name, how);
      li.append(canvas, text);
      ui.guideList.append(li);
    }
  }

  private buildMouseChips(): void {
    PUPPETS.forEach((kind, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.dataset.kind = kind;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(kind === this.mouse.kind));
      b.title = `${PUPPET_NAMES[kind]} (${i + 1})`;
      b.textContent = PUPPET_NAMES[kind];
      b.addEventListener('click', () => {
        this.chooseMousePuppet(kind);
      });
      ui.mouseControls.append(b);
    });
  }

  private chooseMousePuppet(kind: PuppetKind): void {
    this.mouse.kind = kind;
    this.updateMouseCaption();
  }

  private wire(): void {
    ui.startCamera.addEventListener('click', () => {
      void this.startCamera();
    });
    ui.startDemo.addEventListener('click', () => {
      this.ensureVoices();
      this.showClock = 0;
      this.enter('demo');
    });
    ui.startMouse.addEventListener('click', () => {
      this.ensureVoices();
      this.enter('mouse');
    });
    ui.stopButton.addEventListener('click', () => {
      this.enter('intro');
    });
    ui.prevAct.addEventListener('click', () => {
      this.jumpAct(-1);
    });
    ui.nextAct.addEventListener('click', () => {
      this.jumpAct(1);
    });
    ui.guideButton.addEventListener('click', () => {
      ui.guide.showModal();
    });
    ui.hintGuide.addEventListener('click', () => {
      ui.guide.showModal();
    });
    ui.snapButton.addEventListener('click', () => {
      this.snapshot();
    });
    ui.recordButton.addEventListener('click', () => {
      this.ensureVoices();
      this.toggleRecording();
    });
    ui.soundButton.addEventListener('click', () => {
      this.ensureVoices();
      this.update({ sound: !this.settings.sound });
    });
    ui.moreButton.addEventListener('click', () => {
      ui.more.hidden = !ui.more.hidden;
      ui.moreButton.setAttribute('aria-expanded', String(!ui.more.hidden));
    });
    ui.skeletonToggle.addEventListener('change', () => {
      this.update({ skeleton: ui.skeletonToggle.checked });
    });
    ui.previewToggle.addEventListener('change', () => {
      this.update({ preview: ui.previewToggle.checked });
    });
    ui.motionToggle.addEventListener('change', () => {
      this.update({ calm: ui.motionToggle.checked });
    });
    ui.helpButton.addEventListener('click', () => {
      ui.help.showModal();
    });
    ui.diagButton.addEventListener('click', () => {
      this.toggleDiagnostics();
    });

    // Mouse puppets: pointer moves lead, pressing opens the mouth, the wheel resizes.
    const toDisplay = (e: PointerEvent) => {
      const rect = ui.stage.getBoundingClientRect();
      const { width, height, dpr } = this.stage.size;
      const p = fromStage(coverTransform(16 / 9, width, height), {
        x: (e.clientX - rect.left) * dpr,
        y: (e.clientY - rect.top) * dpr,
      });
      this.mouse.x = Math.min(0.98, Math.max(0.02, p.x));
      this.mouse.y = Math.min(0.95, Math.max(0.05, p.y));
    };
    ui.stage.addEventListener('pointermove', (e) => {
      if (this.mode === 'mouse') toDisplay(e);
    });
    ui.stage.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'mouse') return;
      toDisplay(e);
      this.mouse.pressed = true;
      ui.stage.setPointerCapture(e.pointerId);
    });
    const release = () => {
      this.mouse.pressed = false;
    };
    ui.stage.addEventListener('pointerup', release);
    ui.stage.addEventListener('pointercancel', release);
    ui.stage.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'mouse') return;
        e.preventDefault();
        this.mouse.size = Math.min(1.6, Math.max(0.6, this.mouse.size * Math.exp(-e.deltaY * 0.001)));
      },
      { passive: false },
    );

    window.addEventListener('keydown', (e) => {
      if (e.repeat && e.key !== ' ') return;
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (ui.guide.open || ui.help.open) return;
      const n = Number(e.key);
      if (this.mode === 'mouse' && n >= 1 && n <= PUPPETS.length) {
        this.chooseMousePuppet(PUPPETS[n - 1]!);
      } else if (e.key === ' ' && this.mode === 'mouse') {
        e.preventDefault();
        this.mouse.pressed = true;
      } else if (e.key === 'p' || e.key === 'P') {
        if (this.mode !== 'intro') this.snapshot();
      } else if (e.key === 'r' || e.key === 'R') {
        if (this.mode !== 'intro') this.toggleRecording();
      } else if (e.key === 'm' || e.key === 'M') {
        this.ensureVoices();
        this.update({ sound: !this.settings.sound });
      } else if (e.key === 'j' || e.key === 'J') {
        this.update({ skeleton: !this.settings.skeleton });
      } else if (e.key === '?') {
        ui.help.showModal();
      } else if (e.key === '`') {
        this.toggleDiagnostics();
      } else if (e.key === 'Escape') {
        if (!ui.more.hidden) {
          ui.more.hidden = true;
          ui.moreButton.setAttribute('aria-expanded', 'false');
        } else if (this.mode !== 'intro') this.enter('intro');
      } else if (e.key === 'ArrowRight' && this.mode === 'demo') {
        this.jumpAct(1);
      } else if (e.key === 'ArrowLeft' && this.mode === 'demo') {
        this.jumpAct(-1);
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === ' ') this.mouse.pressed = false;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.recorder) this.recorder.stop();
    });
    if (inFrame()) ui.cameraNote.textContent += ' Embedded pages may not be allowed to use the camera.';
  }

  private toggleDiagnostics(): void {
    this.diagnostics = !this.diagnostics;
    ui.diagnostics.hidden = !this.diagnostics;
    if (this.diagnostics) this.updateDiagnostics();
  }

  private updateDiagnostics(): void {
    const s = this.tracker?.stats;
    const lines = [
      `mode ${this.mode} · ${this.fps.toFixed(0)} fps drawn`,
      s
        ? `camera ${s.width}×${s.height} · tracking ${s.fps.toFixed(0)} fps · ${s.inferenceMs.toFixed(1)} ms (${s.delegate})`
        : 'camera off',
    ];
    for (const t of this.scene?.tracks ?? []) {
      const best = Object.entries(t.scores)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([k, v]) => `${k} ${v.toFixed(2)}`)
        .join(', ');
      lines.push(`hand ${t.id}${t.lost ? ' (lost)' : ''}: ${t.shape} · ${best}`);
    }
    const b = this.recogniser.birdScores;
    lines.push(`bird ${b.active ? 'on' : 'off'} · enter ${b.enter.toFixed(2)} · hold ${b.hold.toFixed(2)}`);
    ui.diagText.textContent = lines.join('\n');
  }

  /** For tests and screenshots: plays up to the requested time, then stops on that frame. */
  private warmUpAndFreeze(): void {
    const end = this.showClock;
    this.showClock = Math.max(0, end - 3);
    let now = this.showClock * 1000;
    const step = FRAME_MS / 1000;
    while (this.showClock < end - 1e-6) {
      now += FRAME_MS;
      this.feed(now, step);
      this.lastStats = this.stage.render(this.scene, now, step, {
        skeleton: this.settings.skeleton || this.params.has('skeleton'),
        video: null,
        reducedMotion: true,
      });
    }
    this.afterRender(now);
    ui.app.dataset.frozen = 'true';
  }
}

interface HostDownloads {
  save(request: { filename: string; data: Blob }): Promise<unknown>;
}
interface ArtifactHost {
  use(name: string): Promise<unknown>;
}

/**
 * Saves a file. Inside a Claude artifact, where pages can't start downloads,
 * it goes through the host's `downloads` capability (the viewer confirms);
 * anywhere else, through a temporary `<a download>` link. Resolves to false
 * if the file could not be offered or the viewer declined.
 */
async function download(blob: Blob, name: string): Promise<boolean> {
  const host = (window as Window & { claude?: ArtifactHost }).claude;
  if (host && typeof host.use === 'function') {
    try {
      const downloads = (await host.use('downloads')) as HostDownloads | null;
      if (downloads && typeof downloads.save === 'function') {
        await downloads.save({ filename: name, data: blob });
        return true;
      }
    } catch {
      return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
  return true;
}
