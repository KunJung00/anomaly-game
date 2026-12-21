import { AdditiveBlending, BoxGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, SphereGeometry, Vector3 } from 'three';
import type { BufferGeometry, Material, Object3D } from 'three';
import type { HospitalMaterials } from '../HospitalMaterials';
import type { MaterialKey, PropKind } from '../HospitalProps';
import { partsOf } from '../HospitalProps';
import type { EventObserver } from './EventTrigger';

/** Plan position to world: x stays, world z = -plan y. */
export const worldZ = (y: number): number => -y;

/** True when `at` lies in (prev, now]: a moment in an animation that has just been passed. */
export const crossed = (prev: number, now: number, at: number): boolean => prev < at && now >= at;

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const ease = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
export const easeOut = (x: number): number => 1 - Math.pow(1 - clamp01(x), 3);
export const easeIn = (x: number): number => Math.pow(clamp01(x), 2);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * EventKit — shared materials, shapes and builders for the anomaly event props. It owns everything it creates (one
 * `dispose` frees it all). Hospital surfaces come from HospitalMaterials, so event props look like the rest of the map.
 */
export class EventKit {
  readonly m: HospitalMaterials;
  readonly skin: MeshStandardMaterial;
  readonly skinDark: MeshStandardMaterial;
  readonly sheet: MeshStandardMaterial;
  readonly bone: MeshStandardMaterial;
  readonly blood: MeshStandardMaterial;
  readonly amber: MeshStandardMaterial;
  readonly black: MeshBasicMaterial;
  readonly shadow: MeshBasicMaterial;
  readonly glow: MeshBasicMaterial;
  readonly frost: MeshBasicMaterial;
  readonly lampOn: MeshBasicMaterial;
  readonly lampCone: MeshBasicMaterial;
  readonly liquid: MeshStandardMaterial;
  readonly sheerCurtain: MeshStandardMaterial;

  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  private readonly textures: CanvasTexture[] = [];
  private readonly boxCache = new Map<string, BoxGeometry>();

  constructor(materials: HospitalMaterials) {
    this.m = materials;
    this.skin = this.own(new MeshStandardMaterial({ color: 0x9da397, roughness: 1 }));
    this.skinDark = this.own(new MeshStandardMaterial({ color: 0x6f7468, roughness: 1 }));
    this.sheet = this.own(new MeshStandardMaterial({ color: 0xb9bbb2, roughness: 1, side: DoubleSide }));
    this.bone = this.own(new MeshStandardMaterial({ color: 0xcfc8b4, roughness: 0.8 }));
    this.blood = this.own(new MeshStandardMaterial({ color: 0x3f0b0a, roughness: 0.35 }));
    this.amber = this.own(new MeshStandardMaterial({ color: 0x8a5a1c, roughness: 0.25, transparent: true, opacity: 0.85 }));
    this.black = this.own(new MeshBasicMaterial({ color: 0x020303 }));
    this.shadow = this.own(new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.72, depthWrite: false, side: DoubleSide }));
    this.glow = this.own(new MeshBasicMaterial({ color: 0xffffff }));
    this.frost = this.own(new MeshBasicMaterial({ color: 0xdfeff2, transparent: true, opacity: 0, depthWrite: false }));
    this.lampOn = this.own(new MeshBasicMaterial({ color: 0xfff6dc }));
    this.lampCone = this.own(new MeshBasicMaterial({ color: 0xfff2cc, transparent: true, opacity: 0.09, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }));
    this.liquid = this.own(new MeshStandardMaterial({ color: 0x2a1a0c, roughness: 0.1, transparent: true, opacity: 0.85 }));
    this.sheerCurtain = this.own(new MeshStandardMaterial({ color: 0x7e9488, roughness: 1, side: DoubleSide, transparent: true, opacity: 0.93 }));
  }

  own<T extends Material>(material: T): T {
    this.materials.push(material);
    return material;
  }

  texture(canvas: HTMLCanvasElement): CanvasTexture {
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    this.textures.push(t);
    return t;
  }

  /** A shared box geometry of this size (centred on the origin). */
  boxGeometry(w: number, h: number, d: number): BoxGeometry {
    const key = `${w}|${h}|${d}`;
    let g = this.boxCache.get(key);
    if (!g) {
      g = new BoxGeometry(w, h, d);
      this.boxCache.set(key, g);
      this.geometries.push(g);
    }
    return g;
  }

  /** A box mesh added to `parent` with its centre at (x, y, z) in the parent's frame. */
  box(parent: Object3D, material: Material, w: number, h: number, d: number, x = 0, y = 0, z = 0): Mesh {
    const mesh = new Mesh(this.boxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  cylinder(parent: Object3D, material: Material, r: number, h: number, x = 0, y = 0, z = 0, segments = 10): Mesh {
    const g = new CylinderGeometry(r, r, h, segments);
    this.geometries.push(g);
    const mesh = new Mesh(g, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  sphere(parent: Object3D, material: Material, r: number, x = 0, y = 0, z = 0): Mesh {
    const g = new SphereGeometry(r, 10, 8);
    this.geometries.push(g);
    const mesh = new Mesh(g, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  plane(parent: Object3D, material: Material, w: number, h: number, x = 0, y = 0, z = 0): Mesh {
    const g = new PlaneGeometry(w, h);
    this.geometries.push(g);
    const mesh = new Mesh(g, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  material(key: MaterialKey): Material {
    const m = this.m;
    const table: Record<MaterialKey, Material> = {
      steel: m.steel,
      rust: m.rust,
      wood: m.wood,
      plastic: m.plastic,
      fabric: m.fabric,
      fabricStained: m.fabricStained,
      curtain: m.curtain,
      paper: m.paper,
      cardboard: m.cardboard,
      locker: m.locker,
      white: m.white,
      dark: m.dark,
      glass: m.glass,
      mirror: m.mirror,
      screen: m.screen,
      exitSign: m.exitSign,
      indicator: m.indicator,
    };
    return table[key];
  }

  /** A hospital prop (same boxes as the static ones) as a group whose origin is the prop's base centre, front toward -Z. */
  prop(kind: PropKind, variant = 0): Group {
    const g = new Group();
    for (const p of partsOf(kind, variant)) this.box(g, this.material(p.m), p.su, p.sh, p.sv, p.cu, p.ch, -p.cv);
    return g;
  }

  /** A group standing at a plan position, turned by a plan angle (0 = front faces north). */
  anchor(parent: Object3D, x: number, y: number, rot: number, lift = 0): Group {
    const g = new Group();
    g.position.set(x, lift, worldZ(y));
    g.rotation.y = rot;
    parent.add(g);
    return g;
  }

  /** A canvas of the given size (null outside a browser, where event props are not drawn). */
  canvas(w: number, h: number): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
  }
}

/** A lying body built from boxes. The torso pivots at the hips (rotation.x = PI/2 sits it up); the head turns on `neck` (rotation.z). */
export interface Corpse {
  readonly root: Group;
  readonly torso: Group;
  readonly neck: Group;
  readonly armL: Group;
  readonly armR: Group;
}

/**
 * Build a corpse lying on its back, head toward -Z, feet toward +Z, the hips at the origin and the back at y = 0.
 * Shoulders to hips is 0.62 m, hips to heels 0.95 m.
 */
export function buildCorpse(kit: EventKit, skin: Material = kit.skin): Corpse {
  const root = new Group();
  const torso = new Group();
  root.add(torso);
  kit.box(torso, skin, 0.42, 0.2, 0.62, 0, 0.1, -0.31);
  kit.box(torso, kit.skinDark, 0.36, 0.02, 0.4, 0, 0.205, -0.36); // ribs in shadow
  const neck = new Group();
  neck.position.set(0, 0.1, -0.66);
  torso.add(neck);
  kit.box(neck, skin, 0.1, 0.1, 0.08, 0, 0, -0.02);
  kit.box(neck, skin, 0.2, 0.2, 0.25, 0, 0.02, -0.17);
  kit.box(neck, kit.black, 0.12, 0.02, 0.035, 0, 0.125, -0.2); // sunken eyes
  kit.box(neck, kit.black, 0.07, 0.02, 0.03, 0, 0.125, -0.1); // open mouth
  const arm = (side: number): Group => {
    const g = new Group();
    g.position.set(side * 0.27, 0.1, -0.56);
    torso.add(g);
    kit.box(g, skin, 0.09, 0.09, 0.62, 0, 0, 0.31);
    kit.box(g, kit.skinDark, 0.1, 0.05, 0.14, 0, 0, 0.66); // hand
    return g;
  };
  const armL = arm(-1);
  const armR = arm(1);
  for (const side of [-1, 1]) kit.box(root, skin, 0.15, 0.15, 0.95, side * 0.1, 0.08, 0.475);
  return { root, torso, neck, armL, armR };
}

const tmp = new Vector3();

/**
 * Turn a pivot about its local Z axis so the side that faces +Y at rest points toward the player (clamped). Works for a
 * corpse lying down (the face turns sideways) and sitting up (the head turns like a head).
 */
export function faceToward(pivot: Object3D, o: EventObserver, limit = 1.3): number {
  const parent = pivot.parent;
  if (!parent) return 0;
  parent.updateWorldMatrix(true, false);
  tmp.set(o.x, 1.6, worldZ(o.y));
  parent.worldToLocal(tmp);
  const px = tmp.x - pivot.position.x;
  const py = tmp.y - pivot.position.y;
  const phi = Math.atan2(-px, Math.max(0.05, py));
  return Math.max(-limit, Math.min(limit, phi));
}

/** Plan bearing from a point to the player (0 = north). */
export const bearingToObserver = (x: number, y: number, o: EventObserver): number => Math.atan2(o.x - x, o.y - y);

/** A pale handprint (palm and five or seven fingers) drawn on a canvas, for blood, frost or a hand on glass. */
export function drawHand(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, angle: number, color: string, fingers = 5): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, size * 0.25, size * 0.32, size * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let k = 0; k < fingers; k++) {
    const spread = fingers === 5 ? [-0.62, -0.28, 0, 0.26, 0.5][k]! : -0.7 + (1.3 * k) / (fingers - 1);
    const len = size * (k === 0 ? 0.42 : 0.6 - Math.abs(spread) * 0.12);
    ctx.save();
    ctx.rotate(spread * (k === 0 ? 1.4 : 0.55));
    ctx.beginPath();
    ctx.ellipse(0, -size * 0.1 - len / 2, size * 0.075, len / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
