import { describe, expect, it } from 'vitest';
import { CORRIDORS, DOORS, ELEVATOR_SPAWNS, PLAYER_SPAWNS, ROOMS } from '../../src/world/maps/abandoned-hospital/HospitalLayout';
import { CORRIDOR_PROPS, PROPS_BY_ROOM } from '../../src/world/maps/abandoned-hospital/HospitalPlacements';
import { ELEVATOR_FACING } from '../../src/hospital/elevator/ElevatorSpawn';
import type { ElevatorId } from '../../src/hospital/elevator/ElevatorSpawn';
import { FOOTPRINTS, partsOf, placementBounds } from '../../src/world/maps/abandoned-hospital/HospitalProps';
import type { PropKind } from '../../src/world/maps/abandoned-hospital/HospitalProps';

const WALL_INNER = 0.15; // half the wall thickness
const roomOf = (id: string) => ROOMS.find((r) => r.id === id);

interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
const overlaps = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

const inRooms = Object.entries(PROPS_BY_ROOM).flatMap(([roomId, list]) => list.map((p) => ({ roomId, p })));
const inCorridors = CORRIDOR_PROPS.map((p) => ({ roomId: 'corridor', p }));
const all = [...inRooms, ...inCorridors];

describe('Hospital props', () => {
  it('gives every one of the 30 rooms at least two props', () => {
    for (const room of ROOMS) {
      expect(PROPS_BY_ROOM[room.id]?.length ?? 0, room.id).toBeGreaterThanOrEqual(2);
    }
    expect(Object.keys(PROPS_BY_ROOM).sort()).toEqual(ROOMS.map((r) => r.id).sort());
  });

  it('keeps every prop inside its own room', () => {
    for (const { roomId, p } of inRooms) {
      const r = roomOf(roomId)?.rect;
      expect(r, roomId).toBeDefined();
      if (!r) continue;
      const b = placementBounds(p);
      expect(b.x0, `${roomId} ${p.kind} west`).toBeGreaterThanOrEqual(r.x0 + WALL_INNER - 1e-6);
      expect(b.x1, `${roomId} ${p.kind} east`).toBeLessThanOrEqual(r.x1 - WALL_INNER + 1e-6);
      expect(b.y0, `${roomId} ${p.kind} south`).toBeGreaterThanOrEqual(r.y0 + WALL_INNER - 1e-6);
      expect(b.y1, `${roomId} ${p.kind} north`).toBeLessThanOrEqual(r.y1 - WALL_INNER + 1e-6);
    }
  });

  it('keeps clear of the Main Entrance walls inside Main Lobby', () => {
    const entrance = roomOf('MAIN_ENTRANCE')?.rect;
    expect(entrance).toBeDefined();
    if (!entrance) return;
    const zone = { x0: entrance.x0 - 0.4, x1: entrance.x1 + 0.4, y0: entrance.y0, y1: entrance.y1 + 0.4 };
    for (const p of PROPS_BY_ROOM.MAIN_LOBBY ?? []) {
      expect(overlaps(placementBounds(p), zone), `lobby ${p.kind}`).toBe(false);
    }
  });

  it('leaves every door clear of floor props', () => {
    for (const door of DOORS) {
      const half = door.width / 2 + 0.4;
      const zone: Box =
        door.orient === 'h'
          ? { x0: door.center - half, x1: door.center + half, y0: door.line - 1.5, y1: door.line + 1.5 }
          : { x0: door.line - 1.5, x1: door.line + 1.5, y0: door.center - half, y1: door.center + half };
      for (const { roomId, p } of all) {
        if (FOOTPRINTS[p.kind].floating) continue;
        expect(overlaps(placementBounds(p), zone), `${roomId} ${p.kind} blocks door ${door.orient}${door.line}@${door.center}`).toBe(false);
      }
    }
  });

  it('keeps elevator and player spawns clear', () => {
    for (const m of [...ELEVATOR_SPAWNS, ...PLAYER_SPAWNS]) {
      const zone: Box = { x0: m.x - 1.2, x1: m.x + 1.2, y0: m.y - 1.2, y1: m.y + 1.2 };
      for (const { roomId, p } of all) {
        if (FOOTPRINTS[p.kind].floating) continue;
        expect(overlaps(placementBounds(p), zone), `${roomId} ${p.kind} covers ${m.id}`).toBe(false);
      }
    }
  });

  it('leaves room for the elevator cab and the space in front of its door at every spawn', () => {
    for (const e of ELEVATOR_SPAWNS) {
      const north = ELEVATOR_FACING[e.id as ElevatorId] === 'N';
      const zone: Box = { x0: e.x - 1.3, x1: e.x + 1.3, y0: e.y - 1.3 - (north ? 0 : 1.6), y1: e.y + 1.3 + (north ? 1.6 : 0) };
      for (const { roomId, p } of all) {
        if (FOOTPRINTS[p.kind].floating) continue;
        expect(overlaps(placementBounds(p), zone), `${roomId} ${p.kind} is in the way of ${e.id}`).toBe(false);
      }
    }
  });

  it('does not let solid props overlap each other', () => {
    const solid = all.filter(({ p }) => FOOTPRINTS[p.kind].collide);
    for (let i = 0; i < solid.length; i += 1) {
      for (let j = i + 1; j < solid.length; j += 1) {
        const a = solid[i];
        const b = solid[j];
        if (!a || !b) continue;
        const ba = placementBounds(a.p);
        const bb = placementBounds(b.p);
        // shrink slightly so props that touch side by side are fine
        const shrink = (box: Box): Box => ({ x0: box.x0 + 0.02, x1: box.x1 - 0.02, y0: box.y0 + 0.02, y1: box.y1 - 0.02 });
        expect(overlaps(shrink(ba), shrink(bb)), `${a.roomId} ${a.p.kind} overlaps ${b.roomId} ${b.p.kind}`).toBe(false);
      }
    }
  });

  it('keeps the hidden corridor props inside a corridor', () => {
    expect(CORRIDOR_PROPS.length).toBeGreaterThan(0);
    for (const p of CORRIDOR_PROPS) {
      expect(p.hidden, p.target).toBe(true);
      const b = placementBounds(p);
      const home = CORRIDORS.find((c) => b.x0 >= c.rect.x0 && b.x1 <= c.rect.x1 && b.y0 >= c.rect.y0 + WALL_INNER && b.y1 <= c.rect.y1 - WALL_INNER);
      expect(home, `${p.target} is not inside a corridor`).toBeDefined();
    }
  });

  it('puts a mirror in the three Reflection rooms', () => {
    for (const id of ['STAFF_LOCKER_ROOM', 'DOCTOR_OFFICE', 'PATIENT_ROOM_01']) {
      expect(PROPS_BY_ROOM[id]?.some((p) => p.kind === 'mirror'), id).toBe(true);
    }
  });

  it('builds every prop kind from parts', () => {
    for (const kind of Object.keys(FOOTPRINTS) as PropKind[]) {
      expect(partsOf(kind, 0).length, kind).toBeGreaterThan(0);
      expect(partsOf(kind, 1).length, kind).toBeGreaterThan(0);
    }
  });
});
