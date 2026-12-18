import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/core/Random';
import {
  MAX_MESSAGE_BYTES,
  ROOM_CODE_ALPHABET,
  generateRoomCode,
  isMapId,
  normalizeRoomCode,
  parseClientMessage,
  sanitizeName,
} from '../../src/multiplayer/messages/Messages';

const ok = (m: unknown) => parseClientMessage(m).ok;

describe('leave message', () => {
  it('is accepted without fields', () => {
    expect(parseClientMessage({ v: 1, type: 'leave' })).toEqual({ ok: true, message: { v: 1, type: 'leave' } });
  });
});

describe('parseClientMessage', () => {
  it('accepts every valid message type (object or JSON string)', () => {
    const valid = [
      { v: 1, type: 'hello', sessionToken: 'abcdefghijklmnop1234' },
      { v: 1, type: 'ready', ready: true },
      { v: 1, type: 'start' },
      { v: 1, type: 'move', seq: 5, x: 1.5, y: 0, z: -3, yaw: 0.2 },
      { v: 1, type: 'decide', roundId: 2, choice: 'anomaly' },
      { v: 1, type: 'continue', roundId: 2 },
      { v: 1, type: 'anomalyFailed', roundId: 2 },
      { v: 1, type: 'ping', t: 123 },
    ];
    for (const m of valid) {
      expect(ok(m)).toBe(true);
      expect(ok(JSON.stringify(m))).toBe(true);
    }
  });

  it('rejects wrong version, unknown type and non-objects', () => {
    expect(ok({ v: 2, type: 'start' })).toBe(false);
    expect(ok({ type: 'start' })).toBe(false);
    expect(ok({ v: 1, type: 'fly' })).toBe(false);
    for (const bad of [null, 5, 'x', [], undefined, '{not json']) expect(ok(bad)).toBe(false);
  });

  it('rejects bad field values', () => {
    expect(ok({ v: 1, type: 'hello', sessionToken: 'short' })).toBe(false);
    expect(ok({ v: 1, type: 'hello', sessionToken: 'bad token with spaces!!' })).toBe(false);
    expect(ok({ v: 1, type: 'ready', ready: 'yes' })).toBe(false);
    expect(ok({ v: 1, type: 'decide', roundId: 1, choice: 'maybe' })).toBe(false);
    expect(ok({ v: 1, type: 'decide', roundId: -1, choice: 'normal' })).toBe(false);
    expect(ok({ v: 1, type: 'decide', roundId: 1.5, choice: 'normal' })).toBe(false);
    expect(ok({ v: 1, type: 'ping', t: Infinity })).toBe(false);
  });

  it('rejects non-finite or huge movement numbers', () => {
    const base = { v: 1, type: 'move', seq: 1, x: 0, y: 0, z: 0, yaw: 0 };
    expect(ok(base)).toBe(true);
    for (const key of ['x', 'y', 'z', 'yaw']) {
      expect(ok({ ...base, [key]: NaN })).toBe(false);
      expect(ok({ ...base, [key]: 1e9 })).toBe(false);
      expect(ok({ ...base, [key]: '1' })).toBe(false);
    }
    expect(ok({ ...base, seq: -1 })).toBe(false);
  });

  it('rejects oversized strings and does not trust extra fields', () => {
    const big = JSON.stringify({ v: 1, type: 'ready', ready: true, pad: 'x'.repeat(MAX_MESSAGE_BYTES) });
    expect(ok(big)).toBe(false);
    const r = parseClientMessage({ v: 1, type: 'ready', ready: true, isAdmin: true });
    expect(r.ok && Object.keys(r.message).sort()).toEqual(['ready', 'type', 'v']);
  });
});

describe('sanitizeName', () => {
  it('trims, collapses spaces, strips control characters and limits length', () => {
    expect(sanitizeName('  Ann   Lee  ')).toBe('Ann Lee');
    expect(sanitizeName('A\u0000B\u202eC')).toBe('ABC');
    expect(sanitizeName('x'.repeat(40))).toBe('x'.repeat(16));
    expect(sanitizeName('ไทยไทยไทยไทยไทยไทยไทยไทยไทยไทย')?.length).toBeLessThanOrEqual(16);
  });
  it('returns null for empty or non-string input', () => {
    expect(sanitizeName('   ')).toBeNull();
    expect(sanitizeName('\u0000\u0001')).toBeNull();
    expect(sanitizeName(42)).toBeNull();
  });
  it('keeps markup as plain text (rendering must use textContent)', () => {
    expect(sanitizeName('<b>x</b>')).toBe('<b>x</b>');
  });
});

describe('room codes', () => {
  it('generates 4 characters from the unambiguous alphabet, reproducibly', () => {
    const rng = createRng(5);
    const next = (): number => rng.next();
    for (let i = 0; i < 500; i++) {
      const code = generateRoomCode(next);
      expect(code).toHaveLength(4);
      for (const ch of code) expect(ROOM_CODE_ALPHABET).toContain(ch);
    }
    const a = createRng(9);
    const b = createRng(9);
    expect(generateRoomCode(() => a.next())).toBe(generateRoomCode(() => b.next()));
    for (const ch of '01OIL') expect(ROOM_CODE_ALPHABET).not.toContain(ch);
  });
  it('normalises input and rejects invalid codes', () => {
    expect(normalizeRoomCode(' ab c d ')).toBe('ABCD');
    expect(normalizeRoomCode('abc')).toBeNull();
    expect(normalizeRoomCode('ABCDE')).toBeNull();
    expect(normalizeRoomCode('AB0D')).toBeNull();
    expect(normalizeRoomCode(null)).toBeNull();
  });
});

describe('MAP_002 messages', () => {
  const ok = (m: object) => parseClientMessage(JSON.stringify({ v: 1, ...m }));

  it('accepts a vote for floor 1 or 2 and nothing else', () => {
    expect(ok({ type: 'vote', roundId: 3, floor: 1 })).toEqual({ ok: true, message: { v: 1, type: 'vote', roundId: 3, floor: 1 } });
    expect(ok({ type: 'vote', roundId: 3, floor: 2 }).ok).toBe(true);
    for (const floor of [0, 3, '1', null, undefined, 1.5]) expect(ok({ type: 'vote', roundId: 3, floor }).ok).toBe(false);
    expect(ok({ type: 'vote', roundId: -1, floor: 1 }).ok).toBe(false);
    expect(ok({ type: 'vote', floor: 1 }).ok).toBe(false);
  });

  it('accepts an elevator door request with a boolean', () => {
    expect(ok({ type: 'elevatorDoor', roundId: 1, open: true }).ok).toBe(true);
    expect(ok({ type: 'elevatorDoor', roundId: 1, open: 'yes' }).ok).toBe(false);
    expect(ok({ type: 'elevatorDoor', roundId: 1 }).ok).toBe(false);
  });

  it('knows the two map ids', () => {
    expect(isMapId('MAP_001')).toBe(true);
    expect(isMapId('MAP_002')).toBe(true);
    expect(isMapId('MAP_003')).toBe(false);
    expect(isMapId(undefined)).toBe(false);
  });
});
