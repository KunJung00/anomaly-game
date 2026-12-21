import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import type { BufferGeometry, CanvasTexture, Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PhysicsWorld } from '../../../physics/PhysicsWorld';
import { createFaceTexture } from '../../props/FaceTextures';
import type { FaceContent } from '../../props/FaceContent';
import { PROP_PLACEMENTS } from './StationPlacements';
import type { Facing, PropPlacement } from './StationPlacements';
export { PROP_PLACEMENTS } from './StationPlacements';
export type { Facing, PropPlacement } from './StationPlacements';
import { PropRegistry } from '../../props/PropRegistry';
import type { PropRecord } from '../../props/PropRegistry';
import { PROP_TYPES } from '../../props/PropTypes';
import type { PropStatePatch } from '../../props/PropState';
import type { FaceDef, PropParams, PropTypeId } from '../../props/PropTypes';
import { hasStationModel, StationPropModels } from './StationPropModels';

/** Yaw that turns a prop's local +Z (its front) toward the facing direction. */
const FACING_YAW: Record<Facing, number> = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };

export interface LampDef {
  x: number;
  y: number;
  z: number;
  facing: Facing;
}

/** Decorative wall lamps (emissive only; they add no real light). */
export const WARM_WALL_LAMPS: readonly LampDef[] = [
  { x: -5.81, y: 2.4, z: -3.5, facing: 'E' },
  { x: -5.81, y: 2.4, z: 4.0, facing: 'E' },
  { x: 5.81, y: 2.4, z: 0.5, facing: 'W' },
  { x: 5.81, y: 2.4, z: 3.6, facing: 'W' },
  { x: 9.0, y: 2.8, z: -7.81, facing: 'S' },
  { x: 11.0, y: 2.8, z: -7.81, facing: 'S' },
];

/** Red emergency lamps on the platform and in the exit gate room. */
export const EMERGENCY_LAMPS: readonly LampDef[] = [
  { x: 14.19, y: 2.6, z: -9, facing: 'E' },
  { x: 14.19, y: 2.6, z: -1, facing: 'E' },
  { x: 14.19, y: 2.6, z: 3, facing: 'E' },
  { x: 15.19, y: 2.4, z: -12.8, facing: 'E' },
  { x: 18.81, y: 2.4, z: -12.8, facing: 'W' },
];

/**
 * StationProps — builds every prop in PROP_PLACEMENTS.
 *
 * Targetable props get their own mesh (shared geometry per type) so Phase 4
 * can move, hide or retexture them; decor props are merged into one mesh.
 * Every prop is registered in the PropRegistry under its stable ID.
 */
export class StationProps {
  readonly root = new Group();
  readonly registry = new PropRegistry();

  private readonly physics: PhysicsWorld;
  private readonly bodyMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  private readonly typeGeometries = new Map<string, BufferGeometry>();
  private readonly faceGeometries = new Map<string, PlaneGeometry>();
  private readonly faceMaterials = new Map<string, MeshStandardMaterial>();
  private readonly textures: CanvasTexture[] = [];
  /** What each face material shows, so its texture can be painted again when the language changes. */
  private readonly faceSources = new Map<MeshStandardMaterial, { content: FaceContent; width: number; height: number }>();
  private readonly extraGeometries: BufferGeometry[] = [];
  private readonly extraMaterials: Material[] = [];
  private readonly decor: BufferGeometry[] = [];
  private individualMeshCount = 0;
  private readonly bodies = new Map<string, Mesh>();
  private readonly variantGeometries = new Map<string, BufferGeometry>();
  private readonly placementById = new Map<string, PropPlacement>();
  /** Decor of types with an imported model, merged apart so it can be hidden once the model is in. */
  private readonly modelDecor = new Map<PropTypeId, BufferGeometry[]>();
  /** Imported models for benches and trash bins (they load after the station is built). */
  readonly models = new StationPropModels();

  constructor(physics: PhysicsWorld) {
    this.physics = physics;
    this.root.name = 'StationProps';
    for (const placement of PROP_PLACEMENTS) {
      this.place(placement);
    }
    this.flushDecor();
    this.root.add(this.buildLamps(WARM_WALL_LAMPS, 0xfff0c8, 1.4), this.buildLamps(EMERGENCY_LAMPS, 0xff3a2a, 1.6));
    this.root.add(this.models.root);
    // Only in a browser: tests build the station without a page to load files from.
    if (typeof window !== 'undefined') void this.models.load();
  }

  /** Number of separately drawn prop meshes (bodies + faces + merged decor + lamps). */
  get drawObjectCount(): number {
    return this.individualMeshCount + (this.decor.length > 0 || this.decorMerged ? 1 : 0) + 2;
  }

  private decorMerged = false;

  dispose(): void {
    this.models.dispose();
    this.root.removeFromParent();
    this.typeGeometries.forEach((g) => g.dispose());
    this.variantGeometries.forEach((g) => g.dispose());
    this.faceGeometries.forEach((g) => g.dispose());
    this.faceMaterials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.extraGeometries.forEach((g) => g.dispose());
    this.extraMaterials.forEach((m) => m.dispose());
    this.bodyMaterial.dispose();
  }

  /**
   * Apply a state change to a targetable prop. Throws for unknown or non-targetable IDs
   * and for variants/faces the prop does not have.
   */
  applyPatch(targetId: string, patch: PropStatePatch): void {
    const { record, placement } = this.targetable(targetId);
    const object = record.object as Group;
    if (patch.visible !== undefined) {
      this.registry.setActive(targetId, patch.visible);
    }
    if (patch.yawOffset !== undefined) {
      object.rotation.y = record.home.yaw + patch.yawOffset;
    }
    if (patch.variant !== undefined) {
      const body = this.bodies.get(targetId) as Mesh;
      body.geometry = this.variantGeometry(placement, patch.variant);
    }
    if (patch.faces) {
      for (const [indexText, content] of Object.entries(patch.faces)) {
        const index = Number(indexText);
        const def = PROP_TYPES[placement.type].faces?.[index];
        const mesh = record.faces[index];
        if (!def || !mesh) {
          throw new Error(`${targetId} has no face #${index}`);
        }
        mesh.material = this.faceMaterial(def, content);
      }
    }
  }

  /** The patch that describes the prop's normal state (from its placement). */
  normalPatch(targetId: string): PropStatePatch {
    const { placement } = this.targetable(targetId);
    const faces: Record<number, FaceContent> = {};
    (placement.content ?? []).forEach((content, i) => {
      faces[i] = content;
    });
    return { visible: !placement.startHidden, yawOffset: 0, variant: 'default', faces };
  }

  /** Put a prop back to its normal state. */
  restoreNormal(targetId: string): void {
    this.applyPatch(targetId, this.normalPatch(targetId));
  }

  /**
   * Compare the real scene objects (visibility, collider, rotation, body geometry,
   * face materials) with a patch. Returns the list of mismatches; empty = matches.
   */
  mismatches(targetId: string, patch: PropStatePatch): string[] {
    const { record, placement } = this.targetable(targetId);
    const object = record.object as Group;
    const found: string[] = [];
    if (patch.visible !== undefined) {
      const colliderOk = record.collider ? record.collider.isEnabled() === patch.visible : true;
      if (object.visible !== patch.visible || !colliderOk) {
        found.push(`visible is ${object.visible}, expected ${patch.visible}`);
      }
    }
    if (patch.yawOffset !== undefined && Math.abs(object.rotation.y - (record.home.yaw + patch.yawOffset)) > 1e-6) {
      found.push('yaw differs');
    }
    if (patch.variant !== undefined && (this.bodies.get(targetId) as Mesh).geometry !== this.variantGeometry(placement, patch.variant)) {
      found.push(`body is not variant "${patch.variant}"`);
    }
    if (patch.faces) {
      for (const [indexText, content] of Object.entries(patch.faces)) {
        const index = Number(indexText);
        const def = PROP_TYPES[placement.type].faces?.[index];
        if (!def || record.faces[index]?.material !== this.faceMaterial(def, content)) {
          found.push(`face #${index} differs`);
        }
      }
    }
    return found;
  }

  /** World position of a prop, raised to about the middle of its height (for sound placement). */
  positionOf(targetId: string): { x: number; y: number; z: number } {
    const { record, placement } = this.targetable(targetId);
    return { x: record.home.x, y: record.home.y + PROP_TYPES[placement.type].size.h / 2, z: record.home.z };
  }

  isNormal(targetId: string): boolean {
    return this.mismatches(targetId, this.normalPatch(targetId)).length === 0;
  }

  /** Every targetable prop that is not in its normal state. */
  nonNormalTargets(): string[] {
    return [...this.registry.all()].filter((r) => r.targetable && !this.isNormal(r.targetId)).map((r) => r.targetId);
  }

  private targetable(targetId: string): { record: PropRecord; placement: PropPlacement } {
    const record = this.registry.get(targetId);
    const placement = this.placementById.get(targetId);
    if (!record || !placement) {
      throw new Error(`Unknown target ID: ${targetId}`);
    }
    if (!record.object) {
      throw new Error(`${targetId} is merged decor and cannot be changed`);
    }
    return { record, placement };
  }

  private variantGeometry(placement: PropPlacement, variant: string): BufferGeometry {
    if (variant === 'default') {
      return this.geometryFor(placement.type, placement.params);
    }
    const key = `${placement.type}|${JSON.stringify(placement.params ?? {})}|variant:${variant}`;
    let geometry = this.variantGeometries.get(key);
    if (!geometry) {
      const build = PROP_TYPES[placement.type].variants?.[variant];
      if (!build) {
        throw new Error(`${placement.id} has no variant "${variant}"`);
      }
      geometry = build(placement.params);
      this.variantGeometries.set(key, geometry);
    }
    return geometry;
  }

  private place(p: PropPlacement): void {
    this.placementById.set(p.id, p);
    const type = PROP_TYPES[p.type];
    const yaw = p.yaw ?? FACING_YAW[p.facing ?? 'S'];
    const y = p.y ?? 0;
    const home = { x: p.x, y, z: p.z, yaw };

    // Collision: one axis-aligned box; E/W facing swaps width and depth.
    let collider = null;
    if (type.collision) {
      const quarterTurn = p.facing === 'E' || p.facing === 'W';
      const w = quarterTurn ? type.size.d : type.size.w;
      const d = quarterTurn ? type.size.w : type.size.d;
      const R = this.physics.rapier;
      collider = this.physics.world.createCollider(
        R.ColliderDesc.cuboid(w / 2, type.size.h / 2, d / 2).setTranslation(p.x, y + type.size.h / 2, p.z),
      );
    }

    let object: Group | null = null;
    const faces: Mesh[] = [];
    const geometry = this.geometryFor(p.type, p.params);

    if (type.targetable) {
      object = new Group();
      object.name = p.id;
      object.position.set(p.x, y, p.z);
      object.rotation.y = yaw;
      object.userData.targetId = p.id;
      const body = new Mesh(geometry, this.bodyMaterial);
      this.bodies.set(p.id, body);
      object.add(body);
      if (hasStationModel(p.type)) this.models.addTarget(p.type, object, body);
      this.individualMeshCount += 1;
      (type.faces ?? []).forEach((face, i) => {
        const content = p.content?.[i];
        if (!content) {
          throw new Error(`Prop ${p.id} is missing face content #${i}`);
        }
        const mesh = this.faceMesh(face, content);
        object?.add(mesh);
        faces.push(mesh);
        this.individualMeshCount += 1;
      });
      if (p.startHidden) {
        object.visible = false;
        collider?.setEnabled(false);
      }
      this.root.add(object);
    } else {
      const matrix = new Matrix4().compose(
        new Vector3(p.x, y, p.z),
        new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw),
        new Vector3(1, 1, 1),
      );
      const placed = geometry.clone().applyMatrix4(matrix);
      if (hasStationModel(p.type)) {
        this.models.addPlacement(p.type, matrix);
        const list = this.modelDecor.get(p.type);
        if (list) list.push(placed);
        else this.modelDecor.set(p.type, [placed]);
      } else {
        this.decor.push(placed);
      }
    }

    this.registry.register({
      targetId: p.id,
      assetId: type.assetId,
      type: p.type,
      area: p.area,
      object,
      faces,
      collider,
      home,
      anomalyTags: type.anomalyTags,
      targetable: type.targetable,
    });
  }

  private geometryFor(type: PropTypeId, params?: PropParams): BufferGeometry {
    const key = `${type}|${JSON.stringify(params ?? {})}`;
    let geometry = this.typeGeometries.get(key);
    if (!geometry) {
      geometry = PROP_TYPES[type].build(params);
      this.typeGeometries.set(key, geometry);
    }
    return geometry;
  }

  private faceMaterial(face: FaceDef, content: FaceContent): MeshStandardMaterial {
    const geoKey = `${face.width}x${face.height}`;
    const matKey = `${geoKey}|${face.glow}|${JSON.stringify(content)}`;
    let material = this.faceMaterials.get(matKey);
    if (!material) {
      const texture = createFaceTexture(content, face.width, face.height);
      this.textures.push(texture);
      material =
        content.kind === 'mirror'
          ? new MeshStandardMaterial({ map: texture, metalness: 0.8, roughness: 0.15, emissive: 0x405a60, emissiveIntensity: 0.4 })
          : new MeshStandardMaterial({
              map: texture,
              emissiveMap: texture,
              emissive: 0xffffff,
              emissiveIntensity: face.glow,
              roughness: 0.7,
              ...(face.transparent ? { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 } : {}),
            });
      this.faceMaterials.set(matKey, material);
      this.faceSources.set(material, { content, width: face.width, height: face.height });
    }
    return material;
  }

  /** Paint every sign, screen and poster again (used after the language changes). */
  refreshFaceTextures(): void {
    this.faceSources.forEach((source, material) => {
      const old = material.map;
      const texture = createFaceTexture(source.content, source.width, source.height);
      material.map = texture;
      if (material.emissiveMap) material.emissiveMap = texture;
      material.needsUpdate = true;
      if (old) {
        old.dispose();
        const i = this.textures.indexOf(old as CanvasTexture);
        if (i >= 0) this.textures[i] = texture;
        else this.textures.push(texture);
      } else {
        this.textures.push(texture);
      }
    });
  }

  private faceMesh(face: FaceDef, content: FaceContent): Mesh {
    const geoKey = `${face.width}x${face.height}`;
    let geometry = this.faceGeometries.get(geoKey);
    if (!geometry) {
      geometry = new PlaneGeometry(face.width, face.height);
      this.faceGeometries.set(geoKey, geometry);
    }
    const mesh = new Mesh(geometry, this.faceMaterial(face, content));
    mesh.position.set(face.x, face.y, face.z);
    if (face.back) {
      mesh.rotation.y = Math.PI;
    }
    if (face.pitch) {
      mesh.rotation.x = face.pitch;
    }
    return mesh;
  }

  private flushDecor(): void {
    for (const [type, list] of this.modelDecor) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      this.extraGeometries.push(merged);
      const mesh = new Mesh(merged, this.bodyMaterial);
      mesh.name = `station_decor_${type}`;
      this.root.add(mesh);
      this.models.addFallback(type, mesh);
      this.individualMeshCount += 1;
    }
    this.modelDecor.clear();
    if (this.decor.length === 0) {
      return;
    }
    const merged = mergeGeometries(this.decor, false);
    this.decor.forEach((g) => g.dispose());
    this.decor.length = 0;
    this.extraGeometries.push(merged);
    const mesh = new Mesh(merged, this.bodyMaterial);
    mesh.name = 'station_decor';
    this.root.add(mesh);
    this.decorMerged = true;
  }

  private buildLamps(lamps: readonly LampDef[], emissive: number, intensity: number): InstancedMesh {
    const geometry = new BoxGeometry(0.3, 0.12, 0.08);
    const material = new MeshStandardMaterial({ color: 0x222222, emissive, emissiveIntensity: intensity, roughness: 0.6 });
    this.extraGeometries.push(geometry);
    this.extraMaterials.push(material);
    const mesh = new InstancedMesh(geometry, material, lamps.length);
    const matrix = new Matrix4();
    const q = new Quaternion();
    lamps.forEach((lamp, i) => {
      q.setFromAxisAngle(new Vector3(0, 1, 0), FACING_YAW[lamp.facing]);
      matrix.compose(new Vector3(lamp.x, lamp.y, lamp.z), q, new Vector3(1, 1, 1));
      mesh.setMatrixAt(i, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    return mesh;
  }
}
