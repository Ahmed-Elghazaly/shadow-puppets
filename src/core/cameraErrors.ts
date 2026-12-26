/** Why the camera (or the hand tracker behind it) could not start, in terms a player can act on. */
export type CameraProblem =
  'insecure' | 'unsupported' | 'blocked-by-page' | 'denied' | 'no-camera' | 'in-use' | 'tracker-failed' | 'unknown';

export interface CameraContext {
  /** window.isSecureContext */
  readonly secure: boolean;
  /** Whether navigator.mediaDevices.getUserMedia exists. */
  readonly hasGetUserMedia: boolean;
  /** Permissions-Policy verdict for "camera" if the browser can tell, else null. */
  readonly policyAllows: boolean | null;
}

/** Classifies a getUserMedia failure (a DOMException, usually) into a {@link CameraProblem}. */
export function classifyCameraError(err: unknown, ctx: CameraContext): CameraProblem {
  if (!ctx.secure) return 'insecure';
  if (!ctx.hasGetUserMedia) return 'unsupported';
  const name = typeof err === 'object' && err !== null && 'name' in err ? String(err.name) : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      // A frame without allow="camera" fails the same way as a "Block" click; the policy tells them apart.
      return ctx.policyAllows === false ? 'blocked-by-page' : 'denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'no-camera';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'in-use';
    case 'TrackerError':
      return 'tracker-failed';
    default:
      return 'unknown';
  }
}

export const CAMERA_MESSAGES: Readonly<Record<CameraProblem, { readonly title: string; readonly body: string }>> = {
  insecure: {
    title: 'This page needs https',
    body: 'Browsers only share the camera with secure pages. Open it on https:// or on localhost.',
  },
  unsupported: {
    title: 'This browser has no camera access',
    body: 'Try a current version of Chrome, Edge, Safari or Firefox.',
  },
  'blocked-by-page': {
    title: 'The camera is blocked here',
    body: "This page is running inside a frame that doesn't allow camera access. To make shadows with your hands, open Umbra directly, on https:// or localhost, rather than embedded.",
  },
  denied: {
    title: 'Camera permission was declined',
    body: 'Allow the camera from the icon in the address bar, then try again. Video never leaves your device.',
  },
  'no-camera': {
    title: 'No camera found',
    body: 'Connect a webcam, or watch the demo or play the puppets with your mouse instead.',
  },
  'in-use': {
    title: 'The camera is busy',
    body: 'Another app or tab may be using it. Close it and try again.',
  },
  'tracker-failed': {
    title: 'Hand tracking could not start',
    body: 'The hand-tracking model failed to load on this device. The demo and mouse puppets still work.',
  },
  unknown: {
    title: 'The camera could not start',
    body: 'Something unexpected went wrong. The demo and mouse puppets still work.',
  },
};
