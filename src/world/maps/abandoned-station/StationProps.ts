import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import type { BufferGeometry, CanvasTexture, Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PhysicsWorld } from '../../../physics/PhysicsWorld';
import { createFaceTexture } from '../../props/FaceTextures';
import type { FaceContent } from '../../props/FaceTextures';
import { PropRegistry } from '../../props/PropRegistry';
import type { PropRecord } from '../../props/PropRegistry';
import { PROP_TYPES } from '../../props/PropTypes';
import type { PropStatePatch } from '../../props/PropState';
import type { FaceDef, PropParams, PropTypeId } from '../../props/PropTypes';
import type { AreaId } from './StationLayout';

export type Facing = 'N' | 'S' | 'E' | 'W';

/** Yaw that turns a prop's local +Z (its front) toward the facing direction. */
const FACING_YAW: Record<Facing, number> = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };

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

export interface LampDef {
  x: number;
  y: number;
  z: number;
  facing: Facing;
}

/** Decorative wall lamps (emissive only; they add no real light). */
export const WARM_WALL_LAMPS: readonly LampDef[] = [
  { x: -5.81, y: 2.4, z: -3.5, facing: 'E' },
  { x: -5.81, y: 2.4, z: 4.0, facing: 'E' },
  { x: 5.81, y: 2.4, z: 0.5, facing: 'W' },
  { x: 5.81, y: 2.4, z: 3.6, facing: 'W' },
  { x: 9.0, y: 2.8, z: -7.81, facing: 'S' },
  { x: 11.0, y: 2.8, z: -7.81, facing: 'S' },
];

/** Red emergency lamps on the platform and in the exit gate room. */
export const EMERGENCY_LAMPS: readonly LampDef[] = [
  { x: 14.19, y: 2.6, z: -9, facing: 'E' },
  { x: 14.19, y: 2.6, z: -1, facing: 'E' },
  { x: 14.19, y: 2.6, z: 3, facing: 'E' },
  { x: 15.19, y: 2.4, z: -12.8, facing: 'E' },
  { x: 18.81, y: 2.4, z: -12.8, facing: 'W' },
];

/**
 * StationProps — builds every prop in PROP_PLACEMENTS.
 *
 * Targetable props get their own mesh (shared geometry per type) so Phase 4
 * can move, hide or retexture them; decor props are merged into one mesh.
 * Every prop is registered in the PropRegistry under its stable ID.
 */
export class StationProps {
  readonly root = new Group();
  readonly registry = new PropRegistry();

  private readonly physics: PhysicsWorld;
  private readonly bodyMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  private readonly typeGeometries = new Map<string, BufferGeometry>();
  private readonly faceGeometries = new Map<string, PlaneGeometry>();
  private readonly faceMaterials = new Map<string, MeshStandardMaterial>();
  private readonly textures: CanvasTexture[] = [];
  /** What each face material shows, so its texture can be painted again when the language changes. */
  private readonly faceSources = new Map<MeshStandardMaterial, { content: FaceContent; width: number; height: number }>();
  private readonly extraGeometries: BufferGeometry[] = [];
  private readonly extraMaterials: Material[] = [];
  private readonly decor: BufferGeometry[] = [];
  private individualMeshCount = 0;
  private readonly bodies = new Map<string, Mesh>();
  private readonly variantGeometries = new Map<string, BufferGeometry>();
  private readonly placementById = new Map<string, PropPlacement>();

  constructor(physics: PhysicsWorld) {
    this.physics = physics;
    this.root.name = 'StationProps';
    for (const placement of PROP_PLACEMENTS) {
      this.place(placement);
    }
    this.flushDecor();
    this.root.add(this.buildLamps(WARM_WALL_LAMPS, 0xfff0c8, 1.4), this.buildLamps(EMERGENCY_LAMPS, 0xff3a2a, 1.6));
  }

  /** Number of separately drawn prop meshes (bodies + faces + merged decor + lamps). */
  get drawObjectCount(): number {
    return this.individualMeshCount + (this.decor.length > 0 || this.decorMerged ? 1 : 0) + 2;
  }

  private decorMerged = false;

  dispose(): void {
    this.root.removeFromParent();
    this.typeGeometries.forEach((g) => g.dispose());
    this.variantGeometries.forEach((g) => g.dispose());
    this.faceGeometries.forEach((g) => g.dispose());
    this.faceMaterials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.extraGeometries.forEach((g) => g.dispose());
    this.extraMaterials.forEach((m) => m.dispose());
    this.bodyMaterial.dispose();
  }

  /**
   * Apply a state change to a targetable prop. Throws for unknown or non-targetable IDs
   * and for variants/faces the prop does not have.
   */
  applyPatch(targetId: string, patch: PropStatePatch): void {
    const { record, placement } = this.targetable(targetId);
    const object = record.object as Group;
    if (patch.visible !== undefined) {
      this.registry.setActive(targetId, patch.visible);
    }
    if (patch.yawOffset !== undefined) {
      object.rotation.y = record.home.yaw + patch.yawOffset;
    }
    if (patch.variant !== undefined) {
      const body = this.bodies.get(targetId) as Mesh;
      body.geometry = this.variantGeometry(placement, patch.variant);
    }
    if (patch.faces) {
      for (const [indexText, content] of Object.entries(patch.faces)) {
        const index = Number(indexText);
        const def = PROP_TYPES[placement.type].faces?.[index];
        const mesh = record.faces[index];
        if (!def || !mesh) {
          throw new Error(`${targetId} has no face #${index}`);
        }
        mesh.material = this.faceMaterial(def, content);
      }
    }
  }

  /** The patch that describes the prop's normal state (from its placement). */
  normalPatch(targetId: string): PropStatePatch {
    const { placement } = this.targetable(targetId);
    const faces: Record<number, FaceContent> = {};
    (placement.content ?? []).forEach((content, i) => {
      faces[i] = content;
    });
    return { visible: !placement.startHidden, yawOffset: 0, variant: 'default', faces };
  }

  /** Put a prop back to its normal state. */
  restoreNormal(targetId: string): void {
    this.applyPatch(targetId, this.normalPatch(targetId));
  }

  /**
   * Compare the real scene objects (visibility, collider, rotation, body geometry,
   * face materials) with a patch. Returns the list of mismatches; empty = matches.
   */
  mismatches(targetId: string, patch: PropStatePatch): string[] {
    const { record, placement } = this.targetable(targetId);
    const object = record.object as Group;
    const found: string[] = [];
    if (patch.visible !== undefined) {
      const colliderOk = record.collider ? record.collider.isEnabled() === patch.visible : true;
      if (object.visible !== patch.visible || !colliderOk) {
        found.push(`visible is ${object.visible}, expected ${patch.visible}`);
      }
    }
    if (patch.yawOffset !== undefined && Math.abs(object.rotation.y - (record.home.yaw + patch.yawOffset)) > 1e-6) {
      found.push('yaw differs');
    }
    if (patch.variant !== undefined && (this.bodies.get(targetId) as Mesh).geometry !== this.variantGeometry(placement, patch.variant)) {
      found.push(`body is not variant "${patch.variant}"`);
    }
    if (patch.faces) {
      for (const [indexText, content] of Object.entries(patch.faces)) {
        const index = Number(indexText);
        const def = PROP_TYPES[placement.type].faces?.[index];
        if (!def || record.faces[index]?.material !== this.faceMaterial(def, content)) {
          found.push(`face #${index} differs`);
        }
      }
    }
    return found;
  }

  /** World position of a prop, raised to about the middle of its height (for sound placement). */
  positionOf(targetId: string): { x: number; y: number; z: number } {
    const { record, placement } = this.targetable(targetId);
    return { x: record.home.x, y: record.home.y + PROP_TYPES[placement.type].size.h / 2, z: record.home.z };
  }

  isNormal(targetId: string): boolean {
    return this.mismatches(targetId, this.normalPatch(targetId)).length === 0;
  }

  /** Every targetable prop that is not in its normal state. */
  nonNormalTargets(): string[] {
    return [...this.registry.all()].filter((r) => r.targetable && !this.isNormal(r.targetId)).map((r) => r.targetId);
  }

  private targetable(targetId: string): { record: PropRecord; placement: PropPlacement } {
    const record = this.registry.get(targetId);
    const placement = this.placementById.get(targetId);
    if (!record || !placement) {
      throw new Error(`Unknown target ID: ${targetId}`);
    }
    if (!record.object) {
      throw new Error(`${targetId} is merged decor and cannot be changed`);
    }
    return { record, placement };
  }

  private variantGeometry(placement: PropPlacement, variant: string): BufferGeometry {
    if (variant === 'default') {
      return this.geometryFor(placement.type, placement.params);
    }
    const key = `${placement.type}|${JSON.stringify(placement.params ?? {})}|variant:${variant}`;
    let geometry = this.variantGeometries.get(key);
    if (!geometry) {
      const build = PROP_TYPES[placement.type].variants?.[variant];
      if (!build) {
        throw new Error(`${placement.id} has no variant "${variant}"`);
      }
      geometry = build(placement.params);
      this.variantGeometries.set(key, geometry);
    }
    return geometry;
  }

  private place(p: PropPlacement): void {
    this.placementById.set(p.id, p);
    const type = PROP_TYPES[p.type];
    const yaw = p.yaw ?? FACING_YAW[p.facing ?? 'S'];
    const y = p.y ?? 0;
    const home = { x: p.x, y, z: p.z, yaw };

    // Collision: one axis-aligned box; E/W facing swaps width and depth.
    let collider = null;
    if (type.collision) {
      const quarterTurn = p.facing === 'E' || p.facing === 'W';
      const w = quarterTurn ? type.size.d : type.size.w;
      const d = quarterTurn ? type.size.w : type.size.d;
      const R = this.physics.rapier;
      collider = this.physics.world.createCollider(
        R.ColliderDesc.cuboid(w / 2, type.size.h / 2, d / 2).setTranslation(p.x, y + type.size.h / 2, p.z),
      );
    }

    let object: Group | null = null;
    const faces: Mesh[] = [];
    const geometry = this.geometryFor(p.type, p.params);

    if (type.targetable) {
      object = new Group();
      object.name = p.id;
      object.position.set(p.x, y, p.z);
      object.rotation.y = yaw;
      object.userData.targetId = p.id;
      const body = new Mesh(geometry, this.bodyMaterial);
      this.bodies.set(p.id, body);
      object.add(body);
      this.individualMeshCount += 1;
      (type.faces ?? []).forEach((face, i) => {
        const content = p.content?.[i];
        if (!content) {
          throw new Error(`Prop ${p.id} is missing face content #${i}`);
        }
        const mesh = this.faceMesh(face, content);
        object?.add(mesh);
        faces.push(mesh);
        this.individualMeshCount += 1;
      });
      if (p.startHidden) {
        object.visible = false;
        collider?.setEnabled(false);
      }
      this.root.add(object);
    } else {
      const matrix = new Matrix4().compose(
        new Vector3(p.x, y, p.z),
        new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw),
        new Vector3(1, 1, 1),
      );
      this.decor.push(geometry.clone().applyMatrix4(matrix));
    }

    this.registry.register({
      targetId: p.id,
      assetId: type.assetId,
      type: p.type,
      area: p.area,
      object,
      faces,
      collider,
      home,
      anomalyTags: type.anomalyTags,
      targetable: type.targetable,
    });
  }

  private geometryFor(type: PropTypeId, params?: PropParams): BufferGeometry {
    const key = `${type}|${JSON.stringify(params ?? {})}`;
    let geometry = this.typeGeometries.get(key);
    if (!geometry) {
      geometry = PROP_TYPES[type].build(params);
      this.typeGeometries.set(key, geometry);
    }
    return geometry;
  }

  private faceMaterial(face: FaceDef, content: FaceContent): MeshStandardMaterial {
    const geoKey = `${face.width}x${face.height}`;
    const matKey = `${geoKey}|${face.glow}|${JSON.stringify(content)}`;
    let material = this.faceMaterials.get(matKey);
    if (!material) {
      const texture = createFaceTexture(content, face.width, face.height);
      this.textures.push(texture);
      material =
        content.kind === 'mirror'
          ? new MeshStandardMaterial({ map: texture, metalness: 0.8, roughness: 0.15, emissive: 0x405a60, emissiveIntensity: 0.4 })
          : new MeshStandardMaterial({
              map: texture,
              emissiveMap: texture,
              emissive: 0xffffff,
              emissiveIntensity: face.glow,
              roughness: 0.7,
              ...(face.transparent ? { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 } : {}),
            });
      this.faceMaterials.set(matKey, material);
      this.faceSources.set(material, { content, width: face.width, height: face.height });
    }
    return material;
  }

  /** Paint every sign, screen and poster again (used after the language changes). */
  refreshFaceTextures(): void {
    this.faceSources.forEach((source, material) => {
      const old = material.map;
      const texture = createFaceTexture(source.content, source.width, source.height);
      material.map = texture;
      if (material.emissiveMap) material.emissiveMap = texture;
      material.needsUpdate = true;
      if (old) {
        old.dispose();
        const i = this.textures.indexOf(old as CanvasTexture);
        if (i >= 0) this.textures[i] = texture;
        else this.textures.push(texture);
      } else {
        this.textures.push(texture);
      }
    });
  }

  private faceMesh(face: FaceDef, content: FaceContent): Mesh {
    const geoKey = `${face.width}x${face.height}`;
    let geometry = this.faceGeometries.get(geoKey);
    if (!geometry) {
      geometry = new PlaneGeometry(face.width, face.height);
      this.faceGeometries.set(geoKey, geometry);
    }
    const mesh = new Mesh(geometry, this.faceMaterial(face, content));
    mesh.position.set(face.x, face.y, face.z);
    if (face.back) {
      mesh.rotation.y = Math.PI;
    }
    if (face.pitch) {
      mesh.rotation.x = face.pitch;
    }
    return mesh;
  }

  private flushDecor(): void {
    if (this.decor.length === 0) {
      return;
    }
    const merged = mergeGeometries(this.decor, false);
    this.decor.forEach((g) => g.dispose());
    this.decor.length = 0;
    this.extraGeometries.push(merged);
    const mesh = new Mesh(merged, this.bodyMaterial);
    mesh.name = 'station_decor';
    this.root.add(mesh);
    this.decorMerged = true;
  }

  private buildLamps(lamps: readonly LampDef[], emissive: number, intensity: number): InstancedMesh {
    const geometry = new BoxGeometry(0.3, 0.12, 0.08);
    const material = new MeshStandardMaterial({ color: 0x222222, emissive, emissiveIntensity: intensity, roughness: 0.6 });
    this.extraGeometries.push(geometry);
    this.extraMaterials.push(material);
    const mesh = new InstancedMesh(geometry, material, lamps.length);
    const matrix = new Matrix4();
    const q = new Quaternion();
    lamps.forEach((lamp, i) => {
      q.setFromAxisAngle(new Vector3(0, 1, 0), FACING_YAW[lamp.facing]);
      matrix.compose(new Vector3(lamp.x, lamp.y, lamp.z), q, new Vector3(1, 1, 1));
      mesh.setMatrixAt(i, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    return mesh;
  }
}
