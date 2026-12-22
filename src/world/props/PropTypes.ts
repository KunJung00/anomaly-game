import { BoxGeometry, BufferAttribute, Color, CylinderGeometry } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type PropCategory = 'furniture' | 'machine' | 'sign' | 'architecture' | 'utility' | 'decor' | 'fixture';
export type PropStatus = 'procedural' | 'placeholder';

export interface FaceDef {
  shape: 'rect' | 'circle';
  /** Width/height (or diameter) in metres. */
  width: number;
  height: number;
  /** Centre of the face in local coordinates; the face looks along +Z (or -Z when `back`). */
  x: number;
  y: number;
  z: number;
  back?: boolean;
  /** Rotation about X in radians (-PI/2 makes the face look up, for floor overlays). */
  pitch?: number;
  /** Blend with what is behind (face textures with transparent pixels). */
  transparent?: boolean;
  /** 0..1 self-illumination so the face stays readable in the dark. */
  glow: number;
}

/**
 * PropType — reusable prop definition (specification section 6): asset ID,
 * name, category, dimensions, collision, anomaly compatibility and a factory.
 * Local space: origin at the centre of the floor footprint, +Y up, front +Z.
 */
export interface PropType {
  assetId: string;
  name: string;
  category: PropCategory;
  size: { w: number; h: number; d: number };
  /** Blocks the player (one box collider matching `size`). */
  collision: boolean;
  /** Can be an anomaly target (gets its own mesh); otherwise merged as decor. */
  targetable: boolean;
  /** Anomaly kinds this prop supports, used by Phase 4 validation. */
  anomalyTags: readonly string[];
  status: PropStatus;
  faces?: readonly FaceDef[];
  build(params?: PropParams): BufferGeometry;
  /** Alternative bodies an anomaly can switch to (the default body is `build`). */
  variants?: Readonly<Record<string, (params?: PropParams) => BufferGeometry>>;
}

export type PropParams = Readonly<Record<string, number>>;

/** Collects coloured boxes and cylinders into one vertex-coloured geometry. */
class Parts {
  private readonly list: BufferGeometry[] = [];

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number): this {
    return this.add(new BoxGeometry(w, h, d), x, y, z, color);
  }

  cyl(r: number, h: number, x: number, y: number, z: number, color: number, axis: 'x' | 'y' | 'z' = 'y', segments = 10): this {
    const g = new CylinderGeometry(r, r, h, segments);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    return this.add(g, x, y, z, color);
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.list, false);
    this.list.forEach((g) => g.dispose());
    return merged;
  }

  private add(g: BufferGeometry, x: number, y: number, z: number, hex: number): this {
    g.translate(x, y, z);
    const c = new Color(hex);
    const count = g.attributes.position?.count ?? 0;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new BufferAttribute(colors, 3));
    this.list.push(g);
    return this;
  }
}

const METAL = 0x2f3430;
const DARK = 0x1c1f1d;
const WOOD = 0x6b5a45;
const GREEN = 0x3a4a40;
const GREY = 0x6f7a73;
const BEIGE = 0x8a7f66;
const CONCRETE = 0x6a6863;
const WHITE = 0xcfd2c8;

export type PropTypeId =
  | 'turnstile'
  | 'securityGate'
  | 'securityCamera'
  | 'trashBin'
  | 'bench'
  | 'ticketMachine'
  | 'pillar'
  | 'wallClock'
  | 'infoBoard'
  | 'directionSign'
  | 'hangingSign'
  | 'exitSign'
  | 'counter'
  | 'ticketPrinter'
  | 'documents'
  | 'officeChair'
  | 'storageCabinet'
  | 'priceBoard'
  | 'poster'
  | 'displayScreen'
  | 'toiletStall'
  | 'sink'
  | 'mirror'
  | 'handDryer'
  | 'electricalCabinet'
  | 'toolShelf'
  | 'toolHammer'
  | 'toolWrench'
  | 'pipeH'
  | 'pipeV'
  | 'controlPanel'
  | 'crate'
  | 'barrel'
  | 'warningSign'
  | 'warningLight'
  | 'track'
  | 'doorLeaf'
  | 'floorOverlay'
  | 'pillarTarget'
  | 'humanFigure'
  | 'exitGate';

export const PROP_TYPES: Readonly<Record<PropTypeId, PropType>> = {
  floorOverlay: {
    // Thin transparent layer over the hall floor; an anomaly makes its pattern visible.
    assetId: 'PROP_FLOOR_OVERLAY', name: 'Floor pattern overlay', category: 'architecture', size: { w: 11.8, h: 0.01, d: 9.8 },
    collision: false, targetable: true, anomalyTags: ['spatial', 'visual'], status: 'procedural',
    faces: [{ shape: 'rect', width: 11.8, height: 9.8, x: 0, y: 0, z: 0, glow: 0, pitch: -Math.PI / 2, transparent: true }],
    build: () => new Parts().box(0.02, 0.02, 0.02, 0, -0.3, 0, DARK).build(),
  },
  pillarTarget: {
    assetId: 'PROP_PILLAR_EXTRA', name: 'Extra square pillar', category: 'architecture', size: { w: 0.7, h: 3.8, d: 0.7 },
    collision: true, targetable: true, anomalyTags: ['spatial'], status: 'procedural',
    build: () => new Parts().box(0.7, 3.8, 0.7, 0, 1.9, 0, CONCRETE).box(0.82, 0.18, 0.82, 0, 0.09, 0, 0x3b3d3a).box(0.76, 0.1, 0.76, 0, 3.7, 0, 0x4a4b48).build(),
  },
  humanFigure: {
    assetId: 'PROP_HUMAN_FIGURE', name: 'Human-like figure', category: 'decor', size: { w: 0.55, h: 1.75, d: 0.35 },
    collision: true, targetable: true, anomalyTags: ['entity'], status: 'procedural', // the look is a model, see StationPropModels
    build: () => new Parts()
      .box(0.14, 0.85, 0.16, -0.1, 0.425, 0, 0x16181a).box(0.14, 0.85, 0.16, 0.1, 0.425, 0, 0x16181a)
      .box(0.42, 0.6, 0.22, 0, 1.15, 0, 0x1c2020)
      .box(0.1, 0.62, 0.12, -0.28, 1.12, 0, 0x1c2020).box(0.1, 0.62, 0.12, 0.28, 1.12, 0, 0x1c2020)
      .box(0.08, 0.08, 0.08, 0, 1.5, 0, 0x8c8a82).cyl(0.11, 0.24, 0, 1.62, 0, 0x8c8a82, 'y', 10).build(),
  },
  exitGate: {
    // Two sliding panels in front of the sealed exit; the sealed collider stays behind them.
    assetId: 'PROP_EXIT_GATE', name: 'Exit gate', category: 'architecture', size: { w: 2.4, h: 2.3, d: 0.08 },
    collision: false, targetable: true, anomalyTags: ['event'], status: 'procedural',
    build: () => new Parts().box(1.18, 2.3, 0.06, -0.6, 1.15, 0, 0x4d5650).box(1.18, 2.3, 0.06, 0.6, 1.15, 0, 0x4d5650).box(0.04, 2.0, 0.07, -0.03, 1.1, 0, DARK).box(0.04, 2.0, 0.07, 0.03, 1.1, 0, DARK).build(),
    variants: {
      open: () => new Parts().box(1.18, 2.3, 0.06, -1.85, 1.15, 0, 0x4d5650).box(1.18, 2.3, 0.06, 1.85, 1.15, 0, 0x4d5650).box(1.4, 2.3, 0.02, 0, 1.15, -0.04, 0xd8d6b8).build(),
    },
  },
  doorLeaf: {
    // Local origin = hinge on the floor; the leaf extends along +Z (swung open 90 degrees).
    assetId: 'PROP_DOOR_LEAF', name: 'Door leaf (open)', category: 'architecture', size: { w: 0.05, h: 2.45, d: 1.4 },
    collision: false, targetable: true, anomalyTags: ['spatial', 'event', 'object'], status: 'procedural',
    build: (p) => {
      const len = p?.length ?? 1.4;
      return new Parts().box(0.05, 2.4, len, 0, 1.2, len / 2, 0x4a4f4a).box(0.07, 0.04, len, 0, 1.0, len / 2, METAL).box(0.06, 0.1, 0.1, 0, 1.05, len - 0.12, 0x8a8f8c).build();
    },
  },
  turnstile: {
    assetId: 'PROP_TURNSTILE', name: 'Turnstile', category: 'architecture', size: { w: 0.8, h: 1.0, d: 0.8 },
    collision: true, targetable: true, anomalyTags: ['event', 'object'], status: 'procedural',
    build: () => new Parts().box(0.3, 1.0, 0.8, 0, 0.5, 0, METAL).box(0.5, 0.04, 0.04, 0.3, 0.9, 0.15, GREY).box(0.5, 0.04, 0.04, 0.3, 0.9, -0.15, GREY).box(0.12, 0.1, 0.5, 0, 1.05, 0, 0x2f6a4a).build(),
    // Arms folded upright: the lane is visibly open.
    variants: {
      open: () => new Parts().box(0.3, 1.0, 0.8, 0, 0.5, 0, METAL).box(0.04, 0.5, 0.04, 0.17, 1.25, 0.15, GREY).box(0.04, 0.5, 0.04, 0.17, 1.25, -0.15, GREY).box(0.12, 0.1, 0.5, 0, 1.05, 0, 0x2f6a4a).build(),
    },
  },
  securityGate: {
    assetId: 'PROP_SECURITY_GATE', name: 'Security gate panel', category: 'architecture', size: { w: 1.2, h: 1.0, d: 0.1 },
    collision: true, targetable: false, anomalyTags: [], status: 'procedural',
    build: () => new Parts().box(0.06, 1.0, 0.1, -0.57, 0.5, 0, METAL).box(0.06, 1.0, 0.1, 0.57, 0.5, 0, METAL).box(1.2, 0.05, 0.08, 0, 0.97, 0, GREY).box(1.2, 0.04, 0.05, 0, 0.55, 0, GREY).box(1.2, 0.04, 0.05, 0, 0.25, 0, GREY).build(),
  },
  securityCamera: {
    assetId: 'PROP_SECURITY_CAMERA', name: 'Security camera', category: 'fixture', size: { w: 0.2, h: 0.2, d: 0.4 },
    collision: false, targetable: true, anomalyTags: ['entity', 'event'], status: 'procedural',
    build: () => new Parts().box(0.08, 0.08, 0.12, 0, 0.1, -0.1, METAL).box(0.16, 0.14, 0.3, 0, 0, 0.08, WHITE).cyl(0.05, 0.05, 0, 0, 0.26, DARK, 'z').build(),
  },
  trashBin: {
    assetId: 'PROP_TRASH_BIN', name: 'Trash bin', category: 'utility', size: { w: 0.45, h: 0.8, d: 0.45 },
    collision: true, targetable: false, anomalyTags: ['object'], status: 'procedural',
    build: () => new Parts().cyl(0.22, 0.78, 0, 0.39, 0, GREEN, 'y', 12).cyl(0.24, 0.05, 0, 0.8, 0, METAL, 'y', 12).build(),
  },
  bench: {
    assetId: 'PROP_BENCH', name: 'Bench', category: 'furniture', size: { w: 2.0, h: 0.9, d: 0.5 },
    collision: true, targetable: true, anomalyTags: ['object', 'spatial'], status: 'procedural',
    build: () => new Parts().box(2.0, 0.06, 0.5, 0, 0.45, 0, WOOD).box(2.0, 0.4, 0.05, 0, 0.72, -0.22, WOOD).box(0.06, 0.45, 0.45, -0.9, 0.22, 0, METAL).box(0.06, 0.45, 0.45, 0.9, 0.22, 0, METAL).box(0.06, 0.4, 0.06, -0.9, 0.7, -0.22, METAL).box(0.06, 0.4, 0.06, 0.9, 0.7, -0.22, METAL).build(),
  },
  ticketMachine: {
    assetId: 'PROP_TICKET_MACHINE', name: 'Ticket machine', category: 'machine', size: { w: 0.8, h: 1.8, d: 0.6 },
    collision: true, targetable: true, anomalyTags: ['visual', 'object', 'information'], status: 'procedural',
    faces: [{ shape: 'rect', width: 0.52, height: 0.36, x: 0, y: 1.42, z: 0.302, glow: 0.8 }],
    build: () => new Parts().box(0.8, 1.8, 0.6, 0, 0.9, 0, 0x4a5650).box(0.6, 0.5, 0.05, 0, 1.4, 0.3, DARK).box(0.5, 0.06, 0.06, 0, 0.85, 0.3, METAL).box(0.2, 0.3, 0.05, 0.2, 0.55, 0.3, DARK).build(),
  },
  pillar: {
    assetId: 'PROP_PILLAR_SQUARE', name: 'Square pillar', category: 'architecture', size: { w: 0.7, h: 3.8, d: 0.7 },
    collision: true, targetable: false, anomalyTags: ['spatial'], status: 'procedural',
    build: () => new Parts().box(0.7, 3.8, 0.7, 0, 1.9, 0, CONCRETE).box(0.82, 0.18, 0.82, 0, 0.09, 0, 0x3b3d3a).box(0.76, 0.1, 0.76, 0, 3.7, 0, 0x4a4b48).build(),
  },
  wallClock: {
    assetId: 'PROP_WALL_CLOCK', name: 'Wall clock', category: 'fixture', size: { w: 0.62, h: 0.62, d: 0.06 },
    collision: false, targetable: true, anomalyTags: ['temporal'], status: 'procedural',
    faces: [{ shape: 'rect', width: 0.56, height: 0.56, x: 0, y: 0.31, z: 0.031, glow: 0.25 }],
    build: () => new Parts().box(0.62, 0.62, 0.06, 0, 0.31, 0, DARK).build(),
  },
  infoBoard: {
    assetId: 'PROP_INFO_BOARD', name: 'Station information board', category: 'sign', size: { w: 2.0, h: 1.2, d: 0.06 },
    collision: false, targetable: true, anomalyTags: ['information', 'visual'], status: 'procedural',
    faces: [{ shape: 'rect', width: 1.9, height: 1.1, x: 0, y: 0.6, z: 0.031, glow: 0.3 }],
    build: () => new Parts().box(2.0, 1.2, 0.06, 0, 0.6, 0, DARK).build(),
  },
  directionSign: {
    assetId: 'PROP_DIRECTION_SIGN', name: 'Direction sign', category: 'sign', size: { w: 1.5, h: 0.4, d: 0.06 },
    collision: false, targetable: true, anomalyTags: ['information', 'visual'], status: 'procedural',
    faces: [{ shape: 'rect', width: 1.44, height: 0.34, x: 0, y: 0.2, z: 0.031, glow: 0.35 }],
    build: () => new Parts().box(1.5, 0.4, 0.06, 0, 0.2, 0, DARK).build(),
  },
  hangingSign: {
    assetId: 'PROP_HANGING_SIGN', name: 'Hanging platform sign', category: 'sign', size: { w: 2.4, h: 0.5, d: 0.08 },
    collision: false, targetable: true, anomalyTags: ['information', 'visual'], status: 'procedural',
    faces: [
      { shape: 'rect', width: 2.34, height: 0.44, x: 0, y: 0.25, z: 0.041, glow: 0.35 },
      { shape: 'rect', width: 2.34, height: 0.44, x: 0, y: 0.25, z: -0.041, glow: 0.35, back: true },
    ],
    build: (p) => {
      const rod = p?.rod ?? 0.8;
      return new Parts().box(2.4, 0.5, 0.08, 0, 0.25, 0, DARK).box(0.03, rod, 0.03, -1.0, 0.5 + rod / 2, 0, METAL).box(0.03, rod, 0.03, 1.0, 0.5 + rod / 2, 0, METAL).build();
    },
  },
  exitSign: {
    assetId: 'PROP_EXIT_SIGN', name: 'Emergency exit sign', category: 'sign', size: { w: 1.2, h: 0.34, d: 0.08 },
    collision: false, targetable: true, anomalyTags: ['visual', 'information'], status: 'procedural',
    faces: [{ shape: 'rect', width: 1.14, height: 0.28, x: 0, y: 0.17, z: 0.041, glow: 0.8 }],
    build: () => new Parts().box(1.2, 0.34, 0.08, 0, 0.17, 0, DARK).build(),
  },
  counter: {
    assetId: 'PROP_TICKET_COUNTER', name: 'Ticket counter', category: 'furniture', size: { w: 3.4, h: 0.9, d: 0.6 },
    collision: true, targetable: true, anomalyTags: ['audio'], status: 'procedural',
    build: () => new Parts().box(3.4, 0.86, 0.56, 0, 0.43, 0, BEIGE).box(3.44, 0.04, 0.62, 0, 0.88, 0, 0x4a4033).build(),
  },
  ticketPrinter: {
    assetId: 'PROP_TICKET_PRINTER', name: 'Ticket printer', category: 'machine', size: { w: 0.35, h: 0.25, d: 0.3 },
    collision: false, targetable: true, anomalyTags: ['object'], status: 'procedural',
    build: () => new Parts().box(0.35, 0.2, 0.3, 0, 0.1, 0, 0x4a4f4c).box(0.25, 0.05, 0.2, 0, 0.225, -0.02, DARK).box(0.2, 0.02, 0.1, 0, 0.12, 0.2, WHITE).build(),
  },
  documents: {
    assetId: 'PROP_DOCUMENTS', name: 'Documents', category: 'decor', size: { w: 0.3, h: 0.06, d: 0.22 },
    collision: false, targetable: false, anomalyTags: ['object'], status: 'procedural',
    build: () => new Parts().box(0.3, 0.03, 0.22, 0, 0.015, 0, 0xcfc9b4).box(0.28, 0.03, 0.2, 0.02, 0.045, 0.01, 0xbdb7a2).build(),
  },
  officeChair: {
    assetId: 'PROP_OFFICE_CHAIR', name: 'Office chair', category: 'furniture', size: { w: 0.55, h: 1.0, d: 0.55 },
    collision: false, targetable: false, anomalyTags: ['object', 'spatial'], status: 'procedural',
    build: () => new Parts().box(0.5, 0.08, 0.5, 0, 0.5, 0, 0x2a3a46).box(0.5, 0.5, 0.06, 0, 0.8, -0.25, 0x2a3a46).cyl(0.04, 0.45, 0, 0.25, 0, METAL).box(0.5, 0.04, 0.06, 0, 0.04, 0, METAL).box(0.06, 0.04, 0.5, 0, 0.04, 0, METAL).build(),
  },
  storageCabinet: {
    assetId: 'PROP_STORAGE_CABINET', name: 'Storage cabinet', category: 'furniture', size: { w: 1.0, h: 1.8, d: 0.45 },
    collision: true, targetable: false, anomalyTags: ['object'], status: 'procedural',
    build: () => new Parts().box(1.0, 1.8, 0.45, 0, 0.9, 0, GREY).box(0.02, 1.7, 0.02, 0, 0.9, 0.23, DARK).box(0.04, 0.2, 0.03, -0.06, 0.9, 0.235, METAL).box(0.04, 0.2, 0.03, 0.06, 0.9, 0.235, METAL).build(),
  },
  priceBoard: {
    assetId: 'PROP_PRICE_BOARD', name: 'Price board', category: 'sign', size: { w: 1.4, h: 0.9, d: 0.05 },
    collision: false, targetable: true, anomalyTags: ['information', 'visual'], status: 'procedural',
    faces: [{ shape: 'rect', width: 1.32, height: 0.82, x: 0, y: 0.45, z: 0.026, glow: 0.3 }],
    build: () => new Parts().box(1.4, 0.9, 0.05, 0, 0.45, 0, DARK).build(),
  },
  poster: {
    assetId: 'PROP_POSTER', name: 'Poster', category: 'sign', size: { w: 0.8, h: 1.1, d: 0.02 },
    collision: false, targetable: true, anomalyTags: ['visual', 'information'], status: 'procedural',
    faces: [{ shape: 'rect', width: 0.8, height: 1.1, x: 0, y: 0.55, z: 0.011, glow: 0.18 }],
    build: () => new Parts().box(0.84, 1.14, 0.02, 0, 0.55, 0, DARK).build(),
  },
  displayScreen: {
    assetId: 'PROP_DISPLAY_SCREEN', name: 'Display screen', category: 'machine', size: { w: 1.3, h: 0.8, d: 0.1 },
    collision: false, targetable: true, anomalyTags: ['information', 'visual'], status: 'procedural',
    faces: [{ shape: 'rect', width: 1.2, height: 0.7, x: 0, y: 0.4, z: 0.051, glow: 0.9 }],
    build: () => new Parts().box(1.3, 0.8, 0.1, 0, 0.4, 0, DARK).build(),
  },
  toiletStall: {
    assetId: 'PROP_TOILET_STALL', name: 'Toilet stall', category: 'architecture', size: { w: 1.0, h: 2.0, d: 1.5 },
    collision: true, targetable: true, anomalyTags: ['audio', 'object'], status: 'procedural',
    build: () => new Parts().box(0.04, 1.9, 1.5, -0.48, 1.05, 0, 0x5f7478).box(0.04, 1.9, 1.5, 0.48, 1.05, 0, 0x5f7478).box(0.92, 1.7, 0.04, 0, 1.0, 0.73, 0x6f8a8e).box(0.92, 1.9, 0.04, 0, 1.05, -0.73, 0x5f7478).box(0.4, 0.4, 0.55, 0, 0.2, -0.45, WHITE).box(0.4, 0.5, 0.15, 0, 0.65, -0.65, WHITE).build(),
  },
  sink: {
    assetId: 'PROP_SINK', name: 'Sink', category: 'utility', size: { w: 0.6, h: 0.9, d: 0.5 },
    collision: true, targetable: true, anomalyTags: ['event', 'audio', 'object'], status: 'procedural',
    build: () => new Parts().box(0.2, 0.7, 0.2, 0, 0.35, -0.12, WHITE).box(0.6, 0.12, 0.5, 0, 0.84, 0, WHITE).box(0.04, 0.16, 0.04, 0, 0.98, -0.18, METAL).box(0.04, 0.04, 0.12, 0, 1.06, -0.12, METAL).build(),
    variants: {
      running: () => new Parts().box(0.2, 0.7, 0.2, 0, 0.35, -0.12, WHITE).box(0.6, 0.12, 0.5, 0, 0.84, 0, WHITE).box(0.04, 0.16, 0.04, 0, 0.98, -0.18, METAL).box(0.04, 0.04, 0.12, 0, 1.06, -0.12, METAL).box(0.025, 0.12, 0.025, 0, 0.97, -0.07, 0xa8d8ff).box(0.22, 0.015, 0.22, 0, 0.91, -0.07, 0x8cc4f0).build(),
    },
  },
  mirror: {
    assetId: 'PROP_MIRROR', name: 'Mirror', category: 'fixture', size: { w: 0.8, h: 0.9, d: 0.04 },
    collision: false, targetable: true, anomalyTags: ['visual'], status: 'placeholder',
    faces: [{ shape: 'rect', width: 0.72, height: 0.82, x: 0, y: 0.45, z: 0.021, glow: 0.2 }],
    build: () => new Parts().box(0.8, 0.9, 0.04, 0, 0.45, 0, METAL).build(),
  },
  handDryer: {
    assetId: 'PROP_HAND_DRYER', name: 'Hand dryer', category: 'utility', size: { w: 0.3, h: 0.35, d: 0.2 },
    collision: false, targetable: false, anomalyTags: ['audio'], status: 'procedural',
    build: () => new Parts().box(0.3, 0.35, 0.2, 0, 0.175, 0, WHITE).cyl(0.06, 0.05, 0, 0.05, 0.1, DARK, 'y').build(),
  },
  electricalCabinet: {
    assetId: 'PROP_ELECTRICAL_CABINET', name: 'Electrical cabinet', category: 'utility', size: { w: 0.9, h: 2.0, d: 0.5 },
    collision: true, targetable: true, anomalyTags: ['event', 'object'], status: 'procedural',
    build: () => new Parts().box(0.9, 2.0, 0.5, 0, 1.0, 0, 0x5d6b64).box(0.02, 1.9, 0.02, 0, 1.0, 0.26, DARK).box(0.05, 0.25, 0.03, 0.06, 1.0, 0.265, METAL).box(0.3, 0.2, 0.01, -0.25, 1.6, 0.255, 0xc9a91c).build(),
    // Right door swung open 90 degrees, dark interior visible, warm light inside.
    variants: {
      open: () => new Parts().box(0.9, 2.0, 0.5, 0, 1.0, 0, 0x5d6b64).box(0.4, 1.9, 0.02, 0.2, 1.0, 0.255, DARK).box(0.4, 1.8, 0.02, -0.2, 1.0, 0.26, 0x5d6b64).box(0.03, 1.9, 0.4, 0.46, 1.0, 0.47, 0x5d6b64).box(0.3, 0.2, 0.01, -0.25, 1.6, 0.27, 0xc9a91c).box(0.3, 0.1, 0.02, 0.2, 1.9, 0.27, 0xffd27a).build(),
    },
  },
  toolShelf: {
    assetId: 'PROP_TOOL_SHELF', name: 'Tool shelf', category: 'furniture', size: { w: 1.6, h: 1.9, d: 0.45 },
    collision: true, targetable: false, anomalyTags: [], status: 'procedural',
    build: () => new Parts().box(0.05, 1.9, 0.45, -0.78, 0.95, 0, METAL).box(0.05, 1.9, 0.45, 0.78, 0.95, 0, METAL).box(1.6, 0.04, 0.45, 0, 0.4, 0, WOOD).box(1.6, 0.04, 0.45, 0, 0.9, 0, WOOD).box(1.6, 0.04, 0.45, 0, 1.4, 0, WOOD).box(1.6, 0.04, 0.45, 0, 1.88, 0, WOOD).build(),
  },
  toolHammer: {
    assetId: 'PROP_TOOL_HAMMER', name: 'Hammer', category: 'decor', size: { w: 0.35, h: 0.06, d: 0.06 },
    collision: false, targetable: true, anomalyTags: ['object'], status: 'procedural',
    build: () => new Parts().box(0.3, 0.03, 0.03, 0.02, 0.015, 0, WOOD).box(0.07, 0.05, 0.05, -0.14, 0.03, 0, METAL).build(),
  },
  toolWrench: {
    assetId: 'PROP_TOOL_WRENCH', name: 'Wrench', category: 'decor', size: { w: 0.32, h: 0.04, d: 0.06 },
    collision: false, targetable: true, anomalyTags: ['object'], status: 'procedural',
    build: () => new Parts().box(0.3, 0.025, 0.035, 0, 0.0125, 0, 0x8a8f8c).box(0.07, 0.025, 0.07, -0.15, 0.0125, 0, 0x8a8f8c).build(),
  },
  pipeH: {
    assetId: 'PROP_PIPE_HORIZONTAL', name: 'Pipe (horizontal)', category: 'utility', size: { w: 6.4, h: 0.2, d: 0.2 },
    collision: false, targetable: true, anomalyTags: ['audio'], status: 'procedural',
    build: (p) => new Parts().cyl(0.08, p?.length ?? 6.4, 0, 0.1, 0, 0x6a6f6a, 'x', 10).cyl(0.1, 0.12, -((p?.length ?? 6.4) / 2) + 0.5, 0.1, 0, 0x4a4f4a, 'x', 10).cyl(0.1, 0.12, ((p?.length ?? 6.4) / 2) - 0.5, 0.1, 0, 0x4a4f4a, 'x', 10).build(),
  },
  pipeV: {
    assetId: 'PROP_PIPE_VERTICAL', name: 'Pipe (vertical)', category: 'utility', size: { w: 0.2, h: 3.8, d: 0.2 },
    collision: false, targetable: true, anomalyTags: ['audio'], status: 'procedural',
    build: (p) => new Parts().cyl(0.08, p?.length ?? 3.8, 0, (p?.length ?? 3.8) / 2, 0, 0x6a6f6a, 'y', 10).cyl(0.1, 0.12, 0, 0.5, 0, 0x4a4f4a, 'y', 10).cyl(0.1, 0.12, 0, (p?.length ?? 3.8) - 0.5, 0, 0x4a4f4a, 'y', 10).build(),
  },
  controlPanel: {
    assetId: 'PROP_CONTROL_PANEL', name: 'Control panel', category: 'machine', size: { w: 1.2, h: 1.0, d: 0.2 },
    collision: false, targetable: false, anomalyTags: ['event'], status: 'procedural',
    build: () => new Parts().box(1.2, 1.0, 0.2, 0, 0.5, 0, 0x4a554f).box(1.0, 0.45, 0.02, 0, 0.7, 0.101, DARK).box(0.06, 0.06, 0.03, -0.3, 0.3, 0.105, 0x3acc6a).box(0.06, 0.06, 0.03, -0.15, 0.3, 0.105, 0xe0b81c).box(0.06, 0.06, 0.03, 0, 0.3, 0.105, 0xcc3a2a).box(0.2, 0.08, 0.03, 0.3, 0.3, 0.105, METAL).build(),
  },
  crate: {
    assetId: 'PROP_CRATE', name: 'Crate', category: 'decor', size: { w: 0.8, h: 0.6, d: 0.6 },
    collision: true, targetable: false, anomalyTags: ['object'], status: 'procedural',
    build: () => new Parts().box(0.8, 0.6, 0.6, 0, 0.3, 0, 0x5a4d38).box(0.84, 0.06, 0.64, 0, 0.55, 0, 0x4a3f2e).box(0.84, 0.06, 0.64, 0, 0.05, 0, 0x4a3f2e).build(),
  },
  barrel: {
    assetId: 'PROP_BARREL', name: 'Barrel', category: 'decor', size: { w: 0.56, h: 0.9, d: 0.56 },
    collision: true, targetable: false, anomalyTags: ['object'], status: 'procedural',
    build: () => new Parts().cyl(0.28, 0.9, 0, 0.45, 0, 0x2f4a6a, 'y', 12).cyl(0.29, 0.05, 0, 0.3, 0, METAL, 'y', 12).cyl(0.29, 0.05, 0, 0.6, 0, METAL, 'y', 12).build(),
  },
  warningSign: {
    assetId: 'PROP_WARNING_SIGN', name: 'Warning sign', category: 'sign', size: { w: 0.5, h: 0.5, d: 0.02 },
    collision: false, targetable: false, anomalyTags: ['information'], status: 'procedural',
    faces: [{ shape: 'rect', width: 0.48, height: 0.48, x: 0, y: 0.25, z: 0.011, glow: 0.35 }],
    build: () => new Parts().box(0.5, 0.5, 0.02, 0, 0.25, 0, DARK).build(),
  },
  warningLight: {
    assetId: 'PROP_WARNING_LIGHT', name: 'Warning light', category: 'fixture', size: { w: 0.25, h: 0.25, d: 0.25 },
    collision: false, targetable: true, anomalyTags: ['event', 'visual'], status: 'procedural',
    build: () => new Parts().box(0.2, 0.05, 0.2, 0, 0.025, 0, METAL).cyl(0.09, 0.16, 0, 0.13, 0, 0xd02a1a, 'y', 12).cyl(0.04, 0.05, 0, 0.23, 0, 0x8a1a10, 'y', 10).build(),
  },
  track: {
    assetId: 'PROP_RAIL_TRACK', name: 'Rail track', category: 'architecture', size: { w: 3, h: 0.2, d: 16 },
    collision: false, targetable: true, anomalyTags: ['spatial'], status: 'procedural',
    build: (p) => {
      const length = p?.length ?? 16;
      const parts = new Parts().box(0.09, 0.14, length, -0.75, 0.15, 0, 0x7a766e).box(0.09, 0.14, length, 0.75, 0.15, 0, 0x7a766e);
      for (let z = -length / 2 + 0.4; z < length / 2; z += 0.7) {
        parts.box(2.0, 0.08, 0.22, 0, 0.04, z, 0x3d3226);
      }
      return parts.build();
    },
    // Wider, uneven gauge with missing sleepers: clearly not the normal layout.
    variants: {
      warped: (p) => {
        const length = p?.length ?? 16;
        const parts = new Parts().box(0.09, 0.14, length, -1.05, 0.15, 0, 0x7a766e).box(0.09, 0.14, length * 0.55, 0.45, 0.15, -length * 0.22, 0x7a766e).box(0.09, 0.14, length * 0.45, 0.95, 0.15, length * 0.275, 0x7a766e);
        let i = 0;
        for (let z = -length / 2 + 0.4; z < length / 2; z += 0.7, i++) {
          if (i % 4 === 2) continue;
          parts.box(2.4, 0.08, 0.22, i % 3 === 0 ? 0.2 : 0, 0.04, z, 0x3d3226);
        }
        return parts.build();
      },
    },
  },
};
