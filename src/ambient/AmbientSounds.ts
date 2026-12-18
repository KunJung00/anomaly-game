import { createRng } from '../core/Random';

/**
 * Procedural sounds for atmosphere events, ids `AMB01`-`AMB08`. They are separate from the anomaly sound
 * library (SND...) on purpose: an atmosphere sound must never be the same sound as an anomaly (for example the
 * footsteps here are not SND003). Every sound is normalised to a peak of 1.0, starts with a fade-in of at
 * least 20 ms and ends at silence. Playback gain is chosen per event in the AtmosphereManager.
 */
export interface AmbientSoundDef {
  id: string;
  name: string;
  duration: number;
}

export const AMBIENT_SOUNDS: readonly AmbientSoundDef[] = [
  { id: 'AMB01', name: 'Train arrival', duration: 10 },
  { id: 'AMB02', name: 'Station chime and murmur', duration: 4 },
  { id: 'AMB03', name: 'Light fault buzz', duration: 1.4 },
  { id: 'AMB04', name: 'Power down and up', duration: 4 },
  { id: 'AMB05', name: 'Far footsteps', duration: 6 },
  { id: 'AMB06', name: 'Tunnel wind', duration: 8 },
  { id: 'AMB07', name: 'Door creak and rattle', duration: 2.5 },
  { id: 'AMB08', name: 'Train departure', duration: 9 },
  { id: 'AMB09', name: 'Presence', duration: 2.2 },
  { id: 'AMB10', name: 'Ghost whisper (noticed)', duration: 2.4 },
  { id: 'AMB11', name: 'Ghost music-box lullaby (noticed)', duration: 3 },
  { id: 'AMB12', name: 'Ghost scrape (noticed)', duration: 2.2 },
  { id: 'AMB13', name: 'Ghost sting (noticed)', duration: 2.6 },
];

const TWO_PI = Math.PI * 2;
const FADE_IN = 0.03;
const FADE_OUT = 0.08;

function smooth(t: number, a: number, b: number): number {
  const x = Math.min(Math.max((t - a) / (b - a), 0), 1);
  return x * x * (3 - 2 * x);
}

/** A bandpass/lowpass state-variable filter; call `run` per sample. */
function svf(freq: number, q: number, sr: number) {
  const f = 2 * Math.sin((Math.PI * Math.min(freq, sr * 0.45)) / sr);
  let low = 0;
  let band = 0;
  return {
    run(x: number): { low: number; band: number } {
      low += f * band;
      const high = x - low - q * band;
      band += f * high;
      return { low, band };
    },
  };
}

export function renderAmbientSamples(id: string, sampleRate: number): Float32Array {
  const def = AMBIENT_SOUNDS.find((d) => d.id === id);
  if (!def) throw new Error(`Unknown ambient sound ${id}`);
  const sr = sampleRate;
  const n = Math.round(def.duration * sr);
  const out = new Float32Array(n);
  const rng = createRng(0xa3b1 + id.charCodeAt(4) * 7919 + id.charCodeAt(3));
  const noise = (): number => rng.next() * 2 - 1;
  const d = def.duration;

  // Pre-rolled random decisions (kept out of the sample loop so the sound is stable).
  const steps: number[] = [];
  if (id === 'AMB05') for (let t = 0.3; t < 5.3; t += 0.58 + rng.next() * 0.14) steps.push(t);
  const syll: number[] = [];
  if (id === 'AMB02') for (let t = 1.2; t < 3.7; t += 0.16 + rng.next() * 0.14) syll.push(t);

  const whisper: number[] = [];
  if (id === 'AMB10') for (let t = 0.15; t < 1.9; t += 0.2 + rng.next() * 0.22) whisper.push(t);

  let lp = 0;
  let lp2 = 0;
  let phase = 0;
  const band1 = svf(700, 0.35, sr);
  const band2 = svf(1250, 0.4, sr);
  const wind = svf(380, 0.25, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = 0;
    switch (id) {
      case 'AMB01': {
        // low rumble that swells as the train comes in, then a brake squeal, then it settles
        const swell = smooth(t, 0, 6.5) * (1 - smooth(t, 7.5, 10));
        lp += 0.03 * (noise() - lp);
        lp2 += 0.01 * (lp - lp2);
        v = (lp * 3 + lp2 * 4) * swell + Math.sin(TWO_PI * 55 * t) * 0.25 * swell;
        const sq = smooth(t, 5.2, 5.8) * (1 - smooth(t, 8.2, 9));
        phase += (TWO_PI * (1900 - 650 * smooth(t, 5.2, 9))) / sr;
        v += Math.sin(phase + 0.4 * Math.sin(TWO_PI * 7 * t)) * 0.16 * sq;
        break;
      }
      case 'AMB02': {
        // three falling chime notes, then a muffled voice-like murmur
        const notes = [784, 659, 523];
        for (let k = 0; k < 3; k++) {
          const tt = t - k * 0.38;
          if (tt >= 0) v += Math.sin(TWO_PI * notes[k]! * tt) * Math.exp(-tt * 4.5) * 0.7 + Math.sin(TWO_PI * notes[k]! * 2 * tt) * Math.exp(-tt * 7) * 0.15;
        }
        let env = 0;
        for (const s of syll) env = Math.max(env, Math.exp(-Math.pow((t - s) / 0.07, 2)));
        const x = noise();
        const a = band1.run(x);
        const b = band2.run(x);
        v += (a.band * 0.5 + b.band * 0.3) * env * smooth(t, 1.1, 1.3) * (1 - smooth(t, 3.6, 4));
        break;
      }
      case 'AMB03': {
        // fluorescent tube fault: mains hum with dips, plus crackle
        const gate = (t < 0.35 || (t > 0.55 && t < 0.62) || (t > 0.75 && t < 1.0) ? 1 : 0.12) * (1 - smooth(t, 1.1, 1.4));
        const hum = Math.sin(TWO_PI * 100 * t) + 0.6 * Math.sin(TWO_PI * 300 * t) + 0.3 * Math.sin(TWO_PI * 500 * t);
        const crackle = rng.next() < 0.004 ? noise() * 2.5 : 0;
        v = (hum * 0.25 + crackle) * gate;
        break;
      }
      case 'AMB04': {
        // power drops (falling tone and a thud), a quiet hum, then it comes back with a thud
        const down = t < 0.7 ? Math.sin(TWO_PI * (220 * Math.exp(-t * 3.2)) * t) * (1 - smooth(t, 0.3, 0.7)) : 0;
        lp += 0.04 * (noise() - lp);
        const thudDown = t < 0.4 ? lp * 6 * Math.exp(-t * 9) : 0;
        const hum = Math.sin(TWO_PI * 50 * t) * 0.07 * smooth(t, 0.6, 1) * (1 - smooth(t, 3.1, 3.3));
        const tu = t - 3.3;
        const up = tu > 0 && tu < 0.7 ? Math.sin(TWO_PI * (40 + 160 * smooth(tu, 0, 0.5)) * tu) * Math.exp(-tu * 4) : 0;
        const thudUp = tu > 0 && tu < 0.5 ? lp * 7 * Math.exp(-tu * 8) : 0;
        v = down * 0.8 + thudDown + hum + up * 0.8 + thudUp;
        break;
      }
      case 'AMB05': {
        // slow, heavy steps far away with a long echo
        for (let k = 0; k < steps.length; k++) {
          for (const [delay, amp] of [[0, 1], [0.27, 0.35], [0.54, 0.12]] as const) {
            const tt = t - steps[k]! - delay;
            if (tt >= 0 && tt < 0.18) {
              lp += 0.18 * (noise() - lp);
              v += (lp * 2.5 + Math.sin(TWO_PI * (85 - k * 0.8) * tt) * 0.8) * Math.exp(-tt * 28) * amp * 0.5;
            }
          }
        }
        break;
      }
      case 'AMB06': {
        // wind through a tunnel: filtered noise with a slow swell
        const sw = Math.pow(Math.sin(Math.PI * (t / d)), 2);
        v = wind.run(noise()).band * (0.4 + 0.6 * Math.sin(TWO_PI * 0.35 * t) * 0.5 + 0.3) * sw * 2.2;
        v += Math.sin(TWO_PI * 90 * t) * 0.04 * sw;
        break;
      }
      case 'AMB07': {
        // a hinge creaking, then a short rattle
        const f = 150 + 120 * Math.sin(Math.PI * smooth(t, 0, 1.2)) + noise() * 6;
        phase += (TWO_PI * f) / sr;
        const saw = (phase / TWO_PI) % 1;
        const creak = (saw * 2 - 1) * 0.5 * smooth(t, 0, 0.2) * (1 - smooth(t, 1, 1.3));
        let rattle = 0;
        for (const r of [1.45, 1.6, 1.71, 1.9]) {
          const tr = t - r;
          if (tr > 0 && tr < 0.08) rattle += noise() * Math.exp(-tr * 55) * 0.7;
        }
        v = creak + rattle;
        break;
      }
      case 'AMB09': {
        // a soft, low swell: two close tones beating slowly and a little dark air; no sharp start, no sudden end
        const env = smooth(t, 0, 0.9) * (1 - smooth(t, 1.2, 2.2));
        lp += 0.02 * (noise() - lp);
        v = (Math.sin(TWO_PI * 46 * t) + Math.sin(TWO_PI * 49.5 * t) + lp * 6) * env;
        break;
      }
      case 'AMB10': {
        // a breathy whisper: bursts of band-passed noise shaped like syllables
        let env = 0;
        for (const s of whisper) env = Math.max(env, Math.exp(-Math.pow((t - s) / 0.09, 2)));
        const x = noise();
        const a = band1.run(x);
        const b = band2.run(x);
        v = (a.band * 0.6 + b.band * 0.6 + x * 0.05) * env * smooth(t, 0, 0.15) * (1 - smooth(t, 1.9, 2.4));
        break;
      }
      case 'AMB11': {
        // a slow, slightly out-of-tune music-box phrase that sinks and fades
        const notes = [659, 587, 523, 494, 440];
        for (let k = 0; k < notes.length; k++) {
          const tt = t - k * 0.5;
          if (tt >= 0) {
            const f = notes[k]! * (1 - 0.012 * k);
            v += (Math.sin(TWO_PI * f * tt) + 0.35 * Math.sin(TWO_PI * f * 2.76 * tt)) * Math.exp(-tt * 3.2) * 0.5;
          }
        }
        break;
      }
      case 'AMB12': {
        // something dry dragged across concrete: rough, rising and falling noise
        lp += 0.35 * (noise() - lp);
        const drag = Math.pow(Math.sin(Math.PI * smooth(t, 0, 2)), 1.5) * (0.6 + 0.4 * Math.sin(TWO_PI * 5 * t));
        v = (lp * 1.4 + noise() * 0.25) * drag;
        break;
      }
      case 'AMB13': {
        // a low cold sting: dissonant tones that swell fast and die away slowly
        const env = smooth(t, 0, 0.12) * Math.exp(-Math.max(t - 0.12, 0) * 1.4);
        lp += 0.03 * (noise() - lp);
        v = (Math.sin(TWO_PI * 55 * t) + Math.sin(TWO_PI * 58.3 * t) + 0.5 * Math.sin(TWO_PI * 311 * t + Math.sin(TWO_PI * 0.7 * t)) * Math.exp(-t * 2) + lp * 4) * env;
        break;
      }
      case 'AMB08': {
        // two bell notes, then the train pulls away and the rumble fades
        for (let k = 0; k < 2; k++) {
          const tt = t - k * 0.6;
          if (tt >= 0) v += Math.sin(TWO_PI * (k === 0 ? 880 : 660) * tt) * Math.exp(-tt * 3.2) * 0.5;
        }
        const rumble = smooth(t, 0.8, 2.5) * (1 - smooth(t, 3, 9));
        lp += (0.02 + 0.03 * (1 - smooth(t, 1, 9))) * (noise() - lp);
        lp2 += 0.012 * (lp - lp2);
        v += (lp * 2.5 + lp2 * 4) * rumble + Math.sin(TWO_PI * (62 - 12 * smooth(t, 1, 9)) * t) * 0.2 * rumble;
        break;
      }
    }
    out[i] = v * Math.min(1, t / FADE_IN) * Math.min(1, (d - t) / FADE_OUT);
  }
  let peak = 0;
  for (const s of out) peak = Math.max(peak, Math.abs(s));
  if (peak > 0) for (let i = 0; i < n; i++) out[i] = (out[i] as number) / peak;
  return out;
}
