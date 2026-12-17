/**
 * Jump scare types. Pure data: no DOM, no three.js, no network, so the client and the
 * Cloudflare Worker can share the scheduler. Scares are transient and non-evidential:
 * they never change any prop or anomaly (see JUMP_SCARE_DESIGN in the project history).
 */

export type ScareTier = 1 | 2 | 3;
export type ScareScope = 'room' | 'area' | 'player';
export type ScareSource = 'random' | 'early' | 'location' | 'linger' | 'isolation';

/** Player setting: how often scares happen. */
export type ScareLevel = 'off' | 'low' | 'normal' | 'high';
/** Player setting: the strongest tier that is shown. */
export type ScareMaxIntensity = 'subtle' | 'standard' | 'full';
/** Player setting: reduce flashing and rapid luminance changes. `auto` follows prefers-reduced-motion. */
export type ReduceFlashing = 'auto' | 'on' | 'off';
/** The profile a client actually uses after resolving `auto`. */
export type ScareProfile = 'full' | 'reduced';

export const SCARE_LEVELS: readonly ScareLevel[] = ['off', 'low', 'normal', 'high'];
export const SCARE_MAX_INTENSITIES: readonly ScareMaxIntensity[] = ['subtle', 'standard', 'full'];
export const REDUCE_FLASHING_MODES: readonly ReduceFlashing[] = ['auto', 'on', 'off'];

export const MAX_TIER_OF: Record<ScareMaxIntensity, ScareTier> = { subtle: 1, standard: 2, full: 3 };

export type ScareVisual = 'none' | 'lightDip' | 'shadow' | 'lightsOut' | 'doorway' | 'lunge' | 'blackout';

export interface ScareDef {
  id: string;
  tier: ScareTier;
  name: string;
  scope: ScareScope;
  sources: readonly ScareSource[];
  /** Area ids (A-G) where this scare may happen. Never H. */
  areas: string;
  visual: ScareVisual;
  /** Scare sound id (always an `SCR` id, never an anomaly or ambient sound). */
  soundId: string;
  /** Play the sound from a world position instead of non-positional. */
  positional: boolean;
  /** Milliseconds from start to the impact beat (identical in every profile). */
  impactMs: number;
  /** Total length of the scare in the full profile (ms). */
  durationMs: number;
  /** Number of variants (position, direction, delay, pitch, length all come from the seed). */
  variants: number;
}

/** A scare decided by the scheduler (the server sends this as the `scare` message). */
export interface ScareEvent {
  scareId: number;
  roundId: number;
  kind: string;
  tier: ScareTier;
  variant: number;
  seed: number;
  /** 0-999: the shared roll clients use to thin scares by their own level. */
  roll: number;
  scope: ScareScope;
  areaId: string | null;
  targetId: string | null;
  /** Milliseconds from now until the scare starts. */
  delayMs: number;
  source: ScareSource;
}

/** What the scheduler needs to know about one player. */
export interface ScarePlayer {
  id: string;
  /** Area id (A-H) or null when between areas. */
  areaId: string | null;
  x: number;
  z: number;
  /** The player already submitted a decision this round. */
  decided: boolean;
  /** A decision key was pressed very recently (client only). */
  recentDecisionInput: boolean;
}

export interface ScareWorld {
  /** The round is in its exploring phase (not feedback, not finished, not a menu). */
  exploring: boolean;
  roundNumber: number;
  players: readonly ScarePlayer[];
}
