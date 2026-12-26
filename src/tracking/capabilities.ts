import type { CameraContext } from '../core/cameraErrors';

interface PolicyApi {
  allowsFeature(feature: string): boolean;
}

/** Permissions-Policy verdict for a feature (e.g. "camera"), or null when the browser can't say. */
export function policyAllows(feature: string): boolean | null {
  const d = document as Document & { permissionsPolicy?: PolicyApi; featurePolicy?: PolicyApi };
  const api = d.permissionsPolicy ?? d.featurePolicy;
  try {
    return api ? api.allowsFeature(feature) : null;
  } catch {
    return null;
  }
}

export function cameraContext(): CameraContext {
  return {
    secure: window.isSecureContext,
    // mediaDevices is undefined on insecure pages, whatever the types say.
    hasGetUserMedia: typeof (navigator.mediaDevices as MediaDevices | undefined)?.getUserMedia === 'function',
    policyAllows: policyAllows('camera'),
  };
}

/** True inside an iframe (or when the parent can't be read, which also means a frame). */
export function inFrame(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * True when WebGL is software-rendered (SwiftShader, llvmpipe…), e.g. on a
 * machine with no GPU or a blocked driver. MediaPipe's GPU path is then
 * several times slower than its WebAssembly CPU path, so pick the CPU.
 */
export function softwareWebGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
  } catch {
    return true;
  }
}
