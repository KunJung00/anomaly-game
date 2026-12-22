import { createRng } from '../../core/Random';
import { ELEVATOR_SPAWNS, ROOMS } from '../../world/maps/abandoned-hospital/HospitalLayout';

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

/** The view past the player's shoulder: a ghost this far off the view direction is not hidden by the player or the result text. */
const HAUNT_ANGLE = Math.PI / 4;

/**
 * Where a ghost stands to haunt a player inside the cab: beside their line of sight (`bearing`: 0 = north, PI/2 = east), on
 * the side with more room. Null when they are not inside.
 */
export function cabHauntSpot(id: ElevatorId, x: number, y: number, bearing: number): { spaceId: string; x: number; y: number } | null {
  if (!insideElevatorCab(id, x, y, 0.15)) return null;
  const c = elevatorPosition(id);
  const spaceId = ROOMS.find((r) => c.x >= r.rect.x0 && c.x < r.rect.x1 && c.y >= r.rect.y0 && c.y < r.rect.y1)?.id;
  if (!spaceId) return null;
  const reach = CAB_HALF - 0.45;
  const keepIn = (v: number, middle: number): number => Math.max(middle - reach, Math.min(middle + reach, v));
  const [left, right] = [-HAUNT_ANGLE, HAUNT_ANGLE].map((side) => {
    const at = { x: keepIn(x + Math.sin(bearing + side) * 1.6, c.x), y: keepIn(y + Math.cos(bearing + side) * 1.6, c.y) };
    return { ...at, room: Math.hypot(at.x - x, at.y - y) };
  }) as [{ x: number; y: number; room: number }, { x: number; y: number; room: number }];
  const best = right.room > left.room ? right : left;
  // Pressed into the corner they are facing: there is only room behind them.
  if (best.room < 0.7) return { spaceId, x: c.x + (x > c.x ? -reach : reach), y: c.y + (y > c.y ? -reach : reach) };
  return { spaceId, x: best.x, y: best.y };
}
