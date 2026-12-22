import { BoxGeometry, Group, Mesh } from 'three';
import type { BufferGeometry, Material } from 'three';
import { CORRIDORS, DOOR_HEIGHT, DOORS, spaceIdAt } from './HospitalLayout';
import type { DoorDef } from './HospitalLayout';
import { hashUnit } from './HospitalLightingPlan';

/** Leaves stand ajar, nearly flat against the wall, so the opening stays clear. */
const AJAR_MIN = 1.2; // radians from closed (about 70 degrees)
const AJAR_MAX = 1.75; // about 100 degrees
/** When a ghost moves a door it never closes all the way: it swings to this angle (about 35 degrees). */
const SWING_TO = 0.6;
const SWING_SECONDS = 1.1;

interface Leaf {
  readonly pivot: Group;
  /** +1 or -1: which way the leaf opens. */
  readonly side: number;
  readonly ajar: number;
  readonly door: DoorDef;
  /** Seconds left in a ghost-made swing (0 = at rest). */
  swing: number;
  swingLength: number;
}

/**
 * HospitalDoors — two door leaves in every doorway between a room and a corridor. They stand ajar, which lets
 * light leak out of lit rooms, and a ghost can make a room's doors swing (they never close completely and never
 * block the player: the leaves have no colliders). Purely visual.
 */
export class HospitalDoors {
  readonly root = new Group();

  private readonly leaves = new Map<string, Leaf[]>();
  private readonly geometries: BufferGeometry[] = [];

  constructor(material: Material) {
    this.root.name = 'AbandonedHospitalDoors';
    const leafGeometry = new BoxGeometry(1, DOOR_HEIGHT, 0.05);
    leafGeometry.translate(0.5, DOOR_HEIGHT / 2, 0); // hinge on the left edge of the box
    this.geometries.push(leafGeometry);
    DOORS.forEach((door, index) => this.addDoor(door, index, leafGeometry, material));
  }

  /** Make every door of a room (or corridor) swing toward closed and back. */
  swingSpace(spaceId: string, seconds = SWING_SECONDS * 2): void {
    for (const leaf of this.leaves.get(spaceId) ?? []) {
      leaf.swing = seconds;
      leaf.swingLength = seconds;
    }
  }

  /** Hide the ajar leaves of the doors that are boarded up (HospitalLocks shows those shut). */
  hideWhere(locked: (door: DoorDef) => boolean): void {
    for (const list of this.leaves.values()) for (const leaf of list) leaf.pivot.visible = !locked(leaf.door);
  }

  update(dt: number): void {
    for (const list of this.leaves.values()) {
      for (const leaf of list) {
        let angle = leaf.ajar;
        if (leaf.swing > 0) {
          leaf.swing = Math.max(0, leaf.swing - dt);
          const t = 1 - leaf.swing / leaf.swingLength;
          const k = Math.sin(Math.min(1, t) * Math.PI); // out and back
          angle = leaf.ajar + (SWING_TO - leaf.ajar) * k;
        }
        leaf.pivot.rotation.y = leaf.side * angle;
      }
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
  }

  private addDoor(door: DoorDef, index: number, geometry: BufferGeometry, material: Material): void {
    const probe = (offset: number): string | null =>
      door.orient === 'h' ? spaceIdAt(door.center, door.line + offset) : spaceIdAt(door.line + offset, door.center);
    const a = probe(-0.25);
    const b = probe(0.25);
    if (!a || !b) return;
    const aCorridor = CORRIDORS.some((c) => c.id === a);
    const bCorridor = CORRIDORS.some((c) => c.id === b);
    if (aCorridor === bCorridor) return;
    const room = aCorridor ? b : a;
    const intoRoom = aCorridor ? 1 : -1; // direction of the room, away from the corridor, along the wall's normal
    const half = door.width / 2;
    for (const [n, hinge] of [[0, -half], [1, half]] as const) {
      const pivot = new Group();
      const leaf = new Mesh(geometry, material);
      leaf.scale.x = half; // each leaf covers half the opening
      leaf.castShadow = false;
      leaf.receiveShadow = true;
      pivot.add(leaf);
      // Place the hinge at one jamb; the leaf extends from it toward the middle, then swings into the room.
      if (door.orient === 'h') {
        pivot.position.set(door.center + hinge, 0, -door.line);
        if (hinge > 0) leaf.rotation.y = Math.PI; // the right leaf extends toward the left
      } else {
        pivot.position.set(door.line, 0, -(door.center + hinge));
        leaf.rotation.y = hinge > 0 ? -Math.PI / 2 : Math.PI / 2;
      }
      const ajar = AJAR_MIN + hashUnit(index * 31 + n * 7 + 1) * (AJAR_MAX - AJAR_MIN);
      const side = (door.orient === 'h' ? 1 : -1) * intoRoom * (hinge > 0 ? 1 : -1) * -1;
      this.root.add(pivot);
      const record: Leaf = { pivot, side, ajar, door, swing: 0, swingLength: 1 };
      const list = this.leaves.get(room);
      if (list) list.push(record);
      else this.leaves.set(room, [record]);
      pivot.rotation.y = side * ajar;
    }
  }
}
