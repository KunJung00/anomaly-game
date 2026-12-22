import { CORRIDORS, DOORS, ELEVATOR_SPAWNS, PLAYER_SPAWNS, ROOMS } from '../../world/maps/abandoned-hospital/HospitalLayout';
import type { Rect } from '../../world/maps/abandoned-hospital/HospitalLayout';
import { ALL_PROPS } from '../../world/maps/abandoned-hospital/HospitalPlacements';
import { FOOTPRINTS, placementBounds } from '../../world/maps/abandoned-hospital/HospitalProps';
import { ELEVATOR_FACING } from '../elevator/ElevatorSpawn';
import type { ElevatorId } from '../elevator/ElevatorSpawn';

export interface Point {
  x: number;
  y: number;
}

/** Clear space kept around every solid thing a ghost must not stand in (metres). */
const PROP_MARGIN = 0.45;
const GRID = 1;
const WALL_MARGIN = 0.9;

const overlaps = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Boxes (plan coordinates) a ghost may not stand in: props, door spaces, elevator cabs and spawn spots. */
function blockedZones(): Rect[] {
  const zones: Rect[] = [];
  for (const p of ALL_PROPS) {
    if (FOOTPRINTS[p.kind].floating) continue;
    const b = placementBounds(p);
    zones.push({ x0: b.x0 - PROP_MARGIN, x1: b.x1 + PROP_MARGIN, y0: b.y0 - PROP_MARGIN, y1: b.y1 + PROP_MARGIN });
  }
  for (const d of DOORS) {
    const half = d.width / 2 + 0.4;
    zones.push(
      d.orient === 'h'
        ? { x0: d.center - half, x1: d.center + half, y0: d.line - 1.2, y1: d.line + 1.2 }
        : { x0: d.line - 1.2, x1: d.line + 1.2, y0: d.center - half, y1: d.center + half },
    );
  }
  for (const e of ELEVATOR_SPAWNS) {
    const north = ELEVATOR_FACING[e.id as ElevatorId] === 'N';
    zones.push({ x0: e.x - 1.5, x1: e.x + 1.5, y0: e.y - 1.5 - (north ? 0 : 1.8), y1: e.y + 1.5 + (north ? 1.8 : 0) });
  }
  for (const s of PLAYER_SPAWNS) zones.push({ x0: s.x - 1.2, x1: s.x + 1.2, y0: s.y - 1.2, y1: s.y + 1.2 });
  return zones;
}

/** Grid positions between two walls; a corridor too narrow for the grid gets its centre line. */
function gridLine(from: number, to: number, margin: number): number[] {
  const line: number[] = [];
  for (let v = Math.ceil(from + margin); v <= to - margin; v += GRID) line.push(v);
  return line.length > 0 ? line : [(from + to) / 2];
}

let cache: Map<string, Point[]> | null = null;

/** Spots in a room or corridor where a ghost may stand, away from props, doors, the elevator and the spawn points. */
export function ghostAnchors(spaceId: string): readonly Point[] {
  if (!cache) {
    cache = new Map();
    const zones = blockedZones();
    const add = (id: string, rect: Rect, margin: number): void => {
      const points: Point[] = [];
      for (const x of gridLine(rect.x0, rect.x1, margin)) {
        for (const y of gridLine(rect.y0, rect.y1, margin)) {
          const spot: Rect = { x0: x - 0.01, x1: x + 0.01, y0: y - 0.01, y1: y + 0.01 };
          if (!zones.some((z) => overlaps(spot, z))) points.push({ x, y });
        }
      }
      cache?.set(id, points);
    };
    for (const r of ROOMS) if (r.id !== 'MAIN_ENTRANCE') add(r.id, r.rect, WALL_MARGIN);
    for (const c of CORRIDORS) add(c.id, c.rect, 1.2);
  }
  return cache.get(spaceId) ?? [];
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
