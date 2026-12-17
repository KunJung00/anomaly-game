import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/core/Random';
import { judge } from '../../src/gameplay/DecisionManager';
import { DEFAULT_RULES, validateRules } from '../../src/gameplay/GameRules';
import type { GameRules } from '../../src/gameplay/GameRules';
import { RoundManager } from '../../src/gameplay/RoundManager';
import type { AnomalyControl } from '../../src/gameplay/RoundManager';

function fakeAnomalies(failSpawn = false) {
  const log: string[] = [];
  let active: string | null = null;
  const control: AnomalyControl = {
    reset() {
      active = null;
      log.push('reset');
      return { ok: true };
    },
    spawn(stage) {
      log.push(`spawn:${stage}`);
      if (failSpawn) return { ok: false, reason: 'none' };
      active = 'AN004';
      return { ok: true, anomalyId: 'AN004' };
    },
  };
  return { control, log, isActive: () => active !== null };
}

const rules = (over: Partial<GameRules> = {}): GameRules => ({ ...DEFAULT_RULES, ...over });

describe('judge', () => {
  it('anomaly present -> anomaly is correct; absent -> normal is correct', () => {
    expect(judge('anomaly', true).correct).toBe(true);
    expect(judge('normal', true).correct).toBe(false);
    expect(judge('normal', false).correct).toBe(true);
    expect(judge('anomaly', false).correct).toBe(false);
  });
});

describe('GameRules', () => {
  it('accepts the defaults and rejects bad values', () => {
    expect(validateRules(DEFAULT_RULES)).toEqual([]);
    expect(validateRules(rules({ totalRounds: 0 }))).not.toEqual([]);
    expect(validateRules(rules({ anomalyChance: 1.5 }))).not.toEqual([]);
    expect(validateRules(rules({ startingLives: 0 }))).not.toEqual([]);
  });
});

describe('RoundManager', () => {
  it('starts a round: environment reset, exploring, answer not exposed', () => {
    const a = fakeAnomalies();
    const m = new RoundManager(rules({ anomalyChance: 1 }), a.control, createRng(1));
    m.startSession();
    expect(a.log).toEqual(['reset', 'spawn:1']);
    expect(m.publicState.phase).toBe('exploring');
    expect(m.publicState.roundNumber).toBe(1);
    expect(JSON.stringify(m.publicState)).not.toContain('AN004');
  });

  it('correct decision advances progress and reveals the anomaly', () => {
    const a = fakeAnomalies();
    const m = new RoundManager(rules({ anomalyChance: 1 }), a.control, createRng(1));
    m.startSession();
    const f = m.submitDecision('anomaly')!;
    expect(f.correct).toBe(true);
    expect(f.anomalyId).toBe('AN004');
    expect(f.progress).toBe(1);
    expect(m.publicState.phase).toBe('feedback');
  });

  it('wrong decision costs a life; session is lost at 0 lives', () => {
    const a = fakeAnomalies();
    const m = new RoundManager(rules({ anomalyChance: 1, startingLives: 2 }), a.control, createRng(1));
    m.startSession();
    expect(m.submitDecision('normal')!.consequence).toBe('lifeLost');
    expect(m.publicState.lives).toBe(1);
    m.nextRound();
    const f = m.submitDecision('normal')!;
    expect(f.sessionResult).toBe('lost');
    expect(m.publicState.phase).toBe('finished');
    expect(m.nextRound()).toBe(false);
  });

  it('wins after totalRounds correct decisions', () => {
    const a = fakeAnomalies();
    const m = new RoundManager(rules({ anomalyChance: 1, totalRounds: 3 }), a.control, createRng(1));
    m.startSession();
    for (let i = 0; i < 2; i++) {
      expect(m.submitDecision('anomaly')!.sessionResult).toBeNull();
      m.nextRound();
    }
    expect(m.submitDecision('anomaly')!.sessionResult).toBe('won');
    expect(m.publicState.phase).toBe('finished');
  });

  it('resetProgress sets progress to 0 and the stage back to 1', () => {
    const a = fakeAnomalies();
    const m = new RoundManager(rules({ anomalyChance: 1, failureConsequence: 'resetProgress' }), a.control, createRng(1));
    m.startSession();
    m.submitDecision('anomaly');
    m.nextRound();
    expect(a.log.at(-1)).toBe('spawn:2');
    expect(m.submitDecision('normal')!.consequence).toBe('progressReset');
    expect(m.publicState.progress).toBe(0);
    m.nextRound();
    expect(a.log.at(-1)).toBe('spawn:1');
  });

  it('endGame ends the session on the first mistake', () => {
    const a = fakeAnomalies();
    const m = new RoundManager(rules({ anomalyChance: 1, failureConsequence: 'endGame' }), a.control, createRng(1));
    m.startSession();
    expect(m.submitDecision('normal')!.sessionResult).toBe('lost');
  });

  it('a round without anomaly makes "normal" correct (chance 0)', () => {
    const a = fakeAnomalies();
    const m = new RoundManager(rules({ anomalyChance: 0 }), a.control, createRng(1));
    m.startSession();
    expect(a.log).toEqual(['reset']);
    const f = m.submitDecision('normal')!;
    expect(f.correct).toBe(true);
    expect(f.anomalyId).toBeNull();
  });

  it('if the spawn fails the round is a normal round and the failure is recorded', () => {
    const a = fakeAnomalies(true);
    const m = new RoundManager(rules({ anomalyChance: 1 }), a.control, createRng(1));
    m.startSession();
    expect(m.spawnFailures).toHaveLength(1);
    expect(m.submitDecision('normal')!.correct).toBe(true);
  });

  it('accepts a decision only while exploring', () => {
    const a = fakeAnomalies();
    const m = new RoundManager(rules(), a.control, createRng(1));
    expect(m.submitDecision('normal')).toBeNull();
    m.startSession();
    m.submitDecision('normal');
    expect(m.publicState.phase === 'feedback' || m.publicState.phase === 'finished').toBe(true);
    expect(m.submitDecision('normal')).toBeNull();
  });

  it('is reproducible with the same seed', () => {
    const play = (seed: number) => {
      const a = fakeAnomalies();
      const m = new RoundManager(rules({ totalRounds: 50, startingLives: 50 }), a.control, createRng(seed));
      m.startSession();
      const seq: boolean[] = [];
      for (let i = 0; i < 20; i++) {
        seq.push(m.submitDecision('normal')!.hadAnomaly);
        m.nextRound();
      }
      return seq;
    };
    expect(play(5)).toEqual(play(5));
  });

  it('session can be restarted', () => {
    const a = fakeAnomalies();
    const m = new RoundManager(rules({ anomalyChance: 1, failureConsequence: 'endGame' }), a.control, createRng(1));
    m.startSession();
    m.submitDecision('normal');
    m.startSession();
    expect(m.publicState).toMatchObject({ phase: 'exploring', progress: 0, roundNumber: 1, sessionResult: null });
  });
});
