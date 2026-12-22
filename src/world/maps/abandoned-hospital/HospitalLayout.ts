/**
 * HospitalLayout — single source of truth for MAP_002 (Abandoned Hospital)
 * blockout. Data follows LEVEL_DESIGN_MAP_002.md, section 3 (floor plan
 * approved 2026-12-22). Everything else (walls, doors, colliders, markers) is derived here.
 *
 * Plan coordinates: metres. x runs east, y runs north. Origin is the south-west
 * corner of the map (0..96 by 0..66). The world uses +X east and +Z south, so
 * world z = -y. Floor top is y = 0.
 *
 * STATUS: BLOCKOUT. Grey boxes only. No props, no final materials, no ceilings.
 */

export type ZoneId = 'A' | 'B' | 'C' | 'D' | 'E';
export type Side = 'N' | 'S' | 'E' | 'W';

export interface Rect {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

/** A door on one side of a room. `at` is the position along that side. */
export interface SideDoor {
  readonly side: Side;
  readonly at?: number;
  readonly width?: number;
}

export interface RoomDef {
  readonly id: string;
  readonly name: string;
  readonly zone: ZoneId;
  readonly rect: Rect;
  readonly doors: readonly SideDoor[];
}

export interface CorridorDef {
  readonly id: string;
  readonly name: string;
  readonly rect: Rect;
  /** Set when the corridor belongs to a zone's look and light (the restricted wing). */
  readonly zone?: ZoneId;
}

/** A resolved door opening. 'h' lies along x at y = line; 'v' lies along y at x = line. */
export interface DoorDef {
  readonly orient: 'h' | 'v';
  readonly line: number;
  readonly center: number;
  readonly width: number;
}

/** Zone that owns a wall's surface style; 'X' is a corridor wall with no room behind it. */
export type WallZone = ZoneId | 'X';

/** A solid wall run. 'h' runs along x at y = line; 'v' runs along y at x = line. */
export interface WallRun {
  readonly orient: 'h' | 'v';
  readonly line: number;
  readonly from: number;
  readonly to: number;
  readonly zone: WallZone;
}

export interface MarkerDef {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export const MAP_WIDTH = 96;
export const MAP_DEPTH = 66;
export const WALL_HEIGHT = 3.8;
export const DOOR_HEIGHT = 2.5;
export const CEILING_THICKNESS = 0.2;
export const WALL_THICKNESS = 0.3;
export const DEFAULT_DOOR_WIDTH = 2;

const room = (
  id: string,
  name: string,
  zone: ZoneId,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  doors: readonly SideDoor[] = [],
): RoomDef => ({ id, name, zone, rect: { x0, x1, y0, y1 }, doors });

/** Rooms with the sides that have a door (a door between two rooms is listed once). Order matters for name lookup: the Main Entrance sits inside Main Lobby's footprint and is listed first. */
export const ROOMS: readonly RoomDef[] = [
  // Zone A — Entrance (south)
  room('MAIN_ENTRANCE', 'Main Entrance', 'A', 40, 52, 0, 6, [
    { side: 'N', at: 46, width: 3 },
    { side: 'S', at: 46, width: 3 },
  ]),
  room('VISITOR_WAITING', 'Visitor Waiting Room', 'A', 0, 12, 4, 16, [{ side: 'N', at: 6 }, { side: 'E', at: 10 }]),
  room('RECEPTION', 'Reception', 'A', 12, 28, 0, 16, [{ side: 'N', at: 20 }, { side: 'E', at: 10 }]),
  room('MAIN_LOBBY', 'Main Lobby', 'A', 28, 62, 0, 16, [{ side: 'N', at: 48, width: 4 }, { side: 'E', at: 11 }]),
  room('SECURITY', 'Security Room', 'A', 62, 71, 7, 16, [{ side: 'N', at: 67 }]),

  // Zone B — Patient (west)
  room('PATIENT_WARD_A', 'Patient Ward A', 'B', 8, 26, 20, 31, [{ side: 'S', at: 17 }, { side: 'N', at: 14 }]),
  room('NURSE_STATION', 'Nurse Station', 'B', 26, 36, 20, 31, [{ side: 'S', at: 31 }, { side: 'N', at: 31 }, { side: 'E', at: 25 }, { side: 'W', at: 25 }]),
  room('PATIENT_WARD_B', 'Patient Ward B', 'B', 19, 36, 34, 48, [{ side: 'S', at: 27 }, { side: 'E', at: 41 }]),
  room('PATIENT_ROOM_01', 'Patient Room 01', 'B', 0, 8, 20, 30, [{ side: 'S', at: 4 }]),
  room('PATIENT_ROOM_02', 'Patient Room 02', 'B', 0, 8, 30, 38, [{ side: 'E', at: 32.5 }]),
  room('PATIENT_ROOM_03', 'Patient Room 03', 'B', 11, 19, 34, 42, [{ side: 'S', at: 15 }]),
  room('ISOLATION_ROOM', 'Isolation Room', 'B', 0, 8, 38, 48, [{ side: 'E', at: 43 }]),

  // Zone C — Medical (centre north)
  room('EMERGENCY_ROOM', 'Emergency Room', 'C', 44, 62, 57, 66, [{ side: 'S', at: 54 }, { side: 'E', at: 61 }]),
  room('OPERATING_ROOM', 'Operating Room', 'C', 40, 52, 37, 48, [{ side: 'S', at: 46 }, { side: 'N', at: 45.5 }, { side: 'N', at: 49.5 }]),
  room('EXAMINATION_ROOM', 'Examination Room', 'C', 52, 64, 37, 48, [{ side: 'S', at: 57.5 }, { side: 'N', at: 60 }]),
  room('XRAY_ROOM', 'X-Ray Room', 'C', 47, 55, 48, 54, [{ side: 'N', at: 51 }]),
  room('PHARMACY', 'Pharmacy', 'C', 55, 64, 48, 54, [{ side: 'N', at: 60 }]),
  room('MEDICAL_STORAGE', 'Medical Storage', 'C', 62, 72, 57, 66, [{ side: 'S', at: 67 }]),

  // Zone D — Staff (north-west)
  room('DOCTOR_OFFICE', 'Doctor Office', 'D', 0, 8, 48, 60, [{ side: 'E', at: 49.5 }]),
  room('STAFF_ROOM', 'Staff Room', 'D', 8, 22, 51, 62, [{ side: 'S' }]),
  room('STAFF_LOCKER_ROOM', 'Staff Locker Room', 'D', 11, 19, 42, 48, [{ side: 'N' }]),
  room('MEDICAL_RECORDS', 'Medical Records', 'D', 22, 30, 51, 66, [{ side: 'S' }]),
  room('LAUNDRY_ROOM', 'Laundry Room', 'D', 30, 44, 51, 60, [{ side: 'S' }, { side: 'E', at: 55 }]),

  // Zone E — Restricted (the east wing: only SC8 and SC10 lead into it)
  room('EQUIPMENT_STORAGE', 'Equipment Storage', 'E', 64, 72, 38, 54, [{ side: 'E' }]),
  room('ABANDONED_TREATMENT', 'Abandoned Treatment Room', 'E', 59, 72, 20, 33, [{ side: 'E', at: 31.5 }]),
  room('RESTRICTED_WARD', 'Restricted Ward', 'E', 80, 96, 16, 30, [{ side: 'N', at: 86 }]),
  room('MORGUE', 'Morgue', 'E', 78, 96, 48, 60, [{ side: 'S', at: 83 }, { side: 'S', at: 89.25 }, { side: 'S', at: 93.5 }]),
  room('AUTOPSY_ROOM', 'Autopsy Room', 'E', 74.5, 88, 33, 48, [{ side: 'S', at: 81 }]),
  room('COLD_STORAGE', 'Cold Storage', 'E', 90.5, 96, 36, 48),
  room('MAINTENANCE_ROOM', 'Maintenance Room', 'E', 72, 77.5, 20, 30, [{ side: 'N', at: 74.5 }]),
];

/**
 * Open corridors, cut into straight pieces. Pieces that touch are open to each other. MC1 is the only long sightline;
 * the rest turn corners. SC4, SC5, SC3 and MC1 ring the courtyard.
 */
export const CORRIDORS: readonly CorridorDef[] = [
  { id: 'MC1', name: 'Main Corridor', rect: { x0: 0, x1: 80, y0: 16, y1: 20 } },
  { id: 'SC1', name: 'Secondary Corridor', rect: { x0: 8, x1: 36, y0: 31, y1: 34 } },
  { id: 'SC2', name: 'Secondary Corridor', rect: { x0: 8, x1: 47, y0: 48, y1: 51 } },
  { id: 'SC3', name: 'Secondary Corridor', rect: { x0: 36, x1: 40, y0: 20, y1: 48 } },
  { id: 'SC4', name: 'Secondary Corridor', rect: { x0: 40, x1: 56, y0: 34, y1: 37 } },
  { id: 'SC5', name: 'Secondary Corridor', rect: { x0: 56, x1: 59, y0: 20, y1: 37 } },
  { id: 'SC6', name: 'Secondary Corridor', rect: { x0: 8, x1: 11, y0: 34, y1: 48 } },
  { id: 'SC7', name: 'Secondary Corridor', rect: { x0: 44, x1: 47, y0: 51, y1: 57 } },
  { id: 'SC12', name: 'Secondary Corridor', rect: { x0: 47, x1: 74.5, y0: 54, y1: 57 } },
  // Zone E: narrow
  { id: 'SC8', name: 'Secondary Corridor', rect: { x0: 72, x1: 74.5, y0: 33, y1: 54 }, zone: 'E' },
  { id: 'SC9', name: 'Secondary Corridor', rect: { x0: 72, x1: 90.5, y0: 30, y1: 33 }, zone: 'E' },
  { id: 'SC10', name: 'Secondary Corridor', rect: { x0: 77.5, x1: 80, y0: 20, y1: 30 }, zone: 'E' },
  { id: 'SC11', name: 'Secondary Corridor', rect: { x0: 88, x1: 90.5, y0: 33, y1: 48 }, zone: 'E' },
];

/** The dead courtyard in the middle of the building: seen through glass, never entered. */
export const COURTYARD: Rect = { x0: 40, x1: 56, y0: 20, y1: 34 };

/** Corridors around the courtyard: whoever stands in one can see the others through the glass. */
export const COURTYARD_RING: readonly string[] = ['MC1', 'SC3', 'SC4', 'SC5'];

/** The four window walls of the courtyard. */
export const GLASS_RUNS: readonly Omit<WallRun, 'zone'>[] = [
  { orient: 'h', line: COURTYARD.y0, from: COURTYARD.x0, to: COURTYARD.x1 },
  { orient: 'h', line: COURTYARD.y1, from: COURTYARD.x0, to: COURTYARD.x1 },
  { orient: 'v', line: COURTYARD.x0, from: COURTYARD.y0, to: COURTYARD.y1 },
  { orient: 'v', line: COURTYARD.x1, from: COURTYARD.y0, to: COURTYARD.y1 },
];

/** Corridor edges that need a wall: every stretch that does not open into another corridor or face the courtyard glass. */
function corridorWalls(): WallRun[] {
  const open = [...CORRIDORS.map((c) => c.rect), COURTYARD];
  const runs: WallRun[] = [];
  let wallZone: WallZone = 'X';
  const edge = (orient: 'h' | 'v', line: number, from: number, to: number, outward: 1 | -1): void => {
    const gaps = open
      .filter((r) => (orient === 'h' ? (outward > 0 ? r.y0 : r.y1) : outward > 0 ? r.x0 : r.x1) === line)
      .map((r) => (orient === 'h' ? ([r.x0, r.x1] as const) : ([r.y0, r.y1] as const)))
      .sort((a, b) => a[0] - b[0]);
    let cursor = from;
    for (const [g0, g1] of gaps) {
      if (g1 <= cursor || g0 >= to) continue;
      if (g0 > cursor) runs.push({ orient, line, from: cursor, to: g0, zone: wallZone });
      cursor = Math.max(cursor, g1);
    }
    if (cursor < to) runs.push({ orient, line, from: cursor, to, zone: wallZone });
  };
  for (const { rect: r, zone = 'X' } of CORRIDORS) {
    wallZone = zone;
    edge('h', r.y0, r.x0, r.x1, -1);
    edge('h', r.y1, r.x0, r.x1, 1);
    edge('v', r.x0, r.y0, r.y1, -1);
    edge('v', r.x1, r.y0, r.y1, 1);
  }
  return runs;
}

export const ELEVATOR_SPAWNS: readonly MarkerDef[] = [
  { id: 'ELEV-A', x: 20, y: 6 },
  { id: 'ELEV-B', x: 17, y: 25.5 },
  { id: 'ELEV-C', x: 58, y: 42.5 },
  { id: 'ELEV-D', x: 85, y: 54 },
];

export const PLAYER_SPAWNS: readonly MarkerDef[] = [
  { id: 'P1', x: 55.5, y: 5 },
  { id: 'P2', x: 59, y: 5 },
  { id: 'P3', x: 55.5, y: 9 },
  { id: 'P4', x: 59, y: 9 },
];

/** Resolve each room's side doors into global door openings. */
function resolveDoors(): DoorDef[] {
  const doors: DoorDef[] = [];
  for (const r of ROOMS) {
    const { x0, x1, y0, y1 } = r.rect;
    for (const d of r.doors) {
      const width = d.width ?? DEFAULT_DOOR_WIDTH;
      switch (d.side) {
        case 'N':
          doors.push({ orient: 'h', line: y1, center: d.at ?? (x0 + x1) / 2, width });
          break;
        case 'S':
          doors.push({ orient: 'h', line: y0, center: d.at ?? (x0 + x1) / 2, width });
          break;
        case 'E':
          doors.push({ orient: 'v', line: x1, center: d.at ?? (y0 + y1) / 2, width });
          break;
        case 'W':
          doors.push({ orient: 'v', line: x0, center: d.at ?? (y0 + y1) / 2, width });
          break;
      }
    }
  }
  return doors;
}

export const DOORS: readonly DoorDef[] = resolveDoors();

/** Cut every door opening that lies on this run out of it. */
function splitByDoors(run: WallRun): WallRun[] {
  const gaps = DOORS.filter((d) => d.orient === run.orient && d.line === run.line)
    .map((d) => [d.center - d.width / 2, d.center + d.width / 2] as const)
    .sort((a, b) => a[0] - b[0]);
  const pieces: WallRun[] = [];
  let cursor = run.from;
  for (const [g0, g1] of gaps) {
    const start = Math.max(g0, run.from);
    const end = Math.min(g1, run.to);
    if (end <= cursor || start >= run.to) continue; // a door on this line, but on another wall
    if (start > cursor) pieces.push({ ...run, from: cursor, to: start });
    cursor = Math.max(cursor, end);
  }
  if (cursor < run.to) pieces.push({ ...run, from: cursor, to: run.to });
  return pieces.filter((p) => p.to - p.from > 0.001);
}

/**
 * Every solid wall in the map, with door openings already cut. Walls that several rooms share are merged
 * into one run (the first room that lists the wall decides its zone), so no two wall boxes overlap.
 */
export const WALL_RUNS: readonly WallRun[] = (() => {
  const raw: WallRun[] = [];
  for (const r of ROOMS) {
    const { x0, x1, y0, y1 } = r.rect;
    raw.push(
      { orient: 'h', line: y0, from: x0, to: x1, zone: r.zone },
      { orient: 'h', line: y1, from: x0, to: x1, zone: r.zone },
      { orient: 'v', line: x0, from: y0, to: y1, zone: r.zone },
      { orient: 'v', line: x1, from: y0, to: y1, zone: r.zone },
    );
  }
  raw.push(...corridorWalls());

  const lines = new Map<string, WallRun[]>();
  for (const run of raw) {
    const key = `${run.orient}:${run.line}`;
    const list = lines.get(key);
    if (list) list.push(run);
    else lines.set(key, [run]);
  }

  const merged: WallRun[] = [];
  for (const runs of lines.values()) {
    const points = [...new Set(runs.flatMap((r) => [r.from, r.to]))].sort((a, b) => a - b);
    const pieces: WallRun[] = [];
    for (let i = 0; i + 1 < points.length; i += 1) {
      const a = points[i];
      const b = points[i + 1];
      const owner = runs.find((r) => r.from <= a && r.to >= b);
      if (!owner) continue;
      const last = pieces[pieces.length - 1];
      if (last && last.to === a && last.zone === owner.zone) pieces[pieces.length - 1] = { ...last, to: b };
      else pieces.push({ orient: owner.orient, line: owner.line, from: a, to: b, zone: owner.zone });
    }
    merged.push(...pieces);
  }
  return merged.flatMap(splitByDoors);
})();

/** Name of the room or corridor under a plan position, or null outside the building. */
export function areaNameAtPlan(x: number, y: number): string | null {
  const inside = (r: Rect): boolean => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
  const hit = ROOMS.find((r) => inside(r.rect));
  if (hit) return hit.name;
  return CORRIDORS.find((c) => inside(c.rect))?.name ?? null;
}

const rectHas = (r: Rect, x: number, y: number): boolean => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;

/** Id of the room or corridor under a plan position, or null. */
export function spaceIdAt(x: number, y: number): string | null {
  const room = ROOMS.find((r) => rectHas(r.rect, x, y));
  if (room) return room.id === 'MAIN_ENTRANCE' ? 'MAIN_LOBBY' : room.id;
  return CORRIDORS.find((c) => rectHas(c.rect, x, y))?.id ?? null;
}

/** Player spawn in plan coordinates (P1, the south-east corner of Main Lobby). */
export const PLAYER_SPAWN_PLAN = PLAYER_SPAWNS[0];

/**
 * True when a plan position is inside the building, or within `margin` metres of a room or corridor (doorways and
 * wall thickness). The multiplayer server uses it to reject positions outside the hospital.
 */
export function planInsideBuilding(x: number, y: number, margin = 0.5): boolean {
  const inside = (r: Rect): boolean => x >= r.x0 - margin && x <= r.x1 + margin && y >= r.y0 - margin && y <= r.y1 + margin;
  return ROOMS.some((r) => inside(r.rect)) || CORRIDORS.some((c) => inside(c.rect));
}

/** Where a player stands when a round starts: the four lobby spawns, by the player's place in the room (0 to 3). */
export function playerSpawnAt(index: number): MarkerDef {
  const spawn = PLAYER_SPAWNS[((index % PLAYER_SPAWNS.length) + PLAYER_SPAWNS.length) % PLAYER_SPAWNS.length];
  return spawn as MarkerDef;
}
