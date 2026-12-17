import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { Object3D } from 'three';
import type { AmbientEvent } from './AmbientTypes';
import { npcPlan, sampleNpcPlan } from './NpcChoreography';
import type { NpcPlan } from './NpcChoreography';
import { areaAt } from '../world/maps/abandoned-station/StationLayout';

/** What NpcManager needs from a character model (AmbientCharacterModel fits; tests use a fake). */
export interface NpcModel {
  readonly object: Object3D;
  readonly currentClip: string | null;
  play(clip: string, options?: { loop?: boolean; fadeMs?: number; speed?: number }): boolean;
  seek(seconds: number): void;
  update(dtSeconds: number): void;
  setOpacity(opacity: number): void;
}

export interface NpcDeps {
  /** Scene group the characters and props are added to. */
  root: Object3D;
  pool: { acquire(characterId: string): NpcModel; release(model: NpcModel): void };
  /** Player position (characters far away are not animated). */
  player(): { x: number; z: number };
}

export interface NpcActive {
  event: AmbientEvent;
  plan: NpcPlan;
  model: NpcModel;
  elapsed: number;
  appliedClip: string | null;
  appliedOpacity: number;
  cancel: { at: number; ms: number } | null;
  props: Group | null;
  mop: Group | null;
}

/** Animate characters only within this distance of the player (metres). */
const ANIMATE_RADIUS = 35;

/**
 * NpcManager — plays normal NPC events (NE-01..12). Visual only: the characters have no physics body and no
 * collider, are not registered as anomaly targets and never touch props, anomalies, rounds, the player or the camera.
 * Their motion comes from `sampleNpcPlan(plan, time since the event started)`, so it is the same on every client.
 */
export class NpcManager {
  protected readonly deps: NpcDeps;
  protected readonly running: NpcActive[] = [];
  /** The kind of event this manager plays. */
  protected eventType: AmbientEvent['eventType'] = 'normal_npc';
  /** Do not start an event whose entrance is close to the player (people never appear next to you). */
  protected keepAwayFromPlayer = true;
  protected readonly materials: MeshStandardMaterial[] = [];
  private readonly geometries: Array<BoxGeometry | CylinderGeometry> = [];
  /** How many events were started (tests and QA). */
  started = 0;

  constructor(deps: NpcDeps) {
    this.deps = deps;
  }

  get active(): boolean {
    return this.running.length > 0;
  }

  get activeIds(): string[] {
    return this.running.map((a) => a.event.eventId);
  }

  /** Start an event. Returns false for events this manager does not handle. */
  /** `elapsedMs`: how long the event has already been playing (a player who joins late continues it). */
  start(event: AmbientEvent, profile: 'full' | 'reduced' = 'full', elapsedMs = 0): boolean {
    if (event.eventType !== this.eventType) return false;
    const plan = this.makePlan(event, profile);
    if (!plan) return false;
    const first = plan.segs[0];
    if (this.keepAwayFromPlayer && first && elapsedMs < 1500) {
      // Someone appearing near you (or in the same room) looks like an anomaly: wait for a better moment.
      const p = this.deps.player();
      const d = Math.hypot(first.from.x - p.x, first.from.z - p.z);
      const sameArea = areaAt(first.from.x, first.from.z)?.id === areaAt(p.x, p.z)?.id;
      if (d < 8 || (sameArea && d < 15)) return false;
    }
    const model = this.deps.pool.acquire(plan.characterId);
    model.object.visible = false;
    this.deps.root.add(model.object);
    const entry: NpcActive = { event, plan, model, elapsed: Math.max(0, elapsedMs), appliedClip: null, appliedOpacity: -1, cancel: null, props: null, mop: null };
    if (plan.cleaner) this.addCleanerProps(entry, plan.cleaner);
    this.running.push(entry);
    this.started++;
    this.onStart(entry);
    return true;
  }

  // ---- hooks for GhostManager ----

  protected makePlan(event: AmbientEvent, _profile: 'full' | 'reduced'): NpcPlan | null {
    return npcPlan(event.eventId, event.areaId, event.seed);
  }

  protected onStart(_a: NpcActive): void {}

  /** Called after each pose update (a ghost vanishes when the player comes close). */
  protected afterSample(_a: NpcActive, _x: number, _z: number, _player: { x: number; z: number }): void {}

  update(dtMs: number): void {
    const player = this.deps.player();
    for (const a of [...this.running]) {
      a.elapsed += dtMs;
      const t = a.elapsed - a.event.startInMs;
      let fade = 1;
      if (a.cancel) {
        fade = 1 - (a.elapsed - a.cancel.at) / Math.max(a.cancel.ms, 1);
        if (fade <= 0) {
          this.finish(a);
          continue;
        }
      }
      if (t < 0) continue;
      const s = sampleNpcPlan(a.plan, t);
      if (s.done) {
        this.finish(a);
        continue;
      }
      const obj = a.model.object;
      obj.position.set(s.x, 0, s.z);
      obj.rotation.y = s.yaw;
      if (a.appliedClip !== s.clip) {
        if (a.model.play(s.clip, { loop: s.loop, speed: s.clipSpeed, fadeMs: 200 })) {
          a.appliedClip = s.clip;
          // joined late (or the model finished loading late): start where the others are
          if (s.segMs > 400) a.model.seek(s.segMs / 1000);
        }
      }
      const opacity = Math.min(s.opacity, Math.max(fade, 0));
      if (Math.abs(opacity - a.appliedOpacity) > 0.01) {
        a.model.setOpacity(opacity);
        a.appliedOpacity = opacity;
      }
      if (Math.hypot(s.x - player.x, s.z - player.z) <= ANIMATE_RADIUS) a.model.update(dtMs / 1000);
      this.afterSample(a, s.x, s.z, player);
      if (a.mop && a.plan.cleaner) this.placeMop(a, s.x, s.z, s.yaw, t);
    }
  }

  /** Stop everything: fade out over `fadeMs` (0 = at once). */
  cancel(fadeMs = 0): void {
    for (const a of [...this.running]) {
      if (fadeMs <= 0) this.finish(a);
      else if (!a.cancel) a.cancel = { at: a.elapsed, ms: fadeMs };
    }
  }

  dispose(): void {
    this.cancel(0);
    this.materials.forEach((m) => m.dispose());
    this.geometries.forEach((g) => g.dispose());
  }

  protected finish(a: NpcActive): void {
    const i = this.running.indexOf(a);
    if (i >= 0) this.running.splice(i, 1);
    this.deps.pool.release(a.model);
    a.props?.removeFromParent();
    a.mop?.removeFromParent();
  }

  // ---- cleaner props (bucket, wet-floor sign, mop): plain low-poly meshes, no collision ----

  private mesh(geo: BoxGeometry | CylinderGeometry, color: number): Mesh {
    const mat = new MeshStandardMaterial({ color, roughness: 0.8 });
    this.materials.push(mat);
    this.geometries.push(geo);
    const m = new Mesh(geo, mat);
    m.castShadow = true;
    return m;
  }

  private addCleanerProps(a: NpcActive, c: NonNullable<NpcPlan['cleaner']>): void {
    const g = new Group();
    g.position.set(c.x, 0, c.z);
    g.rotation.y = c.yaw;
    const bucket = this.mesh(new CylinderGeometry(0.16, 0.13, 0.28, 8), 0xd6c23a);
    bucket.position.set(0.55, 0.14, 0.1);
    g.add(bucket);
    for (const side of [-1, 1]) {
      const panel = this.mesh(new BoxGeometry(0.34, 0.55, 0.02), 0xd6c23a);
      panel.position.set(0, 0.27, side * 0.09);
      panel.rotation.x = -side * 0.28;
      g.add(panel);
    }
    const mop = new Group();
    const stick = this.mesh(new CylinderGeometry(0.012, 0.012, 1.2, 6), 0x6b5238);
    stick.position.y = 0.6;
    const head = this.mesh(new BoxGeometry(0.3, 0.04, 0.1), 0xb8b4ac);
    head.position.y = 0.02;
    mop.add(stick, head);
    mop.visible = false;
    a.props = g;
    a.mop = mop;
    mop.rotation.order = 'YXZ';
    this.deps.root.add(g);
    this.deps.root.add(mop);
  }

  /** The mop stays in front of the cleaner and sweeps from side to side with the Mop clip. */
  private placeMop(a: NpcActive, x: number, z: number, yaw: number, tMs: number): void {
    const mop = a.mop as Group;
    const sway = Math.sin((tMs / 2000) * Math.PI * 2) * 0.3;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    mop.visible = true;
    mop.position.set(x + fx * 0.55 + rx * sway, 0, z + fz * 0.55 + rz * sway);
    mop.rotation.y = yaw;
    mop.rotation.x = -0.35; // leans a little toward the cleaner
  }
}
