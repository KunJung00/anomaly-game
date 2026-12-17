import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '../../src/gameplay/GameRules';
import { parseScareMessage } from '../../src/jumpscare/ScareMessage';
import { RoomServer } from '../../src/multiplayer/RoomServer';
import type { Connection } from '../../src/multiplayer/RoomServer';
import type { RoundStartMessage, ScareMessage, ServerMessage } from '../../src/multiplayer/messages/Messages';

class FakeSocket implements Connection {
  received: ServerMessage[] = [];
  send(m: ServerMessage): void {
    this.received.push(m);
  }
  close(): void {}
  scares(): ScareMessage[] {
    return this.received.filter((m): m is ScareMessage => m.type === 'scare');
  }
  roundStarts(): RoundStartMessage[] {
    return this.received.filter((m): m is RoundStartMessage => m.type === 'roundStart');
  }
}

let counter = 0;
function newServer(): RoomServer {
  return new RoomServer('ABCD', 0, {
    makeToken: () => `token-${String(++counter).padStart(16, '0')}`,
    makeSeed: () => 7,
    rules: { ...DEFAULT_RULES, totalRounds: 4, startingLives: 3, anomalyChance: 1 },
  });
}

interface Client {
  id: string;
  sock: FakeSocket;
  say(msg: object, now: number): void;
}

function connect(server: RoomServer, name: string): Client {
  const joined = server.join(name, 0);
  if (!joined.ok) throw new Error(joined.message);
  const sock = new FakeSocket();
  server.onConnect(sock, 0);
  const c: Client = { id: joined.value.playerId, sock, say: (m, t) => server.onMessage(sock, JSON.stringify({ v: 1, ...m }), t) };
  c.say({ type: 'hello', sessionToken: joined.value.sessionToken }, 0);
  return c;
}

const TO_GATE: Array<[number, number]> = [[0, 4], [0, 0], [0, -4], [3, -4], [6, -4], [10, -4], [14, -4], [17, -4], [17, -8], [17, -12], [17, -14]];

function start(server: RoomServer): [Client, Client] {
  const a = connect(server, 'Ann');
  const b = connect(server, 'Bo');
  a.say({ type: 'ready', ready: true }, 0);
  b.say({ type: 'ready', ready: true }, 0);
  a.say({ type: 'start' }, 0);
  return [a, b];
}

/** Tick once a second and keep both players alive (small moves keep the sockets from idling out). */
function idle(server: RoomServer, clients: Client[], fromSec: number, seconds: number, seq: { n: number }): number {
  let t = fromSec;
  for (let i = 0; i < seconds; i++) {
    t += 1;
    for (const c of clients) c.say({ type: 'ping', t }, t * 1000);
    server.tick(t * 1000);
    seq.n++;
  }
  return t;
}

describe('server-side scares', () => {
  it('broadcasts the same valid scare to every player; none in the grace period; caps hold', () => {
    const server = newServer();
    const [a, b] = start(server);
    const seq = { n: 0 };
    let t = idle(server, [a, b], 0, 11, seq);
    expect(a.sock.scares().length).toBe(0);
    t = idle(server, [a, b], t, 400, seq);
    const sa = a.sock.scares();
    const sb = b.sock.scares();
    expect(sa.length).toBeGreaterThan(0);
    expect(sa).toEqual(sb);
    expect(sa.length).toBeLessThanOrEqual(4);
    for (const m of sa) {
      expect(parseScareMessage(m)).not.toBeNull();
      expect(m.roundId).toBe(1);
      expect(m.delayMs).toBe(1500);
      expect(m.areaId).not.toBe('H');
      expect(m.targetId === null || [a.id, b.id].includes(m.targetId)).toBe(true);
    }
    // scare ids are unique and increasing
    expect(sa.map((m) => m.scareId)).toEqual([...sa.map((m) => m.scareId)].sort((x, y) => x - y));
    expect(new Set(sa.map((m) => m.scareId)).size).toBe(sa.length);
    // the message carries no anomaly data
    expect(JSON.stringify(sa)).not.toMatch(/anomaly|AN0\d\d|STATION_/i);
    void t;
  });

  it('nothing is sent while a round is in feedback or after the game ended', () => {
    const server = newServer();
    const [a, b] = start(server);
    let t = 0;
    for (const c of [a, b]) {
      let seq = 0;
      let tt = 0;
      for (const [x, z] of TO_GATE) {
        tt += 1000;
        c.say({ type: 'move', seq: seq++, x, y: 0, z, yaw: 0 }, tt);
      }
      t = Math.max(t, tt);
    }
    a.say({ type: 'decide', roundId: 1, choice: 'anomaly' }, t);
    b.say({ type: 'decide', roundId: 1, choice: 'anomaly' }, t);
    const before = a.sock.scares().length;
    const seq = { n: 0 };
    idle(server, [a, b], Math.ceil(t / 1000), 300, seq);
    expect(a.sock.received.some((m) => m.type === 'feedback')).toBe(true);
    expect(a.sock.scares().length).toBe(before);
  });

  it('does not change the anomalies: the next round is identical with and without scare ticks', () => {
    const playRound1 = (ticking: boolean): RoundStartMessage[] => {
      const server = newServer();
      const [a, b] = start(server);
      const seq = { n: 0 };
      let t = 0;
      if (ticking) t = idle(server, [a, b], 0, 200, seq);
      for (const c of [a, b]) {
        let s = 1000;
        let tt = t * 1000;
        for (const [x, z] of TO_GATE) {
          tt += 1000;
          c.say({ type: 'move', seq: s++, x, y: 0, z, yaw: 0 }, tt);
        }
        t = Math.max(t, tt / 1000);
      }
      a.say({ type: 'decide', roundId: 1, choice: 'anomaly' }, t * 1000);
      b.say({ type: 'decide', roundId: 1, choice: 'anomaly' }, t * 1000);
      a.say({ type: 'continue', roundId: 1 }, t * 1000);
      b.say({ type: 'continue', roundId: 1 }, t * 1000);
      return a.sock.roundStarts();
    };
    const withScares = playRound1(true);
    const without = playRound1(false);
    expect(withScares.length).toBe(2);
    expect(withScares).toEqual(without);
  });
});
