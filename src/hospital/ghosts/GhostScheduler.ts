import { createRng } from '../../core/Random';
import type { Rng } from '../../core/Random';
import { ghostAnchors, distance } from './GhostAnchors';
import type { Point } from './GhostAnchors';
import { GHOST_BY_ID } from './GhostCatalog';
import type { GhostDef, GhostId } from './GhostCatalog';

/**
 * GhostScheduler — decides when and where the ghost of the round appears. Pure logic (no three.js), so a server can run it
 * and every client can play the same event from its seed and start time.
 *
 * Approved 2026-12-22 (LEVEL_DESIGN_MAP_002.md 6.2): a ghost appears only when it was chosen for the round, and then it
 * keeps coming back so the players can find it. Whoever comes near a place it haunts sees it soon. The scheduler is told
 * which ghost to use; it knows nothing about rounds or answers.
 */
export interface SchedulerConfig {
  /** Seconds before the first appearance, and between the end of one appearance and the next. */
  gapMin: number;
  gapMax: number;
  /** A player this close to a place the ghost haunts (metres) makes it come within `nearDelay` seconds. */
  nearHome: number;
  nearDelay: number;
  /** It never comes back sooner than this after its last appearance (seconds). */
  rest: number;
  /** Chance that it appears close to a player (otherwise far). */
  closeChance: number;
  closeRange: readonly [number, number];
  farRange: readonly [number, number];
}

export const DEFAULT_SCHEDULER_CONFIG: SchedulerConfig = {
  gapMin: 15,
  gapMax: 25,
  nearHome: 10,
  nearDelay: 4,
  rest: 10,
  closeChance: 0.5,
  closeRange: [3, 8],
  farRange: [12, 32],
};

/** Ghosts that can haunt a player inside the elevator: standing figures that fit in the cab. */
const HAUNTERS: readonly GhostId[] = ['faceless', 'nurse', 'lostChild', 'doctor', 'forgotten', 'surgeon'];
/** A haunt fits inside the result screen (10 s). */
const HAUNT_SECONDS = 6;

export interface SchedulerPlayer {
  id: string;
  /** Plan position (x east, y north). */
  x: number;
  y: number;
}

type SpaceFilter = (spaceId: string) => boolean;
const ALL_OPEN: SpaceFilter = () => true;

export interface SchedulerWorld {
  /** The round is in its exploring phase. */
  exploring: boolean;
  /** The ghost that haunts this round, or null: then nothing appears. */
  ghostId: GhostId | null;
  players: readonly SchedulerPlayer[];
  /** Rooms that are closed in this round never show a ghost. All spaces are open when this is absent. */
  isOpen?: SpaceFilter;
}

/** Where a haunt happens. */
export interface HauntSpot extends Point {
  spaceId: string;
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
  /** A haunt on the result screen, for one player only: just that client plays it. Null for a shared event. */
  forPlayer: string | null;
}

export class GhostScheduler {
  private readonly config: SchedulerConfig;
  private readonly rng: Rng;
  private clock = 0;
  private nextAt: number;
  private restUntil = 0;
  private nextInstance = 1;

  constructor(seed: number, config: SchedulerConfig = DEFAULT_SCHEDULER_CONFIG) {
    this.config = config;
    this.rng = createRng(seed);
    this.nextAt = this.rollGap();
  }

  /** A new round starts: a fresh gap, and nothing carries over. */
  resetRound(): void {
    this.clock = 0;
    this.restUntil = 0;
    this.nextAt = this.rollGap();
  }

  /** Seconds until the next appearance (for tests and the debug view). */
  get secondsToNext(): number {
    return Math.max(0, this.nextAt - this.clock);
  }

  /** Advance time. Returns an appearance when it is due, otherwise null. Time only passes while a haunted round is explored. */
  update(dt: number, world: SchedulerWorld): GhostEvent | null {
    const ghost = world.ghostId === null ? undefined : GHOST_BY_ID.get(world.ghostId);
    if (!ghost || !world.exploring || world.players.length === 0) return null;
    this.clock += dt;
    const spaces = ghost.spaces.filter(world.isOpen ?? ALL_OPEN);
    const visitor = this.visitor(spaces, world.players);
    if (visitor) this.nextAt = Math.min(this.nextAt, Math.max(this.clock + this.config.nearDelay, this.restUntil));
    if (this.clock < this.nextAt) return null;

    const close = this.rng.next() < this.config.closeChance;
    const target = visitor ?? (world.players[Math.floor(this.rng.next() * world.players.length)] as SchedulerPlayer);
    const spot = this.spotFor(spaces, target, close ? this.config.closeRange : this.config.farRange, world.players);
    this.restUntil = this.clock + (spot ? ghost.duration : 0) + this.config.rest;
    this.nextAt = this.clock + (spot ? ghost.duration : 0) + this.rollGap();
    return spot ? this.event(ghost, target, spot.spaceId, spot.point, ghost.duration, close ? 'close' : 'far', null) : null;
  }

  /**
   * A haunt for one player after an elevator tie, on the result screen: the round is decided, so it cannot mislead anybody.
   * It happens at `spot` (inside the cab, with the player), or near the player when they left the cab.
   */
  haunt(player: SchedulerPlayer, spot: HauntSpot | null = null, isOpen: SpaceFilter = ALL_OPEN): GhostEvent | null {
    const ghost = ghostDef(HAUNTERS[Math.floor(this.rng.next() * HAUNTERS.length)] as GhostId);
    const place = spot ? { spaceId: spot.spaceId, point: { x: spot.x, y: spot.y } } : this.spotFor(ghost.spaces.filter(isOpen), player, this.config.closeRange, [player]);
    return place ? this.event(ghost, player, place.spaceId, place.point, HAUNT_SECONDS, 'close', player.id) : null;
  }

  private event(ghost: GhostDef, target: Point, spaceId: string, at: Point, durationSec: number, range: 'close' | 'far', forPlayer: string | null): GhostEvent {
    return {
      instanceId: this.nextInstance++,
      ghostId: ghost.id,
      spaceId,
      x: at.x,
      y: at.y,
      yaw: Math.atan2(target.x - at.x, target.y - at.y),
      seed: Math.floor(this.rng.next() * 0x100000000) >>> 0,
      durationSec,
      range,
      forPlayer,
    };
  }

  private rollGap(): number {
    return this.config.gapMin + this.rng.next() * (this.config.gapMax - this.config.gapMin);
  }

  /** The player closest to one of these places the ghost haunts, when somebody is near enough. */
  private visitor(spaces: readonly string[], players: readonly SchedulerPlayer[]): SchedulerPlayer | null {
    let best: SchedulerPlayer | null = null;
    let bestDistance = this.config.nearHome;
    for (const p of players) {
      for (const spaceId of spaces) {
        for (const a of ghostAnchors(spaceId)) {
          const d = distance(a, p);
          if (d < bestDistance) {
            best = p;
            bestDistance = d;
          }
        }
      }
    }
    return best;
  }

  private spotFor(spaces: readonly string[], target: SchedulerPlayer, range: readonly [number, number], players: readonly SchedulerPlayer[]): { spaceId: string; point: Point } | null {
    const candidates: Array<{ spaceId: string; point: Point; score: number }> = [];
    for (const spaceId of spaces) {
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
}

export function ghostDef(id: GhostId): GhostDef {
  const def = GHOST_BY_ID.get(id);
  if (!def) throw new Error(`Unknown ghost ${id}`);
  return def;
}
