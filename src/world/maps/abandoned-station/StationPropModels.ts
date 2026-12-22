import { Box3, Color, Group, InstancedMesh, Matrix4, Mesh, Vector3 } from 'three';
import type { BufferGeometry, Material, MeshStandardMaterial, Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PROP_TYPES } from '../../props/PropTypes';
import type { PropTypeId } from '../../props/PropTypes';

/**
 * Models for some MAP_001 prop types: Elbolilloduro's "Metro" PSX pack, and the platform figure made by
 * tools/characters/sculpt (see ASSET_REGISTER.md).
 * They replace the look only: placement, collider, target id and anomaly behaviour stay as in StationProps.
 * A targetable prop keeps its body mesh and geometry (anomaly checks compare it); the body is hidden and the
 * model drawn next to it in the same group. Until a model has loaded, or when it fails, the old body shows.
 *
 * The GLBs are in metres, base at y = 0, centred, front facing +Z (the station props' front).
 */
export interface StationModelDef {
  readonly file: string;
  /** footprint: uniform scale fitting the prop's width and depth; box: scaled on each axis to the prop's size; height: uniform scale to the prop's height. */
  readonly fit: 'footprint' | 'box' | 'height';
  /** Drawn in its own colours, without the tint that ages the imported pack. */
  readonly ownColours?: boolean;
}

export const STATION_MODELS: Readonly<Partial<Record<PropTypeId, StationModelDef>>> = {
  bench: { file: 'bench.glb', fit: 'footprint' },
  trashBin: { file: 'trash_bin.glb', fit: 'box' },
  humanFigure: { file: 'human_figure.glb', fit: 'height', ownColours: true },
};

export function hasStationModel(type: PropTypeId): boolean {
  return STATION_MODELS[type] !== undefined;
}

/** Scale (per axis) that makes a model of this size fit the prop type's size. */
export function stationModelScale(type: PropTypeId, size: { x: number; y: number; z: number }): Vector3 {
  const s = PROP_TYPES[type].size;
  if (STATION_MODELS[type]?.fit === 'box') return new Vector3(s.w / size.x, s.h / size.y, s.d / size.z);
  const k = STATION_MODELS[type]?.fit === 'height' ? s.h / size.y : Math.min(s.w / size.x, s.d / size.z);
  return new Vector3(k, k, k);
}

export function stationModelUrl(file: string, base: string): string {
  return `${base}assets/models/station/${file}`;
}

/** The PSX textures are bright and new; a muted tint sits them in the abandoned station. */
const TINT = new Color(0x8f918c);

interface TargetSlot {
  readonly group: Group;
  readonly body: Mesh;
}

export class StationPropModels {
  readonly root = new Group();
  /** World matrices of decor placements (no scale), per type. */
  private readonly placements = new Map<PropTypeId, Matrix4[]>();
  private readonly targets = new Map<PropTypeId, TargetSlot[]>();
  private readonly fallbacks = new Map<PropTypeId, Object3D[]>();
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  private disposed = false;
  /** Types whose model is in the scene (tests and QA). */
  readonly loaded = new Set<PropTypeId>();

  constructor() {
    this.root.name = 'station_prop_models';
  }

  addPlacement(type: PropTypeId, matrix: Matrix4): void {
    push(this.placements, type, matrix.clone());
  }

  addTarget(type: PropTypeId, group: Group, body: Mesh): void {
    push(this.targets, type, { group, body });
  }

  addFallback(type: PropTypeId, mesh: Object3D): void {
    push(this.fallbacks, type, mesh);
  }

  /** Load every model in use. Resolves when all have loaded or failed (a failed type keeps its old body). */
  async load(base: string = import.meta.env.BASE_URL): Promise<void> {
    const loader = new GLTFLoader();
    const types = [...new Set([...this.placements.keys(), ...this.targets.keys()])];
    await Promise.all(
      types.map(async (type) => {
        const def = STATION_MODELS[type];
        if (!def) return;
        try {
          const gltf = await loader.loadAsync(stationModelUrl(def.file, base));
          if (this.disposed) return;
          this.install(type, gltf.scene);
        } catch {
          /* keep the procedural body */
        }
      }),
    );
  }

  dispose(): void {
    this.disposed = true;
    this.root.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    for (const m of this.materials) {
      const { map, normalMap, roughnessMap, metalnessMap } = m as MeshStandardMaterial;
      for (const t of new Set([map, normalMap, roughnessMap, metalnessMap])) t?.dispose();
      m.dispose();
    }
  }

  private install(type: PropTypeId, scene: Object3D): void {
    const parts: { geometry: BufferGeometry; material: MeshStandardMaterial }[] = [];
    scene.traverse((o) => {
      if ((o as Mesh).isMesh) {
        const mesh = o as Mesh;
        const material = mesh.material as MeshStandardMaterial;
        if (!STATION_MODELS[type]?.ownColours) material.color.copy(TINT);
        parts.push({ geometry: mesh.geometry, material });
      }
    });
    if (parts.length === 0) return;
    const scale = stationModelScale(type, new Box3().setFromObject(scene).getSize(new Vector3()));
    const scaleMatrix = new Matrix4().makeScale(scale.x, scale.y, scale.z);
    for (const part of parts) {
      this.geometries.push(part.geometry);
      this.materials.push(part.material);
    }

    const list = this.placements.get(type) ?? [];
    if (list.length > 0) {
      for (const part of parts) {
        const mesh = new InstancedMesh(part.geometry, part.material, list.length);
        mesh.name = `station_model_${type}`;
        list.forEach((m, i) => mesh.setMatrixAt(i, m.clone().multiply(scaleMatrix)));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        this.root.add(mesh);
      }
    }

    for (const { group, body } of this.targets.get(type) ?? []) {
      body.visible = false;
      for (const part of parts) {
        const mesh = new Mesh(part.geometry, part.material);
        mesh.name = `${group.name}_model`;
        mesh.scale.copy(scale);
        mesh.castShadow = body.castShadow;
        mesh.receiveShadow = body.receiveShadow;
        group.add(mesh);
      }
    }

    for (const mesh of this.fallbacks.get(type) ?? []) mesh.visible = false;
    this.loaded.add(type);
  }
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
