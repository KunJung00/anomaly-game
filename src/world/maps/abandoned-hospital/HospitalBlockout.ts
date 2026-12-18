import { BoxGeometry, Group, HemisphereLight, Mesh, MeshStandardMaterial } from 'three';
import type { BufferGeometry, Material } from 'three';
import type { PhysicsWorld } from '../../../physics/PhysicsWorld';
import {
  CORRIDORS,
  ELEVATOR_SPAWNS,
  PLAYER_SPAWNS,
  ROOMS,
  WALL_HEIGHT,
  WALL_RUNS,
  WALL_THICKNESS,
} from './HospitalLayout';
import type { Rect, WallRun, ZoneId } from './HospitalLayout';

/** Muted blockout colour per zone so the zones read apart from above. */
const ZONE_COLOR: Record<ZoneId, number> = {
  A: 0x7d8587,
  B: 0x5f6e66,
  C: 0x5e7383,
  D: 0x5d6154,
  E: 0x3a4753,
};
const CORRIDOR_COLOR = 0x6b6e6c;
const WALL_COLOR = 0x9a9d98;
const ELEVATOR_COLOR = 0xc9a23a;
const PLAYER_COLOR = 0x6fb7c4;

/** Plan (x, y) to world (x, z). North is -Z. */
const worldZ = (y: number): number => -y;

/**
 * HospitalBlockout — builds MAP_002's grey boxes from HospitalLayout data.
 * Every floor and wall gets a fixed Rapier collider, so the player can walk
 * the floor plan and collide with the walls.
 *
 * STATUS: BLOCKOUT. No ceilings, props or final materials yet.
 */
export class HospitalBlockout {
  readonly root = new Group();

  private readonly physics: PhysicsWorld;
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];

  constructor(physics: PhysicsWorld) {
    this.physics = physics;
    this.root.name = 'AbandonedHospitalBlockout';
    this.buildFloors();
    this.buildWalls();
    this.buildMarkers();
    this.buildLighting();
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((geometry) => geometry.dispose());
    this.materials.forEach((material) => material.dispose());
  }

  private buildFloors(): void {
    for (const r of ROOMS) {
      this.addFloor(r.rect, this.material(ZONE_COLOR[r.zone]));
    }
    for (const c of CORRIDORS) {
      this.addFloor(c.rect, this.material(CORRIDOR_COLOR));
    }
  }

  private buildWalls(): void {
    const wallMaterial = this.material(WALL_COLOR);
    for (const run of WALL_RUNS) {
      this.addWall(run, wallMaterial);
    }
  }

  private buildMarkers(): void {
    const elevatorMaterial = this.material(ELEVATOR_COLOR);
    for (const e of ELEVATOR_SPAWNS) {
      this.addMarker(e.x, e.y, 1.2, elevatorMaterial);
    }
    const playerMaterial = this.material(PLAYER_COLOR);
    for (const p of PLAYER_SPAWNS) {
      this.addMarker(p.x, p.y, 0.4, playerMaterial);
    }
  }

  private buildLighting(): void {
    // Dim fill so the blockout can be read. Flashlight lighting replaces this later.
    this.root.add(new HemisphereLight(0x8fa3a8, 0x101214, 0.6));
  }

  private addFloor(r: Rect, material: Material): void {
    const sizeX = r.x1 - r.x0;
    const sizeZ = r.y1 - r.y0;
    const centerX = (r.x0 + r.x1) / 2;
    const centerZ = worldZ((r.y0 + r.y1) / 2);
    this.addBox(centerX, -0.25, centerZ, sizeX, 0.5, sizeZ, material, true);
  }

  private addWall(run: WallRun, material: Material): void {
    const length = run.to - run.from;
    const mid = (run.from + run.to) / 2;
    if (run.orient === 'h') {
      this.addBox(mid, WALL_HEIGHT / 2, worldZ(run.line), length, WALL_HEIGHT, WALL_THICKNESS, material, true);
    } else {
      this.addBox(run.line, WALL_HEIGHT / 2, worldZ(mid), WALL_THICKNESS, WALL_HEIGHT, length, material, true);
    }
  }

  /** Small visual marker. Markers are not colliders, so the player walks through them. */
  private addMarker(x: number, y: number, height: number, material: Material): void {
    this.addBox(x, height / 2, worldZ(y), 0.6, height, 0.6, material, false);
  }

  private addBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    material: Material,
    collide: boolean,
  ): void {
    const geometry = new BoxGeometry(sx, sy, sz);
    this.geometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(cx, cy, cz);
    this.root.add(mesh);
    if (collide) {
      const R = this.physics.rapier;
      this.physics.world.createCollider(
        R.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2).setTranslation(cx, cy, cz),
      );
    }
  }

  private material(color: number): Material {
    const material = new MeshStandardMaterial({ color, roughness: 0.9 });
    this.materials.push(material);
    return material;
  }
}
