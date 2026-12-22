import { Group } from 'three';
import type { Bone, Material, Mesh, MeshStandardMaterial, Object3D, Texture } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { GhostId } from './GhostCatalog';

/**
 * GhostSculpts — the detailed, textured and rigged figures (public/assets/models/ghosts/*.glb). They replace the look
 * of the box figures in GhostModels only; behaviour, position and timing stay with GhostActor and GhostDirector.
 * Until a file has loaded, or when it fails to load, the box figure stays visible.
 *
 * The GLBs are in metres, feet at y = 0, forward is -Z, and every bone rests without rotation.
 */
const FILES: Readonly<Record<GhostId, string>> = {
  faceless: 'faceless.glb',
  nurse: 'nurse.glb',
  patient: 'patient.glb',
  lostChild: 'lost_child.glb',
  doctor: 'doctor.glb',
  reflection: 'reflection.glb',
  forgotten: 'forgotten.glb',
  crawler: 'crawler.glb',
  surgeon: 'surgeon.glb',
  silentPatient: 'silent_patient.glb',
};

export function ghostSculptUrl(id: GhostId, base: string): string {
  return `${base}assets/models/ghosts/${FILES[id]}`;
}

const cache = new Map<GhostId, Promise<Object3D>>();

function load(id: GhostId): Promise<Object3D> {
  let p = cache.get(id);
  if (!p) {
    p = new GLTFLoader().loadAsync(ghostSculptUrl(id, import.meta.env.BASE_URL)).then((g) => g.scene);
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
}

const TEXTURE_SLOTS = ['map', 'normalMap', 'roughnessMap', 'emissiveMap'] as const;

/** Load every ghost before it is needed, one after another. `upload` sends a texture to the GPU, to avoid a hitch later. */
export async function preloadGhostSculpts(upload: (texture: Texture) => void): Promise<void> {
  for (const id of Object.keys(FILES) as GhostId[]) {
    try {
      const scene = await load(id);
      const textures = new Set<Texture>();
      scene.traverse((o) => {
        const m = (o as Mesh).material as MeshStandardMaterial | undefined;
        if (m) for (const slot of TEXTURE_SLOTS) if (m[slot]) textures.add(m[slot]);
      });
      textures.forEach(upload);
    } catch {
      /* the box figure is used for this ghost */
    }
  }
}

const SEATED: ReadonlySet<GhostId> = new Set<GhostId>(['patient', 'silentPatient']);
/** Steps per second (as radians), and how far the legs swing. */
const GAIT: Partial<Record<GhostId, { rate: number; swing: number }>> = {
  nurse: { rate: 4.2, swing: 0.3 },
  lostChild: { rate: 15, swing: 0.24 },
  surgeon: { rate: 4, swing: 0.32 },
  forgotten: { rate: 3.2, swing: 0.16 },
  crawler: { rate: 15, swing: 0.4 },
};
/** The furthest a head turns on its neck (radians). */
const MAX_HEAD_TURN = 1.35;

/** A faint cold glow of the figure's own colours, so a ghost can still be made out where no light reaches. */
const addPallor: Material['onBeforeCompile'] = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * vec3(0.05, 0.057, 0.065);',
  );
};

export class GhostSculpt {
  readonly root = new Group();
  ready = false;
  private readonly id: GhostId;
  private readonly bones = new Map<string, Bone>();
  private readonly materials: Material[] = [];
  private alpha = 0;
  private stride = 0;
  private lastTime = 0;
  private disposed = false;

  constructor(id: GhostId, onReady: () => void) {
    this.id = id;
    if (typeof document === 'undefined') return; // unit tests: box figures only
    load(id).then(
      (scene) => {
        if (this.disposed) return;
        this.install(cloneSkinned(scene));
        onReady();
      },
      () => undefined,
    );
  }

  setAlpha(alpha: number): void {
    this.alpha = alpha;
    for (const m of this.materials) m.opacity = alpha;
  }

  /** `headYaw`: how far the head should turn away from the body (radians). */
  animate(time: number, moving: boolean, headYaw: number): void {
    if (!this.ready) return;
    const dt = Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    this.stride += ((moving ? 1 : 0) - this.stride) * Math.min(1, dt * 8);

    const breath = Math.sin(time * 1.5);
    const twitch = this.twitch(time);
    this.set('spine', breath * 0.014, 0, Math.sin(time * 0.7) * 0.012);
    let yaw = Math.atan2(Math.sin(headYaw), Math.cos(headYaw));
    const onNeck = Math.max(-MAX_HEAD_TURN, Math.min(MAX_HEAD_TURN, yaw));
    yaw -= onNeck;
    // A standing ghost turns its whole body for the rest; one in a wheelchair cannot.
    if (!SEATED.has(this.id)) this.set('hips', 0, yaw, 0);
    this.set('neck', -breath * 0.01, onNeck * 0.4, 0);
    this.set('head', twitch * 0.10, onNeck * 0.6 + twitch * 0.12, twitch * 0.22);

    if (this.id === 'crawler') this.crawl(time);
    else if (!SEATED.has(this.id)) this.walk(time, twitch);
  }

  dispose(): void {
    this.disposed = true;
    this.root.removeFromParent();
    this.materials.forEach((m) => m.dispose()); // geometry and textures are shared by every instance
  }

  private walk(time: number, twitch: number): void {
    const gait = GAIT[this.id] ?? { rate: 4, swing: 0.2 };
    for (const [side, phase] of [['L', 0], ['R', Math.PI]] as const) {
      const s = Math.sin(time * gait.rate + phase) * this.stride;
      const lift = Math.max(0, Math.cos(time * gait.rate + phase)) * this.stride;
      this.set(`thigh${side}`, s * gait.swing + lift * gait.swing * 0.4, 0, 0);
      this.set(`shin${side}`, -lift * gait.swing * 1.5, 0, 0);
      const idle = Math.sin(time * 0.9 + phase) * 0.02;
      this.set(`upperArm${side}`, idle - s * gait.swing * 0.45, 0, idle * 0.5);
      this.set(`foreArm${side}`, idle + (side === 'R' ? twitch * 0.12 : 0), 0, 0);
      this.set(`hand${side}`, Math.sin(time * 1.3 + phase) * 0.05, 0, twitch * 0.15);
    }
  }

  private crawl(time: number): void {
    const { rate, swing } = GAIT.crawler as { rate: number; swing: number };
    // Diagonal pairs move together, like a spider.
    for (const [bone, side, phase] of [['upperArm', 'L', 0], ['upperArm', 'R', Math.PI], ['thigh', 'L', Math.PI], ['thigh', 'R', 0]] as const) {
      const sign = side === 'L' ? 1 : -1;
      const s = Math.sin(time * rate + phase) * this.stride;
      const lift = Math.max(0, Math.cos(time * rate + phase)) * this.stride;
      this.set(`${bone}${side}`, 0, s * swing * sign, -lift * 0.22 * sign);
    }
  }

  /** A short, violent shiver every few seconds, still in between. */
  private twitch(time: number): number {
    const slot = Math.floor(time / 2.7);
    const start = Math.abs(Math.sin(slot * 91.7)) * 2;
    const t = time - slot * 2.7 - start;
    return t < 0 || t > 0.4 ? 0 : Math.sin(t * 75) * (1 - t / 0.4);
  }

  private set(name: string, x: number, y: number, z: number): void {
    this.bones.get(name)?.rotation.set(x, y, z);
  }

  private install(scene: Object3D): void {
    const own = new Map<Material, Material>();
    scene.traverse((o) => {
      if ((o as Bone).isBone) this.bones.set(o.name, o as Bone);
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false; // skinned: the bounds are those of the rest pose
      mesh.castShadow = true;
      const source = mesh.material as Material;
      let m = own.get(source);
      if (!m) {
        m = source.clone(); // own copy, so fading one ghost never changes another
        m.transparent = true;
        m.depthWrite = true; // the figure hides its own far side while it fades
        m.onBeforeCompile = addPallor;
        m.customProgramCacheKey = () => 'ghost-pallor';
        own.set(source, m);
        this.materials.push(m);
      }
      mesh.material = m;
    });
    this.root.add(scene);
    this.ready = true;
    this.setAlpha(this.alpha);
  }
}
