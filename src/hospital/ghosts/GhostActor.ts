import { createRng } from '../../core/Random';
import type { Rng } from '../../core/Random';
import { CORRIDORS, ROOMS } from '../../world/maps/abandoned-hospital/HospitalLayout';
import { distance, ghostAnchors } from './GhostAnchors';
import type { Point } from './GhostAnchors';
import type { GhostDef } from './GhostCatalog';
import type { GhostEvent } from './GhostScheduler';

/** What the local player is doing, as far as a ghost cares. Plan coordinates, bearings (0 = north, PI/2 = east). */
export interface ObserverState {
  x: number;
  y: number;
  /** Bearing the camera looks along. */
  bearing: number;
  /** Flashlight strength 0 to 1 (0 when it is out). */
  beamLevel: number;
}

export interface GhostPose {
  x: number;
  y: number;
  /** Bearing the body faces. */
  bearing: number;
  /** Bearing the head looks along (differs from the body when it turns toward the player). */
  headBearing: number;
  /** 0 = invisible, 1 = fully visible. */
  alpha: number;
  moving: boolean;
}

const FADE_IN = 0.7;
const FADE_OUT = 0.9;
const VANISH_SECONDS = 0.6;
/** The ghost counts as looked at when it is within this angle of the view direction and no farther than this. */
export const VIEW_HALF_ANGLE = 0.5;
export const VIEW_RANGE = 30;
/** The flashlight beam: a narrower cone and a shorter range. */
export const BEAM_HALF_ANGLE = 0.3;
export const BEAM_RANGE = 13;
const DOOR_LIGHT_RANGE = 18;
const MIRROR_RANGE = 9;

export const bearingTo = (from: Point, to: Point): number => Math.atan2(to.x - from.x, to.y - from.y);

export function angleBetween(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

function turnToward(current: number, target: number, step: number): number {
  let d = (target - current) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return current + Math.max(-step, Math.min(step, d));
}

/** The room or corridor rectangle a space id names. */
function spaceRect(id: string): { x0: number; x1: number; y0: number; y1: number } | null {
  return ROOMS.find((r) => r.id === id)?.rect ?? CORRIDORS.find((c) => c.id === id)?.rect ?? null;
}

/**
 * GhostActor — plays one ghost event. The shared part (where it starts, when it ends, its seed) comes from the event;
 * the reactions to the local player (stops when looked at, flees, turns its head, vanishes) are a client-side detail and
 * only change how this one player sees the ghost. It never touches anomalies, rounds or physics.
 */
export class GhostActor {
  readonly event: GhostEvent;
  readonly def: GhostDef;

  private readonly rng: Rng;
  private t = 0;
  private x: number;
  private y: number;
  private bearing: number;
  private headBearing: number;
  private seen = 0;
  private vanishLeft: number | null = null;
  private unobserved = 0;
  private hops = 0;
  private moving = false;
  private readonly walkTarget: Point | null;
  private readonly home: Point;

  constructor(event: GhostEvent, def: GhostDef) {
    this.event = event;
    // A haunt is a figure that simply stands there, turned toward its one player.
    this.def = event.forPlayer === null ? def : { ...def, visibility: 'always', movement: 'static', reacts: { turnHead: 'fast' } };
    this.rng = createRng(event.seed);
    this.x = event.x;
    this.y = event.y;
    this.home = { x: event.x, y: event.y };
    this.bearing = event.yaw;
    this.headBearing = event.yaw;
    this.walkTarget = this.chooseWalkTarget();
  }

  get elapsed(): number {
    return this.t;
  }

  get finished(): boolean {
    return this.t >= this.event.durationSec || (this.vanishLeft !== null && this.vanishLeft <= 0);
  }

  get position(): Point {
    return { x: this.x, y: this.y };
  }

  /** Catch up with an event that started `seconds` ago (a player who joined late or reconnected). */
  fastForward(seconds: number, observer: ObserverState): void {
    for (let t = 0; t < seconds; t += 0.25) this.update(Math.min(0.25, seconds - t), observer);
  }

  /** Make the ghost fade away now (the round ended, or the player left). */
  dismiss(): void {
    if (this.vanishLeft === null) this.vanishLeft = VANISH_SECONDS;
  }

  update(dt: number, observer: ObserverState): GhostPose {
    this.t += dt;
    const here: Point = { x: this.x, y: this.y };
    const toGhost = bearingTo(observer, here);
    const dist = distance(observer, here);
    const looking = angleBetween(observer.bearing, toGhost) < VIEW_HALF_ANGLE && dist < VIEW_RANGE;
    const inBeam = observer.beamLevel > 0.2 && angleBetween(observer.bearing, toGhost) < BEAM_HALF_ANGLE && dist < BEAM_RANGE;
    // A ghost only counts as watched by what the player can really see.
    const observed = this.def.visibility === 'beam' ? inBeam : looking;
    this.unobserved = observed ? 0 : this.unobserved + dt;
    this.moving = false;

    const r = this.def.reacts;
    if (r.vanishNear !== undefined && dist < r.vanishNear) this.dismiss();
    if (r.vanishWhenObserved && observed && this.t > 1.5) this.dismiss();
    if (this.vanishLeft !== null) this.vanishLeft -= dt;

    this.move(dt, observer, dist, observed);
    this.turn(dt, observer);

    const at = this.drawnAt(observer);
    return {
      x: at.x,
      y: at.y,
      bearing: this.bearing,
      headBearing: this.headBearing,
      alpha: this.alpha(dt, dist, looking, inBeam),
      moving: this.moving,
    };
  }

  private move(dt: number, observer: ObserverState, dist: number, observed: boolean): void {
    const speed = this.def.speed;
    switch (this.def.movement) {
      case 'static':
        break;
      case 'walk':
      case 'crawl': {
        if (!this.walkTarget || (this.def.reacts.stopWhenObserved && observed)) break;
        this.stepToward(this.walkTarget, speed * dt);
        break;
      }
      case 'creep': {
        const rate = this.def.reacts.approachWhenUnobserved ?? speed;
        if (!observed && dist > 2.4) this.stepToward({ x: observer.x, y: observer.y }, rate * dt);
        break;
      }
      case 'flee': {
        const near = this.def.reacts.fleeNear ?? 6;
        if (dist < near) {
          const away = bearingTo({ x: observer.x, y: observer.y }, { x: this.x, y: this.y });
          this.stepToward({ x: this.x + Math.sin(away) * 10, y: this.y + Math.cos(away) * 10 }, speed * dt);
        }
        break;
      }
      case 'teleport': {
        if (this.def.reacts.teleportWhenUnobserved && this.unobserved > 2.5 && this.hops < 3) {
          const spots = ghostAnchors(this.event.spaceId);
          const spot = spots[Math.floor(this.rng.next() * spots.length)];
          if (spot) {
            this.x = spot.x;
            this.y = spot.y;
            this.hops += 1;
            this.unobserved = 0;
          }
        }
        break;
      }
    }
  }

  /** Move toward a point and keep inside the room or corridor the event started in. */
  private stepToward(target: Point, step: number): void {
    const d = distance({ x: this.x, y: this.y }, target);
    if (d < 0.05) return;
    const f = Math.min(1, step / d);
    const from: Point = { x: this.x, y: this.y };
    const nx = this.x + (target.x - this.x) * f;
    const ny = this.y + (target.y - this.y) * f;
    const rect = spaceRect(this.event.spaceId);
    const m = 0.5;
    this.x = rect ? Math.min(rect.x1 - m, Math.max(rect.x0 + m, nx)) : nx;
    this.y = rect ? Math.min(rect.y1 - m, Math.max(rect.y0 + m, ny)) : ny;
    if (distance(from, { x: this.x, y: this.y }) > 1e-6) {
      this.bearing = bearingTo(from, { x: this.x, y: this.y });
      this.moving = true;
    }
  }

  private turn(dt: number, observer: ObserverState): void {
    const mode = this.def.reacts.turnHead;
    if (!mode) {
      this.headBearing = this.bearing;
      return;
    }
    const rate = mode === 'fast' ? 4 : mode === 'medium' ? 1.6 : 0.6;
    this.headBearing = turnToward(this.headBearing, bearingTo({ x: this.x, y: this.y }, observer), rate * dt);
  }

  /** Where the ghost is drawn. The mirror figure copies the player's sideways movement, a little smaller than the real one. */
  private drawnAt(observer: ObserverState): Point {
    if (!this.def.reacts.mirrorsPlayer) return { x: this.x, y: this.y };
    const b = this.event.yaw;
    const tangent = { x: Math.cos(b), y: -Math.sin(b) };
    const lateral = (observer.x - this.home.x) * tangent.x + (observer.y - this.home.y) * tangent.y;
    const shift = Math.max(-0.35, Math.min(0.35, -lateral * 0.4));
    return { x: this.home.x + tangent.x * shift, y: this.home.y + tangent.y * shift };
  }

  private alpha(dt: number, dist: number, looking: boolean, inBeam: boolean): number {
    const fadeIn = Math.min(1, this.t / FADE_IN);
    const left = this.event.durationSec - this.t;
    const fadeOut = Math.min(1, Math.max(0, left / FADE_OUT));
    const vanish = this.vanishLeft === null ? 1 : Math.max(0, this.vanishLeft / VANISH_SECONDS);
    let visible: boolean;
    switch (this.def.visibility) {
      case 'always':
        visible = true;
        break;
      case 'beam':
        visible = inBeam;
        break;
      case 'doorLight':
        visible = looking && dist < DOOR_LIGHT_RANGE;
        break;
      case 'mirror':
        visible = looking && dist < MIRROR_RANGE;
        break;
    }
    // Ease the visibility so a ghost never pops: it takes about 0.15 s to appear and 0.3 s to disappear.
    this.seen += ((visible ? 1 : 0) - this.seen) * Math.min(1, dt * (visible ? 7 : 3.5));
    return Math.min(fadeIn, fadeOut, vanish) * this.seen;
  }

  private chooseWalkTarget(): Point | null {
    if (this.def.movement !== 'walk' && this.def.movement !== 'crawl') return null;
    const rect = spaceRect(this.event.spaceId);
    if (!rect) return null;
    const isCorridor = CORRIDORS.some((c) => c.id === this.event.spaceId);
    if (isCorridor) {
      const dir = this.rng.next() < 0.5 ? -1 : 1;
      const reach = this.def.speed * this.event.durationSec;
      if (rect.y1 - rect.y0 > rect.x1 - rect.x0) {
        return { x: this.event.x, y: Math.min(rect.y1 - 1, Math.max(rect.y0 + 1, this.event.y + dir * reach)) };
      }
      return { x: Math.min(rect.x1 - 1, Math.max(rect.x0 + 1, this.event.x + dir * reach)), y: this.event.y };
    }
    // In a room it walks toward the middle, or across the room for a crawler.
    const centre = { x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 };
    if (this.def.movement === 'crawl') {
      const across = this.rng.next() < 0.5 ? -1 : 1;
      return { x: Math.min(rect.x1 - 1, Math.max(rect.x0 + 1, centre.x + across * 3)), y: this.event.y };
    }
    return centre;
  }
}
