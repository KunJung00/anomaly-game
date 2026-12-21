import { createRng } from '../../../../core/Random';

/**
 * EventSounds — procedural sounds for the MAP_002 anomaly events (ids `HEV...`). They are their own set: a ghost never
 * plays one, so a sound from this list always belongs to an anomaly. Two of them prefer a recorded file once it has
 * loaded (see RECORDED_ALIAS); the procedural version plays until then and whenever the file is missing.
 *
 * Every sound is normalised to a peak of 1.0, fades in and ends at silence.
 */
export interface EventSoundDef {
  readonly id: string;
  readonly name: string;
  readonly duration: number;
}

export const EVENT_SOUNDS: readonly EventSoundDef[] = [
  { id: 'HEV_KNOCK', name: 'Three knocks on metal', duration: 1.3 },
  { id: 'HEV_SLAM', name: 'Heavy metal slam', duration: 1.1 },
  { id: 'HEV_RING', name: 'Old phone ring', duration: 2.0 },
  { id: 'HEV_BEEP', name: 'Heart monitor beep', duration: 0.22 },
  { id: 'HEV_FLAT', name: 'Heart monitor flatline', duration: 3.2 },
  { id: 'HEV_GLASS', name: 'Glass bottle shatters', duration: 0.9 },
  { id: 'HEV_DING', name: 'Counter bell', duration: 1.4 },
  { id: 'HEV_RUMBLE', name: 'Washing machine drum', duration: 3.0 },
  { id: 'HEV_BANG', name: 'Locker door bang', duration: 0.5 },
  { id: 'HEV_CLATTER', name: 'Steel instruments fall', duration: 1.4 },
  { id: 'HEV_RATTLE', name: 'Bed frame rattles on the floor', duration: 2.4 },
  { id: 'HEV_SWISH', name: 'Curtain yanked along its rail', duration: 0.6 },
  { id: 'HEV_STATIC', name: 'TV static', duration: 1.2 },
  { id: 'HEV_SPLAT', name: 'Wet palm on glass', duration: 0.35 },
  { id: 'HEV_SLIDE', name: 'Drawer rolls out', duration: 0.6 },
  { id: 'HEV_HISS', name: 'Cold air bursts out', duration: 1.6 },
  { id: 'HEV_SQUEAK', name: 'Wheel squeak', duration: 2.6 },
  { id: 'HEV_CRASH', name: 'Gurney hits a wall', duration: 1.2 },
  { id: 'HEV_THUD', name: 'Soft thud of cloth', duration: 0.5 },
  { id: 'HEV_CREAK', name: 'Dry joints creak', duration: 0.8 },
  { id: 'HEV_HUM', name: 'Lamp switching on', duration: 1.0 },
  { id: 'HEV_STING', name: 'Jump scare sting', duration: 1.6 },
];

/** Event sounds that use a recorded file once it has loaded (ids from RecordedSounds). */
export const RECORDED_ALIAS: Readonly<Record<string, string>> = { HEV_STING: 'SCR08', HEV_CRASH: 'SCR09' };

const TWO_PI = Math.PI * 2;
const FADE_IN = 0.004;
const FADE_OUT = 0.05;

const smooth = (t: number, a: number, b: number): number => {
  const x = Math.min(Math.max((t - a) / (b - a), 0), 1);
  return x * x * (3 - 2 * x);
};

/** A sum of short, decaying hits: knocks, bangs and clatter. */
function hits(t: number, times: readonly number[], decay: number, body: (tt: number) => number): number {
  let v = 0;
  for (const at of times) {
    const tt = t - at;
    if (tt >= 0 && tt < 6 / decay) v += body(tt) * Math.exp(-tt * decay);
  }
  return v;
}

export function renderEventSamples(id: string, sampleRate: number): Float32Array {
  const def = EVENT_SOUNDS.find((d) => d.id === id);
  if (!def) throw new Error(`Unknown event sound ${id}`);
  const sr = sampleRate;
  const d = def.duration;
  const n = Math.max(1, Math.round(d * sr));
  const out = new Float32Array(n);
  let seed = 0x5bd1;
  for (let i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) >>> 0;
  const rng = createRng(seed);
  const noise = (): number => rng.next() * 2 - 1;

  // Pre-rolled times, so the sound is the same every time.
  const clatter: number[] = [];
  if (id === 'HEV_CLATTER') for (let t = 0.02; t < 1.0; t += 0.03 + rng.next() * 0.12) clatter.push(t);
  const rattle: number[] = [];
  if (id === 'HEV_RATTLE') for (let t = 0.02; t < 2.2; t += 0.07 + rng.next() * 0.05) rattle.push(t);
  const shards: number[] = [];
  if (id === 'HEV_GLASS') for (let k = 0; k < 14; k++) shards.push(0.02 + rng.next() * 0.5);

  let lp = 0;
  let lp2 = 0;
  let hp = 0;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = 0;
    switch (id) {
      case 'HEV_KNOCK': {
        // knuckles on a steel drawer from the inside: three dull hits with a metal ring
        lp += 0.25 * (noise() - lp);
        v = hits(t, [0.05, 0.42, 0.78], 22, (tt) => Math.sin(TWO_PI * 95 * tt) * 1.2 + Math.sin(TWO_PI * 410 * tt) * 0.25 + lp * 1.5);
        break;
      }
      case 'HEV_SLAM': {
        lp += 0.2 * (noise() - lp);
        v = hits(t, [0.01], 6, (tt) => Math.sin(TWO_PI * 62 * tt) * 1.4 + Math.sin(TWO_PI * 233 * tt) * 0.5 * Math.exp(-tt * 4) + Math.sin(TWO_PI * 517 * tt) * 0.2 + lp * 2 * Math.exp(-tt * 18));
        break;
      }
      case 'HEV_RING': {
        // two bursts of a bell ringer (440 + 480 Hz, struck 20 times a second)
        const on = (t < 0.8 || (t > 1.1 && t < 1.9)) ? 1 : 0;
        const strike = 0.55 + 0.45 * Math.sign(Math.sin(TWO_PI * 20 * t));
        v = (Math.sin(TWO_PI * 440 * t) + Math.sin(TWO_PI * 480 * t)) * 0.5 * on * strike;
        break;
      }
      case 'HEV_BEEP':
        v = Math.sin(TWO_PI * 980 * t) * smooth(t, 0, 0.01) * (1 - smooth(t, 0.17, 0.21));
        break;
      case 'HEV_FLAT':
        v = Math.sin(TWO_PI * 980 * t) * smooth(t, 0, 0.02) * (1 - smooth(t, 2.9, 3.2));
        break;
      case 'HEV_GLASS': {
        hp = noise() - lp;
        lp += 0.5 * (noise() - lp);
        v = hits(t, [0], 30, () => noise() * 0.8) + hits(t, shards, 45, (tt) => Math.sin(TWO_PI * (3000 + 900 * Math.sin(tt * 40)) * tt) * 0.5 + hp * 0.4);
        break;
      }
      case 'HEV_DING':
        v = hits(t, [0], 3.2, (tt) => Math.sin(TWO_PI * 2350 * tt) + Math.sin(TWO_PI * 5640 * tt) * 0.3 * Math.exp(-tt * 6));
        break;
      case 'HEV_RUMBLE': {
        // a heavy drum turning: low hum, a thump every turn, and sloshing water
        lp += 0.015 * (noise() - lp);
        lp2 += 0.08 * (noise() - lp2);
        const turn = 0.5 + 0.5 * Math.sin(TWO_PI * 1.6 * t);
        v = Math.sin(TWO_PI * 48 * t) * 0.5 + lp * 6 * turn + lp2 * 0.6 * (0.5 + 0.5 * Math.sin(TWO_PI * 0.8 * t));
        break;
      }
      case 'HEV_BANG': {
        lp += 0.3 * (noise() - lp);
        v = hits(t, [0.005], 14, (tt) => Math.sin(TWO_PI * 140 * tt) + Math.sin(TWO_PI * 377 * tt) * 0.6 + Math.sin(TWO_PI * 911 * tt) * 0.25 + lp * 1.5 * Math.exp(-tt * 30));
        break;
      }
      case 'HEV_CLATTER':
        v = hits(t, clatter, 35, (tt) => Math.sin(TWO_PI * (2100 + (Math.floor(tt * 1000) % 7) * 310) * tt) * 0.7 + noise() * 0.3);
        break;
      case 'HEV_RATTLE': {
        lp += 0.3 * (noise() - lp);
        v = hits(t, rattle, 40, (tt) => Math.sin(TWO_PI * 85 * tt) * 0.9 + Math.sin(TWO_PI * 620 * tt) * 0.3 + lp);
        break;
      }
      case 'HEV_SWISH': {
        // rings scraping along a rail, fast then stopping
        hp = noise() - lp;
        lp += 0.2 * (noise() - lp);
        const env = smooth(t, 0, 0.05) * (1 - smooth(t, 0.35, 0.55));
        v = (hp * 0.7 + Math.sin(TWO_PI * (1800 - 900 * t) * t) * 0.2) * env;
        break;
      }
      case 'HEV_STATIC':
        v = noise() * (0.7 + 0.3 * Math.sin(TWO_PI * 50 * t));
        break;
      case 'HEV_SPLAT': {
        lp += 0.12 * (noise() - lp);
        v = hits(t, [0], 22, (tt) => lp * 3 + Math.sin(TWO_PI * 180 * tt) * 0.4);
        break;
      }
      case 'HEV_SLIDE': {
        // steel rollers along a track, ending in a stop
        lp += 0.4 * (noise() - lp);
        v = lp * (0.6 + 0.4 * Math.sin(TWO_PI * 38 * t)) * smooth(t, 0, 0.05) * (1 - smooth(t, 0.4, 0.45)) + hits(t, [0.43], 25, (tt) => Math.sin(TWO_PI * 160 * tt));
        break;
      }
      case 'HEV_HISS': {
        hp = noise() - lp;
        lp += 0.1 * (noise() - lp);
        v = hp * smooth(t, 0, 0.05) * Math.exp(-t * 1.6);
        break;
      }
      case 'HEV_SQUEAK': {
        // a dry wheel turning slowly: a squeal that comes back every turn
        const turn = Math.pow(Math.max(0, Math.sin(TWO_PI * 1.3 * t)), 3);
        phase += (TWO_PI * (1250 + 220 * Math.sin(TWO_PI * 1.3 * t))) / sr;
        v = Math.sin(phase + 0.6 * Math.sin(phase * 2.01)) * turn * 0.7;
        break;
      }
      case 'HEV_CRASH': {
        lp += 0.35 * (noise() - lp);
        v = hits(t, [0.01, 0.09], 7, (tt) => Math.sin(TWO_PI * 75 * tt) * 1.2 + Math.sin(TWO_PI * 290 * tt) * 0.5 + lp * 2 * Math.exp(-tt * 12)) + hits(t, [0.25, 0.4, 0.55], 30, (tt) => Math.sin(TWO_PI * 1900 * tt) * 0.3);
        break;
      }
      case 'HEV_THUD': {
        lp += 0.05 * (noise() - lp);
        v = hits(t, [0.02], 12, (tt) => lp * 6 + Math.sin(TWO_PI * 70 * tt) * 0.5);
        break;
      }
      case 'HEV_CREAK': {
        phase += (TWO_PI * (90 + 60 * Math.sin(Math.PI * t / d) + noise() * 8)) / sr;
        const saw = (phase / TWO_PI) % 1;
        v = (saw * 2 - 1) * 0.5 * Math.sin(Math.PI * t / d);
        break;
      }
      case 'HEV_HUM': {
        // a starter tick, a buzz, then a steady hum
        v = hits(t, [0.02, 0.12], 40, () => noise()) * 0.6 + (Math.sin(TWO_PI * 100 * t) + Math.sin(TWO_PI * 200 * t) * 0.4) * 0.35 * smooth(t, 0.15, 0.3);
        break;
      }
      case 'HEV_STING': {
        // a sudden hit and a screech that falls away
        lp += 0.25 * (noise() - lp);
        phase += (TWO_PI * (1400 - 500 * t)) / sr;
        v = hits(t, [0], 5, (tt) => Math.sin(TWO_PI * 52 * tt) * 1.3 + lp * 2 * Math.exp(-tt * 10)) + Math.sin(phase + Math.sin(phase * 1.5)) * 0.45 * Math.exp(-t * 2.2);
        break;
      }
    }
    out[i] = v * Math.min(1, t / FADE_IN) * Math.min(1, (d - t) / FADE_OUT);
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i] as number));
  if (peak > 0) for (let i = 0; i < n; i++) out[i] = (out[i] as number) / peak;
  return out;
}
