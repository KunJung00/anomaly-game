import { CapsuleGeometry, Group, Mesh, MeshStandardMaterial, BoxGeometry } from 'three';
import type { RemoteView } from './MultiplayerSession';
import { CharacterModel } from '../player/CharacterModel';
import { DEFAULT_CHARACTER_ID, sanitizeCharacterId } from '../player/CharacterCatalog';

const COLORS = [0x4f8fd9, 0xd9534f, 0x8fd94f, 0xd9b84f, 0xb04fd9, 0x4fd9c2];
/** How quickly a remote player's shown position follows the last reported one (1/s). */
const SMOOTHING = 12;

interface Avatar {
  mesh: Group;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  placeholder: Group;
  characterId: string | null;
  character: CharacterModel | null;
}

/**
 * RemotePlayers — avatars for the other players: the player's chosen character (GLB) once it has
 * loaded, a placeholder capsule until then (or if loading fails).
 */
export class RemotePlayers implements RemoteView {
  readonly root = new Group();
  private readonly avatars = new Map<string, Avatar>();
  private readonly body = new CapsuleGeometry(0.35, 1.1, 4, 12);
  private readonly nose = new BoxGeometry(0.2, 0.2, 0.3);
  private readonly materials = COLORS.map((c) => new MeshStandardMaterial({ color: c, roughness: 0.7 }));
  private colorIndex = 0;
  private readonly wanted = new Map<string, string>();

  get count(): number {
    return this.avatars.size;
  }

  has(id: string): boolean {
    return this.avatars.has(id);
  }

  /** Where the avatar is drawn right now (for tests). */
  positionOf(id: string): { x: number; y: number; z: number } | null {
    const a = this.avatars.get(id);
    return a ? { x: a.mesh.position.x, y: a.mesh.position.y, z: a.mesh.position.z } : null;
  }

  /** The character shown for a player (kept until the avatar exists). */
  characterOf(id: string): string | null {
    return this.avatars.get(id)?.characterId ?? null;
  }

  /** True once the avatar shows its character model instead of the placeholder (for tests). */
  modelShown(id: string): boolean {
    const a = this.avatars.get(id);
    return !!a && !a.placeholder.visible;
  }

  setCharacter(id: string, characterId: string): void {
    const wanted = sanitizeCharacterId(characterId);
    this.wanted.set(id, wanted);
    const a = this.avatars.get(id);
    if (a) this.applyCharacter(a, wanted);
  }

  private applyCharacter(a: Avatar, characterId: string): void {
    if (a.characterId === characterId) return;
    a.characterId = characterId;
    a.character?.dispose();
    const model = new CharacterModel(characterId);
    a.character = model;
    void model.ready.then((ok) => {
      if (a.character !== model) return;
      if (ok) {
        a.mesh.add(model.object);
        a.placeholder.visible = false;
      } else {
        a.placeholder.visible = true;
      }
    });
  }

  update(id: string, x: number, y: number, z: number, yaw: number): void {
    let a = this.avatars.get(id);
    if (!a) {
      const mesh = new Group();
      const material = this.materials[this.colorIndex++ % this.materials.length] as MeshStandardMaterial;
      const capsule = new Mesh(this.body, material);
      capsule.position.y = 0.9;
      capsule.castShadow = true;
      // A small block on the front shows which way the player looks.
      const face = new Mesh(this.nose, material);
      face.position.set(0, 1.35, -0.35);
      const placeholder = new Group();
      placeholder.add(capsule, face);
      mesh.add(placeholder);
      mesh.position.set(x, y, z);
      mesh.rotation.y = yaw;
      this.root.add(mesh);
      a = { mesh, targetX: x, targetY: y, targetZ: z, targetYaw: yaw, placeholder, characterId: null, character: null };
      this.avatars.set(id, a);
      this.applyCharacter(a, this.wanted.get(id) ?? DEFAULT_CHARACTER_ID);
    }
    a.targetX = x;
    a.targetY = y;
    a.targetZ = z;
    a.targetYaw = yaw;
  }

  /** Keep exactly these players (remove the others). */
  setPlayers(ids: string[]): void {
    const keep = new Set(ids);
    for (const [id, a] of this.avatars) {
      if (!keep.has(id)) {
        a.character?.dispose();
        this.root.remove(a.mesh);
        this.avatars.delete(id);
        this.wanted.delete(id);
      }
    }
  }

  /** Move the avatars toward their last reported positions. */
  tick(dt: number): void {
    const t = 1 - Math.exp(-SMOOTHING * dt);
    for (const a of this.avatars.values()) {
      const p = a.mesh.position;
      const beforeX = p.x;
      const beforeZ = p.z;
      p.x += (a.targetX - p.x) * t;
      p.y += (a.targetY - p.y) * t;
      p.z += (a.targetZ - p.z) * t;
      let dy = a.targetYaw - a.mesh.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      a.mesh.rotation.y += dy * t;
      a.character?.update(dt, dt > 0 ? Math.hypot(p.x - beforeX, p.z - beforeZ) / dt : 0);
    }
  }

  dispose(): void {
    this.body.dispose();
    this.nose.dispose();
    for (const a of this.avatars.values()) a.character?.dispose();
    for (const m of this.materials) m.dispose();
    this.root.removeFromParent();
  }
}
