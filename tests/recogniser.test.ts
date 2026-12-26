import { describe, expect, it } from 'vitest';
import { DEFAULT_RECOGNISER, PoseRecogniser, type Scene } from '../src/core/recogniser';
import type { TrackingFrame } from '../src/core/hand';
import { FIST, OPEN, postures } from '../src/ghost/postures';
import { ghostFrame, observeGhost } from './helpers';

const P = postures();
const frame = (time: number, ...hands: ReturnType<typeof observeGhost>[]): TrackingFrame => ({
  time,
  aspect: 16 / 9,
  hands,
});
const kinds = (s: Scene) => s.actors.map((a) => a.kind).sort();

/** Feeds frames every 33 ms from `from` for `ms`, returning the last scene. */
function run(rec: PoseRecogniser, from: number, ms: number, make: (t: number) => TrackingFrame): Scene {
  let scene: Scene | null = null;
  for (let t = from; t < from + ms; t += 1000 / 30) scene = rec.update(make(t));
  return scene!;
}

describe('PoseRecogniser', () => {
  const rabbit = observeGhost(P.rabbit, { roll: -15 });
  const fist = observeGhost(FIST);

  it('waits for the dwell time before a puppet appears', () => {
    const rec = new PoseRecogniser();
    const early = run(rec, 0, DEFAULT_RECOGNISER.dwellMs - 40, (t) => frame(t, rabbit));
    expect(kinds(early)).toEqual(['hand']);
    const later = run(rec, DEFAULT_RECOGNISER.dwellMs, 200, (t) => frame(t, rabbit));
    expect(kinds(later)).toEqual(['rabbit']);
  });

  it('ignores a shape that only flickers for a frame or two', () => {
    const rec = new PoseRecogniser();
    run(rec, 0, 800, (t) => frame(t, fist));
    // Two frames of a perfect rabbit in the middle of a fist.
    const s = run(rec, 800, 800, (t) => frame(t, t < 870 ? rabbit : fist));
    expect(kinds(s)).toEqual(['hand']);
  });

  it('keeps the puppet through a dropped frame, then lets it go when the hand leaves', () => {
    const rec = new PoseRecogniser();
    run(rec, 0, 600, (t) => frame(t, rabbit));
    const gap = rec.update(frame(700)); // one empty frame
    expect(kinds(gap)).toEqual(['rabbit']);
    expect(gap.tracks[0]!.lost).toBe(true);
    const back = rec.update(frame(733, rabbit));
    expect(kinds(back)).toEqual(['rabbit']);
    expect(back.tracks).toHaveLength(1);
    const gone = run(rec, 800, DEFAULT_RECOGNISER.lostMs + 100, (t) => frame(t));
    expect(gone.actors).toEqual([]);
  });

  it('goes back to a plain hand when the shape is let go', () => {
    const rec = new PoseRecogniser();
    run(rec, 0, 600, (t) => frame(t, rabbit));
    const s = run(rec, 600, 600, (t) => frame(t, observeGhost(OPEN)));
    expect(kinds(s)).toEqual(['hand']);
  });

  it('keeps the fox while it opens its mouth, which its strict entry rule would not allow', () => {
    const rec = new PoseRecogniser();
    run(rec, 0, 600, (t) => frame(t, observeGhost(P.fox)));
    const s = run(rec, 600, 1500, (t) => frame(t, observeGhost(t % 600 < 300 ? P.foxOpen : P.fox)));
    expect(kinds(s)).toEqual(['fox']);
  });

  it('switches straight from one puppet to another', () => {
    const rec = new PoseRecogniser();
    run(rec, 0, 600, (t) => frame(t, observeGhost(P.fox)));
    const s = run(rec, 600, 600, (t) => frame(t, rabbit));
    expect(kinds(s)).toEqual(['rabbit']);
  });

  it('gives each hand its own puppet', () => {
    const rec = new PoseRecogniser();
    const s = run(rec, 0, 800, (t) =>
      ghostFrame(
        [
          { pose: P.dog, x: 0.3, y: 0.6, roll: 90 },
          { pose: P.fox, x: 0.72, y: 0.7, roll: 0, left: true },
        ],
        t,
      ),
    );
    expect(kinds(s)).toEqual(['dog', 'fox']);
    expect(new Set(s.actors.map((a) => a.hands[0]!.id)).size).toBe(2);
  });

  it('joins two open hands with touching thumbs into a bird, and lets them go again', () => {
    const rec = new PoseRecogniser();
    // As the audience sees them: the left hand on the left, both tilted out, thumbs meeting in the middle.
    const pair = (gap: number) => [
      { pose: OPEN, x: 0.5 - gap, y: 0.75, roll: -32, left: true },
      { pose: OPEN, x: 0.5 + gap, y: 0.75, roll: 32, left: false },
    ];
    const s = run(rec, 0, 800, (t) => ghostFrame(pair(0.062), t));
    expect(kinds(s)).toEqual(['bird']);
    expect(s.actors[0]!.key).toMatch(/^bird:\d+\+\d+$/);
    // Pull them apart.
    const apart = run(rec, 800, 800, (t) => ghostFrame(pair(0.25), t));
    expect(kinds(apart)).toEqual(['hand', 'hand']);
  });

  it('does not make a bird from a hand that is already a puppet', () => {
    const rec = new PoseRecogniser();
    const s = run(rec, 0, 900, (t) =>
      ghostFrame(
        [
          { pose: P.rabbit, x: 0.438, y: 0.75, roll: -32, left: true },
          { pose: OPEN, x: 0.562, y: 0.75, roll: 32, left: false },
        ],
        t,
      ),
    );
    expect(kinds(s)).toEqual(['hand', 'rabbit']);
  });

  it('lets a hand that has stopped making its puppet join a bird', () => {
    const rec = new PoseRecogniser();
    // A dog first, on the hand that will be the bird's right wing…
    run(rec, 0, 600, (t) => ghostFrame([{ pose: P.dog, x: 0.56, y: 0.75, roll: 90 }], t));
    // …then both hands open with their thumbs together. The tilted open hand
    // could still "hold" the dog, but its dog entry score is nil, so the bird wins.
    const s = run(rec, 600, 1200, (t) =>
      ghostFrame(
        [
          { pose: OPEN, x: 0.438, y: 0.75, roll: -32, left: true },
          { pose: OPEN, x: 0.562, y: 0.75, roll: 32, left: false },
        ],
        t,
      ),
    );
    expect(kinds(s)).toEqual(['bird']);
  });

  it('can be reset', () => {
    const rec = new PoseRecogniser();
    run(rec, 0, 600, (t) => frame(t, rabbit));
    rec.reset();
    expect(kinds(rec.update(frame(700, rabbit)))).toEqual(['hand']);
    expect(rec.birdScores.active).toBe(false);
  });
});
