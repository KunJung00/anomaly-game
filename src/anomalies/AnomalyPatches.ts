import type { WorldChange } from '../multiplayer/messages/Messages';
import { PROP_PLACEMENTS } from '../world/maps/abandoned-station/StationPlacements';
import type { PropPlacement } from '../world/maps/abandoned-station/StationPlacements';
import type { FaceContent } from '../world/props/FaceContent';
import type { PropStatePatch } from '../world/props/PropState';
import { ANOMALY_BEHAVIORS } from './AnomalyBehavior';
import type { AnomalyBehavior } from './AnomalyBehavior';
import { ANOMALY_SOUNDS } from './AnomalySounds';
import type { AnomalyDefinition } from './AnomalyTypes';

/**
 * Builds the changes the multiplayer server sends to the clients (specification 8). It works on
 * plain data only (placements + behaviours), with no scene, so it runs on the server.
 * Every patch it returns is COMPLETE: all four fields are present, so a real anomaly and a decoy
 * have the same shape.
 */

const PLACEMENT_BY_ID: ReadonlyMap<string, PropPlacement> = new Map(PROP_PLACEMENTS.map((p) => [p.id, p]));

/** The normal state of a prop, from its placement (the same rule as `StationProps.normalPatch`). */
export function normalPatchOf(targetId: string): Required<PropStatePatch> {
  const placement = PLACEMENT_BY_ID.get(targetId);
  if (!placement) throw new Error(`unknown target ${targetId}`);
  const faces: Record<number, FaceContent> = {};
  (placement.content ?? []).forEach((content, i) => {
    faces[i] = content;
  });
  return { visible: !placement.startHidden, yawOffset: 0, variant: 'default', faces };
}

/** The complete state a target has while the anomaly is active. Throws when the behaviour does not fit the target. */
export function anomalyPatchOf(
  def: AnomalyDefinition,
  behaviors: Readonly<Record<string, AnomalyBehavior>> = ANOMALY_BEHAVIORS,
): Required<PropStatePatch> {
  const behavior = behaviors[def.id];
  if (!behavior) throw new Error(`${def.id} has no behaviour`);
  const normal = normalPatchOf(def.targetId);
  const change = behavior(normal);
  return {
    visible: change.visible ?? normal.visible,
    yawOffset: change.yawOffset ?? normal.yawOffset,
    variant: change.variant ?? normal.variant,
    faces: { ...normal.faces, ...change.faces },
  };
}

/** The change for a round that has this anomaly. */
export function anomalyChange(def: AnomalyDefinition, behaviors: Readonly<Record<string, AnomalyBehavior>> = ANOMALY_BEHAVIORS): WorldChange {
  return { kind: 'change', targetId: def.targetId, patch: anomalyPatchOf(def, behaviors), cue: ANOMALY_SOUNDS[def.id]?.cue ?? null };
}

/** A change with the same shape that changes nothing: the target's normal state, no sound. */
export function decoyChange(targetId: string): WorldChange {
  return { kind: 'change', targetId, patch: normalPatchOf(targetId), cue: null };
}
