import { distance2, type Vec2 } from './vec';
import { measureHand, palmCentreOf, type HandFeatures } from './features';
import { LM, type HandObservation, type TrackingFrame } from './hand';
import { HandAssociator } from './handAssociator';
import { BIRD_RULE, POSE_RULES, SOLO_PUPPETS, type PairGeometry, type PuppetKind, type SoloPuppet } from './poses';

/** What a single hand is showing: one of the one-hand puppets, or just itself. */
export type HandShape = SoloPuppet | 'hand';

export interface RecogniserOptions {
  /** A pose must score at least this to appear. */
  readonly enter: number;
  /** …and beat the current pose by this much. */
  readonly margin: number;
  /** …for this long, so a hand passing through a shape on its way to another does not flash a puppet. */
  readonly dwellMs: number;
  /** A puppet stays while its (looser) hold score is above this… */
  readonly hold: number;
  /** …or has dipped below it for less than this. */
  readonly graceMs: number;
  /** Time constant of the score smoothing. */
  readonly smoothingMs: number;
  /** A hand that disappears keeps its puppet this long (tracking drops a frame or two now and then). */
  readonly lostMs: number;
}

export const DEFAULT_RECOGNISER: RecogniserOptions = {
  enter: 0.6,
  margin: 0.15,
  dwellMs: 140,
  hold: 0.35,
  graceMs: 220,
  smoothingMs: 90,
  lostMs: 300,
};

/** One tracked hand, as of the latest frame. */
export interface HandTrack {
  readonly id: number;
  /** The latest observation (the last one seen, if the hand is momentarily lost). */
  readonly hand: HandObservation;
  readonly features: HandFeatures;
  /** The shape this hand is making on its own (ignoring the bird). */
  readonly shape: HandShape;
  /** Smoothed entry scores per one-hand puppet, for diagnostics. */
  readonly scores: Readonly<Record<SoloPuppet, number>>;
  /** True while the hand is out of sight but still within the grace period. */
  readonly lost: boolean;
}

/** Something on the shadow screen: a puppet, or a hand that is just a hand. */
export interface Actor {
  /** Stable for as long as this puppet lives, e.g. "fox:3" or "bird:1+2". */
  readonly key: string;
  readonly kind: PuppetKind | 'hand';
  /** The hand(s) that make it: one, or two for the bird. */
  readonly hands: readonly HandTrack[];
  /** When it appeared, ms. */
  readonly since: number;
}

export interface Scene {
  readonly time: number;
  readonly aspect: number;
  readonly tracks: readonly HandTrack[];
  readonly actors: readonly Actor[];
}

interface TrackState {
  readonly id: number;
  hand: HandObservation;
  features: HandFeatures;
  lastSeen: number;
  enter: Record<SoloPuppet, number>;
  hold: Record<SoloPuppet, number>;
  shape: HandShape;
  shapeSince: number;
  candidate: HandShape | null;
  candidateSince: number;
  lowSince: number | null;
  lost: boolean;
}

interface BirdState {
  readonly ids: readonly [number, number];
  readonly since: number;
  lowSince: number | null;
}

const zeroScores = (): Record<SoloPuppet, number> => ({ rabbit: 0, fox: 0, dog: 0, swan: 0 });

/** The two hands' geometry for the bird: thumb gap and relative size, on screen. */
export function pairGeometry(a: HandTrack | TrackState, b: HandTrack | TrackState): PairGeometry {
  const ta = a.hand.shape[LM.THUMB_TIP]!;
  const tb = b.hand.shape[LM.THUMB_TIP]!;
  const pa = a.features.palmOnScreen;
  const pb = b.features.palmOnScreen;
  return {
    thumbGap: distance2(ta, tb) / ((pa + pb) / 2),
    sizeRatio: Math.max(pa, pb) / Math.max(1e-6, Math.min(pa, pb)),
  };
}

/**
 * Turns a stream of tracked hands into a stable scene of puppets.
 *
 * Each frame, every hand's pose scores are smoothed. A hand changes shape only
 * when a pose's strict entry score passes a threshold, beats the current shape
 * by a margin and keeps doing so for a short dwell; a puppet then stays for as
 * long as its looser hold score allows, so it can move (open its jaw, flap)
 * without being lost. The two-hand bird is decided the same way for a pair.
 */
export class PoseRecogniser {
  private readonly associator = new HandAssociator(0.35, 400);
  private states = new Map<number, TrackState>();
  private bird: BirdState | null = null;
  private birdEnter = 0;
  private birdHold = 0;
  private birdCandidateSince: number | null = null;
  private lastTime: number | null = null;

  constructor(private readonly options: RecogniserOptions = DEFAULT_RECOGNISER) {}

  update(frame: TrackingFrame): Scene {
    const o = this.options;
    const t = frame.time;
    const dt = this.lastTime === null ? 0 : Math.max(0, t - this.lastTime);
    this.lastTime = t;
    const k = dt === 0 ? 1 : 1 - Math.exp(-dt / o.smoothingMs);

    const centres: Vec2[] = frame.hands.map((h) => palmCentreOf(h.image));
    const ids = this.associator.assign(centres, t);

    ids.forEach((id, i) => {
      const hand = frame.hands[i]!;
      const features = measureHand(hand);
      let s = this.states.get(id);
      if (!s) {
        s = {
          id,
          hand,
          features,
          lastSeen: t,
          enter: zeroScores(),
          hold: zeroScores(),
          shape: 'hand',
          shapeSince: t,
          candidate: null,
          candidateSince: t,
          lowSince: null,
          lost: false,
        };
        this.states.set(id, s);
        for (const p of SOLO_PUPPETS) {
          s.enter[p] = POSE_RULES[p].enter(features);
          s.hold[p] = POSE_RULES[p].hold(features);
        }
      } else {
        const kk = s.lost ? 1 : k;
        for (const p of SOLO_PUPPETS) {
          s.enter[p] += (POSE_RULES[p].enter(features) - s.enter[p]) * kk;
          s.hold[p] += (POSE_RULES[p].hold(features) - s.hold[p]) * kk;
        }
      }
      s.hand = hand;
      s.features = features;
      s.lastSeen = t;
      s.lost = false;
      this.step(s, t);
    });

    // Hands out of sight keep their shape for a moment, then go.
    const seen = new Set(ids);
    for (const s of this.states.values()) {
      if (seen.has(s.id)) continue;
      s.lost = true;
      if (t - s.lastSeen > o.lostMs) this.states.delete(s.id);
    }

    this.updateBird(t, k);
    return this.scene(t, frame.aspect);
  }

  reset(): void {
    this.states.clear();
    this.associator.reset();
    this.bird = null;
    this.birdEnter = 0;
    this.birdHold = 0;
    this.birdCandidateSince = null;
    this.lastTime = null;
  }

  /** One hand's state machine. */
  private step(s: TrackState, t: number): void {
    const o = this.options;
    // The best other shape by entry score.
    let best: SoloPuppet | null = null;
    for (const p of SOLO_PUPPETS) {
      if (p === s.shape) continue;
      if (best === null || s.enter[p] > s.enter[best]) best = p;
    }
    const current = s.shape === 'hand' ? 0 : s.enter[s.shape];
    const wants = best !== null && s.enter[best] >= o.enter && s.enter[best] >= current + o.margin ? best : null;

    if (wants !== null) {
      if (s.candidate !== wants) {
        s.candidate = wants;
        s.candidateSince = t;
      }
      if (t - s.candidateSince >= o.dwellMs) {
        this.setShape(s, wants, t);
        return;
      }
    } else {
      s.candidate = null;
    }

    // The current puppet fades back to a plain hand when its hold score stays low.
    if (s.shape !== 'hand') {
      if (s.hold[s.shape] < o.hold) {
        s.lowSince ??= t;
        if (t - s.lowSince >= o.graceMs) this.setShape(s, 'hand', t);
      } else {
        s.lowSince = null;
      }
    }
  }

  private setShape(s: TrackState, shape: HandShape, t: number): void {
    s.shape = shape;
    s.shapeSince = t;
    s.candidate = null;
    s.lowSince = null;
  }

  private updateBird(t: number, k: number): void {
    const o = this.options;
    const visible = [...this.states.values()].filter((s) => !s.lost);
    if (this.bird) {
      const [a, b] = this.bird.ids.map((id) => this.states.get(id));
      if (!a || !b) {
        this.bird = null;
        return;
      }
      if (a.lost || b.lost) return; // hold the bird through a dropped frame
      const g = pairGeometry(a, b);
      this.birdHold += (BIRD_RULE.hold(a.features, b.features, g) - this.birdHold) * k;
      if (this.birdHold < o.hold) {
        this.bird.lowSince ??= t;
        if (t - this.bird.lowSince >= o.graceMs) this.bird = null;
      } else {
        this.bird.lowSince = null;
      }
      return;
    }
    if (visible.length !== 2) {
      this.birdEnter = 0;
      this.birdCandidateSince = null;
      return;
    }
    const [a, b] = visible as [TrackState, TrackState];
    const g = pairGeometry(a, b);
    this.birdEnter += (BIRD_RULE.enter(a.features, b.features, g) - this.birdEnter) * k;
    // A hand that really is making a puppet of its own is not half of a bird;
    // one only holding on to a puppet it has stopped making (its entry score
    // is low) gives way, by the same rule as switching between puppets.
    const busy = (s: TrackState) => s.shape !== 'hand' && s.enter[s.shape] + o.margin > this.birdEnter;
    if (this.birdEnter >= o.enter && !busy(a) && !busy(b)) {
      this.birdCandidateSince ??= t;
      if (t - this.birdCandidateSince >= o.dwellMs) {
        const ids = [a.id, b.id].sort((x, y) => x - y) as [number, number];
        this.bird = { ids, since: t, lowSince: null };
        this.birdHold = 1;
        this.birdCandidateSince = null;
        for (const s of [a, b]) this.setShape(s, 'hand', t);
      }
    } else {
      this.birdCandidateSince = null;
    }
  }

  private scene(t: number, aspect: number): Scene {
    const tracks: HandTrack[] = [...this.states.values()]
      .sort((a, b) => a.id - b.id)
      .map((s) => ({
        id: s.id,
        hand: s.hand,
        features: s.features,
        shape: s.shape,
        scores: { ...s.enter },
        lost: s.lost,
      }));
    const byId = new Map(tracks.map((tr) => [tr.id, tr]));
    const actors: Actor[] = [];
    const inBird = new Set<number>();
    if (this.bird) {
      const [a, b] = this.bird.ids;
      inBird.add(a).add(b);
      actors.push({ key: `bird:${a}+${b}`, kind: 'bird', hands: [byId.get(a)!, byId.get(b)!], since: this.bird.since });
    }
    for (const tr of tracks) {
      if (inBird.has(tr.id)) continue;
      const s = this.states.get(tr.id)!;
      actors.push({ key: `${tr.shape}:${tr.id}`, kind: tr.shape, hands: [tr], since: s.shapeSince });
    }
    return { time: t, aspect, tracks, actors };
  }

  /** The bird's smoothed scores, for diagnostics. */
  get birdScores(): { readonly enter: number; readonly hold: number; readonly active: boolean } {
    return { enter: this.birdEnter, hold: this.birdHold, active: this.bird !== null };
  }
}
