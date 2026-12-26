/**
 * MediaPipe returns hands in no particular order from frame to frame. This
 * gives each hand a stable id by matching it to the nearest hand seen in the
 * previous frames, so each puppet stays with the hand that is making it.
 */
export interface Point2 {
  readonly x: number;
  readonly y: number;
}

interface Track {
  readonly id: number;
  centre: Point2;
  lastSeen: number;
}

export class HandAssociator {
  private tracks: Track[] = [];
  private nextId = 1;

  /**
   * @param maxJump Largest distance (in display units, 0..1) a hand may move
   *   between frames and keep its id.
   * @param forgetMs How long a hand that has gone missing keeps its id.
   */
  constructor(
    private readonly maxJump = 0.3,
    private readonly forgetMs = 400,
  ) {}

  /** Returns one id per centre, in the same order. */
  assign(centres: readonly Point2[], time: number): number[] {
    this.tracks = this.tracks.filter((t) => time - t.lastSeen <= this.forgetMs);
    const pairs: { d: number; obs: number; track: number }[] = [];
    centres.forEach((c, obs) => {
      this.tracks.forEach((t, track) => {
        const d = Math.hypot(c.x - t.centre.x, c.y - t.centre.y);
        if (d <= this.maxJump) pairs.push({ d, obs, track });
      });
    });
    pairs.sort((a, b) => a.d - b.d);

    const ids: (number | null)[] = centres.map(() => null);
    const usedTracks = new Set<number>();
    for (const p of pairs) {
      if (ids[p.obs] !== null || usedTracks.has(p.track)) continue;
      ids[p.obs] = this.tracks[p.track]!.id;
      usedTracks.add(p.track);
    }
    return centres.map((c, i) => {
      let id = ids[i];
      if (id === null || id === undefined) {
        id = this.nextId++;
        this.tracks.push({ id, centre: c, lastSeen: time });
      } else {
        const track = this.tracks.find((t) => t.id === id)!;
        track.centre = c;
        track.lastSeen = time;
      }
      return id;
    });
  }

  reset(): void {
    this.tracks = [];
  }
}
