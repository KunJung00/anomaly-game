import { AnimationMixer, Group, LoopRepeat } from 'three';
import type { AnimationAction, AnimationClip, Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { characterFile } from './CharacterCatalog';

interface Loaded {
  scene: Object3D;
  clips: AnimationClip[];
}

const cache = new Map<string, Promise<Loaded>>();
const loader = new GLTFLoader();

/** Load (once) and return the parsed GLB for a character id. */
function load(id: string): Promise<Loaded> {
  let p = cache.get(id);
  if (!p) {
    const url = `${import.meta.env.BASE_URL}characters/${characterFile(id)}`;
    p = loader.loadAsync(url).then((g) => ({ scene: g.scene, clips: g.animations }));
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
}

export type Locomotion = 'Idle' | 'Walk' | 'Run';
/** Speeds (m/s) the Walk and Run clips were authored for (game: walk 3, sprint 5). */
const WALK_SPEED = 3;
const RUN_SPEED = 5;
const FADE = 0.15;

/**
 * CharacterModel — an instance of a character GLB with Idle/Walk/Run animation.
 * The GLB faces +Z; the game's forward is -Z, so the model is wrapped in a group turned by pi.
 */
export class CharacterModel {
  readonly object = new Group();
  private mixer: AnimationMixer | null = null;
  private actions = new Map<string, AnimationAction>();
  private current: Locomotion | null = null;
  private disposed = false;

  /** Resolves true when the model is ready (false if loading failed or was cancelled). */
  readonly ready: Promise<boolean>;

  constructor(id: string) {
    this.ready = load(id).then(
      (loaded) => {
        if (this.disposed) return false;
        const instance = cloneSkinned(loaded.scene);
        instance.rotation.y = Math.PI;
        instance.traverse((o) => {
          o.castShadow = true;
          o.frustumCulled = false; // skinned meshes: the bounding box is the rest pose
        });
        this.object.add(instance);
        this.mixer = new AnimationMixer(instance);
        for (const clip of loaded.clips) this.actions.set(clip.name, this.mixer.clipAction(clip));
        this.play('Idle');
        return true;
      },
      () => false,
    );
  }

  /** Pick the clip for a horizontal speed (m/s) and advance the animation. */
  update(dt: number, speed: number): void {
    if (!this.mixer) return;
    const state: Locomotion = speed < 0.3 ? 'Idle' : speed <= WALK_SPEED + 0.6 ? 'Walk' : 'Run';
    this.play(state);
    const action = this.actions.get(state);
    if (action) action.timeScale = state === 'Walk' ? Math.max(speed / WALK_SPEED, 0.4) : state === 'Run' ? Math.max(speed / RUN_SPEED, 0.6) : 1;
    this.mixer.update(dt);
  }

  get state(): Locomotion | null {
    return this.current;
  }

  dispose(): void {
    this.disposed = true;
    this.mixer?.stopAllAction();
    this.object.removeFromParent();
  }

  private play(state: Locomotion): void {
    if (this.current === state) return;
    const next = this.actions.get(state);
    if (!next) return;
    const prev = this.current ? this.actions.get(this.current) : undefined;
    next.reset();
    next.setLoop(LoopRepeat, Infinity);
    next.play();
    if (prev) prev.crossFadeTo(next, FADE, false);
    this.current = state;
  }
}
