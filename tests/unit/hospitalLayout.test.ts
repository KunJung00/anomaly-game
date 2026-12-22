import { describe, expect, it } from 'vitest';
import {
  areaNameAtPlan,
  CORRIDORS,
  COURTYARD,
  DOORS,
  ELEVATOR_SPAWNS,
  GLASS_RUNS,
  MAP_DEPTH,
  MAP_WIDTH,
  planInsideBuilding,
  PLAYER_SPAWNS,
  ROOMS,
  WALL_RUNS,
} from '../../src/world/maps/abandoned-hospital/HospitalLayout';
import type { Rect } from '../../src/world/maps/abandoned-hospital/HospitalLayout';

const inside = (r: Rect, x: number, y: number): boolean => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
const overlaps = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
/** Two rectangles that share a stretch of an edge. */
const touches = (a: Rect, b: Rect): boolean =>
  ((a.x1 === b.x0 || b.x1 === a.x0) && a.y0 < b.y1 && b.y0 < a.y1) || ((a.y1 === b.y0 || b.y1 === a.y0) && a.x0 < b.x1 && b.x0 < a.x1);
const roomAt = (x: number, y: number) => ROOMS.find((r) => inside(r.rect, x, y));

describe('HospitalLayout (MAP_002)', () => {
  it('has 30 rooms across five zones', () => {
    expect(ROOMS).toHaveLength(30);
    const count = (zone: string) => ROOMS.filter((r) => r.zone === zone).length;
    expect([count('A'), count('B'), count('C'), count('D'), count('E')]).toEqual([5, 7, 6, 5, 7]);
  });

  it('uses unique room ids and names', () => {
    expect(new Set(ROOMS.map((r) => r.id)).size).toBe(30);
    expect(new Set(ROOMS.map((r) => r.name)).size).toBe(30);
  });

  it('keeps every room and corridor inside the 96 x 66 m footprint', () => {
    for (const { rect } of [...ROOMS, ...CORRIDORS]) {
      expect(rect.x0).toBeGreaterThanOrEqual(0);
      expect(rect.y0).toBeGreaterThanOrEqual(0);
      expect(rect.x1).toBeLessThanOrEqual(MAP_WIDTH);
      expect(rect.y1).toBeLessThanOrEqual(MAP_DEPTH);
    }
  });

  it('does not overlap rooms, except the Main Entrance inside Main Lobby', () => {
    for (let i = 0; i < ROOMS.length; i += 1) {
      for (let j = i + 1; j < ROOMS.length; j += 1) {
        const a = ROOMS[i];
        const b = ROOMS[j];
        const entranceInLobby =
          (a.id === 'MAIN_ENTRANCE' && b.id === 'MAIN_LOBBY') || (b.id === 'MAIN_ENTRANCE' && a.id === 'MAIN_LOBBY');
        if (!entranceInLobby) {
          expect(overlaps(a.rect, b.rect), `${a.id} overlaps ${b.id}`).toBe(false);
        }
      }
    }
  });

  it('does not overlap corridors with rooms', () => {
    for (const c of CORRIDORS) {
      for (const r of ROOMS) {
        expect(overlaps(c.rect, r.rect), `${c.id} overlaps ${r.id}`).toBe(false);
      }
    }
  });

  it('places the four elevator spawns in the approved rooms', () => {
    const where = Object.fromEntries(ELEVATOR_SPAWNS.map((e) => [e.id, roomAt(e.x, e.y)?.id]));
    expect(where).toEqual({
      'ELEV-A': 'RECEPTION',
      'ELEV-B': 'PATIENT_WARD_A',
      'ELEV-C': 'EXAMINATION_ROOM',
      'ELEV-D': 'MORGUE',
    });
  });

  it('places the four player spawns in Main Lobby, 20 m or more from ELEV-A', () => {
    const elevA = ELEVATOR_SPAWNS.find((e) => e.id === 'ELEV-A');
    expect(PLAYER_SPAWNS).toHaveLength(4);
    for (const p of PLAYER_SPAWNS) {
      expect(roomAt(p.x, p.y)?.id).toBe('MAIN_LOBBY');
      expect(Math.hypot(p.x - (elevA?.x ?? 0), p.y - (elevA?.y ?? 0))).toBeGreaterThanOrEqual(20);
    }
  });

  it('reaches every room and corridor from the Main Entrance through doors', () => {
    const nodes = [
      ...ROOMS.map((r) => ({ id: r.id, rect: r.rect })),
      ...CORRIDORS.map((c) => ({ id: c.id, rect: c.rect })),
    ];
    const links = new Map<string, Set<string>>(nodes.map((n) => [n.id, new Set<string>()]));
    for (const door of DOORS) {
      const probe = (offset: number) =>
        nodes.filter((n) =>
          door.orient === 'h' ? inside(n.rect, door.center, door.line + offset) : inside(n.rect, door.line + offset, door.center),
        );
      for (const a of probe(-0.01)) {
        for (const b of probe(0.01)) {
          links.get(a.id)?.add(b.id);
          links.get(b.id)?.add(a.id);
        }
      }
    }
    // corridor pieces that share an edge are open to each other
    for (const a of CORRIDORS) {
      for (const b of CORRIDORS) if (a !== b && touches(a.rect, b.rect)) links.get(a.id)?.add(b.id);
    }
    const seen = new Set<string>(['MAIN_ENTRANCE']);
    const queue = ['MAIN_ENTRANCE'];
    while (queue.length > 0) {
      const id = queue.shift() as string;
      for (const next of links.get(id) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    expect([...seen].sort()).toEqual(nodes.map((n) => n.id).sort());
  });

  it('leads into the restricted wing in exactly two places, both narrow', () => {
    const wing = new Set(['SC8', 'SC9', 'SC10', 'SC11']);
    const ways = CORRIDORS.filter((c) => !wing.has(c.id)).flatMap((c) =>
      CORRIDORS.filter((w) => wing.has(w.id) && touches(c.rect, w.rect)).map((w) => `${c.id}-${w.id}`),
    );
    expect(ways.sort()).toEqual(['MC1-SC10', 'SC12-SC8']);
    const spaceAt = (x: number, y: number) => roomAt(x, y)?.id ?? CORRIDORS.find((c) => inside(c.rect, x, y))?.id ?? '';
    const restricted = (id: string) => wing.has(id) || ROOMS.some((r) => r.id === id && r.zone === 'E');
    for (const d of DOORS) {
      const [a, b] = [-0.2, 0.2].map((o) => (d.orient === 'h' ? spaceAt(d.center, d.line + o) : spaceAt(d.line + o, d.center)));
      if (a && b) expect(restricted(a as string), `door between ${a} and ${b}`).toBe(restricted(b as string));
    }
  });

  it('walls the courtyard off with glass and keeps every corridor edge closed', () => {
    expect(CORRIDORS.some((c) => overlaps(c.rect, COURTYARD))).toBe(false);
    expect(ROOMS.some((r) => overlaps(r.rect, COURTYARD))).toBe(false);
    expect(planInsideBuilding(48, 27)).toBe(false);
    // walk along both sides of every corridor edge: outside must be a corridor, glass, a wall or a doorway
    for (const { id, rect: r } of CORRIDORS) {
      const check = (orient: 'h' | 'v', line: number, at: number, ox: number, oy: number): void => {
        const open = CORRIDORS.some((c) => inside(c.rect, ox, oy));
        const glass = inside(COURTYARD, ox, oy);
        const covers = (list: readonly { orient: string; line: number; from: number; to: number }[]) =>
          list.some((w) => w.orient === orient && w.line === line && w.from <= at && w.to >= at);
        const door = DOORS.some((d) => d.orient === orient && d.line === line && Math.abs(d.center - at) <= d.width / 2);
        expect(glass ? covers(GLASS_RUNS) : open ? !covers(WALL_RUNS) : covers(WALL_RUNS) || door, `${id} ${orient}${line}@${at}`).toBe(true);
      };
      for (let x = r.x0 + 0.13; x < r.x1; x += 0.25) {
        check('h', r.y0, x, x, r.y0 - 0.1);
        check('h', r.y1, x, x, r.y1 + 0.1);
      }
      for (let y = r.y0 + 0.13; y < r.y1; y += 0.25) {
        check('v', r.x0, y, r.x0 - 0.1, y);
        check('v', r.x1, y, r.x1 + 0.1, y);
      }
    }
  });

  it('cuts the exterior door through the south wall at the Main Entrance', () => {
    const south = WALL_RUNS.filter((w) => w.orient === 'h' && w.line === 0);
    const blocksDoor = south.some((w) => w.from < 46 && w.to > 46);
    expect(blocksDoor).toBe(false);
  });

  it('names rooms and corridors by plan position', () => {
    expect(areaNameAtPlan(25, 7)).toBe('Reception');
    expect(areaNameAtPlan(46, 3)).toBe('Main Entrance');
    expect(areaNameAtPlan(48, 18)).toBe('Main Corridor');
    expect(areaNameAtPlan(90, 5)).toBeNull();
  });
});
