import { ghostPlan } from './GhostChoreography';
import { NpcManager } from './NpcManager';
import type { NpcActive, NpcDeps } from './NpcManager';
import type { AmbientEvent } from './AmbientTypes';
import type { NpcPlan } from './NpcChoreography';

export interface GhostDeps extends NpcDeps {
  /** A soft sound where the ghost appears (optional). */
  sound?(soundId: string, x: number, z: number, gain: number, refDistance: number): void;
  /** Where the player is looking: position and camera yaw (forward on the ground is (-sin yaw, -cos yaw)). */
  view?(): { x: number; z: number; yaw: number };
}

/** The sound each ghost event makes at the moment the player looks at it (once per event). */
export const GHOST_NOTICE_SOUND: Readonly<Record<string, string>> = {
  'GE-01': 'AMB13',
  'GE-02': 'AMB10',
  'GE-03': 'AMB13',
  'GE-04': 'AMB11',
  'GE-05': 'AMB12',
  'GE-06': 'AMB10',
  'GE-07': 'AMB10',
  'GE-08': 'AMB13',
};

/** The ghost counts as looked at when it is within this angle of the view direction (radians, about 22 degrees). */
export const GHOST_NOTICE_ANGLE = 0.39;
/** ...and no farther than this (metres). */
export const GHOST_NOTICE_RANGE = 22;
/** The ghost must be at least this visible before it can be noticed (so a fade-in is not triggered early). */
const NOTICE_MIN_OPACITY = 0.5;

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
  private readonly view: GhostDeps['view'];
  private readonly noticed = new Set<string>();

  constructor(deps: GhostDeps) {
    super(deps);
    this.eventType = 'ghost';
    this.keepAwayFromPlayer = false; // ghosts are meant to appear near the player
    this.sound = deps.sound;
    this.view = deps.view;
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
    this.checkNoticed(a, x, z);
    if (Math.hypot(x - player.x, z - player.z) < GHOST_DISMISS_DISTANCE) a.cancel = { at: a.elapsed, ms: DISMISS_FADE_MS };
  }

  /** The first time the player looks straight at a visible ghost, it makes its own sound at its position. */
  private checkNoticed(a: NpcActive, x: number, z: number): void {
    const id = a.event.eventId;
    const soundId = GHOST_NOTICE_SOUND[id];
    if (!soundId || !this.sound || !this.view || a.appliedOpacity < NOTICE_MIN_OPACITY) return;
    const key = `${id}:${a.event.seed}`;
    if (this.noticed.has(key)) return;
    const v = this.view();
    const dx = x - v.x;
    const dz = z - v.z;
    const dist = Math.hypot(dx, dz);
    if (dist > GHOST_NOTICE_RANGE) return;
    const cos = dist < 0.001 ? 1 : (dx * -Math.sin(v.yaw) + dz * -Math.cos(v.yaw)) / dist;
    if (Math.acos(Math.min(1, Math.max(-1, cos))) > GHOST_NOTICE_ANGLE) return;
    this.noticed.add(key);
    this.sound(soundId, x, z, 0.55, 5);
  }
}
