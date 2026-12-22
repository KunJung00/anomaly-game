import type { AnomalyDefinition } from '../../../anomalies/AnomalyTypes';
import { createRng } from '../../../core/Random';
import type { Rng } from '../../../core/Random';
import { elevatorPosition } from '../../../hospital/elevator/ElevatorSpawn';
import type { ElevatorId } from '../../../hospital/elevator/ElevatorSpawn';
import { GHOST_BY_ID } from '../../../hospital/ghosts/GhostCatalog';
import { ghostOfAnomaly } from './HospitalAnomalies';
import { DOORS, ROOMS, spaceIdAt } from './HospitalLayout';
import type { DoorDef } from './HospitalLayout';
import { HOSPITAL_EVENT_BY_TARGET } from './events/HospitalEventDefs';

/**
 * HospitalAccess — which rooms are open in a round. Searching all 30 rooms every round takes too long, so each round opens
 * only some of them; the others are boarded up and never hold the anomaly. The corridors and the lobby are always open.
 *
 * The open rooms must not hint at the answer. Every round is therefore built around one anomaly (its "focus"): the real one,
 * or, in a normal round, one picked with the same chances. Both kinds of round open rooms in exactly the same way.
 *
 * Pure data and logic (no three.js), so the server uses it too.
 */

/** Rooms open in a round for 1, 2, 3 and 4 players (the lobby is not counted). More players split up, so they get more rooms. */
export const OPEN_ROOMS_BY_PLAYERS: readonly number[] = [8, 12, 16, 20];

const LOBBY = 'MAIN_LOBBY';

/** Rooms that can be closed: all but the lobby and the entrance inside it. */
export const LOCKABLE_ROOMS: readonly string[] = ROOMS.map((r) => r.id).filter((id) => id !== LOBBY && id !== 'MAIN_ENTRANCE');
const LOCKABLE = new Set(LOCKABLE_ROOMS);

/** The two spaces a door joins; null is outside the building. */
export function doorSpaces(door: DoorDef): readonly [string | null, string | null] {
  const probe = (offset: number): string | null =>
    door.orient === 'h' ? spaceIdAt(door.center, door.line + offset) : spaceIdAt(door.line + offset, door.center);
  return [probe(-0.25), probe(0.25)];
}

/** Rooms that can only be reached through another room, and that room (Cold Storage lies behind the Morgue). */
const GATEWAY: ReadonlyMap<string, string> = new Map(
  LOCKABLE_ROOMS.flatMap((id): Array<[string, string]> => {
    const neighbours = DOORS.map(doorSpaces)
      .filter((s) => s.includes(id))
      .map((s) => (s[0] === id ? s[1] : s[0]))
      .filter((s): s is string => s !== null);
    const first = neighbours[0];
    return first !== undefined && neighbours.every((n) => LOCKABLE.has(n)) ? [[id, first]] : [];
  }),
);

/** The rooms a round opens. Corridors and the lobby are always open and are not listed. */
export type OpenRooms = ReadonlySet<string>;

export function isSpaceOpen(open: OpenRooms, spaceId: string): boolean {
  return !LOCKABLE.has(spaceId) || open.has(spaceId);
}

export function openRoomCount(players: number): number {
  const index = Math.min(Math.max(Math.floor(players), 1), OPEN_ROOMS_BY_PLAYERS.length) - 1;
  return OPEN_ROOMS_BY_PLAYERS[index] as number;
}

/** Every room or corridor in which an anomaly can show itself. */
function spacesOf(def: AnomalyDefinition): readonly string[] {
  const ghost = ghostOfAnomaly(def.id);
  if (ghost !== null) return GHOST_BY_ID.get(ghost)?.spaces ?? [];
  const event = HOSPITAL_EVENT_BY_TARGET.get(def.targetId);
  return event ? [event.space] : [];
}

/** The players can find this anomaly with these rooms open. */
export function anomalyReachable(def: AnomalyDefinition, open: OpenRooms): boolean {
  return spacesOf(def).some((s) => isSpaceOpen(open, s));
}

/** Pick an anomaly by weight among those allowed at this stage (all of them when none is). */
export function pickFocus(definitions: readonly AnomalyDefinition[], stage: number, rng: Rng): AnomalyDefinition {
  const allowed = definitions.filter((d) => d.enabled && d.multiplayerSupported && stage >= d.minRound && (d.maxRound === null || stage <= d.maxRound));
  const from = allowed.length > 0 ? allowed : definitions;
  let roll = rng.next() * from.reduce((sum, d) => sum + d.spawnWeight, 0);
  for (const d of from) {
    roll -= d.spawnWeight;
    if (roll < 0) return d;
  }
  return from[from.length - 1] as AnomalyDefinition;
}

export interface RoundAccess {
  seed: number;
  roundNumber: number;
  /** How many rooms to open (see openRoomCount). */
  rooms: number;
  elevator: ElevatorId;
  /** The round's anomaly or, in a normal round, one from `pickFocus`. */
  focus: AnomalyDefinition;
}

/** The open rooms of a round: the elevator's room, a room for the focus, and random others. Same input, same rooms. */
export function pickOpenRooms({ seed, roundNumber, rooms, elevator, focus }: RoundAccess): OpenRooms {
  const rng = createRng(((seed ^ 0x3c6ef372) + Math.imul(roundNumber, 0x9e3779b1)) >>> 0);
  const open = new Set<string>();
  /** The room and what it takes to get there, as far as not open yet. */
  const missing = (id: string): string[] => [id, ...(GATEWAY.has(id) ? [GATEWAY.get(id) as string] : [])].filter((r) => !open.has(r));
  const add = (id: string): void => missing(id).forEach((r) => open.add(r));

  const cab = elevatorPosition(elevator);
  add(spaceIdAt(cab.x, cab.y) as string);
  const spaces = spacesOf(focus);
  if (spaces.length > 0 && spaces.every((s) => LOCKABLE.has(s))) add(spaces[Math.floor(rng.next() * spaces.length)] as string);

  const rest = LOCKABLE_ROOMS.filter((id) => !open.has(id));
  while (rest.length > 0 && open.size < rooms) {
    const id = rest.splice(Math.floor(rng.next() * rest.length), 1)[0] as string;
    if (open.size + missing(id).length <= rooms) add(id);
  }
  return open;
}
