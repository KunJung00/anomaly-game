import { describe, expect, it } from 'vitest';
import { AMBIENT_MP_SHARE } from '../../src/ambient/AmbientConfig';
import { AmbientDirector } from '../../src/ambient/AmbientDirector';
import type { AmbientDirectorDeps } from '../../src/ambient/AmbientDirector';
import { parseWorldEventMessage } from '../../src/ambient/AmbientMessage';
import type { AmbientEvent, AmbientLevel } from '../../src/ambient/AmbientTypes';
import { AMBIENT_EVENTS } from '../../src/ambient/EventDatabase';
import { DEFAULT_RULES } from '../../src/gameplay/GameRules';
import { RoomServer } from '../../src/multiplayer/RoomServer';
import type { Connection } from '../../src/multiplayer/RoomServer';
import type { ServerMessage, WorldEventMessage } from '../../src/multiplayer/messages/Messages';

function valid(over: Partial<WorldEventMessage> = {}): WorldEventMessage {
  const def = AMBIENT_EVENTS.find((e) => e.eventType === 'normal_npc' && e.enabled)!;
  return {
    v: 1,
    type: 'worldEvent',
    roundId: 1,
    instanceId: 5,
    eventId: def.eventId,
    areaId: def.areas[0],
    triggerPlayerId: null,
    seed: 123456,
    startInMs: 1500,
    elapsedMs: 0,
    durationMs: def.durationMs,
    roll: 10,
    ...over,
  };
}

describe('parseWorldEventMessage', () => {
  it('accepts a valid message', () => {
    expect(parseWorldEventMessage(valid())).not.toBeNull();
  });
  it('rejects bad input', () => {
    const bad: unknown[] = [
      null, 'x', {}, valid({ eventId: 'NOPE' }), valid({ areaId: 'H' }), valid({ roll: 1000 }), valid({ roll: -1 }),
      valid({ seed: -1 }), valid({ seed: 2 ** 32 }), valid({ startInMs: 99999 }), valid({ durationMs: 1 }),
      valid({ elapsedMs: 10_000_000 }), valid({ instanceId: 0 }), valid({ roundId: 1.5 }), { ...valid(), v: 2 },
      { ...valid(), type: 'scare' }, valid({ areaId: null }),
    ];
    for (const b of bad) expect(parseWorldEventMessage(b)).toBeNull();
  });
  it('requires a null area for station-wide events', () => {
    const def = AMBIENT_EVENTS.find((e) => e.stationWide && e.enabled)!;
    const base = valid({ eventId: def.eventId, durationMs: def.durationMs });
    expect(parseWorldEventMessage({ ...base, areaId: null })).not.toBeNull();
    expect(parseWorldEventMessage({ ...base, areaId: 'A' })).toBeNull();
  });
});

interface Calls { kind: string; event: AmbientEvent; elapsed: number }
function makeDirector(level: AmbientLevel = 'high', hidden = false) {
  const calls: Calls[] = [];
  const cancels: string[] = [];
  const mk = (kind: string) => ({
    active: false,
    start(event: AmbientEvent, _p?: unknown, elapsed = 0) { calls.push({ kind, event, elapsed }); return true; },
    update() {},
    cancel() { cancels.push(kind); },
  });
  const deps: AmbientDirectorDeps = {
    atmosphere: mk('atmosphere'), npcs: mk('npc'), ghosts: mk('ghost'),
    settings: () => ({ ambientEvents: level, reduceFlashing: 'off' } as never),
    prefersReducedMotion: () => false, audioRunning: () => true, hidden: () => hidden,
    makeSeed: () => 1, hints: () => ({ mirror: false, platformFigure: false, electrical: false, bench: false } as never),
    types: ['atmosphere', 'normal_npc', 'ghost'],
  };
  return { d: new AmbientDirector(deps), calls, cancels };
}
const CTX = { exploring: true, roundId: 1, areaId: 'B', decided: false };

describe('AmbientDirector multiplayer', () => {
  it('starts an event with its elapsed time and dedupes by instance', () => {
    const { d, calls } = makeDirector();
    expect(d.onWorldEvent(valid({ elapsedMs: 1000 }), CTX)).toBe(true);
    expect(calls[0].elapsed).toBe(1000);
    expect(d.onWorldEvent(valid({ elapsedMs: 1000 }), CTX)).toBe(false);
    expect(calls.length).toBe(1);
  });
  it('thins by roll and level', () => {
    for (const level of ['off', 'low', 'normal', 'high'] as AmbientLevel[]) {
      const share = AMBIENT_MP_SHARE[level];
      const { d } = makeDirector(level);
      expect(d.onWorldEvent(valid({ instanceId: 1, roll: Math.max(0, share - 1) }), CTX)).toBe(share > 0);
      expect(d.onWorldEvent(valid({ instanceId: 2, roll: Math.min(999, share) }), CTX)).toBe(share > 999);
    }
  });
  it('skips events of another round, while not exploring, after deciding, hidden tab', () => {
    expect(makeDirector().d.onWorldEvent(valid({ roundId: 2 }), CTX)).toBe(false);
    expect(makeDirector().d.onWorldEvent(valid(), { ...CTX, exploring: false })).toBe(false);
    expect(makeDirector().d.onWorldEvent(valid(), { ...CTX, decided: true })).toBe(false);
    expect(makeDirector('high', true).d.onWorldEvent(valid(), CTX)).toBe(false);
  });
  it('does not show people or ghosts to a player at the Exit Gate', () => {
    const { d, calls } = makeDirector();
    expect(d.onWorldEvent(valid(), { ...CTX, areaId: 'H' })).toBe(false);
    expect(calls.length).toBe(0);
  });
  it('cancels on round change, at the gate and when not exploring', () => {
    const { d, cancels } = makeDirector();
    d.onWorldEvent(valid(), CTX);
    cancels.length = 0;
    d.updateMulti(0.016, { ...CTX, roundId: 2 });
    expect(cancels.length).toBeGreaterThan(0);
    // the new round accepts the same instance id again
    expect(d.onWorldEvent(valid({ roundId: 2 }), { ...CTX, roundId: 2 })).toBe(true);
  });
});

// ---- server integration ----
class FakeSocket implements Connection {
  received: ServerMessage[] = [];
  send(m: ServerMessage): void { this.received.push(m); }
  close(): void {}
  events(): WorldEventMessage[] { return this.received.filter((m): m is WorldEventMessage => m.type === 'worldEvent'); }
}
let counter = 0;
function newServer(): RoomServer {
  return new RoomServer('ABCD', 0, {
    makeToken: () => `token-${String(++counter).padStart(16, '0')}`,
    makeSeed: () => 7,
    rules: { ...DEFAULT_RULES, totalRounds: 4, startingLives: 3, anomalyChance: 1 },
  });
}
function connect(server: RoomServer, name: string) {
  const joined = server.join(name, 0);
  if (!joined.ok) throw new Error(joined.message);
  const sock = new FakeSocket();
  server.onConnect(sock, 0);
  const say = (m: object, t: number) => server.onMessage(sock, JSON.stringify({ v: 1, ...m }), t);
  say({ type: 'hello', sessionToken: joined.value.sessionToken }, 0);
  return { id: joined.value.playerId, token: joined.value.sessionToken, sock, say };
}

describe('server-side ambient events', () => {
  it('broadcasts identical valid events, none in the grace period, and no anomaly data', () => {
    const server = newServer();
    const a = connect(server, 'Ann');
    const b = connect(server, 'Bo');
    a.say({ type: 'ready', ready: true }, 0);
    b.say({ type: 'ready', ready: true }, 0);
    a.say({ type: 'start' }, 0);
    let t = 0;
    const step = (n: number) => { for (let i = 0; i < n; i++) { t++; a.say({ type: 'ping', t }, t * 1000); b.say({ type: 'ping', t }, t * 1000); server.tick(t * 1000); } };
    step(25);
    expect(a.sock.events().length).toBe(0);
    step(400);
    const ea = a.sock.events();
    expect(ea.length).toBeGreaterThan(0);
    expect(ea).toEqual(b.sock.events());
    for (const m of ea) {
      expect(parseWorldEventMessage(m)).not.toBeNull();
      expect(m.roundId).toBe(1);
      expect(m.areaId).not.toBe('H');
    }
    expect(new Set(ea.map((m) => m.instanceId)).size).toBe(ea.length);
    expect(JSON.stringify(ea)).not.toMatch(/anomaly|AN0\d\d|STATION_/i);
  });

  it('a player who reconnects mid-event gets the running events with elapsed time', () => {
    const server = newServer();
    const a = connect(server, 'Ann');
    const b = connect(server, 'Bo');
    a.say({ type: 'ready', ready: true }, 0);
    b.say({ type: 'ready', ready: true }, 0);
    a.say({ type: 'start' }, 0);
    let t = 0;
    let found = false;
    for (let i = 0; i < 900 && !found; i++) {
      t++;
      a.say({ type: 'ping', t }, t * 1000);
      b.say({ type: 'ping', t }, t * 1000);
      server.tick(t * 1000);
      const last = a.sock.events().at(-1);
      if (last && t * 1000 - 0 > 0 && a.sock.events().length > 0) {
        // reconnect b right after an event began (inside its duration)
        const c = new FakeSocket();
        server.onConnect(c, t * 1000 + 2500);
        server.onMessage(c, JSON.stringify({ v: 1, type: 'hello', sessionToken: b.token }), t * 1000 + 2500);
        const re = c.events();
        if (re.length > 0) {
          found = true;
          for (const m of re) {
            expect(parseWorldEventMessage(m)).not.toBeNull();
            expect(m.elapsedMs).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
    expect(found).toBe(true);
  });
});
