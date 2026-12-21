import type { DifficultyScores } from '../../../../anomalies/AnomalyTypes';
import type { ZoneId } from '../HospitalLayout';

/**
 * HospitalEventDefs — the 22 anomaly events of MAP_002 (approved list, 2026-12-21). Pure data, no three.js, so the
 * server, the tests and the scene all read the same list.
 *
 * Rule that separates them from ghosts: an anomaly is an OBJECT that does something and LEAVES A TRACE that stays until
 * the round ends (a corpse sitting up, a drawer left open). A ghost is a figure that appears and leaves nothing behind;
 * ghosts never count. Every event therefore has a final state the player can still find after missing the moment.
 *
 * How an event starts (client side, for each player on their own screen):
 * - `lookAway`: the player has looked at the object, then turned away; it changes while nobody watches.
 * - `near`:     the player comes within `radius` metres in the same room.
 * - `enter`:    the player walks into the room.
 * - `behind`:   the player is in the room, close, with the object behind them.
 * - `ahead`:    the player looks toward the object from between `minRadius` and `radius` metres.
 */
export type TriggerKind = 'lookAway' | 'near' | 'enter' | 'behind' | 'ahead';

export interface EventTrigger {
  readonly kind: TriggerKind;
  /** Metres (near, behind, ahead; an upper bound for enter). */
  readonly radius?: number;
  /** Metres (ahead only): too close does not count. */
  readonly minRadius?: number;
}

export interface HospitalEventDef {
  /** Anomaly id. */
  readonly id: string;
  /** Target id the anomaly system arms. */
  readonly targetId: string;
  /** English name (Thai names live in the i18n tables). */
  readonly name: string;
  readonly zone: ZoneId;
  /** Room or corridor id (HospitalLighting.spaceIdAt) the trigger watches. */
  readonly space: string;
  /** Plan position of the thing that moves: where the player must look, and where its sound comes from. */
  readonly x: number;
  readonly y: number;
  readonly trigger: EventTrigger;
  /** Plays a sound while armed, before it starts (knocking, ringing, banging), to lure the player in. */
  readonly lure: boolean;
  readonly difficulty: DifficultyScores;
  readonly minRound: number;
  readonly weight: number;
}

const s = (visibility: number, subtlety: number, detectionTime: number, memoryLoad: number, ambiguity: number): DifficultyScores => ({
  visibility,
  subtlety,
  detectionTime,
  memoryLoad,
  ambiguity,
});

interface Spec {
  n: number;
  name: string;
  zone: ZoneId;
  space: string;
  x: number;
  y: number;
  trigger: EventTrigger;
  lure?: boolean;
  difficulty: DifficultyScores;
  minRound?: number;
  weight?: number;
}

const ev = (o: Spec): HospitalEventDef => {
  const nn = String(o.n).padStart(2, '0');
  return {
    id: `HE${nn}`,
    targetId: `T-EV-${nn}`,
    name: o.name,
    zone: o.zone,
    space: o.space,
    x: o.x,
    y: o.y,
    trigger: o.trigger,
    lure: o.lure ?? false,
    difficulty: o.difficulty,
    minRound: o.minRound ?? 1,
    weight: o.weight ?? 10,
  };
};

export const HOSPITAL_EVENTS: readonly HospitalEventDef[] = [
  // ---- Morgue, autopsy, cold storage
  ev({ n: 1, name: 'A corpse bursts out of a morgue drawer', zone: 'E', space: 'MORGUE', x: 64.42, y: 64.6, trigger: { kind: 'near', radius: 2.6 }, lure: true, difficulty: s(1, 1, 1, 1, 1) }),
  ev({ n: 2, name: 'The sheet slides off a corpse and it faces you', zone: 'E', space: 'MORGUE', x: 67.5, y: 57.5, trigger: { kind: 'lookAway' }, difficulty: s(2, 2, 2, 2, 2) }),
  ev({ n: 3, name: 'A corpse sits up on the autopsy table', zone: 'E', space: 'AUTOPSY_ROOM', x: 73.5, y: 60, trigger: { kind: 'lookAway' }, difficulty: s(1, 2, 2, 2, 1) }),
  ev({ n: 4, name: 'Something pounds on the freezer door', zone: 'E', space: 'COLD_STORAGE', x: 81.7, y: 65.7, trigger: { kind: 'near', radius: 3.2 }, difficulty: s(2, 2, 2, 2, 2) }),

  // ---- Patient zone
  ev({ n: 5, name: 'An empty bed now has someone under the blanket', zone: 'B', space: 'PATIENT_WARD_A', x: 1.2, y: 28.6, trigger: { kind: 'lookAway' }, difficulty: s(3, 3, 3, 3, 2), minRound: 2 }),
  ev({ n: 6, name: 'A wheelchair rolls after you', zone: 'B', space: 'PATIENT_WARD_B', x: 43, y: 25, trigger: { kind: 'behind', radius: 8 }, difficulty: s(2, 2, 2, 2, 2) }),
  ev({ n: 7, name: 'A bed shakes and bangs on the floor', zone: 'B', space: 'PATIENT_ROOM_02', x: 68.8, y: 21, trigger: { kind: 'enter' }, difficulty: s(1, 1, 1, 1, 1) }),
  ev({ n: 8, name: 'A curtain snaps shut on a seated shadow', zone: 'B', space: 'ISOLATION_ROOM', x: 88.5, y: 23.45, trigger: { kind: 'near', radius: 4 }, difficulty: s(2, 2, 2, 2, 2) }),
  ev({ n: 9, name: 'Bloody handprints appear on the window', zone: 'B', space: 'ISOLATION_ROOM', x: 95.8, y: 27.5, trigger: { kind: 'enter' }, difficulty: s(2, 2, 2, 2, 1) }),
  ev({ n: 10, name: 'The nurse station phone rings and its receiver drops', zone: 'B', space: 'NURSE_STATION', x: 21.8, y: 31.2, trigger: { kind: 'near', radius: 2.8 }, lure: true, difficulty: s(1, 1, 1, 1, 1) }),
  ev({ n: 11, name: 'Files are scattered and every drawer is open', zone: 'B', space: 'NURSE_STATION', x: 20.4, y: 18.5, trigger: { kind: 'lookAway' }, difficulty: s(2, 3, 3, 3, 2), minRound: 2 }),

  // ---- Medical zone
  ev({ n: 12, name: 'A heart monitor beeps, then flatlines', zone: 'C', space: 'EMERGENCY_ROOM', x: 10.3, y: 41, trigger: { kind: 'enter' }, difficulty: s(2, 2, 2, 2, 2) }),
  ev({ n: 13, name: 'The operating lamp swings on and the instruments fall', zone: 'C', space: 'OPERATING_ROOM', x: 18, y: 43.4, trigger: { kind: 'enter' }, difficulty: s(1, 2, 1, 1, 1) }),
  ev({ n: 14, name: 'The X-ray viewer lights up a seven-fingered hand', zone: 'C', space: 'XRAY_ROOM', x: 45.5, y: 49.8, trigger: { kind: 'near', radius: 3.5 }, difficulty: s(2, 3, 2, 2, 2) }),
  ev({ n: 15, name: 'Medicine bottles fall off a shelf one by one', zone: 'C', space: 'PHARMACY', x: 48.6, y: 42, trigger: { kind: 'enter' }, difficulty: s(2, 2, 2, 2, 2) }),
  ev({ n: 16, name: 'The anatomy skeleton points at you', zone: 'C', space: 'EXAMINATION_ROOM', x: 34.6, y: 48.6, trigger: { kind: 'lookAway' }, difficulty: s(3, 3, 3, 3, 3), minRound: 2 }),

  // ---- Staff zone and lobby
  ev({ n: 17, name: 'A washing machine starts with a hand on its glass', zone: 'D', space: 'LAUNDRY_ROOM', x: 51.3, y: 65.4, trigger: { kind: 'enter' }, difficulty: s(2, 2, 2, 2, 2) }),
  ev({ n: 18, name: 'A locker door bangs until you come close', zone: 'D', space: 'STAFF_LOCKER_ROOM', x: 30.3, y: 65.3, trigger: { kind: 'near', radius: 3 }, lure: true, difficulty: s(1, 1, 1, 1, 1) }),
  ev({ n: 19, name: 'The staff room TV shows you from the ceiling', zone: 'D', space: 'STAFF_ROOM', x: 12.25, y: 60, trigger: { kind: 'enter' }, difficulty: s(2, 2, 2, 2, 2), minRound: 2 }),
  ev({ n: 20, name: 'The security monitor shows someone behind you', zone: 'A', space: 'SECURITY', x: 73, y: 12.8, trigger: { kind: 'near', radius: 2.6 }, difficulty: s(3, 3, 3, 2, 2), minRound: 2 }),
  ev({ n: 21, name: 'The reception bell rings and the queue shows 444', zone: 'A', space: 'RECEPTION', x: 21.9, y: 3.2, trigger: { kind: 'enter' }, difficulty: s(2, 2, 2, 2, 2) }),

  // ---- Corridor
  ev({ n: 22, name: 'A gurney shoots across the main corridor', zone: 'B', space: 'MC1', x: 39, y: 16, trigger: { kind: 'ahead', radius: 11, minRadius: 3.5 }, difficulty: s(1, 1, 1, 1, 1) }),
];

export const HOSPITAL_EVENT_BY_TARGET: ReadonlyMap<string, HospitalEventDef> = new Map(HOSPITAL_EVENTS.map((e) => [e.targetId, e]));

/** The `variant` value of an armed event target (its normal state is 'default'). */
export const ARMED_VARIANT = 'event';
