import { describe, expect, it } from 'vitest';
import { MAX_RECONNECT_ATTEMPTS, NetworkClient, RECONNECT_DELAYS_MS } from '../../src/multiplayer/NetworkClient';
import type { NetworkDeps, SocketLike } from '../../src/multiplayer/NetworkClient';
import { RoomClient } from '../../src/multiplayer/RoomClient';
import { setLanguage } from '../../src/i18n/I18n';
import type { RoomClientDeps } from '../../src/multiplayer/RoomClient';
import type { LobbyPlayer, ServerMessage } from '../../src/multiplayer/messages/Messages';

class FakeSocket implements SocketLike {
  sent: string[] = [];
  closedWith: { code?: number; reason?: string } | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  send(d: string): void {
    this.sent.push(d);
  }
  close(code?: number, reason?: string): void {
    this.closedWith = { code, reason };
  }
  open(): void {
    this.onopen?.();
  }
  receive(m: ServerMessage): void {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
  drop(code = 1006): void {
    this.onclose?.({ code });
  }
}

class Env {
  sockets: FakeSocket[] = [];
  timers = new Map<number, { at: number; cb: () => void }>();
  now = 0;
  private nextTimer = 1;
  deps: NetworkDeps = {
    createSocket: () => {
      const s = new FakeSocket();
      this.sockets.push(s);
      return s;
    },
    setTimer: (cb, ms) => {
      const id = this.nextTimer++;
      this.timers.set(id, { at: this.now + ms, cb });
      return id;
    },
    clearTimer: (h) => {
      this.timers.delete(h as number);
    },
  };
  advance(ms: number): void {
    const end = this.now + ms;
    for (;;) {
      const due = [...this.timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.timers.delete(due[0]);
      this.now = due[1].at;
      due[1].cb();
    }
    this.now = end;
  }
  get last(): FakeSocket {
    return this.sockets[this.sockets.length - 1] as FakeSocket;
  }
}

const players = (...names: string[]): LobbyPlayer[] =>
  names.map((n, i) => ({ id: `p${i + 1}`, name: n, ready: false, connected: true, host: i === 0 }));

describe('NetworkClient', () => {
  it('sends hello with the token on open and reports status', () => {
    const env = new Env();
    const c = new NetworkClient('ws://x/ws/ABCD', 'tok'.repeat(8), env.deps);
    const statuses: string[] = [];
    c.onStatus = (s) => statuses.push(s);
    c.connect();
    expect(c.status).toBe('connecting');
    env.last.open();
    expect(c.status).toBe('connected');
    expect(JSON.parse(env.last.sent[0] as string)).toEqual({ v: 1, type: 'hello', sessionToken: 'tok'.repeat(8) });
    expect(c.send({ type: 'ready', ready: true })).toBe(true);
    expect(JSON.parse(env.last.sent[1] as string)).toEqual({ v: 1, type: 'ready', ready: true });
    expect(statuses).toEqual(['connecting', 'connected']);
  });

  it('cannot send while not connected', () => {
    const env = new Env();
    const c = new NetworkClient('ws://x', 'tok'.repeat(8), env.deps);
    expect(c.send({ type: 'start' })).toBe(false);
  });

  it('pings every 10 seconds while connected', () => {
    const env = new Env();
    const c = new NetworkClient('ws://x', 'tok'.repeat(8), env.deps);
    c.connect();
    env.last.open();
    env.advance(10_000);
    env.advance(10_000);
    expect(env.last.sent.filter((s) => s.includes('"ping"'))).toHaveLength(2);
  });

  it('forwards messages and ignores garbage', () => {
    const env = new Env();
    const c = new NetworkClient('ws://x', 'tok'.repeat(8), env.deps);
    const got: ServerMessage[] = [];
    c.onMessage = (m) => got.push(m);
    c.connect();
    env.last.open();
    env.last.onmessage?.({ data: 'not json' });
    env.last.onmessage?.({ data: new ArrayBuffer(2) });
    env.last.receive({ v: 1, type: 'pong', t: 1 });
    expect(got).toEqual([{ v: 1, type: 'pong', t: 1 }]);
  });

  it('reconnects with growing delays and sends hello again', () => {
    const env = new Env();
    const c = new NetworkClient('ws://x', 'tok'.repeat(8), env.deps);
    c.connect();
    env.last.open();
    env.last.drop();
    expect(c.status).toBe('reconnecting');
    expect(env.sockets).toHaveLength(1);
    env.advance((RECONNECT_DELAYS_MS[0] as number) - 1);
    expect(env.sockets).toHaveLength(1);
    env.advance(1);
    expect(env.sockets).toHaveLength(2);
    env.last.drop(); // second failure: waits the second delay
    env.advance((RECONNECT_DELAYS_MS[1] as number) - 1);
    expect(env.sockets).toHaveLength(2);
    env.advance(1);
    expect(env.sockets).toHaveLength(3);
    env.last.open();
    expect(c.status).toBe('connected');
    expect(env.last.sent[0]).toContain('"hello"');
  });

  it('gives up after the maximum number of attempts', () => {
    const env = new Env();
    const c = new NetworkClient('ws://x', 'tok'.repeat(8), env.deps);
    const details: Array<string | undefined> = [];
    c.onStatus = (_s, d) => details.push(d);
    c.connect();
    for (let i = 0; i <= MAX_RECONNECT_ATTEMPTS + 2; i++) {
      env.last.drop();
      env.advance(10_000);
    }
    expect(c.status).toBe('disconnected');
    expect(details).toContain('lost');
    expect(env.sockets).toHaveLength(MAX_RECONNECT_ATTEMPTS + 1);
  });

  it('does not reconnect after "unauthorized" (1008) or "replaced" (4000)', () => {
    for (const code of [1008, 4000]) {
      const env = new Env();
      const c = new NetworkClient('ws://x', 'tok'.repeat(8), env.deps);
      c.connect();
      env.last.open();
      env.last.drop(code);
      env.advance(60_000);
      expect(env.sockets).toHaveLength(1);
      expect(c.status).toBe('disconnected');
    }
  });

  it('close() stops everything', () => {
    const env = new Env();
    const c = new NetworkClient('ws://x', 'tok'.repeat(8), env.deps);
    c.connect();
    env.last.open();
    c.close();
    expect(env.last.closedWith?.code).toBe(1000);
    env.advance(60_000);
    expect(env.sockets).toHaveLength(1);
    expect(env.timers.size).toBe(0);
  });
});

function makeRoomClient(env: Env, respond: (url: string, body: unknown) => { status: number; body: Record<string, unknown> }, store?: Map<string, string>): RoomClient {
  const mem = store ?? new Map<string, string>();
  const deps: RoomClientDeps = {
    network: env.deps,
    fetchJson: async (url, body) => respond(url, body),
    store: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) },
    socketUrl: (code) => `ws://test/ws/${code}`,
  };
  return new RoomClient(deps);
}

const OK = (code: string) => ({ status: 200, body: { roomCode: code, playerId: 'p1', sessionToken: 'a'.repeat(24) } });

describe('RoomClient', () => {
  it('creates a room, connects and follows lobby updates', async () => {
    const env = new Env();
    const urls: string[] = [];
    const rc = makeRoomClient(env, (url) => (urls.push(url), OK('ABCD')));
    await rc.createRoom('Ann');
    expect(urls).toEqual(['/api/rooms']);
    expect(rc.state).toMatchObject({ stage: 'inRoom', roomCode: 'ABCD', playerId: 'p1', connection: 'connecting' });
    env.last.open();
    expect(rc.state.connection).toBe('connected');
    env.last.receive({ v: 1, type: 'welcome', playerId: 'p1', roomCode: 'ABCD', mapId: 'MAP_001', phase: 'lobby', players: players('Ann'), totalRounds: 8, startingLives: 3 });
    env.last.receive({ v: 1, type: 'lobby', players: players('Ann', 'Bo') });
    expect(rc.state.players.map((p) => p.name)).toEqual(['Ann', 'Bo']);
    expect(rc.isHost).toBe(true);
    expect(rc.state).toMatchObject({ totalRounds: 8, startingLives: 3 });
  });

  it('joins with a normalised code', async () => {
    const env = new Env();
    const urls: string[] = [];
    const rc = makeRoomClient(env, (url) => (urls.push(url), OK('ABCD')));
    await rc.joinRoom(' ab cd ', 'Bo');
    expect(urls).toEqual(['/api/rooms/ABCD/join']);
  });

  it('shows readable errors and stays out of the room', async () => {
    const env = new Env();
    const cases: Array<[number, string, string]> = [
      [409, 'roomFull', 'The room is full.'],
      [404, 'roomNotFound', 'No room with that code.'],
      [409, 'gameStarted', 'That game has already started.'],
    ];
    for (const [status, code, text] of cases) {
      const rc = makeRoomClient(env, () => ({ status, body: { code } }));
      await rc.joinRoom('ABCD', 'Bo');
      expect(rc.state).toMatchObject({ stage: 'none', error: text });
    }
    const bad = makeRoomClient(env, () => OK('X'));
    await bad.joinRoom('abc', 'Bo');
    expect(bad.state.error).toBe('No room with that code.');
    const down = new RoomClient({ ...({} as RoomClientDeps), network: env.deps, store: null, socketUrl: () => '', fetchJson: async () => { throw new Error('offline'); } });
    await down.createRoom('Ann');
    expect(down.state).toMatchObject({ stage: 'none', error: 'Could not reach the game server.' });
  });

  it('shows the errors in Thai when the language is Thai', async () => {
    const env = new Env();
    setLanguage('th');
    try {
      const full = makeRoomClient(env, () => ({ status: 409, body: { code: 'roomFull' } }));
      await full.joinRoom('ABCD', 'Bo');
      expect(full.state.error).toBe('ห้องเต็มแล้ว');
      const bad = makeRoomClient(env, () => OK('X'));
      await bad.joinRoom('abc', 'Bo');
      expect(bad.state.error).toBe('ไม่พบห้องที่มีรหัสนี้');
      const down = new RoomClient({ ...({} as RoomClientDeps), network: env.deps, store: null, socketUrl: () => '', fetchJson: async () => { throw new Error('offline'); } });
      await down.createRoom('Ann');
      expect(down.state.error).toBe('เชื่อมต่อเซิร์ฟเวอร์เกมไม่ได้');
    } finally {
      setLanguage('en');
    }
  });

  it('start is enabled only for the host with 2+ players all ready', async () => {
    const env = new Env();
    const rc = makeRoomClient(env, () => OK('ABCD'));
    await rc.createRoom('Ann');
    env.last.open();
    const send = (ps: LobbyPlayer[]) => env.last.receive({ v: 1, type: 'lobby', players: ps });
    send(players('Ann'));
    expect(rc.canStart).toBe(false);
    send(players('Ann', 'Bo'));
    expect(rc.canStart).toBe(false);
    send(players('Ann', 'Bo').map((p) => ({ ...p, ready: true })));
    expect(rc.canStart).toBe(true);
    rc.start();
    expect(env.last.sent.at(-1)).toContain('"start"');
    const guest = makeRoomClient(env, () => ({ status: 200, body: { roomCode: 'ABCD', playerId: 'p2', sessionToken: 'b'.repeat(24) } }));
    await guest.joinRoom('ABCD', 'Bo');
    env.last.open();
    env.last.receive({ v: 1, type: 'lobby', players: players('Ann', 'Bo').map((p) => ({ ...p, ready: true })) });
    expect(guest.canStart).toBe(false);
  });

  it('keeps the session for a reload and resumes it; leave() forgets it', async () => {
    const env = new Env();
    const store = new Map<string, string>();
    const rc = makeRoomClient(env, () => OK('ABCD'), store);
    await rc.createRoom('Ann');
    expect(store.size).toBe(1);
    const reloaded = makeRoomClient(env, () => OK('ZZZZ'), store);
    expect(reloaded.resume()).toBe(true);
    expect(reloaded.state).toMatchObject({ stage: 'inRoom', roomCode: 'ABCD' });
    reloaded.leave();
    expect(store.size).toBe(0);
    expect(reloaded.state.stage).toBe('none');
    expect(makeRoomClient(env, () => OK('ZZZZ'), store).resume()).toBe(false);
  });

  it('a stored session is only offered, never joined by itself; it can be forgotten', async () => {
    const env = new Env();
    const store = new Map<string, string>();
    await makeRoomClient(env, () => OK('ABCD'), store).createRoom('Ann');
    const reloaded = makeRoomClient(env, () => OK('ZZZZ'), store);
    expect(reloaded.state.stage).toBe('none');
    expect(reloaded.storedRoomCode()).toBe('ABCD');
    reloaded.forgetStoredSession();
    expect(reloaded.storedRoomCode()).toBeNull();
    expect(store.size).toBe(0);
    expect(reloaded.resume()).toBe(false);
  });

  it('leave() tells the server before closing and forgets the session', async () => {
    const env = new Env();
    const store = new Map<string, string>();
    const rc = makeRoomClient(env, () => OK('ABCD'), store);
    await rc.createRoom('Ann');
    env.last.open();
    rc.leave();
    expect(env.last.sent.map((m) => JSON.parse(m).type)).toContain('leave');
    expect(rc.state.stage).toBe('none');
    expect(store.size).toBe(0);
  });

  it('ignores a corrupt stored session', () => {
    const env = new Env();
    const store = new Map([['anomaly-game.room-session', '{bad']]);
    expect(makeRoomClient(env, () => OK('A'), store).resume()).toBe(false);
  });

  it('an unauthorized answer from the server drops the session', async () => {
    const env = new Env();
    const store = new Map<string, string>();
    const rc = makeRoomClient(env, () => OK('ABCD'), store);
    await rc.createRoom('Ann');
    env.last.open();
    env.last.receive({ v: 1, type: 'error', code: 'unauthorized', message: 'Unknown session.' });
    expect(rc.state).toMatchObject({ stage: 'none', error: 'Your session is no longer valid.' });
    expect(store.size).toBe(0);
  });

  it('remembers the round start and the finished phase', async () => {
    const env = new Env();
    const rc = makeRoomClient(env, () => OK('ABCD'));
    await rc.createRoom('Ann');
    env.last.open();
    env.last.receive({ v: 1, type: 'roundStart', roundId: 1, roundNumber: 1, revision: 0, world: [] });
    expect(rc.state.phase).toBe('playing');
    expect(rc.state.round?.roundId).toBe(1);
    env.last.receive({ v: 1, type: 'finished', result: 'won', progress: 8, lives: 3 });
    expect(rc.state.phase).toBe('finished');
  });
});

describe('RoomClient and the map of a room', () => {
  const welcome = (mapId: 'MAP_001' | 'MAP_002'): ServerMessage => ({
    v: 1, type: 'welcome', playerId: 'p1', roomCode: 'ABCD', mapId, phase: 'lobby', players: players('Ann'), totalRounds: 3, startingLives: 2,
  });

  it('sends the hospital map when a hospital page creates a room, and nothing for the station', async () => {
    const bodies: unknown[] = [];
    const env = new Env();
    const station = makeRoomClient(env, (_url, body) => (bodies.push(body), OK('ABCD')));
    await station.createRoom('Ann');
    const hospital = makeRoomClient(new Env(), (_url, body) => (bodies.push(body), OK('WXYZ')));
    hospital.map = 'MAP_002';
    await hospital.createRoom('Bo');
    expect(bodies).toEqual([{ name: 'Ann' }, { name: 'Bo', map: 'MAP_002' }]);
  });

  it('remembers the map the server names at welcome', async () => {
    const env = new Env();
    const rc = makeRoomClient(env, () => OK('ABCD'));
    await rc.createRoom('Ann');
    env.last.open();
    env.last.receive(welcome('MAP_001'));
    expect(rc.state.mapId).toBe('MAP_001');
  });

  it('leaves a room that plays another map, with a message that says why', async () => {
    const env = new Env();
    const rc = makeRoomClient(env, () => OK('ABCD'));
    await rc.joinRoom('ABCD', 'Ann');
    env.last.open();
    env.last.receive(welcome('MAP_002')); // this page plays MAP_001
    expect(rc.state.stage).toBe('none');
    expect(rc.state.error).toMatch(/map/i);
    expect(env.last.sent.some((s) => JSON.parse(s).type === 'leave')).toBe(true);
  });

  it('a hospital page accepts a hospital room and refuses a station room', async () => {
    const env = new Env();
    const ok = makeRoomClient(env, () => OK('ABCD'));
    ok.map = 'MAP_002';
    await ok.joinRoom('ABCD', 'Ann');
    env.last.open();
    env.last.receive(welcome('MAP_002'));
    expect(ok.state).toMatchObject({ stage: 'inRoom', mapId: 'MAP_002' });
    const env2 = new Env();
    const bad = makeRoomClient(env2, () => OK('ABCD'));
    bad.map = 'MAP_002';
    await bad.joinRoom('ABCD', 'Ann');
    env2.last.open();
    env2.last.receive(welcome('MAP_001'));
    expect(bad.state.stage).toBe('none');
  });
});
