import { describe, expect, it } from 'vitest';
import { MOVE_SEND_HZ, MultiplayerSession } from '../../src/multiplayer/MultiplayerSession';
import type { AnomalyApplier, SessionHooks } from '../../src/multiplayer/MultiplayerSession';
import { RemotePlayers } from '../../src/multiplayer/RemotePlayers';
import type { ClientPayload, LobbyPlayer } from '../../src/multiplayer/messages/Messages';

const NO_INPUT = { decideAnomaly: false, decideNormal: false, confirm: false };

function setup(opts: { activateFails?: boolean; sendOk?: boolean } = {}) {
  const sent: ClientPayload[] = [];
  const log: string[] = [];
  const pose = { x: 0, y: 0, z: 8, yaw: 0 };
  let area: string | null = 'A';
  const lobby: LobbyPlayer[] = [
    { id: 'p1', name: 'Ann', ready: true, connected: true, host: true },
    { id: 'p2', name: 'Bo', ready: true, connected: true, host: false },
  ];
  const hooks: SessionHooks = {
    teleportToSpawn: () => log.push('spawn'),
    teleportTo: (x, y, z) => log.push(`tp ${x},${y},${z}`),
    pose: () => ({ ...pose }),
    areaId: () => area,
    send: (m) => (opts.sendOk === false ? false : (sent.push(m), true)),
    players: () => lobby,
    myId: () => 'p1',
    totalRounds: () => 8,
    startingLives: () => 3,
  };
  const anomalies: AnomalyApplier = {
    reset: () => (log.push('reset'), { ok: true }),
    applyChange: (c) => (log.push(`apply ${c.targetId}`), opts.activateFails ? { ok: false, reason: 'nope' } : { ok: true }),
  };
  const remote = new RemotePlayers();
  const s = new MultiplayerSession(hooks, anomalies, remote);
  return { s, sent, log, pose, remote, setArea: (a: string | null) => (area = a), lobby };
}

const roundStart = (roundId: number, target = 'T_A', revision = 0) =>
  ({ v: 1 as const, type: 'roundStart' as const, roundId, roundNumber: roundId, revision, world: [{ kind: 'change' as const, targetId: target, patch: { visible: false }, cue: null }] });

describe('MultiplayerSession', () => {
  it('a new round resets the world, applies the anomaly and returns to spawn', () => {
    const { s, log } = setup();
    s.handle(roundStart(1));
    expect(log).toEqual(['spawn', 'reset', 'apply T_A']);
    expect(s.currentPhase).toBe('exploring');
  });

  it('a decoy is applied exactly like an anomaly (the session cannot tell them apart)', () => {
    const { s, log } = setup();
    s.handle(roundStart(1, 'T_DECOY'));
    expect(log).toEqual(['spawn', 'reset', 'apply T_DECOY']);
  });

  it('a revision of the same round re-applies without teleporting', () => {
    const { s, log } = setup();
    s.handle(roundStart(1));
    log.length = 0;
    s.handle(roundStart(1, 'T_B', 1));
    expect(log).toEqual(['reset', 'apply T_B']);
  });

  it('reports an anomaly it cannot apply', () => {
    const { s, sent } = setup({ activateFails: true });
    s.handle(roundStart(2));
    expect(sent).toEqual([{ type: 'anomalyFailed', roundId: 2 }]);
    expect(s.applyFailures[0]).toContain('T_A');
  });

  it('sends the decision only at the Exit Gate, once, and shows the waiting note', () => {
    const { s, sent, setArea } = setup();
    s.handle(roundStart(1));
    s.update(0.001, { ...NO_INPUT, decideAnomaly: true });
    expect(sent.filter((m) => m.type === 'decide')).toHaveLength(0);
    expect(s.view().canDecide).toBe(false);
    setArea('H');
    expect(s.view().canDecide).toBe(true);
    s.update(0.001, { ...NO_INPUT, decideNormal: true });
    s.update(0.001, { ...NO_INPUT, decideAnomaly: true });
    expect(sent.filter((m) => m.type === 'decide')).toEqual([{ type: 'decide', roundId: 1, choice: 'normal' }]);
    expect(s.view().canDecide).toBe(false);
    expect(s.view().note).toContain('Waiting for the others');
    s.handle({ v: 1, type: 'decisionProgress', roundId: 1, decided: ['p1'] });
    expect(s.view().note).toContain('1/2');
  });

  it('a failed send (offline) does not count as decided', () => {
    const { s, setArea } = setup({ sendOk: false });
    s.handle(roundStart(1));
    setArea('H');
    s.update(0.001, { ...NO_INPUT, decideAnomaly: true });
    expect(s.view().canDecide).toBe(true);
  });

  it('feedback shows the result and the vote; the view has no answer before it', () => {
    const { s } = setup();
    s.handle(roundStart(1));
    const before = JSON.stringify(s.view());
    expect(before).not.toContain('Missing Bench');
    expect(s.view().feedback).toBeNull();
    s.handle({ v: 1, type: 'feedback', roundId: 1, correct: false, anomalyId: 'AN010', anomalyName: 'Missing Bench', lives: 2, progress: 0, correctVotes: 1, voters: 2 });
    const v = s.view();
    expect(v.state).toMatchObject({ phase: 'feedback', lives: 2, progress: 0, totalRounds: 8 });
    expect(v.revealedName).toBe('Missing Bench');
    expect(v.feedback).toMatchObject({ correct: false, hadAnomaly: true, consequence: 'lifeLost' });
    expect(v.resultNote).toBe('Team vote: 1 of 2 correct');
  });

  it('Enter in the feedback phase sends continue once', () => {
    const { s, sent } = setup();
    s.handle(roundStart(1));
    s.handle({ v: 1, type: 'feedback', roundId: 1, correct: true, anomalyId: null, anomalyName: null, lives: 3, progress: 1, correctVotes: 2, voters: 2 });
    s.update(0.001, { ...NO_INPUT, confirm: true });
    s.update(0.001, { ...NO_INPUT, confirm: true });
    expect(sent.filter((m) => m.type === 'continue')).toEqual([{ type: 'continue', roundId: 1 }]);
    s.handle(roundStart(2, 'T_DECOY'));
    s.update(0.001, { ...NO_INPUT, confirm: true });
    expect(sent.filter((m) => m.type === 'continue')).toHaveLength(1); // not in feedback any more
  });

  it('stale feedback or progress for another round is ignored', () => {
    const { s } = setup();
    s.handle(roundStart(3));
    s.handle({ v: 1, type: 'feedback', roundId: 2, correct: true, anomalyId: null, anomalyName: null, lives: 3, progress: 1, correctVotes: 1, voters: 1 });
    expect(s.currentPhase).toBe('exploring');
  });

  it('finished: result, exit on Enter, no more movement sent', () => {
    const { s, sent } = setup();
    s.handle(roundStart(1));
    s.handle({ v: 1, type: 'finished', result: 'won', progress: 8, lives: 2 });
    let exited = 0;
    s.onExit = () => exited++;
    s.update(1, NO_INPUT);
    expect(sent.filter((m) => m.type === 'move')).toHaveLength(0);
    s.update(0.001, { ...NO_INPUT, confirm: true });
    expect(exited).toBe(1);
    expect(s.view().state.sessionResult).toBe('won');
    expect(s.finishedResult).toBe('won');
  });

  it('abandoned maps to a "not enough players" message', () => {
    const { s } = setup();
    s.handle(roundStart(1));
    s.handle({ v: 1, type: 'finished', result: 'abandoned', progress: 0, lives: 3 });
    expect(s.view().finishedHint).toContain('not enough players');
  });

  it('a server correction teleports the player', () => {
    const { s, log } = setup();
    s.handle({ v: 1, type: 'correct', seq: 4, x: 1, y: 0, z: 2 });
    expect(log).toEqual(['tp 1,0,2']);
  });

  it('sends movement at most MOVE_SEND_HZ, only when moved, with increasing seq, plus a keepalive', () => {
    const { s, sent, pose } = setup();
    s.handle(roundStart(1));
    const moves = () => sent.filter((m): m is Extract<ClientPayload, { type: 'move' }> => m.type === 'move');
    for (let i = 0; i < 60; i++) s.update(1 / 60, NO_INPUT); // 1 second standing still
    expect(moves().length).toBeLessThanOrEqual(2); // first report and maybe one keepalive
    const base = moves().length;
    pose.z = 7;
    for (let i = 0; i < 60; i++) {
      pose.z -= 0.02;
      s.update(1 / 60, NO_INPUT);
    }
    const walking = moves().length - base;
    expect(walking).toBeGreaterThanOrEqual(MOVE_SEND_HZ - 2);
    expect(walking).toBeLessThanOrEqual(MOVE_SEND_HZ + 1);
    const seqs = moves().map((m) => m.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);
  });

  it('tracks other players: avatars exist for connected others only and follow positions', () => {
    const { s, remote, lobby } = setup();
    s.handle(roundStart(1));
    s.handle({ v: 1, type: 'players', positions: [{ id: 'p2', x: 3, y: 0, z: 4, yaw: 1 }] });
    s.update(0.001, NO_INPUT);
    expect(remote.has('p2')).toBe(true);
    remote.tick(10);
    expect(remote.positionOf('p2')?.x).toBeCloseTo(3, 3);
    lobby[1]!.connected = false;
    s.update(0.001, NO_INPUT);
    expect(remote.has('p2')).toBe(false);
  });

  it('HUD player text lists names, marks you and offline players', () => {
    const { s, lobby } = setup();
    lobby[1]!.connected = false;
    expect(s.view().playersText).toBe('Players 1/2: Ann (you), Bo [offline]');
  });
});
