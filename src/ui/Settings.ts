import { DEFAULT_CHARACTER_ID, sanitizeCharacterId } from '../player/CharacterCatalog';
import { DEFAULT_LANGUAGE, sanitizeLanguage } from '../i18n/I18n';
import type { Language } from '../i18n/I18n';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface Settings {
  masterVolume: number;
  /** Stored for later: there is no music in the game yet. */
  musicVolume: number;
  sfxVolume: number;
  /** Multiplier on the base mouse sensitivity (0.002 rad per pixel). */
  mouseSensitivity: number;
  graphicsQuality: GraphicsQuality;
  /** Fraction of the native resolution that is rendered (0.5 - 1). */
  renderScale: number;
  /** Id from CharacterCatalog. */
  character: string;
  /** Interface language. */
  language: Language;
}

export const DEFAULT_SETTINGS: Settings = {
  masterVolume: 0.6,
  musicVolume: 0.5,
  sfxVolume: 1,
  mouseSensitivity: 1,
  graphicsQuality: 'high',
  renderScale: 1,
  character: DEFAULT_CHARACTER_ID,
  language: DEFAULT_LANGUAGE,
};

export const SETTING_LIMITS = {
  volume: { min: 0, max: 1 },
  mouseSensitivity: { min: 0.25, max: 3 },
  renderScale: { min: 0.5, max: 1 },
} as const;

/** Pixel-ratio cap per quality level (the only thing quality changes at the moment). */
export const QUALITY_PIXEL_RATIO: Record<GraphicsQuality, number> = { low: 1, medium: 1.5, high: 2 };

const STORAGE_KEY = 'anomaly-game.settings';

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(Math.max(value, min), max) : fallback;
}

/** Turn anything (for example corrupted stored JSON) into valid settings. */
export function sanitizeSettings(raw: unknown): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const v = SETTING_LIMITS.volume;
  const quality = r.graphicsQuality;
  return {
    masterVolume: clamp(r.masterVolume, v.min, v.max, DEFAULT_SETTINGS.masterVolume),
    musicVolume: clamp(r.musicVolume, v.min, v.max, DEFAULT_SETTINGS.musicVolume),
    sfxVolume: clamp(r.sfxVolume, v.min, v.max, DEFAULT_SETTINGS.sfxVolume),
    mouseSensitivity: clamp(r.mouseSensitivity, SETTING_LIMITS.mouseSensitivity.min, SETTING_LIMITS.mouseSensitivity.max, DEFAULT_SETTINGS.mouseSensitivity),
    graphicsQuality: quality === 'low' || quality === 'medium' || quality === 'high' ? quality : DEFAULT_SETTINGS.graphicsQuality,
    renderScale: clamp(r.renderScale, SETTING_LIMITS.renderScale.min, SETTING_LIMITS.renderScale.max, DEFAULT_SETTINGS.renderScale),
    character: sanitizeCharacterId(r.character),
    language: sanitizeLanguage(r.language),
  };
}

/** Minimal storage interface so tests can pass a fake (localStorage satisfies it). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** SettingsStore — current settings, persisted when storage is available. */
export class SettingsStore {
  private current: Settings;
  private readonly storage: KeyValueStorage | null;
  private readonly listeners = new Set<(s: Settings) => void>();

  constructor(storage: KeyValueStorage | null) {
    this.storage = storage;
    let parsed: unknown = null;
    try {
      const text = storage?.getItem(STORAGE_KEY);
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    this.current = sanitizeSettings(parsed);
  }

  get value(): Settings {
    return this.current;
  }

  update(patch: Partial<Settings>): void {
    this.current = sanitizeSettings({ ...this.current, ...patch });
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.current));
    } catch {
      /* storage may be blocked or full; the settings still apply for this session */
    }
    this.listeners.forEach((l) => l(this.current));
  }

  reset(): void {
    this.update({ ...DEFAULT_SETTINGS });
  }

  onChange(listener: (s: Settings) => void): void {
    this.listeners.add(listener);
  }
}
