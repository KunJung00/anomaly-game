import { describe, expect, it } from 'vitest';
import { Room } from '../../src/multiplayer/Room';
import type { RoomPlayer, RoomResult } from '../../src/multiplayer/Room';

function makeRoom(now = 0): Room {
  let n = 0;
  return new Room('ABCD', now, () => `token-${String(++n).padStart(16, '0')}`);
}

function must<T>(r: RoomResult<T>): T {
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.value;
}

function fill(room: Room, count: number, now = 0): RoomPlayer[] {
  return Array.from({ length: count }, (_, i) => must(room.join(`P${i + 1}`, now)));
}

describe('Room membership', () => {
  it('first player is host; names are sanitised and made unique', () => {
    const room = makeRoom();
    const a = must(room.join('Ann', 0));
    const b = must(room.join('Ann', 0));
    expect(room.host).toBe(a.id);
    expect(b.name).toBe('Ann 2');
    expect(room.join('   ', 0)).toMatchObject({ ok: false, code: 'badMessage' });
    expect(a.token).not.toBe(b.token);
  });

  it('holds at most 4 players', () => {
    const room = makeRoom();
    fill(room, 4);
    expect(room.join('Late', 0)).toMatchObject({ ok: false, code: 'roomFull' });
  });

  it('authenticates by token only', () => {
    const room = makeRoom();
    const [a] = fill(room, 2);
    expect(room.authenticate(a.token)?.id).toBe(a.id);
    expect(room.authenticate('nope-nope-nope-nope')).toBeNull();
  });

  it('host handover on leave goes to the next connected player', () => {
    const room = makeRoom();
    const [a, b, c] = fill(room, 3);
    room.disconnect(b.id, 10);
    room.leave(a.id, 20);
    expect(room.host).toBe(c.id);
    expect(room.snapshot().map((p) => p.id)).toEqual([b.id, c.id]);
  });

  it('host handover on disconnect; a returning old host does not take it back', () => {
    const room = makeRoom();
    const [a, b] = fill(room, 2);
    room.disconnect(a.id, 5);
    expect(room.host).toBe(b.id);
    must(room.reconnect(a.token, 6));
    expect(room.host).toBe(b.id);
    expect(room.getPlayer(a.id)?.connected).toBe(true);
  });
});

describe('Room start rules', () => {
  it('needs the host, 2+ players and everyone ready', () => {
    const room = makeRoom();
    const [a] = fill(room, 1);
    expect(room.start(a.id)).toMatchObject({ ok: false, code: 'notReady' }); // only 1 player
    const c = must(room.join('Bo', 0));
    room.setReady(a.id, true);
    expect(room.start(a.id)).toMatchObject({ ok: false, code: 'notReady' }); // c not ready
    room.setReady(c.id, true);
    expect(room.start(c.id)).toMatchObject({ ok: false, code: 'notHost' });
    expect(must(room.start(a.id))).toBe(true);
    expect(room.phase).toBe('playing');
  });

  it('cannot join, ready or start after the game started', () => {
    const room = makeRoom();
    const [a, b] = fill(room, 2);
    room.setReady(a.id, true);
    room.setReady(b.id, true);
    must(room.start(a.id));
    expect(room.join('Late', 0)).toMatchObject({ ok: false, code: 'gameStarted' });
    expect(room.setReady(a.id, false)).toMatchObject({ ok: false, code: 'badState' });
    expect(room.start(a.id)).toMatchObject({ ok: false, code: 'badState' });
  });

  it('a disconnected player is not counted and is dropped from a game that starts', () => {
    const room = makeRoom();
    const [a, b, c] = fill(room, 3);
    room.disconnect(c.id, 1);
    room.setReady(a.id, true);
    room.setReady(b.id, true);
    must(room.start(a.id));
    expect(room.playerCount).toBe(2);
  });

  it('disconnecting clears the ready flag', () => {
    const room = makeRoom();
    const [a] = fill(room, 2);
    room.setReady(a.id, true);
    room.disconnect(a.id, 1);
    must(room.reconnect(a.token, 2));
    expect(room.getPlayer(a.id)?.ready).toBe(false);
  });
});

describe('Room time-based rules', () => {
  it('lobby seats expire after the reconnect grace period, not before', () => {
    const room = makeRoom();
    const [a, b] = fill(room, 2);
    room.disconnect(b.id, 1000);
    expect(room.expireDisconnected(1000 + 59_999)).toEqual([]);
    expect(room.expireDisconnected(1000 + 60_000)).toEqual([b.id]);
    expect(room.playerCount).toBe(1);
    expect(room.reconnect(b.token, 70_000)).toMatchObject({ ok: false, code: 'unauthorized' });
    expect(room.host).toBe(a.id);
  });

  it('seats are kept while the game runs, and reconnecting works', () => {
    const room = makeRoom();
    const [a, b] = fill(room, 2);
    room.setReady(a.id, true);
    room.setReady(b.id, true);
    must(room.start(a.id));
    room.disconnect(b.id, 100);
    expect(room.expireDisconnected(10_000_000)).toEqual([]);
    expect(must(room.reconnect(b.token, 200_000)).id).toBe(b.id);
  });

  it('leaving during a game keeps the seat as disconnected', () => {
    const room = makeRoom();
    const [a, b] = fill(room, 2);
    room.setReady(a.id, true);
    room.setReady(b.id, true);
    must(room.start(a.id));
    room.leave(b.id, 5);
    expect(room.getPlayer(b.id)?.connected).toBe(false);
    expect(room.playerCount).toBe(2);
  });

  it('an empty room expires only after 5 minutes with nobody connected', () => {
    const room = makeRoom(0);
    const [a] = fill(room, 1, 0);
    expect(room.isExpired(10 * 60_000)).toBe(false); // someone is connected
    room.disconnect(a.id, 1000);
    expect(room.isExpired(1000 + 299_999)).toBe(false);
    expect(room.isExpired(1000 + 300_000)).toBe(true);
    must(room.reconnect(a.token, 1000 + 200_000));
    expect(room.isExpired(1000 + 400_000)).toBe(false);
  });

  it('snapshot exposes no tokens', () => {
    const room = makeRoom();
    fill(room, 2);
    for (const p of room.snapshot()) expect(Object.keys(p).sort()).toEqual(['character', 'connected', 'host', 'id', 'name', 'ready']);
  });
});

describe('Room characters', () => {
  it('keeps a valid character id and replaces unknown or wrong-typed values with the default', () => {
    const room = makeRoom();
    const a = room.join('A', 0, 'student');
    const b = room.join('B', 0, 'not_a_character');
    const c = room.join('C', 0, 42);
    const d = room.join('D', 0);
    if (!a.ok || !b.ok || !c.ok || !d.ok) throw new Error('join failed');
    expect(a.value.character).toBe('student');
    expect(b.value.character).toBe('wanderer');
    expect(c.value.character).toBe('wanderer');
    expect(d.value.character).toBe('wanderer');
    expect(room.snapshot().map((p) => p.character)).toEqual(['student', 'wanderer', 'wanderer', 'wanderer']);
  });
});
