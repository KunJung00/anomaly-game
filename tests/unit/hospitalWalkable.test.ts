import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { AbandonedHospital } from '../../src/world/maps/abandoned-hospital/AbandonedHospital';
import { CORRIDORS, ELEVATOR_SPAWNS, PLAYER_SPAWNS, ROOMS } from '../../src/world/maps/abandoned-hospital/HospitalLayout';
import { HOSPITAL_EVENTS } from '../../src/world/maps/abandoned-hospital/events/HospitalEventDefs';
import { ghostAnchors } from '../../src/hospital/ghosts/GhostAnchors';
import { nearElevatorDoor } from '../../src/hospital/elevator/ElevatorSpawn';
import type { ElevatorId } from '../../src/hospital/elevator/ElevatorSpawn';

const STEP = 0.25;
const key = (i: number, j: number): string => `${i},${j}`;

/** Flood the built map (its real colliders) from the first player spawn with a body as wide as a player. */
describe('MAP_002 on foot', () => {
  const reached = new Set<string>();
  const near = (x: number, y: number, radius: number): boolean => {
    for (let i = Math.ceil((x - radius) / STEP); i <= (x + radius) / STEP; i += 1) {
      for (let j = Math.ceil((y - radius) / STEP); j <= (y + radius) / STEP; j += 1) {
        if (reached.has(key(i, j)) && Math.hypot(i * STEP - x, j * STEP - y) <= radius) return true;
      }
    }
    return false;
  };

  afterAll(() => vi.unstubAllGlobals());

  beforeAll(async () => {
    // The map paints its textures on canvases; here every drawing call is a no-op.
    const ctx: unknown = new Proxy({}, { get: (_t, name) => (name === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({ addColorStop: () => undefined, width: 1 })), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    const physics = await PhysicsWorld.create();
    new AbandonedHospital(physics);
    physics.world.step();
    const R = physics.rapier;
    const body = new R.Cylinder(0.7, 0.35);
    const free = (i: number, j: number): boolean =>
      physics.world.intersectionWithShape({ x: i * STEP, y: 0.9, z: -j * STEP }, { x: 0, y: 0, z: 0, w: 1 }, body) === null;
    const start = PLAYER_SPAWNS[0]!;
    const queue: Array<[number, number]> = [[Math.round(start.x / STEP), Math.round(start.y / STEP)]];
    reached.add(key(...queue[0]!));
    for (let q = 0; q < queue.length; q += 1) {
      const [i, j] = queue[q]!;
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]] as const) {
        if (reached.has(key(a, b)) || !free(a, b)) continue;
        reached.add(key(a, b));
        queue.push([a, b]);
      }
    }
  }, 60000);

  it('reaches the middle part of every room and corridor', () => {
    for (const s of [...ROOMS, ...CORRIDORS]) {
      const { x0, x1, y0, y1 } = s.rect;
      let hit = 0;
      for (let x = Math.ceil(x0 + 0.5); x < x1; x += 1) for (let y = Math.ceil(y0 + 0.5); y < y1; y += 1) if (near(x, y, 0.2)) hit += 1;
      expect(hit / ((x1 - x0) * (y1 - y0)), s.id).toBeGreaterThan(0.2);
    }
  });

  it('never leaves the building or steps into the courtyard', () => {
    for (const k of reached) {
      const [x, y] = k.split(',').map((v) => Number(v) * STEP) as [number, number];
      const inside = [...ROOMS, ...CORRIDORS].some(({ rect: r }) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
      if (!inside) throw new Error(`a player can stand at ${x}, ${y}`);
    }
  });

  it('gets close enough to every event object, elevator and ghost spot', () => {
    for (const e of HOSPITAL_EVENTS) expect(near(e.x, e.y, Math.min(e.trigger.radius ?? 2.5, 2.5)), e.id).toBe(true);
    for (const e of ELEVATOR_SPAWNS) {
      const door = [...reached].some((k) => {
        const [x, y] = k.split(',').map((v) => Number(v) * STEP) as [number, number];
        return Math.hypot(x - e.x, y - e.y) < 4 && nearElevatorDoor(e.id as ElevatorId, x, y);
      });
      expect(door, e.id).toBe(true);
    }
    for (const s of [...ROOMS, ...CORRIDORS]) for (const a of ghostAnchors(s.id)) expect(near(a.x, a.y, 1), `${s.id} ghost ${a.x},${a.y}`).toBe(true);
  });
});
