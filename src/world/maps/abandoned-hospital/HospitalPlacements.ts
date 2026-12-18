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
  /** Anomaly target id (see HospitalAnomalies). */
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
    W('MAIN_ENTRANCE', 'N', 'exitSign', 48, { lift: 2.9 }),
  ],
  VISITOR_WAITING: [
    W('VISITOR_WAITING', 'S', 'benchRow', 3.5),
    W('VISITOR_WAITING', 'S', 'benchRow', 6.5),
    W('VISITOR_WAITING', 'S', 'benchRow', 9.5),
    at('desk', 12, 3.6, 0),
    at('wheelchair', 1.4, 11.5, 0, { skew: -35, variant: 1 }),
    at('ivStand', 2, 9),
    W('VISITOR_WAITING', 'W', 'bin', 5),
    W('VISITOR_WAITING', 'W', 'clock', 7, { lift: 2.4 }),
  ],
  RECEPTION: [
    at('counter', 21, 3, 0),
    at('computer', 20.4, 3, 180, { lift: 1.06 }),
    at('phone', 22.1, 3.1, 0, { lift: 1.06 }),
    at('officeChair', 21, 1.6, 0, { variant: 1, target: 'T-CHAIR-RECEPTION' }),
    W('RECEPTION', 'W', 'filingCabinet', 11),
    W('RECEPTION', 'N', 'clock', 31, { lift: 2.4 }),
    W('RECEPTION', 'E', 'exitSign', 7, { lift: 2.9 }),
    W('RECEPTION', 'E', 'boxes', 2),
    W('RECEPTION', 'N', 'bin', 19),
  ],
  MAIN_LOBBY: [
    W('MAIN_LOBBY', 'N', 'benchRow', 42),
    W('MAIN_LOBBY', 'N', 'benchRow', 47),
    W('MAIN_LOBBY', 'N', 'benchRow', 52),
    W('MAIN_LOBBY', 'S', 'benchRow', 38),
    W('MAIN_LOBBY', 'S', 'benchRow', 42.5),
    at('wheelchair', 40, 9, 0, { skew: 20, target: 'T-WHEELCHAIR-LOBBY' }),
    at('ivStand', 41.2, 9.4, 0, { target: 'T-IVSTAND-LOBBY' }),
    at('gurney', 68.8, 11.3, 0),
    W('MAIN_LOBBY', 'E', 'boxes', 2),
    at('desk', 52, 10.5, 0),
    W('MAIN_LOBBY', 'N', 'bin', 65),
    W('MAIN_LOBBY', 'N', 'clock', 66, { lift: 2.4 }),
    W('MAIN_LOBBY', 'N', 'exitSign', 60, { lift: 2.9 }),
  ],
  SECURITY: [
    W('SECURITY', 'N', 'desk', 81.5),
    at('computer', 80.9, 13.45, 180, { lift: 0.8 }),
    at('computer', 82.1, 13.45, 180, { lift: 0.8, variant: 1 }),
    at('officeChair', 81.5, 12.1, 0),
    W('SECURITY', 'E', 'lockerRow', 4),
    W('SECURITY', 'W', 'filingCabinet', 2),
    W('SECURITY', 'N', 'clock', 72.5, { lift: 2.4 }),
    at('monitor', 73, 12.8, 180),
    W('SECURITY', 'S', 'bin', 80),
  ],

  // ---------------------------------------------------------------- Zone B — Patient
  PATIENT_WARD_A: [
    W('PATIENT_WARD_A', 'W', 'bed', 20.2),
    W('PATIENT_WARD_A', 'W', 'bed', 23),
    W('PATIENT_WARD_A', 'W', 'bed', 25.8, { variant: 1 }),
    W('PATIENT_WARD_A', 'W', 'bed', 28.6),
    W('PATIENT_WARD_A', 'W', 'bed', 31.2),
    W('PATIENT_WARD_A', 'E', 'bed', 20.2),
    W('PATIENT_WARD_A', 'E', 'bed', 22.7, { variant: 1 }),
    W('PATIENT_WARD_A', 'E', 'bed', 28.4),
    W('PATIENT_WARD_A', 'E', 'bed', 30.9),
    at('ivStand', 2.9, 24.4),
    at('ivStand', 2.9, 27.2),
    at('curtain', 3.4, 24.4, 90),
    at('wheelchair', 13, 21.5, 0, { skew: 200, target: 'T-WHEELCHAIR-WARDA' }),
    W('PATIENT_WARD_A', 'S', 'cabinet', 14),
    W('PATIENT_WARD_A', 'N', 'clock', 15, { lift: 2.4 }),
    W('PATIENT_WARD_A', 'E', 'exitSign', 25, { lift: 2.9 }),
    W('PATIENT_WARD_A', 'N', 'bin', 3),
  ],
  NURSE_STATION: [
    W('NURSE_STATION', 'N', 'counter', 20.9),
    at('computer', 20.3, 31.3, 180, { lift: 1.06 }),
    at('phone', 21.8, 31.3, 0, { lift: 1.06 }),
    at('officeChair', 21, 29.9, 0),
    W('NURSE_STATION', 'S', 'filingCabinet', 20.4),
    W('NURSE_STATION', 'S', 'cabinet', 27.6, { target: 'T-CABINET-NURSE' }),
    W('NURSE_STATION', 'E', 'clock', 29.5, { lift: 2.4 }),
    W('NURSE_STATION', 'W', 'bin', 29),
  ],
  PATIENT_WARD_B: [
    W('PATIENT_WARD_B', 'E', 'bed', 20.2),
    W('PATIENT_WARD_B', 'E', 'bed', 23),
    W('PATIENT_WARD_B', 'E', 'bed', 25.8),
    W('PATIENT_WARD_B', 'E', 'bed', 28.6, { variant: 1 }),
    W('PATIENT_WARD_B', 'E', 'bed', 31.2),
    W('PATIENT_WARD_B', 'W', 'bed', 20.2),
    W('PATIENT_WARD_B', 'W', 'bed', 22.7),
    W('PATIENT_WARD_B', 'W', 'bed', 28.4),
    W('PATIENT_WARD_B', 'W', 'bed', 30.9, { variant: 1 }),
    at('gurney', 35.5, 26, 90, { target: 'T-GURNEY-WARDB' }),
    at('wheelchair', 43, 25, 0, { skew: 100, variant: 1, target: 'T-WHEELCHAIR-WARDB' }),
    at('ivStand', 44.8, 22),
    at('ivStand', 33.0, 29.5),
    W('PATIENT_WARD_B', 'S', 'cabinet', 34),
    W('PATIENT_WARD_B', 'N', 'boxes', 44),
    W('PATIENT_WARD_B', 'N', 'clock', 34, { lift: 2.4 }),
  ],
  PATIENT_ROOM_01: [
    W('PATIENT_ROOM_01', 'W', 'bed', 24),
    W('PATIENT_ROOM_01', 'W', 'cabinet', 28.5),
    W('PATIENT_ROOM_01', 'E', 'mirror', 25, { lift: 1.5 }),
    at('officeChair', 55.4, 24.8, 0, { skew: 200, variant: 1 }),
    at('ivStand', 50.7, 22.6),
    W('PATIENT_ROOM_01', 'S', 'boxes', 57),
    W('PATIENT_ROOM_01', 'N', 'clock', 57, { lift: 2.4 }),
  ],
  PATIENT_ROOM_02: [
    W('PATIENT_ROOM_02', 'E', 'bed', 21, { target: 'T-BED-ROOM02' }),
    at('wheelchair', 62, 27, 0, { skew: 70, variant: 1 }),
    at('curtain', 66.3, 27, 90),
    W('PATIENT_ROOM_02', 'W', 'cabinet', 29),
    W('PATIENT_ROOM_02', 'W', 'bin', 21),
    W('PATIENT_ROOM_02', 'S', 'clock', 68, { lift: 2.4 }),
  ],
  PATIENT_ROOM_03: [
    W('PATIENT_ROOM_03', 'W', 'bed', 21),
    W('PATIENT_ROOM_03', 'W', 'bed', 27, { variant: 1 }),
    W('PATIENT_ROOM_03', 'E', 'boxes', 29),
    at('ivStand', 72.8, 24),
    W('PATIENT_ROOM_03', 'N', 'cabinet', 79),
    W('PATIENT_ROOM_03', 'N', 'clock', 72, { lift: 2.4 }),
  ],
  ISOLATION_ROOM: [
    at('bed', 88.5, 25, 0, { variant: 1 }),
    at('ivStand', 87, 25.5),
    at('ivStand', 90, 24.5),
    at('monitor', 86.3, 27, 90),
    at('curtain', 85.5, 25, 90, { target: 'T-CURTAIN-ISO' }),
    at('curtain', 91.5, 25, 90),
    at('wheelchair', 93.5, 30, 0, { skew: 225, target: 'T-WHEELCHAIR-ISO' }),
    W('ISOLATION_ROOM', 'W', 'bin', 31),
    W('ISOLATION_ROOM', 'E', 'cabinet', 21),
  ],

  // ---------------------------------------------------------------- Zone C — Medical
  EMERGENCY_ROOM: [
    W('EMERGENCY_ROOM', 'W', 'gurney', 38.9),
    W('EMERGENCY_ROOM', 'W', 'gurney', 41.2, { variant: 1, target: 'T-GURNEY-ER' }),
    W('EMERGENCY_ROOM', 'W', 'gurney', 43.5),
    W('EMERGENCY_ROOM', 'W', 'gurney', 45.8),
    W('EMERGENCY_ROOM', 'E', 'cabinet', 39),
    W('EMERGENCY_ROOM', 'E', 'cabinet', 43),
    W('EMERGENCY_ROOM', 'E', 'cabinet', 47),
    at('monitor', 10.3, 41, 90),
    at('wheelchair', 5, 44, 0),
    at('ivStand', 2.9, 40),
    W('EMERGENCY_ROOM', 'E', 'clock', 45, { lift: 2.4 }),
    W('EMERGENCY_ROOM', 'N', 'exitSign', 6, { lift: 2.9 }),
  ],
  OPERATING_ROOM: [
    at('operatingTable', 18, 43, 0),
    at('operatingLamp', 18, 42.6, 0, { target: 'T-LAMP-OR' }),
    at('monitor', 20.8, 43.5, 90),
    at('monitor', 15.2, 43.5, -90),
    W('OPERATING_ROOM', 'W', 'cabinet', 39),
    W('OPERATING_ROOM', 'W', 'cabinet', 46),
    W('OPERATING_ROOM', 'E', 'shelf', 43),
    at('cart', 21.6, 38.6, 0),
    W('OPERATING_ROOM', 'N', 'clock', 22, { lift: 2.4 }),
    W('OPERATING_ROOM', 'E', 'bin', 47),
  ],
  EXAMINATION_ROOM: [
    at('gurney', 26.6, 43, 0),
    W('EXAMINATION_ROOM', 'N', 'desk', 26.2),
    at('computer', 26.2, 49.45, 180, { lift: 0.8 }),
    at('officeChair', 26.2, 48.3, 0),
    W('EXAMINATION_ROOM', 'E', 'cabinet', 38.8),
    W('EXAMINATION_ROOM', 'E', 'cabinet', 45.8),
    at('monitor', 33.5, 40, 180),
    at('ivStand', 28.0, 46),
    W('EXAMINATION_ROOM', 'S', 'clock', 33, { lift: 2.4 }),
    W('EXAMINATION_ROOM', 'S', 'bin', 25.5),
  ],
  XRAY_ROOM: [
    at('xray', 44.2, 43.5, 0),
    at('gurney', 39.5, 43.5, 0),
    W('XRAY_ROOM', 'S', 'desk', 46),
    at('computer', 46, 36.6, 0, { lift: 0.8 }),
    at('officeChair', 46, 38.1, 180),
    W('XRAY_ROOM', 'W', 'cabinet', 39),
    W('XRAY_ROOM', 'E', 'shelf', 46.5),
    W('XRAY_ROOM', 'N', 'clock', 38, { lift: 2.4 }),
  ],
  PHARMACY: [
    W('PHARMACY', 'W', 'shelf', 38.4),
    W('PHARMACY', 'W', 'shelf', 40.2),
    W('PHARMACY', 'W', 'shelf', 42),
    W('PHARMACY', 'W', 'shelf', 43.8),
    W('PHARMACY', 'W', 'shelf', 45.6),
    W('PHARMACY', 'W', 'shelf', 47.4),
    W('PHARMACY', 'E', 'counter', 43),
    W('PHARMACY', 'S', 'boxes', 57.8),
    W('PHARMACY', 'S', 'bin', 49),
    W('PHARMACY', 'N', 'clock', 58, { lift: 2.4 }),
  ],
  MEDICAL_STORAGE: [
    W('MEDICAL_STORAGE', 'W', 'shelf', 38.5),
    W('MEDICAL_STORAGE', 'W', 'shelf', 41.5),
    W('MEDICAL_STORAGE', 'W', 'shelf', 44.5),
    W('MEDICAL_STORAGE', 'W', 'shelf', 47.5),
    W('MEDICAL_STORAGE', 'N', 'shelf', 62),
    W('MEDICAL_STORAGE', 'N', 'shelf', 70),
    W('MEDICAL_STORAGE', 'S', 'boxes', 62.5, { target: 'T-BOXES-MEDSTORE' }),
    W('MEDICAL_STORAGE', 'S', 'lockerRow', 70),
    at('cart', 66, 43, 90, { variant: 1 }),
  ],

  // ---------------------------------------------------------------- Zone E — Restricted (middle band)
  EQUIPMENT_STORAGE: [
    W('EQUIPMENT_STORAGE', 'E', 'shelf', 38.2),
    W('EQUIPMENT_STORAGE', 'E', 'shelf', 40),
    W('EQUIPMENT_STORAGE', 'E', 'shelf', 41.8),
    W('EQUIPMENT_STORAGE', 'E', 'shelf', 43.6),
    W('EQUIPMENT_STORAGE', 'E', 'shelf', 45.4),
    W('EQUIPMENT_STORAGE', 'E', 'shelf', 47.2),
    W('EQUIPMENT_STORAGE', 'W', 'boxes', 38.5),
    W('EQUIPMENT_STORAGE', 'W', 'boxes', 47.5),
    at('cart', 76, 43, 0, { variant: 1 }),
    at('wheelchair', 74.4, 46.5, 0, { skew: 30, variant: 1 }),
    at('pipe', 76, 43, 90, { variant: 0 }),
    W('EQUIPMENT_STORAGE', 'S', 'bin', 78.5),
  ],
  ABANDONED_TREATMENT: [
    at('gurney', 84, 43, 90, { variant: 1 }),
    at('ivStand', 82.3, 41.8),
    at('ivStand', 85.8, 44.2),
    W('ABANDONED_TREATMENT', 'W', 'cabinet', 40, { variant: 1 }),
    W('ABANDONED_TREATMENT', 'E', 'boxes', 47),
    at('curtain', 84, 40.5, 0, { variant: 1 }),
    at('monitor', 86.6, 46, 100),
    W('ABANDONED_TREATMENT', 'N', 'clock', 86.7, { lift: 2.4 }),
  ],
  RESTRICTED_WARD: [
    W('RESTRICTED_WARD', 'E', 'bed', 38.4, { variant: 1 }),
    W('RESTRICTED_WARD', 'E', 'bed', 41.2),
    W('RESTRICTED_WARD', 'E', 'bed', 44),
    W('RESTRICTED_WARD', 'E', 'bed', 46.8, { variant: 1 }),
    W('RESTRICTED_WARD', 'W', 'bed', 39.8),
    W('RESTRICTED_WARD', 'W', 'bed', 42.6, { variant: 1 }),
    W('RESTRICTED_WARD', 'W', 'bed', 45.4),
    at('wheelchair', 91, 47.4, 0, { skew: 180, variant: 1 }),
    at('ivStand', 93.0, 40),
    at('ivStand', 90.8, 43.8),
    W('RESTRICTED_WARD', 'N', 'clock', 95, { lift: 2.4 }),
  ],

  // ---------------------------------------------------------------- Zone D — Staff
  DOCTOR_OFFICE: [
    at('desk', 6.2, 61.5, 0),
    at('computer', 6, 61.6, 180, { lift: 0.8 }),
    at('phone', 7.1, 61.5, 0, { lift: 0.8 }),
    at('officeChair', 6.2, 60.4, 0),
    W('DOCTOR_OFFICE', 'E', 'filingCabinet', 57.5),
    W('DOCTOR_OFFICE', 'E', 'filingCabinet', 64.5),
    W('DOCTOR_OFFICE', 'N', 'shelf', 6),
    W('DOCTOR_OFFICE', 'W', 'mirror', 60, { lift: 1.5 }),
    W('DOCTOR_OFFICE', 'N', 'clock', 10, { lift: 2.4 }),
    W('DOCTOR_OFFICE', 'W', 'boxes', 64),
    W('DOCTOR_OFFICE', 'S', 'bin', 10),
  ],
  STAFF_ROOM: [
    at('desk', 17.5, 61, 0),
    at('desk', 20.5, 61, 0),
    at('officeChair', 17.5, 59.9, 0),
    at('officeChair', 20.5, 59.9, 0, { variant: 1 }),
    at('officeChair', 17.5, 62.1, 180),
    at('officeChair', 20.5, 62.1, 180),
    W('STAFF_ROOM', 'N', 'cabinet', 14.5),
    W('STAFF_ROOM', 'N', 'cabinet', 22),
    W('STAFF_ROOM', 'W', 'boxes', 64),
    W('STAFF_ROOM', 'N', 'clock', 18, { lift: 2.4 }),
    W('STAFF_ROOM', 'S', 'bin', 22),
  ],
  STAFF_LOCKER_ROOM: [
    W('STAFF_LOCKER_ROOM', 'N', 'lockerRow', 26.5),
    W('STAFF_LOCKER_ROOM', 'N', 'lockerRow', 28.4),
    W('STAFF_LOCKER_ROOM', 'N', 'lockerRow', 30.3),
    W('STAFF_LOCKER_ROOM', 'N', 'lockerRow', 32.2),
    W('STAFF_LOCKER_ROOM', 'W', 'lockerRow', 59),
    at('benchRow', 30, 59.5, 0),
    at('benchRow', 30, 62, 0),
    W('STAFF_LOCKER_ROOM', 'E', 'mirror', 60, { lift: 1.5 }),
    W('STAFF_LOCKER_ROOM', 'S', 'bin', 33),
  ],
  MEDICAL_RECORDS: [
    at('shelf', 38.4, 58.8, 0),
    at('shelf', 39.7, 58.8, 0),
    at('shelf', 44.4, 58.8, 0),
    at('shelf', 45.7, 58.8, 0),
    at('shelf', 38.4, 60.8, 0),
    at('shelf', 39.7, 60.8, 0),
    at('shelf', 44.4, 60.8, 0),
    at('shelf', 45.7, 60.8, 0),
    at('shelf', 38.4, 62.8, 0),
    at('shelf', 39.7, 62.8, 0),
    at('shelf', 44.4, 62.8, 0),
    at('shelf', 45.7, 62.8, 0),
    W('MEDICAL_RECORDS', 'N', 'desk', 42),
    at('computer', 42, 65.4, 180, { lift: 0.8, variant: 1 }),
    at('officeChair', 42, 64.2, 0),
    W('MEDICAL_RECORDS', 'W', 'boxes', 56),
    W('MEDICAL_RECORDS', 'E', 'clock', 64, { lift: 2.4 }),
  ],
  LAUNDRY_ROOM: [
    W('LAUNDRY_ROOM', 'N', 'laundryMachine', 49.5),
    W('LAUNDRY_ROOM', 'N', 'laundryMachine', 50.4),
    W('LAUNDRY_ROOM', 'N', 'laundryMachine', 51.3),
    W('LAUNDRY_ROOM', 'N', 'laundryMachine', 52.2),
    at('cart', 57, 58, 0, { variant: 1 }),
    at('cart', 57, 60.5, 0, { target: 'T-CART-LAUNDRY' }),
    W('LAUNDRY_ROOM', 'E', 'boxes', 64),
    W('LAUNDRY_ROOM', 'S', 'bin', 58),
    at('pipe', 54, 62, 0),
    W('LAUNDRY_ROOM', 'E', 'clock', 61, { lift: 2.4 }),
  ],

  // ---------------------------------------------------------------- Zone E — Restricted (north band)
  MORGUE: [
    W('MORGUE', 'N', 'coldDrawers', 65),
    W('MORGUE', 'W', 'coldDrawers', 60),
    W('MORGUE', 'E', 'coldDrawers', 60),
    at('gurney', 62.5, 57.5, 0, { variant: 1 }),
    at('gurney', 67.5, 57.5, 0, { target: 'T-GURNEY-MORGUE' }),
    at('pipe', 65, 63, 0),
    W('MORGUE', 'S', 'bin', 68.5),
  ],
  AUTOPSY_ROOM: [
    at('autopsyTable', 73.5, 60, 0),
    at('autopsyTable', 77, 60, 0),
    at('operatingLamp', 73.5, 59.6, 0),
    at('operatingLamp', 77, 59.6, 0),
    W('AUTOPSY_ROOM', 'N', 'cabinet', 71.5),
    W('AUTOPSY_ROOM', 'N', 'cabinet', 78.5),
    at('monitor', 75.2, 63, 180),
    W('AUTOPSY_ROOM', 'W', 'shelf', 60),
    W('AUTOPSY_ROOM', 'E', 'clock', 61, { lift: 2.4 }),
    W('AUTOPSY_ROOM', 'S', 'bin', 78),
  ],
  COLD_STORAGE: [
    W('COLD_STORAGE', 'N', 'coldDrawers', 84),
    W('COLD_STORAGE', 'W', 'coldDrawers', 60),
    W('COLD_STORAGE', 'E', 'coldDrawers', 60),
    at('gurney', 84, 59, 0, { variant: 1 }),
    at('pipe', 84, 63.5, 0),
    W('COLD_STORAGE', 'S', 'bin', 87),
  ],
  MAINTENANCE_ROOM: [
    W('MAINTENANCE_ROOM', 'E', 'shelf', 57.5),
    W('MAINTENANCE_ROOM', 'E', 'shelf', 59),
    W('MAINTENANCE_ROOM', 'E', 'shelf', 60.5),
    W('MAINTENANCE_ROOM', 'E', 'shelf', 62),
    W('MAINTENANCE_ROOM', 'N', 'shelf', 90),
    W('MAINTENANCE_ROOM', 'W', 'cabinet', 60, { variant: 1 }),
    at('cart', 91, 63, 0, { skew: 20 }),
    at('pipe', 92, 60, 0),
    at('pipe', 92, 63.5, 90),
    W('MAINTENANCE_ROOM', 'S', 'bin', 89.5),
  ],
};

/** Props that stand in the corridors. They are absent until an anomaly adds them (the corridors are empty normally). */
export const CORRIDOR_PROPS: readonly PropPlacement[] = [
  at('wheelchair', 47, 16, 0, { target: 'T-X-WHEELCHAIR-MC1', hidden: true }),
  at('gurney', 16, 16, 90, { target: 'T-X-GURNEY-MC1', hidden: true }),
  at('ivStand', 70, 16.2, 0, { target: 'T-X-IVSTAND-MC1', hidden: true }),
  at('wheelchair', 13, 34, 0, { skew: 40, target: 'T-X-WHEELCHAIR-SC1', hidden: true }),
  at('gurney', 48, 52, 90, { target: 'T-X-GURNEY-SC2', hidden: true }),
];

export const ALL_PROPS: readonly PropPlacement[] = [...Object.values(PROPS_BY_ROOM).flat(), ...CORRIDOR_PROPS];
