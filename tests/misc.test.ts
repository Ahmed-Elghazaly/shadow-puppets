import { describe, expect, it } from 'vitest';
import { angleDiff, clamp, cross2, smoothstep, unlerp, wrapAngle } from '../src/core/vec';
import { CallDetector } from '../src/audio/calls';
import { VOICES } from '../src/audio/voices';
import { CAMERA_MESSAGES, classifyCameraError, type CameraContext } from '../src/core/cameraErrors';
import { DEFAULT_SETTINGS, loadSettings, parseSettings, saveSettings } from '../src/core/settings';
import { fileStamp, recordingType } from '../src/app/files';
import { coverTransform, fromStage, toStage } from '../src/render/viewport';
import { flickerNoise, lanternFlicker, shadowBlur } from '../src/render/light';
import { HandAssociator } from '../src/core/handAssociator';
import { OneEuroFilter } from '../src/core/oneEuro';
import { mulberry32 } from '../src/core/random';

describe('vector helpers', () => {
  it('wraps and differences angles the short way round', () => {
    expect(Math.abs(wrapAngle(3 * Math.PI))).toBeCloseTo(Math.PI);
    expect(wrapAngle(7)).toBeCloseTo(7 - 2 * Math.PI);
    expect(wrapAngle(-7)).toBeCloseTo(-7 + 2 * Math.PI);
    expect(angleDiff(3, -3)).toBeCloseTo(2 * Math.PI - 6);
    expect(angleDiff(0.1, 0.3)).toBeCloseTo(0.2);
  });
  it('clamps, steps and unlerps', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(1, 0, 0.25)).toBeCloseTo(1 - smoothstep(0, 1, 0.25));
    expect(smoothstep(2, 2, 1)).toBe(0);
    expect(unlerp(2, 4, 3)).toBe(0.5);
    expect(unlerp(2, 2, 3)).toBe(0);
  });
  it('knows clockwise on a y-down screen', () => {
    expect(cross2({ x: 1, y: 0 }, { x: 0, y: 1 })).toBeGreaterThan(0);
  });
});

describe('CallDetector', () => {
  it('fires once per opening, re-arming only after closing', () => {
    const d = new CallDetector(0.55, 0.3, 100);
    const seq = [0, 0.6, 0.7, 0.5, 0.6, 0.2, 0.6].map((v, i) => d.update(v, i * 200));
    expect(seq).toEqual([false, true, false, false, false, false, true]);
  });
  it('waits a minimum gap between calls', () => {
    const d = new CallDetector(0.5, 0.2, 500);
    expect(d.update(0.9, 0)).toBe(true);
    expect(d.update(0, 100)).toBe(false);
    expect(d.update(0.9, 200)).toBe(false);
    expect(d.update(0.9, 600)).toBe(true);
  });
  it('has short, gentle voices', () => {
    for (const v of Object.values(VOICES)) {
      expect(v.duration).toBeLessThanOrEqual(0.35);
      expect(v.gain).toBeLessThanOrEqual(0.6);
      expect(v.noise).toBeGreaterThanOrEqual(0);
      expect(v.noise).toBeLessThanOrEqual(1);
    }
  });
});

describe('camera errors', () => {
  const ok: CameraContext = { secure: true, hasGetUserMedia: true, policyAllows: true };
  const err = (name: string) => ({ name });
  it('tells a blocked frame from a declined permission', () => {
    expect(classifyCameraError(err('NotAllowedError'), { ...ok, policyAllows: false })).toBe('blocked-by-page');
    expect(classifyCameraError(err('NotAllowedError'), ok)).toBe('denied');
  });
  it('classifies the rest', () => {
    expect(classifyCameraError(err('NotFoundError'), ok)).toBe('no-camera');
    expect(classifyCameraError(err('NotReadableError'), ok)).toBe('in-use');
    expect(classifyCameraError(err('TrackerError'), ok)).toBe('tracker-failed');
    expect(classifyCameraError(err('Weird'), ok)).toBe('unknown');
    expect(classifyCameraError(err('NotAllowedError'), { ...ok, secure: false })).toBe('insecure');
    expect(classifyCameraError(null, { ...ok, hasGetUserMedia: false })).toBe('unsupported');
  });
  it('has a message for every problem, naming Umbra where it helps', () => {
    for (const m of Object.values(CAMERA_MESSAGES)) {
      expect(m.title.length).toBeGreaterThan(5);
      expect(m.body.length).toBeGreaterThan(10);
    }
    expect(CAMERA_MESSAGES['blocked-by-page'].body).toContain('Umbra');
  });
});

describe('settings', () => {
  it('keeps only known, well-typed values', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('nope')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('5')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"sound":false,"skeleton":"yes","evil":1}')).toEqual({ ...DEFAULT_SETTINGS, sound: false });
  });
  it('round-trips through storage and survives a broken one', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    };
    saveSettings({ ...DEFAULT_SETTINGS, calm: true }, storage);
    expect(loadSettings(storage).calm).toBe(true);
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
    expect(() => {
      saveSettings(DEFAULT_SETTINGS, broken);
    }).not.toThrow();
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('files', () => {
  it('stamps file names in local time', () => {
    expect(fileStamp(new Date(2026, 11, 20, 9, 5, 7))).toBe('20261220-090507');
  });
  it('picks the best recording format the browser has', () => {
    expect(recordingType((m) => m.startsWith('video/mp4'))).toEqual({
      mime: 'video/mp4;codecs=avc1,mp4a',
      extension: 'mp4',
    });
    expect(recordingType(() => true)?.extension).toBe('webm');
    expect(recordingType(() => false)).toBeNull();
  });
});

describe('viewport', () => {
  it('covers the stage and maps back exactly', () => {
    const c = coverTransform(16 / 9, 1000, 1000);
    expect(c.scale).toBe(1000);
    const p = toStage(c, { x: 0.5, y: 0.5 });
    expect(p).toEqual({ x: 500, y: 500 });
    const back = fromStage(c, toStage(c, { x: 0.3, y: 0.7 }));
    expect(back.x).toBeCloseTo(0.3);
    expect(back.y).toBeCloseTo(0.7);
    // A 16:9 frame on a wide stage fills the width.
    expect(coverTransform(16 / 9, 2000, 600).scale).toBeCloseTo(1125);
  });
});

describe('the lantern', () => {
  it('flickers within a small range', () => {
    for (let t = 0; t < 60; t += 0.37) {
      const f = lanternFlicker(t);
      expect(f.brightness).toBeGreaterThanOrEqual(0.85);
      expect(f.brightness).toBeLessThanOrEqual(1);
      expect(Math.abs(flickerNoise(t))).toBeLessThanOrEqual(1);
    }
  });
  it('softens bigger shadows more, within limits', () => {
    expect(shadowBlur(70, 720)).toBeLessThan(shadowBlur(200, 720));
    expect(shadowBlur(10, 720)).toBe(0.7);
    expect(shadowBlur(1000, 720)).toBe(7);
  });
});

describe('hand ids', () => {
  it('keeps ids for hands that move a little and gives new ones to new hands', () => {
    const a = new HandAssociator();
    const [first] = a.assign([{ x: 0.3, y: 0.5 }], 0);
    expect(
      a.assign(
        [
          { x: 0.32, y: 0.5 },
          { x: 0.8, y: 0.5 },
        ],
        33,
      ),
    ).toEqual([first, first! + 1]);
    expect(a.assign([{ x: 0.81, y: 0.5 }], 1000)[0]).not.toBe(first);
    a.reset();
    expect(a.assign([{ x: 0.3, y: 0.5 }], 0)[0]).toBeGreaterThan(first!);
  });
});

describe('1€ filter and random numbers', () => {
  it('smooths jitter but follows a move', () => {
    const f = new OneEuroFilter({ minCutoff: 1, beta: 0.5, dCutoff: 1 });
    const rand = mulberry32(1);
    let out = 0;
    for (let i = 0; i < 60; i++) out = f.filter(rand() * 0.02, i * 16);
    expect(Math.abs(out - 0.01)).toBeLessThan(0.006);
    for (let i = 60; i < 120; i++) out = f.filter(1, i * 16);
    expect(out).toBeGreaterThan(0.95);
    expect(f.filter(5, 100)).toBe(out); // out-of-order time is ignored
    f.reset();
    expect(f.filter(3, 2000)).toBe(3);
    expect(f.speed).toBe(0);
  });
  it('repeats with the same seed', () => {
    expect(mulberry32(5)()).toBe(mulberry32(5)());
  });
});
