import type { Vec2 } from '../core/vec';
import type { Actor, Scene } from '../core/recogniser';
import { HAND_BONES } from '../core/hand';
import { mulberry32 } from '../core/random';
import { PUPPET_DRAWINGS } from '../puppets';
import { handShadow, palmUnit } from '../puppets/handShadow';
import { Sketch } from '../puppets/sketch';
import { Life } from '../puppets/life';
import type { PuppetInput } from '../puppets/types';
import { coverTransform, toStage } from './viewport';
import { lanternFlicker, shadowBlur } from './light';
import { paintScreen } from './screen';

/** One thing being drawn: a live actor, or one fading away. */
interface Performer {
  readonly key: string;
  readonly kind: Actor['kind'];
  readonly life: Life;
  /** The last hands it was made from, in stage pixels (kept so it can fade out after the hand has gone). */
  input: PuppetInput;
  live: boolean;
}

export interface StageView {
  /** Draw the tracked joints over the shadows. */
  readonly skeleton: boolean;
  /** Show the camera image in a corner. */
  readonly video: HTMLVideoElement | null;
  readonly reducedMotion: boolean;
}

export interface ActorStats {
  readonly key: string;
  readonly kind: Actor['kind'];
  /** 0..1, how far it has appeared. */
  readonly presence: number;
  /** 0..1, how open its mouth (or how folded its wings) is. */
  readonly mouth: number;
  /** Where it is across the screen, −1 (left) … 1 (right), for stereo. */
  readonly pan: number;
  /** Head velocity, palm lengths per second (y down). */
  readonly velocity: Vec2;
}

export interface RenderStats {
  /** How many puppets (not plain hands) are fully on screen. */
  readonly puppets: number;
  readonly actors: readonly ActorStats[];
}

/**
 * Draws the theatre: a paper screen lit from behind by a flickering lantern,
 * and on it the shadows of hands and puppets, each softened by its distance
 * from the light. Shadows are drawn as solid shapes into a mask (one actor at
 * a time, so an eye hole only cuts its own animal), blurred by depth, then
 * multiplied onto the paper so its grain shows through, as a real shadow's does.
 */
export class Stage {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly mask = document.createElement('canvas');
  private readonly layer = document.createElement('canvas');
  private readonly small = document.createElement('canvas');
  private paper: HTMLCanvasElement | null = null;
  private readonly performers = new Map<string, Performer>();
  private readonly filterSupported: boolean;
  private seed = 1;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private motes: { x: number; y: number; r: number; speed: number; phase: number }[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    const probe = document.createElement('canvas').getContext('2d');
    if (probe) probe.filter = 'blur(2px)';
    this.filterSupported = probe?.filter === 'blur(2px)';
    const rand = mulberry32(11);
    this.motes = Array.from({ length: 46 }, () => ({
      x: rand(),
      y: rand(),
      r: 0.6 + rand() * 1.6,
      speed: 0.004 + rand() * 0.012,
      phase: rand() * Math.PI * 2,
    }));
  }

  /** Matches the canvas to its CSS size. Returns true when it changed. */
  resize(): boolean {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (w === this.canvas.width && h === this.canvas.height && dpr === this.dpr) return false;
    this.canvas.width = w;
    this.canvas.height = h;
    for (const c of [this.mask, this.layer]) {
      c.width = w;
      c.height = h;
    }
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.paper = paintScreen(w, h, dpr);
    return true;
  }

  /** The canvas, for snapshots and recordings. */
  get element(): HTMLCanvasElement {
    return this.canvas;
  }

  get size(): { readonly width: number; readonly height: number; readonly dpr: number } {
    return { width: this.width, height: this.height, dpr: this.dpr };
  }

  /** Converts a scene's hands into stage pixels. */
  inputFor(actor: Actor, aspect: number): PuppetInput {
    const cover = coverTransform(aspect, this.width, this.height);
    return {
      hands: actor.hands.map((h) => h.hand.image.map((p) => toStage(cover, p))),
      features: actor.hands.map((h) => h.features),
      stage: { width: this.width, height: this.height },
    };
  }

  render(scene: Scene | null, now: number, dt: number, view: StageView): RenderStats {
    if (!this.paper) this.resize();
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const t = now / 1000;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.drawImage(this.paper!, 0, 0);

    // Lantern flicker: the light breathes, and its flame sways, which nudges the shadows.
    const flicker = view.reducedMotion ? { brightness: 1, sway: { x: 0, y: 0 } } : lanternFlicker(t);
    if (flicker.brightness < 1) {
      ctx.fillStyle = `rgba(40, 18, 4, ${(1 - flicker.brightness).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    this.sync(scene);
    const mctx = this.mask.getContext('2d')!;
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.globalCompositeOperation = 'source-over';
    mctx.clearRect(0, 0, w, h);

    const stats: ActorStats[] = [];
    let puppets = 0;
    for (const p of [...this.performers.values()].sort(
      (a, b) => Number(a.kind === 'hand') - Number(b.kind === 'hand'),
    )) {
      const head = p.input.hands[0]?.[9];
      if (!head) continue;
      const unit = palmUnit(p.input.hands[0]!);
      p.life.tick(dt, head, unit, p.live ? 1 : 0);
      if (!p.live && p.life.presence <= 0) {
        this.performers.delete(p.key);
        continue;
      }
      const mouth = this.drawPerformer(mctx, p, dt, unit, flicker.sway);
      stats.push({
        key: p.key,
        kind: p.kind,
        presence: p.life.presence,
        mouth,
        pan: (head.x / w) * 2 - 1,
        velocity: p.life.velocity,
      });
      if (p.kind !== 'hand' && p.live && p.life.presence >= 0.99) puppets++;
    }

    // Tint the mask the colour of a lantern shadow and multiply it onto the paper.
    mctx.globalCompositeOperation = 'source-in';
    mctx.globalAlpha = 1;
    mctx.fillStyle = '#2a170b';
    mctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.93;
    ctx.drawImage(this.mask, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    if (!view.reducedMotion) this.drawMotes(t);
    if (view.skeleton && scene) this.drawSkeleton(scene);
    if (view.video) this.drawVideo(view.video, scene?.aspect ?? 16 / 9);
    return { puppets, actors: stats };
  }

  /** Brings the performers in line with the scene: new actors appear, gone ones start fading. */
  private sync(scene: Scene | null): void {
    const liveKeys = new Set<string>();
    if (scene) {
      for (const actor of scene.actors) {
        liveKeys.add(actor.key);
        const input = this.inputFor(actor, scene.aspect);
        const existing = this.performers.get(actor.key);
        if (existing) {
          existing.input = input;
          existing.live = true;
        } else {
          this.performers.set(actor.key, {
            key: actor.key,
            kind: actor.kind,
            life: new Life(this.seed++, scene.time / 1000),
            input,
            live: true,
          });
        }
      }
      // A fading actor whose hand is still tracked keeps following it.
      for (const p of this.performers.values()) {
        if (liveKeys.has(p.key)) continue;
        p.live = false;
        const ids = p.key.split(':')[1]?.split('+').map(Number) ?? [];
        const tracks = ids.map((id) => scene.tracks.find((tr) => tr.id === id));
        if (tracks.every((tr) => tr !== undefined)) {
          p.input = this.inputFor({ key: p.key, kind: p.kind, hands: tracks, since: 0 }, scene.aspect);
        }
      }
    } else {
      for (const p of this.performers.values()) p.live = false;
    }
  }

  /** Draws one performer into the shadow mask; returns how open its mouth is. */
  private drawPerformer(mctx: CanvasRenderingContext2D, p: Performer, dt: number, unit: number, sway: Vec2): number {
    const lctx = this.layer.getContext('2d')!;
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, this.width, this.height);
    const sketch = new Sketch();
    let mouth = 0;
    if (p.kind === 'hand') {
      for (const hand of p.input.hands) handShadow(sketch, hand, { armLength: Math.max(this.width, this.height) });
    } else {
      const puppet = PUPPET_DRAWINGS[p.kind];
      const rig = puppet.rig(p.input);
      mouth = rig.mouth;
      puppet.draw(sketch, rig, p.input, p.life, dt, p.life.presence);
    }
    lctx.fillStyle = '#000';
    for (const part of sketch.parts) lctx.fill(part);
    lctx.globalCompositeOperation = 'destination-out';
    for (const hole of sketch.holes) lctx.fill(hole);
    lctx.globalCompositeOperation = 'source-over';

    // Softness from the hand's distance to the lantern (a bigger shadow is a nearer hand).
    const blur = shadowBlur(unit, this.height) * this.dpr;
    const dx = sway.x * unit * 0.02;
    const dy = sway.y * unit * 0.02;
    mctx.globalCompositeOperation = 'lighter';
    mctx.globalAlpha = p.life.presence;
    if (this.filterSupported) {
      mctx.filter = `blur(${blur.toFixed(2)}px)`;
      mctx.drawImage(this.layer, dx, dy);
      mctx.filter = 'none';
    } else {
      // Without canvas filters (older Safari), blur by drawing small and scaling up.
      const k = Math.max(1, blur / 1.5);
      this.small.width = Math.max(1, Math.round(this.width / k));
      this.small.height = Math.max(1, Math.round(this.height / k));
      const sctx = this.small.getContext('2d')!;
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(this.layer, 0, 0, this.small.width, this.small.height);
      mctx.imageSmoothingQuality = 'high';
      mctx.drawImage(this.small, dx, dy, this.width, this.height);
    }
    mctx.globalAlpha = 1;
    return mouth;
  }

  private drawMotes(t: number): void {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.motes) {
      const x = ((m.x + Math.sin(t * 0.2 + m.phase) * 0.02 + t * m.speed * 0.3) % 1) * this.width;
      const y = ((m.y - t * m.speed + 10) % 1) * this.height;
      const a = 0.05 + 0.05 * Math.sin(t * 0.7 + m.phase);
      ctx.fillStyle = `rgba(255, 226, 170, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, m.r * this.dpr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawSkeleton(scene: Scene): void {
    const ctx = this.ctx;
    const cover = coverTransform(scene.aspect, this.width, this.height);
    ctx.lineWidth = 1.5 * this.dpr;
    for (const track of scene.tracks) {
      const pts = track.hand.image.map((p) => toStage(cover, p));
      ctx.strokeStyle = track.lost ? 'rgba(255,255,255,0.3)' : 'rgba(255, 244, 214, 0.85)';
      ctx.beginPath();
      for (const [a, b] of HAND_BONES) {
        ctx.moveTo(pts[a]!.x, pts[a]!.y);
        ctx.lineTo(pts[b]!.x, pts[b]!.y);
      }
      ctx.stroke();
      ctx.fillStyle = '#ffb347';
      for (const q of pts) {
        ctx.beginPath();
        ctx.arc(q.x, q.y, 2.2 * this.dpr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawVideo(video: HTMLVideoElement, aspect: number): void {
    if (video.readyState < 2) return;
    const ctx = this.ctx;
    const w = Math.round(Math.min(this.width * 0.22, 260 * this.dpr));
    const h = Math.round(w / aspect);
    const x = this.width - w - 16 * this.dpr;
    const y = this.height - h - 16 * this.dpr;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.translate(x + w, y);
    ctx.scale(-1, 1); // mirrored, like the shadows
    ctx.drawImage(video, 0, 0, w, h);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255, 236, 200, 0.6)';
    ctx.lineWidth = this.dpr;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  /** Forgets every actor at once (for example when switching between the demo and the camera). */
  clear(): void {
    this.performers.clear();
  }
}
