import { ghostPlan } from './GhostChoreography';
import { NpcManager } from './NpcManager';
import type { NpcActive, NpcDeps } from './NpcManager';
import type { AmbientEvent } from './AmbientTypes';
import type { NpcPlan } from './NpcChoreography';

export interface GhostDeps extends NpcDeps {
  /** A soft sound where the ghost appears (optional). */
  sound?(soundId: string, x: number, z: number, gain: number, refDistance: number): void;
}

/** A ghost vanishes for good when the player comes closer than this (metres). */
export const GHOST_DISMISS_DISTANCE = 2.2;
const DISMISS_FADE_MS = 600;

/**
 * GhostManager — plays ghost events (GE-01..08). It works like NpcManager (visual only: no physics body, no collider,
 * not an anomaly target, deterministic from the event) with two differences: a ghost fades away for good when
 * the player gets close, and it makes a soft sound when it appears.
 */
export class GhostManager extends NpcManager {
  private readonly sound: GhostDeps['sound'];

  constructor(deps: GhostDeps) {
    super(deps);
    this.eventType = 'ghost';
    this.keepAwayFromPlayer = false; // ghosts are meant to appear near the player
    this.sound = deps.sound;
  }

  protected override makePlan(event: AmbientEvent, profile: 'full' | 'reduced'): NpcPlan | null {
    return ghostPlan(event.eventId, event.areaId, event.seed, profile);
  }

  protected override onStart(a: NpcActive): void {
    if (a.elapsed > 500) return; // joined late: the ghost is already there, no new appearance sound
    const first = a.plan.segs[0];
    if (first && this.sound) this.sound('AMB09', first.from.x, first.from.z, 0.3, 4);
  }

  protected override afterSample(a: NpcActive, x: number, z: number, player: { x: number; z: number }): void {
    if (a.cancel) return;
    if (Math.hypot(x - player.x, z - player.z) < GHOST_DISMISS_DISTANCE) a.cancel = { at: a.elapsed, ms: DISMISS_FADE_MS };
  }
}
