import { describe, expect, it } from 'vitest';
import { AWAY_SECONDS, ENTER_SECONDS, SEEN_SECONDS, TriggerWatch, viewAngleTo } from '../../src/world/maps/abandoned-hospital/events/EventTrigger';
import type { EventObserver } from '../../src/world/maps/abandoned-hospital/events/EventTrigger';
import { EVENT_SOUNDS, RECORDED_ALIAS, renderEventSamples } from '../../src/world/maps/abandoned-hospital/events/EventSounds';
import { HOSPITAL_EVENTS } from '../../src/world/maps/abandoned-hospital/events/HospitalEventDefs';
import { RECORDED_SOUNDS } from '../../src/audio/RecordedSounds';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Look from (x, y) toward a point (bearing 0 = north). */
const lookingAt = (x: number, y: number, tx: number, ty: number): EventObserver => ({ x, y, bearing: Math.atan2(tx - x, ty - y) });
const lookingAway = (x: number, y: number, tx: number, ty: number): EventObserver => ({ x, y, bearing: Math.atan2(tx - x, ty - y) + Math.PI });

function run(w: TriggerWatch, seconds: number, o: EventObserver, space: string | null, dt = 1 / 30): boolean {
  let fired = false;
  for (let t = 0; t < seconds; t += dt) fired = w.update(dt, o, space) || fired;
  return fired;
}

describe('event triggers', () => {
  it('measures the view angle with bearing 0 = north', () => {
    expect(viewAngleTo({ x: 0, y: 0, bearing: 0 }, 0, 5)).toBeCloseTo(0);
    expect(viewAngleTo({ x: 0, y: 0, bearing: Math.PI / 2 }, 5, 0)).toBeCloseTo(0);
    expect(viewAngleTo({ x: 0, y: 0, bearing: 0 }, 0, -5)).toBeCloseTo(Math.PI);
  });

  it('lookAway: never while watched, only after being seen and then turned away from', () => {
    const w = new TriggerWatch({ kind: 'lookAway' }, 'AUTOPSY_ROOM', 73.5, 60);
    // turned away before ever looking: nothing
    expect(run(w, 3, lookingAway(73.5, 56, 73.5, 60), 'AUTOPSY_ROOM')).toBe(false);
    // looking at it, however long: nothing
    expect(run(w, 3, lookingAt(73.5, 56, 73.5, 60), 'AUTOPSY_ROOM')).toBe(false);
    expect(w.hasBeenSeen).toBe(true);
    // turned away a moment: not yet
    expect(run(w, AWAY_SECONDS * 0.5, lookingAway(73.5, 56, 73.5, 60), 'AUTOPSY_ROOM')).toBe(false);
    // looked back: the count starts again
    run(w, 0.2, lookingAt(73.5, 56, 73.5, 60), 'AUTOPSY_ROOM');
    expect(run(w, AWAY_SECONDS + 0.1, lookingAway(73.5, 56, 73.5, 60), 'AUTOPSY_ROOM')).toBe(true);
    expect(w.hasFired).toBe(true);
    // fires once
    expect(run(w, 2, lookingAway(73.5, 56, 73.5, 60), 'AUTOPSY_ROOM')).toBe(false);
  });

  it('lookAway: leaving the room counts as looking away', () => {
    const w = new TriggerWatch({ kind: 'lookAway' }, 'AUTOPSY_ROOM', 73.5, 60);
    run(w, SEEN_SECONDS + 0.1, lookingAt(73.5, 56, 73.5, 60), 'AUTOPSY_ROOM');
    expect(run(w, AWAY_SECONDS + 0.1, lookingAt(73.5, 52, 73.5, 60), 'SC2')).toBe(true);
  });

  it('near: only inside the same room and within the radius', () => {
    const w = new TriggerWatch({ kind: 'near', radius: 2.6 }, 'MORGUE', 64.42, 64.6);
    expect(run(w, 1, lookingAt(64.4, 60, 64.42, 64.6), 'MORGUE')).toBe(false);
    expect(run(w, 1, lookingAt(64.4, 64, 64.42, 64.6), 'AUTOPSY_ROOM')).toBe(false); // not the right room
    expect(run(w, 0.05, lookingAway(64.4, 62.5, 64.42, 64.6), 'MORGUE')).toBe(true);
  });

  it('enter: after a short moment inside the room', () => {
    const w = new TriggerWatch({ kind: 'enter' }, 'PATIENT_ROOM_02', 68.8, 21);
    expect(run(w, ENTER_SECONDS * 0.5, lookingAt(64.5, 19, 68.8, 21), 'PATIENT_ROOM_02')).toBe(false);
    expect(run(w, 0.5, lookingAt(64.5, 17, 68.8, 21), 'MC1')).toBe(false); // stepped out again: count restarts
    expect(run(w, ENTER_SECONDS + 0.1, lookingAt(64.5, 19, 68.8, 21), 'PATIENT_ROOM_02')).toBe(true);
  });

  it('behind: only with the object behind the player', () => {
    const w = new TriggerWatch({ kind: 'behind', radius: 8 }, 'PATIENT_WARD_B', 43, 25);
    expect(run(w, 2, lookingAt(39, 25, 43, 25), 'PATIENT_WARD_B')).toBe(false);
    expect(run(w, 1, lookingAway(39, 25, 43, 25), 'PATIENT_WARD_B')).toBe(true);
  });

  it('ahead: looking toward it from a distance, not from too close', () => {
    const w = new TriggerWatch({ kind: 'ahead', radius: 11, minRadius: 3.5 }, 'MC1', 39, 16);
    expect(run(w, 1, lookingAt(37, 16, 39, 16), 'MC1')).toBe(false); // 2 m: too close
    expect(run(w, 1, lookingAway(30, 16, 39, 16), 'MC1')).toBe(false);
    expect(run(w, 0.05, lookingAt(30, 16, 39, 16), 'MC1')).toBe(true);
  });

  it('reset re-arms a watch', () => {
    const w = new TriggerWatch({ kind: 'near', radius: 3 }, 'MORGUE', 65, 64);
    expect(run(w, 0.05, lookingAt(65, 62, 65, 64), 'MORGUE')).toBe(true);
    w.reset();
    expect(w.hasFired).toBe(false);
    expect(run(w, 0.05, lookingAt(65, 62, 65, 64), 'MORGUE')).toBe(true);
  });
});

describe('event sounds', () => {
  it('renders every sound: right length, finite, peak 1, silent at the end', () => {
    for (const s of EVENT_SOUNDS) {
      const samples = renderEventSamples(s.id, 8000);
      expect(samples.length, s.id).toBe(Math.round(s.duration * 8000));
      let peak = 0;
      for (const v of samples) {
        expect(Number.isFinite(v), s.id).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak, s.id).toBeCloseTo(1, 5);
      expect(Math.abs(samples[samples.length - 1]!), s.id).toBeLessThan(0.05);
    }
  });

  it('every sound an event prop plays exists, and the recorded aliases point at real files', () => {
    const ids = new Set(EVENT_SOUNDS.map((s) => s.id));
    const dir = join(__dirname, '../../src/world/maps/abandoned-hospital/events');
    for (const f of readdirSync(dir).filter((x) => x.startsWith('EventProps'))) {
      for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/sound\('(HEV_[A-Z]+)'/g)) expect(ids.has(m[1]!), `${f}: ${m[1]}`).toBe(true);
    }
    for (const alias of Object.values(RECORDED_ALIAS)) expect(RECORDED_SOUNDS.some((r) => r.id === alias), alias).toBe(true);
  });

  it('ghosts never play an event sound', () => {
    const dir = join(__dirname, '../../src/hospital/ghosts');
    for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f), 'utf8'), f).not.toMatch(/HEV_/);
  });
});

describe('event list', () => {
  it('has one event prop for every event', () => {
    const source = readFileSync(join(__dirname, '../../src/world/maps/abandoned-hospital/events/HospitalEvents.ts'), 'utf8');
    for (const e of HOSPITAL_EVENTS) expect(source, e.id).toMatch(new RegExp(`${e.id}: \\w+`));
  });
});
