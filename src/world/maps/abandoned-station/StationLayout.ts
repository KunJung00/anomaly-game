/**
 * StationLayout — single source of truth for MAP_001 (Abandoned Underground
 * Station). The builder, the debug overlay, the tests and the floor-plan
 * document are all derived from this data.
 *
 * Coordinates: metres. +X is east, +Z is south (so north is -Z, which is the
 * default camera direction). Floor top is y = 0 unless stated otherwise.
 * Topology follows the project's reference image; room sizes follow the
 * specification (section 5.3) with the adjustments noted per area.
 */

export type AreaId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type FloorSurface = 'concrete' | 'tile' | 'tileCool' | 'concreteDark';
export type WallStyle = 'paintBeige' | 'paintGreen' | 'concrete' | 'tile';

export interface AreaDef {
  id: AreaId;
  /** Stable key used by code and tests. */
  key: string;
  name: string;
  /** Union of rectangles that make up the walkable area. */
  rects: readonly Rect[];
  /** A point inside the area, used for navigation tests and labels. */
  center: { x: number; z: number };
  floor: FloorSurface;
}

export type OpeningKind = 'door' | 'window' | 'sealed';

export interface OpeningDef {
  id: string;
  kind: OpeningKind;
  /** Position along the wall, in the wall's running direction. */
  center: number;
  width: number;
  /** Areas joined by a walkable door. */
  connects?: readonly [AreaId, AreaId];
  note?: string;
}

export interface WallDef {
  id: string;
  /** 'x': the wall runs along X at z = line. 'z': runs along Z at x = line. */
  axis: 'x' | 'z';
  line: number;
  from: number;
  to: number;
  style: WallStyle;
  openings: readonly OpeningDef[];
}

export interface FloorDef {
  id: string;
  rect: Rect;
  /** Height of the walking surface. */
  top: number;
  thickness: number;
  surface: FloorSurface;
}

export const WALL_HEIGHT = 3.8;
export const CEILING_THICKNESS = 0.2;
export const WALL_THICKNESS = 0.3;
export const DOOR_HEIGHT = 2.5;
export const WINDOW_SILL = 0.9;
export const WINDOW_TOP = 2.3;

/** X coordinate of the platform edge (safety line / track drop). */
export const PLATFORM_EDGE_X = 19.5;
export const TRACK_BED_TOP = -1;

const rect = (minX: number, maxX: number, minZ: number, maxZ: number): Rect => ({
  minX,
  maxX,
  minZ,
  maxZ,
});

export const AREAS: readonly AreaDef[] = [
  { id: 'A', key: 'ENTRANCE', name: 'Entrance Area', rects: [rect(-3, 3, 5, 10)], center: { x: 0, z: 7.5 }, floor: 'concrete' },
  {
    id: 'B',
    key: 'MAIN_HALL',
    name: 'Main Hall',
    // 12 x 10 hall plus a 2.5 m wide alcove leading north to the restroom door.
    rects: [rect(-6, 6, -5, 5), rect(-6, -3.5, -10, -5)],
    center: { x: 0, z: 0 },
    floor: 'tile',
  },
  { id: 'C', key: 'TICKET_OFFICE', name: 'Ticket Office', rects: [rect(-3.5, 3.5, -9, -5)], center: { x: 0, z: -7 }, floor: 'concrete' },
  { id: 'D', key: 'WAITING_AREA', name: 'Waiting Area', rects: [rect(6, 14, -8, -2)], center: { x: 10, z: -5 }, floor: 'tile' },
  { id: 'E', key: 'RESTROOM', name: 'Restroom', rects: [rect(-12, -6, -10, -5)], center: { x: -9, z: -7.5 }, floor: 'tileCool' },
  { id: 'F', key: 'MAINTENANCE', name: 'Maintenance Room', rects: [rect(-13, -6, -5, 1)], center: { x: -9.5, z: -2 }, floor: 'concreteDark' },
  {
    id: 'G',
    key: 'TRAIN_PLATFORM',
    name: 'Train Platform',
    rects: [rect(14, PLATFORM_EDGE_X, -12, 4)],
    center: { x: 16.75, z: -4 },
    floor: 'concrete',
  },
  { id: 'H', key: 'EXIT_GATE', name: 'Exit Gate', rects: [rect(15, 19, -16, -12)], center: { x: 17, z: -14 }, floor: 'concreteDark' },
];

export const FLOORS: readonly FloorDef[] = [
  ...AREAS.filter((a) => a.id !== 'G').flatMap((area) =>
    area.rects.map((r, i) => ({ id: `floor_${area.id}_${i}`, rect: r, top: 0, thickness: 0.5, surface: area.floor })),
  ),
  // Platform walkway: thick slab so the drop to the tracks is visible.
  { id: 'floor_G_walkway', rect: rect(14, PLATFORM_EDGE_X, -12, 4), top: 0, thickness: 1.5, surface: 'concrete' },
  { id: 'floor_G_tracks', rect: rect(PLATFORM_EDGE_X, 23, -12, 4), top: TRACK_BED_TOP, thickness: 0.5, surface: 'concreteDark' },
];

const door = (id: string, center: number, width: number, a: AreaId, b: AreaId): OpeningDef => ({
  id,
  kind: 'door',
  center,
  width,
  connects: [a, b],
});

export const WALLS: readonly WallDef[] = [
  // A — Entrance
  {
    id: 'A_south', style: 'paintBeige',
    axis: 'x',
    line: 10,
    from: -3,
    to: 3,
    openings: [{ id: 'MAIN_ENTRANCE', kind: 'sealed', center: 0, width: 3, note: 'Main entrance, closed' }],
  },
  { id: 'A_west', style: 'paintBeige', axis: 'z', line: -3, from: 5, to: 10, openings: [] },
  { id: 'A_east', style: 'paintBeige', axis: 'z', line: 3, from: 5, to: 10, openings: [] },
  // B — Main Hall
  { id: 'B_south', style: 'paintBeige', axis: 'x', line: 5, from: -6, to: 6, openings: [door('D_A_B', 0, 3, 'A', 'B')] },
  {
    id: 'B_west', style: 'paintBeige',
    axis: 'z',
    line: -6,
    from: -10,
    to: 5,
    openings: [door('D_E_B', -7.5, 1.5, 'E', 'B'), door('D_B_F', -1, 2, 'B', 'F')],
  },
  { id: 'B_east', style: 'paintBeige', axis: 'z', line: 6, from: -8, to: 5, openings: [door('D_B_D', -3.5, 2, 'B', 'D')] },
  {
    id: 'B_north', style: 'paintBeige',
    axis: 'x',
    line: -5,
    from: -3.5,
    to: 6,
    openings: [
      { id: 'C_service_window', kind: 'window', center: -1, width: 3, note: 'Ticket service window (glass)' },
      door('D_B_C', 2, 1.5, 'B', 'C'),
    ],
  },
  { id: 'B_alcove_north', style: 'paintBeige', axis: 'x', line: -10, from: -12, to: -3.5, openings: [] },
  { id: 'B_alcove_east', style: 'paintBeige', axis: 'z', line: -3.5, from: -10, to: -5, openings: [] },
  // C — Ticket Office
  { id: 'C_north', style: 'paintBeige', axis: 'x', line: -9, from: -3.5, to: 3.5, openings: [] },
  { id: 'C_east', style: 'paintBeige', axis: 'z', line: 3.5, from: -9, to: -5, openings: [] },
  // E — Restroom / F — Maintenance Room
  { id: 'E_west', style: 'tile', axis: 'z', line: -12, from: -10, to: -5, openings: [] },
  { id: 'EF_divider', style: 'tile', axis: 'x', line: -5, from: -13, to: -6, openings: [] },
  { id: 'F_west', style: 'paintGreen', axis: 'z', line: -13, from: -5, to: 1, openings: [] },
  { id: 'F_south', style: 'paintGreen', axis: 'x', line: 1, from: -13, to: -6, openings: [] },
  // D — Waiting Area
  { id: 'D_north', style: 'paintBeige', axis: 'x', line: -8, from: 6, to: 14, openings: [] },
  { id: 'D_south', style: 'paintBeige', axis: 'x', line: -2, from: 6, to: 14, openings: [] },
  // G — Train Platform
  { id: 'G_west', style: 'concrete', axis: 'z', line: 14, from: -12, to: 4, openings: [door('D_D_G', -5, 2, 'D', 'G')] },
  { id: 'G_north', style: 'concrete', axis: 'x', line: -12, from: 14, to: 23, openings: [door('D_G_H', 17, 2, 'G', 'H')] },
  { id: 'G_east', style: 'concrete', axis: 'z', line: 23, from: -12, to: 4, openings: [] },
  { id: 'G_south', style: 'concrete', axis: 'x', line: 4, from: 14, to: 23, openings: [] },
  // H — Exit Gate
  { id: 'H_west', style: 'paintGreen', axis: 'z', line: 15, from: -16, to: -12, openings: [] },
  { id: 'H_east', style: 'paintGreen', axis: 'z', line: 19, from: -16, to: -12, openings: [] },
  {
    id: 'H_north', style: 'paintGreen',
    axis: 'x',
    line: -16,
    from: 15,
    to: 19,
    openings: [{ id: 'EXIT_GATE', kind: 'sealed', center: 17, width: 2.5, note: 'Locked exit gate' }],
  },
];

/** Player spawn: entrance lobby, facing north (default camera direction). */
export const SPAWN = { x: 0, y: 0, z: 8 } as const;

/** Exit trigger point, just inside the locked exit gate. */
export const EXIT_POSITION = { x: 17, y: 0, z: -15 } as const;

export function areaAt(x: number, z: number): AreaDef | null {
  for (const area of AREAS) {
    for (const r of area.rects) {
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
        return area;
      }
    }
  }
  return null;
}

/** World position of an opening on its wall. */
export function openingPosition(wall: WallDef, opening: OpeningDef): { x: number; z: number } {
  return wall.axis === 'x'
    ? { x: opening.center, z: wall.line }
    : { x: wall.line, z: opening.center };
}

export interface DoorLink {
  id: string;
  a: AreaId;
  b: AreaId;
  position: { x: number; z: number };
}

/** All walkable doors, derived from the wall data. */
export function doorLinks(): DoorLink[] {
  const links: DoorLink[] = [];
  for (const wall of WALLS) {
    for (const opening of wall.openings) {
      if (opening.kind === 'door' && opening.connects) {
        links.push({
          id: opening.id,
          a: opening.connects[0],
          b: opening.connects[1],
          position: openingPosition(wall, opening),
        });
      }
    }
  }
  return links;
}

/** Areas reachable from `start` through walkable doors (breadth-first). */
export function reachableAreas(start: AreaId): Set<AreaId> {
  const links = doorLinks();
  const seen = new Set<AreaId>([start]);
  const queue: AreaId[] = [start];
  while (queue.length > 0) {
    const current = queue.shift() as AreaId;
    for (const link of links) {
      const next = link.a === current ? link.b : link.b === current ? link.a : null;
      if (next && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

/** Ceiling slabs: every area, with the platform ceiling covering the tracks. */
export const CEILINGS: readonly Rect[] = AREAS.flatMap((area) =>
  area.id === 'G' ? [rect(14, 23, -12, 4)] : [...area.rects],
);
