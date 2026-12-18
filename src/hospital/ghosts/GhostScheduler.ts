import { createRng } from '../../core/Random';
import type { Rng } from '../../core/Random';
import { ghostAnchors, distance } from './GhostAnchors';
import type { Point } from './GhostAnchors';
import { GHOSTS, GHOST_BY_ID } from './GhostCatalog';
import type { GhostDef, GhostId } from './GhostCatalog';

/**
 * GhostScheduler — decides when and where ghost events happen. Pure logic (no three.js), so a server can run it and
 * every client can play the same event from its seed and start time.
 *
 * Approved timing (LEVEL_DESIGN_MAP_002.md 6.2): a random gap of 45 to 75 s between ghost events, and a cooldown of
 * 30 s per ghost. That is roughly one or two events per round. Events are atmosphere: the scheduler knows nothing
 * about anomalies, rounds or answers.
 */
export interface SchedulerConfig {
  gapMin: number;
  gapMax: number;
  /** A ghost cannot appear again for this long after its last event ended. */
  cooldown: number;
  /** Chance that an event happens close to a player (otherwise far). */
  closeChance: number;
  closeRange: readonly [number, number];
  farRange: readonly [number, number];
}

export const DEFAULT_SCHEDULER_CONFIG: SchedulerConfig = {
  gapMin: 45,
  gapMax: 75,
  cooldown: 30,
  closeChance: 0.4,
  closeRange: [3, 8],
  farRange: [12, 32],
};

export interface SchedulerPlayer {
  id: string;
  /** Plan position (x east, y north). */
  x: number;
  y: number;
}

export interface SchedulerWorld {
  /** The round is in its exploring phase. */
  exploring: boolean;
  players: readonly SchedulerPlayer[];
}

/** One ghost event. Everything random inside it comes from `seed`, so all clients play the same thing. */
export interface GhostEvent {
  instanceId: number;
  ghostId: GhostId;
  spaceId: string;
  x: number;
  y: number;
  /** Direction the ghost faces: a bearing, 0 = north (+y), PI/2 = east (+x). */
  yaw: number;
  seed: number;
  durationSec: number;
  range: 'close' | 'far';
  /** A haunt for one player only: just that client plays it. Null for a shared event. */
  forPlayer: string | null;
}

export class GhostScheduler {
  private readonly config: SchedulerConfig;
  private readonly rng: Rng;
  private clock = 0;
  private nextAt: number;
  private nextInstance = 1;
  private readonly cooldownUntil = new Map<GhostId, number>();

  constructor(seed: number, config: SchedulerConfig = DEFAULT_SCHEDULER_CONFIG) {
    this.config = config;
    this.rng = createRng(seed);
    this.nextAt = this.rollGap();
  }

  /** A new round starts: events begin again after a fresh gap, and nothing carries over. */
  resetRound(): void {
    this.clock = 0;
    this.cooldownUntil.clear();
    this.nextAt = this.rollGap();
  }

  /** Seconds until the next shared event (for tests and the debug view). */
  get secondsToNext(): number {
    return Math.max(0, this.nextAt - this.clock);
  }

  /** Advance time. Returns a new shared event when it is due, otherwise null. Time only passes while exploring. */
  update(dt: number, world: SchedulerWorld): GhostEvent | null {
    if (!world.exploring || world.players.length === 0) return null;
    this.clock += dt;
    if (this.clock < this.nextAt) return null;
    const event = this.pick(world.players, null);
    // Whether or not an event was possible, the next one is a full gap away, so the pace stays calm.
    this.nextAt = this.clock + this.rollGap();
    return event;
  }

  /**
   * A haunt for one player (after an elevator tie): a close encounter for that player only. It does not use up the
   * regular gap and ignores the per-ghost cooldown, but it never starts while another event is on top of that player.
   */
  haunt(player: SchedulerPlayer): GhostEvent | null {
    return this.pick([player], player.id, true);
  }

  private rollGap(): number {
    return this.config.gapMin + this.rng.next() * (this.config.gapMax - this.config.gapMin);
  }

  private pick(players: readonly SchedulerPlayer[], forPlayer: string | null, ignoreCooldown = false): GhostEvent | null {
    const free = GHOSTS.filter((g) => ignoreCooldown || (this.cooldownUntil.get(g.id) ?? 0) <= this.clock);
    const close = forPlayer !== null || this.rng.next() < this.config.closeChance;
    const range = close ? this.config.closeRange : this.config.farRange;
    const target = players[Math.floor(this.rng.next() * players.length)] as SchedulerPlayer;

    // Try the ghosts in weighted random order until one has a spot at the wanted distance.
    const pool = [...free];
    while (pool.length > 0) {
      const index = this.weightedIndex(pool);
      const ghost = pool.splice(index, 1)[0] as GhostDef;
      const spot = this.spotFor(ghost, target, range, players);
      if (!spot) continue;
      const instanceId = this.nextInstance++;
      const seed = Math.floor(this.rng.next() * 0x100000000) >>> 0;
      this.cooldownUntil.set(ghost.id, this.clock + ghost.duration + this.config.cooldown);
      const toTarget = Math.atan2(target.x - spot.point.x, target.y - spot.point.y);
      return {
        instanceId,
        ghostId: ghost.id,
        spaceId: spot.spaceId,
        x: spot.point.x,
        y: spot.point.y,
        yaw: toTarget,
        seed,
        durationSec: ghost.duration,
        range: close ? 'close' : 'far',
        forPlayer,
      };
    }
    return null;
  }

  private spotFor(ghost: GhostDef, target: SchedulerPlayer, range: readonly [number, number], players: readonly SchedulerPlayer[]): { spaceId: string; point: Point } | null {
    const candidates: Array<{ spaceId: string; point: Point; score: number }> = [];
    for (const spaceId of ghost.spaces) {
      for (const point of ghostAnchors(spaceId)) {
        const d = distance(point, target);
        // Never appear right on top of anybody.
        if (players.some((p) => distance(point, p) < 2.5)) continue;
        const outside = d < range[0] ? range[0] - d : d > range[1] ? d - range[1] : 0;
        candidates.push({ spaceId, point, score: outside });
      }
    }
    if (candidates.length === 0) return null;
    // Keep the spots closest to the wanted distance, so a far event stays far and a close one stays close.
    const min = Math.min(...candidates.map((c) => c.score));
    const near = candidates.filter((c) => c.score === min);
    const chosen = near[Math.floor(this.rng.next() * near.length)];
    return chosen ? { spaceId: chosen.spaceId, point: chosen.point } : null;
  }

  private weightedIndex(pool: readonly GhostDef[]): number {
    const total = pool.reduce((sum, g) => sum + g.weight, 0);
    let roll = this.rng.next() * total;
    for (let i = 0; i < pool.length; i += 1) {
      roll -= (pool[i] as GhostDef).weight;
      if (roll < 0) return i;
    }
    return pool.length - 1;
  }
}

export function ghostDef(id: GhostId): GhostDef {
  const def = GHOST_BY_ID.get(id);
  if (!def) throw new Error(`Unknown ghost ${id}`);
  return def;
}
