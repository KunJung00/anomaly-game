/**
 * HospitalPlacements — where every prop of MAP_002 stands, room by room (plan coordinates, metres).
 * Rooms tell their story through objects (LEVEL_DESIGN_MAP_002.md section 9). Tests check that props stay
 * inside their room, leave every door and spawn clear, and that the three mirror rooms really have a mirror.
 */
import { ROOMS } from './HospitalLayout';
import type { Side } from './HospitalLayout';
import { FOOTPRINTS } from './HospitalProps';
import type { PropKind, PropPlacement } from './HospitalProps';

const DEG = Math.PI / 180;
/** Distance from a wall line to the front of a prop standing against it (half the wall plus a small gap). */
const WALL_GAP = 0.2;

interface Opts {
  readonly lift?: number;
  readonly variant?: number;
  /** Extra turn in degrees, so damaged props do not all look straight. */
  readonly skew?: number;
  /** Anomaly target id. Unused since the hospital anomalies became events (events/HospitalEvents). */
  readonly target?: string;
  /** Absent in the normal state; an anomaly adds it. */
  readonly hidden?: boolean;
}

function place(kind: PropKind, x: number, y: number, rot: number, o: Opts = {}): PropPlacement {
  const placement: PropPlacement = { kind, x, y, rot: rot + (o.skew ?? 0) * DEG, lift: o.lift ?? 0, variant: o.variant ?? 0 };
  return o.target ? { ...placement, target: o.target, hidden: o.hidden ?? false } : placement;
}

function roomRect(id: string) {
  const r = ROOMS.find((room) => room.id === id);
  if (!r) throw new Error(`Unknown room ${id}`);
  return r.rect;
}

/** A prop standing at a plan position, turned by `deg`. */
const at = (kind: PropKind, x: number, y: number, deg = 0, o: Opts = {}): PropPlacement => place(kind, x, y, deg * DEG, o);

/**
 * A prop against one wall of a room, its back to the wall. `pos` is the centre along the wall (x for the
 * south and north walls, y for the west and east walls).
 */
function wall(roomId: string, side: Side, kind: PropKind, pos: number, o: Opts = {}): PropPlacement {
  const r = roomRect(roomId);
  const { d } = FOOTPRINTS[kind];
  switch (side) {
    case 'S':
      return place(kind, pos, r.y0 + WALL_GAP + d / 2, 0, o);
    case 'N':
      return place(kind, pos, r.y1 - WALL_GAP - d / 2, Math.PI, o);
    case 'W':
      return place(kind, r.x0 + WALL_GAP + d / 2, pos, -Math.PI / 2, o);
    case 'E':
      return place(kind, r.x1 - WALL_GAP - d / 2, pos, Math.PI / 2, o);
  }
}

const W = wall;

export const PROPS_BY_ROOM: Readonly<Record<string, readonly PropPlacement[]>> = {
  // ---------------------------------------------------------------- Zone A — Entrance
  MAIN_ENTRANCE: [
    W('MAIN_ENTRANCE', 'W', 'benchRow', 3),
    W('MAIN_ENTRANCE', 'E', 'bin', 1),
    W('MAIN_ENTRANCE', 'N', 'exitSign', 42, { lift: 2.9 }),
  ],
  VISITOR_WAITING: [
    W('VISITOR_WAITING', 'S', 'benchRow', 2.5),
    W('VISITOR_WAITING', 'S', 'benchRow', 5.5),
    W('VISITOR_WAITING', 'S', 'benchRow', 8.5),
    at('desk', 9, 7.6, 0),
    at('wheelchair', 1.4, 13.6, 0, { skew: -35, variant: 1 }),
    at('ivStand', 2, 11.4),
    W('VISITOR_WAITING', 'W', 'bin', 8),
    W('VISITOR_WAITING', 'W', 'clock', 10, { lift: 2.4 }),
  ],
  RECEPTION: [
    at('counter', 16, 3, 0),
    at('computer', 15.4, 3, 180, { lift: 1.06 }),
    at('phone', 17.1, 3.1, 0, { lift: 1.06 }),
    at('officeChair', 16, 1.6, 0, { variant: 1 }),
    W('RECEPTION', 'W', 'filingCabinet', 13.5),
    W('RECEPTION', 'N', 'clock', 26, { lift: 2.4 }),
    W('RECEPTION', 'E', 'exitSign', 10, { lift: 2.9 }),
    W('RECEPTION', 'E', 'boxes', 2),
    W('RECEPTION', 'N', 'bin', 14),
    W('RECEPTION', 'E', 'benchRow', 14),
  ],
  MAIN_LOBBY: [
    W('MAIN_LOBBY', 'N', 'benchRow', 32),
    W('MAIN_LOBBY', 'N', 'benchRow', 37),
    W('MAIN_LOBBY', 'N', 'benchRow', 42),
    W('MAIN_LOBBY', 'N', 'benchRow', 54),
    W('MAIN_LOBBY', 'S', 'benchRow', 32),
    W('MAIN_LOBBY', 'S', 'benchRow', 36.5),
    at('wheelchair', 34, 9, 0, { skew: 20 }),
    at('ivStand', 35.2, 9.4, 0),
    at('gurney', 61.2, 2.6, 0),
    W('MAIN_LOBBY', 'E', 'boxes', 6.6),
    at('desk', 41.5, 10.5, 0),
    W('MAIN_LOBBY', 'N', 'bin', 58),
    W('MAIN_LOBBY', 'N', 'clock', 60, { lift: 2.4 }),
    W('MAIN_LOBBY', 'N', 'exitSign', 48, { lift: 2.9 }),
  ],
  SECURITY: [
    W('SECURITY', 'N', 'desk', 69.7),
    at('computer', 69.15, 15.45, 180, { lift: 0.8 }),
    at('computer', 70.3, 15.45, 180, { lift: 0.8, variant: 1 }),
    at('officeChair', 69.7, 14.1, 0),
    W('SECURITY', 'E', 'lockerRow', 10),
    W('SECURITY', 'W', 'filingCabinet', 8),
    W('SECURITY', 'N', 'clock', 63.5, { lift: 2.4 }),
    W('SECURITY', 'S', 'bin', 69),
  ],

  // ---------------------------------------------------------------- Zone B — Patient
  PATIENT_WARD_A: [
    W('PATIENT_WARD_A', 'W', 'bed', 21),
    W('PATIENT_WARD_A', 'W', 'bed', 23.5),
    W('PATIENT_WARD_A', 'W', 'bed', 26, { variant: 1 }),
    W('PATIENT_WARD_A', 'W', 'bed', 28.5),
    W('PATIENT_WARD_A', 'E', 'bed', 21),
    W('PATIENT_WARD_A', 'E', 'bed', 22.7, { variant: 1 }),
    W('PATIENT_WARD_A', 'E', 'bed', 28),
    W('PATIENT_WARD_A', 'E', 'bed', 30),
    at('ivStand', 10.7, 24.7),
    at('ivStand', 10.7, 27.2),
    at('curtain', 11.3, 24.7, 90),
    at('wheelchair', 21, 23, 0, { skew: 200 }),
    W('PATIENT_WARD_A', 'S', 'cabinet', 13),
    W('PATIENT_WARD_A', 'N', 'clock', 18, { lift: 2.4 }),
    W('PATIENT_WARD_A', 'E', 'exitSign', 25, { lift: 2.9 }),
    W('PATIENT_WARD_A', 'N', 'bin', 10),
  ],
  NURSE_STATION: [
    W('NURSE_STATION', 'N', 'counter', 27.9),
    at('computer', 27.3, 30.3, 180, { lift: 1.06 }),
    at('officeChair', 28, 28.9, 0),
    W('NURSE_STATION', 'S', 'cabinet', 34),
    W('NURSE_STATION', 'E', 'clock', 29, { lift: 2.4 }),
    W('NURSE_STATION', 'W', 'bin', 28.6),
  ],
  PATIENT_WARD_B: [
    W('PATIENT_WARD_B', 'E', 'bed', 35.2),
    W('PATIENT_WARD_B', 'E', 'bed', 37.6),
    W('PATIENT_WARD_B', 'E', 'bed', 44),
    W('PATIENT_WARD_B', 'E', 'bed', 46.6, { variant: 1 }),
    W('PATIENT_WARD_B', 'W', 'bed', 35.2),
    W('PATIENT_WARD_B', 'W', 'bed', 38),
    W('PATIENT_WARD_B', 'W', 'bed', 40.8),
    W('PATIENT_WARD_B', 'W', 'bed', 43.6),
    W('PATIENT_WARD_B', 'W', 'bed', 46.4, { variant: 1 }),
    at('gurney', 24.5, 41, 90),
    at('ivStand', 32.8, 38.8),
    at('ivStand', 22, 42.2),
    W('PATIENT_WARD_B', 'S', 'cabinet', 23),
    W('PATIENT_WARD_B', 'N', 'boxes', 31.5),
    W('PATIENT_WARD_B', 'N', 'clock', 23, { lift: 2.4 }),
  ],
  PATIENT_ROOM_01: [
    W('PATIENT_ROOM_01', 'W', 'bed', 26),
    W('PATIENT_ROOM_01', 'W', 'cabinet', 29.2),
    W('PATIENT_ROOM_01', 'E', 'mirror', 25, { lift: 1.5 }),
    at('officeChair', 5.4, 24.8, 0, { skew: 200, variant: 1 }),
    at('ivStand', 2.6, 27.3),
    W('PATIENT_ROOM_01', 'S', 'boxes', 7),
    W('PATIENT_ROOM_01', 'N', 'clock', 6, { lift: 2.4 }),
  ],
  PATIENT_ROOM_02: [
    at('wheelchair', 2.6, 33, 0, { skew: 70, variant: 1 }),
    at('curtain', 4.2, 36, 90),
    W('PATIENT_ROOM_02', 'W', 'cabinet', 36.5),
    W('PATIENT_ROOM_02', 'W', 'bin', 31),
    W('PATIENT_ROOM_02', 'S', 'clock', 3, { lift: 2.4 }),
  ],
  PATIENT_ROOM_03: [
    W('PATIENT_ROOM_03', 'W', 'bed', 36),
    W('PATIENT_ROOM_03', 'W', 'bed', 39.6, { variant: 1 }),
    W('PATIENT_ROOM_03', 'E', 'boxes', 40),
    at('ivStand', 13.8, 37.8),
    W('PATIENT_ROOM_03', 'N', 'cabinet', 16.5),
    W('PATIENT_ROOM_03', 'N', 'clock', 13, { lift: 2.4 }),
  ],
  ISOLATION_ROOM: [
    at('bed', 3, 43, -90, { variant: 1 }),
    at('ivStand', 3.6, 44.4),
    at('ivStand', 2.4, 41.6),
    at('monitor', 1, 44.6, -90),
    at('curtain', 3, 40, 0),
    at('wheelchair', 6.4, 46.7, 0, { skew: 225 }),
    W('ISOLATION_ROOM', 'S', 'bin', 1),
    W('ISOLATION_ROOM', 'E', 'cabinet', 40),
  ],

  // ---------------------------------------------------------------- Zone C — Medical
  EMERGENCY_ROOM: [
    W('EMERGENCY_ROOM', 'W', 'gurney', 58.6),
    W('EMERGENCY_ROOM', 'W', 'gurney', 60.9, { variant: 1 }),
    W('EMERGENCY_ROOM', 'W', 'gurney', 63.2),
    W('EMERGENCY_ROOM', 'N', 'gurney', 49),
    W('EMERGENCY_ROOM', 'N', 'gurney', 59),
    W('EMERGENCY_ROOM', 'E', 'cabinet', 58.3),
    W('EMERGENCY_ROOM', 'N', 'cabinet', 53),
    W('EMERGENCY_ROOM', 'N', 'cabinet', 55.5),
    at('wheelchair', 50, 61, 0),
    at('ivStand', 46.9, 59.7),
    W('EMERGENCY_ROOM', 'E', 'clock', 64.5, { lift: 2.4 }),
    W('EMERGENCY_ROOM', 'S', 'exitSign', 54, { lift: 2.9 }),
  ],
  OPERATING_ROOM: [
    at('operatingTable', 46, 42.5, 0),
    at('monitor', 48.8, 43, 90),
    at('monitor', 43.2, 43, -90),
    W('OPERATING_ROOM', 'W', 'cabinet', 39.5),
    W('OPERATING_ROOM', 'W', 'cabinet', 45.6),
    W('OPERATING_ROOM', 'E', 'shelf', 42.5),
    at('cart', 49.6, 38.6, 0),
    W('OPERATING_ROOM', 'N', 'clock', 47.5, { lift: 2.4 }),
    W('OPERATING_ROOM', 'E', 'bin', 45),
  ],
  EXAMINATION_ROOM: [
    at('gurney', 54.6, 43, 0),
    W('EXAMINATION_ROOM', 'N', 'desk', 54.2),
    at('computer', 54.2, 47.45, 180, { lift: 0.8 }),
    at('officeChair', 54.2, 46.3, 0),
    W('EXAMINATION_ROOM', 'E', 'cabinet', 40),
    W('EXAMINATION_ROOM', 'E', 'cabinet', 44.6),
    at('monitor', 61.5, 41, 180),
    at('ivStand', 55.8, 45),
    W('EXAMINATION_ROOM', 'S', 'clock', 61, { lift: 2.4 }),
    W('EXAMINATION_ROOM', 'S', 'bin', 53.5),
  ],
  XRAY_ROOM: [
    at('xray', 53.9, 50.3, 0),
    at('gurney', 52.3, 50.6, 0),
    W('XRAY_ROOM', 'W', 'desk', 51),
    at('computer', 47.6, 51, -90, { lift: 0.8 }),
    at('officeChair', 48.7, 51, 90),
    W('XRAY_ROOM', 'S', 'cabinet', 53.6),
    W('XRAY_ROOM', 'E', 'clock', 52, { lift: 2.4 }),
  ],
  PHARMACY: [
    W('PHARMACY', 'W', 'shelf', 49),
    W('PHARMACY', 'W', 'shelf', 50.8),
    W('PHARMACY', 'W', 'shelf', 52.6),
    W('PHARMACY', 'N', 'shelf', 57.2),
    W('PHARMACY', 'S', 'shelf', 57.2),
    W('PHARMACY', 'E', 'counter', 50.8),
    W('PHARMACY', 'N', 'boxes', 62.8),
    W('PHARMACY', 'S', 'bin', 62),
    W('PHARMACY', 'S', 'clock', 58, { lift: 2.4 }),
  ],
  MEDICAL_STORAGE: [
    W('MEDICAL_STORAGE', 'E', 'shelf', 59.2),
    W('MEDICAL_STORAGE', 'E', 'shelf', 61),
    W('MEDICAL_STORAGE', 'E', 'shelf', 62.8),
    W('MEDICAL_STORAGE', 'E', 'shelf', 64.6),
    W('MEDICAL_STORAGE', 'N', 'shelf', 63.5),
    W('MEDICAL_STORAGE', 'N', 'shelf', 66),
    W('MEDICAL_STORAGE', 'N', 'shelf', 68.5),
    W('MEDICAL_STORAGE', 'S', 'boxes', 63.2),
    W('MEDICAL_STORAGE', 'S', 'lockerRow', 70),
    at('cart', 67, 62, 90, { variant: 1 }),
  ],

  // ---------------------------------------------------------------- Zone D — Staff
  DOCTOR_OFFICE: [
    at('desk', 3.8, 56, 0),
    at('computer', 3.6, 56.1, 180, { lift: 0.8 }),
    at('phone', 4.7, 56, 0, { lift: 0.8 }),
    at('officeChair', 3.8, 54.9, 0),
    W('DOCTOR_OFFICE', 'E', 'filingCabinet', 53),
    W('DOCTOR_OFFICE', 'E', 'filingCabinet', 58.5),
    W('DOCTOR_OFFICE', 'N', 'shelf', 3.5),
    W('DOCTOR_OFFICE', 'W', 'mirror', 53, { lift: 1.5 }),
    W('DOCTOR_OFFICE', 'N', 'clock', 6.5, { lift: 2.4 }),
    W('DOCTOR_OFFICE', 'W', 'boxes', 58.8),
    W('DOCTOR_OFFICE', 'S', 'bin', 2),
  ],
  STAFF_ROOM: [
    at('desk', 13.5, 57.5, 0),
    at('desk', 16.5, 57.5, 0),
    at('officeChair', 13.5, 56.4, 0),
    at('officeChair', 16.5, 56.4, 0, { variant: 1 }),
    at('officeChair', 13.5, 58.6, 180),
    at('officeChair', 16.5, 58.6, 180),
    W('STAFF_ROOM', 'N', 'cabinet', 10.5),
    W('STAFF_ROOM', 'N', 'cabinet', 19.5),
    W('STAFF_ROOM', 'W', 'boxes', 60),
    W('STAFF_ROOM', 'N', 'clock', 14, { lift: 2.4 }),
    W('STAFF_ROOM', 'S', 'bin', 20),
  ],
  STAFF_LOCKER_ROOM: [
    W('STAFF_LOCKER_ROOM', 'S', 'lockerRow', 12.2),
    W('STAFF_LOCKER_ROOM', 'S', 'lockerRow', 14.1),
    W('STAFF_LOCKER_ROOM', 'S', 'lockerRow', 16),
    W('STAFF_LOCKER_ROOM', 'S', 'lockerRow', 17.9),
    W('STAFF_LOCKER_ROOM', 'W', 'lockerRow', 45.6),
    at('benchRow', 15, 44.7, 0),
    W('STAFF_LOCKER_ROOM', 'E', 'mirror', 45, { lift: 1.5 }),
    W('STAFF_LOCKER_ROOM', 'N', 'bin', 18),
  ],
  MEDICAL_RECORDS: [
    at('shelf', 22.9, 54, 0),
    at('shelf', 24.2, 54, 0),
    at('shelf', 27.8, 54, 0),
    at('shelf', 29.1, 54, 0),
    at('shelf', 22.9, 56, 0),
    at('shelf', 24.2, 56, 0),
    at('shelf', 27.8, 56, 0),
    at('shelf', 29.1, 56, 0),
    at('shelf', 22.9, 58, 0),
    at('shelf', 24.2, 58, 0),
    at('shelf', 27.8, 58, 0),
    at('shelf', 29.1, 58, 0),
    at('shelf', 22.9, 60, 0),
    at('shelf', 24.2, 60, 0),
    at('shelf', 27.8, 60, 0),
    at('shelf', 29.1, 60, 0),
    at('shelf', 22.9, 62, 0),
    at('shelf', 24.2, 62, 0),
    at('shelf', 27.8, 62, 0),
    at('shelf', 29.1, 62, 0),
    W('MEDICAL_RECORDS', 'N', 'desk', 26),
    at('computer', 26, 65.4, 180, { lift: 0.8, variant: 1 }),
    at('officeChair', 26, 64.2, 0),
    W('MEDICAL_RECORDS', 'W', 'boxes', 52),
    W('MEDICAL_RECORDS', 'E', 'clock', 64, { lift: 2.4 }),
  ],
  LAUNDRY_ROOM: [
    W('LAUNDRY_ROOM', 'N', 'laundryMachine', 32.5),
    W('LAUNDRY_ROOM', 'N', 'laundryMachine', 33.4),
    W('LAUNDRY_ROOM', 'N', 'laundryMachine', 35.2),
    at('cart', 40, 57.5, 0, { variant: 1 }),
    at('cart', 39.6, 54.2, 0),
    W('LAUNDRY_ROOM', 'E', 'boxes', 58.6),
    W('LAUNDRY_ROOM', 'S', 'bin', 42),
    at('pipe', 37, 57, 0),
    W('LAUNDRY_ROOM', 'E', 'clock', 57.5, { lift: 2.4 }),
  ],

  // ---------------------------------------------------------------- Zone E — Restricted
  EQUIPMENT_STORAGE: [
    W('EQUIPMENT_STORAGE', 'W', 'shelf', 39.2),
    W('EQUIPMENT_STORAGE', 'W', 'shelf', 41),
    W('EQUIPMENT_STORAGE', 'W', 'shelf', 42.8),
    W('EQUIPMENT_STORAGE', 'W', 'shelf', 44.6),
    W('EQUIPMENT_STORAGE', 'W', 'shelf', 46.4),
    W('EQUIPMENT_STORAGE', 'W', 'shelf', 48.2),
    W('EQUIPMENT_STORAGE', 'W', 'shelf', 50),
    W('EQUIPMENT_STORAGE', 'W', 'shelf', 51.8),
    W('EQUIPMENT_STORAGE', 'E', 'boxes', 40),
    W('EQUIPMENT_STORAGE', 'E', 'boxes', 51),
    at('cart', 68, 50, 0, { variant: 1 }),
    at('wheelchair', 69.4, 41.8, 0, { skew: 30, variant: 1 }),
    at('pipe', 68, 46, 90, { variant: 0 }),
    W('EQUIPMENT_STORAGE', 'S', 'bin', 70),
  ],
  ABANDONED_TREATMENT: [
    at('gurney', 65, 26, 90, { variant: 1 }),
    at('ivStand', 63.3, 24.8),
    at('ivStand', 66.8, 27.2),
    W('ABANDONED_TREATMENT', 'W', 'cabinet', 24, { variant: 1 }),
    W('ABANDONED_TREATMENT', 'W', 'bed', 29, { variant: 1 }),
    W('ABANDONED_TREATMENT', 'E', 'boxes', 22),
    W('ABANDONED_TREATMENT', 'S', 'shelf', 62),
    at('curtain', 65, 23.5, 0, { variant: 1 }),
    at('monitor', 67.8, 29, 100),
    W('ABANDONED_TREATMENT', 'N', 'clock', 64, { lift: 2.4 }),
  ],
  RESTRICTED_WARD: [
    W('RESTRICTED_WARD', 'E', 'bed', 17.5, { variant: 1 }),
    W('RESTRICTED_WARD', 'E', 'bed', 20.3),
    W('RESTRICTED_WARD', 'E', 'bed', 23.1),
    W('RESTRICTED_WARD', 'E', 'bed', 25.9, { variant: 1 }),
    W('RESTRICTED_WARD', 'W', 'bed', 17.5),
    W('RESTRICTED_WARD', 'W', 'bed', 20.3, { variant: 1 }),
    W('RESTRICTED_WARD', 'W', 'bed', 23.1),
    at('wheelchair', 90, 26, 0, { skew: 180, variant: 1 }),
    at('ivStand', 93, 19),
    at('ivStand', 82.9, 21.7),
    W('RESTRICTED_WARD', 'N', 'clock', 94, { lift: 2.4 }),
  ],
  MORGUE: [
    W('MORGUE', 'N', 'coldDrawers', 82),
    W('MORGUE', 'N', 'coldDrawers', 85.2),
    W('MORGUE', 'N', 'coldDrawers', 88.4),
    W('MORGUE', 'W', 'coldDrawers', 56),
    W('MORGUE', 'E', 'coldDrawers', 56),
    at('gurney', 80.2, 53, 0, { variant: 1 }),
    at('gurney', 91, 54, 0),
    at('pipe', 87, 57, 0),
    W('MORGUE', 'S', 'bin', 79.5),
  ],
  AUTOPSY_ROOM: [
    at('autopsyTable', 78.5, 40.5, 0),
    at('autopsyTable', 83.5, 40.5, 0),
    at('operatingLamp', 78.5, 40.1, 0),
    at('operatingLamp', 83.5, 40.1, 0),
    W('AUTOPSY_ROOM', 'N', 'cabinet', 76),
    W('AUTOPSY_ROOM', 'N', 'cabinet', 79),
    at('monitor', 81, 43.5, 180),
    W('AUTOPSY_ROOM', 'W', 'shelf', 40),
    W('AUTOPSY_ROOM', 'E', 'gurney', 36.5, { variant: 1 }),
    W('AUTOPSY_ROOM', 'E', 'clock', 41, { lift: 2.4 }),
    W('AUTOPSY_ROOM', 'S', 'bin', 86),
  ],
  COLD_STORAGE: [
    W('COLD_STORAGE', 'W', 'coldDrawers', 41),
    W('COLD_STORAGE', 'W', 'coldDrawers', 43.8),
    W('COLD_STORAGE', 'E', 'coldDrawers', 41),
    W('COLD_STORAGE', 'E', 'coldDrawers', 43.8),
    at('gurney', 93.25, 42.4, 0, { variant: 1 }),
    at('pipe', 93.25, 39, 0),
    W('COLD_STORAGE', 'W', 'bin', 46.8),
  ],
  MAINTENANCE_ROOM: [
    W('MAINTENANCE_ROOM', 'E', 'shelf', 21.2),
    W('MAINTENANCE_ROOM', 'E', 'shelf', 22.8),
    W('MAINTENANCE_ROOM', 'E', 'shelf', 24.4),
    W('MAINTENANCE_ROOM', 'E', 'shelf', 26),
    W('MAINTENANCE_ROOM', 'S', 'shelf', 74.2),
    W('MAINTENANCE_ROOM', 'W', 'cabinet', 25, { variant: 1 }),
    at('cart', 74.4, 23.4, 0, { skew: 20 }),
    at('pipe', 74.75, 26, 0),
    at('pipe', 74.75, 23.6, 90),
    W('MAINTENANCE_ROOM', 'W', 'bin', 27),
  ],
};

/**
 * Props that stand in the corridors: none. The corridors are empty; the gurney that shoots across the main corridor is
 * an anomaly event (events/HospitalEventDefs, HE22), not a placement.
 */
export const CORRIDOR_PROPS: readonly PropPlacement[] = [];

export const ALL_PROPS: readonly PropPlacement[] = [...Object.values(PROPS_BY_ROOM).flat(), ...CORRIDOR_PROPS];
