import { BoxGeometry, Group, Mesh } from 'three';
import type { BufferGeometry, Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PhysicsWorld } from '../../../physics/PhysicsWorld';
import type { StationMaterials } from './StationMaterials';
import {
  CEILING_THICKNESS,
  CEILINGS,
  DOOR_HEIGHT,
  FLOORS,
  PLATFORM_EDGE_X,
  WALL_HEIGHT,
  WALL_THICKNESS,
  WALLS,
  WINDOW_SILL,
  WINDOW_TOP,
} from './StationLayout';
import type { OpeningDef, WallDef } from './StationLayout';

/** World size covered by one texture repeat (metres). */
const TEXTURE_TILE = 2;

/**
 * StationBuilder — turns StationLayout data into meshes and fixed Rapier
 * colliders. Static boxes are merged per material, so the whole station's
 * architecture costs one draw call per material. Every solid box has a
 * matching collider (except the safety line, which is visual only).
 *
 * STATUS: procedural architecture from boxes (walls, floors, ceilings, door
 * lintels). Door leaves, turnstiles and other modules are not built yet.
 */
export class StationBuilder {
  readonly root = new Group();

  private readonly physics: PhysicsWorld;
  private readonly materials: StationMaterials;
  private readonly batches = new Map<Material, BufferGeometry[]>();
  private readonly merged: BufferGeometry[] = [];

  constructor(physics: PhysicsWorld, materials: StationMaterials) {
    this.physics = physics;
    this.materials = materials;
    this.root.name = 'AbandonedStationGeometry';
    this.buildFloors();
    this.buildCeilings();
    for (const wall of WALLS) {
      this.buildWall(wall);
    }
    this.buildPlatformEdge();
    this.flush();
  }

  get drawBatchCount(): number {
    return this.merged.length;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.merged.forEach((g) => g.dispose());
  }

  private buildFloors(): void {
    for (const floor of FLOORS) {
      const r = floor.rect;
      this.addBox(
        (r.minX + r.maxX) / 2,
        floor.top - floor.thickness / 2,
        (r.minZ + r.maxZ) / 2,
        r.maxX - r.minX,
        floor.thickness,
        r.maxZ - r.minZ,
        this.materials.floor(floor.surface),
      );
    }
  }

  private buildCeilings(): void {
    for (const r of CEILINGS) {
      this.addBox(
        (r.minX + r.maxX) / 2,
        WALL_HEIGHT + CEILING_THICKNESS / 2,
        (r.minZ + r.maxZ) / 2,
        r.maxX - r.minX,
        CEILING_THICKNESS,
        r.maxZ - r.minZ,
        this.materials.ceiling,
      );
    }
  }

  private buildWall(wall: WallDef): void {
    const material = this.materials.wall(wall.style);
    const openings = [...wall.openings].sort((a, b) => a.center - b.center);
    const half = WALL_THICKNESS / 2;
    let cursor = wall.from - half;
    for (const opening of openings) {
      const lo = opening.center - opening.width / 2;
      const hi = opening.center + opening.width / 2;
      this.wallSegment(wall, cursor, lo, 0, WALL_HEIGHT, material);
      this.buildOpening(wall, opening, lo, hi, material);
      cursor = hi;
    }
    this.wallSegment(wall, cursor, wall.to + half, 0, WALL_HEIGHT, material);
  }

  private buildOpening(wall: WallDef, opening: OpeningDef, lo: number, hi: number, wallMaterial: Material): void {
    const m = this.materials;
    if (opening.kind === 'door') {
      this.wallSegment(wall, lo, hi, DOOR_HEIGHT, WALL_HEIGHT, m.lintel);
    } else if (opening.kind === 'window') {
      this.wallSegment(wall, lo, hi, 0, WINDOW_SILL, wallMaterial);
      this.wallSegment(wall, lo, hi, WINDOW_TOP, WALL_HEIGHT, m.lintel);
      this.wallSegment(wall, lo, hi, WINDOW_SILL, WINDOW_TOP, m.glass, 0.06);
    } else {
      // Sealed: a closed door or gate that fills the opening.
      this.wallSegment(wall, lo, hi, 0, DOOR_HEIGHT, m.sealedMetal);
      this.wallSegment(wall, lo, hi, DOOR_HEIGHT, WALL_HEIGHT, m.lintel);
    }
  }

  /** Safety line plus an invisible barrier that keeps players off the tracks. */
  private buildPlatformEdge(): void {
    this.addBox(PLATFORM_EDGE_X - 0.4, 0.01, -4, 0.2, 0.02, 16, this.materials.safetyLine, false);
    this.addCollider(PLATFORM_EDGE_X + 0.15, 1.5, -4, 0.3, 3, 16);
  }

  private wallSegment(
    wall: WallDef,
    a0: number,
    a1: number,
    y0: number,
    y1: number,
    material: Material,
    thickness = WALL_THICKNESS,
  ): void {
    if (a1 - a0 <= 1e-6 || y1 - y0 <= 1e-6) {
      return;
    }
    const length = a1 - a0;
    const mid = (a0 + a1) / 2;
    const cy = (y0 + y1) / 2;
    const height = y1 - y0;
    if (wall.axis === 'x') {
      this.addBox(mid, cy, wall.line, length, height, thickness, material);
    } else {
      this.addBox(wall.line, cy, mid, thickness, height, length, material);
    }
  }

  /** Queue a box for merged rendering and (optionally) create its collider. */
  private addBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    material: Material,
    collide = true,
  ): void {
    const geometry = new BoxGeometry(sx, sy, sz);
    scaleBoxUVs(geometry, sx, sy, sz);
    geometry.translate(cx, cy, cz);
    const list = this.batches.get(material);
    if (list) {
      list.push(geometry);
    } else {
      this.batches.set(material, [geometry]);
    }
    if (collide) {
      this.addCollider(cx, cy, cz, sx, sy, sz);
    }
  }

  private addCollider(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): void {
    const R = this.physics.rapier;
    this.physics.world.createCollider(
      R.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2).setTranslation(cx, cy, cz),
    );
  }

  /** Merge queued boxes into one mesh per material. */
  private flush(): void {
    for (const [material, geometries] of this.batches) {
      const geometry = mergeGeometries(geometries, false);
      geometries.forEach((g) => g.dispose());
      this.merged.push(geometry);
      const mesh = new Mesh(geometry, material);
      mesh.name = `station_batch_${this.merged.length}`;
      this.root.add(mesh);
    }
    this.batches.clear();
  }
}

/**
 * BoxGeometry UVs run 0..1 per face; rescale them to world size so textures
 * keep a constant scale regardless of the box dimensions.
 * Face order: +x, -x, +y, -y, +z, -z (4 vertices each).
 */
function scaleBoxUVs(geometry: BoxGeometry, sx: number, sy: number, sz: number): void {
  const uv = geometry.attributes.uv;
  if (!uv) {
    return;
  }
  const faceSizes: ReadonlyArray<readonly [number, number]> = [
    [sz, sy],
    [sz, sy],
    [sx, sz],
    [sx, sz],
    [sx, sy],
    [sx, sy],
  ];
  faceSizes.forEach(([w, h], face) => {
    for (let v = 0; v < 4; v++) {
      const i = face * 4 + v;
      uv.setXY(i, (uv.getX(i) * w) / TEXTURE_TILE, (uv.getY(i) * h) / TEXTURE_TILE);
    }
  });
  uv.needsUpdate = true;
}
