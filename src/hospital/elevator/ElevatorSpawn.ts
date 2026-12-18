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
