import { createRng } from '../../core/Random';
import type { Rng } from '../../core/Random';

/** Small signal-processing helpers shared by the MAP_002 sound renderers. Pure code: no Web Audio, no randomness of its own. */

export const TWO_PI = Math.PI * 2;

export function smooth(t: number, a: number, b: number): number {
  const x = Math.min(Math.max((t - a) / (b - a), 0), 1);
  return x * x * (3 - 2 * x);
}

/** A soft hump: 0 outside `a`..`b`, rising for `up` seconds and falling for `down` seconds. */
export const swell = (t: number, a: number, b: number, up: number, down: number): number => smooth(t, a, a + up) * (1 - smooth(t, b - down, b));

export const noiseOf = (rng: Rng) => (): number => rng.next() * 2 - 1;

export function seedOf(id: string): number {
  let seed = 0x9d2c;
  for (let i = 0; i < id.length; i++) seed = (Math.imul(seed, 31) + id.charCodeAt(i)) >>> 0;
  return seed;
}

/** One-pole low-pass. */
export class LowPass {
  private y = 0;
  private readonly k: number;

  constructor(freq: number, sr: number) {
    this.k = 1 - Math.exp((-TWO_PI * freq) / sr);
  }

  run(x: number): number {
    this.y += this.k * (x - this.y);
    return this.y;
  }
}

/**
 * State-variable band-pass with unity gain at its centre. `damp` is 1/Q. The centre may move from sample to sample; it
 * is limited to a sixth of the sample rate, where the filter stays stable.
 */
export class BandPass {
  private low = 0;
  private band = 0;
  private readonly sr: number;
  private readonly damp: number;

  constructor(sr: number, damp: number) {
    this.sr = sr;
    this.damp = damp;
  }

  run(x: number, freq: number): number {
    const f = 2 * Math.sin((Math.PI * Math.min(freq, this.sr / 6)) / this.sr);
    this.low += f * this.band;
    this.band += f * (x - this.low - this.damp * this.band);
    return this.band * this.damp;
  }
}

/** A tone whose pitch may move freely; `shape` turns the phase (0 to 1) into a sample. */
export class Osc {
  private phase: number;
  private readonly sr: number;

  constructor(sr: number, phase = 0) {
    this.sr = sr;
    this.phase = phase;
  }

  /** Advance and return the phase, 0 to 1. */
  run(freq: number): number {
    this.phase = (this.phase + freq / this.sr) % 1;
    return this.phase;
  }

  sine(freq: number): number {
    return Math.sin(TWO_PI * this.run(freq));
  }
}

/** A vocal-fold pulse: a soft opening and a quick closing. */
export const glottal = (phase: number): number => (phase < 0.6 ? Math.sin((Math.PI * phase) / 0.6) ** 2 : 0) - 0.3;

/**
 * Filtered noise that loops without a seam: the material runs on past the end of the loop, and that extra part is cross-faded
 * (equal power) into the beginning. Anything `shape` does over time must repeat after `n` samples.
 */
export function loopNoise(n: number, sr: number, seed: number, shape: (x: number, t: number) => number, fadeSec = 1.5): Float32Array {
  const rng = createRng(seed);
  const fade = Math.round(fadeSec * sr);
  const warm = Math.round(0.3 * sr);
  const all = new Float32Array(n + fade);
  for (let i = -warm; i < n + fade; i++) {
    const v = shape(rng.next() * 2 - 1, (((i % n) + n) % n) / sr);
    if (i >= 0) all[i] = v;
  }
  const out = all.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const a = ((i / fade) * Math.PI) / 2;
    out[i] = (all[i] as number) * Math.sin(a) + (all[n + i] as number) * Math.cos(a);
  }
  return out;
}

/** Remove the constant offset and scale to `peak`. */
export function normalise(x: Float32Array, peak: number): Float32Array {
  let mean = 0;
  for (const v of x) mean += v;
  mean /= Math.max(x.length, 1);
  let max = 0;
  for (const v of x) max = Math.max(max, Math.abs(v - mean));
  const g = max > 0 ? peak / max : 0;
  for (let i = 0; i < x.length; i++) x[i] = ((x[i] as number) - mean) * g;
  return x;
}
