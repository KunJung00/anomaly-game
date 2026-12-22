import { BoxGeometry, Group, Mesh } from 'three';
import type { BufferGeometry, Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Collider } from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../../../physics/PhysicsWorld';
import { doorSpaces, isSpaceOpen, LOCKABLE_ROOMS } from './HospitalAccess';
import type { OpenRooms } from './HospitalAccess';
import { DOOR_HEIGHT, DOORS } from './HospitalLayout';
import type { DoorDef } from './HospitalLayout';

const LEAF_DEPTH = 0.08;
/** How close to a boarded-up door the player gets told about it (metres from its middle). */
const NEAR = 1.8;

interface Lock {
  readonly door: DoorDef;
  readonly spaces: readonly string[];
  readonly root: Group;
  readonly collider: Collider;
}

/**
 * HospitalLocks — the doors of the rooms that are closed in this round: shut, with planks nailed across both sides, and
 * solid. A door is boarded up when either room it joins is closed. Everything is built once and only switched on or off.
 */
export class HospitalLocks {
  readonly root = new Group();

  private readonly physics: PhysicsWorld;
  private readonly locks: Lock[] = [];
  private readonly geometries: BufferGeometry[] = [];

  constructor(physics: PhysicsWorld, leafMaterial: Material, plankMaterial: Material) {
    this.physics = physics;
    this.root.name = 'AbandonedHospitalLocks';
    // Built 1 m wide and stretched to each door: two shut leaves, and three planks on either side.
    const leaves = this.merge([-0.25, 0.25].map((x) => new BoxGeometry(0.494, DOOR_HEIGHT, LEAF_DEPTH).translate(x, DOOR_HEIGHT / 2, 0)));
    const planks = this.merge(
      [-1, 1].flatMap((side) =>
        [[0.75, 0.05], [1.3, -0.07], [1.85, 0.04]].map(([y, tilt]) =>
          new BoxGeometry(0.98, 0.17, 0.035).rotateZ((tilt as number) * side).translate(0, y as number, side * (LEAF_DEPTH / 2 + 0.02)),
        ),
      ),
    );
    const R = physics.rapier;
    for (const door of DOORS) {
      const spaces = doorSpaces(door).filter((s): s is string => s !== null);
      if (!spaces.some((s) => LOCKABLE_ROOMS.includes(s))) continue;
      const root = new Group();
      for (const [geometry, material] of [[leaves, leafMaterial], [planks, plankMaterial]] as const) {
        const mesh = new Mesh(geometry, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        root.add(mesh);
      }
      const across = door.orient === 'h';
      const [x, z] = across ? [door.center, -door.line] : [door.line, -door.center];
      root.position.set(x, 0, z);
      root.rotation.y = across ? 0 : Math.PI / 2;
      root.scale.x = door.width;
      root.visible = false;
      this.root.add(root);
      const half = [door.width / 2, 0.1] as const;
      const collider = physics.world.createCollider(
        R.ColliderDesc.cuboid(across ? half[0] : half[1], DOOR_HEIGHT / 2, across ? half[1] : half[0]).setTranslation(x, DOOR_HEIGHT / 2, z),
      );
      collider.setEnabled(false);
      this.locks.push({ door, spaces, root, collider });
    }
  }

  /** Board up every door of a closed room and clear the others. */
  setOpenRooms(open: OpenRooms): void {
    for (const lock of this.locks) {
      const locked = !lock.spaces.every((s) => isSpaceOpen(open, s));
      lock.root.visible = locked;
      lock.collider.setEnabled(locked);
    }
  }

  isLocked(door: DoorDef): boolean {
    return this.locks.some((l) => l.door === door && l.root.visible);
  }

  /** A plan position is right in front of a boarded-up door. */
  isNear(x: number, y: number): boolean {
    return this.locks.some((l) => l.root.visible && Math.hypot(l.root.position.x - x, -l.root.position.z - y) < NEAR);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    for (const l of this.locks) this.physics.world.removeCollider(l.collider, false);
    this.locks.length = 0;
  }

  private merge(parts: BufferGeometry[]): BufferGeometry {
    const geometry = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    this.geometries.push(geometry);
    return geometry;
  }
}
