import type { FaceContent } from '../../props/FaceContent';
import type { PropParams, PropTypeId } from '../../props/PropTypes';
import type { AreaId } from './StationLayout';

/*
 * Prop placements for MAP_001 as plain data. This file imports nothing from Three.js at run time,
 * so the multiplayer server can read the normal state of every prop (it builds the anomaly
 * patches it sends to the clients from it).
 */

export type Facing = 'N' | 'S' | 'E' | 'W';

export interface PropPlacement {
  /** Stable ID (anomaly target ID). */
  id: string;
  type: PropTypeId;
  area: AreaId;
  x: number;
  z: number;
  /** Height of the prop's bottom above the floor (default 0). */
  y?: number;
  facing?: Facing;
  /** Overrides `facing` with an exact yaw in radians. */
  yaw?: number;
  params?: PropParams;
  /** Starts hidden (and without collider): the normal state of anomaly-only props. */
  startHidden?: boolean;
  /** One entry per face defined by the prop type, in order. */
  content?: readonly FaceContent[];
}

const STATION = 'ASHFORD CENTRAL';
const NAVY = '#20303a';
const GREEN_SIGN = '#1f3a2c';
const PALE = '#e8e6da';

const sign = (lines: string[], bg = NAVY, fg = PALE, arrow?: 'left' | 'right' | 'up' | 'down'): FaceContent => ({
  kind: 'sign',
  lines,
  bg,
  fg,
  ...(arrow ? { arrow } : {}),
});
const exit = (lines: string[], arrow?: 'left' | 'right' | 'up' | 'down'): FaceContent => sign(lines, '#0f5a2c', '#ffffff', arrow);
const ticketScreen: FaceContent = { kind: 'screen', lines: ['TICKETS', 'TOUCH TO START'], tone: 'blue' };

/**
 * Prop placements for MAP_001 (world coordinates, metres). Wall-mounted props
 * sit against the inner wall face (wall centre line +/- 0.15 m).
 */
export const PROP_PLACEMENTS: readonly PropPlacement[] = [
  // A — Entrance
  { id: 'STATION_TURNSTILE_ENTRANCE_01', type: 'turnstile', area: 'A', x: -1.2, z: 6.3, facing: 'S' },
  { id: 'STATION_TURNSTILE_ENTRANCE_02', type: 'turnstile', area: 'A', x: 1.2, z: 6.3, facing: 'S' },
  { id: 'STATION_GATE_ENTRANCE_01', type: 'securityGate', area: 'A', x: -2.2, z: 6.3, facing: 'S' },
  { id: 'STATION_GATE_ENTRANCE_02', type: 'securityGate', area: 'A', x: 2.2, z: 6.3, facing: 'S' },
  { id: 'STATION_SIGN_ENTRANCE_01', type: 'directionSign', area: 'A', x: 0, z: 5.19, y: 2.75, facing: 'S', content: [sign([STATION], GREEN_SIGN)], params: {} },
  { id: 'STATION_CAMERA_ENTRANCE_01', type: 'securityCamera', area: 'A', x: 2.7, z: 5.3, y: 3.3, yaw: -Math.PI / 4 },
  { id: 'STATION_TRASHBIN_ENTRANCE_01', type: 'trashBin', area: 'A', x: -2.5, z: 9.5 },
  // B — Main Hall
  { id: 'STATION_CLOCK_MAIN', type: 'wallClock', area: 'B', x: 4.75, z: -4.82, y: 2.9, facing: 'S', content: [{ kind: 'clock', hour: 12, minute: 0 }] },
  { id: 'STATION_SIGN_INFO_01', type: 'infoBoard', area: 'B', x: -5.82, z: 2.5, y: 1.2, facing: 'E', content: [sign(['STATION INFORMATION', 'LINE 1  -  PLATFORM 1', 'TICKETS  -  WAITING  -  RESTROOM'])] },
  { id: 'STATION_SIGN_DIRECTION_HALL_01', type: 'directionSign', area: 'B', x: 5.82, z: -3.5, y: 2.6, facing: 'W', content: [sign(['WAITING AREA', 'PLATFORM 1'], GREEN_SIGN, PALE, 'right')] },
  { id: 'STATION_SIGN_DIRECTION_HALL_02', type: 'directionSign', area: 'B', x: -5.82, z: -1, y: 2.6, facing: 'E', content: [sign(['MAINTENANCE', 'STAFF ONLY'], '#5a4a1c', '#fff2c0')] },
  { id: 'STATION_SIGN_DIRECTION_HALL_03', type: 'directionSign', area: 'B', x: 0, z: 4.81, y: 2.6, facing: 'N', content: [sign(['STATION ENTRANCE'])] },
  { id: 'STATION_SIGN_DIRECTION_HALL_04', type: 'directionSign', area: 'B', x: -5.82, z: -9.1, y: 1.8, facing: 'E', content: [sign(['RESTROOM'])] },
  { id: 'STATION_TICKET_MACHINE_01', type: 'ticketMachine', area: 'B', x: -4.5, z: 4.55, facing: 'N', content: [ticketScreen] },
  { id: 'STATION_TICKET_MACHINE_02', type: 'ticketMachine', area: 'B', x: 4.5, z: 4.55, facing: 'N', content: [ticketScreen] },
  { id: 'STATION_TICKET_MACHINE_03', type: 'ticketMachine', area: 'B', x: 5.55, z: 3.2, facing: 'W', content: [ticketScreen] },
  { id: 'STATION_PILLAR_HALL_01', type: 'pillar', area: 'B', x: -3.2, z: -2.0 },
  { id: 'STATION_PILLAR_HALL_02', type: 'pillar', area: 'B', x: 3.2, z: -2.0 },
  { id: 'STATION_PILLAR_HALL_03', type: 'pillar', area: 'B', x: -3.2, z: 2.5 },
  { id: 'STATION_PILLAR_HALL_04', type: 'pillar', area: 'B', x: 3.2, z: 2.5 },
  { id: 'STATION_TRASHBIN_HALL_01', type: 'trashBin', area: 'B', x: 5.5, z: 4.5 },
  { id: 'STATION_TRASHBIN_HALL_02', type: 'trashBin', area: 'B', x: -5.5, z: 4.5 },
  // C — Ticket Office
  { id: 'STATION_COUNTER_OFFICE_01', type: 'counter', area: 'C', x: -1, z: -5.45, facing: 'S' },
  { id: 'STATION_TICKET_PRINTER_01', type: 'ticketPrinter', area: 'C', x: -1.5, z: -5.5, y: 0.9, facing: 'S' },
  { id: 'STATION_DOCUMENTS_OFFICE_01', type: 'documents', area: 'C', x: 0.1, z: -5.5, y: 0.9, yaw: 0.2 },
  { id: 'STATION_DOCUMENTS_OFFICE_02', type: 'documents', area: 'C', x: -2.3, z: -5.55, y: 0.9, yaw: -0.15 },
  { id: 'STATION_CHAIR_OFFICE_01', type: 'officeChair', area: 'C', x: -1, z: -6.4, facing: 'S' },
  { id: 'STATION_CABINET_OFFICE_01', type: 'storageCabinet', area: 'C', x: -2.6, z: -8.62, facing: 'S' },
  { id: 'STATION_CABINET_OFFICE_02', type: 'storageCabinet', area: 'C', x: -1.4, z: -8.62, facing: 'S' },
  { id: 'STATION_CABINET_OFFICE_03', type: 'storageCabinet', area: 'C', x: 2.6, z: -8.62, facing: 'S' },
  { id: 'STATION_PRICE_BOARD_01', type: 'priceBoard', area: 'C', x: 3.32, z: -7, y: 1.5, facing: 'W', content: [{ kind: 'priceBoard', rows: [['SINGLE', '2.50'], ['RETURN', '4.50'], ['DAY PASS', '6.00']] }] },
  // D — Waiting Area
  { id: 'STATION_BENCH_WAITING_01', type: 'bench', area: 'D', x: 7.8, z: -7.5, facing: 'S' },
  { id: 'STATION_BENCH_WAITING_02', type: 'bench', area: 'D', x: 10.0, z: -7.5, facing: 'S' },
  { id: 'STATION_BENCH_WAITING_03', type: 'bench', area: 'D', x: 12.2, z: -7.5, facing: 'S' },
  { id: 'STATION_BENCH_WAITING_04', type: 'bench', area: 'D', x: 9.0, z: -2.4, facing: 'N' },
  { id: 'STATION_BENCH_WAITING_05', type: 'bench', area: 'D', x: 11.5, z: -2.4, facing: 'N' },
  { id: 'STATION_TRASHBIN_WAITING_01', type: 'trashBin', area: 'D', x: 13.5, z: -7.3 },
  { id: 'STATION_TRASHBIN_WAITING_02', type: 'trashBin', area: 'D', x: 13.5, z: -2.5 },
  { id: 'STATION_POSTER_WAITING_01', type: 'poster', area: 'D', x: 8.0, z: -7.83, y: 1.4, facing: 'S', content: [{ kind: 'poster', variant: 0 }] },
  { id: 'STATION_POSTER_WAITING_02', type: 'poster', area: 'D', x: 10.0, z: -7.83, y: 1.4, facing: 'S', content: [{ kind: 'poster', variant: 1 }] },
  { id: 'STATION_POSTER_WAITING_03', type: 'poster', area: 'D', x: 12.0, z: -7.83, y: 1.4, facing: 'S', content: [{ kind: 'poster', variant: 2 }] },
  { id: 'STATION_SCREEN_WAITING_01', type: 'displayScreen', area: 'D', x: 8.0, z: -2.2, y: 1.9, facing: 'N', content: [{ kind: 'screen', lines: ['NEXT TRAIN', 'PLATFORM 1   04:12', 'CITY LINE'], tone: 'amber' }] },
  { id: 'STATION_SCREEN_WAITING_02', type: 'displayScreen', area: 'D', x: 12.0, z: -2.2, y: 1.9, facing: 'N', content: [{ kind: 'screen', lines: ['SERVICE STATUS', 'ALL LINES RUNNING'], tone: 'green' }] },
  { id: 'STATION_SIGN_PLATFORM_DIRECTION_01', type: 'directionSign', area: 'D', x: 13.82, z: -5, y: 2.6, facing: 'W', content: [sign(['PLATFORM 1'], GREEN_SIGN)] },
  // E — Restroom
  { id: 'STATION_STALL_RESTROOM_01', type: 'toiletStall', area: 'E', x: -11.0, z: -9.1, facing: 'S' },
  { id: 'STATION_STALL_RESTROOM_02', type: 'toiletStall', area: 'E', x: -10.0, z: -9.1, facing: 'S' },
  { id: 'STATION_STALL_RESTROOM_03', type: 'toiletStall', area: 'E', x: -9.0, z: -9.1, facing: 'S' },
  { id: 'STATION_SINK_RESTROOM_01', type: 'sink', area: 'E', x: -11.6, z: -6.3, facing: 'E' },
  { id: 'STATION_SINK_RESTROOM_02', type: 'sink', area: 'E', x: -11.6, z: -7.4, facing: 'E' },
  { id: 'STATION_MIRROR_RESTROOM_01', type: 'mirror', area: 'E', x: -11.83, z: -6.3, y: 1.2, facing: 'E', content: [{ kind: 'mirror', variant: 0 }] },
  { id: 'STATION_MIRROR_RESTROOM_02', type: 'mirror', area: 'E', x: -11.83, z: -7.4, y: 1.2, facing: 'E', content: [{ kind: 'mirror', variant: 0 }] },
  { id: 'STATION_DRYER_RESTROOM_01', type: 'handDryer', area: 'E', x: -6.25, z: -5.7, y: 1.2, facing: 'W' },
  // F — Maintenance Room
  { id: 'STATION_CABINET_ELECTRICAL_01', type: 'electricalCabinet', area: 'F', x: -12.6, z: -3.8, facing: 'E' },
  { id: 'STATION_CABINET_ELECTRICAL_02', type: 'electricalCabinet', area: 'F', x: -12.6, z: -2.7, facing: 'E' },
  { id: 'STATION_SHELF_MAINTENANCE_01', type: 'toolShelf', area: 'F', x: -11.5, z: 0.62, facing: 'N' },
  { id: 'STATION_SHELF_MAINTENANCE_02', type: 'toolShelf', area: 'F', x: -9.5, z: 0.62, facing: 'N' },
  { id: 'STATION_TOOL_MAINTENANCE_01', type: 'toolHammer', area: 'F', x: -11.8, z: 0.62, y: 0.92, yaw: 0.1 },
  { id: 'STATION_TOOL_MAINTENANCE_02', type: 'toolWrench', area: 'F', x: -11.1, z: 0.62, y: 0.92, yaw: -0.1 },
  { id: 'STATION_TOOL_MAINTENANCE_03', type: 'toolHammer', area: 'F', x: -9.8, z: 0.62, y: 0.92, yaw: 0.05 },
  { id: 'STATION_PIPE_MAINTENANCE_01', type: 'pipeH', area: 'F', x: -9.5, z: -4.7, y: 3.0, params: { length: 6.4 } },
  { id: 'STATION_PIPE_MAINTENANCE_02', type: 'pipeH', area: 'F', x: -9.5, z: -4.7, y: 2.7, params: { length: 6.4 } },
  { id: 'STATION_PIPE_MAINTENANCE_03', type: 'pipeV', area: 'F', x: -12.6, z: -4.7, params: { length: 3.8 } },
  { id: 'STATION_PANEL_MAINTENANCE_01', type: 'controlPanel', area: 'F', x: -8.5, z: -4.75, y: 1.0, facing: 'S' },
  { id: 'STATION_CRATE_MAINTENANCE_01', type: 'crate', area: 'F', x: -7.5, z: -4.3, yaw: 0.2 },
  { id: 'STATION_BARREL_MAINTENANCE_01', type: 'barrel', area: 'F', x: -8.4, z: -4.3 },
  { id: 'STATION_SIGN_WARNING_MAINTENANCE_01', type: 'warningSign', area: 'F', x: -10.5, z: 0.84, y: 2.2, facing: 'N', content: [{ kind: 'warning', text: 'HIGH VOLTAGE' }] },
  { id: 'STATION_SIGN_WARNING_MAINTENANCE_02', type: 'warningSign', area: 'F', x: -6.9, z: -4.83, y: 1.5, facing: 'S', content: [{ kind: 'warning', text: 'KEEP CLEAR' }] },
  // Anomaly-only and overlay props (hidden or invisible in the normal state)
  { id: 'STATION_FLOOR_HALL_MAIN', type: 'floorOverlay', area: 'B', x: 0, z: 0, y: 0.012, facing: 'S', content: [{ kind: 'floorPattern', variant: 0 }] },
  { id: 'STATION_PILLAR_PLATFORM_EXTRA_01', type: 'pillarTarget', area: 'G', x: 18.4, z: -6.0, startHidden: true },
  { id: 'STATION_FIGURE_PLATFORM_01', type: 'humanFigure', area: 'G', x: 16.2, z: -9.5, facing: 'S', startHidden: true },
  { id: 'STATION_GATE_EXIT_01', type: 'exitGate', area: 'H', x: 17, z: -15.76, facing: 'S' },
  // Door leaves: shown open (swung 90 degrees against the side wall); no collider, so routes are unchanged.
  { id: 'STATION_DOOR_A_B', type: 'doorLeaf', area: 'B', x: -1.47, z: 4.83, facing: 'N', params: { length: 2.9 } },
  { id: 'STATION_DOOR_B_C', type: 'doorLeaf', area: 'B', x: 1.28, z: -4.83, facing: 'S', params: { length: 1.4 } },
  { id: 'STATION_DOOR_B_D', type: 'doorLeaf', area: 'B', x: 5.83, z: -4.47, facing: 'W', params: { length: 1.9 } },
  { id: 'STATION_DOOR_B_F', type: 'doorLeaf', area: 'B', x: -5.83, z: -1.97, facing: 'E', params: { length: 1.9 } },
  { id: 'STATION_DOOR_E_B', type: 'doorLeaf', area: 'E', x: -6.17, z: -8.22, facing: 'W', params: { length: 1.4 } },
  { id: 'STATION_DOOR_D_G', type: 'doorLeaf', area: 'D', x: 13.83, z: -5.97, facing: 'W', params: { length: 1.9 } },
  { id: 'STATION_DOOR_G_H', type: 'doorLeaf', area: 'G', x: 16.03, z: -11.83, facing: 'S', params: { length: 1.9 } },
  // G — Train Platform
  { id: 'STATION_TRACK_PLATFORM_01', type: 'track', area: 'G', x: 21.25, z: -4, y: -1, params: { length: 16 } },
  { id: 'STATION_PILLAR_PLATFORM_01', type: 'pillar', area: 'G', x: 18.4, z: -9 },
  { id: 'STATION_PILLAR_PLATFORM_02', type: 'pillar', area: 'G', x: 18.4, z: -3 },
  { id: 'STATION_PILLAR_PLATFORM_03', type: 'pillar', area: 'G', x: 18.4, z: 3 },
  { id: 'STATION_SIGN_PLATFORM_01', type: 'hangingSign', area: 'G', x: 16.75, z: -6.5, y: 2.9, facing: 'S', params: { rod: 0.4 }, content: [sign(['PLATFORM 1', STATION]), sign(['PLATFORM 1', STATION])] },
  { id: 'STATION_SIGN_PLATFORM_02', type: 'hangingSign', area: 'G', x: 16.75, z: 0.5, y: 2.9, facing: 'S', params: { rod: 0.4 }, content: [sign(['PLATFORM 1', STATION]), sign(['PLATFORM 1', STATION])] },
  { id: 'STATION_BENCH_PLATFORM_01', type: 'bench', area: 'G', x: 14.4, z: -8.5, facing: 'E' },
  { id: 'STATION_BENCH_PLATFORM_02', type: 'bench', area: 'G', x: 14.4, z: 1.5, facing: 'E' },
  { id: 'STATION_SIGN_EXIT_PLATFORM_01', type: 'exitSign', area: 'G', x: 17, z: -11.81, y: 2.6, facing: 'S', content: [exit(['EXIT'], 'up')] },
  // H — Exit Gate
  { id: 'STATION_SIGN_EXIT_GATE_01', type: 'exitSign', area: 'H', x: 17, z: -15.81, y: 2.65, facing: 'S', content: [exit(['EMERGENCY EXIT'], 'up')] },
  { id: 'STATION_WARNING_LIGHT_EXIT_01', type: 'warningLight', area: 'H', x: 15.3, z: -14, y: 2.8, facing: 'E' },
  { id: 'STATION_PANEL_EXIT_01', type: 'controlPanel', area: 'H', x: 18.75, z: -14, y: 1.0, facing: 'W' },
];
