import { describe, expect, it } from 'vitest';
import { parseScareMessage } from '../../src/jumpscare/ScareMessage';
import { MultiplayerSession } from '../../src/multiplayer/MultiplayerSession';
import type { ScareMessage } from '../../src/multiplayer/messages/Messages';

const good = { v: 1, type: 'scare', roundId: 3, scareId: 1, kind: 'SC301', tier: 3, variant: 2, seed: 99, roll: 10, scope: 'player', areaId: 'B', targetId: 'p1', delayMs: 1500 };

describe('scare message validation', () => {
  it('accepts a valid message', () => {
    expect(parseScareMessage(good)).toMatchObject({ kind: 'SC301', roundId: 3 });
  });
  it('drops anything malformed or inconsistent without throwing', () => {
    const bad: unknown[] = [
      null, 5, 'x', [], {},
      { ...good, v: 2 },
      { ...good, kind: 'SC999' },
      { ...good, kind: 5 },
      { ...good, tier: 1 },
      { ...good, scope: 'room' },
      { ...good, variant: 4 },
      { ...good, variant: -1 },
      { ...good, seed: 1.5 },
      { ...good, roll: 1000 },
      { ...good, delayMs: 20000 },
      { ...good, delayMs: -1 },
      { ...good, areaId: 'H' },
      { ...good, areaId: 'BB' },
      { ...good, targetId: '' },
      { ...good, roundId: 'a' },
      { ...good, scareId: Number.NaN },
    ];
    for (const b of bad) expect(parseScareMessage(b)).toBeNull();
  });
});

describe('client session', () => {
  it('forwards a scare message to the hook and does not touch the round state', () => {
    const seen: ScareMessage[] = [];
    const session = new MultiplayerSession({ startingLives: () => 3, onScare: (m: ScareMessage) => seen.push(m) } as never, {} as never, {} as never);
    const before = session.currentRoundId;
    session.handle(good as ScareMessage);
    expect(seen.length).toBe(1);
    expect(session.currentRoundId).toBe(before);
    expect(session.currentPhase).toBe('exploring');
    // without a hook (an older setup) the message is simply ignored
    const plain = new MultiplayerSession({ startingLives: () => 3 } as never, {} as never, {} as never);
    expect(() => plain.handle(good as ScareMessage)).not.toThrow();
  });
});
