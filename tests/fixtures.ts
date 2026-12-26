import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { observe, type HandObservation } from '../src/core/hand';

interface RawHand {
  readonly handedness: string;
  readonly score: number;
  readonly image: readonly (readonly [number, number, number])[];
}
interface RawCase {
  readonly id: string;
  readonly photo: string;
  readonly width: number;
  readonly height: number;
  readonly hands: readonly RawHand[];
}

/** One real photo (or a variant of it), as the app would see it from the camera. */
export interface RealCase {
  readonly id: string;
  readonly photo: string;
  readonly aspect: number;
  readonly hands: readonly HandObservation[];
}

const file = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'real-hands.json'), 'utf8')) as {
  cases: RawCase[];
};

export const REAL_CASES: readonly RealCase[] = file.cases.map((c) => {
  const aspect = c.width / c.height;
  return {
    id: c.id,
    photo: c.photo,
    aspect,
    hands: c.hands.map((h) =>
      observe(
        h.image.map(([x, y, z]) => ({ x, y, z })),
        aspect,
        h.handedness,
        h.score,
      ),
    ),
  };
});
