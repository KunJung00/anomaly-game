import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import type { BufferGeometry, Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PhysicsWorld } from '../../../physics/PhysicsWorld';
import {
  CEILING_THICKNESS,
  CORRIDORS,
  COURTYARD,
  DOOR_HEIGHT,
  DOORS,
  ELEVATOR_SPAWNS,
  GLASS_RUNS,
  MAP_DEPTH,
  MAP_WIDTH,
  PLAYER_SPAWNS,
  ROOMS,
  WALL_HEIGHT,
  WALL_RUNS,
  WALL_THICKNESS,
} from './HospitalLayout';
import type { DoorDef, Rect, WallRun } from './HospitalLayout';
import { HospitalMaterials } from './HospitalMaterials';
import { HospitalTargets } from './HospitalTargets';
import { ALL_PROPS } from './HospitalPlacements';
import { FOOTPRINTS, partsOf } from './HospitalProps';
import type { MaterialKey, PropKind, PropPlacement } from './HospitalProps';
import { buildDeadTree } from './HospitalCourtyard';
import { hasPropModel, HospitalPropModels } from './HospitalPropModels';

const ENTRANCE_ID = 'MAIN_ENTRANCE';

/** Edge of one render chunk (metres). */
const CHUNK_SIZE = 24;

/** World size covered by one texture repeat (metres). */
const TEXTURE_TILE = 2;

/** Plan (x, y) to world (x, z). North is -Z. */
const worldZ = (y: number): number => -y;

/** True when a door opening lies on the building's outer shell, so one side of it is outside. */
export const isExteriorDoor = (door: DoorDef): boolean =>
  door.orient === 'h' ? door.line === 0 || door.line === MAP_DEPTH : door.line === 0 || door.line === MAP_WIDTH;

/**
 * HospitalBlockout — builds MAP_002 from the HospitalLayout and HospitalPlacements data: floors, walls with
 * door openings and lintels, ceilings and every prop. Static boxes are merged per material, so the whole
 * hospital costs one draw call per material. Every solid box has a fixed Rapier collider.
 *
 * The class keeps its Phase 1 name; it now builds the Phase 2 environment (no longer grey boxes).
 */
export class HospitalBlockout {
  readonly root = new Group();
  readonly materials = new HospitalMaterials();
  /** Props that anomalies may change (built as separate objects, not merged). */
  readonly targets = new HospitalTargets();

  private readonly physics: PhysicsWorld;
  private readonly showMarkers: boolean;
  /** Merged per material and per map chunk, so the camera and the flashlight shadow can skip far chunks. */
  private readonly batches = new Map<string, { material: Material; geometries: BufferGeometry[]; modelKind: PropKind | undefined }>();
  /** Imported models for beds, wheelchairs, IV stands and bench rows (they load after the map is built). */
  readonly models = new HospitalPropModels();
  private readonly merged: BufferGeometry[] = [];
  private readonly markerGeometries: BufferGeometry[] = [];
  private readonly markerMaterials: Material[] = [];
  private readonly targetGeometries: BufferGeometry[] = [];

  /** `showMarkers` draws the elevator and player spawn markers (a debug view; off in normal play). */
  constructor(physics: PhysicsWorld, showMarkers = false) {
    this.physics = physics;
    this.showMarkers = showMarkers;
    this.root.name = 'AbandonedHospitalGeometry';
    this.buildFloors();
    this.buildCeilings();
    this.buildWalls();
    this.buildLintels();
    this.buildCourtyard();
    this.buildExteriorDoors();
    this.buildProps();
    this.flush();
    this.root.add(this.models.root);
    // Only in a browser: tests build the map without a page to load files from.
    if (typeof window !== 'undefined') void this.models.load();
  }

  get drawBatchCount(): number {
    return this.merged.length;
  }

  dispose(): void {
    this.models.dispose();
    this.root.removeFromParent();
    this.merged.forEach((g) => g.dispose());
    this.markerGeometries.forEach((g) => g.dispose());
    this.targetGeometries.forEach((g) => g.dispose());
    this.markerMaterials.forEach((m) => m.dispose());
    this.materials.dispose();
  }

  private buildFloors(): void {
    // The Main Entrance stands inside Main Lobby's footprint and shares its floor and ceiling.
    for (const r of ROOMS) if (r.id !== ENTRANCE_ID) this.addFloor(r.rect, this.materials.floor(r.zone));
    for (const c of CORRIDORS) this.addFloor(c.rect, this.materials.floor(c.zone ?? 'corridor'));
  }

  private buildCeilings(): void {
    const y = WALL_HEIGHT + CEILING_THICKNESS / 2;
    const rects = [...ROOMS.filter((r) => r.id !== ENTRANCE_ID).map((r) => r.rect), ...CORRIDORS.map((c) => c.rect)];
    for (const rect of rects) {
      const sizeX = rect.x1 - rect.x0;
      const sizeZ = rect.y1 - rect.y0;
      this.addBox((rect.x0 + rect.x1) / 2, y, worldZ((rect.y0 + rect.y1) / 2), sizeX, CEILING_THICKNESS, sizeZ, this.materials.ceiling, true);
    }
  }

  private buildWalls(): void {
    for (const run of WALL_RUNS) this.addWall(run);
  }

  /** The wall above every door opening, so a door is a real door and not a slot to the ceiling. */
  private buildLintels(): void {
    const height = WALL_HEIGHT - DOOR_HEIGHT;
    const cy = DOOR_HEIGHT + height / 2;
    for (const door of DOORS) this.addLintel(door, cy, height);
  }

  /**
   * A door in the outer shell (the Main Entrance's south door) leads outside, where there is no floor. It is built
   * closed, as a solid leaf with a collider, so the player sees an exit but cannot walk out and fall off the map.
   */
  private buildExteriorDoors(): void {
    for (const door of DOORS) {
      if (!isExteriorDoor(door)) continue;
      const material = this.materials.doorLeaf;
      const cy = DOOR_HEIGHT / 2;
      if (door.orient === 'h') {
        this.addBox(door.center, cy, worldZ(door.line), door.width, DOOR_HEIGHT, WALL_THICKNESS, material, true);
      } else {
        this.addBox(door.line, cy, worldZ(door.center), WALL_THICKNESS, DOOR_HEIGHT, door.width, material, true);
      }
    }
  }

  /** The courtyard: dead ground open to the sky behind four window walls. The glass is solid, so nobody walks in. */
  private buildCourtyard(): void {
    const m = this.materials;
    this.addFloor(COURTYARD, m.soil);
    const sill = 0.4;
    const head = 3.2;
    for (const g of GLASS_RUNS) {
      const length = g.to - g.from;
      const mid = (g.from + g.to) / 2;
      // `along` runs with the window, so one description serves both directions.
      const add = (along: number, cy: number, size: number, h: number, depth: number, material: Material, collide = false): void => {
        if (g.orient === 'h') this.addBox(along, cy, worldZ(g.line), size, h, depth, material, collide);
        else this.addBox(g.line, cy, worldZ(along), depth, h, size, material, collide);
      };
      const inner = length - WALL_THICKNESS;
      add(mid, sill / 2, inner, sill, WALL_THICKNESS - 0.02, m.lintel, true);
      add(mid, (head + WALL_HEIGHT) / 2, inner, WALL_HEIGHT - head, WALL_THICKNESS - 0.02, m.lintel, true);
      add(mid, (sill + head) / 2, inner, head - sill, 0.03, m.windowGlass, true);
      const bays = Math.round(length / 2);
      for (let i = 1; i < bays; i += 1) add(g.from + (length * i) / bays, (sill + head) / 2, 0.07, head - sill, 0.1, m.rust);
    }
    for (const x of [COURTYARD.x0, COURTYARD.x1]) {
      for (const y of [COURTYARD.y0, COURTYARD.y1]) this.addBox(x, WALL_HEIGHT / 2, worldZ(y), WALL_THICKNESS, WALL_HEIGHT, WALL_THICKNESS, m.lintel, true);
    }
    for (const geometry of buildDeadTree(46.5, worldZ(28))) this.queue(m.bark, geometry);
  }

  private buildProps(): void {
    for (const p of ALL_PROPS) this.addProp(p);
  }

  private addFloor(r: Rect, material: Material): void {
    const sizeX = r.x1 - r.x0;
    const sizeZ = r.y1 - r.y0;
    this.addBox((r.x0 + r.x1) / 2, -0.25, worldZ((r.y0 + r.y1) / 2), sizeX, 0.5, sizeZ, material, true);
  }

  private addWall(run: WallRun): void {
    const material = this.materials.wall(run.zone);
    const from = run.from - this.cornerReach(run, run.from);
    const to = run.to + this.cornerReach(run, run.to);
    const length = to - from;
    const mid = (from + to) / 2;
    if (run.orient === 'h') {
      this.addBox(mid, WALL_HEIGHT / 2, worldZ(run.line), length, WALL_HEIGHT, WALL_THICKNESS, material, true);
    } else {
      this.addBox(run.line, WALL_HEIGHT / 2, worldZ(mid), WALL_THICKNESS, WALL_HEIGHT, length, material, true);
    }
  }

  /** Extra length that closes the notch where an east-west wall ends at a corner (0 at a doorway or where the wall goes on). */
  private cornerReach(run: WallRun, end: number): number {
    if (run.orient !== 'h') return 0;
    const atDoor = DOORS.some((d) => d.orient === 'h' && d.line === run.line && (d.center - d.width / 2 === end || d.center + d.width / 2 === end));
    const goesOn = WALL_RUNS.some((w) => w !== run && w.orient === 'h' && w.line === run.line && (w.from === end || w.to === end));
    return atDoor || goesOn ? 0 : WALL_THICKNESS / 2 - 0.002;
  }

  private addLintel(door: DoorDef, cy: number, height: number): void {
    const material = this.materials.lintel;
    if (door.orient === 'h') {
      this.addBox(door.center, cy, worldZ(door.line), door.width, height, WALL_THICKNESS, material, true);
    } else {
      this.addBox(door.line, cy, worldZ(door.center), WALL_THICKNESS, height, door.width, material, true);
    }
  }

  private addProp(p: PropPlacement): void {
    if (p.target) {
      this.addTargetProp(p, p.target);
      return;
    }
    const fp = FOOTPRINTS[p.kind];
    const cos = Math.cos(p.rot);
    const sin = Math.sin(p.rot);
    // Kinds with an imported model keep their boxes in batches of their own, hidden once the model is in.
    const modelKind = hasPropModel(p.kind) ? p.kind : undefined;
    if (modelKind) this.models.addPlacement(p);
    for (const part of partsOf(p.kind, p.variant)) {
      // Local (u, v) to plan, then to world (x, -y). A plan angle is a positive rotation about the world Y axis.
      const px = p.x + part.cu * cos - part.cv * sin;
      const py = p.y + part.cu * sin + part.cv * cos;
      const geometry = new BoxGeometry(part.su, part.sh, part.sv);
      geometry.rotateY(p.rot);
      geometry.translate(px, p.lift + part.ch, worldZ(py));
      this.queue(this.materialFor(part.m), geometry, modelKind);
    }
    if (fp.collide) {
      const half = p.rot / 2;
      const R = this.physics.rapier;
      this.physics.world.createCollider(
        R.ColliderDesc.cuboid(fp.w / 2, fp.h / 2, fp.d / 2)
          .setTranslation(p.x, p.lift + fp.h / 2, worldZ(p.y))
          .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }),
      );
    }
  }

  /** A prop an anomaly can change: its own object (one mesh per material) and its own collider. */
  private addTargetProp(p: PropPlacement, targetId: string): void {
    const fp = FOOTPRINTS[p.kind];
    const group = new Group();
    group.name = targetId;
    group.position.set(p.x, p.lift, worldZ(p.y));
    group.rotation.y = p.rot;
    const byMaterial = new Map<MaterialKey, BufferGeometry[]>();
    for (const part of partsOf(p.kind, p.variant)) {
      const geometry = new BoxGeometry(part.su, part.sh, part.sv);
      geometry.translate(part.cu, part.ch, -part.cv);
      const list = byMaterial.get(part.m);
      if (list) list.push(geometry);
      else byMaterial.set(part.m, [geometry]);
    }
    for (const [key, geometries] of byMaterial) {
      const merged = mergeGeometries(geometries, false);
      geometries.forEach((g) => g.dispose());
      if (!merged) continue;
      this.targetGeometries.push(merged);
      const mesh = new Mesh(merged, this.materialFor(key));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.root.add(group);
    if (hasPropModel(p.kind)) this.models.addTarget(p, group);
    let collider = null;
    if (fp.collide) {
      const half = p.rot / 2;
      const R = this.physics.rapier;
      collider = this.physics.world.createCollider(
        R.ColliderDesc.cuboid(fp.w / 2, fp.h / 2, fp.d / 2)
          .setTranslation(p.x, p.lift + fp.h / 2, worldZ(p.y))
          .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }),
      );
    }
    this.targets.register({
      id: targetId,
      object: group,
      collider,
      home: { x: p.x, y: p.lift, z: worldZ(p.y), yaw: p.rot },
      extra: p.hidden ?? false,
    });
  }

  private materialFor(key: MaterialKey): Material {
    const m = this.materials;
    switch (key) {
      case 'steel':
        return m.steel;
      case 'rust':
        return m.rust;
      case 'wood':
        return m.wood;
      case 'plastic':
        return m.plastic;
      case 'fabric':
        return m.fabric;
      case 'fabricStained':
        return m.fabricStained;
      case 'curtain':
        return m.curtain;
      case 'paper':
        return m.paper;
      case 'cardboard':
        return m.cardboard;
      case 'locker':
        return m.locker;
      case 'white':
        return m.white;
      case 'dark':
        return m.dark;
      case 'glass':
        return m.glass;
      case 'mirror':
        return m.mirror;
      case 'screen':
        return m.screen;
      case 'exitSign':
        return m.exitSign;
      case 'indicator':
        return m.indicator;
    }
  }

  /** Queue a box for merged rendering and (optionally) create its collider. */
  private addBox(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, material: Material, collide: boolean): void {
    const geometry = new BoxGeometry(sx, sy, sz);
    scaleBoxUVs(geometry, sx, sy, sz);
    geometry.translate(cx, cy, cz);
    this.queue(material, geometry);
    if (collide) {
      const R = this.physics.rapier;
      this.physics.world.createCollider(R.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2).setTranslation(cx, cy, cz));
    }
  }

  /** `modelKind`: the box belongs to a prop kind with an imported model (batched apart, see HospitalPropModels). */
  private queue(material: Material, geometry: BufferGeometry, modelKind?: PropKind): void {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    const cx = box ? Math.floor((box.min.x + box.max.x) / 2 / CHUNK_SIZE) : 0;
    const cz = box ? Math.floor((box.min.z + box.max.z) / 2 / CHUNK_SIZE) : 0;
    const key = `${material.uuid}|${cx}|${cz}|${modelKind ?? ''}`;
    const entry = this.batches.get(key);
    if (entry) entry.geometries.push(geometry);
    else this.batches.set(key, { material, geometries: [geometry], modelKind });
  }

  /** Merge queued boxes into one mesh per material. */
  private flush(): void {
    for (const { material, geometries, modelKind } of this.batches.values()) {
      const geometry = mergeGeometries(geometries, false);
      geometries.forEach((g) => g.dispose());
      if (!geometry) continue;
      this.merged.push(geometry);
      const mesh = new Mesh(geometry, material);
      mesh.name = `hospital_batch_${this.merged.length}`;
      // Everything casts and receives the flashlight's shadows, except see-through glass and light leaks.
      mesh.castShadow = material !== this.materials.windowGlass;
      mesh.receiveShadow = true;
      this.root.add(mesh);
      if (modelKind) this.models.addFallback(modelKind, mesh);
    }
    this.batches.clear();
    if (this.showMarkers) this.addMarkers();
  }

  /** Spawn markers: gold for the four elevator spawns, blue for the four player spawns. Visual only. */
  private addMarkers(): void {
    const elevator = this.markerMaterial(0xc9a23a);
    for (const e of ELEVATOR_SPAWNS) this.addMarker(e.x, e.y, 0.1, elevator);
    const player = this.markerMaterial(0x6fb7c4);
    for (const p of PLAYER_SPAWNS) this.addMarker(p.x, p.y, 0.05, player);
  }

  private addMarker(x: number, y: number, height: number, material: Material): void {
    const geometry = new BoxGeometry(0.6, height, 0.6);
    this.markerGeometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, height / 2, worldZ(y));
    this.root.add(mesh);
  }

  private markerMaterial(color: number): Material {
    const material = new MeshBasicMaterial({ color });
    this.markerMaterials.push(material);
    return material;
  }
}

/** Scale the UVs of a box so a texture repeats once per TEXTURE_TILE metres on every face. */
function scaleBoxUVs(geometry: BoxGeometry, sx: number, sy: number, sz: number): void {
  const uv = geometry.attributes.uv;
  if (!uv) return;
  const faceSizes: ReadonlyArray<readonly [number, number]> = [
    [sz, sy],
    [sz, sy],
    [sx, sz],
    [sx, sz],
    [sx, sy],
    [sx, sy],
  ];
  faceSizes.forEach(([w, h], face) => {
    for (let v = 0; v < 4; v += 1) {
      const i = face * 4 + v;
      uv.setXY(i, (uv.getX(i) * w) / TEXTURE_TILE, (uv.getY(i) * h) / TEXTURE_TILE);
    }
  });
  uv.needsUpdate = true;
}
