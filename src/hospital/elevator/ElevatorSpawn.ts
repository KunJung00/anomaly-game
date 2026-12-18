import { createRng } from '../../core/Random';
import { ELEVATOR_SPAWNS } from '../../world/maps/abandoned-hospital/HospitalLayout';

export type ElevatorId = 'ELEV-A' | 'ELEV-B' | 'ELEV-C' | 'ELEV-D';

export const ELEVATOR_IDS: readonly ElevatorId[] = ['ELEV-A', 'ELEV-B', 'ELEV-C', 'ELEV-D'];

/** Which way the cab's door faces: 'N' toward +y, 'S' toward -y (plan coordinates). */
export const ELEVATOR_FACING: Readonly<Record<ElevatorId, 'N' | 'S'>> = {
  'ELEV-A': 'N',
  'ELEV-B': 'S',
  'ELEV-C': 'S',
  'ELEV-D': 'S',
};

/**
 * Pick the one active elevator for a round. Random, but deterministic from the session seed and the round number,
 * so a server can choose it and every client agrees. Only one elevator exists per round.
 */
export function pickElevator(seed: number, roundNumber: number): ElevatorId {
  const rng = createRng(((seed ^ 0x51ed270b) + Math.imul(roundNumber, 0x9e3779b1)) >>> 0);
  const index = Math.floor(rng.next() * ELEVATOR_IDS.length);
  return ELEVATOR_IDS[Math.min(index, ELEVATOR_IDS.length - 1)] as ElevatorId;
}

export function elevatorPosition(id: ElevatorId): { x: number; y: number } {
  const marker = ELEVATOR_SPAWNS.find((e) => e.id === id);
  if (!marker) throw new Error(`Unknown elevator ${id}`);
  return { x: marker.x, y: marker.y };
}

/** Plan position to cab-local coordinates (u across the door, v toward the door) for an elevator at its place. */
export function toCabLocal(id: ElevatorId, x: number, y: number): { u: number; v: number } {
  const c = elevatorPosition(id);
  const theta = ELEVATOR_FACING[id] === 'N' ? 0 : Math.PI;
  const dx = x - c.x;
  const dy = y - c.y;
  return { u: dx * Math.cos(theta) + dy * Math.sin(theta), v: -dx * Math.sin(theta) + dy * Math.cos(theta) };
}

const CAB_HALF = 1.2;
const DOOR_OPENING = 1.4;

/** The position is inside the cab (a little inside the walls). The server uses this to accept a vote. */
export function insideElevatorCab(id: ElevatorId, x: number, y: number, slack = 0): boolean {
  const { u, v } = toCabLocal(id, x, y);
  return Math.abs(u) < CAB_HALF - 0.15 + slack && Math.abs(v) < CAB_HALF - 0.15 + slack;
}

/** In front of the door, outside the cab: close enough to open or close it. */
export function nearElevatorDoor(id: ElevatorId, x: number, y: number, slack = 0): boolean {
  const { u, v } = toCabLocal(id, x, y);
  return Math.abs(u) < DOOR_OPENING / 2 + 0.7 + slack && v > CAB_HALF - 0.2 - slack && v < CAB_HALF + 1.8 + slack;
}
