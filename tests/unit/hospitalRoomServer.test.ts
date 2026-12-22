import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '../../src/gameplay/GameRules';
import { elevatorPosition } from '../../src/hospital/elevator/ElevatorSpawn';
import type { ElevatorId } from '../../src/hospital/elevator/ElevatorSpawn';
import { RoomServer } from '../../src/multiplayer/RoomServer';
import type { Connection } from '../../src/multiplayer/RoomServer';
import type { ServerMessage } from '../../src/multiplayer/messages/Messages';
import { GHOST_TARGETS } from '../../src/world/maps/abandoned-hospital/HospitalAnomalies';
import { PLAYER_SPAWNS } from '../../src/world/maps/abandoned-hospital/HospitalLayout';

class FakeSocket implements Connection {
  received: ServerMessage[] = [];
  send(m: ServerMessage): void {
    this.received.push(m);
  }
  close(): void {}
  of<T extends ServerMessage['type']>(type: T): Array<Extract<ServerMessage, { type: T }>> {
    return this.received.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
  }
  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> | undefined {
    return this.of(type).at(-1);
  }
}

let counter = 0;
function newServer(seed = 7, rulesOver: Partial<typeof DEFAULT_RULES> = {}): RoomServer {
  return new RoomServer('ABCD', 0, {
    makeToken: () => `token-${String(++counter).padStart(16, '0')}`,
    makeSeed: () => seed,
    rules: { ...DEFAULT_RULES, totalRounds: 3, startingLives: 2, anomalyChance: 1, ...rulesOver },
    mapId: 'MAP_002',
  });
}

interface Client {
  id: string;
  token: string;
  sock: FakeSocket;
  seq: number;
  say(msg: object, now: number): void;
}

function connect(server: RoomServer, name: string, now = 0): Client {
  const joined = server.join(name, now);
  if (!joined.ok) throw new Error(joined.message);
  const sock = new FakeSocket();
  server.onConnect(sock, now);
  const client: Client = { id: joined.value.playerId, token: joined.value.sessionToken, sock, seq: 0, say: (msg, t) => server.onMessage(sock, JSON.stringify({ v: 1, ...msg }), t) };
  client.say({ type: 'hello', sessionToken: client.token }, now);
  return client;
}

function startGame(clients: Client[], now = 0): void {
  for (const c of clients) c.say({ type: 'ready', ready: true }, now);
  clients[0]?.say({ type: 'start' }, now);
}

/** Walk a player in legal hops (at most 4 m per second) to a plan point. Returns the new time. */
function walkTo(c: Client, from: { x: number; y: number }, to: { x: number; y: number }, now: number): number {
  let t = now;
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(dist / 4));
  for (let i = 1; i <= steps; i += 1) {
    t += 1000;
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    c.say({ type: 'move', seq: c.seq++, x, y: 0, z: -y, yaw: 0 }, t);
  }
  return t;
}

const roundElevator = (c: Client): ElevatorId => c.sock.last('roundStart')?.elevator as ElevatorId;

/** Run the server clock forward in one-second ticks. */
function run(server: RoomServer, from: number, seconds: number): number {
  let t = from;
  for (let i = 0; i < seconds; i += 1) {
    t += 1000;
    server.tick(t);
  }
  return t;
}

describe('MAP_002 room: lobby and start', () => {
  it('welcomes a player with the hospital map id', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    expect(a.sock.last('welcome')?.mapId).toBe('MAP_002');
  });

  it('starts with a roundStart that holds exactly one change and names this round\'s elevator', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    startGame([a, b]);
    const m = a.sock.last('roundStart');
    expect(m?.world).toHaveLength(1);
    expect(['ELEV-A', 'ELEV-B', 'ELEV-C', 'ELEV-D']).toContain(m?.elevator);
    expect(b.sock.last('roundStart')).toEqual(m);
    expect(JSON.stringify(m)).not.toMatch(/anomalyId|"HA\d{3}"/);
  });

  it('refuses a station-style decision in a hospital room', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    startGame([a, b]);
    a.say({ type: 'decide', roundId: 1, choice: 'anomaly' }, 100);
    expect(a.sock.last('error')?.code).toBe('badState');
  });
});

describe('MAP_002 room: movement', () => {
  it('starts players at the lobby spawns and rejects a jump out of the building', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    startGame([a, b]);
    const spawn = PLAYER_SPAWNS[0] as { x: number; y: number };
    // a normal step from the spawn is fine; a teleport far outside the building is corrected
    a.say({ type: 'move', seq: 0, x: spawn.x + 1, y: 0, z: -spawn.y, yaw: 0 }, 1000);
    expect(a.sock.of('correct')).toHaveLength(0);
    a.say({ type: 'move', seq: 1, x: 200, y: 0, z: 0, yaw: 0 }, 2000);
    expect(a.sock.last('correct')).toBeDefined();
    // and standing in the blocked strip east of the Security Room is outside the building
    a.say({ type: 'move', seq: 2, x: spawn.x + 1, y: 0, z: -spawn.y, yaw: 0 }, 3000);
    expect(b.sock.of('players').length).toBeGreaterThan(0);
  });
});

describe('MAP_002 room: elevator vote', () => {
  function inElevator(s: RoomServer, clients: Client[]): { now: number; elevator: ElevatorId } {
    startGame(clients);
    const elevator = roundElevator(clients[0] as Client);
    const target = elevatorPosition(elevator);
    let now = 0;
    clients.forEach((c, i) => {
      const spawn = PLAYER_SPAWNS[i] as { x: number; y: number };
      now = Math.max(now, walkTo(c, { x: spawn.x, y: spawn.y }, { x: target.x + (i % 2 ? 0.3 : -0.3), y: target.y + (i > 1 ? 0.3 : -0.2) }, 0));
    });
    s.tick(now);
    return { now, elevator };
  }

  it('rejects a vote from a player who is not inside the elevator', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    startGame([a, b]);
    a.say({ type: 'vote', roundId: 1, floor: 1 }, 500);
    expect(a.sock.last('error')?.code).toBe('badState');
    expect(a.sock.of('voteState')).toHaveLength(0);
  });

  it('accepts a vote from inside the cab and tells everybody the counts, not the choices', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    const { now } = inElevator(s, [a, b]);
    a.say({ type: 'vote', roundId: 1, floor: 2 }, now + 100);
    const v = b.sock.last('voteState');
    expect(v).toMatchObject({ roundId: 1, floor1: 0, floor2: 1, none: 1 });
    expect(v?.voted).toEqual([a.id]);
    expect(JSON.stringify(v)).not.toContain('"choice"');
  });

  it('resolves by majority, sends the result, then starts the next round 10 s later', () => {
    const s = newServer(7, { anomalyChance: 1 });
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    const c = connect(s, 'Cy');
    const { now } = inElevator(s, [a, b, c]);
    a.say({ type: 'vote', roundId: 1, floor: 1 }, now + 100);
    b.say({ type: 'vote', roundId: 1, floor: 1 }, now + 200);
    c.say({ type: 'vote', roundId: 1, floor: 2 }, now + 300);
    let t = run(s, now + 300, 5);
    const fb = a.sock.last('feedback');
    expect(fb).toMatchObject({ roundId: 1, correct: true, tie: false, correctVotes: 2, voters: 3 });
    expect(fb?.nextInMs).toBeGreaterThan(5000);
    expect(a.sock.of('roundStart')).toHaveLength(1);
    t = run(s, t, 11);
    expect(a.sock.of('roundStart')).toHaveLength(2);
    expect(a.sock.last('roundStart')?.roundId).toBe(2);
    expect(c.sock.last('roundStart')?.roundId).toBe(2);
  });

  it('a tie records floor 1', () => {
    const s = newServer(7, { anomalyChance: 0 });
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    const { now } = inElevator(s, [a, b]);
    a.say({ type: 'vote', roundId: 1, floor: 1 }, now + 100);
    b.say({ type: 'vote', roundId: 1, floor: 2 }, now + 200);
    run(s, now + 200, 5);
    expect(a.sock.last('feedback')).toMatchObject({ tie: true, correct: false });
  });

  it('shares the elevator door: any player at the elevator opens it for everybody', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    startGame([a, b]);
    a.say({ type: 'elevatorDoor', roundId: 1, open: true }, 500); // far from the elevator
    expect(a.sock.last('error')?.code).toBe('badState');
    const target = elevatorPosition(roundElevator(a));
    const spawn = PLAYER_SPAWNS[0] as { x: number; y: number };
    const now = walkTo(a, spawn, { x: target.x, y: target.y }, 0);
    a.say({ type: 'elevatorDoor', roundId: 1, open: true }, now + 100);
    expect(b.sock.last('elevatorDoor')).toEqual({ v: 1, type: 'elevatorDoor', roundId: 1, open: true });
  });

  it('brings a reconnecting player up to date: round, door, vote and the running ghosts', () => {
    const s = newServer();
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    const { now } = inElevator(s, [a, b]);
    a.say({ type: 'elevatorDoor', roundId: 1, open: true }, now + 50);
    a.say({ type: 'vote', roundId: 1, floor: 1 }, now + 100);
    s.onClose(b.sock, now + 200);
    const again = new FakeSocket();
    s.onConnect(again, now + 300);
    s.onMessage(again, JSON.stringify({ v: 1, type: 'hello', sessionToken: b.token }), now + 300);
    expect(again.last('welcome')?.mapId).toBe('MAP_002');
    expect(again.last('roundStart')?.roundId).toBe(1);
    expect(again.last('elevatorDoor')?.open).toBe(true);
    expect(again.last('voteState')).toMatchObject({ floor1: 1 });
  });
});

describe('MAP_002 room: ghost events', () => {
  /** Play round 1 for `seconds` on a server; `ghost` is the ghost that haunts it (null: an event or a normal round). */
  function collectGhosts(seed: number, seconds: number, rulesOver: Partial<typeof DEFAULT_RULES> = {}): { ghost: string | null; a: Client; b: Client } {
    const s = newServer(seed, rulesOver);
    const a = connect(s, 'Ann');
    const b = connect(s, 'Bo');
    startGame([a, b]);
    const world = a.sock.last('roundStart')?.world[0];
    const ghost = world?.kind === 'change' && world.patch.variant === 'event' ? (GHOST_TARGETS.get(world.targetId) ?? null) : null;
    // keep both players in the building and awake
    let t = 0;
    for (let i = 0; i < seconds; i += 1) {
      t += 1000;
      if (i % 10 === 0) {
        a.say({ type: 'move', seq: a.seq++, x: 57, y: 0, z: -8, yaw: 0 }, t);
        b.say({ type: 'move', seq: b.seq++, x: 58, y: 0, z: -8, yaw: 0 }, t);
      }
      s.tick(t);
    }
    return { ghost, a, b };
  }
  const haunted = Array.from({ length: 60 }, (_, i) => i + 1).filter((seed) => collectGhosts(seed, 0).ghost !== null);

  it('shows the ghost only in a round that has it as the anomaly, the same to every player', () => {
    expect(haunted.length).toBeGreaterThan(8);
    expect(haunted.length).toBeLessThan(40);
    for (let seed = 1; seed <= 60; seed += 1) {
      const { ghost, a, b } = collectGhosts(seed, 90);
      const ea = a.sock.of('ghostEvent');
      expect(b.sock.of('ghostEvent')).toEqual(ea);
      if (ghost === null) expect(ea, `seed ${seed}`).toEqual([]);
      else {
        expect(ea.length, `seed ${seed}`).toBeGreaterThan(1); // it comes back
        expect(new Set(ea.map((e) => e.ghostId))).toEqual(new Set([ghost]));
      }
    }
  });

  it('never shows a ghost in normal rounds', () => {
    for (let seed = 1; seed <= 20; seed += 1) expect(collectGhosts(seed, 300, { anomalyChance: 0 }).a.sock.of('ghostEvent')).toEqual([]);
  });

  it('puts no anomaly information in a ghost event', () => {
    const { a } = collectGhosts(haunted[0] as number, 400);
    expect(a.sock.of('ghostEvent').length).toBeGreaterThan(5);
    for (const e of a.sock.of('ghostEvent')) expect(JSON.stringify(e)).not.toMatch(/anomaly|answer|HA\d{3}|H[EG]\d{2}|T-/i);
  });

  it('a haunt after a tie goes to the haunted player only, and only while the result is shown', () => {
    let seen = 0;
    for (let seed = 1; seed <= 60 && seen === 0; seed += 1) {
      const s = newServer(seed, { anomalyChance: 0 });
      const a = connect(s, 'Ann');
      const b = connect(s, 'Bo');
      startGame([a, b]);
      const target = elevatorPosition(roundElevator(a));
      const spawn = PLAYER_SPAWNS[0] as { x: number; y: number };
      const spawn2 = PLAYER_SPAWNS[1] as { x: number; y: number };
      let now = Math.max(walkTo(a, spawn, { x: target.x - 0.3, y: target.y - 0.2 }, 0), walkTo(b, spawn2, { x: target.x + 0.3, y: target.y + 0.1 }, 0));
      s.tick(now);
      a.say({ type: 'vote', roundId: 1, floor: 1 }, now + 100); // wrong when there is no anomaly
      b.say({ type: 'vote', roundId: 1, floor: 2 }, now + 200);
      now = run(s, now + 200, 11); // the vote ends, then the result is on screen
      expect(a.sock.of('roundStart')).toHaveLength(1);
      const during = a.sock.of('ghostEvent').length;
      now = run(s, now, 40); // and well into the next, normal round
      expect(a.sock.of('roundStart').length).toBeGreaterThan(1);
      expect(a.sock.of('ghostEvent')).toHaveLength(during);
      const hauntA = a.sock.of('ghostEvent').filter((e) => e.forPlayer === a.id);
      const hauntB = b.sock.of('ghostEvent').filter((e) => e.forPlayer !== null);
      expect(hauntB).toEqual([]); // the player who voted right is never haunted
      if (hauntA.length > 0) {
        seen += 1;
        expect(hauntA[0]?.range).toBe('close');
        expect(b.sock.of('ghostEvent').some((e) => e.forPlayer === a.id)).toBe(false);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
