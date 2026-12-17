import { BoxGeometry, GridHelper, Group, Mesh, MeshStandardMaterial } from 'three';
import type { BufferGeometry, Material } from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { GameMap } from './GameMap';
import { createGreyboxLights } from './GreyboxLighting';

/** Player spawn for the test environment (metres, floor top at y = 0). */
export const GREYBOX_SPAWN = { x: 0, y: 0, z: 12 } as const;

const FLOOR_HALF = 20;
const WALL_HEIGHT = 4;
const WALL_THICKNESS = 0.4;

/**
 * GreyboxEnvironment — Phase 1 test level for movement, collision, steps and
 * camera collision.
 *
 * STATUS: TEST GEOMETRY ONLY. It is not Map 001; the real station layout is
 * built in Phase 2. Every visible box has a matching fixed Rapier collider.
 */
export class GreyboxEnvironment implements GameMap {
  readonly root = new Group();
  readonly spawn = GREYBOX_SPAWN;

  private readonly physics: PhysicsWorld;
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];

  private readonly floorMaterial = this.track(
    new MeshStandardMaterial({ color: 0x4a4d4a, roughness: 0.95 }),
  );
  private readonly wallMaterial = this.track(
    new MeshStandardMaterial({ color: 0x8a8d88, roughness: 0.9 }),
  );
  private readonly propMaterial = this.track(
    new MeshStandardMaterial({ color: 0x6f7a73, roughness: 0.9 }),
  );
  private readonly stepMaterial = this.track(
    new MeshStandardMaterial({ color: 0xa39a82, roughness: 0.9 }),
  );

  constructor(physics: PhysicsWorld) {
    this.physics = physics;
    this.root.name = 'GreyboxEnvironment';
    this.buildFloorAndBoundary();
    this.buildObstacles();
    this.buildStairs();
    this.buildRoom();
    this.buildLighting();
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((geometry) => geometry.dispose());
    this.materials.forEach((material) => material.dispose());
  }

  private buildFloorAndBoundary(): void {
    const size = FLOOR_HALF * 2;
    this.addBox('floor', 0, -0.5, 0, size, 1, size, this.floorMaterial, false);

    const grid = new GridHelper(size, size, 0x2a2c2a, 0x3a3d3a);
    grid.position.y = 0.01;
    this.root.add(grid);

    const wallY = WALL_HEIGHT / 2;
    const length = size + WALL_THICKNESS * 2;
    this.addBox('wall_n', 0, wallY, -FLOOR_HALF - WALL_THICKNESS / 2, length, WALL_HEIGHT, WALL_THICKNESS, this.wallMaterial);
    this.addBox('wall_s', 0, wallY, FLOOR_HALF + WALL_THICKNESS / 2, length, WALL_HEIGHT, WALL_THICKNESS, this.wallMaterial);
    this.addBox('wall_w', -FLOOR_HALF - WALL_THICKNESS / 2, wallY, 0, WALL_THICKNESS, WALL_HEIGHT, size, this.wallMaterial);
    this.addBox('wall_e', FLOOR_HALF + WALL_THICKNESS / 2, wallY, 0, WALL_THICKNESS, WALL_HEIGHT, size, this.wallMaterial);
  }

  private buildObstacles(): void {
    for (const x of [-6, 6]) {
      for (const z of [-6, 2]) {
        this.addBox(`pillar_${x}_${z}`, x, 2, z, 0.8, 4, 0.8, this.propMaterial);
      }
    }
    this.addBox('crate_large', 4, 0.75, -12, 2.5, 1.5, 2, this.propMaterial);
    this.addBox('crate_small', -3, 0.4, -3, 1, 0.8, 1, this.propMaterial);
  }

  /** Five 0.2 m steps leading to a 1 m platform (tests step handling). */
  private buildStairs(): void {
    const stepCount = 5;
    const stepHeight = 0.2;
    const stepDepth = 0.7;
    const width = 3;
    const startZ = -4;
    const x = -12;
    for (let i = 0; i < stepCount; i++) {
      const height = stepHeight * (i + 1);
      const z = startZ - stepDepth * (i + 0.5);
      this.addBox(`step_${i}`, x, height / 2, z, width, height, stepDepth, this.stepMaterial);
    }
    const platformDepth = 4;
    const platformZ = startZ - stepDepth * stepCount - platformDepth / 2;
    this.addBox('platform', x, (stepHeight * stepCount) / 2, platformZ, width, stepHeight * stepCount, platformDepth, this.stepMaterial);
  }

  /** 6 x 6 room with a 2 m doorway (tests narrow passages and camera collision). */
  private buildRoom(): void {
    const t = WALL_THICKNESS;
    const x0 = 8;
    const x1 = 14;
    const z0 = 4;
    const z1 = 10;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const h = 3;
    const doorHalf = 1;

    // Doorway in the wall facing the spawn (z = z1 side).
    const leftLength = cx - doorHalf - x0;
    const rightLength = x1 - (cx + doorHalf);
    this.addBox('room_s_left', x0 + leftLength / 2, h / 2, z1, leftLength, h, t, this.wallMaterial);
    this.addBox('room_s_right', x1 - rightLength / 2, h / 2, z1, rightLength, h, t, this.wallMaterial);
    this.addBox('room_n', cx, h / 2, z0, x1 - x0 + t, h, t, this.wallMaterial);
    this.addBox('room_w', x0, h / 2, cz, t, h, z1 - z0, this.wallMaterial);
    this.addBox('room_e', x1, h / 2, cz, t, h, z1 - z0, this.wallMaterial);
    this.addBox('room_roof', cx, h + 0.1, cz, x1 - x0 + t, 0.2, z1 - z0 + t, this.wallMaterial);
  }

  private buildLighting(): void {
    this.root.add(...createGreyboxLights(0, 0, FLOOR_HALF + 2));
  }

  /** Create a visible box and (optionally) a matching fixed collider. */
  private addBox(
    name: string,
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    material: Material,
    castShadow = true,
  ): void {
    const geometry = new BoxGeometry(sx, sy, sz);
    this.geometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    this.root.add(mesh);

    const R = this.physics.rapier;
    this.physics.world.createCollider(
      R.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2).setTranslation(cx, cy, cz),
    );
  }

  private track<T extends Material>(material: T): T {
    this.materials.push(material);
    return material;
  }
}
