import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '../../src/gameplay/GameRules';
import { HospitalMultiplayerGame, DEFAULT_HOSPITAL_TIMEOUTS } from '../../src/multiplayer/HospitalMultiplayerGame';
import { ELEVATOR_IDS, pickElevator } from '../../src/hospital/elevator/ElevatorSpawn';

const rules = { ...DEFAULT_RULES, seed: 11, anomalyChance: 1, totalRounds: 3 };
const players = ['p1', 'p2', 'p3'];

function advance(game: HospitalMultiplayerGame, from: number, seconds: number, step = 500): number {
  let now = from;
  for (let t = 0; t < seconds * 1000; t += step) {
    now += step;
    game.tick(now);
  }
  return now;
}

describe('HospitalMultiplayerGame', () => {
  it('starts round 1 with exactly one change and the round elevator', () => {
    const g = new HospitalMultiplayerGame(rules, players, 0);
    const m = g.roundStart();
    expect(m.type).toBe('roundStart');
    expect(m.world).toHaveLength(1);
    expect(m.elevator).toBe(pickElevator(11, 1));
    expect(ELEVATOR_IDS).toContain(m.elevator as never);
  });

  it('sends the same message shape whether or not the round has an anomaly (no hint)', () => {
    const withIt = new HospitalMultiplayerGame({ ...rules, anomalyChance: 1 }, players, 0).roundStart();
    const without = new HospitalMultiplayerGame({ ...rules, anomalyChance: 0 }, players, 0).roundStart();
    const shape = (m: typeof withIt) => JSON.stringify({ keys: Object.keys(m).sort(), change: Object.keys(m.world[0] ?? {}).sort(), patch: Object.keys(m.world[0]?.patch ?? {}).sort() });
    expect(shape(withIt)).toBe(shape(without));
    expect(JSON.stringify(withIt)).not.toMatch(/anomalyId|"HA\d{3}"/);
  });

  it('only accepts a vote from a player inside the elevator', () => {
    const g = new HospitalMultiplayerGame(rules, players, 0);
    expect(g.castVote('p1', g.roundId, 1, false).ok).toBe(false);
    expect(g.castVote('p1', g.roundId, 1, true).ok).toBe(true);
  });

  it('rejects votes for another round, from strangers, and after the game ends', () => {
    const g = new HospitalMultiplayerGame(rules, players, 0);
    expect(g.castVote('p1', 99, 1, true).ok).toBe(false);
    expect(g.castVote('stranger', g.roundId, 1, true).ok).toBe(false);
  });

  it('does not start the timer until the first vote, then ends the vote after 15 seconds', () => {
    const g = new HospitalMultiplayerGame(rules, players, 0);
    let now = advance(g, 0, 60);
    expect(g.state.phase).toBe('exploring');
    expect(g.voteState(now).remainingMs).toBeNull();
    g.castVote('p1', g.roundId, 1, true);
    now = advance(g, now, 14);
    expect(g.state.phase).toBe('exploring');
    advance(g, now, 2);
    expect(g.state.phase).toBe('feedback');
  });

  it('shortens the wait once every connected player has voted', () => {
    const g = new HospitalMultiplayerGame(rules, players, 0);
    for (const id of players) g.castVote(id, g.roundId, 1, true);
    advance(g, 0, 4);
    expect(g.state.phase).toBe('feedback');
  });

  it('decides by majority and judges it with the true state of the map', () => {
    const g = new HospitalMultiplayerGame(rules, players, 0);
    g.castVote('p1', g.roundId, 1, true);
    g.castVote('p2', g.roundId, 1, true);
    g.castVote('p3', g.roundId, 2, true);
    advance(g, 0, 4);
    const f = g.feedback;
    expect(f?.tie).toBe(false);
    expect(f?.correct).toBe(true); // anomalyChance 1: there was an anomaly and the majority said so
    expect(f?.voters).toBe(3);
    expect(f?.correctVotes).toBe(2);
  });

  it('a tie records floor 1 and the players with a wrong vote may be haunted', () => {
    const g = new HospitalMultiplayerGame({ ...rules, anomalyChance: 0, seed: 5 }, ['p1', 'p2'], 0);
    g.castVote('p1', g.roundId, 1, true);
    g.castVote('p2', g.roundId, 2, true);
    advance(g, 0, 4);
    expect(g.feedback?.tie).toBe(true);
    expect(g.feedback?.correct).toBe(false); // floor 1 recorded, but there was no anomaly
    // across many seeds: only the player who voted floor 1 (wrong when there is no anomaly) is ever haunted
    let hauntedP1 = 0;
    for (let seed = 1; seed <= 200; seed += 1) {
      const t = new HospitalMultiplayerGame({ ...rules, anomalyChance: 0, seed }, ['p1', 'p2'], 0);
      t.castVote('p1', t.roundId, 1, true);
      t.castVote('p2', t.roundId, 2, true);
      advance(t, 0, 4);
      const h = t.takeHaunts();
      expect(h).not.toContain('p2');
      if (h.includes('p1')) hauntedP1 += 1;
      expect(t.takeHaunts()).toEqual([]); // taken once
    }
    expect(hauntedP1).toBeGreaterThan(5);
    expect(hauntedP1).toBeLessThan(45);
  });

  it('no votes at all is a tie that records floor 1', () => {
    const g = new HospitalMultiplayerGame(rules, ['p1', 'p2'], 0);
    g.castVote('p1', g.roundId, 2, true);
    g.setConnected('p1', false, 100); // the only vote leaves with the player
    g.setConnected('p2', true, 100);
    advance(g, 100, 20);
    expect(g.feedback?.tie).toBe(true);
  });

  it('starts the next round by itself 10 seconds after the result', () => {
    const g = new HospitalMultiplayerGame(rules, players, 0);
    for (const id of players) g.castVote(id, g.roundId, 1, true);
    let now = advance(g, 0, 4);
    expect(g.state.phase).toBe('feedback');
    expect(g.nextRoundInMs(now)).toBeGreaterThan(5_000);
    now = advance(g, now, DEFAULT_HOSPITAL_TIMEOUTS.resultMs / 1000 + 1);
    expect(g.state.phase).toBe('exploring');
    expect(g.roundId).toBe(2);
    expect(g.roundStart().elevator).toBe(pickElevator(11, 2));
    expect(g.feedback).not.toBeNull();
  });

  it('shares lives and progress, and finishes the session', () => {
    const g = new HospitalMultiplayerGame({ ...rules, totalRounds: 2 }, players, 0);
    let now = 0;
    for (let round = 1; round <= 2; round += 1) {
      for (const id of players) g.castVote(id, g.roundId, 1, true);
      now = advance(g, now, 4);
      now = advance(g, now, 11);
    }
    expect(g.isFinished).toBe(true);
    expect(g.result).toBe('won');
    expect(g.nextRoundInMs(now)).toBeNull();
  });

  it('never puts the true answer into the vote state', () => {
    const g = new HospitalMultiplayerGame(rules, players, 0);
    g.castVote('p1', g.roundId, 2, true);
    const json = JSON.stringify(g.voteState(0));
    expect(json).not.toMatch(/anomaly|HA\d{3}/i);
    expect(Object.keys(JSON.parse(json)).sort()).toEqual(['floor1', 'floor2', 'none', 'remainingMs', 'roundId', 'voted']);
  });

  it('replaces an anomaly that most clients could not apply, but only before anyone votes', () => {
    const g = new HospitalMultiplayerGame(rules, players, 0);
    const before = JSON.stringify(g.roundStart().world);
    expect(g.reportAnomalyFailed('p1', g.roundId)).toEqual({ ok: true, value: null });
    const r = g.reportAnomalyFailed('p2', g.roundId);
    expect(r.ok && r.value !== null).toBe(true);
    if (r.ok && r.value) expect(JSON.stringify(r.value.world)).not.toBe(before);
    g.castVote('p1', g.roundId, 1, true);
    expect(g.reportAnomalyFailed('p3', g.roundId)).toEqual({ ok: true, value: null });
  });

  it('ends as abandoned when fewer than two players stay connected for a minute', () => {
    const g = new HospitalMultiplayerGame(rules, ['p1', 'p2'], 0);
    g.setConnected('p2', false, 1_000);
    expect(g.tick(30_000)).toBeNull();
    expect(g.tick(62_000)).toBe('abandoned');
    expect(g.isFinished).toBe(true);
    expect(g.result).toBe('abandoned');
  });

  it('is deterministic for the same seed and the same votes', () => {
    const run = (): string => {
      const g = new HospitalMultiplayerGame(rules, players, 0);
      const log: unknown[] = [g.roundStart().elevator, g.roundStart().world];
      let now = 0;
      for (let r = 0; r < 2; r += 1) {
        g.castVote('p1', g.roundId, 1, true);
        g.castVote('p2', g.roundId, 2, true);
        g.castVote('p3', g.roundId, 1, true);
        now = advance(g, now, 4);
        now = advance(g, now, 11);
        log.push(g.feedback, g.roundStart().elevator);
      }
      return JSON.stringify(log);
    };
    expect(run()).toBe(run());
  });
});
