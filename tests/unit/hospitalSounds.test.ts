import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NoRepeat, StepClock } from '../../src/audio/hospital/Footsteps';
import { farPlace, renderImpulse, REVERB_IDS, reverbAt, surfaceAt, ZONE_IDS, zoneWeightsAt } from '../../src/audio/hospital/HospitalAcoustics';
import { HOSPITAL_SOUND_BY_ID, HOSPITAL_SOUNDS, renderHospitalSamples, STEP_VARIANTS, stepSoundId } from '../../src/audio/hospital/HospitalSounds';
import { COMPRESSORS, FAR_GAP, FAR_SOUNDS, GHOST_TRIM, QuietPlan, SILENCE_HOLD, SILENCE_LEVEL, VoteListener, ZONE_FADE_SECONDS, ZoneFade } from '../../src/audio/HospitalSoundscape';
import { createRng } from '../../src/core/Random';
import { GHOSTS } from '../../src/hospital/ghosts/GhostCatalog';
import { areaNameAtPlan, CORRIDORS, ROOMS } from '../../src/world/maps/abandoned-hospital/HospitalLayout';

const cache = new Map<string, Float32Array>();
const samples = (id: string): Float32Array => {
  const s = cache.get(id) ?? renderHospitalSamples(id);
  cache.set(id, s);
  return s;
};
/** Highest absolute value, or NaN when any sample is not a number. */
const peakOf = (x: Float32Array): number => {
  let peak = 0;
  for (const v of x) {
    if (!Number.isFinite(v)) return Number.NaN;
    peak = Math.max(peak, Math.abs(v));
  }
  return peak;
};
const rms = (x: Float32Array, from: number, to: number): number => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += (x[i] as number) ** 2;
  return Math.sqrt(sum / Math.max(to - from, 1));
};

describe('hospital sounds', () => {
  it.each(HOSPITAL_SOUNDS.map((d) => [d.id, d] as const))('%s has no NaN, is audible and never exceeds 1.0', (id, def) => {
    const x = samples(id);
    expect(x.length).toBe(Math.round(def.duration * def.rate));
    const peak = peakOf(x);
    expect(peak).toBeGreaterThan(0.1);
    expect(peak).toBeLessThanOrEqual(1);
  });

  it('sounds that do not loop begin and end in silence', () => {
    for (const d of HOSPITAL_SOUNDS.filter((s) => !s.loop)) {
      const x = samples(d.id);
      expect(Math.abs(x[0] as number), d.id).toBeLessThan(1e-6);
      expect(Math.abs(x[x.length - 1] as number), d.id).toBeLessThan(1e-6);
    }
  });

  it('loops join without a click: the step and the bend at the seam are like anywhere else in the loop', () => {
    const loops = HOSPITAL_SOUNDS.filter((d) => d.loop);
    expect(loops).toHaveLength(7);
    for (const d of loops) {
      const x = samples(d.id);
      const n = x.length;
      const at = (i: number): number => x[(i + n) % n] as number;
      const step = (i: number): number => Math.abs(at(i) - at(i - 1));
      const bend = (i: number): number => Math.abs(at(i + 1) - 2 * at(i) + at(i - 1));
      let maxStep = 0;
      let maxBend = 0;
      for (let i = 2; i < n - 2; i++) {
        maxStep = Math.max(maxStep, step(i));
        maxBend = Math.max(maxBend, bend(i));
      }
      expect(step(0), d.id).toBeLessThanOrEqual(maxStep);
      expect(Math.max(bend(-1), bend(0)), d.id).toBeLessThanOrEqual(maxBend);
    }
  });

  it('beds and far sounds swell: a tenth of a second never adds more than half of the loudest level', () => {
    for (const d of HOSPITAL_SOUNDS.filter((s) => s.kind === 'bed' || (s.kind === 'far' && s.id !== 'HFX_DRIPS'))) {
      const x = samples(d.id);
      const w = Math.round(0.1 * d.rate);
      const levels: number[] = [];
      for (let i = 0; i + w <= x.length; i += w) levels.push(rms(x, i, i + w));
      const top = Math.max(...levels);
      for (let i = 1; i < levels.length; i++) expect(((levels[i] as number) - (levels[i - 1] as number)) / top, `${d.id} at ${i / 10} s`).toBeLessThan(0.5);
    }
  });

  it('renders the same samples every time, so all players hear the same elevator', () => {
    for (const id of ['HEL_BUTTON', 'HEL_DOOR_OPEN', 'HGH_DOCTOR']) expect(renderHospitalSamples(id)).toEqual(samples(id));
  });

  it('the Silent Patient laughs very quietly and then falls silent', () => {
    const x = samples('HGH_SILENT_PATIENT');
    const rate = HOSPITAL_SOUND_BY_ID.get('HGH_SILENT_PATIENT')?.rate ?? 1;
    expect(peakOf(x)).toBeLessThan(0.45);
    expect(rms(x, Math.round(3.4 * rate), x.length)).toBeLessThan(0.002);
  });
});

describe('sound ids', () => {
  it('are unique and never use an event id', () => {
    expect(new Set(HOSPITAL_SOUNDS.map((d) => d.id)).size).toBe(HOSPITAL_SOUNDS.length);
    for (const d of HOSPITAL_SOUNDS) expect(d.id).toMatch(/^(HBD|HFX|HFT|HGH|HEL)_/);
  });

  it('no atmosphere module plays or imports an event sound', () => {
    const dir = join(__dirname, '../../src/audio');
    const files = [join(dir, 'HospitalSoundscape.ts'), ...readdirSync(join(dir, 'hospital')).map((f) => join(dir, 'hospital', f))];
    expect(files.length).toBeGreaterThan(4);
    for (const f of files) {
      const source = readFileSync(f, 'utf8');
      expect(source.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''), f).not.toMatch(/HEV_/); // comments may explain the rule
      expect(source, f).not.toMatch(/from '.*(EventSounds|EventAudio)'/);
    }
  });

  it('each of the ten ghosts has a sound of its own', () => {
    const ids = GHOSTS.map((g) => {
      const own = g.effects.filter((e) => e.type === 'sound').map((e) => e.sound ?? '');
      expect(own, g.id).toHaveLength(1);
      return own[0] as string;
    });
    expect(ids).toHaveLength(10);
    expect(new Set(ids).size).toBe(10);
    for (const id of ids) {
      expect(id).toMatch(/^HGH_/);
      expect(HOSPITAL_SOUND_BY_ID.get(id)?.kind, id).toBe('ghost');
      expect(GHOST_TRIM[id], id).toBeGreaterThan(0);
    }
  });
});

describe('places', () => {
  it('a room is all its own zone and a corridor mixes the zones beside it', () => {
    for (const r of ROOMS) {
      const w = zoneWeightsAt((r.rect.x0 + r.rect.x1) / 2, r.rect.y1 - 1);
      expect(w[r.zone], r.id).toBe(1);
    }
    const mid = zoneWeightsAt(17, 18); // MC1, halfway between Reception and Patient Ward A
    expect(mid.A).toBeCloseTo(mid.B, 6);
    expect(mid.A).toBeGreaterThan(0.45);
    expect(zoneWeightsAt(17, 16.1).A).toBeGreaterThan(0.9);
    expect(zoneWeightsAt(17, 19.9).B).toBeGreaterThan(0.9);
    expect(zoneWeightsAt(46, 36.9).C).toBeGreaterThan(0.9); // SC4, by the Operating Room
    expect(zoneWeightsAt(26, 50.9).D).toBeGreaterThan(0.9); // SC2, by Medical Records
    for (const c of CORRIDORS) {
      for (let x = c.rect.x0; x < c.rect.x1; x += 1) {
        for (let y = c.rect.y0; y < c.rect.y1; y += 1) {
          const w = zoneWeightsAt(x, y);
          expect(ZONE_IDS.reduce((s, z) => s + w[z], 0), `${x}, ${y}`).toBeCloseTo(1, 6);
          if (c.zone && !CORRIDORS.some((o) => !o.zone && x >= o.rect.x0 && x < o.rect.x1 && y >= o.rect.y0 && y < o.rect.y1)) expect(w[c.zone], `${c.id} ${x}, ${y}`).toBe(1);
        }
      }
    }
  });

  it('the restricted wing is heard only from inside it', () => {
    for (const [x, y] of [[57.5, 27], [70, 19.5], [78.7, 19.9], [71.9, 55.5], [73, 54.1]] as const) expect(zoneWeightsAt(x, y).E, `${x}, ${y}`).toBe(0);
    for (const [x, y] of [[78.7, 20.1], [73, 53.9], [81, 31.5], [89, 40]] as const) expect(zoneWeightsAt(x, y).E, `${x}, ${y}`).toBe(1);
  });

  it('the compressors stand in the cold rooms', () => {
    expect(COMPRESSORS.map((c) => areaNameAtPlan(c.x, c.y))).toEqual(['Cold Storage', 'Morgue']);
  });

  it('floors match the materials, and corridors, rooms and the morgue each have their own echo', () => {
    expect(surfaceAt(60, 5)).toBe('tile');
    expect(surfaceAt(50, 55)).toBe('tile'); // SC12
    expect(surfaceAt(73, 40)).toBe('concrete'); // SC8, in the restricted wing
    expect(surfaceAt(18, 60)).toBe('concrete');
    expect(surfaceAt(85, 54)).toBe('concrete');
    expect(reverbAt(40, 18)).toMatchObject({ room: 0, cold: 0 });
    expect(reverbAt(18, 43)).toMatchObject({ corridor: 0, cold: 0 });
    expect(reverbAt(85, 54)).toMatchObject({ corridor: 0, room: 0 });
  });

  it('impulses are finite, end in silence, and ring longest in the corridor', () => {
    const length = Object.fromEntries(
      REVERB_IDS.map((id) => {
        const [l, r] = renderImpulse(id, 8000);
        for (const c of [l, r]) {
          expect(peakOf(c), id).toBeLessThanOrEqual(1);
          expect(Math.abs(c[c.length - 1] as number), id).toBeLessThan(1e-3);
        }
        return [id, l.length / 8000];
      }),
    );
    expect(length.corridor).toBeGreaterThan(length.cold as number);
    expect(length.cold).toBeGreaterThan((length.room as number) * 2);
  });

  it('far sounds come from a real place at the right distance', () => {
    const rng = createRng(5);
    for (const s of FAR_SOUNDS) {
      for (const [x, y] of [[60, 5], [6, 60], [48, 34], [92, 60]] as const) {
        const p = farPlace(x, y, s.near, s.far, rng.next());
        expect(areaNameAtPlan(p.x, p.y), `${p.x}, ${p.y}`).not.toBeNull();
        expect(Math.hypot(p.x - x, p.y - y), s.id).toBeGreaterThanOrEqual(s.near);
      }
    }
  });
});

describe('ZoneFade', () => {
  it('takes about three seconds from one zone to the next, with no jump', () => {
    const fade = new ZoneFade();
    const a = zoneWeightsAt(60, 5);
    const b = zoneWeightsAt(31, 25);
    for (let t = 0; t < 5; t += 0.05) fade.update(0.05, a);
    expect(fade.level('A')).toBeCloseTo(1, 5);
    let t = 0;
    while (fade.level('B') < 0.999 && t < 10) {
      fade.update(0.05, b);
      t += 0.05;
      expect(fade.level('A') ** 2 + fade.level('B') ** 2).toBeCloseTo(1, 5); // the loudness stays even
    }
    expect(t).toBeCloseTo(ZONE_FADE_SECONDS, 0);
    expect(ZONE_FADE_SECONDS).toBeGreaterThanOrEqual(2);
    expect(ZONE_FADE_SECONDS).toBeLessThanOrEqual(4);
  });
});

describe('QuietPlan', () => {
  it('spaces far sounds 20 to 60 seconds apart and sinks into silences of 5 to 8 seconds', () => {
    const rng = createRng(11);
    const plan = new QuietPlan(() => rng.next());
    const far: number[] = [];
    const down: number[] = [];
    const up: number[] = [];
    for (let i = 0; i < 36000; i++) {
      const t = i * 0.1;
      const r = plan.update(0.1, far.length > 0 && t - (far[far.length - 1] as number) < 7);
      if (r.far) far.push(t);
      if (r.fade) (r.fade.level === SILENCE_LEVEL ? down : up).push(t + (r.fade.level === SILENCE_LEVEL ? r.fade.seconds : 0));
    }
    expect(far.length).toBeGreaterThan(50);
    for (let i = 1; i < far.length; i++) {
      const gap = (far[i] as number) - (far[i - 1] as number);
      expect(gap).toBeGreaterThanOrEqual(FAR_GAP.min - 0.2);
      expect(gap).toBeLessThanOrEqual(FAR_GAP.max + 0.2);
    }
    expect(down.length).toBeGreaterThan(10);
    for (const [i, end] of up.entries()) {
      const start = down[i] as number;
      expect(end - start).toBeGreaterThanOrEqual(SILENCE_HOLD.min - 0.2);
      expect(end - start).toBeLessThanOrEqual(SILENCE_HOLD.max + 0.2);
      expect(far.some((f) => f > start && f < end)).toBe(false); // nothing breaks the silence
    }
  });

  it('never repeats a choice back to back', () => {
    const rng = createRng(3);
    const pick = new NoRepeat();
    let last = -1;
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const v = pick.next(FAR_SOUNDS.length, rng.next());
      expect(v).not.toBe(last);
      last = v;
      seen.add(v);
    }
    expect(seen.size).toBe(FAR_SOUNDS.length);
  });
});

describe('footsteps', () => {
  const count = (speed: number, seconds: number, dt = 1 / 60): number => {
    const clock = new StepClock();
    let n = 0;
    for (let i = 0; i < Math.round(seconds / dt); i++) if (clock.update(dt, speed)) n += 1;
    return n;
  };

  it('has at least four different sounds for each floor', () => {
    expect(STEP_VARIANTS).toBeGreaterThanOrEqual(4);
    for (const surface of ['tile', 'concrete'] as const) {
      const all = Array.from({ length: STEP_VARIANTS }, (_, i) => samples(stepSoundId(surface, i)));
      expect(new Set(all.map((x) => Array.from(x.slice(100, 140)).join())).size).toBe(STEP_VARIANTS);
    }
  });

  it('lands a foot twice in every turn of the Walk and Run clips, and never while standing', () => {
    expect(count(0, 5)).toBe(0);
    expect(count(3, 10)).toBe(20); // Walk: 1 s at 3 m/s
    expect(count(1.5, 10)).toBe(10); // half the speed, half the steps
    expect(count(5, 6)).toBe(20); // Run: 0.6 s at 5 m/s
  });

  it('lands the first foot a quarter of the way into the clip, at any frame rate', () => {
    for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
      const clock = new StepClock();
      let t = 0;
      do t += dt;
      while (!clock.update(dt, 3));
      expect(Math.abs(t - 0.25)).toBeLessThanOrEqual(dt + 1e-9);
    }
  });

  it('uses the same clip lengths and leg phases as the shipped character files', () => {
    const file = readFileSync(join(__dirname, '../../public/characters/01_the_wanderer.glb'));
    const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8')) as { animations: Array<{ name: string; samplers: Array<{ input: number }> }>; accessors: Array<{ max: number[] }> };
    const length = (name: string): number => json.accessors[json.animations.find((a) => a.name === name)?.samplers[0]?.input ?? -1]?.max[0] ?? 0;
    expect(length('Walk')).toBeCloseTo(1, 3);
    expect(length('Run')).toBeCloseTo(0.6, 3);
  });
});

describe('VoteListener', () => {
  it('hears a new vote and a changed vote, but not the clock, a player leaving, or a late join', () => {
    const v = new VoteListener();
    expect(v.heard({ roundId: 1, floor1: 1, floor2: 0 })).toBe(false); // joined late
    expect(v.heard({ roundId: 1, floor1: 1, floor2: 0 })).toBe(false); // only the timer moved
    expect(v.heard({ roundId: 1, floor1: 1, floor2: 1 })).toBe(true);
    expect(v.heard({ roundId: 1, floor1: 0, floor2: 2 })).toBe(true); // changed their mind
    expect(v.heard({ roundId: 1, floor1: 0, floor2: 1 })).toBe(false); // someone left
    expect(v.heard({ roundId: 2, floor1: 0, floor2: 0 })).toBe(false);
    expect(v.heard({ roundId: 2, floor1: 1, floor2: 0 })).toBe(true);
  });
});
