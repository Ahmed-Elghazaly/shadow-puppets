import { describe, expect, it } from 'vitest';
import { PoseRecogniser } from '../src/core/recogniser';
import { GhostPerformer, SHOW } from '../src/ghost/performer';

/**
 * The whole ghost show, frame by frame at 30 fps, through the real
 * recogniser, with tracking-like jitter on every landmark. In every act, the
 * act's puppets must be on stage for the whole of their window, and no other
 * puppet may ever appear.
 */
function play(jitter: number, seed: number) {
  const performer = new GhostPerformer({ jitter, seed });
  const rec = new PoseRecogniser();
  const results = SHOW().map(() => ({ missing: [] as number[], unexpected: new Set<string>() }));
  const start = (i: number) => GhostPerformer.startOf(i);
  for (let t = 0; t < GhostPerformer.length; t += 1 / 30) {
    const scene = rec.update(performer.frame(t));
    const { act, index, t: local } = GhostPerformer.actAt(t);
    const kinds = scene.actors.map((a) => a.kind).filter((k) => k !== 'hand');
    const allowed = new Set(act.expect.map((e) => e.kind));
    // Ignore the first moment of an act, while the last act's puppet leaves.
    if (local > 0.5) for (const k of kinds) if (!allowed.has(k)) results[index]!.unexpected.add(k);
    for (const e of act.expect) {
      if (local >= e.from && local <= e.to && !kinds.includes(e.kind))
        results[index]!.missing.push(+(t - start(index)).toFixed(2));
    }
  }
  return results;
}

describe('the ghost show', () => {
  it('runs for about 51 seconds in six acts', () => {
    expect(SHOW()).toHaveLength(6);
    expect(GhostPerformer.length).toBeCloseTo(51, 0);
    expect(GhostPerformer.actAt(GhostPerformer.length + 1).index).toBe(0);
    expect(GhostPerformer.actAt(-1).index).toBe(5);
  });

  for (const [label, jitter, seed] of [
    ['without jitter', 0, 1],
    ['with 1.5 mm of jitter', 0.0015, 2],
    ['with 3 mm of jitter', 0.003, 3],
  ] as const) {
    it(`shows exactly the right puppets in every act, ${label}`, () => {
      const results = play(jitter, seed);
      results.forEach((r, i) => {
        expect(r.missing, `${SHOW()[i]!.title}: missing at`).toEqual([]);
        expect([...r.unexpected], `${SHOW()[i]!.title}: unexpected`).toEqual([]);
      });
    });
  }

  it('drops hands that leave the screen', () => {
    const performer = new GhostPerformer();
    // The swan act ends with the hand lowered out of view.
    const end = GhostPerformer.startOf(3) + SHOW()[3]!.duration - 0.05;
    expect(performer.frame(end).hands).toHaveLength(0);
  });
});
