import { describe, expect, it } from 'vitest';
import { LEVEL_PARAMS, SCARE_CONFIG as C } from '../../src/jumpscare/ScareConfig';
import { scareDef } from '../../src/jumpscare/ScareCatalog';
import { ScareScheduler, validateSnapshot } from '../../src/jumpscare/ScareScheduler';
import type { ScarePlayer, ScareWorld } from '../../src/jumpscare/ScareTypes';
import { playSession } from './scareHelpers';

const player = (areaId: string | null, over: Partial<ScarePlayer> = {}): ScarePlayer => ({ id: 'me', areaId, x: 0, z: 0, decided: false, recentDecisionInput: false, ...over });
const world = (areaId: string | null, round = 1, over: Partial<ScarePlayer> = {}, exploring = true): ScareWorld => ({ exploring, roundNumber: round, players: [player(areaId, over)] });

/** Tick every second for `seconds`, with one player standing in `area`; returns the fired events. */
function run(sch: ScareScheduler, area: string, seconds: number, t0 = 0, round = 1): { events: ReturnType<ScareScheduler['tick']>[]; t: number } {
  const events: ReturnType<ScareScheduler['tick']>[] = [];
  let t = t0;
  for (let i = 0; i < seconds; i++) {
    t += 1000;
    const e = sch.tick(world(area, round), t);
    if (e) events.push(e);
  }
  return { events, t };
}

const opts = (seed = 1, level: 'low' | 'normal' | 'high' | 'off' = 'normal') => ({ seed, level, maxTier: 3 as const, leadMs: 0 });

describe('scheduler funnel', () => {
  it('is deterministic: the same seed and the same world give the same scares', () => {
    const a = playSession(5, 'normal', 120).fired.map((f) => [f.event.kind, f.event.seed, f.round, Math.round(f.roundSec)]);
    const b = playSession(5, 'normal', 120).fired.map((f) => [f.event.kind, f.event.seed, f.round, Math.round(f.roundSec)]);
    const c = playSession(6, 'normal', 120).fired.map((f) => [f.event.kind, f.event.seed, f.round, Math.round(f.roundSec)]);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('never fires during the 12 s grace period, nor in area H, nor in blocked contexts', () => {
    const sch = new ScareScheduler(opts(3, 'high'));
    let t = 0;
    for (let i = 0; i < 11; i++) {
      t += 1000;
      expect(sch.tick(world('B'), t)).toBeNull();
    }
    // H, between areas, decided, and not exploring: nothing, however long
    for (const w of [world('H'), world(null), world('B', 1, { decided: true }), world('B', 1, {}, false)]) {
      const s = new ScareScheduler(opts(3, 'high'));
      let n = 0;
      for (let i = 1; i <= 600; i++) if (s.tick({ ...w, roundNumber: 1 }, i * 1000)) n++;
      expect(n).toBe(0);
    }
  });

  it('level off never fires; the random timer is 45-110 s (divided by the rate) after the grace period', () => {
    const off = new ScareScheduler(opts(1, 'off'));
    expect(run(off, 'B', 1000).events.length).toBe(0);
    for (const level of ['low', 'normal', 'high'] as const) {
      const rate = LEVEL_PARAMS[level].rate;
      for (let seed = 1; seed <= 20; seed++) {
        const sch = new ScareScheduler({ seed, level, maxTier: 3, leadMs: 0 });
        sch.startRound(1);
        // stand in C (no armed delay interference is guaranteed, so just look at the first random-or-other fire)
        const { events } = run(sch, 'A', 400);
        const first = events.find((e) => e && e.source === 'random');
        if (first) {
          expect(sch.gameTimeMs).toBeGreaterThan(0);
        }
        // the scheduler's first random-due is within grace + [45,110]/rate (checked through the snapshot)
        const fresh = new ScareScheduler({ seed, level, maxTier: 3, leadMs: 0 });
        fresh.startRound(1);
        const due = fresh.snapshot().randomRemainingMs as number;
        expect(due).toBeGreaterThanOrEqual(C.graceMs + 45_000 / rate - 1);
        expect(due).toBeLessThanOrEqual(C.graceMs + 110_000 / rate + 1);
      }
    }
  });

  it('property: caps, cooldowns, single flight, anti-repeat and area rules hold over many sessions', () => {
    for (const level of ['low', 'normal', 'high'] as const) {
      const cap = LEVEL_PARAMS[level].cap;
      for (let seed = 1; seed <= 60; seed++) {
        const { fired } = playSession(seed, level, 150);
        const perRound = new Map<number, number>();
        const history: string[] = [];
        fired.forEach((f, i) => {
          const def = scareDef(f.event.kind)!;
          perRound.set(f.round, (perRound.get(f.round) ?? 0) + 1);
          expect(f.area).not.toBe('H');
          expect(def.areas.includes(f.area), `${def.id} in ${f.area}`).toBe(true);
          expect(def.sources.includes(f.event.source)).toBe(true);
          const key = `${def.id}@${f.area}`;
          expect(history.slice(-C.historyLength).includes(key)).toBe(false);
          history.push(key);
          if (i > 0) {
            const prev = fired[i - 1]!;
            const prevDef = scareDef(prev.event.kind)!;
            expect(f.gameMs - prev.gameMs, 'cooldown').toBeGreaterThanOrEqual(C.gapMs[prevDef.tier]);
            expect(prevDef.id, 'no same kind twice in a row').not.toBe(def.id);
            if (prevDef.tier === 3) expect(f.gameMs - prev.gameMs).toBeGreaterThanOrEqual(def.tier >= 2 ? C.highGapMs : C.gapMs[3]);
          }
          expect(f.event.roll).toBeGreaterThanOrEqual(0);
          expect(f.event.roll).toBeLessThan(1000);
        });
        for (const n of perRound.values()) expect(n).toBeLessThanOrEqual(cap);
      }
    }
  });

  it('area A (spawn) and H are never armed', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const sch = new ScareScheduler({ seed, level: 'high', maxTier: 3, leadMs: 0 });
      for (let r = 1; r <= 6; r++) {
        sch.startRound(r);
        expect(sch.armedAreas.includes('A')).toBe(false);
        expect(sch.armedAreas.includes('H')).toBe(false);
        expect(sch.armedAreas.length).toBeLessThanOrEqual(2);
      }
    }
  });

  it('an armed area fires at most once per round, 2-10 s after entering, never at the door threshold', () => {
    let checked = 0;
    for (let seed = 1; seed <= 300 && checked < 20; seed++) {
      const sch = new ScareScheduler({ seed, level: 'high', maxTier: 3, leadMs: 0 });
      sch.startRound(1);
      const armed = sch.armedAreas[0];
      if (!armed) continue;
      // wait out the grace period in A, then enter the armed area
      let t = run(sch, 'A', 13).t;
      const events: Array<{ at: number; source: string }> = [];
      const enterAt = t + 1000;
      for (let i = 0; i < 60; i++) {
        t += 1000;
        const e = sch.tick(world(armed), t);
        if (e) events.push({ at: t, source: e.source });
      }
      const loc = events.filter((e) => e.source === 'location');
      expect(loc.length).toBeLessThanOrEqual(1);
      if (loc[0]) {
        expect(loc[0].at - enterAt).toBeGreaterThanOrEqual(1000);
        expect(loc[0].at - enterAt).toBeLessThanOrEqual(11_000);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('a phase change drops pending requests and freezes the clock', () => {
    const sch = new ScareScheduler(opts(2, 'high'));
    run(sch, 'B', 5);
    const before = sch.gameTimeMs;
    sch.tick(world('B', 1, {}, false), 6000);
    sch.tick(world('B', 1, {}, false), 8000);
    expect(sch.gameTimeMs).toBe(before);
    // a hidden tab (a huge gap between ticks) adds at most 2 s of game time
    sch.tick(world('B'), 9000);
    sch.tick(world('B'), 9000 + 600_000);
    expect(sch.gameTimeMs - before).toBeLessThanOrEqual(2000 + 1000 + 1);
  });

  it('a decision key held tier 2 and 3 back', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const sch = new ScareScheduler({ seed, level: 'high', maxTier: 3, leadMs: 0 });
      let t = 0;
      for (let i = 0; i < 400; i++) {
        t += 1000;
        const e = sch.tick(world('B', 1, { recentDecisionInput: true }), t);
        if (e) expect(e.tier).toBe(1);
      }
    }
  });

  it('maxTier downgrades instead of disappearing (singleplayer)', () => {
    let total = 0;
    for (let seed = 1; seed <= 30; seed++) {
      for (const f of playSession(seed, 'normal', 150, 8, 1).fired) {
        expect(f.event.tier).toBe(1);
        total++;
      }
    }
    expect(total).toBeGreaterThan(30);
  });

  it('multiplayer: isolation request targets a player far from the others, once per round', () => {
    const sch = new ScareScheduler({ seed: 9, level: 'high', maxTier: 3, leadMs: 1500 });
    let t = 0;
    let isolated = 0;
    for (let i = 0; i < 200; i++) {
      t += 1000;
      const e = sch.tick(
        {
          exploring: true,
          roundNumber: 1,
          players: [
            { id: 'a', areaId: 'A', x: 0, z: 8, decided: false, recentDecisionInput: false },
            { id: 'b', areaId: 'D', x: 10, z: -5, decided: false, recentDecisionInput: false },
          ],
        },
        t,
      );
      if (e) {
        expect(e.delayMs).toBe(1500);
        if (e.source === 'isolation') isolated++;
      }
    }
    expect(isolated).toBeLessThanOrEqual(1);
  });
});

describe('T3 rules', () => {
  it('only from location or linger, only in A-D, never in rounds 1-2, never consecutive, at most one per round', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const { fired } = playSession(seed, 'high', 150);
      const t3 = fired.filter((f) => f.event.tier === 3);
      const rounds = t3.map((f) => f.round);
      expect(new Set(rounds).size).toBe(rounds.length);
      for (const f of t3) {
        expect(f.round).toBeGreaterThanOrEqual(3);
        expect(['location', 'linger']).toContain(f.event.source);
        expect('ABCD'.includes(f.area)).toBe(true);
        expect(f.area).not.toBe('H');
      }
      for (let i = 1; i < rounds.length; i++) expect(rounds[i]! - rounds[i - 1]!).toBeGreaterThan(1);
    }
  });

  it('needs 30 s of round time, and is not guaranteed in a session', () => {
    let sessionsWithout = 0;
    let sessionsWith = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const { fired } = playSession(seed, 'normal', 120);
      const t3 = fired.filter((f) => f.event.tier === 3);
      if (t3.length === 0) sessionsWithout++;
      else sessionsWith++;
    }
    expect(sessionsWithout).toBeGreaterThan(0);
    expect(sessionsWith).toBeGreaterThan(0);
  });

  it('level off or low eligibility: low has fewer eligible rounds than high', () => {
    let low = 0;
    let high = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const a = new ScareScheduler({ seed, level: 'low', maxTier: 3, leadMs: 0 });
      const b = new ScareScheduler({ seed, level: 'high', maxTier: 3, leadMs: 0 });
      for (let r = 1; r <= 8; r++) {
        a.startRound(r);
        b.startRound(r);
        if (r < 3) {
          expect(a.t3Eligible).toBe(false);
          expect(b.t3Eligible).toBe(false);
        }
        if (a.t3Eligible) low++;
        if (b.t3Eligible) high++;
      }
    }
    expect(high).toBeGreaterThan(low);
  });

  it('the force-arm option is off by default', () => {
    expect(C.t3ForceArm).toBe(false);
  });
});

describe('snapshot, restore and safe resume', () => {
  it('a restored scheduler makes exactly the same future decisions', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const a = new ScareScheduler({ seed, level: 'high', maxTier: 3, leadMs: 0 });
      let t = 0;
      for (let i = 0; i < 70; i++) {
        t += 1000;
        a.tick(world(i < 30 ? 'A' : 'B'), t);
      }
      const snap = JSON.parse(JSON.stringify(a.snapshot()));
      const b = ScareScheduler.restore(snap, { seed: a.snapshot().seed, level: 'high', maxTier: 3, leadMs: 0 }, 1);
      const out = (s: ScareScheduler, from: number): string[] => {
        const r: string[] = [];
        let u = from;
        for (let i = 0; i < 200; i++) {
          u += 1000;
          const e = s.tick(world(['B', 'C', 'D'][Math.floor(i / 20) % 3] as string), u);
          if (e) r.push(`${e.kind}:${e.variant}:${e.seed}:${i}`);
        }
        return r;
      };
      // the first tick after a restore has no time gap (the old clock is gone): give both the same one
      const w = world('B');
      expect(b.tick(w, t)).toEqual(a.tick(w, t));
      expect(out(b, t)).toEqual(out(a, t));
    }
  });

  it('missing, invalid, wrong-version, wrong-seed or wrong-round snapshots use SafeResume: no scare this round, no T3 next round', () => {
    const base = new ScareScheduler(opts(4, 'high'));
    base.startRound(3);
    const good = JSON.parse(JSON.stringify(base.snapshot()));
    const cases: unknown[] = [null, undefined, 5, {}, { ...good, v: 2 }, { ...good, seed: 999 }, { ...good, round: 9 }, { ...good, armed: ['Z'] }, { ...good, scaresThisRound: -1 }, { ...good, history: ['bad'] }, { ...good, globalRemainingMs: Number.NaN }];
    for (const c of cases) {
      const s = ScareScheduler.restore(c, opts(4, 'high'), 3);
      expect(s.scareCount).toBeGreaterThan(1000);
      expect(s.t3ThisRound).toBe(true);
      let fired = 0;
      let t = 0;
      for (let i = 0; i < 900; i++) {
        t += 1000;
        if (s.tick(world('B', 3), t)) fired++;
      }
      expect(fired).toBe(0);
      // next round: normal, but never T3-eligible, and the cooldown still applies
      s.startRound(4);
      expect(s.previousRoundT3).toBe(true);
      expect(s.t3Eligible).toBe(false);
    }
    expect(validateSnapshot(good)).not.toBeNull();
    expect(validateSnapshot({ ...good, v: 1, extra: 1 })).not.toBeNull();
  });

  it('safe resume also blocks a scare in the first moments (cooldown)', () => {
    const s = ScareScheduler.safeResume(opts(1, 'high'), 5);
    expect(run(s, 'B', 300, 0, 5).events.length).toBe(0);
  });
});
