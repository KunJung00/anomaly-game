/**
 * Ambient world events (ghosts, normal NPCs, atmosphere). Pure data: no DOM, no three.js, no network,
 * so the client and the Cloudflare Worker can share the scheduler.
 *
 * These events are decoration only. They are never anomalies: `isAnomaly` is the literal `false`, and
 * nothing in `src/ambient` imports the anomaly, round or scoring modules (a test enforces this).
 */

export type AmbientEventType = 'ghost' | 'normal_npc' | 'atmosphere';
export type AmbientTriggerType = 'random' | 'location' | 'time' | 'condition';

/** Player setting: how often ambient events happen. */
export type AmbientLevel = 'off' | 'low' | 'normal' | 'high';
export const AMBIENT_LEVELS: readonly AmbientLevel[] = ['off', 'low', 'normal', 'high'];

/**
 * What the scheduler may be told (read-only) about the anomalies that are currently active, so an event
 * that looks like an anomaly is not shown at the same time. It never sees which anomaly it is.
 */
export type GuardKind = 'mirror' | 'platformFigure' | 'electrical' | 'bench';

export interface AnomalyHints {
  /** A mirror anomaly (a figure in the mirror) is currently active. */
  mirrorActive: boolean;
  /** A motionless human figure is currently visible on the platform. */
  platformFigureActive: boolean;
  /** Area ids with an active electrical anomaly. */
  electricalAreas: readonly string[];
  /** A bench is currently missing. */
  benchMissing: boolean;
}

export const NO_HINTS: AnomalyHints = { mirrorActive: false, platformFigureActive: false, electricalAreas: [], benchMissing: false };

export interface AmbientRequirement {
  /** Another event that must be running, or must have ended not more than `withinMs` ago. */
  eventId: string;
  withinMs: number;
}

export interface AmbientEventDef {
  eventId: string;
  name: string;
  eventType: AmbientEventType;
  /** Area ids (A-G, never H) where the event may happen (location events: where a player triggers it). */
  areas: string;
  /** Atmosphere that is heard/seen everywhere (the event then has no single area). */
  stationWide: boolean;
  /** Character from the character plan (GHOST-01..06, NPC-01..06) or null for atmosphere. */
  characterId: string | null;
  triggerType: AmbientTriggerType;
  durationMs: number;
  cooldownMs: number;
  spawnWeight: number;
  maxPerRound: number;
  multiplayerSupported: boolean;
  /** Always false. Ambient events are never anomalies and never feed the decision. */
  isAnomaly: false;
  enabled: boolean;
  /** Not earlier than this many ms after the round started. */
  minRoundMs: number;
  /** Anomaly look-alike guard (see AnomalyHints). */
  guard: GuardKind | null;
  requires: AmbientRequirement | null;
}

/** An event decided by the scheduler (the server sends this as a `worldEvent` message). */
export interface AmbientEvent {
  instanceId: number;
  roundId: number;
  eventId: string;
  eventType: AmbientEventType;
  /** Area where it happens, or null for station-wide atmosphere. */
  areaId: string | null;
  /** Player whose position triggered a location event (null otherwise). */
  triggerPlayerId: string | null;
  /** Seed for everything random inside the event (route, variant, pitch) so all clients agree. */
  seed: number;
  /** Milliseconds from now until it starts. */
  startInMs: number;
  durationMs: number;
}

export interface AmbientPlayer {
  id: string;
  /** Area id (A-H) or null when between areas. */
  areaId: string | null;
  /** The player already submitted a decision this round. */
  decided: boolean;
}

export interface AmbientWorld {
  /** The round is in its exploring phase and not paused. */
  exploring: boolean;
  players: readonly AmbientPlayer[];
  hints: AnomalyHints;
}
