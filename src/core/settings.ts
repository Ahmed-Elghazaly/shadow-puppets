/** What the player chose, remembered between visits. */
export interface Settings {
  readonly sound: boolean;
  readonly skeleton: boolean;
  readonly preview: boolean;
  /** No lantern flicker or floating dust. */
  readonly calm: boolean;
}

export const DEFAULT_SETTINGS: Settings = { sound: true, skeleton: false, preview: false, calm: false };

const KEY = 'umbra.settings.v1';

/** Keeps only known keys with the right types, so a stale or tampered entry can't break the app. */
export function parseSettings(raw: string | null): Settings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return DEFAULT_SETTINGS;
    const o = v as Record<string, unknown>;
    const flag = (k: keyof Settings) => (typeof o[k] === 'boolean' ? o[k] : DEFAULT_SETTINGS[k]);
    return { sound: flag('sound'), skeleton: flag('skeleton'), preview: flag('preview'), calm: flag('calm') };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Storage may be unavailable (private mode, sandboxed frames); settings then last for the visit. */
export function loadSettings(storage: Pick<Storage, 'getItem'> | null = safeStorage()): Settings {
  try {
    return parseSettings(storage?.getItem(KEY) ?? null);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings, storage: Pick<Storage, 'setItem'> | null = safeStorage()): void {
  try {
    storage?.setItem(KEY, JSON.stringify(s));
  } catch {
    // ignore: quota or a sandbox
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
