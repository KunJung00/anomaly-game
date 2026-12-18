import { describe, expect, it } from 'vitest';
import { EventScheduler, validateSnapshot } from '../../src/ambient/EventScheduler';
import { EventArbiter } from '../../src/ambient/EventArbiter';
import { AMBIENT_CONFIG as C } from '../../src/ambient/AmbientConfig';
import { getAmbientEvent } from '../../src/ambient/EventDatabase';
import { NO_HINTS } from '../../src/ambient/AmbientTypes';
import type { AmbientEvent, AmbientWorld } from '../../src/ambient/AmbientTypes';
import { playSession } from './ambientHelpers';

const world = (area: string | null, extra: Partial<AmbientWorld> = {}): AmbientWorld => ({
  exploring: true,
  players: [{ id: 'p1', areaId: area, decided: false }],
  hints: NO_HINTS,
  ...extra,
});

/** Tick once per second for `sec` seconds, return everything fired. */
function run(sch: EventScheduler, from: number, sec: number, w: AmbientWorld | ((t: number) => AmbientWorld)): { events: AmbientEvent[]; now: number } {
  const events: AmbientEvent[] = [];
  let now = from;
  for (let i = 0; i < sec; i++) {
    now += 1000;
    events.push(...sch.tick(now, typeof w === 'function' ? w(now) : w));
  }
  return { events, now };
}

describe('EventScheduler', () => {
  it('is quiet during the grace period and when off', () => {
    const s = new EventScheduler({ seed: 5, level: 'high', leadMs: 0 });
    s.startRound(1, 0);
    expect(run(s, 0, 4, world('B')).events).toEqual([]);
    const off = new EventScheduler({ seed: 5, level: 'off', leadMs: 0 });
    off.startRound(1, 0);
    expect(run(off, 0, 3000, world('B')).events).toEqual([]);
  });

  it('does not advance while paused or between rounds', () => {
    const s = new EventScheduler({ seed: 5, level: 'high', leadMs: 0 });
    expect(run(s, 0, 500, world('B')).events).toEqual([]);
    s.startRound(1, 0);
    expect(run(s, 0, 500, world('B', { exploring: false })).events).toEqual([]);
    expect(s.gameTimeMs).toBe(0);
  });

  it('stays quiet while anyone is at the Exit Gate or has decided', () => {
    const s = new EventScheduler({ seed: 7, level: 'high', leadMs: 0 });
    s.startRound(1, 0);
    expect(run(s, 0, 400, world('H')).events).toEqual([]);
    expect(run(s, 400000, 400, { exploring: true, players: [{ id: 'p1', areaId: 'B', decided: true }], hints: NO_HINTS }).events).toEqual([]);
    expect(run(s, 800000, 400, { exploring: true, players: [{ id: 'p1', areaId: 'B', decided: false }, { id: 'p2', areaId: 'H', decided: false }], hints: NO_HINTS }).events).toEqual([]);
  });

  it('is deterministic for the same seed and different for another', () => {
    const a = playSession(11, 'normal', 120).map((f) => `${f.round}:${f.event.eventId}:${f.event.areaId}:${f.event.seed}`);
    const b = playSession(11, 'normal', 120).map((f) => `${f.round}:${f.event.eventId}:${f.event.areaId}:${f.event.seed}`);
    const c = playSession(12, 'normal', 120).map((f) => `${f.round}:${f.event.eventId}:${f.event.areaId}:${f.event.seed}`);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('applies the lead time and gives each instance a unique id', () => {
    const s = new EventScheduler({ seed: 3, level: 'high', leadMs: C.mpLeadMs });
    s.startRound(1, 0);
    const { events } = run(s, 0, 600, world('B'));
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((e) => e.startInMs === C.mpLeadMs)).toBe(true);
    expect(new Set(events.map((e) => e.instanceId)).size).toBe(events.length);
  });

  it('respects cooldowns, per-round maximums, spacing and the no-repeat history', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const fired = playSession(seed, 'high', 240, 4);
      const byRound = new Map<number, typeof fired>();
      for (const f of fired) byRound.set(f.round, [...(byRound.get(f.round) ?? []), f]);
      for (const list of byRound.values()) {
        const counts = new Map<string, number>();
        for (const f of list) counts.set(f.event.eventId, (counts.get(f.event.eventId) ?? 0) + 1);
        for (const [id, n] of counts) expect(n).toBeLessThanOrEqual(getAmbientEvent(id)!.maxPerRound);
        for (let i = 1; i < list.length; i++) {
          expect(list[i].gameMs - list[i - 1].gameMs).toBeGreaterThanOrEqual(C.minGapMs);
          expect(list[i].event.eventId).not.toBe(list[i - 1].event.eventId);
        }
      }
    }
  });

  it('never starts anything in H, and never a ghost above the level cap', () => {
    const caps = { low: 1, normal: 2, high: 3 } as const;
    for (const level of ['low', 'normal', 'high'] as const) {
      for (let seed = 1; seed <= 40; seed++) {
        const fired = playSession(seed, level, 180, 3);
        expect(fired.every((f) => f.playerArea !== 'H' && f.event.areaId !== 'H')).toBe(true);
        for (let r = 1; r <= 3; r++) {
          const ghosts = fired.filter((f) => f.round === r && f.event.eventType === 'ghost').length;
          expect(ghosts).toBeLessThanOrEqual(caps[level]);
        }
      }
    }
  });

  it('location ghosts happen where the player is', () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (const f of playSession(seed, 'high', 240, 3)) {
        const def = getAmbientEvent(f.event.eventId)!;
        if (def.triggerType === 'location' || def.triggerType === 'condition') {
          if (!def.stationWide) expect(f.event.areaId).toBe(f.playerArea);
          expect(def.areas).toContain(f.playerArea);
          expect(f.event.triggerPlayerId).toBe('p1');
        }
        if (def.stationWide) expect(f.event.areaId).toBeNull();
      }
    }
  });

  it('keeps ghost spacing, and keeps ghosts at least 20 s from a jump scare', () => {
    const s = new EventScheduler({ seed: 21, level: 'high', leadMs: 0 });
    s.startRound(1, 0);
    // A scare happens every second: no ghost may start.
    let ghosts = 0;
    let now = 0;
    for (let i = 0; i < 1500; i++) {
      now += 1000;
      s.noteScare();
      ghosts += s.tick(now, world('B')).filter((e) => e.eventType === 'ghost').length;
    }
    expect(ghosts).toBe(0);
    // Without scares, ghosts appear but are at least ghostGapMs apart.
    const t = new EventScheduler({ seed: 21, level: 'high', leadMs: 0 });
    t.startRound(1, 0);
    const starts: number[] = [];
    now = 0;
    for (let i = 0; i < 3000; i++) {
      now += 1000;
      for (const e of t.tick(now, world(['B', 'D', 'A', 'C', 'E', 'F', 'G'][Math.floor(i / 20) % 7]))) if (e.eventType === 'ghost') starts.push(t.gameTimeMs);
    }
    expect(starts.length).toBeGreaterThan(0);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(C.ghostGapMs);
  });

  it('keeps look-alike events away from active anomalies', () => {
    const hints = { mirrorActive: true, platformFigureActive: true, electricalAreas: ['B', 'C'], benchMissing: true };
    const banned = new Set(['GE-06', 'GE-07', 'GE-04', 'GE-08', 'AE-04', 'NE-03', 'NE-10']);
    for (let seed = 1; seed <= 60; seed++) {
      for (const f of playSession(seed, 'high', 300, 3, hints)) {
        expect(banned.has(f.event.eventId)).toBe(false);
        if (f.event.eventId === 'AE-03') expect(['B', 'C']).not.toContain(f.event.areaId);
      }
    }
  });

  it('uses condition events only after their requirement', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const fired = playSession(seed, 'high', 300, 3);
      for (const f of fired) {
        const def = getAmbientEvent(f.event.eventId)!;
        if (!def.requires) continue;
        const prior = fired.filter((g) => g.round === f.round && g.event.eventId === def.requires!.eventId && g.gameMs <= f.gameMs);
        expect(prior.length).toBeGreaterThan(0);
        const p = prior[prior.length - 1];
        const endMs = p.gameMs + getAmbientEvent(p.event.eventId)!.durationMs;
        expect(f.gameMs - endMs).toBeLessThanOrEqual(def.requires.withinMs);
      }
    }
  });

  it('never shows more than two characters, or two ghosts, at once', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const fired = playSession(seed, 'high', 300, 3);
      for (const f of fired) {
        const live = fired.filter((g) => g.round === f.round && g.gameMs <= f.gameMs && g.gameMs + getAmbientEvent(g.event.eventId)!.durationMs > f.gameMs);
        expect(live.filter((g) => getAmbientEvent(g.event.eventId)!.characterId !== null).length).toBeLessThanOrEqual(C.maxVisibleCharacters);
        expect(live.filter((g) => g.event.eventType === 'ghost').length).toBeLessThanOrEqual(1);
      }
    }
  });

  it('returns the running instances when a round ends or restarts', () => {
    const s = new EventScheduler({ seed: 9, level: 'high', leadMs: 0 });
    s.startRound(1, 0);
    const { events, now } = run(s, 0, 300, world('B'));
    expect(events.length).toBeGreaterThan(0);
    // End while the last event is still running.
    const e = events[events.length - 1];
    void now;
    const running = s.running.map((r) => r.instanceId);
    const cancelled = s.endRound();
    expect(cancelled).toEqual(running);
    expect(s.running.length).toBe(0);
    expect(e.instanceId).toBeGreaterThan(0);
    expect(run(s, 300000, 100, world('B')).events).toEqual([]);
  });

  it('restores from a snapshot and continues exactly the same', () => {
    const a = new EventScheduler({ seed: 77, level: 'normal', leadMs: 0 });
    a.startRound(1, 0);
    const first = run(a, 0, 200, world('B'));
    const snap = JSON.parse(JSON.stringify(a.snapshot()));
    expect(validateSnapshot(snap)).toBe(true);
    const b = new EventScheduler({ seed: 1, level: 'normal', leadMs: 0 });
    expect(b.restore(snap, first.now)).toBe(true);
    // Align first tick (a restored scheduler sees dt = 0 on its first tick).
    a.tick(first.now + 1000, world('B'));
    b.tick(first.now + 1000, world('B'));
    const ra = run(a, first.now + 1000, 600, world('B')).events.map((e) => `${e.eventId}:${e.seed}:${e.areaId}`);
    const rb = run(b, first.now + 1000, 600, world('B')).events.map((e) => `${e.eventId}:${e.seed}:${e.areaId}`);
    expect(rb).toEqual(ra);
    expect(ra.length).toBeGreaterThan(0);
  });

  it('rejects broken snapshots', () => {
    const s = new EventScheduler({ seed: 1, level: 'normal', leadMs: 0 });
    expect(s.restore(null as never, 0)).toBe(false);
    expect(s.restore({ v: 2 } as never, 0)).toBe(false);
    expect(validateSnapshot({ ...new EventScheduler({ seed: 1, level: 'normal', leadMs: 0 }).snapshot(), history: [1] })).toBe(false);
  });
});

describe('EventArbiter', () => {
  const def = (id: string) => getAmbientEvent(id)!;
  it('blocks a ghost during an outage and a flicker during an outage', () => {
    const a = new EventArbiter();
    a.begin(def('AE-04'), 1, 0);
    expect(a.canStart(def('GE-01'), 1000)).toBe(false);
    expect(a.canStart(def('AE-03'), 1000)).toBe(false);
    a.expire(5000);
    expect(a.canStart(def('GE-01'), 5000)).toBe(true);
  });
  it('limits characters and does not run one character twice', () => {
    const a = new EventArbiter();
    a.begin(def('NE-01'), 1, 0);
    expect(a.canStart(def('NE-07'), 0)).toBe(false); // same NPC-01
    a.begin(def('NE-05'), 2, 0);
    expect(a.canStart(def('NE-06'), 0)).toBe(false); // 2 characters already
    expect(a.canStart(def('AE-05'), 0)).toBe(true); // atmosphere has no character
  });
  it('remembers recently ended events', () => {
    const a = new EventArbiter();
    a.begin(def('AE-02'), 1, 0);
    a.expire(9000);
    expect(a.isActiveOrRecent('AE-02', 9000, 20000)).toBe(true);
    expect(a.isActiveOrRecent('AE-02', 40000, 20000)).toBe(false);
  });
});

describe('rate simulation', () => {
  it('stays near one event per 60-120 s at Normal and scales with the level', () => {
    const report: string[] = [];
    const perRound: Record<string, number> = {};
    for (const level of ['low', 'normal', 'high'] as const) {
      for (const secs of [60, 120, 240]) {
        let events = 0;
        let ghosts = 0;
        let rounds = 0;
        for (let seed = 1; seed <= 150; seed++) {
          const f = playSession(seed, level, secs, 6);
          events += f.length;
          ghosts += f.filter((x) => x.event.eventType === 'ghost').length;
          rounds += 6;
        }
        perRound[`${level}${secs}`] = events / rounds;
        report.push(`${level} ${secs}s: events/round ${(events / rounds).toFixed(2)}, ghosts/round ${(ghosts / rounds).toFixed(2)}`);
      }
    }
    if (process.env.AMBIENT_REPORT) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      void import('node:fs').then((fs) => fs.writeFileSync(process.env.AMBIENT_REPORT!, report.join('\n') + '\n'));
    }
    expect(perRound.low120).toBeLessThan(perRound.normal120);
    expect(perRound.normal120).toBeLessThan(perRound.high120);
    // A few events in a two-minute round at Normal; not a stream of events.
    expect(perRound.normal120).toBeGreaterThan(0.6);
    expect(perRound.normal120).toBeLessThan(10);
    expect(perRound.high240).toBeLessThan(20);
  });
});
