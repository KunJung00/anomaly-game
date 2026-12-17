import { createRng } from '../core/Random';

/**
 * Procedural scare sounds, all `SCR` ids. They are separate from the anomaly and ambient sound
 * library on purpose (a scare must never sound like an anomaly). Every sound:
 * - is normalised to a peak of 1.0 (the playback gain applies the tier loudness ceiling),
 * - starts with an attack of at least 20 ms (no clicks) and lasts at most 1.2 s.
 */
export interface ScareSoundDef {
  id: string;
  name: string;
  duration: number;
}

export const SCARE_SOUNDS: readonly ScareSoundDef[] = [
  { id: 'SCR01', name: 'Sub-bass drop', duration: 1.2 },
  { id: 'SCR02', name: 'Distant horn', duration: 1.2 },
  { id: 'SCR03', name: 'Reverse swell', duration: 1.0 },
  { id: 'SCR04', name: 'Air thump', duration: 0.6 },
  { id: 'SCR05', name: 'Static burst', duration: 0.5 },
  { id: 'SCR06', name: 'Power-down sweep', duration: 0.9 },
  { id: 'SCR07', name: 'Low stinger', duration: 1.0 },
  { id: 'SCR08', name: 'Close stinger', duration: 0.8 },
  { id: 'SCR09', name: 'Impact', duration: 1.2 },
];

const TWO_PI = Math.PI * 2;

/** Smooth rise from 0 to 1 over `attack` seconds, then 1. */
function rise(t: number, attack: number): number {
  return t >= attack ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * t) / attack);
}

function noiseSource(seed: number): () => number {
  const r = createRng(seed);
  return () => r.next() * 2 - 1;
}

function normalise(samples: Float32Array): Float32Array {
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] as number) / peak;
  return samples;
}

export function renderScareSamples(id: string, sampleRate: number): Float32Array {
  const def = SCARE_SOUNDS.find((d) => d.id === id);
  if (!def) throw new Error(`Unknown scare sound ${id}`);
  const n = Math.round(def.duration * sampleRate);
  const out = new Float32Array(n);
  const noise = noiseSource(0x5c0a + id.charCodeAt(4) * 977);
  let phase = 0;
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const d = def.duration;
    const fadeOut = Math.min(1, (d - t) / 0.04);
    let v = 0;
    switch (id) {
      case 'SCR01': {
        const f = 70 - 42 * (t / d);
        phase += (TWO_PI * f) / sampleRate;
        v = Math.sin(phase) * Math.exp(-t * 2.2) * rise(t, 0.08);
        break;
      }
      case 'SCR02': {
        const a = Math.sin(TWO_PI * 190 * t) + 0.5 * Math.sin(TWO_PI * 380 * t) + 0.3 * Math.sin(TWO_PI * 240 * t);
        lp += 0.08 * (a - lp);
        v = lp * rise(t, 0.25) * Math.min(1, (d - t) / 0.4);
        break;
      }
      case 'SCR03': {
        lp += 0.12 * (noise() - lp);
        v = lp * Math.pow(t / d, 2.2) * rise(t, 0.05);
        break;
      }
      case 'SCR04': {
        phase += (TWO_PI * 55 * (1 - 0.3 * t)) / sampleRate;
        v = Math.sin(phase) * Math.exp(-t * 9) * rise(t, 0.025);
        break;
      }
      case 'SCR05': {
        const x = noise();
        lp += 0.5 * (x - lp);
        v = (x - lp) * Math.exp(-t * 3) * rise(t, 0.02);
        break;
      }
      case 'SCR06': {
        const f = 220 * Math.pow(40 / 220, t / d);
        phase += (TWO_PI * f) / sampleRate;
        v = (Math.sin(phase) + 0.4 * Math.sin(phase * 2)) * Math.exp(-t * 2.5) * rise(t, 0.03);
        break;
      }
      case 'SCR07': {
        v =
          (Math.sin(TWO_PI * 110 * t) + Math.sin(TWO_PI * 116.5 * t) + 0.6 * Math.sin(TWO_PI * 164 * t)) *
          Math.exp(-t * 2.8) *
          rise(t, 0.05);
        break;
      }
      case 'SCR08': {
        lp += 0.2 * (noise() - lp);
        v = (lp * 1.4 + Math.sin(TWO_PI * 60 * t)) * Math.exp(-t * 4.5) * rise(t, 0.025);
        break;
      }
      default: {
        // SCR09: low boom, a short noise crack and two clashing tones
        const f = 90 - 55 * Math.min(1, t / 0.5);
        phase += (TWO_PI * f) / sampleRate;
        lp += 0.3 * (noise() - lp);
        v =
          (Math.sin(phase) * 1.2 + lp * 0.7 * Math.exp(-t * 14) + 0.25 * (Math.sin(TWO_PI * 311 * t) + Math.sin(TWO_PI * 330 * t)) * Math.exp(-t * 3)) *
          Math.exp(-t * 2.4) *
          rise(t, 0.022);
      }
    }
    out[i] = v * fadeOut;
  }
  return normalise(out);
}
