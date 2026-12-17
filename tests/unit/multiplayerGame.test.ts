import { describe, expect, it } from 'vitest';
import { ANOMALY_DEFINITIONS } from '../../src/anomalies/AnomalyDatabase';
import { DEFAULT_RULES } from '../../src/gameplay/GameRules';
import type { GameRules } from '../../src/gameplay/GameRules';
import { MAX_RESPAWNS, MultiplayerGame } from '../../src/multiplayer/MultiplayerGame';
import type { GameResult } from '../../src/multiplayer/MultiplayerGame';

const P = ['p1', 'p2', 'p3'];

function rules(over: Partial<GameRules> = {}): GameRules {
  return { ...DEFAULT_RULES, totalRounds: 3, startingLives: 2, anomalyChance: 1, seed: 5, ...over };
}

function must<T>(r: GameResult<T>): T {
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.value;
}

/** The truth for the current round (test-only: the server knows it, the message does not say). */
function hasAnomaly(g: MultiplayerGame): boolean {
  return g.currentAnomalyId !== null;
}

function everyoneDecides(g: MultiplayerGame, ids: string[], choiceOf: (id: string) => 'anomaly' | 'normal', now = 0): void {
  for (const id of ids) must(g.submitDecision(id, g.roundId, choiceOf(id), true, now));
}

describe('MultiplayerGame setup', () => {
  it('starts round 1 exploring with exactly one change, whether or not the round has an anomaly', () => {
    const g = new MultiplayerGame(rules(), P, 0);
    expect(g.state.phase).toBe('exploring');
    expect(g.roundId).toBe(1);
    expect(g.roundStart().world).toHaveLength(1);
    expect(hasAnomaly(g)).toBe(true);
    const none = new MultiplayerGame(rules({ anomalyChance: 0 }), P, 0);
    expect(hasAnomaly(none)).toBe(false);
    expect(none.roundStart().world).toHaveLength(1);
  });

  it('is reproducible from the seed and the picked anomaly differs between seeds', () => {
    const ids = (seed: number): string[] => {
      const g = new MultiplayerGame(rules({ seed, totalRounds: 7, startingLives: 9 }), P, 0);
      const out: string[] = [];
      for (let i = 0; i < 6; i++) {
        out.push(g.currentAnomalyId ?? '-');
        everyoneDecides(g, P, () => 'anomaly');
        if (g.isFinished) break;
        must(g.continueRound('p1', g.roundId));
        must(g.continueRound('p2', g.roundId));
      }
      return out;
    };
    expect(ids(5)).toEqual(ids(5));
    expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => ids(s).join())).size).toBeGreaterThan(1);
  });

  it('roundStart never contains the answer flag or anomaly name/category', () => {
    const g = new MultiplayerGame(rules(), P, 0);
    const text = JSON.stringify(g.roundStart());
    for (const word of ['hadAnomaly', 'isAnomaly', 'correct', 'primaryType']) expect(text).not.toContain(word);
    const def = ANOMALY_DEFINITIONS.find((d) => d.id === g.currentAnomalyId);
    expect(text).not.toContain(def?.name ?? 'zzz');
  });

  it('rejects invalid rules', () => {
    expect(() => new MultiplayerGame(rules({ totalRounds: 0 }), P, 0)).toThrow();
  });
});

describe('decisions (rule A)', () => {
  it('team is correct when more than half are correct', () => {
    const g = new MultiplayerGame(rules(), P, 0);
    const truth = hasAnomaly(g) ? 'anomaly' : 'normal';
    const wrong = truth === 'anomaly' ? 'normal' : 'anomaly';
    everyoneDecides(g, P, (id) => (id === 'p3' ? wrong : truth));
    expect(g.feedback).toMatchObject({ correct: true, correctVotes: 2, voters: 3, progress: 1, lives: 2 });
    expect(g.state.phase).toBe('feedback');
  });

  it('a tie is wrong and costs a shared life', () => {
    const g = new MultiplayerGame(rules(), ['p1', 'p2'], 0);
    const truth = hasAnomaly(g) ? 'anomaly' : 'normal';
    const wrong = truth === 'anomaly' ? 'normal' : 'anomaly';
    everyoneDecides(g, ['p1', 'p2'], (id) => (id === 'p1' ? truth : wrong));
    expect(g.feedback).toMatchObject({ correct: false, correctVotes: 1, voters: 2, progress: 0, lives: 1 });
  });

  it('feedback reveals the anomaly only after resolution', () => {
    const g = new MultiplayerGame(rules(), P, 0);
    expect(g.feedback).toBeNull();
    everyoneDecides(g, P, () => 'anomaly');
    expect(g.feedback?.anomalyId).toBe(g.currentAnomalyId);
    expect(g.feedback?.anomalyName).toBeTruthy();
  });

  it('validates sender, round, duplicates and gate position', () => {
    const g = new MultiplayerGame(rules(), P, 0);
    expect(g.submitDecision('ghost', 1, 'anomaly', true, 0)).toMatchObject({ ok: false, code: 'unauthorized' });
    expect(g.submitDecision('p1', 99, 'anomaly', true, 0)).toMatchObject({ ok: false, code: 'badState' });
    expect(g.submitDecision('p1', 1, 'anomaly', false, 0)).toMatchObject({ ok: false, code: 'badState' });
    must(g.submitDecision('p1', 1, 'anomaly', true, 0));
    expect(g.submitDecision('p1', 1, 'normal', true, 0)).toMatchObject({ ok: false, code: 'badState' });
    expect(g.decided).toEqual(['p1']);
    expect(g.state.phase).toBe('exploring');
  });

  it('after timeout, missing players count as wrong', () => {
    const g = new MultiplayerGame(rules(), P, 0);
    const truth = hasAnomaly(g) ? 'anomaly' : 'normal';
    must(g.submitDecision('p1', 1, truth, true, 1000));
    must(g.submitDecision('p2', 1, truth, true, 2000));
    expect(g.tick(1000 + 89_999)).toBeNull();
    expect(g.tick(1000 + 90_000)).toBe('resolved');
    expect(g.feedback).toMatchObject({ correct: true, correctVotes: 2, voters: 3 });
  });

  it('timeout with one correct of three is wrong', () => {
    const g = new MultiplayerGame(rules(), P, 0);
    const truth = hasAnomaly(g) ? 'anomaly' : 'normal';
    must(g.submitDecision('p1', 1, truth, true, 0));
    g.tick(90_000);
    expect(g.feedback).toMatchObject({ correct: false, correctVotes: 1 });
  });

  it('a disconnected player does not block the round', () => {
    const g = new MultiplayerGame(rules(), P, 0);
    g.setConnected('p3', false, 5);
    everyoneDecides(g, ['p1', 'p2'], () => (hasAnomaly(g) ? 'anomaly' : 'normal'));
    expect(g.state.phase).toBe('feedback');
    expect(g.feedback?.voters).toBe(2);
  });

  it('a player who decided and then disconnected still counts', () => {
    const g = new MultiplayerGame(rules(), P, 0);
    const truth = hasAnomaly(g) ? 'anomaly' : 'normal';
    must(g.submitDecision('p3', 1, truth, true, 0));
    g.setConnected('p3', false, 1);
    everyoneDecides(g, ['p1', 'p2'], () => truth);
    expect(g.feedback).toMatchObject({ correct: true, correctVotes: 3, voters: 3 });
  });

  it('the decision location can be "anywhere"', () => {
    const g = new MultiplayerGame(rules({ decisionLocation: 'anywhere' }), P, 0);
    expect(g.submitDecision('p1', 1, 'anomaly', false, 0).ok).toBe(true);
  });
});

describe('session flow', () => {
  it('wins after enough correct rounds and rejects further input', () => {
    const g = new MultiplayerGame(rules({ totalRounds: 2 }), P, 0);
    for (let i = 0; i < 2; i++) {
      const truth = hasAnomaly(g) ? 'anomaly' : 'normal';
      everyoneDecides(g, P, () => truth);
      if (i === 0) {
        expect(must(g.continueRound('p1', g.roundId)).nextRound).toBe(false);
        expect(must(g.continueRound('p2', g.roundId)).nextRound).toBe(true);
      }
    }
    expect(g.result).toBe('won');
    expect(g.isFinished).toBe(true);
    expect(g.submitDecision('p1', g.roundId, 'anomaly', true, 0)).toMatchObject({ ok: false });
  });

  it('loses when shared lives run out', () => {
    const g = new MultiplayerGame(rules({ startingLives: 1 }), P, 0);
    const wrong = hasAnomaly(g) ? 'normal' : 'anomaly';
    everyoneDecides(g, P, () => wrong);
    expect(g.result).toBe('lost');
  });

  it('continue needs more than half of the connected players and the right round', () => {
    const g = new MultiplayerGame(rules(), P, 0);
    everyoneDecides(g, P, () => 'anomaly');
    expect(g.continueRound('p1', 99)).toMatchObject({ ok: false });
    expect(must(g.continueRound('p1', 1)).nextRound).toBe(false);
    expect(must(g.continueRound('p1', 1)).nextRound).toBe(false); // same player twice does not count twice
    expect(must(g.continueRound('p2', 1)).nextRound).toBe(true);
    expect(g.roundId).toBe(2);
    expect(g.decided).toEqual([]);
    expect(g.roundStart().revision).toBe(0);
  });

  it('abandons after 60 s with fewer than two connected players, and recovers if someone returns', () => {
    const g = new MultiplayerGame(rules(), ['p1', 'p2'], 0);
    g.setConnected('p2', false, 1000);
    expect(g.tick(1000 + 59_999)).toBeNull();
    g.setConnected('p2', true, 1000 + 30_000);
    expect(g.tick(1000 + 200_000)).toBeNull();
    g.setConnected('p2', false, 300_000);
    expect(g.tick(300_000 + 60_000)).toBe('abandoned');
    expect(g.result).toBe('abandoned');
  });
});

describe('anomaly failure reports', () => {
  it('needs a majority of connected players, then picks a different anomaly with a higher revision', () => {
    const g = new MultiplayerGame(rules(), P, 0);
    const first = g.currentAnomalyId;
    const firstWorld = JSON.stringify(g.roundStart().world);
    expect(must(g.reportAnomalyFailed('p1', 1))).toBeNull();
    expect(must(g.reportAnomalyFailed('p1', 1))).toBeNull(); // duplicates do not count
    const next = must(g.reportAnomalyFailed('p2', 1));
    expect(next?.revision).toBe(1);
    expect(next?.roundId).toBe(1);
    expect(g.currentAnomalyId).not.toBe(first);
    expect(JSON.stringify(next?.world)).not.toBe(firstWorld);
    expect(JSON.stringify(g.roundStart().world)).toBe(JSON.stringify(next?.world));
  });

  it('gives up after the limit and runs the round without an anomaly; the answer follows the world', () => {
    const g = new MultiplayerGame(rules(), ['p1', 'p2'], 0);
    let last = g.roundStart();
    for (let i = 0; i <= MAX_RESPAWNS; i++) {
      must(g.reportAnomalyFailed('p1', 1));
      last = must(g.reportAnomalyFailed('p2', 1)) ?? last;
    }
    expect(g.currentAnomalyId).toBeNull();
    expect(last.world).toHaveLength(1);
    everyoneDecides(g, ['p1', 'p2'], () => 'normal');
    expect(g.feedback).toMatchObject({ correct: true, anomalyId: null });
  });

  it('is ignored after someone decided, in no-anomaly rounds, and from strangers', () => {
    const g = new MultiplayerGame(rules(), P, 0);
    expect(g.reportAnomalyFailed('ghost', 1)).toMatchObject({ ok: false });
    must(g.submitDecision('p1', 1, 'anomaly', true, 0));
    expect(must(g.reportAnomalyFailed('p2', 1))).toBeNull();
    expect(must(g.reportAnomalyFailed('p3', 1))).toBeNull();
    expect(g.roundStart().revision).toBe(0);
    const none = new MultiplayerGame(rules({ anomalyChance: 0 }), P, 0);
    expect(must(none.reportAnomalyFailed('p1', 1))).toBeNull();
  });
});
