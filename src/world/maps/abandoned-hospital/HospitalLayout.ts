/**
 * HospitalLayout — single source of truth for MAP_002 (Abandoned Hospital)
 * blockout. Data follows LEVEL_DESIGN_MAP_002.md, section 3 (approved floor
 * plan). Everything else (walls, doors, colliders, markers) is derived here.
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
}

/** A resolved door opening. 'h' lies along x at y = line; 'v' lies along y at x = line. */
export interface DoorDef {
  readonly orient: 'h' | 'v';
  readonly line: number;
  readonly center: number;
  readonly width: number;
}

/** Zone that owns a wall's surface style; 'X' is the exterior shell. */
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

/** Rooms with the sides that have a door. Order matters for name lookup: the Main Entrance sits inside Main Lobby's footprint and is listed first. */
export const ROOMS: readonly RoomDef[] = [
  // Zone A — Entrance (y 0–14)
  room('MAIN_ENTRANCE', 'Main Entrance', 'A', 46, 58, 0, 6, [
    { side: 'N', at: 52, width: 3 },
    { side: 'S', at: 52, width: 3 },
  ]),
  room('VISITOR_WAITING', 'Visitor Waiting Room', 'A', 0, 16, 0, 14, [{ side: 'N', at: 8 }, { side: 'E' }]),
  room('RECEPTION', 'Reception', 'A', 16, 34, 0, 14, [{ side: 'N', at: 25 }, { side: 'E' }]),
  room('MAIN_LOBBY', 'Main Lobby', 'A', 34, 70, 0, 14, [{ side: 'N', at: 60 }, { side: 'E' }]),
  room('SECURITY', 'Security Room', 'A', 70, 84, 0, 14, [{ side: 'N', at: 77 }]),

  // Zone B — Patient (y 18–32)
  room('PATIENT_WARD_A', 'Patient Ward A', 'B', 0, 18, 18, 32, [{ side: 'S' }, { side: 'N' }]),
  room('NURSE_STATION', 'Nurse Station', 'B', 18, 30, 18, 32, [{ side: 'S' }, { side: 'N' }, { side: 'E' }]),
  room('PATIENT_WARD_B', 'Patient Ward B', 'B', 30, 48, 18, 32, [{ side: 'S' }, { side: 'N' }]),
  room('PATIENT_ROOM_01', 'Patient Room 01', 'B', 48, 59, 18, 32, [{ side: 'S' }, { side: 'N' }]),
  room('PATIENT_ROOM_02', 'Patient Room 02', 'B', 59, 70, 18, 32, [{ side: 'S' }, { side: 'N' }]),
  room('PATIENT_ROOM_03', 'Patient Room 03', 'B', 70, 81, 18, 32, [{ side: 'S' }, { side: 'N' }]),
  room('ISOLATION_ROOM', 'Isolation Room', 'B', 81, 96, 18, 32, [{ side: 'S' }, { side: 'N' }]),

  // Zone C — Medical (y 36–50)
  room('EMERGENCY_ROOM', 'Emergency Room', 'C', 0, 12, 36, 50, [{ side: 'S' }, { side: 'N' }]),
  room('OPERATING_ROOM', 'Operating Room', 'C', 12, 24, 36, 50, [{ side: 'S' }, { side: 'N' }]),
  room('EXAMINATION_ROOM', 'Examination Room', 'C', 24, 36, 36, 50, [{ side: 'S' }, { side: 'N' }]),
  room('XRAY_ROOM', 'X-Ray Room', 'C', 36, 48, 36, 50, [{ side: 'S' }, { side: 'N' }]),
  room('PHARMACY', 'Pharmacy', 'C', 48, 60, 36, 50, [{ side: 'S' }, { side: 'N' }]),
  room('MEDICAL_STORAGE', 'Medical Storage', 'C', 60, 72, 36, 50, [{ side: 'S' }, { side: 'N' }, { side: 'E' }]),

  // Zone E — Restricted, middle band (y 36–50)
  room('EQUIPMENT_STORAGE', 'Equipment Storage', 'E', 72, 80, 36, 50, [{ side: 'S' }, { side: 'N' }]),
  room('ABANDONED_TREATMENT', 'Abandoned Treatment Room', 'E', 80, 88, 36, 50, [{ side: 'S' }, { side: 'N' }]),
  room('RESTRICTED_WARD', 'Restricted Ward', 'E', 88, 96, 36, 50, [{ side: 'S' }, { side: 'N' }]),

  // Zone D — Staff (y 54–66)
  room('DOCTOR_OFFICE', 'Doctor Office', 'D', 0, 12, 54, 66, [{ side: 'S' }]),
  room('STAFF_ROOM', 'Staff Room', 'D', 12, 24, 54, 66, [{ side: 'S' }]),
  room('STAFF_LOCKER_ROOM', 'Staff Locker Room', 'D', 24, 36, 54, 66, [{ side: 'S' }]),
  room('MEDICAL_RECORDS', 'Medical Records', 'D', 36, 48, 54, 66, [{ side: 'S' }]),
  room('LAUNDRY_ROOM', 'Laundry Room', 'D', 48, 60, 54, 66, [{ side: 'S' }]),

  // Zone E — Restricted, north band (y 54–66)
  room('MORGUE', 'Morgue', 'E', 60, 70, 54, 66, [{ side: 'S' }]),
  room('AUTOPSY_ROOM', 'Autopsy Room', 'E', 70, 80, 54, 66, [{ side: 'S' }]),
  room('COLD_STORAGE', 'Cold Storage', 'E', 80, 88, 54, 66, [{ side: 'S' }]),
  room('MAINTENANCE_ROOM', 'Maintenance Room', 'E', 88, 96, 54, 66, [{ side: 'S' }]),
];

/** Open corridors. Their edges are closed by the room walls around them. */
export const CORRIDORS: readonly CorridorDef[] = [
  { id: 'MC1', name: 'Main Corridor', rect: { x0: 0, x1: 96, y0: 14, y1: 18 } },
  { id: 'SC1', name: 'Secondary Corridor', rect: { x0: 0, x1: 96, y0: 32, y1: 36 } },
  { id: 'SC2', name: 'Secondary Corridor', rect: { x0: 0, x1: 96, y0: 50, y1: 54 } },
];

/** Walls with no room behind them: the strip east of Security Room, closed off from the main corridor. */
export const EXTRA_WALLS: readonly WallRun[] = [{ orient: 'h', line: 14, from: 84, to: 96, zone: 'A' }];

/** Outer boundary of the building. The Main Entrance door is cut through the south side by its room. */
export const BOUNDARY_WALLS: readonly WallRun[] = [
  { orient: 'h', line: 0, from: 0, to: MAP_WIDTH, zone: 'X' },
  { orient: 'h', line: MAP_DEPTH, from: 0, to: MAP_WIDTH, zone: 'X' },
  { orient: 'v', line: 0, from: 0, to: MAP_DEPTH, zone: 'X' },
  { orient: 'v', line: MAP_WIDTH, from: 0, to: MAP_DEPTH, zone: 'X' },
];

export const ELEVATOR_SPAWNS: readonly MarkerDef[] = [
  { id: 'ELEV-A', x: 25, y: 7 },
  { id: 'ELEV-B', x: 9, y: 25 },
  { id: 'ELEV-C', x: 30, y: 43 },
  { id: 'ELEV-D', x: 65, y: 60 },
];

export const PLAYER_SPAWNS: readonly MarkerDef[] = [
  // P1 sits at x 59.5, not 58: the Main Entrance's east wall stands on x = 58 (y 0 to 6).
  { id: 'P1', x: 59.5, y: 5 },
  { id: 'P2', x: 62, y: 5 },
  { id: 'P3', x: 58, y: 9 },
  { id: 'P4', x: 62, y: 9 },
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
    if (end <= cursor) continue;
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
  raw.push(...EXTRA_WALLS, ...BOUNDARY_WALLS);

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
