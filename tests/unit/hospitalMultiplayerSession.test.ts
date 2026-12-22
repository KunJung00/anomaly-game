import { describe, expect, it } from 'vitest';
import { HospitalMultiplayerSession } from '../../src/hospital/HospitalMultiplayerSession';
import type { HospitalSessionHooks, HospitalSessionInput } from '../../src/hospital/HospitalMultiplayerSession';
import type { ClientPayload, GhostEventMessage, LobbyPlayer, ServerMessage } from '../../src/multiplayer/messages/Messages';

const players: LobbyPlayer[] = [
  { id: 'p1', name: 'Ann', ready: true, connected: true, host: true, character: 'a' },
  { id: 'p2', name: 'Bo', ready: true, connected: true, host: false, character: 'b' },
];

function make(me = 'p2') {
  const log = {
    sent: [] as ClientPayload[],
    spawns: [] as number[],
    elevators: [] as string[],
    doors: [] as boolean[],
    buttons: [] as Array<number | null>,
    ghosts: [] as Array<{ event: GhostEventMessage; elapsed: number }>,
    cancelled: 0,
    applied: [] as unknown[],
    resets: 0,
    teleports: [] as number[][],
  };
  const state = { openRooms: [] as string[], nearLocked: false, inside: false, near: false, door: 'closed' as 'closed' | 'open' };
  const hooks: HospitalSessionHooks = {
    teleportToSpawn: (i) => log.spawns.push(i),
    teleportTo: (x, y, z) => log.teleports.push([x, y, z]),
    pose: () => ({ x: 60, y: 0, z: -8, yaw: 0 }),
    planPosition: () => ({ x: 60, y: 8 }),
    areaName: () => 'Main Lobby',
    send: (m) => {
      log.sent.push(m);
      return true;
    },
    players: () => players,
    myId: () => me,
    totalRounds: () => 3,
    startingLives: () => 2,
    setElevator: (id) => log.elevators.push(id),
    setOpenRooms: (ids) => {
      state.openRooms = [...ids];
    },
    openRooms: () => state.openRooms.length,
    nearLockedDoor: () => state.nearLocked,
    setDoor: (open) => log.doors.push(open),
    setButtons: (f) => log.buttons.push(f),
    doorState: () => state.door,
    insideCab: () => state.inside,
    nearDoor: () => state.near,
    startGhost: (event, elapsed) => log.ghosts.push({ event, elapsed }),
    cancelGhosts: () => {
      log.cancelled += 1;
    },
  };
  const anomalies = {
    reset: () => {
      log.resets += 1;
      return { ok: true } as const;
    },
    applyChange: (c: unknown) => {
      log.applied.push(c);
      return { ok: true } as const;
    },
  };
  const remote = { update: () => {}, setPlayers: () => {}, setCharacter: () => {} };
  const session = new HospitalMultiplayerSession(hooks, anomalies, remote);
  return { session, log, state };
}

const input = (over: Partial<HospitalSessionInput> = {}): HospitalSessionInput => ({ floor1: false, floor2: false, interact: false, confirm: false, ...over });
const roundStart = (roundId: number, elevator = 'ELEV-C'): ServerMessage => ({
  v: 1, type: 'roundStart', roundId, roundNumber: roundId, revision: 0, elevator,
  world: [{ kind: 'change', targetId: 'T-WHEELCHAIR-LOBBY', patch: { visible: false, yawOffset: 0, variant: 'default', faces: {} }, cue: null }],
});
const ghost = (over: Partial<GhostEventMessage> = {}): ServerMessage => ({
  v: 1, type: 'ghostEvent', roundId: 1, instanceId: 1, ghostId: 'nurse', spaceId: 'MC1', x: 30, y: 16, yaw: 0, seed: 3, durationSec: 16, range: 'far', forPlayer: null, startInMs: 500, elapsedMs: 0, ...over,
});

describe('HospitalMultiplayerSession', () => {
  it('starts a round: resets, applies the one change, places the elevator and the player at their own spawn', () => {
    const { session, log } = make('p2');
    session.handle(roundStart(1));
    expect(log.resets).toBe(1);
    expect(log.applied).toHaveLength(1);
    expect(log.elevators).toEqual(['ELEV-C']);
    expect(log.spawns).toEqual([1]); // p2 is the second player
    expect(log.cancelled).toBe(1);
    expect(session.currentRoundId).toBe(1);
  });

  it('opens the rooms the server names, and explains a boarded-up door', () => {
    const { session, state } = make();
    session.handle({ ...(roundStart(1) as Extract<ServerMessage, { type: 'roundStart' }>), openRooms: ['MORGUE', 'RECEPTION'] });
    expect(state.openRooms).toEqual(['MORGUE', 'RECEPTION']);
    expect(session.view().openRooms).toBe(2);
    expect(session.view().prompt).toBeNull();
    state.nearLocked = true;
    expect(session.view().prompt).not.toBeNull();
  });

  it('a respawned anomaly (same round, new revision) re-applies the world without moving anybody', () => {
    const { session, log } = make();
    session.handle(roundStart(1));
    session.handle({ ...(roundStart(1) as Extract<ServerMessage, { type: 'roundStart' }>), revision: 1 });
    expect(log.applied).toHaveLength(2);
    expect(log.spawns).toHaveLength(1);
  });

  it('sends a vote only from inside the cab, and remembers its own choice', () => {
    const { session, log, state } = make();
    session.handle(roundStart(1));
    session.update(0.1, input({ floor1: true }));
    expect(log.sent.some((m) => m.type === 'vote')).toBe(false);
    state.inside = true;
    session.update(0.1, input({ floor2: true }));
    expect(log.sent.filter((m) => m.type === 'vote')).toEqual([{ type: 'vote', roundId: 1, floor: 2 }]);
    expect(session.myVote).toBe(2);
    expect(log.buttons.at(-1)).toBe(2);
    session.update(0.1, input({ floor1: true })); // a vote may be changed
    expect(session.myVote).toBe(1);
  });

  it('asks the server to open the door when the player is at it, and only then', () => {
    const { session, log, state } = make();
    session.handle(roundStart(1));
    session.update(0.1, input({ interact: true }));
    expect(log.sent.some((m) => m.type === 'elevatorDoor')).toBe(false);
    state.near = true;
    session.update(0.1, input({ interact: true }));
    expect(log.sent.filter((m) => m.type === 'elevatorDoor')).toEqual([{ type: 'elevatorDoor', roundId: 1, open: true }]);
    session.update(0.1, input({ interact: true })); // not again within a second
    expect(log.sent.filter((m) => m.type === 'elevatorDoor')).toHaveLength(1);
  });

  it('opens its elevator door only when the server says so', () => {
    const { session, log } = make();
    session.handle(roundStart(1));
    session.handle({ v: 1, type: 'elevatorDoor', roundId: 1, open: true });
    expect(log.doors).toEqual([true]);
    session.handle({ v: 1, type: 'elevatorDoor', roundId: 9, open: false }); // another round: ignored
    expect(log.doors).toEqual([true]);
  });

  it('shows the vote counts from the server while inside the cab, without anybody\'s choice', () => {
    const { session, state } = make();
    session.handle(roundStart(1));
    session.handle({ v: 1, type: 'voteState', roundId: 1, floor1: 1, floor2: 0, none: 1, remainingMs: 12000, voted: ['p1'] });
    expect(session.view().vote).toBeNull(); // not in the cab: no vote panel
    state.inside = true;
    const v = session.view().vote;
    expect(v).toMatchObject({ open: true, floor1: 1, floor2: 0, mine: null });
    expect(v?.secondsLeft).toBeGreaterThan(11);
  });

  it('shows the result with a countdown, then the next round starts when the server says so', () => {
    const { session, log } = make();
    session.handle(roundStart(1));
    session.handle({ v: 1, type: 'feedback', roundId: 1, correct: false, anomalyId: 'HA001', anomalyName: 'Wheelchair is missing', lives: 1, progress: 0, correctVotes: 1, voters: 2, tie: true, nextInMs: 10000 });
    expect(session.currentPhase).toBe('feedback');
    expect(log.doors.at(-1)).toBe(false);
    const view = session.view();
    expect(view.result?.lines.join(' ')).toContain('Wrong.');
    expect(view.result?.lines.join(' ')).toContain('tie');
    expect(view.result?.countdown).toBe(10);
    session.update(4, input());
    expect(session.view().result?.countdown).toBe(6);
    session.handle(roundStart(2, 'ELEV-A'));
    expect(session.currentPhase).toBe('exploring');
    expect(log.elevators.at(-1)).toBe('ELEV-A');
    expect(session.view().result).toBeNull();
  });

  it('plays a server ghost event after its lead time, and a late joiner catches up', () => {
    const { session, log } = make();
    session.handle(roundStart(1));
    session.handle(ghost({ startInMs: 500 }));
    session.update(0.3, input());
    expect(log.ghosts).toHaveLength(0);
    session.update(0.3, input());
    expect(log.ghosts).toHaveLength(1);
    session.handle(ghost({ instanceId: 2, startInMs: 0, elapsedMs: 5000 }));
    session.update(0.1, input());
    expect(log.ghosts[1]?.elapsed).toBeGreaterThanOrEqual(5);
  });

  it('ignores a haunt meant for another player, and events of another round', () => {
    const { session, log } = make('p2');
    session.handle(roundStart(1));
    session.handle(ghost({ forPlayer: 'p1', startInMs: 0 }));
    session.handle(ghost({ roundId: 7, startInMs: 0 }));
    session.update(0.5, input());
    expect(log.ghosts).toHaveLength(0);
    session.handle(ghost({ forPlayer: 'p2', startInMs: 0 }));
    session.update(0.1, input());
    expect(log.ghosts).toHaveLength(1);
  });

  it('keeps the answer out of the view until the feedback arrives', () => {
    const { session, state } = make();
    session.handle(roundStart(1));
    state.inside = true;
    session.handle({ v: 1, type: 'voteState', roundId: 1, floor1: 0, floor2: 1, none: 1, remainingMs: 9000, voted: ['p1'] });
    expect(JSON.stringify(session.view())).not.toMatch(/HA\d{3}|wheelchair|anomaly was|There was/i);
  });

  it('finishes: shows the result and leaves on Enter', () => {
    const { session } = make();
    session.handle(roundStart(1));
    session.handle({ v: 1, type: 'finished', result: 'won', progress: 3, lives: 2 });
    expect(session.currentPhase).toBe('finished');
    let left = 0;
    session.onExit = () => {
      left += 1;
    };
    session.update(0.1, input({ confirm: true }));
    expect(left).toBe(1);
  });

  it('sends its movement to the server about fifteen times a second', () => {
    const { session, log } = make();
    session.handle(roundStart(1));
    for (let i = 0; i < 30; i += 1) session.update(0.05, input());
    const moves = log.sent.filter((m) => m.type === 'move');
    expect(moves.length).toBeGreaterThanOrEqual(1);
    expect(moves.length).toBeLessThanOrEqual(3); // standing still: a keep-alive about once a second
  });

  it('teleports back when the server corrects the position', () => {
    const { session, log } = make();
    session.handle({ v: 1, type: 'correct', seq: 1, x: 5, y: 0, z: -6 });
    expect(log.teleports).toEqual([[5, 0, -6]]);
  });
});
