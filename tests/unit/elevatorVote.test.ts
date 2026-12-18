import { describe, expect, it } from 'vitest';
import { DEFAULT_VOTE_CONFIG, ElevatorVote, floorToDecision, hauntTargets } from '../../src/hospital/elevator/ElevatorVote';
import { ELEVATOR_IDS, elevatorPosition, pickElevator } from '../../src/hospital/elevator/ElevatorSpawn';
import { ELEVATOR_SPAWNS } from '../../src/world/maps/abandoned-hospital/HospitalLayout';

const finish = (v: ElevatorVote): ReturnType<ElevatorVote['update']> => {
  let out = null;
  for (let t = 0; t < 60 && !out; t += 0.1) out = v.update(0.1);
  return out;
};

describe('ElevatorVote', () => {
  it('maps floor 1 to anomaly found and floor 2 to no anomaly', () => {
    expect(floorToDecision(1)).toBe('anomaly');
    expect(floorToDecision(2)).toBe('normal');
  });

  it('does not start the timer before the first vote', () => {
    const v = new ElevatorVote(['a', 'b']);
    expect(v.remaining).toBeNull();
    expect(v.update(100)).toBeNull();
    v.cast('a', 2);
    expect(v.remaining).toBe(DEFAULT_VOTE_CONFIG.seconds);
  });

  it('decides by majority when the timer ends', () => {
    const v = new ElevatorVote(['a', 'b', 'c']);
    v.cast('a', 2);
    v.cast('b', 2);
    v.cast('c', 1);
    const out = finish(v);
    expect(out).toMatchObject({ floor: 2, decision: 'normal', tie: false });
  });

  it('lets players change their vote until the end', () => {
    const v = new ElevatorVote(['a', 'b', 'c']);
    v.cast('a', 1);
    v.cast('b', 1);
    v.update(5);
    v.cast('b', 2);
    v.cast('c', 2);
    expect(finish(v)).toMatchObject({ floor: 2, tie: false });
  });

  it('runs the full 15 seconds when someone has not voted', () => {
    const v = new ElevatorVote(['a', 'b']);
    v.cast('a', 1);
    v.update(14.9);
    expect(v.isOpen).toBe(true);
    expect(v.update(0.2)).not.toBeNull();
  });

  it('shortens the wait once everybody has voted, and still allows a change', () => {
    const v = new ElevatorVote(['a', 'b']);
    v.cast('a', 1);
    v.cast('b', 1);
    expect(v.remaining).toBe(DEFAULT_VOTE_CONFIG.allVotedGraceSeconds);
    v.cast('b', 2); // changed during the grace period
    expect(finish(v)).toMatchObject({ tie: true });
  });

  it('a solo player resolves after the short grace period', () => {
    const v = new ElevatorVote(['solo']);
    v.cast('solo', 2);
    expect(finish(v)).toMatchObject({ floor: 2, decision: 'normal', tie: false });
  });

  it('a tie records floor 1 (anomaly found)', () => {
    const v = new ElevatorVote(['a', 'b']);
    v.cast('a', 1);
    v.cast('b', 2);
    expect(finish(v)).toMatchObject({ floor: 1, decision: 'anomaly', tie: true });
  });

  it('no votes at all is a tie that records floor 1', () => {
    const v = new ElevatorVote(['a', 'b']);
    v.cast('a', 2);
    v.setPlayers(['b']); // a leaves, taking the vote with them
    v.cast('b', 1);
    v.setPlayers(['b', 'c']);
    // force a vote with nobody voting: a fresh vote where the only voter leaves
    const empty = new ElevatorVote(['x']);
    empty.cast('x', 2);
    empty.setPlayers(['y']);
    const out = finish(empty);
    expect(out).toMatchObject({ floor: 1, decision: 'anomaly', tie: true });
    expect(out?.votes).toEqual({ y: null });
  });

  it('rejects votes after the end and from strangers', () => {
    const v = new ElevatorVote(['a']);
    expect(v.cast('nobody', 1)).toBe(false);
    v.cast('a', 1);
    finish(v);
    expect(v.cast('a', 2)).toBe(false);
  });

  it('keeps returning the same outcome after the end', () => {
    const v = new ElevatorVote(['a']);
    v.cast('a', 2);
    const first = finish(v);
    expect(v.update(1)).toBe(first);
  });

  it('is a single message-sized outcome with no hidden information', () => {
    const v = new ElevatorVote(['a', 'b']);
    v.cast('a', 1);
    const out = finish(v);
    expect(JSON.stringify(out)).not.toMatch(/anomalyId|hadAnomaly/);
  });
});

describe('hauntTargets', () => {
  const tie = { floor: 1 as const, decision: 'anomaly' as const, tie: true, votes: { a: 1 as const, b: 2 as const, c: null } };

  it('never haunts when the vote was not a tie', () => {
    const out = { ...tie, tie: false };
    expect(hauntTargets(out, true, () => 0)).toEqual([]);
    expect(hauntTargets(out, false, () => 0)).toEqual([]);
  });

  it('haunts only players whose own vote contradicts the map (true anomaly present)', () => {
    // anomaly present: floor 2 is wrong. c did not vote, so the recorded floor 1 applies: right.
    expect(hauntTargets(tie, true, () => 0)).toEqual(['b']);
  });

  it('haunts the floor-1 voters and non-voters when there is no anomaly', () => {
    expect(hauntTargets(tie, false, () => 0)).toEqual(['a', 'c']);
  });

  it('applies the 10% chance to each wrong player', () => {
    expect(hauntTargets(tie, false, () => 0.5)).toEqual([]);
    expect(hauntTargets(tie, false, () => 0.099)).toEqual(['a', 'c']);
    expect(hauntTargets(tie, false, () => 0.1)).toEqual([]);
  });
});

describe('ElevatorSpawn', () => {
  it('picks exactly one of the four approved elevators', () => {
    expect(ELEVATOR_IDS).toEqual(['ELEV-A', 'ELEV-B', 'ELEV-C', 'ELEV-D']);
    for (let round = 1; round <= 50; round += 1) expect(ELEVATOR_IDS).toContain(pickElevator(1, round));
  });

  it('is deterministic for the same seed and round', () => {
    for (let round = 1; round <= 20; round += 1) expect(pickElevator(5, round)).toBe(pickElevator(5, round));
  });

  it('eventually uses every location', () => {
    const seen = new Set<string>();
    for (let round = 1; round <= 200; round += 1) seen.add(pickElevator(9, round));
    expect(seen.size).toBe(4);
  });

  it('has a plan position for every id', () => {
    for (const id of ELEVATOR_IDS) {
      const marker = ELEVATOR_SPAWNS.find((e) => e.id === id);
      expect(elevatorPosition(id)).toEqual({ x: marker?.x, y: marker?.y });
    }
  });
});
