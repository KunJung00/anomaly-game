import { AnimationMixer, Group, LoopOnce, LoopRepeat } from 'three';
import type { AnimationAction, AnimationClip, Material, Mesh, MeshStandardMaterial, Object3D, Texture } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ambientCharacter, ambientCharacterUrl } from './AmbientCharacters';

interface Loaded {
  scene: Object3D;
  clips: AnimationClip[];
}

const cache = new Map<string, Promise<Loaded>>();
const loader = new GLTFLoader();

/** Load (once) and return the parsed GLB for an ambient character id. */
function load(id: string): Promise<Loaded> {
  let p = cache.get(id);
  if (!p) {
    p = loader.loadAsync(ambientCharacterUrl(import.meta.env.BASE_URL, id)).then((g) => ({ scene: g.scene, clips: g.animations }));
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
}

/**
 * Load characters before their first event, one after another. The NPC files are a few MB each: loaded only when an
 * event starts, a person would pop up in the middle of a room. `upload` sends a texture to the GPU, to avoid a hitch.
 */
export async function preloadAmbientCharacters(ids: readonly string[], upload: (texture: Texture) => void): Promise<void> {
  for (const id of ids) {
    try {
      const { scene } = await load(id);
      const textures = new Set<Texture>();
      scene.traverse((o) => {
        const m = (o as Mesh).material as MeshStandardMaterial | undefined;
        for (const t of [m?.map, m?.normalMap, m?.roughnessMap, m?.metalnessMap]) if (t) textures.add(t);
      });
      textures.forEach(upload);
    } catch {
      /* the event tries again when it starts */
    }
  }
}

export interface PlayOptions {
  /** Repeat (default true). A clip that is not repeated stops on its last pose. */
  loop?: boolean;
  /** Cross-fade from the previous clip (ms, default 150). */
  fadeMs?: number;
  /** Playback speed (default 1). */
  speed?: number;
}

/**
 * AmbientCharacterModel — one instance of an ambient character GLB (a ghost or a normal NPC).
 *
 * Visual only: no physics body and no collider (the player walks through it), and it is never registered as an
 * anomaly target. The model faces +Z at yaw 0, so set `object.rotation.y` to the heading you want
 * (unlike CharacterModel there is no extra half turn). `setOpacity` fades it; each instance has its own
 * material copies, so fading one character never changes another.
 */
export class AmbientCharacterModel {
  readonly object = new Group();
  readonly characterId: string;
  private mixer: AnimationMixer | null = null;
  private actions = new Map<string, AnimationAction>();
  private current: string | null = null;
  private materials: Material[] = [];
  private opacity = 1;
  private disposed = false;

  /** Resolves true when the model is ready (false if loading failed or was cancelled). */
  readonly ready: Promise<boolean>;

  constructor(characterId: string) {
    this.characterId = characterId;
    if (!ambientCharacter(characterId)) throw new Error(`Unknown ambient character ${characterId}`);
    this.ready = load(characterId).then(
      (loaded) => {
        if (this.disposed) return false;
        const instance = cloneSkinned(loaded.scene);
        instance.traverse((o) => {
          o.castShadow = true;
          o.frustumCulled = false; // skinned meshes: the bounding box is the rest pose
          const mesh = o as Mesh;
          if (mesh.isMesh && !Array.isArray(mesh.material)) {
            const m = mesh.material.clone(); // own copy, so fading does not leak to other instances
            mesh.material = m;
            this.materials.push(m);
          }
        });
        this.object.add(instance);
        this.mixer = new AnimationMixer(instance);
        for (const clip of loaded.clips) this.actions.set(clip.name, this.mixer.clipAction(clip));
        this.applyOpacity();
        this.play('Idle');
        return true;
      },
      () => false,
    );
  }

  /** Names of the clips this instance can play (empty until ready). */
  get clips(): string[] {
    return [...this.actions.keys()];
  }

  get currentClip(): string | null {
    return this.current;
  }

  has(clip: string): boolean {
    return this.actions.has(clip);
  }

  /** Start a clip. Returns false when the clip does not exist (nothing changes). */
  play(clip: string, options: PlayOptions = {}): boolean {
    const next = this.actions.get(clip);
    if (!next) return false;
    const loop = options.loop ?? true;
    const prev = this.current ? this.actions.get(this.current) : undefined;
    if (prev === next && loop) {
      next.timeScale = options.speed ?? 1;
      return true;
    }
    next.reset();
    next.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.timeScale = options.speed ?? 1;
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, (options.fadeMs ?? 150) / 1000, false);
    this.current = clip;
    return true;
  }

  /** Jump to a point in the current clip (late joiners: start where the others already are). */
  seek(seconds: number): void {
    const action = this.current ? this.actions.get(this.current) : undefined;
    if (action) action.time = Math.max(0, seconds);
  }

  update(dtSeconds: number): void {
    this.mixer?.update(dtSeconds);
  }

  /** 0 (invisible) to 1 (solid). Below 1 the materials are transparent. */
  setOpacity(opacity: number): void {
    this.opacity = Math.min(Math.max(opacity, 0), 1);
    this.applyOpacity();
  }

  get currentOpacity(): number {
    return this.opacity;
  }

  private applyOpacity(): void {
    const solid = this.opacity >= 1;
    for (const m of this.materials) {
      m.transparent = !solid;
      m.opacity = this.opacity;
      m.depthWrite = solid || this.opacity > 0.5;
    }
    this.object.visible = this.opacity > 0.001;
  }

  dispose(): void {
    this.disposed = true;
    this.mixer?.stopAllAction();
    this.materials.forEach((m) => m.dispose());
    this.materials = [];
    this.object.removeFromParent();
  }
}

/**
 * AmbientCharacterPool — reuses character models instead of creating and destroying them
 * (loading, cloning and material copies cost a little each time). Released models are hidden and kept.
 */
export class AmbientCharacterPool {
  private readonly free = new Map<string, AmbientCharacterModel[]>();
  private readonly all = new Set<AmbientCharacterModel>();
  private inUse = 0;

  /** How many models are in use right now. */
  get live(): number {
    return this.inUse;
  }

  /** How many models exist (in use and waiting). */
  get size(): number {
    return this.all.size;
  }

  /** Start loading the files so the first event does not wait for the network. */
  async preload(ids: readonly string[]): Promise<void> {
    await Promise.all(ids.map((id) => load(id).catch(() => undefined)));
  }

  acquire(characterId: string): AmbientCharacterModel {
    const list = this.free.get(characterId);
    let model = list?.pop();
    if (!model) {
      model = new AmbientCharacterModel(characterId);
      this.all.add(model);
    }
    model.object.visible = true;
    model.setOpacity(1);
    this.inUse++;
    return model;
  }

  release(model: AmbientCharacterModel): void {
    if (!this.all.has(model)) return;
    model.object.removeFromParent();
    model.object.visible = false;
    model.play('Idle', { fadeMs: 0 });
    const list = this.free.get(model.characterId) ?? [];
    if (!list.includes(model)) {
      list.push(model);
      this.free.set(model.characterId, list);
      this.inUse = Math.max(0, this.inUse - 1);
    }
  }

  dispose(): void {
    for (const m of this.all) m.dispose();
    this.all.clear();
    this.free.clear();
    this.inUse = 0;
  }
}
