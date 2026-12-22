/**
 * HospitalLightingPlan — where the ceiling lights of MAP_002 are and which of them still work. Pure data (no
 * three.js) so it can be tested. The renderer builds fixtures from this plan and lends a few real point lights
 * to the ones nearest the player (see HospitalLighting).
 */
import { CORRIDORS, ROOMS } from './HospitalLayout';
import type { ZoneId } from './HospitalLayout';

export type LightZone = ZoneId | 'corridor';

export interface Fixture {
  readonly id: string;
  /** Room id or corridor id the fixture hangs in. */
  readonly spaceId: string;
  readonly zone: LightZone;
  readonly x: number;
  readonly y: number;
  /** The tube still lights up. */
  readonly working: boolean;
  /** A working tube that flickers now and then. */
  readonly flickers: boolean;
  readonly seed: number;
}

/** Share of the tubes that still work. Darkness grows from zone A to zone E (LEVEL_DESIGN_MAP_002.md 8.3). */
export const WORKING_SHARE: Readonly<Record<LightZone, number>> = {
  A: 0.85,
  B: 0.55,
  C: 0.6,
  D: 0.4,
  E: 0.25,
  corridor: 0.6,
};

/** Light colour per zone (cold, desaturated). */
export const LIGHT_COLOR: Readonly<Record<LightZone, number>> = {
  A: 0xdfe8ea,
  B: 0xcfe0d8,
  C: 0xcfe3f0,
  D: 0xd8dccb,
  E: 0xb9d0e0,
  corridor: 0xd5e0e2,
};

/** Small deterministic generator so the plan is the same on every run and on every client. */
export function hashUnit(seed: number): number {
  let a = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  a = (t ^ (t >>> 14)) >>> 0;
  return a / 4294967296;
}

function stringSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function build(): Fixture[] {
  const fixtures: Fixture[] = [];
  const add = (spaceId: string, zone: LightZone, index: number, x: number, y: number): void => {
    const seed = stringSeed(`${spaceId}:${index}`);
    const working = hashUnit(seed) < WORKING_SHARE[zone];
    // Zone E has at most one flickering tube per room; elsewhere a working tube sometimes flickers.
    const flickerChance = zone === 'E' ? 0.9 : 0.2;
    fixtures.push({ id: `${spaceId}#${index}`, spaceId, zone, x, y, working, flickers: working && hashUnit(seed ^ 0x9e3779b9) < flickerChance, seed });
  };

  for (const room of ROOMS) {
    if (room.id === 'MAIN_ENTRANCE') continue; // lit by Main Lobby
    const { x0, x1, y0, y1 } = room.rect;
    const w = x1 - x0;
    const h = y1 - y0;
    const count = Math.min(4, Math.max(1, Math.round((w * h) / 45)));
    const alongX = w >= h;
    for (let i = 0; i < count; i += 1) {
      const f = (i + 0.5) / count;
      add(room.id, room.zone, i, alongX ? x0 + w * f : (x0 + x1) / 2, alongX ? (y0 + y1) / 2 : y0 + h * f);
    }
  }
  for (const c of CORRIDORS) {
    const { x0, x1, y0, y1 } = c.rect;
    const alongX = x1 - x0 >= y1 - y0;
    const count = Math.max(1, Math.round(Math.max(x1 - x0, y1 - y0) / 12));
    for (let i = 0; i < count; i += 1) {
      const f = (i + 0.5) / count;
      add(c.id, c.zone ?? 'corridor', i, alongX ? x0 + (x1 - x0) * f : (x0 + x1) / 2, alongX ? (y0 + y1) / 2 : y0 + (y1 - y0) * f);
    }
  }

  // A long corridor is never dark from end to end: one failing tube in the middle still shows the way.
  for (const c of CORRIDORS) {
    if (Math.max(c.rect.x1 - c.rect.x0, c.rect.y1 - c.rect.y0) < 20) continue;
    const own = fixtures.filter((f) => f.spaceId === c.id);
    if (own.some((f) => f.working)) continue;
    const middle = own[Math.floor(own.length / 2)];
    if (middle) fixtures[fixtures.indexOf(middle)] = { ...middle, working: true, flickers: true };
  }

  // At most one flickering tube per room in the restricted zone.
  const seen = new Set<string>();
  return fixtures.map((f) => {
    if (f.zone !== 'E' || !f.flickers) return f;
    if (seen.has(f.spaceId)) return { ...f, flickers: false };
    seen.add(f.spaceId);
    return f;
  });
}

export const FIXTURES: readonly Fixture[] = build();

/**
 * Brightness factor (0 to 1) of a flickering tube at time t seconds. Mostly steady with short, irregular drops.
 * Deterministic from the seed, so every client sees the same flicker.
 */
export function flickerFactor(seed: number, t: number): number {
  const slot = Math.floor(t * 6);
  const r = hashUnit(seed + slot * 7919);
  if (r < 0.12) return 0.1 + 0.3 * hashUnit(seed + slot * 104729);
  if (r < 0.2) return 0.55;
  return 1;
}
