import { createRng } from '../core/Random';

/** 32-bit mix of integers (murmur-style finaliser). */
export function mix(...values: number[]): number {
  let h = 0x9e3779b9;
  for (const v of values) {
    h ^= Math.imul(v | 0, 0xcc9e2d51);
    h = Math.imul((h << 15) | (h >>> 17), 0x1b873593);
    h = Math.imul(h ^ (h >>> 13), 0x85ebca6b);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

/**
 * Counter-based draw: the n-th value of a stream is a pure function of (seed, round, purpose, n).
 * No running RNG state exists, so a scheduler can be rebuilt from the seed and its counters alone
 * (see ScareScheduler.snapshot). This is a separate stream from the anomaly RNG: it never reads
 * or advances it, so anomaly sequences stay identical with and without scares.
 */
export function drawAt(seed: number, round: number, purpose: number, index: number): number {
  return createRng(mix(seed, round, purpose, index)).next();
}

/** Uniform number in [a, b). */
export function between(u: number, a: number, b: number): number {
  return a + (b - a) * u;
}
