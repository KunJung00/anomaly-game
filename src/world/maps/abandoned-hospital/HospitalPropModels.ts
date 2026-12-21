import { Box3, Color, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import type { BufferGeometry, Material, MeshStandardMaterial, Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FOOTPRINTS } from './HospitalProps';
import type { PropKind, PropPlacement } from './HospitalProps';

/**
 * Imported models for some MAP_002 prop kinds (Madduck's "Free Modular 3D hospital environment", see
 * ASSET_REGISTER.md). They replace the look of the box props only: placement, collider, target id and
 * anomaly behaviour stay exactly as in HospitalPlacements and HospitalBlockout.
 *
 * The GLBs are already in metres, base at y = 0, centred, front facing -Z (the props' +v). Until a model has
 * loaded, or when it fails to load, the box version stays visible.
 */
export interface PropModelDef {
  readonly file: string;
  /** footprint: largest uniform scale that fits the footprint's width and depth; height: match the footprint height. */
  readonly fit: 'footprint' | 'height';
}

export const PROP_MODELS: Readonly<Partial<Record<PropKind, PropModelDef>>> = {
  bed: { file: 'bed.glb', fit: 'footprint' },
  wheelchair: { file: 'wheelchair.glb', fit: 'footprint' },
  ivStand: { file: 'iv_stand.glb', fit: 'height' },
  benchRow: { file: 'bench_row.glb', fit: 'footprint' },
};

export function hasPropModel(kind: PropKind): boolean {
  return PROP_MODELS[kind] !== undefined;
}

/** Uniform scale that makes a model of this size fit the prop's footprint. */
export function modelScale(kind: PropKind, size: { x: number; y: number; z: number }): number {
  const fp = FOOTPRINTS[kind];
  if (PROP_MODELS[kind]?.fit === 'height') return fp.h / size.y;
  return Math.min(fp.w / size.x, fp.d / size.z);
}

export function propModelUrl(file: string, base: string): string {
  return `${base}assets/models/hospital/${file}`;
}

/** The textures are clean and bright; a muted tint sits them in the abandoned hospital. Variant 1 is dirtier. */
const TINTS = [new Color(0xa29f94), new Color(0x7a7468)] as const;
/** Same chunk size as HospitalBlockout, so far props can be skipped by the camera. */
const CHUNK_SIZE = 24;

interface TargetSlot {
  readonly placement: PropPlacement;
  readonly group: Group;
}

export class HospitalPropModels {
  readonly root = new Group();
  private readonly placements = new Map<PropKind, PropPlacement[]>();
  private readonly targets = new Map<PropKind, TargetSlot[]>();
  private readonly fallbacks = new Map<PropKind, Object3D[]>();
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  private disposed = false;
  /** Kinds whose model is in the scene (tests and QA). */
  readonly loaded = new Set<PropKind>();

  constructor() {
    this.root.name = 'hospital_prop_models';
  }

  /** A non-target prop drawn as part of a model batch. */
  addPlacement(p: PropPlacement): void {
    push(this.placements, p.kind, p);
  }

  /** A target prop: its group gets the model as a child, so anomalies keep moving and hiding it. */
  addTarget(p: PropPlacement, group: Group): void {
    push(this.targets, p.kind, { placement: p, group });
  }

  /** Box meshes to hide once the model of this kind is in place. */
  addFallback(kind: PropKind, mesh: Object3D): void {
    push(this.fallbacks, kind, mesh);
  }

  /** Load every model in use. Resolves when all have loaded or failed (a failed kind keeps its boxes). */
  async load(base: string = import.meta.env.BASE_URL): Promise<void> {
    const loader = new GLTFLoader();
    const kinds = [...new Set([...this.placements.keys(), ...this.targets.keys()])];
    await Promise.all(
      kinds.map(async (kind) => {
        const def = PROP_MODELS[kind];
        if (!def) return;
        try {
          const gltf = await loader.loadAsync(propModelUrl(def.file, base));
          if (this.disposed) return;
          this.install(kind, gltf.scene);
        } catch {
          /* keep the box version */
        }
      }),
    );
  }

  dispose(): void {
    this.disposed = true;
    this.root.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    for (const m of this.materials) {
      (m as MeshStandardMaterial).map?.dispose();
      m.dispose();
    }
  }

  private install(kind: PropKind, scene: Object3D): void {
    const parts: { geometry: BufferGeometry; material: MeshStandardMaterial }[] = [];
    scene.traverse((o) => {
      if ((o as Mesh).isMesh) {
        const mesh = o as Mesh;
        parts.push({ geometry: mesh.geometry, material: mesh.material as MeshStandardMaterial });
      }
    });
    if (parts.length === 0) return;
    const size = new Box3().setFromObject(scene).getSize(new Vector3());
    const scale = modelScale(kind, size);
    for (const part of parts) {
      this.geometries.push(part.geometry);
      this.materials.push(part.material);
    }

    // Non-target props: one instanced mesh per model part and map chunk.
    const byChunk = new Map<string, PropPlacement[]>();
    for (const p of this.placements.get(kind) ?? []) {
      const key = `${Math.floor(p.x / CHUNK_SIZE)}|${Math.floor(-p.y / CHUNK_SIZE)}`;
      push(byChunk, key, p);
    }
    const matrix = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const s = new Vector3(scale, scale, scale);
    for (const list of byChunk.values()) {
      for (const part of parts) {
        const mesh = new InstancedMesh(part.geometry, part.material, list.length);
        mesh.name = `hospital_model_${kind}`;
        list.forEach((p, i) => {
          matrix.compose(new Vector3(p.x, p.lift, -p.y), q.setFromAxisAngle(up, p.rot), s);
          mesh.setMatrixAt(i, matrix);
          mesh.setColorAt(i, TINTS[p.variant ? 1 : 0]);
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }
    }

    // Target props: the model goes inside the target's own group (the group carries position and yaw).
    for (const { placement, group } of this.targets.get(kind) ?? []) {
      for (const child of group.children) child.visible = false;
      for (const part of parts) {
        const material = part.material.clone();
        material.color.copy(TINTS[placement.variant ? 1 : 0]);
        this.materials.push(material);
        const mesh = new Mesh(part.geometry, material);
        mesh.name = `${group.name}_model`;
        mesh.scale.setScalar(scale);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }

    for (const mesh of this.fallbacks.get(kind) ?? []) mesh.visible = false;
    this.loaded.add(kind);
  }
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
