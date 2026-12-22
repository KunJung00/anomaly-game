import { Group } from 'three';
import { GhostActor } from './GhostActor';
import type { ObserverState } from './GhostActor';
import { GHOST_BY_ID } from './GhostCatalog';
import type { GhostEffect, GhostId } from './GhostCatalog';
import { createGhostModel } from './GhostModels';
import type { GhostModel } from './GhostModels';
import { GhostScheduler } from './GhostScheduler';
import type { GhostEvent, HauntSpot } from './GhostScheduler';

/**
 * What a ghost event may change in the hospital. All of it is atmosphere that leaves no trace: light, shadows, sound.
 * Objects that move or wake up are anomaly events, never ghosts (see GhostCatalog).
 */
export interface GhostWorld {
  lighting: { flickerSpace(spaceId: string, seconds: number): void; blackoutSpace(spaceId: string, seconds: number): void };
  shadows: { walk(spaceId: string, seconds: number, seed: number): void };
}

export interface GhostDirectorDeps {
  world: GhostWorld;
  /** The flashlight, for the scripted malfunction (null when the player has none). */
  flashlight: { triggerScripted(): boolean } | null;
  /** Play a sound at a plan position. Optional: the game also runs without audio. */
  sound?: (soundId: string, x: number, y: number, gain: number, refDistance: number) => void;
  /** The local player: plan position, the bearing of the camera, and the flashlight level. */
  observer(): ObserverState;
  /** Id of the local player: a name, or a function when the id is only known after joining a room. */
  localPlayerId: string | (() => string);
  /**
   * Events come from the server (multiplayer): this director then never schedules by itself and never makes its own
   * haunts. Start them with `start(event, elapsedSeconds)`.
   */
  external?: boolean;
  /** The ghost that haunts this round, or null (then no ghost appears). */
  roundGhost(): GhostId | null;
  /** Whether a room is open in this round (all are when absent). */
  isOpen?(spaceId: string): boolean;
  /** Where a haunt stands: in the elevator cab with the player, or null when the player is not in it. */
  hauntSpot?(): HauntSpot | null;
  /** The round is in its exploring phase (events only start then; haunts only outside it). */
  exploring(): boolean;
  seed: number;
}

interface Running {
  readonly actor: GhostActor;
  readonly model: GhostModel;
  readonly pending: GhostEffect[];
  alpha: number;
}

/** A scripted flashlight failure only happens when the player is this close to the event (metres). */
const FLASHLIGHT_EFFECT_RANGE = 14;

/**
 * GhostDirector — runs the ghost of the round on MAP_002: the scheduler decides when, a GhostActor plays each event, a model
 * shows it, and the event's atmosphere effects (flickering light, wall shadows, sound, a scripted flashlight failure)
 * happen on their own timeline.
 *
 * A ghost is an anomaly of the round (approved 2026-12-22), but this class does not know that: it is told which ghost may
 * appear (`roundGhost`) and never changes a prop, a round or an answer. Models are pooled per ghost, so nothing is built during play after
 * the first appearance of each ghost.
 */
export class GhostDirector {
  readonly root = new Group();
  readonly scheduler: GhostScheduler;
  /** Called when an event starts (debug and tests). */
  onEvent: ((event: GhostEvent) => void) | null = null;

  private readonly deps: GhostDirectorDeps;
  private readonly running: Running[] = [];
  private readonly free = new Map<GhostId, GhostModel[]>();
  private clock = 0;
  private external: boolean;
  private readonly hauntQueue: Array<{ playerId: string; delay: number }> = [];

  private get localId(): string {
    const id = this.deps.localPlayerId;
    return typeof id === 'function' ? id() : id;
  }

  constructor(deps: GhostDirectorDeps) {
    this.deps = deps;
    this.external = deps.external ?? false;
    this.root.name = 'AbandonedHospitalGhosts';
    this.scheduler = new GhostScheduler(deps.seed);
  }

  /** Switch between local scheduling (single player) and events that come from the server (multiplayer). */
  setExternal(external: boolean): void {
    this.external = external;
    this.hauntQueue.length = 0;
  }

  /** Ghosts on stage right now. */
  get activeGhosts(): ReadonlyArray<{ ghostId: GhostId; x: number; y: number; alpha: number }> {
    return this.running.map((r) => ({ ghostId: r.actor.event.ghostId, ...r.actor.position, alpha: r.alpha }));
  }

  /** Distance in metres to the nearest ghost the player can currently see, or null. The flashlight uses it. */
  nearestGhostDistance(): number | null {
    const o = this.deps.observer();
    let best: number | null = null;
    for (const r of this.running) {
      if (r.alpha < 0.1) continue;
      const d = Math.hypot(r.actor.position.x - o.x, r.actor.position.y - o.y);
      if (best === null || d < best) best = d;
    }
    return best;
  }

  /** A new round starts: ghosts go away and the first event is a fresh gap away. */
  resetRound(): void {
    this.cancelAll();
    this.hauntQueue.length = 0;
    this.scheduler.resetRound();
  }

  /** Remove every ghost at once. */
  cancelAll(): void {
    for (const r of [...this.running]) this.release(r);
  }

  /**
   * The elevator vote was a tie and this player must be haunted. The ghost comes while the result is on screen: in the next
   * round it would look like an anomaly. Only that player sees it.
   */
  queueHaunt(playerId: string, delaySeconds = 2.5): void {
    if (!this.external && playerId === this.localId) this.hauntQueue.push({ playerId, delay: delaySeconds });
  }

  /** A close ghost for one player alone, right now. */
  haunt(playerId: string): void {
    if (this.external || playerId !== this.localId) return; // only that client plays it; in multiplayer the server decides
    const o = this.deps.observer();
    const event = this.scheduler.haunt({ id: playerId, x: o.x, y: o.y }, this.deps.hauntSpot?.() ?? null, this.deps.isOpen);
    if (event) this.start(event);
  }

  /** Start a specific event (tests, debug, and events received from a server). `elapsedSeconds` > 0 catches up a late join. */
  start(received: GhostEvent, elapsedSeconds = 0): void {
    if (received.forPlayer !== null && received.forPlayer !== this.localId) return;
    const event = received.forPlayer === null ? received : this.inSight(received);
    const def = GHOST_BY_ID.get(event.ghostId);
    if (!def) return;
    const model = this.acquire(event.ghostId);
    model.setAlpha(0);
    this.root.add(model.root);
    const actor = new GhostActor(event, def);
    if (elapsedSeconds > 0) actor.fastForward(elapsedSeconds, this.deps.observer());
    // Effects that were due before a late joiner arrived are not replayed.
    const pending = def.effects.filter((e) => e.at > elapsedSeconds).sort((a, b) => a.at - b.at);
    this.running.push({ actor, model, pending, alpha: 0 });
    this.onEvent?.(event);
  }

  /** A haunt is seen by one player only, so it stands where that player is looking right now (the server cannot know that). */
  private inSight(event: GhostEvent): GhostEvent {
    const spot = this.deps.hauntSpot?.();
    if (!spot) return event;
    const o = this.deps.observer();
    return { ...event, ...spot, yaw: Math.atan2(o.x - spot.x, o.y - spot.y) };
  }

  update(dt: number): void {
    this.clock += dt;
    const obs = this.deps.observer();
    const exploring = this.deps.exploring();
    if (!this.external && !exploring) {
      for (const h of [...this.hauntQueue]) {
        h.delay -= dt;
        if (h.delay <= 0) {
          this.hauntQueue.splice(this.hauntQueue.indexOf(h), 1);
          this.haunt(h.playerId);
        }
      }
    }
    if (!this.external && exploring) {
      const event = this.scheduler.update(dt, { exploring: true, ghostId: this.deps.roundGhost(), players: [{ id: this.localId, x: obs.x, y: obs.y }], isOpen: this.deps.isOpen });
      if (event) this.start(event);
    } else if (!exploring) {
      for (const r of this.running) if (r.actor.event.forPlayer === null) r.actor.dismiss();
    }

    for (const r of [...this.running]) {
      const pose = r.actor.update(dt, obs);
      r.alpha = pose.alpha;
      r.model.root.position.set(pose.x, 0, -pose.y);
      r.model.root.rotation.y = -pose.bearing;
      r.model.head.rotation.y = -(pose.headBearing - pose.bearing);
      r.model.setAlpha(pose.alpha);
      r.model.animate(this.clock, pose.moving);
      while (r.pending.length > 0 && (r.pending[0] as GhostEffect).at <= r.actor.elapsed) this.apply(r, r.pending.shift() as GhostEffect, obs);
      if (r.actor.finished) this.release(r);
    }
  }

  dispose(): void {
    this.cancelAll();
    for (const list of this.free.values()) for (const m of list) m.dispose();
    this.free.clear();
    this.root.removeFromParent();
  }

  private apply(r: Running, effect: GhostEffect, obs: ObserverState): void {
    const e = r.actor.event;
    const w = this.deps.world;
    switch (effect.type) {
      case 'flicker':
        w.lighting.flickerSpace(e.spaceId, 3);
        break;
      case 'blackout':
        w.lighting.blackoutSpace(e.spaceId, 4);
        break;
      case 'shadow':
        w.shadows.walk(e.spaceId, 4, e.seed);
        break;
      case 'flashlight':
        if (Math.hypot(r.actor.position.x - obs.x, r.actor.position.y - obs.y) < FLASHLIGHT_EFFECT_RANGE) this.deps.flashlight?.triggerScripted();
        break;
      case 'sound':
        if (effect.sound) this.deps.sound?.(effect.sound, r.actor.position.x, r.actor.position.y, 0.5, 5);
        break;
    }
  }

  private acquire(id: GhostId): GhostModel {
    return this.free.get(id)?.pop() ?? createGhostModel(id);
  }

  private release(r: Running): void {
    const index = this.running.indexOf(r);
    if (index >= 0) this.running.splice(index, 1);
    r.model.setAlpha(0);
    r.model.root.removeFromParent();
    const list = this.free.get(r.actor.event.ghostId);
    if (list) list.push(r.model);
    else this.free.set(r.actor.event.ghostId, [r.model]);
  }
}
