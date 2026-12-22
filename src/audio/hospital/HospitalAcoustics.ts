import { createRng } from '../../core/Random';
import { CORRIDORS, ROOMS } from '../../world/maps/abandoned-hospital/HospitalLayout';
import type { Rect, ZoneId } from '../../world/maps/abandoned-hospital/HospitalLayout';
import type { Surface } from './HospitalSounds';
import { TWO_PI } from './Synth';

/** What a place in MAP_002 sounds like: which zone bed plays there, what the floor is made of, and how it echoes. Pure data and maths. */

export const ZONE_IDS: readonly ZoneId[] = ['A', 'B', 'C', 'D', 'E'];
export type ZoneWeights = Readonly<Record<ZoneId, number>>;

const NONE: ZoneWeights = { A: 0, B: 0, C: 0, D: 0, E: 0 };
/** Keeps the share of a zone finite right at its wall (m). */
const NEAR = 0.25;

const inside = (r: Rect, x: number, y: number): boolean => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
const distanceTo = (r: Rect, x: number, y: number): number => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1));

/** Rooms heard from the shared corridors. A zone with corridors of its own (the restricted wing) is only heard inside it. */
const HEARD_FROM_CORRIDORS = ROOMS.filter((r) => !CORRIDORS.some((c) => c.zone === r.zone));

/**
 * How much each zone is heard at a plan position (the shares add up to 1). A room is all its own zone, and so is a corridor
 * that belongs to one (the restricted wing). Any other corridor takes a mix of the zones around it, by how close the player
 * walks to the nearest room of each, but never of the restricted wing: its sound begins at the step into it.
 */
export function zoneWeightsAt(x: number, y: number): ZoneWeights {
  const own = ROOMS.find((r) => inside(r.rect, x, y))?.zone ?? CORRIDORS.find((c) => inside(c.rect, x, y))?.zone;
  if (own) return { ...NONE, [own]: 1 };
  const weights = { ...NONE } as Record<ZoneId, number>;
  for (const r of HEARD_FROM_CORRIDORS) weights[r.zone] = Math.max(weights[r.zone], 1 / (distanceTo(r.rect, x, y) + NEAR) ** 2);
  const total = ZONE_IDS.reduce((sum, z) => sum + weights[z], 0);
  for (const z of ZONE_IDS) weights[z] /= total;
  return weights;
}

/** Same split as HospitalMaterials.floor: zones D and E (with the corridors of E) have bare concrete, everything else is tiled. */
export function surfaceAt(x: number, y: number): Surface {
  const zone = ROOMS.find((r) => inside(r.rect, x, y))?.zone ?? CORRIDORS.find((c) => inside(c.rect, x, y))?.zone;
  return zone === 'D' || zone === 'E' ? 'concrete' : 'tile';
}

/** Points along the middle of a corridor, about 12 m apart. */
function alongCorridor({ x0, x1, y0, y1 }: Rect): Array<{ x: number; y: number }> {
  const count = Math.max(1, Math.round(Math.max(x1 - x0, y1 - y0) / 12));
  return Array.from({ length: count }, (_, i) => {
    const k = (i + 0.5) / count;
    return x1 - x0 >= y1 - y0 ? { x: x0 + (x1 - x0) * k, y: (y0 + y1) / 2 } : { x: (x0 + x1) / 2, y: y0 + (y1 - y0) * k };
  });
}

/** Places a far sound can come from: the middle of every room, and points along the corridors. */
const FAR_PLACES: ReadonlyArray<{ readonly x: number; readonly y: number }> = [
  ...ROOMS.map((r) => ({ x: (r.rect.x0 + r.rect.x1) / 2, y: (r.rect.y0 + r.rect.y1) / 2 })),
  ...CORRIDORS.flatMap((c) => alongCorridor(c.rect)),
];

/** A real place in the building between `near` and `far` metres from the player (the nearest one past `near` if there is none). */
export function farPlace(x: number, y: number, near: number, far: number, roll: number): { x: number; y: number } {
  const options = FAR_PLACES.map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) }))
    .filter((o) => o.d >= near)
    .sort((a, b) => a.d - b.d);
  const fitting = options.filter((o) => o.d <= far);
  const chosen = fitting.length > 0 ? fitting[Math.min(Math.floor(roll * fitting.length), fitting.length - 1)] : options[0];
  return { x: chosen?.p.x ?? x, y: chosen?.p.y ?? y };
}

export type ReverbId = 'corridor' | 'room' | 'cold';
export const REVERB_IDS: readonly ReverbId[] = ['corridor', 'room', 'cold'];

/** Wet level of each reverb at a place. */
export type ReverbMix = Readonly<Record<ReverbId, number>>;

const COLD_ROOMS = new Set(['MORGUE', 'AUTOPSY_ROOM', 'COLD_STORAGE']);

export function reverbAt(x: number, y: number): ReverbMix {
  const room = ROOMS.find((r) => inside(r.rect, x, y));
  if (!room) return { corridor: 0.6, room: 0, cold: 0 };
  if (COLD_ROOMS.has(room.id)) return { corridor: 0, room: 0, cold: 0.6 };
  // The lobby is a hall, not a small room: some of the corridor's length carries into it.
  if (room.id === 'MAIN_LOBBY') return { corridor: 0.25, room: 0.3, cold: 0 };
  return { corridor: 0, room: 0.45, cold: 0 };
}

interface ImpulseSpec {
  readonly seconds: number;
  /** Seconds before the first echo. */
  readonly preDelay: number;
  /** Seconds between the echoes of two facing walls, how many are heard, and how loud the first is. */
  readonly flutter: { readonly gap: number; readonly count: number; readonly level: number };
  /** Low-pass cutoff of the tail, at its start and at its end (Hz): hard cold walls stay bright for longer. */
  readonly bright: readonly [start: number, end: number];
  /** Steel surfaces that ring faintly inside the tail (Hz). */
  readonly ring: readonly number[];
}

export const IMPULSES: Readonly<Record<ReverbId, ImpulseSpec>> = {
  corridor: { seconds: 2.8, preDelay: 0.018, flutter: { gap: 0.0233, count: 9, level: 0.7 }, bright: [3200, 500], ring: [] },
  room: { seconds: 0.6, preDelay: 0.006, flutter: { gap: 0.011, count: 4, level: 0.6 }, bright: [3800, 1200], ring: [] },
  cold: { seconds: 2, preDelay: 0.01, flutter: { gap: 0.0156, count: 7, level: 0.8 }, bright: [7000, 2600], ring: [418, 733, 1187] },
};

/** Left and right channel of a reverb impulse at `sampleRate` (a ConvolverNode needs the rate of its context). Ends in silence. */
export function renderImpulse(id: ReverbId, sampleRate: number): [Float32Array, Float32Array] {
  const spec = IMPULSES[id];
  const n = Math.round(spec.seconds * sampleRate);
  const start = Math.round(spec.preDelay * sampleRate);
  const channel = (seed: number): Float32Array => {
    const rng = createRng(seed);
    const out = new Float32Array(n);
    let lp = 0;
    for (let i = start; i < n; i++) {
      const t = (i - start) / sampleRate;
      const k = i / n;
      const cutoff = spec.bright[0] * (spec.bright[1] / spec.bright[0]) ** k;
      lp += (1 - Math.exp((-TWO_PI * cutoff) / sampleRate)) * (rng.next() * 2 - 1 - lp);
      let v = lp * Math.min(1, t / 0.012);
      for (const f of spec.ring) v += Math.sin(TWO_PI * f * t + seed) * 0.05;
      out[i] = v * Math.exp((-6.9 * t) / spec.seconds) * Math.min(1, (n - 1 - i) / (0.05 * sampleRate));
    }
    for (let e = 0; e < spec.flutter.count; e++) {
      const at = start + Math.round((e * spec.flutter.gap + rng.next() * 0.0015) * sampleRate);
      const level = spec.flutter.level * 0.74 ** e;
      for (let i = 0; i < 24 && at + i < n; i++) out[at + i] = (out[at + i] as number) + level * (rng.next() * 2 - 1) * (1 - i / 24);
    }
    let peak = 0;
    for (const v of out) peak = Math.max(peak, Math.abs(v));
    for (let i = 0; i < n; i++) out[i] = ((out[i] as number) / peak) * 0.95;
    return out;
  };
  return [channel(0x31a7), channel(0x77c1)];
}
