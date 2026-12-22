import type { AnomalyBehavior } from '../../../anomalies/AnomalyBehavior';
import type { AnomalyDefinition, DifficultyScores } from '../../../anomalies/AnomalyTypes';
import { GHOSTS } from '../../../hospital/ghosts/GhostCatalog';
import type { GhostId } from '../../../hospital/ghosts/GhostCatalog';
import { ARMED_VARIANT, HOSPITAL_EVENTS } from './events/HospitalEventDefs';
import type { HospitalEventDef } from './events/HospitalEventDefs';
import type { ZoneId } from './HospitalLayout';

/**
 * The 32 anomalies of MAP_002 (approved 2026-12-22):
 * - 22 events in which an object visibly does something and leaves a trace that stays (events/HospitalEventDefs);
 * - 10 ghosts: the chosen ghost keeps coming back until the round ends. No ghost appears in any other round, so seeing one
 *   always means "anomaly found".
 * Zone letters A to E stand in for the station's area ids.
 */

const TRIGGER_TEXT: Record<HospitalEventDef['trigger']['kind'], string> = {
  lookAway: 'It changes while the player looks away.',
  near: 'It starts when the player comes close.',
  enter: 'It starts when the player walks into the room.',
  behind: 'It starts behind the player.',
  ahead: 'It starts in front of the player.',
};

const def = (e: HospitalEventDef): AnomalyDefinition => ({
  id: e.id,
  name: e.name,
  primaryType: 'event',
  secondaryTags: ['hospital', 'event', e.trigger.kind],
  description: `${e.name}. ${TRIGGER_TEXT[e.trigger.kind]}`,
  areaId: e.zone,
  targetId: e.targetId,
  normalState: 'Everything is still and in its place.',
  anomalyState: `${e.name}; the result stays until the round ends.`,
  scores: e.difficulty,
  spawnWeight: e.weight,
  minRound: e.minRound,
  maxRound: null,
  visibility: 'line-of-sight',
  duration: null,
  conflictGroup: `target-${e.targetId}`,
  multiplayerSupported: true,
  requiredTags: [],
  enabled: true,
});

/**
 * How often a ghost is picked compared with an event (every event weighs 10). At 10 all 32 anomalies are equally likely: a
 * ghost in about one round of five. 20 makes it about one in three and a half.
 */
export const GHOST_ANOMALY_WEIGHT = 10;

const GHOST_INFO: Readonly<Record<GhostId, { zone: ZoneId; scores: DifficultyScores }>> = {
  faceless: { zone: 'B', scores: { visibility: 3, subtlety: 2, detectionTime: 3, memoryLoad: 1, ambiguity: 1 } },
  nurse: { zone: 'B', scores: { visibility: 1, subtlety: 1, detectionTime: 2, memoryLoad: 1, ambiguity: 1 } },
  patient: { zone: 'B', scores: { visibility: 2, subtlety: 3, detectionTime: 3, memoryLoad: 1, ambiguity: 2 } },
  lostChild: { zone: 'B', scores: { visibility: 2, subtlety: 1, detectionTime: 2, memoryLoad: 1, ambiguity: 1 } },
  doctor: { zone: 'D', scores: { visibility: 2, subtlety: 2, detectionTime: 3, memoryLoad: 1, ambiguity: 1 } },
  reflection: { zone: 'D', scores: { visibility: 4, subtlety: 3, detectionTime: 4, memoryLoad: 1, ambiguity: 1 } },
  forgotten: { zone: 'E', scores: { visibility: 2, subtlety: 2, detectionTime: 3, memoryLoad: 1, ambiguity: 1 } },
  crawler: { zone: 'E', scores: { visibility: 3, subtlety: 2, detectionTime: 3, memoryLoad: 1, ambiguity: 1 } },
  surgeon: { zone: 'C', scores: { visibility: 2, subtlety: 1, detectionTime: 3, memoryLoad: 1, ambiguity: 1 } },
  silentPatient: { zone: 'B', scores: { visibility: 2, subtlety: 3, detectionTime: 3, memoryLoad: 1, ambiguity: 2 } },
};

const ghostAnomaly = (id: GhostId, name: string, index: number): AnomalyDefinition => ({
  id: `HG${String(index + 1).padStart(2, '0')}`,
  name,
  primaryType: 'entity',
  secondaryTags: ['hospital', 'ghost'],
  description: `${name} haunts the hospital in this round and keeps coming back.`,
  areaId: GHOST_INFO[id].zone,
  targetId: `T-GH-${String(index + 1).padStart(2, '0')}`,
  normalState: 'No ghost appears.',
  anomalyState: `${name} appears again and again until the round ends.`,
  scores: GHOST_INFO[id].scores,
  spawnWeight: GHOST_ANOMALY_WEIGHT,
  minRound: 1,
  maxRound: null,
  visibility: 'line-of-sight',
  duration: null,
  conflictGroup: 'ghost',
  multiplayerSupported: true,
  requiredTags: [],
  enabled: true,
});

const GHOST_ANOMALIES: readonly AnomalyDefinition[] = GHOSTS.map((g, i) => ghostAnomaly(g.id, g.name, i));

/** Anomaly target id to the ghost it stands for. */
export const GHOST_TARGETS: ReadonlyMap<string, GhostId> = new Map(GHOSTS.map((g, i) => [(GHOST_ANOMALIES[i] as AnomalyDefinition).targetId, g.id]));

const GHOST_BY_ANOMALY: ReadonlyMap<string, GhostId> = new Map(GHOSTS.map((g, i) => [(GHOST_ANOMALIES[i] as AnomalyDefinition).id, g.id]));

/** The ghost an anomaly stands for, or null (no anomaly, or an event). */
export const ghostOfAnomaly = (anomalyId: string | null): GhostId | null => (anomalyId === null ? null : (GHOST_BY_ANOMALY.get(anomalyId) ?? null));

export const HOSPITAL_ANOMALIES: readonly AnomalyDefinition[] = [...HOSPITAL_EVENTS.map(def), ...GHOST_ANOMALIES];

/** Every hospital anomaly arms its target; the event or the ghost director does the rest. */
export const HOSPITAL_BEHAVIORS: Readonly<Record<string, AnomalyBehavior>> = Object.fromEntries(
  HOSPITAL_ANOMALIES.map((a): [string, AnomalyBehavior] => [a.id, () => ({ variant: ARMED_VARIANT })]),
);
