import type { HandLandmarkerResult } from '@mediapipe/tasks-vision';
import { observe, type HandObservation } from '../core/hand';

/** MediaPipe's result for one video frame, as observations in display space (see {@link observe}). */
export function toObservations(
  result: Pick<HandLandmarkerResult, 'landmarks' | 'handedness'>,
  aspect: number,
): HandObservation[] {
  return result.landmarks.map((lm, i) => {
    const label = result.handedness[i]?.[0];
    return observe(lm, aspect, label?.categoryName ?? 'Unknown', label?.score ?? 0);
  });
}
