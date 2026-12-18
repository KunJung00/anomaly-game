import { describe, expect, it } from 'vitest';
import { AMBIENT_SOUNDS, renderAmbientSamples } from '../../src/ambient/AmbientSounds';
import { atmospherePlan, sampleLight, OUTAGE_FLOOR_REDUCED } from '../../src/ambient/AtmospherePlan';
import { AtmosphereManager } from '../../src/ambient/AtmosphereManager';
import { AmbientDirector } from '../../src/ambient/AmbientDirector';
import { AMBIENT_EVENTS } from '../../src/ambient/EventDatabase';
import { NO_HINTS } from '../../src/ambient/AmbientTypes';
import type { AmbientEvent } from '../../src/ambient/AmbientTypes';
import { analysePlan, REDUCED_LIMITS } from '../../src/jumpscare/ScareProfiles';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../src/ui/Settings';
import { StationLighting } from '../../src/world/maps/abandoned-station/StationLighting';

const SR = 22050;

describe('ambient sounds', () => {
  it('renders every sound: finite, peak 1, soft start, silent end, not silent', () => {
    for (const def of AMBIENT_SOUNDS) {
      const x = renderAmbientSamples(def.id, SR);
      expect(x.length).toBe(Math.round(def.duration * SR));
      let peak = 0;
      for (const v of x) {
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak).toBeCloseTo(1, 3);
      // soft start: nothing loud in the first 20 ms
      expect(Math.max(...Array.from(x.slice(0, Math.round(0.02 * SR))).map(Math.abs))).toBeLessThan(0.6);
      expect(Math.abs(x[x.length - 1] as number)).toBeLessThan(0.01);
      // has energy
      const rms = Math.sqrt(Array.from(x).reduce((s, v) => s + v * v, 0) / x.length);
      expect(rms).toBeGreaterThan(0.02);
    }
  });
  it('is deterministic and uses ids that do not clash with anomaly sounds', () => {
    expect(Array.from(renderAmbientSamples('AMB05', SR).slice(0, 2000))).toEqual(Array.from(renderAmbientSamples('AMB05', SR).slice(0, 2000)));
    expect(AMBIENT_SOUNDS.every((d) => /^AMB(0[1-9]|1[0-3])$/.test(d.id))).toBe(true);
    expect(() => renderAmbientSamples('SND003', SR)).toThrow();
  });
});

describe('atmosphere plans', () => {
  it('has a plan for every atmosphere event and a sound that exists', () => {
    for (const e of AMBIENT_EVENTS.filter((x) => x.eventType === 'atmosphere')) {
      for (const profile of ['full', 'reduced'] as const) {
        const plan = atmospherePlan(e.eventId, profile)!;
        expect(plan).not.toBeNull();
        expect(AMBIENT_SOUNDS.some((s) => s.id === plan.sound.soundId)).toBe(true);
        if (plan.light) {
          expect(plan.light[0]![1]).toBe(1);
          expect(plan.light[plan.light.length - 1]![1]).toBe(1);
          expect(plan.light[plan.light.length - 1]![0]).toBeLessThanOrEqual(e.durationMs);
        }
      }
    }
    expect(atmospherePlan('GE-01', 'full')).toBeNull();
  });

  it('reduced light plans respect the reduce-flashing limits (R1-R3), full plans stay under 3 cycles a second', () => {
    for (const id of ['AE-03', 'AE-04']) {
      const analyse = (profile: 'full' | 'reduced') => {
        const keys = atmospherePlan(id, profile)!.light!;
        return analysePlan({ durationMs: 4000, impactMs: 0, soundAtMs: 0, tracks: [{ kind: 'lightScale', frames: keys.map(([t, v]) => ({ t, v })) }], duck: null, placement: 'none', approachMetres: 0 });
      };
      const r = analyse('reduced');
      expect(r.minRampMs).toBeGreaterThanOrEqual(REDUCED_LIMITS.minRampMs);
      expect(r.maxDarkening).toBeLessThanOrEqual(REDUCED_LIMITS.maxDarkening);
      expect(r.cycles).toBeLessThanOrEqual(REDUCED_LIMITS.maxCycles);
      expect(r.brightens).toBe(false);
      const f = analyse('full');
      expect(f.cycles).toBeLessThanOrEqual(3);
      expect(f.brightens).toBe(false);
    }
    expect(OUTAGE_FLOOR_REDUCED).toBeGreaterThanOrEqual(1 - REDUCED_LIMITS.maxDarkening);
  });

  it('samples light linearly', () => {
    const keys = [[0, 1], [100, 0], [200, 1]] as const;
    expect(sampleLight(keys, -5)).toBe(1);
    expect(sampleLight(keys, 50)).toBeCloseTo(0.5);
    expect(sampleLight(keys, 150)).toBeCloseTo(0.5);
    expect(sampleLight(keys, 999)).toBe(1);
  });
});

function makeManager() {
  const log: string[] = [];
  const scales = new Map<string, number>();
  const manager = new AtmosphereManager({
    lighting: {
      setAmbientScale: (a, s) => void scales.set(a, s),
      resetAmbientScales: () => {
        log.push('reset');
        scales.clear();
      },
    },
    audio: { effectsBus: () => null },
    pose: () => ({ x: 0, y: 0, z: 0 }),
    areaCenter: () => ({ x: 0, z: 0 }),
  });
  return { manager, scales, log };
}
const ev = (eventId: string, areaId: string | null, durationMs: number, type: AmbientEvent['eventType'] = 'atmosphere'): AmbientEvent => ({
  instanceId: 1, roundId: 1, eventId, eventType: type, areaId, triggerPlayerId: null, seed: 5, startInMs: 0, durationMs,
});

describe('AtmosphereManager', () => {
  it('ignores events it does not handle', () => {
    const { manager } = makeManager();
    expect(manager.start(ev('GE-01', 'A', 6000, 'ghost'), 'full')).toBe(false);
    expect(manager.active).toBe(false);
  });

  it('dims one area for a flicker and restores it afterwards', () => {
    const { manager, scales } = makeManager();
    expect(manager.start(ev('AE-03', 'C', 3000), 'full')).toBe(true);
    let min = 1;
    for (let i = 0; i < 70; i++) {
      manager.update(50);
      min = Math.min(min, scales.get('C') ?? 1);
    }
    expect(min).toBeLessThan(0.5);
    expect(manager.active).toBe(false);
    manager.update(50);
    expect(scales.get('C')).toBe(1);
    expect(scales.has('B')).toBe(false);
  });

  it('an outage dims the whole station but never to black, and the reduced profile is gentler', () => {
    for (const [profile, floor] of [['full', 0.12], ['reduced', 0.55]] as const) {
      const { manager, scales } = makeManager();
      manager.start(ev('AE-04', null, 4000), profile);
      let min = 1;
      for (let i = 0; i < 80; i++) {
        manager.update(50);
        for (const a of 'ABCDEFG') min = Math.min(min, scales.get(a) ?? 1);
      }
      expect(min).toBeGreaterThanOrEqual(floor - 1e-9);
      expect(min).toBeLessThan(floor + 0.05);
      expect(scales.has('H')).toBe(false);
    }
  });

  it('cancel gives the lights back at once', () => {
    const { manager, scales, log } = makeManager();
    manager.start(ev('AE-04', null, 4000), 'full');
    manager.update(1000);
    expect(scales.size).toBeGreaterThan(0);
    manager.cancel(0);
    expect(manager.active).toBe(false);
    expect(log).toContain('reset');
    expect(scales.size).toBe(0);
  });
});

describe('StationLighting ambient layer', () => {
  it('multiplies with the scare layer and returns to normal', () => {
    const lighting = new StationLighting();
    const area = (lighting as unknown as { areas: Array<{ def: { areaId: string; flicker?: unknown; pulse?: unknown }; lights: Array<{ intensity: number }>; baseIntensity: number[] }> }).areas.find((a) => !a.def.flicker && !a.def.pulse)!;
    const id = area.def.areaId;
    const base = area.baseIntensity[0]!;
    lighting.update(1);
    expect(area.lights[0]!.intensity).toBeCloseTo(base);
    lighting.setAreaScale(id, 0.5);
    lighting.setAmbientScale(id, 0.5);
    lighting.update(2);
    expect(area.lights[0]!.intensity).toBeCloseTo(base * 0.25);
    lighting.resetAmbientScales();
    lighting.update(3);
    expect(area.lights[0]!.intensity).toBeCloseTo(base * 0.5);
    lighting.resetAreaScales();
    lighting.update(4);
    expect(area.lights[0]!.intensity).toBeCloseTo(base);
    lighting.dispose();
  });
});

describe('AmbientDirector', () => {
  function make(level: 'off' | 'low' | 'normal' | 'high', flashing: 'auto' | 'on' | 'off' = 'off') {
    const started: Array<{ id: string; profile: string }> = [];
    let active = false;
    const cancels: number[] = [];
    const director = new AmbientDirector({
      atmosphere: {
        start: (e, profile) => {
          started.push({ id: e.eventId, profile });
          active = true;
          return true;
        },
        update: () => undefined,
        cancel: (f) => {
          cancels.push(f ?? 0);
          active = false;
        },
        get active() {
          return active;
        },
      },
      settings: () => ({ ambientEvents: level, reduceFlashing: flashing }),
      prefersReducedMotion: () => false,
      audioRunning: () => true,
      hidden: () => false,
      makeSeed: () => 4242,
      hints: () => NO_HINTS,
      types: ['atmosphere'],
    });
    return { director, started, cancels };
  }
  const play = (d: AmbientDirector, seconds: number, round = 1, exploring = true) => {
    for (let i = 0; i < seconds * 10; i++) d.updateSingle(0.1, { exploring, roundNumber: round, areaId: 'B' });
  };

  it('shows only atmosphere events, and nothing when off', () => {
    const on = make('high');
    play(on.director, 600);
    expect(on.started.length).toBeGreaterThan(2);
    expect(on.started.every((s) => s.id.startsWith('AE-'))).toBe(true);
    const off = make('off');
    play(off.director, 600);
    expect(off.started.length).toBe(0);
  });

  it('uses the reduced profile for Reduce Flashing on (and auto when the browser cannot say)', () => {
    const a = make('high', 'on');
    play(a.director, 600);
    expect(a.started.every((s) => s.profile === 'reduced')).toBe(true);
    const b = make('high', 'off');
    play(b.director, 600);
    expect(b.started.every((s) => s.profile === 'full')).toBe(true);
  });

  it('stays quiet outside exploring, and cancels when the round ends or the session resets', () => {
    const a = make('high');
    play(a.director, 600, 1, false);
    expect(a.started.length).toBe(0);
    play(a.director, 100);
    play(a.director, 5, 1, false);
    expect(a.cancels.length).toBeGreaterThan(0);
    const before = a.cancels.length;
    a.director.resetSession();
    expect(a.cancels.length).toBe(before + 1);
  });

  it('is deterministic for the same seed', () => {
    const a = make('normal');
    const b = make('normal');
    play(a.director, 900);
    play(b.director, 900);
    expect(a.started).toEqual(b.started);
  });
});

describe('ambient setting', () => {
  it('defaults to normal and sanitizes bad values', () => {
    expect(DEFAULT_SETTINGS.ambientEvents).toBe('normal');
    expect(sanitizeSettings({ ambientEvents: 'high' }).ambientEvents).toBe('high');
    expect(sanitizeSettings({ ambientEvents: 'loud' }).ambientEvents).toBe('normal');
    expect(sanitizeSettings(null).ambientEvents).toBe('normal');
  });
});
