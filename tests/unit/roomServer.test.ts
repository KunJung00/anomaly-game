import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '../../src/gameplay/GameRules';
import { LIMITS, RoomServer } from '../../src/multiplayer/RoomServer';
import type { Connection } from '../../src/multiplayer/RoomServer';
import type { ServerMessage } from '../../src/multiplayer/messages/Messages';

class FakeSocket implements Connection {
  received: ServerMessage[] = [];
  closed: { code: number; reason: string } | null = null;
  send(m: ServerMessage): void {
    this.received.push(m);
  }
  close(code: number, reason: string): void {
    this.closed = { code, reason };
  }
  of<T extends ServerMessage['type']>(type: T): Array<Extract<ServerMessage, { type: T }>> {
    return this.received.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
  }
  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> | undefined {
    return this.of(type).at(-1);
  }
}

let counter = 0;
function newServer(rulesOver: Partial<typeof DEFAULT_RULES> = {}): RoomServer {
  return new RoomServer('ABCD', 0, {
    makeToken: () => `token-${String(++counter).padStart(16, '0')}`,
    makeSeed: () => 7,
    rules: { ...DEFAULT_RULES, totalRounds: 3, startingLives: 2, anomalyChance: 1, ...rulesOver },
  });
}

interface Client {
  id: string;
  token: string;
  sock: FakeSocket;
  say(msg: object, now: number): void;
}

function connect(server: RoomServer, name: string, now = 0): Client {
  const joined = server.join(name, now);
  if (!joined.ok) throw new Error(joined.message);
  const sock = new FakeSocket();
  server.onConnect(sock, now);
  const client: Client = {
    id: joined.value.playerId,
    token: joined.value.sessionToken,
    sock,
    say: (msg, t) => server.onMessage(sock, JSON.stringify({ v: 1, ...msg }), t),
  };
  client.say({ type: 'hello', sessionToken: client.token }, now);
  return client;
}

function startGame(server: RoomServer, clients: Client[], now = 0): void {
  for (const c of clients) c.say({ type: 'ready', ready: true }, now);
  clients[0]?.say({ type: 'start' }, now);
}

/** Move a client in legal steps to a point, advancing time. Returns the new time. */
function walk(c: Client, path: Array<[number, number]>, seqStart: number, now: number): { now: number; seq: number } {
  let seq = seqStart;
  let t = now;
  for (const [x, z] of path) {
    t += 1000;
    c.say({ type: 'move', seq: seq++, x, y: 0, z, yaw: 0 }, t);
  }
  return { now: t, seq };
}

// Legal 1-second hops (<= 5 m) from spawn (0, 8) to the Exit Gate (17, -14), through the real layout.
const TO_GATE: Array<[number, number]> = [
  [0, 4], [0, 0], [0, -4], [3, -4], [6, -4], [10, -4], [14, -4], [17, -4], [17, -8], [17, -12], [17, -14],
];

describe('hello and lobby', () => {
  it('welcomes with the lobby and broadcasts joins', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    expect(a.sock.last('welcome')).toMatchObject({ playerId: a.id, roomCode: 'ABCD', mapId: 'MAP_001', phase: 'lobby' });
    expect(a.sock.last('lobby')?.players.map((p) => p.name)).toEqual(['Ann', 'Bo']);
    expect(b.sock.last('lobby')?.players[0]?.host).toBe(true);
    expect(JSON.stringify(a.sock.received)).not.toContain(b.token);
  });

  it('closes sockets with a wrong token or a first message that is not hello', () => {
    const s = newServer();
    connect(s, 'Ann');
    const bad = new FakeSocket();
    s.onConnect(bad, 0);
    s.onMessage(bad, JSON.stringify({ v: 1, type: 'hello', sessionToken: 'x'.repeat(20) }), 0);
    expect(bad.closed?.reason).toBe('unauthorized');
    const silent = new FakeSocket();
    s.onConnect(silent, 0);
    s.onMessage(silent, JSON.stringify({ v: 1, type: 'ready', ready: true }), 0);
    expect(silent.last('error')?.code).toBe('unauthorized');
    expect(silent.closed).not.toBeNull();
  });

  it('only the host can start and everyone must be ready', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    b.say({ type: 'ready', ready: true }, 0);
    b.say({ type: 'start' }, 0);
    expect(b.sock.last('error')?.code).toBe('notHost');
    a.say({ type: 'start' }, 0);
    expect(a.sock.last('error')?.code).toBe('notReady');
    expect(s.phase).toBe('lobby');
  });

  it('starting sends the same roundStart to every player with no answer flag', () => {
    const s = newServer();
    const cs = [connect(s, 'Ann'), connect(s, 'Bo'), connect(s, 'Cy')];
    startGame(s, cs);
    const starts = cs.map((c) => c.sock.last('roundStart'));
    expect(starts[0]).toBeDefined();
    expect(JSON.stringify(starts[0])).toBe(JSON.stringify(starts[1]));
    expect(JSON.stringify(starts[0])).toBe(JSON.stringify(starts[2]));
    expect(starts[0]?.world).toHaveLength(1);
    expect(s.phase).toBe('playing');
  });

  it('replaces an older socket of the same player', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const again = new FakeSocket();
    s.onConnect(again, 5);
    s.onMessage(again, JSON.stringify({ v: 1, type: 'hello', sessionToken: a.token }), 5);
    expect(a.sock.closed?.reason).toBe('replaced');
    expect(again.last('welcome')?.playerId).toBe(a.id);
  });
});

describe('movement validation', () => {
  function playing(): { s: RoomServer; a: Client; b: Client } {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    startGame(s, [a, b]);
    return { s, a, b };
  }

  it('accepts legal moves and forwards them to the others only', () => {
    const { a, b } = playing();
    a.say({ type: 'move', seq: 0, x: 0, y: 0, z: 6, yaw: 1 }, 1000);
    expect(b.sock.last('players')?.positions[0]).toMatchObject({ id: a.id, z: 6, yaw: 1 });
    expect(a.sock.of('players')).toHaveLength(0);
    expect(a.sock.of('correct')).toHaveLength(0);
  });

  it('rejects teleports, walls-outside positions, bad height and old sequence numbers', () => {
    const { a } = playing();
    a.say({ type: 'move', seq: 0, x: 17, y: 0, z: -14, yaw: 0 }, 1000); // far away in 1 s
    expect(a.sock.last('correct')).toMatchObject({ x: 0, z: 8 });
    a.say({ type: 'move', seq: 1, x: 0, y: 0, z: 40, yaw: 0 }, 2000); // outside the station
    a.say({ type: 'move', seq: 2, x: 0, y: 30, z: 8, yaw: 0 }, 3000); // flying
    expect(a.sock.of('correct')).toHaveLength(3);
    a.say({ type: 'move', seq: 2, x: 0, y: 0, z: 7, yaw: 0 }, 4000); // same seq as a rejected one
    expect(a.sock.of('correct')).toHaveLength(3);
    a.say({ type: 'move', seq: 3, x: 0, y: 0, z: 7, yaw: 0 }, 5000); // legal
    expect(a.sock.of('correct')).toHaveLength(3);
  });

  it('limits move rate and closes abusive sockets', () => {
    const { a } = playing();
    for (let i = 0; i < 500; i++) a.say({ type: 'move', seq: i, x: 0, y: 0, z: 8, yaw: 0 }, 1000);
    expect(a.sock.of('error').some((e) => e.code === 'rateLimited')).toBe(true);
    expect(a.sock.closed?.reason).toBe('rate limited');
  });

  it('rejects malformed JSON and oversized messages without crashing', () => {
    const { s, a } = playing();
    s.onMessage(a.sock, '{oops', 0);
    s.onMessage(a.sock, JSON.stringify({ v: 1, type: 'ready', ready: true, pad: 'x'.repeat(3000) }), 100000);
    expect(a.sock.of('error').filter((e) => e.code === 'badMessage')).toHaveLength(2);
  });
});

describe('a full game through the server', () => {
  function game(): { s: RoomServer; cs: Client[] } {
    const s = newServer({ totalRounds: 2 });
    const cs = [connect(s, 'Ann'), connect(s, 'Bo'), connect(s, 'Cy')];
    startGame(s, cs);
    return { s, cs };
  }

  it('decisions are refused away from the Exit Gate, accepted at it, and resolved by the server', () => {
    const { cs } = game();
    const [a, b, c] = cs as [Client, Client, Client];
    a.say({ type: 'decide', roundId: 1, choice: 'anomaly' }, 100);
    expect(a.sock.last('error')?.code).toBe('badState');
    let now = 0;
    for (const p of [a, b, c]) {
      const r = walk(p, TO_GATE, 0, 0);
      now = Math.max(now, r.now);
    }
    expect(a.sock.of('correct')).toHaveLength(0);
    // anomalyChance is 1 in these tests, so every round has an anomaly (the message itself does not say).
    const truth = 'anomaly';
    for (const p of [a, b]) p.say({ type: 'decide', roundId: 1, choice: truth }, now + 100);
    expect(a.sock.last('decisionProgress')?.decided).toEqual([a.id, b.id]);
    expect(a.sock.of('feedback')).toHaveLength(0);
    c.say({ type: 'decide', roundId: 1, choice: truth === 'anomaly' ? 'normal' : 'anomaly' }, now + 200);
    for (const p of [a, b, c]) {
      expect(p.sock.of('feedback')).toHaveLength(1);
      expect(p.sock.last('feedback')).toMatchObject({ roundId: 1, correct: true, progress: 1 });
      expect(p.sock.last('feedback')?.anomalyId).toBeTruthy();
    }
  });

  it('plays two rounds to a win and sends finished', () => {
    const { cs } = game();
    let now = 0;
    for (let round = 1; round <= 2; round++) {
      for (const p of cs) {
        const r = walk(p, round === 1 ? TO_GATE : TO_GATE, 0, now);
        now = Math.max(now, r.now);
      }
      const truth = 'anomaly';
      for (const p of cs) p.say({ type: 'decide', roundId: round, choice: truth }, now + 100);
      if (round === 1) {
        for (const p of cs.slice(0, 2)) p.say({ type: 'continue', roundId: 1 }, now + 200);
        expect(cs[0]?.sock.last('roundStart')?.roundId).toBe(2);
        now += 300;
      }
    }
    for (const p of cs) expect(p.sock.last('finished')).toMatchObject({ result: 'won', progress: 2 });
  });

  it('after the next round starts, positions are back at spawn so the gate check fails again', () => {
    const { cs } = game();
    const [a, b, c] = cs as [Client, Client, Client];
    let now = 0;
    for (const p of cs) now = Math.max(now, walk(p, TO_GATE, 0, 0).now);
    const truth = 'anomaly';
    for (const p of cs) p.say({ type: 'decide', roundId: 1, choice: truth }, now + 100);
    a.say({ type: 'continue', roundId: 1 }, now + 200);
    b.say({ type: 'continue', roundId: 1 }, now + 200);
    c.say({ type: 'decide', roundId: 2, choice: 'anomaly' }, now + 300);
    expect(c.sock.last('error')?.code).toBe('badState');
  });

  it('a decision from a stale round id is refused', () => {
    const { cs } = game();
    cs[0]?.say({ type: 'decide', roundId: 5, choice: 'anomaly' }, 0);
    expect(cs[0]?.sock.last('error')?.code).toBe('badState');
  });

  it('anomalyFailed from a majority replaces the anomaly for everyone', () => {
    const { cs } = game();
    const first = JSON.stringify(cs[0]?.sock.last('roundStart')?.world);
    cs[0]?.say({ type: 'anomalyFailed', roundId: 1 }, 10);
    cs[1]?.say({ type: 'anomalyFailed', roundId: 1 }, 20);
    for (const p of cs) {
      const m = p.sock.last('roundStart');
      expect(m?.revision).toBe(1);
      expect(JSON.stringify(m?.world)).not.toBe(first);
    }
  });
});

describe('leaving on purpose', () => {
  it('frees the seat at once in the lobby and hands the host to the next player', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    a.say({ type: 'leave' }, 10);
    expect(a.sock.closed?.reason).toBe('left');
    const lobby = b.sock.last('lobby');
    expect(lobby?.players.map((p) => p.name)).toEqual(['Bo']);
    expect(lobby?.players[0]?.host).toBe(true);
    // The old token is gone: it cannot come back, and the seat can be taken by a new player.
    const again = new FakeSocket();
    s.onConnect(again, 20);
    s.onMessage(again, JSON.stringify({ v: 1, type: 'hello', sessionToken: a.token }), 20);
    expect(again.closed?.reason).toBe('unauthorized');
    const c = connect(s, 'Cy', 30);
    expect(c.sock.last('lobby')?.players).toHaveLength(2);
  });

  it('in a running game the seat stays as disconnected and the round can still resolve', () => {
    const s = newServer();
    const cs = [connect(s, 'Ann'), connect(s, 'Bo'), connect(s, 'Cy')];
    startGame(s, cs);
    let now = 0;
    for (const p of cs) now = Math.max(now, walk(p, TO_GATE, 0, 0).now);
    cs[0]?.say({ type: 'decide', roundId: 1, choice: 'anomaly' }, now + 10);
    cs[1]?.say({ type: 'decide', roundId: 1, choice: 'anomaly' }, now + 20);
    cs[2]?.say({ type: 'leave' }, now + 30);
    expect(cs[0]?.sock.last('lobby')?.players.find((p) => p.id === cs[2]?.id)?.connected).toBe(false);
    expect(cs[0]?.sock.last('feedback')).toMatchObject({ roundId: 1, correct: true });
  });
});

describe('disconnect and reconnect', () => {
  it('a reconnecting player gets the current round and decision progress', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    startGame(s, [a, b]);
    s.onClose(b.sock, 1000);
    const again = new FakeSocket();
    s.onConnect(again, 2000);
    s.onMessage(again, JSON.stringify({ v: 1, type: 'hello', sessionToken: b.token }), 2000);
    expect(again.last('welcome')).toMatchObject({ playerId: b.id, phase: 'playing' });
    expect(JSON.stringify(again.last('roundStart'))).toBe(JSON.stringify(a.sock.last('roundStart')));
    expect(again.last('decisionProgress')).toBeDefined();
  });

  it('a reloaded client that restarts its move sequence at 0 is still accepted and can decide at the gate', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    startGame(s, [a, b]);
    // Ann walks half way (seq 0..5), then reloads the page: new socket, new session, seq restarts at 0.
    const half = TO_GATE.slice(0, 6);
    let now = walk(a, half, 0, 0).now;
    s.onClose(a.sock, now);
    const again = new FakeSocket();
    s.onConnect(again, now + 500);
    s.onMessage(again, JSON.stringify({ v: 1, type: 'hello', sessionToken: a.token }), now + 500);
    // The server tells the reloaded client where it was, so it resumes there.
    const fix = again.last('correct');
    expect(fix).toMatchObject({ x: 10, z: -4 });
    const reloaded: Client = { ...a, sock: again, say: (msg, t) => s.onMessage(again, JSON.stringify({ v: 1, ...msg }), t) };
    now += 1000;
    // The client walks on from the corrected position with seq 0, 1, 2...
    const rest = walk(reloaded, TO_GATE.slice(6), 0, now);
    expect(again.of('correct')).toHaveLength(1); // only the resume message, no rejected steps
    walk(b, TO_GATE, 0, 0);
    reloaded.say({ type: 'decide', roundId: 1, choice: 'anomaly' }, rest.now + 10);
    b.say({ type: 'decide', roundId: 1, choice: 'anomaly' }, rest.now + 20);
    expect(a.sock.last('feedback') ?? again.last('feedback')).toMatchObject({ roundId: 1, correct: true });
  });

  it('a disconnect after the others decided resolves the round', () => {
    const s = newServer();
    const cs = [connect(s, 'Ann'), connect(s, 'Bo'), connect(s, 'Cy')];
    startGame(s, cs);
    let now = 0;
    for (const p of cs) now = Math.max(now, walk(p, TO_GATE, 0, 0).now);
    const truth = 'anomaly';
    cs[0]?.say({ type: 'decide', roundId: 1, choice: truth }, now + 10);
    cs[1]?.say({ type: 'decide', roundId: 1, choice: truth }, now + 20);
    expect(cs[0]?.sock.of('feedback')).toHaveLength(0);
    s.onClose(cs[2]?.sock as Connection, now + 30);
    expect(cs[0]?.sock.last('feedback')).toMatchObject({ roundId: 1, correct: true });
  });

  it('abandoned game: one player left for 60 s ends it for the remaining player', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    startGame(s, [a, b]);
    s.onClose(b.sock, 1000);
    a.say({ type: 'ping', t: 1 }, 45_000);
    s.tick(1000 + 59_999);
    expect(a.sock.of('finished')).toHaveLength(0);
    a.say({ type: 'ping', t: 2 }, 60_500);
    s.tick(1000 + 60_000);
    expect(a.sock.last('finished')).toMatchObject({ result: 'abandoned' });
    s.tick(1000 + 70_000);
    expect(a.sock.of('finished')).toHaveLength(1);
  });

  it('idle sockets are closed after 30 s without messages; pings keep them alive', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    a.say({ type: 'ping', t: 1 }, LIMITS.idleMs - 1);
    s.tick(LIMITS.idleMs);
    expect(b.sock.closed?.reason).toBe('idle');
    expect(a.sock.closed).toBeNull();
  });

  it('the room expires after everyone has been gone for 5 minutes', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    s.onClose(a.sock, 1000);
    expect(s.isExpired(1000 + 299_000)).toBe(false);
    expect(s.isExpired(1000 + 300_000)).toBe(true);
  });
});
