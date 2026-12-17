import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVEL_PARAMS, MP_PRESENT_CHANCE } from '../../src/jumpscare/ScareConfig';
import type { ScareLevel, ScareTier } from '../../src/jumpscare/ScareTypes';
import { playSession } from './scareHelpers';

const N = 400;
const ROUNDS = 8;

interface Stats {
  perRound: number;
  t3PerSession: number;
  sessionsWithoutT3: number;
  maxInRound: number;
  roundsWithNone: number;
}

const cache = new Map<string, ReturnType<typeof playSession>>();
function session(seed: number, level: ScareLevel, secs: number, max: ScareTier): ReturnType<typeof playSession> {
  const key = `${seed}:${level}:${secs}:${max}`;
  let r = cache.get(key);
  if (!r) {
    r = playSession(seed, level, secs, ROUNDS, max);
    cache.set(key, r);
  }
  return r;
}

function stats(level: ScareLevel, roundSeconds: number, opts: { mp?: boolean; clientMax?: ScareTier; spMax?: ScareTier } = {}): Stats {
  let scares = 0;
  let t3 = 0;
  let noT3 = 0;
  let maxRound = 0;
  let none = 0;
  for (let seed = 1; seed <= N; seed++) {
    const { fired } = opts.mp ? session(seed, 'high', roundSeconds, 3) : session(seed, level, roundSeconds, opts.spMax ?? 3);
    const perRound = new Map<number, number>();
    let sessionT3 = 0;
    for (const f of fired) {
      if (opts.mp) {
        const chance = MP_PRESENT_CHANCE[level];
        if (f.event.tier > (opts.clientMax ?? 3)) continue;
        if (f.event.roll / 1000 >= (f.event.tier === 3 ? chance.t3 : chance.low)) continue;
        if ((perRound.get(f.round) ?? 0) >= LEVEL_PARAMS[level].cap) continue;
      }
      perRound.set(f.round, (perRound.get(f.round) ?? 0) + 1);
      scares++;
      if (f.event.tier === 3) sessionT3++;
    }
    t3 += sessionT3;
    if (sessionT3 === 0) noT3++;
    none += ROUNDS - perRound.size;
    for (const v of perRound.values()) maxRound = Math.max(maxRound, v);
  }
  return { perRound: scares / (N * ROUNDS), t3PerSession: t3 / N, sessionsWithoutT3: noT3 / N, maxInRound: maxRound, roundsWithNone: none / (N * ROUNDS) };
}

describe('rates (the real scheduler with a simple player model; round length is an assumption)', () => {
  const sp = { low: stats('low', 120), normal: stats('normal', 120), high: stats('high', 120) };
  if (process.env.SCARE_REPORT) {
    const rows: Record<string, unknown> = {};
    for (const secs of [60, 120, 240]) {
      for (const level of ['low', 'normal', 'high'] as const) {
        rows[`SP ${secs}s ${level}`] = stats(level, secs);
        rows[`MP ${secs}s ${level}`] = stats(level, secs, { mp: true });
      }
    }
    rows['SP 120s normal subtle'] = stats('normal', 120, { spMax: 1 });
    rows['MP 120s normal standard'] = stats('normal', 120, { mp: true, clientMax: 2 });
    rows['MP 120s normal subtle'] = stats('normal', 120, { mp: true, clientMax: 1 });
    writeFileSync(process.env.SCARE_REPORT, JSON.stringify(rows, (_k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v), 1));
  }

  it('levels behave as selected: low about half of normal, high about 1.4x normal, caps respected', () => {
    expect(sp.low.perRound / sp.normal.perRound).toBeGreaterThan(0.4);
    expect(sp.low.perRound / sp.normal.perRound).toBeLessThan(0.7);
    expect(sp.high.perRound / sp.normal.perRound).toBeGreaterThan(1.15);
    expect(sp.high.perRound / sp.normal.perRound).toBeLessThan(1.7);
    expect(sp.low.maxInRound).toBeLessThanOrEqual(2);
    expect(sp.normal.maxInRound).toBeLessThanOrEqual(3);
    expect(sp.high.maxInRound).toBeLessThanOrEqual(4);
    // a normal round of about two minutes has between one and two scares on average
    expect(sp.normal.perRound).toBeGreaterThan(0.8);
    expect(sp.normal.perRound).toBeLessThan(2.2);
  });

  it('T3 is rare and not guaranteed: most Normal sessions have none, and some have one', () => {
    expect(sp.normal.sessionsWithoutT3).toBeGreaterThan(0.5);
    expect(sp.normal.sessionsWithoutT3).toBeLessThan(1);
    expect(sp.normal.t3PerSession).toBeLessThan(1);
    expect(sp.low.t3PerSession).toBeLessThan(sp.high.t3PerSession + 0.05);
  });

  it('multiplayer (server at High, client thinning) matches singleplayer at the same level within 20%', () => {
    for (const level of ['low', 'normal', 'high'] as const) {
      const mp = stats(level, 120, { mp: true });
      expect(Math.abs(mp.perRound - sp[level].perRound) / sp[level].perRound, level).toBeLessThan(0.2);
      expect(mp.maxInRound).toBeLessThanOrEqual(LEVEL_PARAMS[level].cap);
    }
  });

  it('scareMaxIntensity: singleplayer keeps the pace; multiplayer standard loses only T3 and subtle is sparser but not silent', () => {
    const spSubtle = stats('normal', 120, { spMax: 1 });
    expect(Math.abs(spSubtle.perRound - sp.normal.perRound) / sp.normal.perRound).toBeLessThan(0.25);
    const mpNormal = stats('normal', 120, { mp: true });
    const mpStandard = stats('normal', 120, { mp: true, clientMax: 2 });
    const mpSubtle = stats('normal', 120, { mp: true, clientMax: 1 });
    expect(mpStandard.t3PerSession).toBe(0);
    expect(mpStandard.perRound).toBeGreaterThan(mpNormal.perRound * 0.9);
    expect(mpSubtle.perRound).toBeGreaterThan(mpNormal.perRound * 0.5);
    expect(mpSubtle.perRound).toBeLessThan(mpNormal.perRound);
  });

  it('shorter or longer rounds scale the frequency but never break the caps', () => {
    for (const secs of [60, 240]) {
      const s = stats('normal', secs);
      expect(s.maxInRound).toBeLessThanOrEqual(3);
    }
    expect(stats('normal', 240).perRound).toBeGreaterThan(stats('normal', 60).perRound);
  });
});
