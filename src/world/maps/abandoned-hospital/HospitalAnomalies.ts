import type { AnomalyBehavior } from '../../../anomalies/AnomalyBehavior';
import type { AnomalyDefinition } from '../../../anomalies/AnomalyTypes';
import { ARMED_VARIANT, HOSPITAL_EVENTS } from './events/HospitalEventDefs';
import type { HospitalEventDef } from './events/HospitalEventDefs';

/**
 * The anomalies of MAP_002: 22 events in which an object visibly does something and leaves a trace that stays (see
 * events/HospitalEventDefs for the list and the rule that separates them from ghosts). Zone letters A to E stand in for
 * the station's area ids. Ghost events are separate and never use these definitions.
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

export const HOSPITAL_ANOMALIES: readonly AnomalyDefinition[] = HOSPITAL_EVENTS.map(def);

/** Every hospital anomaly arms its event target; the event itself does the rest. */
export const HOSPITAL_BEHAVIORS: Readonly<Record<string, AnomalyBehavior>> = Object.fromEntries(
  HOSPITAL_ANOMALIES.map((a): [string, AnomalyBehavior] => [a.id, () => ({ variant: ARMED_VARIANT })]),
);
