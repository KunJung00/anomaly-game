import { BoxGeometry, CircleGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import type { GhostId } from './GhostCatalog';
import { GhostSculpt } from './GhostSculpts';

/**
 * GhostModels — the ten ghosts. The detailed figures come from GhostSculpts; the low-poly figures built here are the
 * fallback until those files have loaded. Ten low-poly ghost figures, each with its own silhouette (LEVEL_DESIGN_MAP_002.md section 6.1 and 8).
 * They are built from simple shapes in desaturated, pale or dark materials, so they match the hospital's look and
 * none of them is a recolour of another. A model is visual only: no collider, no physics body.
 *
 * The model's forward direction is -Z (north at rotation 0). The ghost's feet are at the origin.
 */
export interface GhostModel {
  readonly id: GhostId;
  readonly root: Group;
  /** The head, which can turn toward the player on its own. */
  readonly head: Object3D;
  /** 0 = invisible, 1 = fully visible. */
  setAlpha(alpha: number): void;
  /** Idle sway and limb swing. `moving` is true while the ghost walks or crawls. */
  animate(time: number, moving: boolean): void;
  dispose(): void;
}

interface Builder {
  group: Group;
  head: Group;
  /** Limbs that swing while moving. */
  swing: Array<{ node: Object3D; phase: number; amount: number }>;
  materials: MeshStandardMaterial[];
  geometries: BufferGeometry[];
  /** Base opacity of every material, so fading keeps the intended see-through look. */
  base: Map<MeshStandardMaterial, number>;
}

function newBuilder(): Builder {
  return { group: new Group(), head: new Group(), swing: [], materials: [], geometries: [], base: new Map() };
}

function material(b: Builder, color: number, opacity = 0.92, emissive = 0x0b0f10): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color, emissive, roughness: 1, transparent: true, opacity, depthWrite: false });
  b.materials.push(m);
  b.base.set(m, opacity);
  return m;
}

function add(b: Builder, parent: Object3D, geometry: BufferGeometry, m: MeshStandardMaterial, x: number, y: number, z: number): Mesh {
  b.geometries.push(geometry);
  const mesh = new Mesh(geometry, m);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

const box = (w: number, h: number, d: number): BoxGeometry => new BoxGeometry(w, h, d);

/** Shared pieces: two legs and two arms that can swing. */
function limbs(b: Builder, m: MeshStandardMaterial, legH: number, legW: number, armH: number, armW: number, hipY: number, shoulderY: number, shoulderX: number, legX: number): void {
  for (const side of [-1, 1] as const) {
    const leg = new Group();
    leg.position.set(side * legX, hipY, 0);
    add(b, leg, box(legW, legH, legW), m, 0, -legH / 2, 0);
    b.group.add(leg);
    b.swing.push({ node: leg, phase: side > 0 ? 0 : Math.PI, amount: 0.5 });
    const arm = new Group();
    arm.position.set(side * shoulderX, shoulderY, 0);
    add(b, arm, box(armW, armH, armW), m, 0, -armH / 2, 0);
    b.group.add(arm);
    b.swing.push({ node: arm, phase: side > 0 ? Math.PI : 0, amount: 0.35 });
  }
}

/** A wheelchair, used by The Patient and The Silent Patient. */
function wheelchair(b: Builder, steel: MeshStandardMaterial, dark: MeshStandardMaterial, scale = 1): void {
  add(b, b.group, box(0.5 * scale, 0.06, 0.5 * scale), steel, 0, 0.5, 0);
  add(b, b.group, box(0.5 * scale, 0.5, 0.05), steel, 0, 0.78, 0.24 * scale);
  for (const side of [-1, 1] as const) {
    add(b, b.group, box(0.05, 0.62, 0.62), dark, side * 0.3 * scale, 0.31, 0.05);
    add(b, b.group, box(0.04, 0.04, 0.5 * scale), steel, side * 0.26 * scale, 0.66, -0.05);
    add(b, b.group, box(0.05, 0.18, 0.18), dark, side * 0.24 * scale, 0.1, -0.42);
  }
  add(b, b.group, box(0.36 * scale, 0.03, 0.22), steel, 0, 0.2, -0.38);
}

function head(b: Builder, m: MeshStandardMaterial, radius: number, y: number, z = 0): Mesh {
  const mesh = add(b, b.head, new SphereGeometry(radius, 8, 6), m, 0, 0, 0);
  b.head.position.set(0, y, z);
  b.group.add(b.head);
  return mesh;
}

function build(id: GhostId): Builder {
  const b = newBuilder();
  switch (id) {
    case 'faceless': {
      // Tall, thin, black. A smooth head with no face; arms that hang to the knees.
      const dark = material(b, 0x1c2124, 0.95, 0x050707);
      const edge = material(b, 0x3b4448, 0.9, 0x0a0e0f);
      add(b, b.group, box(0.36, 0.95, 0.2), dark, 0, 1.45, 0);
      limbs(b, dark, 0.98, 0.11, 1.15, 0.07, 0.98, 1.88, 0.25, 0.1);
      const skull = head(b, dark, 0.15, 2.0);
      skull.scale.set(0.9, 1.5, 0.95);
      add(b, b.group, box(0.05, 0.5, 0.05), edge, 0, 1.55, -0.11);
      break;
    }
    case 'nurse': {
      const white = material(b, 0xc9cec9);
      const red = material(b, 0x8c2f2a, 0.95);
      const skin = material(b, 0xa7a49a);
      add(b, b.group, new CylinderGeometry(0.16, 0.34, 0.95, 8), white, 0, 0.95, 0);
      add(b, b.group, box(0.3, 0.4, 0.18), white, 0, 1.45, 0);
      limbs(b, white, 0.5, 0.09, 0.75, 0.07, 0.5, 1.62, 0.22, 0.1);
      head(b, skin, 0.12, 1.78);
      add(b, b.head, box(0.26, 0.1, 0.16), white, 0, 0.13, 0);
      add(b, b.head, box(0.06, 0.06, 0.02), red, 0, 0.14, -0.09);
      add(b, b.head, new SphereGeometry(0.06, 6, 5), material(b, 0x2b2a27), 0, 0.02, 0.13);
      break;
    }
    case 'patient': {
      const steel = material(b, 0x59636a, 0.95);
      const dark = material(b, 0x25292b, 0.95);
      const gown = material(b, 0x9fb2bd);
      const skin = material(b, 0xa7a49a);
      wheelchair(b, steel, dark);
      add(b, b.group, box(0.36, 0.5, 0.2), gown, 0, 0.82, 0.1);
      add(b, b.group, box(0.34, 0.12, 0.45), gown, 0, 0.58, -0.1);
      for (const side of [-1, 1] as const) add(b, b.group, box(0.1, 0.5, 0.1), gown, side * 0.12, 0.28, -0.3);
      add(b, b.group, box(0.08, 0.4, 0.08), skin, 0.22, 0.75, -0.05);
      head(b, skin, 0.12, 1.2, -0.02);
      b.head.rotation.x = 0.4; // head bowed
      add(b, b.group, box(0.03, 1.5, 0.03), steel, 0.55, 0.75, 0);
      add(b, b.group, new SphereGeometry(0.1, 6, 5), material(b, 0x9aa6a8, 0.7), 0.55, 1.45, 0);
      break;
    }
    case 'lostChild': {
      const dress = material(b, 0xb7b2a2);
      const skin = material(b, 0xa7a49a);
      const toy = material(b, 0x6a5546, 0.95);
      add(b, b.group, new CylinderGeometry(0.1, 0.22, 0.5, 8), dress, 0, 0.5, 0);
      limbs(b, skin, 0.28, 0.07, 0.4, 0.05, 0.28, 0.72, 0.15, 0.06);
      head(b, skin, 0.15, 0.92); // an oversized head
      add(b, b.group, box(0.14, 0.18, 0.1), toy, 0.2, 0.42, -0.1);
      add(b, b.group, new SphereGeometry(0.05, 5, 4), toy, 0.2, 0.55, -0.1);
      break;
    }
    case 'doctor': {
      const coat = material(b, 0xb0b4ad);
      const dark = material(b, 0x30363a, 0.95);
      const skin = material(b, 0xa7a49a);
      add(b, b.group, box(0.5, 1.15, 0.28), coat, 0, 1.05, 0);
      add(b, b.group, box(0.14, 0.95, 0.02), dark, 0, 1.0, -0.15);
      limbs(b, coat, 0.55, 0.12, 0.85, 0.09, 0.55, 1.58, 0.3, 0.11);
      head(b, skin, 0.13, 1.78);
      for (const side of [-1, 1] as const) add(b, b.head, new TorusGeometry(0.045, 0.008, 5, 8), dark, side * 0.055, 0.02, -0.125);
      const steth = new Mesh(new TorusGeometry(0.13, 0.012, 5, 10), dark);
      steth.position.set(0, 1.52, -0.02);
      steth.rotation.x = Math.PI / 2;
      b.geometries.push(steth.geometry);
      b.group.add(steth);
      add(b, b.group, box(0.22, 0.3, 0.02), material(b, 0x7c7f76), 0.35, 0.95, -0.12);
      break;
    }
    case 'reflection': {
      // A flat double that lives in the mirror: thin plates, no depth.
      const pale = material(b, 0xb9c6c9, 0.7, 0x1a2224);
      add(b, b.group, box(0.5, 0.8, 0.02), pale, 0, 1.2, 0);
      add(b, b.group, box(0.14, 0.8, 0.02), pale, -0.1, 0.4, 0);
      add(b, b.group, box(0.14, 0.8, 0.02), pale, 0.1, 0.4, 0);
      add(b, b.group, box(0.1, 0.75, 0.02), pale, -0.32, 1.15, 0);
      add(b, b.group, box(0.1, 0.75, 0.02), pale, 0.32, 1.15, 0);
      const skull = new Mesh(new CircleGeometry(0.14, 10), pale);
      b.geometries.push(skull.geometry);
      b.head.add(skull);
      b.head.position.set(0, 1.72, 0);
      b.group.add(b.head);
      break;
    }
    case 'forgotten': {
      // Wrapped in a stained sheet, hunched, with dark hollows where the eyes should be.
      const sheet = material(b, 0xb9b8ac, 0.95);
      const hollow = material(b, 0x0e1011, 1);
      const body = new Group();
      body.rotation.x = 0.18;
      b.group.add(body);
      add(b, body, new CylinderGeometry(0.1, 0.4, 1.75, 8), sheet, 0, 0.9, 0);
      add(b, body, new CylinderGeometry(0.13, 0.17, 0.3, 8), sheet, 0, 1.85, 0);
      add(b, body, box(0.06, 0.06, 0.04), hollow, -0.06, 1.88, -0.12);
      add(b, body, box(0.06, 0.06, 0.04), hollow, 0.06, 1.88, -0.12);
      add(b, body, box(0.1, 0.6, 0.1), sheet, -0.32, 1.1, -0.05);
      add(b, body, box(0.1, 0.6, 0.1), sheet, 0.32, 1.1, -0.05);
      b.head.position.set(0, 1.85, 0);
      b.group.add(b.head);
      break;
    }
    case 'crawler': {
      // Low and wrong: long limbs bent the wrong way, a head turned the wrong way round.
      const bone = material(b, 0x9aa3a3, 0.92);
      const dark = material(b, 0x2a2f31, 0.95);
      add(b, b.group, box(0.3, 0.2, 0.7), bone, 0, 0.35, 0);
      add(b, b.group, box(0.34, 0.06, 0.3), dark, 0, 0.47, 0.1);
      for (const [x, z] of [[-0.28, -0.3], [0.28, -0.3], [-0.28, 0.3], [0.28, 0.3]] as const) {
        const limb = new Group();
        limb.position.set(x, 0.42, z);
        add(b, limb, box(0.06, 0.06, 0.55), bone, x > 0 ? 0.12 : -0.12, 0, 0);
        add(b, limb, box(0.06, 0.5, 0.06), bone, x > 0 ? 0.2 : -0.2, -0.22, z > 0 ? 0.25 : -0.25);
        b.group.add(limb);
        b.swing.push({ node: limb, phase: (x > 0) === (z > 0) ? 0 : Math.PI, amount: 0.4 });
      }
      head(b, bone, 0.12, 0.45, -0.5);
      b.head.rotation.z = Math.PI; // upside down
      add(b, b.head, box(0.2, 0.25, 0.02), dark, 0, -0.18, 0.02);
      break;
    }
    case 'surgeon': {
      const scrubs = material(b, 0x6f8f80);
      const white = material(b, 0xc9cec9);
      const steel = material(b, 0xa9b4b8, 0.95);
      const lamp = material(b, 0xdfe8ea, 1, 0xdfe8ea);
      add(b, b.group, box(0.62, 0.7, 0.28), scrubs, 0, 1.45, 0);
      add(b, b.group, box(0.4, 0.55, 0.22), scrubs, 0, 0.95, 0);
      limbs(b, scrubs, 0.7, 0.14, 1.05, 0.1, 0.7, 1.75, 0.4, 0.12);
      head(b, white, 0.13, 1.92);
      add(b, b.head, box(0.26, 0.1, 0.22), scrubs, 0, 0.1, 0);
      add(b, b.head, box(0.18, 0.12, 0.04), white, 0, -0.04, -0.11);
      add(b, b.head, box(0.07, 0.05, 0.04), lamp, 0, 0.1, -0.13);
      add(b, b.group, box(0.025, 0.04, 0.32), steel, 0.4, 0.72, -0.18);
      break;
    }
    case 'silentPatient': {
      // An old, bald, hunched figure under a blanket in a big wheelchair.
      const steel = material(b, 0x59636a, 0.95);
      const dark = material(b, 0x25292b, 0.95);
      const blanket = material(b, 0x7c8479);
      const skin = material(b, 0xa7a49a);
      wheelchair(b, steel, dark, 1.2);
      add(b, b.group, box(0.5, 0.55, 0.26), blanket, 0, 0.82, 0.12);
      add(b, b.group, box(0.56, 0.5, 0.5), blanket, 0, 0.55, -0.2);
      add(b, b.group, box(0.08, 0.35, 0.08), skin, 0.26, 0.55, -0.15);
      head(b, skin, 0.13, 1.18, 0.0);
      b.head.rotation.x = 0.35;
      add(b, b.head, box(0.04, 0.12, 0.04), material(b, 0x8e9294), -0.13, -0.03, 0);
      add(b, b.head, box(0.04, 0.12, 0.04), material(b, 0x8e9294), 0.13, -0.03, 0);
      break;
    }
  }
  return b;
}

export function createGhostModel(id: GhostId): GhostModel {
  const b = build(id);
  const root = new Group();
  root.name = `ghost-${id}`;
  root.add(b.group);
  const sculpt = new GhostSculpt(id, () => {
    b.group.visible = false;
  });
  root.add(sculpt.root);
  for (const mesh of root.children) mesh.traverse((o) => { o.frustumCulled = true; });

  return {
    id,
    root,
    head: b.head,
    setAlpha(alpha: number): void {
      const a = Math.min(1, Math.max(0, alpha));
      root.visible = a > 0.01;
      for (const m of b.materials) m.opacity = (b.base.get(m) ?? 1) * a;
      sculpt.setAlpha(a);
    },
    animate(time: number, moving: boolean): void {
      for (const s of b.swing) s.node.rotation.x = moving ? Math.sin(time * 5 + s.phase) * s.amount : s.node.rotation.x * 0.9;
      if (!moving) b.group.rotation.z = Math.sin(time * 0.9) * 0.012;
      sculpt.animate(time, moving, b.head.rotation.y);
    },
    dispose(): void {
      root.removeFromParent();
      sculpt.dispose();
      b.geometries.forEach((g) => g.dispose());
      b.materials.forEach((m) => m.dispose());
    },
  };
}
