import type { EventTrigger } from './HospitalEventDefs';

/** The local player as an event sees them: plan position and the bearing the camera looks along (0 = north, PI/2 = east). */
export interface EventObserver {
  readonly x: number;
  readonly y: number;
  readonly bearing: number;
}

/** Angle (radians, 0..PI) between where the player looks and the direction to a point. */
export function viewAngleTo(o: EventObserver, x: number, y: number): number {
  const to = Math.atan2(x - o.x, y - o.y);
  let d = (o.bearing - to) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/** Looking at it: within this angle of the view direction (the camera's field of view is about 65 degrees tall). */
export const LOOK_HALF_ANGLE = 0.6;
/** Clearly turned away: more than this from the view direction. */
export const AWAY_ANGLE = 1.35;
/** Seconds the player must look at a `lookAway` object before it may change. */
export const SEEN_SECONDS = 0.6;
/** Seconds the player must be turned away before it changes. */
export const AWAY_SECONDS = 0.7;
/** Seconds inside the room before an `enter` event starts (so the player is through the door). */
export const ENTER_SECONDS = 0.35;
/** Seconds with the object behind the player before a `behind` event starts. */
export const BEHIND_SECONDS = 0.5;
const SEEN_RANGE = 15;

/**
 * TriggerWatch — decides when an armed event starts for the local player. Pure logic: it reads the player's position,
 * view bearing and current room, and fires once. `reset` re-arms it (a new round or a new change from the server).
 */
export class TriggerWatch {
  private readonly trigger: EventTrigger;
  private readonly space: string;
  private readonly x: number;
  private readonly y: number;
  private seen = 0;
  private away = 0;
  private dwell = 0;
  private fired = false;

  constructor(trigger: EventTrigger, space: string, x: number, y: number) {
    this.trigger = trigger;
    this.space = space;
    this.x = x;
    this.y = y;
  }

  get hasFired(): boolean {
    return this.fired;
  }

  /** For `lookAway`: the player has looked at the object long enough. */
  get hasBeenSeen(): boolean {
    return this.seen >= SEEN_SECONDS;
  }

  reset(): void {
    this.seen = 0;
    this.away = 0;
    this.dwell = 0;
    this.fired = false;
  }

  /** Returns true on the one frame the event starts. `space` is the room or corridor the player stands in. */
  update(dt: number, o: EventObserver, space: string | null): boolean {
    if (this.fired) return false;
    const inSpace = space === this.space;
    const dist = Math.hypot(this.x - o.x, this.y - o.y);
    const angle = viewAngleTo(o, this.x, this.y);
    const radius = this.trigger.radius ?? Infinity;
    let fire = false;
    switch (this.trigger.kind) {
      case 'enter':
        this.dwell = inSpace && dist <= radius ? this.dwell + dt : 0;
        fire = this.dwell >= ENTER_SECONDS;
        break;
      case 'near':
        fire = inSpace && dist <= radius;
        break;
      case 'behind':
        this.dwell = inSpace && dist <= radius && angle > Math.PI / 2 ? this.dwell + dt : 0;
        fire = this.dwell >= BEHIND_SECONDS;
        break;
      case 'ahead':
        fire = inSpace && dist <= radius && dist >= (this.trigger.minRadius ?? 0) && angle < LOOK_HALF_ANGLE;
        break;
      case 'lookAway': {
        if (this.seen < SEEN_SECONDS) {
          if (inSpace && dist <= SEEN_RANGE && angle < LOOK_HALF_ANGLE) this.seen += dt;
          break;
        }
        // Seen: it changes once the player has turned away (or left the room) for a moment.
        const turnedAway = !inSpace || angle > AWAY_ANGLE;
        this.away = turnedAway ? this.away + dt : 0;
        fire = this.away >= AWAY_SECONDS;
        break;
      }
    }
    if (fire) this.fired = true;
    return fire;
  }
}
