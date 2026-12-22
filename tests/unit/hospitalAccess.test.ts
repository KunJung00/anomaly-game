import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRng } from '../../src/core/Random';
import { DEFAULT_RULES } from '../../src/gameplay/GameRules';
import { ELEVATOR_IDS, elevatorPosition, pickElevator } from '../../src/hospital/elevator/ElevatorSpawn';
import { GHOST_BY_ID } from '../../src/hospital/ghosts/GhostCatalog';
import type { GhostId } from '../../src/hospital/ghosts/GhostCatalog';
import { GhostScheduler } from '../../src/hospital/ghosts/GhostScheduler';
import { HospitalMultiplayerGame } from '../../src/multiplayer/HospitalMultiplayerGame';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { AbandonedHospital } from '../../src/world/maps/abandoned-hospital/AbandonedHospital';
import { anomalyReachable, isSpaceOpen, LOCKABLE_ROOMS, openRoomCount, pickFocus, pickOpenRooms } from '../../src/world/maps/abandoned-hospital/HospitalAccess';
import type { OpenRooms } from '../../src/world/maps/abandoned-hospital/HospitalAccess';
import { HOSPITAL_ANOMALIES } from '../../src/world/maps/abandoned-hospital/HospitalAnomalies';
import { PLAYER_SPAWNS, ROOMS, spaceIdAt } from '../../src/world/maps/abandoned-hospital/HospitalLayout';

const roundOf = (seed: number, rooms: number, focus = HOSPITAL_ANOMALIES[seed % HOSPITAL_ANOMALIES.length]!) =>
  pickOpenRooms({ seed, roundNumber: 1 + (seed % 6), rooms, elevator: ELEVATOR_IDS[seed % 4]!, focus });

describe('open rooms of a round', () => {
  it('opens more rooms for more players', () => {
    expect([1, 2, 3, 4].map(openRoomCount)).toEqual([8, 12, 16, 20]);
    expect(openRoomCount(0)).toBe(8);
    expect(openRoomCount(9)).toBe(20);
  });

  it('always opens the elevator room, a place for the anomaly, and the way there', () => {
    for (let seed = 1; seed <= 1500; seed += 1) {
      const players = 1 + (seed % 4);
      const focus = HOSPITAL_ANOMALIES[seed % HOSPITAL_ANOMALIES.length]!;
      const open = roundOf(seed, openRoomCount(players), focus);
      expect(open.size).toBe(openRoomCount(players));
      const cab = elevatorPosition(ELEVATOR_IDS[seed % 4]!);
      expect(open.has(spaceIdAt(cab.x, cab.y)!)).toBe(true);
      expect(anomalyReachable(focus, open), focus.id).toBe(true);
      if (open.has('COLD_STORAGE')) expect(open.has('MORGUE')).toBe(true);
    }
  });

  it('is the same for the same round and differs between rounds', () => {
    expect([...roundOf(7, 8)]).toEqual([...roundOf(7, 8)]);
    const seen = new Set(Array.from({ length: 30 }, (_, i) => [...roundOf(4 * i, 8, HOSPITAL_ANOMALIES[0])].sort().join()));
    expect(seen.size).toBeGreaterThan(25);
  });

  it('never hints at the answer: rounds with and without an anomaly open every room equally often', () => {
    const share = (anomalyChance: number): Map<string, number> => {
      const count = new Map<string, number>(LOCKABLE_ROOMS.map((id) => [id, 0]));
      const games = 3000;
      for (let seed = 1; seed <= games; seed += 1) {
        const m = new HospitalMultiplayerGame({ ...DEFAULT_RULES, seed, anomalyChance }, ['a', 'b'], 0).roundStart();
        for (const id of m.openRooms!) count.set(id, count.get(id)! + 1 / games);
      }
      return count;
    };
    const [withIt, without] = [share(1), share(0)];
    for (const id of LOCKABLE_ROOMS) expect(Math.abs(withIt.get(id)! - without.get(id)!), id).toBeLessThan(0.05);
  });

  it('a replaced anomaly stays inside the rooms that are already open', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const g = new HospitalMultiplayerGame({ ...DEFAULT_RULES, seed, anomalyChance: 1 }, ['a', 'b'], 0);
      const open = g.roundStart().openRooms!;
      g.reportAnomalyFailed('a', 1);
      g.reportAnomalyFailed('b', 1);
      expect(g.roundStart().revision).toBe(1);
      expect(g.roundStart().openRooms).toEqual(open);
      const def = HOSPITAL_ANOMALIES.find((d) => d.id === g.currentAnomalyId);
      if (def) expect(anomalyReachable(def, new Set(open))).toBe(true);
    }
  });

  it('a ghost only appears in open rooms', () => {
    const open = new Set(['EMERGENCY_ROOM', 'EXAMINATION_ROOM']);
    for (const ghostId of ['crawler', 'doctor', 'faceless'] as GhostId[]) {
      const s = new GhostScheduler(3);
      let seen = 0;
      for (let i = 0; i < 1200; i += 1) {
        const e = s.update(0.5, { exploring: true, ghostId, players: [{ id: 'p', x: 55, y: 5 }], isOpen: (id) => isSpaceOpen(open, id) });
        if (!e) continue;
        seen += 1;
        expect(isSpaceOpen(open, e.spaceId), e.spaceId).toBe(true);
        expect(GHOST_BY_ID.get(ghostId)!.spaces).toContain(e.spaceId);
      }
      expect(seen).toBeGreaterThan(3);
    }
  });
});

describe('boarded-up doors in the built map', () => {
  let hospital: AbandonedHospital;
  let physics: PhysicsWorld;
  afterAll(() => vi.unstubAllGlobals());
  beforeAll(async () => {
    const ctx: unknown = new Proxy({}, { get: (_t, name) => (name === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({ addColorStop: () => undefined, width: 1 })), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    physics = await PhysicsWorld.create();
    hospital = new AbandonedHospital(physics);
  }, 60000);

  /** Rooms a body as wide as a player can walk into from the first spawn. */
  const walkInto = (open: OpenRooms): Set<string> => {
    hospital.setOpenRooms(open);
    physics.world.step();
    const S = 0.5;
    const body = new physics.rapier.Cylinder(0.7, 0.35);
    const free = (i: number, j: number): boolean => physics.world.intersectionWithShape({ x: i * S, y: 0.9, z: -j * S }, { x: 0, y: 0, z: 0, w: 1 }, body) === null;
    const queue: Array<[number, number]> = [[Math.round(PLAYER_SPAWNS[0]!.x / S), Math.round(PLAYER_SPAWNS[0]!.y / S)]];
    const seen = new Set([String(queue[0])]);
    const rooms = new Set<string>();
    for (let q = 0; q < queue.length; q += 1) {
      const [i, j] = queue[q]!;
      const room = ROOMS.find(({ rect: r }) => i * S > r.x0 + 1 && i * S < r.x1 - 1 && j * S > r.y0 + 1 && j * S < r.y1 - 1);
      if (room && LOCKABLE_ROOMS.includes(room.id)) rooms.add(room.id);
      for (const n of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]] as Array<[number, number]>) {
        if (seen.has(String(n)) || !free(...n)) continue;
        seen.add(String(n));
        queue.push(n);
      }
    }
    return rooms;
  };

  it('lets the player into every open room and into no other', () => {
    const rng = createRng(11);
    for (const [round, rooms] of [[1, 8], [2, 12], [3, 20]] as const) {
      const open = pickOpenRooms({ seed: 5, roundNumber: round, rooms, elevator: pickElevator(5, round), focus: pickFocus(HOSPITAL_ANOMALIES, round, rng) });
      expect([...walkInto(open)].sort()).toEqual([...open].sort());
    }
    expect(walkInto(new Set(LOCKABLE_ROOMS)).size).toBe(LOCKABLE_ROOMS.length);
  }, 60000);
});
