import { DEFAULT_CHARACTER_ID, sanitizeCharacterId } from '../player/CharacterCatalog';
import { DEFAULT_LANGUAGE, sanitizeLanguage } from '../i18n/I18n';
import type { Language } from '../i18n/I18n';
import { REDUCE_FLASHING_MODES, SCARE_LEVELS, SCARE_MAX_INTENSITIES } from '../jumpscare/ScareTypes';
import { AMBIENT_LEVELS } from '../ambient/AmbientTypes';
import type { AmbientLevel } from '../ambient/AmbientTypes';
import type { ReduceFlashing, ScareLevel, ScareMaxIntensity } from '../jumpscare/ScareTypes';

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
  /** Extra ambient light in dark areas (0 - 1); 0 is the designed look. */
  brightness: number;
  /** Id from CharacterCatalog. */
  character: string;
  /** Interface language. */
  language: Language;
  /** How often jump scares happen. */
  jumpScares: ScareLevel;
  /** The strongest scare tier that is shown. */
  scareMaxIntensity: ScareMaxIntensity;
  /** Reduce flashing and rapid brightness changes (auto follows the browser's reduced-motion setting). */
  reduceFlashing: ReduceFlashing;
  /** Loudness of scare sounds (on top of the master and effects volume). */
  scareVolume: number;
  /** How often ambient events (station sounds, light faults, later ghosts and passers-by) happen. */
  ambientEvents: AmbientLevel;
}

export const DEFAULT_SETTINGS: Settings = {
  masterVolume: 0.6,
  musicVolume: 0.5,
  sfxVolume: 1,
  mouseSensitivity: 1,
  graphicsQuality: 'high',
  renderScale: 1,
  brightness: 0,
  character: DEFAULT_CHARACTER_ID,
  language: DEFAULT_LANGUAGE,
  jumpScares: 'normal',
  scareMaxIntensity: 'full',
  reduceFlashing: 'auto',
  scareVolume: 0.7,
  ambientEvents: 'normal',
};

export const SETTING_LIMITS = {
  volume: { min: 0, max: 1 },
  mouseSensitivity: { min: 0.25, max: 3 },
  renderScale: { min: 0.5, max: 1 },
  brightness: { min: 0, max: 1 },
  scareVolume: { min: 0.2, max: 1 },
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
    brightness: clamp(r.brightness, SETTING_LIMITS.brightness.min, SETTING_LIMITS.brightness.max, DEFAULT_SETTINGS.brightness),
    character: sanitizeCharacterId(r.character),
    language: sanitizeLanguage(r.language),
    jumpScares: SCARE_LEVELS.includes(r.jumpScares as ScareLevel) ? (r.jumpScares as ScareLevel) : DEFAULT_SETTINGS.jumpScares,
    scareMaxIntensity: SCARE_MAX_INTENSITIES.includes(r.scareMaxIntensity as ScareMaxIntensity) ? (r.scareMaxIntensity as ScareMaxIntensity) : DEFAULT_SETTINGS.scareMaxIntensity,
    reduceFlashing: REDUCE_FLASHING_MODES.includes(r.reduceFlashing as ReduceFlashing) ? (r.reduceFlashing as ReduceFlashing) : DEFAULT_SETTINGS.reduceFlashing,
    scareVolume: clamp(r.scareVolume, SETTING_LIMITS.scareVolume.min, SETTING_LIMITS.scareVolume.max, DEFAULT_SETTINGS.scareVolume),
    ambientEvents: AMBIENT_LEVELS.includes(r.ambientEvents as AmbientLevel) ? (r.ambientEvents as AmbientLevel) : DEFAULT_SETTINGS.ambientEvents,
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
