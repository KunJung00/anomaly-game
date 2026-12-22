import type { WorldChange } from '../../../multiplayer/messages/Messages';
import type { AnomalyDefinition } from '../../../anomalies/AnomalyTypes';
import type { PropStatePatch } from '../../props/PropState';
import { GHOST_TARGETS, HOSPITAL_BEHAVIORS } from './HospitalAnomalies';
import { ALL_PROPS } from './HospitalPlacements';
import { HOSPITAL_EVENT_BY_TARGET } from './events/HospitalEventDefs';

/**
 * The changes the multiplayer server sends for MAP_002. Plain data only (placements and behaviours), no scene, so it
 * runs on the server. Every patch is COMPLETE (all four fields), so a real anomaly and a decoy have the same shape.
 */
const TARGETS = new Map(ALL_PROPS.filter((p) => p.target).map((p) => [p.target as string, p]));

export function normalPatchOf(targetId: string): Required<PropStatePatch> {
  if (HOSPITAL_EVENT_BY_TARGET.has(targetId) || GHOST_TARGETS.has(targetId)) return { visible: true, yawOffset: 0, variant: 'default', faces: {} };
  const p = TARGETS.get(targetId);
  if (!p) throw new Error(`unknown target ${targetId}`);
  return { visible: !p.hidden, yawOffset: 0, variant: 'default', faces: {} };
}

export function anomalyChange(def: AnomalyDefinition): WorldChange {
  const behavior = HOSPITAL_BEHAVIORS[def.id];
  if (!behavior) throw new Error(`${def.id} has no behaviour`);
  const normal = normalPatchOf(def.targetId);
  const change = behavior(normal);
  return {
    kind: 'change',
    targetId: def.targetId,
    patch: { visible: change.visible ?? normal.visible, yawOffset: change.yawOffset ?? normal.yawOffset, variant: change.variant ?? normal.variant, faces: { ...normal.faces, ...change.faces } },
    cue: null,
  };
}

/** A change with the same shape that changes nothing: the target's normal state. */
export function decoyChange(targetId: string): WorldChange {
  return { kind: 'change', targetId, patch: normalPatchOf(targetId), cue: null };
}
