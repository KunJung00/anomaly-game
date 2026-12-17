import { drawAt } from '../jumpscare/ScareRandom';
import { getAmbientEvent } from './EventDatabase';

/**
 * NPC choreography — what each normal NPC event looks like, as pure data and pure functions (no three.js).
 *
 * A plan is a timeline of segments: walk from A to B, or stay and play a clip. `sampleNpcPlan(plan, t)` gives the
 * pose at any time t, so every client that knows (eventId, areaId, seed, elapsed time) shows exactly the same
 * thing, and a player who joins late can start at the right point (nothing is sent per frame).
 * Walk routes only use the walkable floor and pass through door openings; a test checks every segment against
 * the station layout, walls and furniture.
 */

export interface Pt {
  x: number;
  z: number;
}

export interface Seg {
  t0: number;
  t1: number;
  from: Pt;
  to: Pt;
  /** Heading (radians, 0 = facing +Z) while this segment plays. */
  yaw: number;
  clip: string;
  loop: boolean;
  /** Walking speed in m/s (0 for a segment where the NPC stays). */
  speed: number;
  /** The segment ends at a seat, machine or board, so it may come close to that furniture. */
  approach: boolean;
}

export interface NpcPlan {
  eventId: string;
  characterId: string;
  segs: Seg[];
  totalMs: number;
  /** Fade in at the start and out at the end (ms). */
  fadeMs: number;
  /** Different fades for the start and the end (ms); `fadeMs` when not set. */
  fadeInMs?: number;
  fadeOutMs?: number;
  /** Cleaner props (NE-04). */
  cleaner: { x: number; z: number; yaw: number; mopFrom: Pt; mopTo: Pt } | null;
}

export interface NpcSample {
  x: number;
  z: number;
  yaw: number;
  clip: string;
  loop: boolean;
  /** Playback speed for the clip (walk clips follow the real speed). */
  clipSpeed: number;
  /** Time since this segment started (ms). */
  segMs: number;
  opacity: number;
  /** Past the end of the plan. */
  done: boolean;
}

// ---- places (world metres; +Z is south, a model faces +Z at yaw 0) ----

/** Just inside a door, on the side of the named area. */
export const DOOR = {
  A_B_hall: { x: 0, z: 4.9 },
  B_D_hall: { x: 5.7, z: -3.5 },
  B_D_wait: { x: 6.3, z: -3.5 },
  B_C_hall: { x: 2, z: -4.9 },
  E_B_restroom: { x: -6.4, z: -7.5 },
  D_G_wait: { x: 13.6, z: -5 },
  D_G_platform: { x: 14.4, z: -5 },
} as const;

/**
 * A few metres beyond each door, on the other side of the wall. People appear and disappear there (the fade happens
 * behind the wall), so nobody pops in or out in the open: they walk through the door into view and back out again.
 */
export const OUTSIDE: ReadonlyArray<{ door: Pt; out: Pt }> = [
  { door: DOOR.A_B_hall, out: { x: 0, z: 6.8 } },
  { door: DOOR.B_D_hall, out: { x: 7.6, z: -3.5 } },
  { door: DOOR.B_D_wait, out: { x: 4.4, z: -3.5 } },
  { door: DOOR.B_C_hall, out: { x: 2, z: -6.8 } },
  { door: DOOR.E_B_restroom, out: { x: -4.6, z: -7.5 } },
  { door: DOOR.D_G_wait, out: { x: 15.6, z: -5 } },
  { door: DOOR.D_G_platform, out: { x: 12.4, z: -5 } },
];

const outsideOf = (p: Pt): Pt | null => OUTSIDE.find((o) => o.door.x === p.x && o.door.z === p.z)?.out ?? null;

/** Benches in the waiting area. Bench 03 is left out: it is the target of the "missing bench" anomaly. */
export const BENCH_SEATS: ReadonlyArray<{ id: string; seat: Pt; approach: Pt; yaw: number }> = [
  { id: 'STATION_BENCH_WAITING_01', seat: { x: 7.35, z: -7.5 }, approach: { x: 7.35, z: -6.2 }, yaw: 0 },
  { id: 'STATION_BENCH_WAITING_02', seat: { x: 10.45, z: -7.5 }, approach: { x: 10.45, z: -6.2 }, yaw: 0 },
  { id: 'STATION_BENCH_WAITING_04', seat: { x: 8.55, z: -2.4 }, approach: { x: 8.55, z: -3.7 }, yaw: Math.PI },
  { id: 'STATION_BENCH_WAITING_05', seat: { x: 11.95, z: -2.4 }, approach: { x: 11.95, z: -3.7 }, yaw: Math.PI },
];

const MACHINES: ReadonlyArray<{ stand: Pt; yaw: number }> = [
  { stand: { x: -4.5, z: 3.65 }, yaw: 0 },
  { stand: { x: 4.5, z: 3.65 }, yaw: 0 },
  { stand: { x: 4.65, z: 3.2 }, yaw: Math.PI / 2 },
];

/** Where people stand to look at the information board (it faces east on the west wall of the hall). */
const BOARD_READ = { stand: { x: -4.9, z: 2.5 }, yaw: -Math.PI / 2 };
const BOARD_MAP = { stand: { x: -4.9, z: 3.3 }, yaw: -Math.PI / 2 };

/** The way from the entrance door to the information board goes north of the pillar next to it. */
const TO_BOARD: readonly Pt[] = [{ x: -1.5, z: 1 }, { x: -4.9, z: 1 }];

export const WALK = 1.4;

// ---- building plans ----

type Step =
  | { type: 'walk'; to: Pt; speed: number; clip: string; approach: boolean; yaw?: number }
  | { type: 'act'; clip: string; weight: number; yaw?: number; loop: boolean; maxMs: number };

export class Builder {
  steps: Step[] = [];
  readonly start: Pt;
  constructor(start: Pt) {
    this.start = start;
  }
  walk(to: Pt, opts: { speed?: number; clip?: string; approach?: boolean } = {}): this {
    this.steps.push({ type: 'walk', to, speed: opts.speed ?? WALK, clip: opts.clip ?? 'Walk', approach: opts.approach ?? false });
    return this;
  }
  /** Walk the route to the information board (or back), then the last metres to the spot. */
  viaBoard(back = false): this {
    for (const p of back ? [...TO_BOARD].reverse() : TO_BOARD) this.walk(p);
    return this;
  }
  act(clip: string, weight: number, yaw?: number, loop = true, maxMs = Number.POSITIVE_INFINITY): this {
    this.steps.push({ type: 'act', clip, weight, yaw, loop, maxMs });
    return this;
  }
}

export const unit = (seed: number, k: number): number => drawAt(seed, 0, 9, k);
export const pick = <T>(list: readonly T[], seed: number, k: number): T => list[Math.floor(unit(seed, k) * list.length) % list.length] as T;
const headingOf = (a: Pt, b: Pt): number => Math.atan2(b.x - a.x, b.z - a.z);
const dist = (a: Pt, b: Pt): number => Math.hypot(b.x - a.x, b.z - a.z);

export function finish(eventId: string, characterId: string, b: Builder, durationMs: number, cleaner: NpcPlan['cleaner'] = null, useDoors = true): NpcPlan {
  const FADE = 500;
  // Come in through a door and leave through one: start and end a few metres outside it, behind the wall.
  let from = b.start;
  const lead = useDoors ? outsideOf(b.start) : null;
  if (lead) {
    b.steps.unshift({ type: 'walk', to: b.start, speed: WALK, clip: 'Walk', approach: false });
    from = lead;
  }
  const lastWalk = [...b.steps].reverse().find((st) => st.type === 'walk');
  const tail = useDoors && lastWalk && lastWalk.type === 'walk' ? outsideOf(lastWalk.to) : null;
  if (tail) b.steps.push({ type: 'walk', to: tail, speed: WALK, clip: 'Walk', approach: false });
  let walkMs = 0;
  let at = from;
  for (const s of b.steps) {
    if (s.type === 'walk') {
      walkMs += (dist(at, s.to) / s.speed) * 1000;
      at = s.to;
    }
  }
  const acts = b.steps.filter((s): s is Extract<Step, { type: 'act' }> => s.type === 'act');
  const weightSum = acts.reduce((n, a) => n + a.weight, 0) || 1;
  const spare = Math.max(durationMs - walkMs, acts.length * 1500);
  const segs: Seg[] = [];
  let t = 0;
  let pos = from;
  let yaw = 0;
  for (const s of b.steps) {
    if (s.type === 'walk') {
      const ms = (dist(pos, s.to) / s.speed) * 1000;
      if (ms < 1) continue;
      yaw = headingOf(pos, s.to);
      segs.push({ t0: t, t1: t + ms, from: pos, to: s.to, yaw, clip: s.clip, loop: true, speed: s.speed, approach: s.approach });
      t += ms;
      pos = s.to;
    } else {
      const ms = Math.min((spare * s.weight) / weightSum, s.maxMs);
      if (s.yaw !== undefined) yaw = s.yaw;
      segs.push({ t0: t, t1: t + ms, from: pos, to: pos, yaw, clip: s.clip, loop: s.loop, speed: 0, approach: true });
      t += ms;
    }
  }
  return { eventId, characterId, segs, totalMs: t, fadeMs: FADE, cleaner };
}

/** The plan of a normal NPC event, or null for events that are not NPC events. Deterministic in (eventId, areaId, seed). */
export function npcPlan(eventId: string, areaId: string | null, seed: number): NpcPlan | null {
  const def = getAmbientEvent(eventId);
  if (!def || def.eventType !== 'normal_npc' || !def.characterId) return null;
  const ch = def.characterId;
  const dur = def.durationMs;
  const hall = DOOR.A_B_hall;
  switch (eventId) {
    case 'NE-01': {
      const b = new Builder(hall).viaBoard().walk(BOARD_READ.stand, { approach: true });
      b.act('Idle', 0.3, BOARD_READ.yaw).act('LookAround', 0.3).act('CheckWatch', 0.25).act('Idle', 0.15);
      b.walk(TO_BOARD[1]!, { approach: true }).viaBoard(true).walk(hall);
      return finish(eventId, ch, b, dur);
    }
    case 'NE-02': {
      // a security patrol: hall, then the waiting area, out to the platform door; or the other way round
      const route: Pt[] = [{ x: 0, z: 1.5 }, { x: 4.4, z: -0.6 }, DOOR.B_D_hall, DOOR.B_D_wait, { x: 9, z: -5 }, DOOR.D_G_wait];
      const forward = unit(seed, 1) < 0.5;
      const pts = forward ? [hall, ...route] : [hall, ...route].reverse();
      const b = new Builder(pts[0]!);
      pts.slice(1).forEach((p, i, all) => {
        b.walk(p);
        if (i === Math.floor(all.length / 2)) b.act('LookLeftRight', 1, undefined, true, 4000);
      });
      return finish(eventId, ch, b, dur);
    }
    case 'NE-03':
    case 'NE-10': {
      const bench = pick(BENCH_SEATS, seed, 2);
      const b = new Builder(DOOR.D_G_wait).walk(bench.approach).walk(bench.seat, { approach: true });
      b.act(eventId === 'NE-03' ? 'SitRead' : 'Sit', 1, bench.yaw);
      b.walk(bench.approach, { approach: true }).walk(DOOR.D_G_wait);
      return finish(eventId, ch, b, dur);
    }
    case 'NE-04': {
      const inRestroom = areaId === 'E';
      const a = inRestroom ? { x: -8.6, z: -6.8 } : { x: -1.2, z: 0.8 };
      const c = inRestroom ? { x: -7.6, z: -6.8 } : { x: 1.2, z: 0.8 };
      const door = inRestroom ? DOOR.E_B_restroom : hall;
      const b = new Builder(door).walk(a, { approach: true });
      b.act('Mop', 0.5, Math.PI / 2).walk(c, { speed: 0.4, clip: 'Mop', approach: true }).act('Mop', 0.5, -Math.PI / 2).walk(door);
      const sign = inRestroom ? { x: -8.1, z: -6.0 } : { x: 0, z: 2.4 };
      return finish(eventId, ch, b, dur, { x: sign.x, z: sign.z, yaw: 0, mopFrom: a, mopTo: c });
    }
    case 'NE-05': {
      const m = pick(MACHINES, seed, 3);
      const b = new Builder(hall).walk(m.stand, { approach: true });
      b.act('UseMachine', 0.7, m.yaw).act('Idle', 0.3);
      b.walk(hall);
      return finish(eventId, ch, b, dur);
    }
    case 'NE-06': {
      const route: Pt[] = [hall, { x: 1.5, z: 1 }, { x: 4.4, z: -0.6 }, DOOR.B_D_hall];
      const pts = unit(seed, 4) < 0.5 ? route : [...route].reverse();
      const b = new Builder(pts[0]!);
      for (const p of pts.slice(1)) b.walk(p, { speed: 1.6 });
      return finish(eventId, ch, b, dur);
    }
    case 'NE-07': {
      const b = new Builder(hall).walk({ x: 2.2, z: -1 });
      b.act('CheckWatch', 0.6, Math.PI).act('LookAround', 0.4);
      b.walk({ x: 4.4, z: -0.6 }).walk(DOOR.B_D_hall);
      return finish(eventId, ch, b, dur);
    }
    case 'NE-08': {
      const b = new Builder(hall).viaBoard().walk(BOARD_MAP.stand, { approach: true });
      b.act('LookAtMap', 1, BOARD_MAP.yaw);
      b.walk(TO_BOARD[1]!, { approach: true }).viaBoard(true).walk(hall);
      return finish(eventId, ch, b, dur);
    }
    case 'NE-09': {
      const b = new Builder(DOOR.D_G_wait).walk({ x: 10, z: -5.2 });
      b.act('PhoneCall', 1, Math.PI / 2);
      b.walk(DOOR.D_G_wait);
      return finish(eventId, ch, b, dur);
    }
    case 'NE-11': {
      const b = new Builder(DOOR.B_C_hall).walk({ x: 1, z: 1.5 });
      b.act('LookAround', 0.5).walk({ x: -1.5, z: 1 }).walk({ x: -4.9, z: 1 }).walk(BOARD_MAP.stand, { approach: true }).act('LookAtMap', 0.5, BOARD_MAP.yaw);
      b.walk(TO_BOARD[1]!, { approach: true }).viaBoard(true).walk(hall);
      return finish(eventId, ch, b, dur);
    }
    case 'NE-12': {
      // walks out onto the platform to the edge to look for the train, and back to the waiting area (never stands still there)
      const b = new Builder(DOOR.D_G_platform).walk({ x: 16.2, z: -1.5 }).walk({ x: 16.8, z: -4.5 }).walk({ x: 18.8, z: -4.5 });
      b.walk({ x: 16.8, z: -4.5 }).walk({ x: 16.2, z: -1.5 }).walk(DOOR.D_G_platform);
      return finish(eventId, ch, b, dur);
    }
    default:
      return null;
  }
}

/** Pose of the NPC `tMs` after the event started. */
export function sampleNpcPlan(plan: NpcPlan, tMs: number): NpcSample {
  const TURN_MS = 600;
  const t = Math.max(0, tMs);
  const done = t >= plan.totalMs;
  const tt = Math.min(t, plan.totalMs - 0.001);
  let idx = plan.segs.findIndex((s) => tt >= s.t0 && tt < s.t1);
  if (idx < 0) idx = plan.segs.length - 1;
  const s = plan.segs[idx]!;
  const k = s.t1 > s.t0 ? Math.min(Math.max((tt - s.t0) / (s.t1 - s.t0), 0), 1) : 1;
  const x = s.from.x + (s.to.x - s.from.x) * k;
  const z = s.from.z + (s.to.z - s.from.z) * k;
  // turn smoothly into the heading of this segment
  const prevYaw = idx > 0 ? plan.segs[idx - 1]!.yaw : s.yaw;
  let d = s.yaw - prevYaw;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  const turn = Math.min((tt - s.t0) / TURN_MS, 1);
  const yaw = prevYaw + d * (turn * turn * (3 - 2 * turn));
  const fadeIn = Math.min(t / (plan.fadeInMs ?? plan.fadeMs), 1);
  const fadeOut = Math.min(Math.max((plan.totalMs - t) / (plan.fadeOutMs ?? plan.fadeMs), 0), 1);
  return {
    x,
    z,
    yaw,
    clip: s.clip,
    loop: s.loop,
    clipSpeed: s.speed > 0 && s.clip === 'Walk' ? Math.max(s.speed / 3, 0.4) : 1,
    segMs: tt - s.t0,
    opacity: Math.min(fadeIn, fadeOut),
    done,
  };
}
