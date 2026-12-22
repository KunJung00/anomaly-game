import { createRng } from '../../core/Random';
import type { Rng } from '../../core/Random';
import { BandPass, glottal, loopNoise, LowPass, noiseOf, normalise, Osc, seedOf, smooth, swell, TWO_PI } from './Synth';

/**
 * HospitalSounds — every atmosphere sound of MAP_002, made by code. The ids say what a sound is for:
 *   HBD_ zone beds (loops)   HFX_ far sounds   HFT_ player footsteps   HGH_ ghosts   HEL_ elevator
 *
 * None of them is a clue. The clues are the `HEV_` sounds (EventSounds), so nothing here may use one or resemble one: no
 * knocks, bells, phones, monitor beeps, breaking glass, TV static, hiss bursts, wheel squeaks or 100/200 Hz lamp buzz.
 * Beds and far sounds also never jump up in level: they swell.
 */
export type HospitalSoundKind = 'bed' | 'far' | 'step' | 'ghost' | 'elevator';

export interface HospitalSoundDef {
  readonly id: string;
  readonly name: string;
  readonly kind: HospitalSoundKind;
  /** Seconds. */
  readonly duration: number;
  readonly loop: boolean;
  /** Highest sample value of the rendered sound (never above 1). */
  readonly peak: number;
  /** Rendered sample rate. Beds are dark, so half the rate saves half the memory; the browser resamples. */
  readonly rate: number;
}

const BED_RATE = 16000;
const SHOT_RATE = 24000;

const bed = (id: string, name: string, duration = 24, kind: HospitalSoundKind = 'bed'): HospitalSoundDef => ({ id, name, kind, duration, loop: true, peak: 0.8, rate: BED_RATE });
const shot = (kind: HospitalSoundKind, id: string, name: string, duration: number, peak = 0.9): HospitalSoundDef => ({ id, name, kind, duration, loop: false, peak, rate: SHOT_RATE });

export const STEP_VARIANTS = 5;
export type Surface = 'tile' | 'concrete';
export const stepSoundId = (surface: Surface, variant: number): string => `HFT_${surface === 'tile' ? 'TILE' : 'CONCRETE'}_${variant + 1}`;

const steps = (surface: Surface): HospitalSoundDef[] =>
  Array.from({ length: STEP_VARIANTS }, (_, i) => shot('step', stepSoundId(surface, i), `Footstep on ${surface} ${i + 1}`, 0.36));

export const HOSPITAL_SOUNDS: readonly HospitalSoundDef[] = [
  bed('HBD_A', 'Zone A: wind under the doors, thin tube whine'),
  bed('HBD_B', 'Zone B: still air, almost a breath'),
  bed('HBD_C', 'Zone C: low electric drone'),
  bed('HBD_D', 'Zone D: pipes and a straining building'),
  bed('HBD_E', 'Zone E: deep pressure'),
  bed('HBD_COMPRESSOR', 'Cold store compressor', 12),
  shot('far', 'HFX_METAL_GROAN', 'Metal groans far away', 5.5),
  shot('far', 'HFX_VENT_WIND', 'Wind in the air ducts', 6.5),
  shot('far', 'HFX_DRIPS', 'Water drops', 4),
  shot('far', 'HFX_DRAG_ABOVE', 'Something heavy is dragged upstairs', 5.5),
  shot('far', 'HFX_PIPE_MOAN', 'Air moans in a pipe', 5),
  shot('far', 'HFX_SETTLE', 'The building settles', 4.5),
  ...steps('tile'),
  ...steps('concrete'),
  shot('ghost', 'HGH_FACELESS', 'Scream muffled under skin', 4.2),
  shot('ghost', 'HGH_NURSE', 'Dragging shoes and cracking bones', 5.2),
  shot('ghost', 'HGH_PATIENT', 'Wheezing breath and tightening straps', 5.4),
  shot('ghost', 'HGH_LOST_CHILD', 'Child humming out of tune', 6.6),
  shot('ghost', 'HGH_DOCTOR', 'Mumbling through a sewn mouth', 3.8),
  shot('ghost', 'HGH_REFLECTION', 'Groaning mirror and a backwards whisper', 4.4),
  shot('ghost', 'HGH_FORGOTTEN', 'Wet cloth dragged over the floor', 5.6),
  shot('ghost', 'HGH_CRAWLER', 'Nails and joints moving fast', 3.8),
  shot('ghost', 'HGH_SURGEON', 'Slow scrape of metal', 5.4),
  // Much quieter than the rest on purpose, and the last part of it is silence.
  shot('ghost', 'HGH_SILENT_PATIENT', 'Laugh deep in the throat, then nothing', 4.6, 0.4),
  bed('HEL_HUM', 'Elevator motor', 12, 'elevator'),
  shot('elevator', 'HEL_BUTTON', 'Button, a little late and flat', 0.7),
  shot('elevator', 'HEL_DOOR_OPEN', 'Doors slide open, out of step', 2.5),
  shot('elevator', 'HEL_DOOR_CLOSE', 'Doors slide shut, out of step', 2.1),
  shot('elevator', 'HEL_RESULT', 'The motor sinks', 2),
  shot('elevator', 'HEL_WHISPER_1', 'Whisper 1', 2.4),
  shot('elevator', 'HEL_WHISPER_2', 'Whisper 2', 2),
  shot('elevator', 'HEL_WHISPER_3', 'Whisper 3', 2.8),
];

export const HOSPITAL_SOUND_BY_ID: ReadonlyMap<string, HospitalSoundDef> = new Map(HOSPITAL_SOUNDS.map((s) => [s.id, s]));

interface Job {
  readonly n: number;
  readonly sr: number;
  /** Duration in seconds. */
  readonly d: number;
  readonly rng: Rng;
  readonly seed: number;
}

/** Fill a buffer sample by sample. */
function fill(job: Job, f: (t: number, i: number) => number): Float32Array {
  const out = new Float32Array(job.n);
  for (let i = 0; i < job.n; i++) out[i] = f(i / job.sr, i);
  return out;
}

/** Add a short decaying event into a buffer. */
function add(out: Float32Array, sr: number, at: number, length: number, f: (t: number) => number): void {
  const start = Math.round(at * sr);
  const end = Math.min(out.length, start + Math.round(length * sr));
  for (let i = Math.max(start, 0); i < end; i++) out[i] = (out[i] as number) + f((i - start) / sr);
}

/** Slow movement that repeats exactly after `d` seconds: `k` whole turns per loop. Range 0 to 1. */
const drift = (t: number, d: number, k: number, phase = 0): number => 0.5 + 0.5 * Math.sin((TWO_PI * k * t) / d + phase);
const tone = (t: number, hz: number, phase = 0): number => Math.sin(TWO_PI * hz * t + phase);

/** Whispering: band-limited breath noise cut into syllables. */
function whisper(job: Job, from: number, to: number, pace: number): Float32Array {
  const noise = noiseOf(job.rng);
  const beats: Array<{ at: number; width: number; vowel: number }> = [];
  for (let t = from; t < to; t += pace * (0.7 + job.rng.next() * 0.9)) beats.push({ at: t, width: 0.05 + job.rng.next() * 0.05, vowel: job.rng.next() });
  const f1 = new BandPass(job.sr, 0.35);
  const f2 = new BandPass(job.sr, 0.25);
  const soft = new LowPass(2200, job.sr);
  return fill(job, (t) => {
    let env = 0;
    let vowel = 0.5;
    for (const b of beats) {
      const e = Math.exp(-(((t - b.at) / b.width) ** 2));
      if (e > env) {
        env = e;
        vowel = b.vowel;
      }
    }
    const x = noise();
    return soft.run(f1.run(x, 550 + vowel * 350) * 0.8 + f2.run(x, 1500 + vowel * 900) * 0.6) * env;
  });
}

/** Stick-slip strain: a slow train of tiny resonant slips, as wood, leather or steel under load makes. */
function strain(job: Job, out: Float32Array, at: number, length: number, rate: (k: number) => number, body: readonly number[], level: number): void {
  for (let t = 0; t < length; ) {
    const k = t / length;
    const amp = level * Math.sin(Math.PI * k) ** 1.4 * (0.6 + job.rng.next() * 0.4);
    const bend = 1 + (job.rng.next() - 0.5) * 0.05;
    add(out, job.sr, at + t, 0.09, (s) => {
      let v = 0;
      for (const f of body) v += Math.sin(TWO_PI * f * bend * s);
      return v * amp * Math.exp(-s * 55) * smooth(s, 0, 0.005);
    });
    t += (0.75 + job.rng.next() * 0.5) / rate(k);
  }
}

type Render = (job: Job) => Float32Array;

function bedA(j: Job): Float32Array {
  const gap = new BandPass(j.sr, 0.5);
  const crack = new BandPass(j.sr, 0.12);
  const door = new LowPass(650, j.sr); // no hiss on top: that belongs to HEV_HISS and HEV_STATIC
  const door2 = new LowPass(900, j.sr);
  const wind = loopNoise(j.n, j.sr, j.seed, (x, t) => {
    const gust = 0.25 + 0.75 * drift(t, j.d, 2) * (0.55 + 0.45 * drift(t, j.d, 5, 1.3));
    return door2.run(door.run(gap.run(x, 260 + 170 * drift(t, j.d, 3, 0.7)) * gust * 2.2 + crack.run(x, 560 + 140 * drift(t, j.d, 2, 0.4)) * gust * gust * 0.8));
  });
  // The tube: thin and unsteady, well away from the 100/200 Hz buzz of a lamp switching on (HEV_HUM).
  return fill(j, (t, i) => {
    const flutter = 0.5 + 0.5 * drift(t, j.d, 7, 2) * drift(t, j.d, 31);
    return (wind[i] as number) + (tone(t, 317) * 0.02 + tone(t, 634, 1) * 0.026 + tone(t, 951, 2) * 0.012) * flutter;
  });
}

function bedB(j: Job): Float32Array {
  const air = new LowPass(150, j.sr);
  const air2 = new LowPass(220, j.sr);
  const mouth = new BandPass(j.sr, 0.6);
  const lips = new LowPass(900, j.sr);
  return loopNoise(j.n, j.sr, j.seed, (x, t) => {
    const b = (t % 6) / 6; // four slow breaths per loop
    const breath = swell(b, 0.03, 0.4, 0.2, 0.15) * 0.6 + swell(b, 0.46, 0.95, 0.12, 0.34);
    return air2.run(air.run(x)) * 1.1 + lips.run(mouth.run(x, b < 0.43 ? 620 : 430)) * breath * 0.3;
  });
}

function bedC(j: Job): Float32Array {
  const grain = new BandPass(j.sr, 0.3);
  const dust = loopNoise(j.n, j.sr, j.seed, (x) => grain.run(x, 330));
  return fill(j, (t, i) => {
    const load = 0.75 + 0.25 * drift(t, j.d, 3);
    const hum = tone(t, 57) * 0.55 + tone(t, 57.125, 1) * 0.35 + tone(t, 85.5, 0.4) * 0.22 + tone(t, 171, 2) * 0.1 * drift(t, j.d, 5) + tone(t, 256.5, 1) * 0.05 * drift(t, j.d, 4, 2);
    return Math.tanh(hum * 1.3) * load * 0.5 + (dust[i] as number) * 0.16 * drift(t, j.d, 11, 0.6);
  });
}

function bedD(j: Job): Float32Array {
  const deep = new LowPass(85, j.sr);
  const p1 = new BandPass(j.sr, 0.05);
  const p2 = new BandPass(j.sr, 0.06);
  const pipe = new LowPass(300, j.sr);
  const pipe2 = new LowPass(400, j.sr);
  const out = loopNoise(j.n, j.sr, j.seed, (x, t) =>
    deep.run(x) * 1.2 + pipe2.run(pipe.run(p1.run(x, 146) * 1.1 * drift(t, j.d, 2) + p2.run(x, 263) * 0.9 * drift(t, j.d, 3, 2) ** 2)),
  );
  // The building strains now and then: slow, dull, and far below the pitch of a joint cracking.
  strain(j, out, 4.5, 2.4, (k) => 9 + 8 * k, [71, 118], 0.055);
  strain(j, out, 13, 3, (k) => 15 - 7 * k, [58, 97], 0.065);
  strain(j, out, 19.5, 2, (k) => 8 + 5 * k, [83, 131], 0.045);
  return out;
}

function bedE(j: Job): Float32Array {
  const deep = new LowPass(60, j.sr);
  const deep2 = new LowPass(110, j.sr);
  const far = new BandPass(j.sr, 0.08);
  const body = loopNoise(j.n, j.sr, j.seed, (x, t) => deep2.run(deep.run(x)) * (2.4 + 2 * drift(t, j.d, 2)) + far.run(x, 118 + 14 * drift(t, j.d, 1)) * 0.6 * drift(t, j.d, 3, 1));
  return fill(j, (t, i) => (body[i] as number) + tone(t, 36.5) * 0.2 * (0.5 + 0.5 * drift(t, j.d, 2, 1)) + tone(t, 54.75, 1) * 0.12 * drift(t, j.d, 3) + tone(t, 77.5, 2) * 0.05);
}

function compressor(j: Job): Float32Array {
  const grit = new BandPass(j.sr, 0.4);
  const rough = loopNoise(j.n, j.sr, j.seed, (x) => grit.run(x, 210));
  // Steady: a washing machine (HEV_RUMBLE) thumps with every turn, this only trembles.
  return fill(j, (t, i) => {
    const tremble = 0.92 + 0.08 * Math.sin(TWO_PI * 11 * t);
    return (tone(t, 44) * 0.5 + tone(t, 66, 1) * 0.3 + tone(t, 132, 2) * 0.16 + tone(t, 176, 0.5) * 0.07) * tremble + (rough[i] as number) * 0.25;
  });
}

function metalGroan(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const modes = [97, 163, 241, 338].map((f) => ({ f, bp: new BandPass(j.sr, 0.02) }));
  const dull = new LowPass(650, j.sr);
  return fill(j, (t) => {
    const e = swell(t, 0.1, 3.3, 1.4, 1.5) + swell(t, 2.7, 5.4, 1.2, 1.4) * 0.6;
    const bend = 1 + 0.09 * Math.sin(TWO_PI * 0.21 * t) - 0.05 * smooth(t, 2, 5);
    const x = noise() * e;
    let v = 0;
    for (const [k, m] of modes.entries()) v += m.bp.run(x, m.f * bend) * (1 - k * 0.18);
    return dull.run(v);
  });
}

function ventWind(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const a = new BandPass(j.sr, 0.35);
  const b = new BandPass(j.sr, 0.1);
  const dull = new LowPass(800, j.sr);
  return fill(j, (t) => {
    const e = swell(t, 0, 6.5, 2.6, 3) * (0.75 + 0.25 * Math.sin(TWO_PI * 0.6 * t));
    const x = noise() * e;
    return dull.run(a.run(x, 230 + 150 * smooth(t, 0.5, 3) - 120 * smooth(t, 3.5, 6)) + b.run(x, 410 + 90 * Math.sin(TWO_PI * 0.17 * t)) * 0.9);
  });
}

function drips(j: Job): Float32Array {
  const out = new Float32Array(j.n);
  // Uneven gaps, each drop alone: a row of even hits would read as knocking.
  for (const [at, f, amp] of [[0.12, 430, 0.8], [1.46, 520, 1], [2.05, 395, 0.45], [3.3, 470, 0.7]] as const) {
    add(out, j.sr, at, 0.3, (s) => Math.sin(TWO_PI * (f * s + 900 * s * s)) * Math.exp(-s * 26) * smooth(s, 0, 0.014) * amp);
    add(out, j.sr, at + 0.05, 0.2, (s) => Math.sin(TWO_PI * (f * 1.5 * s + 700 * s * s)) * Math.exp(-s * 34) * smooth(s, 0, 0.014) * amp * 0.35);
  }
  return out;
}

function dragAbove(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const boards = new LowPass(170, j.sr);
  const boards2 = new LowPass(240, j.sr);
  const room = new BandPass(j.sr, 0.2);
  let judder = 0;
  return fill(j, (t) => {
    // Two pulls with a rest between them, the way one person moves something too heavy.
    const e = swell(t, 0.1, 2.3, 0.7, 0.6) + swell(t, 2.9, 5.4, 0.8, 0.9) * 0.85;
    judder += 0.0009 * (noise() - judder * 0.02);
    const x = boards2.run(boards.run(noise()));
    return (x * 3 + room.run(x, 88) * 2.5) * e * (0.6 + 0.4 * Math.sin(TWO_PI * 6.3 * t + judder * 9) ** 2);
  });
}

function pipeMoan(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const a = new BandPass(j.sr, 0.12);
  const b = new BandPass(j.sr, 0.12);
  const dull = new LowPass(500, j.sr);
  return fill(j, (t) => {
    const x = noise() * swell(t, 0, 5, 1.8, 2.2);
    const f = 128 + 16 * smooth(t, 0.5, 2.5) - 22 * smooth(t, 2.8, 5);
    return dull.run(a.run(x, f) * 1.6 + b.run(x, f * 2.02) * 0.7);
  });
}

function settle(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const deep = new LowPass(70, j.sr);
  const out = fill(j, (t) => deep.run(noise()) * 1.1 * swell(t, 0.1, 4.4, 1.3, 2));
  strain(j, out, 0.6, 3, (k) => 7 + 9 * Math.sin(Math.PI * k), [54, 89, 143], 0.12);
  return out;
}

function footstep(j: Job, surface: Surface, variant: number): Float32Array {
  const noise = noiseOf(j.rng);
  const r = (): number => j.rng.next();
  const out = new Float32Array(j.n);
  const toe = 0.075 + r() * 0.035;
  if (surface === 'tile') {
    // A hard sole on glazed tile: a small bright contact, very little body.
    const heel = new BandPass(j.sr, 0.7);
    const sole = new BandPass(j.sr, 0.8);
    const body = 128 + variant * 7 + r() * 8;
    const bright = 880 + r() * 420; // well below the ring of glass and steel (HEV_GLASS, HEV_CLATTER)
    add(out, j.sr, 0.004, 0.12, (s) => heel.run(noise(), bright) * 2.2 * Math.exp(-s * 95) + Math.sin(TWO_PI * body * s) * 0.55 * Math.exp(-s * 62));
    add(out, j.sr, toe, 0.16, (s) => sole.run(noise(), bright * 0.7) * (0.9 + r() * 0.3) * Math.exp(-s * 55) * smooth(s, 0, 0.004));
    return out;
  }
  // Bare concrete: dull and gritty, with a longer scuff of the sole.
  const thud = new LowPass(420, j.sr);
  const scuff = new BandPass(j.sr, 0.9);
  const body = 84 + variant * 5 + r() * 7;
  const grain: number[] = [];
  for (let t = 0.02; t < 0.22; t += 0.006 + r() * 0.02) grain.push(t);
  add(out, j.sr, 0.004, 0.16, (s) => thud.run(noise()) * 2.4 * Math.exp(-s * 48) + Math.sin(TWO_PI * body * s) * 0.6 * Math.exp(-s * 42));
  add(out, j.sr, toe - 0.02, 0.26, (s) => scuff.run(noise(), 760) * 0.75 * Math.exp(-s * 20) * smooth(s, 0, 0.012));
  for (const at of grain) {
    const amp = (0.1 + r() * 0.22) * (1 - at / 0.3);
    add(out, j.sr, at, 0.012, (s) => noise() * amp * Math.exp(-s * 480));
  }
  return out;
}

function faceless(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const cords = new Osc(j.sr);
  const throat = new BandPass(j.sr, 0.35);
  const skull = new BandPass(j.sr, 0.3);
  const skin = new LowPass(620, j.sr);
  const skin2 = new LowPass(760, j.sr);
  let wobble = 0;
  return fill(j, (t) => {
    // Two screams: the first breaks off, the second goes on for longer and gives out.
    const e = swell(t, 0.05, 1.35, 0.45, 0.3) * 0.75 + swell(t, 1.6, 4.15, 0.6, 1.5);
    wobble += 0.002 * (noise() - wobble);
    const f = (t < 1.5 ? 285 + 150 * smooth(t, 0.1, 0.9) : 310 + 210 * smooth(t, 1.6, 2.5) - 190 * smooth(t, 3, 4.1)) * (1 + 0.05 * Math.sin(TWO_PI * 7.3 * t) + wobble * 1.6);
    const p = cords.run(f);
    const rough = 0.65 + 0.35 * Math.sin(Math.PI * f * t); // an octave below: the voice tears
    const x = (glottal(p) * 1.6 * rough + noise() * 0.22) * e;
    const flutter = 0.8 + 0.2 * Math.sin(TWO_PI * 23 * t);
    return skin2.run(skin.run(throat.run(x, 470) + skull.run(x, 880) * 0.6)) * flutter;
  });
}

function nurse(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const sole = new BandPass(j.sr, 0.7);
  const dull = new LowPass(1100, j.sr);
  const pulls = [0.1, 1.25, 2.65, 3.85];
  const out = fill(j, (t) => {
    let e = 0;
    for (const [k, at] of pulls.entries()) e += swell(t, at, at + 0.85 + (k % 2) * 0.2, 0.16, 0.45) * (k % 2 ? 1 : 0.7);
    return dull.run(sole.run(noise(), 520 + 160 * Math.sin(t * 5))) * e * (0.75 + 0.25 * Math.sin(TWO_PI * 17 * t)) * 1.3;
  });
  // Between the pulls a joint gives: dry little cracks that bunch together.
  for (const at of [0.98, 2.32, 2.5, 3.66, 4.75]) {
    let t = at;
    for (let k = 0; k < 3 + Math.floor(j.rng.next() * 4); k++) {
      const f = 620 + j.rng.next() * 900;
      const amp = 0.3 + j.rng.next() * 0.35;
      add(out, j.sr, t, 0.03, (s) => (Math.sin(TWO_PI * f * s) * 0.7 + noise() * 0.5) * amp * Math.exp(-s * 260));
      t += 0.012 + j.rng.next() * 0.05;
    }
  }
  return out;
}

function patient(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const chest = new BandPass(j.sr, 0.4);
  const reed = new Osc(j.sr);
  const reed2 = new Osc(j.sr);
  const dull = new LowPass(1900, j.sr);
  const out = fill(j, (t) => {
    const c = t % 2.7;
    const inhale = swell(c, 0.05, 1.15, 0.5, 0.2);
    const exhale = swell(c, 1.3, 2.65, 0.25, 0.9);
    const x = noise();
    const f = 520 + 130 * smooth(c, 0.1, 1.1) - 90 * smooth(c, 1.3, 2.6);
    const whistle = (reed.sine(f) + reed2.sine(f * 1.07)) * 0.05 * (0.5 + 0.5 * Math.sin(TWO_PI * 13 * t)); // two airways, nearly in tune
    return dull.run(chest.run(x, inhale > exhale ? 980 : 560)) * (inhale * 1.1 + exhale * 0.9) + whistle * (inhale + exhale * 0.7);
  });
  // The straps take the strain at the top of each breath.
  strain(j, out, 0.75, 0.75, (k) => 24 + 30 * k, [233, 471], 0.2);
  strain(j, out, 3.35, 0.95, (k) => 20 + 38 * k, [221, 452], 0.26);
  return out;
}

/** The Lost Child's tune, written for this game: semitones from G4 and seconds. It never reaches the note it leans on. */
export const LULLABY: ReadonlyArray<readonly [semitone: number, seconds: number]> = [
  [0, 0.72], [3, 0.38], [2, 0.74], [-4, 0.4], [-1, 0.7], [1, 0.36], [-5, 0.76], [-2, 1.9],
];

function lostChild(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const voice = new Osc(j.sr);
  const lips = new LowPass(900, j.sr);
  const air = new BandPass(j.sr, 0.5);
  const off = LULLABY.map(() => (j.rng.next() - 0.5) * 0.9); // up to 45 cents wrong, a different error on every note
  let pitch = 392;
  return fill(j, (t) => {
    let at = 0.12;
    let k = 0;
    while (k < LULLABY.length - 1 && t >= at + (LULLABY[k]?.[1] ?? 0)) {
      at += LULLABY[k]?.[1] ?? 0;
      k += 1;
    }
    const [semi, len] = LULLABY[k] ?? [0, 1];
    const s = t - at;
    const last = k === LULLABY.length - 1;
    const target = 392 * 2 ** ((semi + (off[k] ?? 0) - (last ? 1.6 * smooth(s, 0.5, 1.8) : 0)) / 12);
    pitch += 0.0007 * (target - pitch); // slides into every note
    const f = pitch * (1 + 0.007 * Math.sin(TWO_PI * 5.4 * t) * smooth(s, 0.15, 0.5));
    const p = TWO_PI * voice.run(f);
    const e = Math.max(0, smooth(s, 0, 0.09) * (1 - 0.75 * smooth(s, len * 0.72, len)));
    const hum = Math.sin(p) + 0.32 * Math.sin(2 * p) + 0.1 * Math.sin(3 * p);
    return (lips.run(hum) + air.run(noise(), 700) * 0.12) * e;
  });
}

function doctor(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const cords = new Osc(j.sr);
  const nose = new BandPass(j.sr, 0.35);
  const cheek = new BandPass(j.sr, 0.3);
  const sewn = new LowPass(520, j.sr);
  const words: Array<[number, number, number]> = [];
  for (let t = 0.15; t < 3.4; ) {
    const len = 0.13 + j.rng.next() * 0.17;
    words.push([t, len, j.rng.next()]);
    t += len + 0.03 + (j.rng.next() < 0.25 ? 0.28 : 0.04);
  }
  let vowel = 0.5;
  let pitch = 104;
  return fill(j, (t) => {
    let e = 0;
    for (const [at, len, v] of words) {
      const w = swell(t, at, at + len, 0.05, 0.07);
      if (w > 0) vowel += 0.002 * (v - vowel);
      e = Math.max(e, w);
    }
    pitch += 0.0005 * (96 + 34 * vowel - 14 * smooth(t, 2.4, 3.6) - pitch);
    const x = glottal(cords.run(pitch * (1 + noise() * 0.015))) * e + noise() * 0.04 * e;
    return sewn.run(nose.run(x, 235 + 60 * vowel) * 1.3 + cheek.run(x, 640 + 260 * vowel) * 0.8);
  });
}

function reflection(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  // A pane under load: a few inharmonic modes, bowed slowly. Nothing breaks and nothing rings like a bell.
  const modes = [274, 431, 612, 787].map((f) => ({ f, bp: new BandPass(j.sr, 0.012) }));
  const words = whisper(j, 0.5, 3.4, 0.2).reverse();
  const dull = new LowPass(1300, j.sr);
  return fill(j, (t, i) => {
    const e = swell(t, 0, 2.6, 1.1, 0.8) + swell(t, 2.2, 4.4, 0.9, 1.2) * 0.8;
    const x = noise() * e * (0.55 + 0.45 * Math.sin(TWO_PI * (27 + 9 * Math.sin(t)) * t));
    const bend = 1 + 0.06 * Math.sin(TWO_PI * 0.23 * t);
    let glass = 0;
    for (const m of modes) glass += m.bp.run(x, m.f * bend);
    return dull.run(glass) * 1.5 + (words[i] as number) * 0.6 * swell(t, 0.7, 4, 0.8, 0.5);
  });
}

function forgotten(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const cloth = new LowPass(380, j.sr);
  const water = new BandPass(j.sr, 0.5);
  const out = fill(j, (t) => {
    const c = t % 1.85;
    const e = swell(c, 0.05, 1.5, 0.45, 0.6);
    const x = noise();
    return cloth.run(x) * 2 * e + water.run(x, 640 - 220 * c) * 0.5 * e * (0.5 + 0.5 * Math.sin(TWO_PI * 9 * t) ** 2);
  });
  // Water pressed out of the cloth: tiny rising bubbles.
  for (let t = 0.3; t < 5.1; t += 0.05 + j.rng.next() * 0.13) {
    if (t % 1.85 > 1.5) continue;
    const f = 240 + j.rng.next() * 260;
    const amp = 0.06 + j.rng.next() * 0.12;
    add(out, j.sr, t, 0.05, (s) => Math.sin(TWO_PI * (f * s + 3200 * s * s)) * amp * Math.exp(-s * 70) * smooth(s, 0, 0.004));
  }
  return out;
}

function crawler(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const out = new Float32Array(j.n);
  const belly = new BandPass(j.sr, 0.6);
  // Three rushes with a listening pause between them.
  for (const [from, to, level] of [[0.08, 1.05, 0.8], [1.5, 2.15, 0.65], [2.4, 3.6, 1]] as const) {
    for (let t = from; t < to; t += 0.042 + j.rng.next() * 0.034) {
      const k = (t - from) / (to - from);
      const amp = level * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(k * 1.15, 1))) * (0.5 + j.rng.next() * 0.5);
      for (let nail = 0; nail < 3; nail++) {
        const f = 1150 + j.rng.next() * 800;
        const nailAmp = amp * (0.35 + j.rng.next() * 0.3);
        add(out, j.sr, t + nail * (0.004 + j.rng.next() * 0.006), 0.016, (s) => (noise() * 0.8 + Math.sin(TWO_PI * f * s) * 0.35) * nailAmp * Math.exp(-s * 520));
      }
      if (j.rng.next() < 0.3) {
        const f = 260 + j.rng.next() * 190;
        add(out, j.sr, t + 0.015, 0.05, (s) => Math.sin(TWO_PI * f * s) * amp * 0.55 * Math.exp(-s * 130) * smooth(s, 0, 0.002));
      }
    }
  }
  for (let i = 0; i < j.n; i++) {
    const t = i / j.sr;
    const e = swell(t, 0.05, 1.1, 0.2, 0.2) + swell(t, 1.45, 2.2, 0.15, 0.2) + swell(t, 2.35, 3.7, 0.2, 0.4);
    out[i] = (out[i] as number) + belly.run(noise(), 330) * 0.16 * e;
  }
  return out;
}

function surgeon(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const modes = [318, 507, 846, 1390, 2130].map((f, k) => ({ f, level: 1 - k * 0.16, bp: new BandPass(j.sr, 0.03) }));
  const edge = new BandPass(j.sr, 0.6);
  const grip = new LowPass(28, j.sr);
  return fill(j, (t) => {
    const e = swell(t, 0.05, 2.5, 0.9, 0.6) * 0.8 + swell(t, 2.75, 5.35, 1.1, 1.1);
    const catching = Math.min(1, Math.abs(grip.run(noise())) * 9); // the blade catches and slips at random
    const x = noise() * e * (0.35 + 0.65 * catching);
    const bend = 1 - 0.05 * smooth(t, 0.3, 2.4) + 0.07 * smooth(t, 2.8, 5);
    let v = edge.run(x, 1500) * 0.25;
    for (const m of modes) v += m.bp.run(x, m.f * bend) * m.level * 1.6;
    return v;
  });
}

function silentPatient(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const cords = new Osc(j.sr);
  const throat = new BandPass(j.sr, 0.45);
  const closed = new LowPass(420, j.sr);
  const puffs: number[] = [];
  for (let t = 0.15, gap = 0.19; puffs.length < 8; gap *= 1.09) {
    puffs.push(t);
    t += gap;
  }
  return fill(j, (t) => {
    let e = 0;
    for (const [k, at] of puffs.entries()) e += swell(t, at, at + 0.15, 0.045, 0.09) * (1 - k * 0.09);
    const x = (glottal(cords.run(118 - 9 * t + 10 * e)) + noise() * 0.12) * e;
    return closed.run(throat.run(x, 290)) * 1.5;
  });
}

function elevatorHum(j: Job): Float32Array {
  const bearing = new BandPass(j.sr, 0.3);
  const rub = loopNoise(j.n, j.sr, j.seed, (x) => bearing.run(x, 150));
  return fill(j, (t, i) => {
    const sag = 0.85 + 0.15 * drift(t, j.d, 2);
    return (tone(t, 41) * 0.5 + tone(t, 41.25, 2) * 0.35 + tone(t, 61.5, 1) * 0.28 + tone(t, 123, 0.5) * 0.12 + tone(t, 155, 1.5) * 0.05) * sag + (rub[i] as number) * 0.2;
  });
}

function elevatorButton(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const out = new Float32Array(j.n);
  const cap = new LowPass(1400, j.sr);
  add(out, j.sr, 0.01, 0.05, (s) => cap.run(noise()) * 1.2 * Math.exp(-s * 130));
  // The answer comes a moment too late, as two notes that should be one.
  add(out, j.sr, 0.16, 0.52, (s) => (Math.sin(TWO_PI * 262 * (s - 0.04 * s * s)) + Math.sin(TWO_PI * 247 * (s - 0.05 * s * s)) * 0.8) * 0.3 * smooth(s, 0, 0.03) * (1 - smooth(s, 0.12, 0.5)));
  return out;
}

/** Both leaves slide on their own: they start and stop a little apart, and the motor bends as it pulls. */
function elevatorDoor(j: Job, seconds: number, opening: boolean): Float32Array {
  const noise = noiseOf(j.rng);
  const railA = new BandPass(j.sr, 0.5);
  const railB = new BandPass(j.sr, 0.5);
  const dull = new LowPass(700, j.sr);
  const motor = new Osc(j.sr);
  const out = fill(j, (t) => {
    const a = swell(t, 0.03, seconds - 0.1, 0.3, 0.25);
    const b = swell(t, 0.17, seconds + 0.12, 0.35, 0.2);
    const k = t / seconds;
    const f = opening ? 58 + 17 * smooth(k, 0, 0.5) - 9 * smooth(k, 0.6, 1) : 72 - 19 * smooth(k, 0.1, 1);
    const p = TWO_PI * motor.run(f * (1 + 0.02 * Math.sin(TWO_PI * 3.1 * t)));
    const x = noise();
    return dull.run(railA.run(x, 310 + 60 * k) * a + railB.run(x, 390 - 70 * k) * b * 0.8) * 1.1 + (Math.sin(p) * 0.3 + Math.sin(p * 2) * 0.14 + Math.sin(p * 3) * 0.05) * Math.max(a, b);
  });
  for (const [at, level] of [[seconds - 0.08, 0.35], [seconds + 0.1, 0.5]] as const) {
    add(out, j.sr, at, 0.25, (s) => Math.sin(TWO_PI * 74 * s) * level * Math.exp(-s * 24) * smooth(s, 0, 0.012));
  }
  return out;
}

function elevatorResult(j: Job): Float32Array {
  const noise = noiseOf(j.rng);
  const a = new Osc(j.sr);
  const b = new Osc(j.sr);
  const air = new LowPass(220, j.sr);
  return fill(j, (t) => {
    const f = 98 - 42 * smooth(t, 0.1, 1.7);
    return (a.sine(f) * 0.6 + b.sine(f * 1.52) * 0.28 + air.run(noise()) * 0.8) * swell(t, 0, 2, 0.25, 1.3);
  });
}

const RENDERERS: Readonly<Record<string, Render>> = {
  HBD_A: bedA,
  HBD_B: bedB,
  HBD_C: bedC,
  HBD_D: bedD,
  HBD_E: bedE,
  HBD_COMPRESSOR: compressor,
  HFX_METAL_GROAN: metalGroan,
  HFX_VENT_WIND: ventWind,
  HFX_DRIPS: drips,
  HFX_DRAG_ABOVE: dragAbove,
  HFX_PIPE_MOAN: pipeMoan,
  HFX_SETTLE: settle,
  ...Object.fromEntries(
    (['tile', 'concrete'] as const).flatMap((surface) => Array.from({ length: STEP_VARIANTS }, (_, i): [string, Render] => [stepSoundId(surface, i), (j) => footstep(j, surface, i)])),
  ),
  HGH_FACELESS: faceless,
  HGH_NURSE: nurse,
  HGH_PATIENT: patient,
  HGH_LOST_CHILD: lostChild,
  HGH_DOCTOR: doctor,
  HGH_REFLECTION: reflection,
  HGH_FORGOTTEN: forgotten,
  HGH_CRAWLER: crawler,
  HGH_SURGEON: surgeon,
  HGH_SILENT_PATIENT: silentPatient,
  HEL_HUM: elevatorHum,
  HEL_BUTTON: elevatorButton,
  HEL_DOOR_OPEN: (j) => elevatorDoor(j, 2, true),
  HEL_DOOR_CLOSE: (j) => elevatorDoor(j, 1.5, false),
  HEL_RESULT: elevatorResult,
  HEL_WHISPER_1: (j) => whisper(j, 0.2, 2, 0.19),
  HEL_WHISPER_2: (j) => whisper(j, 0.2, 1.6, 0.26),
  HEL_WHISPER_3: (j) => whisper(j, 0.25, 2.3, 0.15),
};

const FADE_OUT = 0.08;

/** The samples of a sound at its own rate (`def.rate`). Pure and deterministic: every player hears the same sound. */
export function renderHospitalSamples(id: string): Float32Array {
  const def = HOSPITAL_SOUND_BY_ID.get(id);
  const render = RENDERERS[id];
  if (!def || !render) throw new Error(`Unknown hospital sound ${id}`);
  const n = Math.round(def.duration * def.rate);
  const seed = seedOf(id);
  const out = normalise(render({ n, sr: def.rate, d: def.duration, rng: createRng(seed), seed }), def.peak);
  if (def.loop) return out;
  const fadeIn = Math.max(1, Math.round((def.kind === 'step' || def.kind === 'elevator' ? 0.002 : 0.02) * def.rate));
  const fadeOut = Math.round(FADE_OUT * def.rate);
  for (let i = 0; i < n; i++) out[i] = (out[i] as number) * Math.min(1, i / fadeIn, (n - 1 - i) / fadeOut);
  return out;
}
