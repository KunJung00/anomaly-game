import { BoxGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, SRGBColorSpace } from 'three';
import type { BufferGeometry, Material } from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { ELEVATOR_FACING, ELEVATOR_IDS, elevatorPosition } from '../../../hospital/elevator/ElevatorSpawn';
import type { ElevatorId } from '../../../hospital/elevator/ElevatorSpawn';
import { ElevatorDoor } from '../../../hospital/elevator/ElevatorDoor';
import type { Floor } from '../../../hospital/elevator/ElevatorVote';
import type { PhysicsWorld } from '../../../physics/PhysicsWorld';

/** Outer size of the cab (metres) and the height of its walls. */
const SIZE = 2.4;
const HALF = SIZE / 2;
const WALL = 0.12;
const HEIGHT = 2.7;
const DOOR_HEIGHT = 2.3;
const OPENING = 1.4;
const LEAF_WIDTH = OPENING / 2 + 0.02;

type ButtonState = 'idle' | 'selected';
const AMBER = '#d9a441';

const worldZ = (y: number): number => -y;

/**
 * HospitalElevator — the one elevator of a round. A freestanding cab with a sliding door, an inside panel with
 * two numbered buttons (Floor 1 and Floor 2) and a small status lamp over the door. It stands at one of four
 * approved places; the cab is moved there at the start of each round, and only that place's colliders are enabled.
 *
 * It is not a lift between floors: the hospital has one floor, and the buttons only record the team's decision.
 */
export class HospitalElevator {
  readonly root = new Group();
  readonly door = new ElevatorDoor();

  private readonly physics: PhysicsWorld;
  private readonly leafLeft = new Mesh();
  private readonly leafRight = new Mesh();
  private readonly lamp = new Mesh();
  private readonly lampMaterial = new MeshBasicMaterial({ color: 0x8b2a24 });
  private readonly light = new PointLight(0xd9ecff, 5, 4.5, 2);
  private readonly buttons: Array<{ floor: Floor; canvas: HTMLCanvasElement; texture: CanvasTexture }> = [];
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  private readonly textures: CanvasTexture[] = [];
  private readonly colliders = new Map<ElevatorId, { fixed: Collider[]; blocker: Collider }>();
  private active: ElevatorId = 'ELEV-A';
  private theta = 0;
  private centre = { x: 0, y: 0 };
  private blockerOn = true;

  constructor(physics: PhysicsWorld) {
    this.physics = physics;
    this.root.name = 'HospitalElevator';
    this.buildCab();
    this.buildPanel();
    this.buildColliders();
    this.setActive('ELEV-A');
  }

  get activeId(): ElevatorId {
    return this.active;
  }

  /** Plan position of the cab's centre. */
  get position(): { x: number; y: number } {
    return { ...this.centre };
  }

  /** Move the cab to a place for the new round, with the doors shut and the buttons reset. */
  setActive(id: ElevatorId): void {
    this.active = id;
    this.centre = elevatorPosition(id);
    this.theta = ELEVATOR_FACING[id] === 'N' ? 0 : Math.PI;
    this.root.position.set(this.centre.x, 0, worldZ(this.centre.y));
    this.root.rotation.y = this.theta;
    this.door.reset('closed');
    this.applyDoor();
    this.setButtons(null);
    for (const [colliderId, set] of this.colliders) {
      for (const c of set.fixed) c.setEnabled(colliderId === id);
      set.blocker.setEnabled(colliderId === id);
    }
    this.blockerOn = true;
    this.setLamp('closed');
  }

  openDoors(): void {
    this.door.open();
  }

  closeDoors(): void {
    this.door.close();
  }

  /** Light up the button of the chosen floor (null = none). */
  setButtons(selected: Floor | null): void {
    for (const b of this.buttons) this.drawButton(b.canvas, b.floor, b.floor === selected ? 'selected' : 'idle', b.texture);
  }

  /** Plan position to cab-local coordinates (u across the door, v toward the door). */
  toLocal(x: number, y: number): { u: number; v: number } {
    const dx = x - this.centre.x;
    const dy = y - this.centre.y;
    const cos = Math.cos(this.theta);
    const sin = Math.sin(this.theta);
    return { u: dx * cos + dy * sin, v: -dx * sin + dy * cos };
  }

  isInside(x: number, y: number): boolean {
    const { u, v } = this.toLocal(x, y);
    return Math.abs(u) < HALF - 0.15 && Math.abs(v) < HALF - 0.15;
  }

  /** In front of the door, outside the cab: close enough to call or open it. */
  isNearDoor(x: number, y: number): boolean {
    const { u, v } = this.toLocal(x, y);
    return Math.abs(u) < OPENING / 2 + 0.7 && v > HALF - 0.2 && v < HALF + 1.8;
  }

  /** Someone stands in the doorway, where closing the doors would catch them. */
  isInDoorway(x: number, y: number): boolean {
    const { u, v } = this.toLocal(x, y);
    return Math.abs(u) < OPENING / 2 + 0.3 && Math.abs(v - HALF) < 0.6;
  }

  update(dt: number): void {
    this.door.update(dt);
    this.applyDoor();
    if (this.door.state === 'open') this.setLamp('open');
    else if (this.door.state === 'closed') this.setLamp('closed');
    else this.setLamp('moving');
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.light.dispose();
    for (const set of this.colliders.values()) {
      for (const c of [...set.fixed, set.blocker]) this.physics.world.removeCollider(c, false);
    }
    this.colliders.clear();
  }

  private applyDoor(): void {
    const slide = this.door.amount * (OPENING / 2 + 0.05);
    this.leafLeft.position.x = -(LEAF_WIDTH / 2) - slide;
    this.leafRight.position.x = LEAF_WIDTH / 2 + slide;
    const block = this.door.blocking;
    if (block !== this.blockerOn) {
      this.blockerOn = block;
      this.colliders.get(this.active)?.blocker.setEnabled(block);
    }
  }

  private setLamp(state: 'closed' | 'open' | 'moving'): void {
    this.lampMaterial.color.setHex(state === 'open' ? 0x3f8f62 : state === 'moving' ? 0xc9a23a : 0x8b2a24);
  }

  private box(w: number, h: number, d: number, material: Material, x: number, y: number, z: number): Mesh {
    const geometry = new BoxGeometry(w, h, d);
    this.geometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    // Local frame: u = x, v = -z (so +v, the door side, is toward -z like plan north).
    mesh.position.set(x, y, -z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    return mesh;
  }

  private mat(color: number, extra: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}): MeshStandardMaterial {
    const material = new MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.5, ...extra });
    this.materials.push(material);
    return material;
  }

  private buildCab(): void {
    const steel = this.mat(0x59636a);
    const dark = this.mat(0x2a2f32);
    const floor = this.mat(0x2d3235, { roughness: 0.8, metalness: 0.2 });
    this.box(SIZE, 0.1, SIZE, floor, 0, 0.05, 0);
    this.box(SIZE, HEIGHT, WALL, steel, 0, HEIGHT / 2, -(HALF - WALL / 2)); // back
    this.box(WALL, HEIGHT, SIZE, steel, -(HALF - WALL / 2), HEIGHT / 2, 0); // left
    this.box(WALL, HEIGHT, SIZE, steel, HALF - WALL / 2, HEIGHT / 2, 0); // right
    this.box(SIZE, WALL, SIZE, dark, 0, HEIGHT + WALL / 2, 0); // roof
    const jamb = (SIZE - OPENING) / 2;
    this.box(jamb, HEIGHT, WALL, steel, -(OPENING / 2 + jamb / 2), HEIGHT / 2, HALF - WALL / 2);
    this.box(jamb, HEIGHT, WALL, steel, OPENING / 2 + jamb / 2, HEIGHT / 2, HALF - WALL / 2);
    this.box(OPENING, HEIGHT - DOOR_HEIGHT, WALL, steel, 0, DOOR_HEIGHT + (HEIGHT - DOOR_HEIGHT) / 2, HALF - WALL / 2);

    const leaf = this.mat(0x6d767c, { roughness: 0.4, metalness: 0.7 });
    for (const mesh of [this.leafLeft, this.leafRight]) {
      const geometry = new BoxGeometry(LEAF_WIDTH, DOOR_HEIGHT, 0.06);
      this.geometries.push(geometry);
      mesh.geometry = geometry;
      mesh.material = leaf;
      mesh.position.set(0, DOOR_HEIGHT / 2, -(HALF - WALL - 0.05));
      mesh.castShadow = true;
      this.root.add(mesh);
    }

    const lampGeometry = new BoxGeometry(0.22, 0.08, 0.05);
    this.geometries.push(lampGeometry);
    this.materials.push(this.lampMaterial);
    this.lamp.geometry = lampGeometry;
    this.lamp.material = this.lampMaterial;
    this.lamp.position.set(0, HEIGHT - 0.12, -(HALF + 0.02));
    this.root.add(this.lamp);

    const ceilingGeometry = new BoxGeometry(1.2, 0.03, 0.3);
    const ceilingMaterial = new MeshBasicMaterial({ color: 0xdfe8ea });
    this.geometries.push(ceilingGeometry);
    this.materials.push(ceilingMaterial);
    const strip = new Mesh(ceilingGeometry, ceilingMaterial);
    strip.position.set(0, HEIGHT - 0.03, 0);
    this.root.add(strip);
    this.light.position.set(0, HEIGHT - 0.4, 0);
    this.light.castShadow = false;
    this.root.add(this.light);
  }

  /** The panel on the right-hand wall: a dark plate with the Floor 2 button above the Floor 1 button. */
  private buildPanel(): void {
    const plate = this.mat(0x1c1f21, { roughness: 0.7, metalness: 0.3 });
    const panel = this.box(0.04, 0.8, 0.5, plate, HALF - WALL - 0.02, 1.3, 0.2);
    panel.castShadow = false;
    const buttonGeometry = new PlaneGeometry(0.22, 0.22);
    this.geometries.push(buttonGeometry);
    for (const [floor, height] of [[2, 1.5], [1, 1.12]] as const) {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      this.textures.push(texture);
      this.drawButton(canvas, floor, 'idle', texture);
      const material = new MeshBasicMaterial({ map: texture });
      this.materials.push(material);
      const mesh = new Mesh(buttonGeometry, material);
      mesh.position.set(HALF - WALL - 0.045, height, -0.2);
      mesh.rotation.y = -Math.PI / 2; // faces the middle of the cab
      this.root.add(mesh);
      this.buttons.push({ floor, canvas, texture });
    }
  }

  private drawButton(canvas: HTMLCanvasElement, floor: Floor, state: ButtonState, texture: CanvasTexture): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#15181a';
    ctx.fillRect(0, 0, 128, 128);
    ctx.beginPath();
    ctx.arc(64, 64, 50, 0, Math.PI * 2);
    ctx.fillStyle = state === 'selected' ? AMBER : '#2c3236';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = state === 'selected' ? '#f4d795' : '#6d767c';
    ctx.stroke();
    ctx.fillStyle = state === 'selected' ? '#15181a' : '#aeb9bd';
    ctx.font = 'bold 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(floor), 64, 68);
    texture.needsUpdate = true;
  }

  /** Colliders for every possible place: the cab shell and a blocker across the doorway. Only one set is enabled. */
  private buildColliders(): void {
    const R = this.physics.rapier;
    for (const id of ELEVATOR_IDS) {
      const centre = elevatorPosition(id);
      const theta = ELEVATOR_FACING[id] === 'N' ? 0 : Math.PI;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const make = (u: number, v: number, sizeU: number, sizeV: number, y0: number, y1: number): Collider => {
        const px = centre.x + u * cos - v * sin;
        const py = centre.y + u * sin + v * cos;
        const half = theta / 2;
        return this.physics.world.createCollider(
          R.ColliderDesc.cuboid(sizeU / 2, (y1 - y0) / 2, sizeV / 2)
            .setTranslation(px, (y0 + y1) / 2, worldZ(py))
            .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }),
        );
      };
      const jamb = (SIZE - OPENING) / 2;
      const fixed = [
        make(0, -(HALF - WALL / 2), SIZE, WALL, 0, HEIGHT),
        make(-(HALF - WALL / 2), 0, WALL, SIZE, 0, HEIGHT),
        make(HALF - WALL / 2, 0, WALL, SIZE, 0, HEIGHT),
        make(-(OPENING / 2 + jamb / 2), HALF - WALL / 2, jamb, WALL, 0, HEIGHT),
        make(OPENING / 2 + jamb / 2, HALF - WALL / 2, jamb, WALL, 0, HEIGHT),
      ];
      const blocker = make(0, HALF - WALL - 0.05, OPENING, 0.08, 0, DOOR_HEIGHT);
      this.colliders.set(id, { fixed, blocker });
    }
  }
}
