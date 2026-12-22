import { BoxGeometry, Color, Group, HemisphereLight, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight } from 'three';
import type { BufferGeometry } from 'three';
import { CORRIDORS, COURTYARD_RING, DOORS, ROOMS, WALL_HEIGHT } from './HospitalLayout';
import type { Rect } from './HospitalLayout';
import { FIXTURES, flickerFactor, LIGHT_COLOR } from './HospitalLightingPlan';
import type { Fixture } from './HospitalLightingPlan';
import type { HospitalMaterials } from './HospitalMaterials';

/** Real point lights lent to the tubes nearest the player (a controlled number of dynamic lights). */
export const LIGHT_POOL_SIZE = 6;
/** Fill light everywhere, including the unlit rooms. */
const AMBIENT_INTENSITY = 0.28;
/** Ambient multiplier at the highest brightness setting: unlit corridors become readable, but stay dark. */
const MAX_BRIGHTNESS = 8;
const LIGHT_INTENSITY = 14;
const LIGHT_DISTANCE = 10;
const OFF_COLOR = new Color(0x15181a);
const ZONE_COLOR = new Map<string, Color>(Object.entries(LIGHT_COLOR).map(([zone, hex]) => [zone, new Color(hex)]));
/** Fixtures outside the player's own room only get a real light when they are this close (metres). */
const NEIGHBOUR_RANGE = 7;
/** Across the courtyard glass the player sees the far corridors, so their tubes may be lit from this far (metres). */
const COURTYARD_RANGE = 24;
/** How far light spills out of a lit room's door (metres). */
const LEAK_LENGTH = 2.8;
const RAMP_SPEED = 7;

interface FixtureView {
  readonly def: Fixture;
  readonly material: MeshBasicMaterial;
  /** Brightness 0 to 1 after flicker and events. */
  level: number;
}

interface PoolLight {
  readonly light: PointLight;
  fixture: number;
  current: number;
}

interface Override {
  readonly kind: 'flicker' | 'off';
  until: number;
}

const rectHas = (r: Rect, x: number, y: number): boolean => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;

/** Id of the room or corridor under a plan position, or null. */
export function spaceIdAt(x: number, y: number): string | null {
  const room = ROOMS.find((r) => rectHas(r.rect, x, y));
  if (room) return room.id === 'MAIN_ENTRANCE' ? 'MAIN_LOBBY' : room.id;
  return CORRIDORS.find((c) => rectHas(c.rect, x, y))?.id ?? null;
}

/**
 * HospitalLighting — ceiling tubes (emissive panels), a small pool of real point lights that follows the
 * player, light leaking out of lit rooms through their doors, and hooks for light events.
 *
 * Performance: about 80 panels share one geometry; at most LIGHT_POOL_SIZE point lights are live at once and
 * none cast shadows (shadows are reserved for the flashlight).
 */
export class HospitalLighting {
  readonly root = new Group();

  private readonly views: FixtureView[] = [];
  private readonly pool: PoolLight[] = [];
  private readonly overrides = new Map<string, Override>();
  private readonly leaks = new Map<string, Mesh[]>();
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: MeshBasicMaterial[] = [];
  private readonly ambient: HemisphereLight;
  private elapsed = 0;

  constructor(materials: HospitalMaterials) {
    this.root.name = 'AbandonedHospitalLighting';
    this.ambient = new HemisphereLight(0x8fa3a8, 0x101214, AMBIENT_INTENSITY);
    this.root.add(this.ambient);

    const panel = new BoxGeometry(1.2, 0.05, 0.4);
    this.geometries.push(panel);
    for (const def of FIXTURES) {
      const material = new MeshBasicMaterial({ color: OFF_COLOR });
      this.materials.push(material);
      const mesh = new Mesh(panel, material);
      mesh.position.set(def.x, WALL_HEIGHT - 0.05, -def.y);
      this.root.add(mesh);
      this.views.push({ def, material, level: def.working ? 1 : 0 });
    }

    for (let i = 0; i < LIGHT_POOL_SIZE; i += 1) {
      const light = new PointLight(0xffffff, 0, LIGHT_DISTANCE, 2);
      light.castShadow = false;
      this.root.add(light);
      this.pool.push({ light, fixture: -1, current: 0 });
    }
    this.buildLeaks(materials);
  }

  /** Player setting: raises the ambient fill only, from 0 (as designed) to 1; tubes and flashlight stay the same. */
  setBrightness(boost: number): void {
    this.ambient.intensity = AMBIENT_INTENSITY * (1 + (MAX_BRIGHTNESS - 1) * boost);
  }

  /** Make a room or corridor's lights flicker for `seconds`. */
  flickerSpace(spaceId: string, seconds: number): void {
    this.overrides.set(spaceId, { kind: 'flicker', until: this.elapsed + seconds });
  }

  /** Switch a room or corridor's lights off for `seconds`. */
  blackoutSpace(spaceId: string, seconds: number): void {
    this.overrides.set(spaceId, { kind: 'off', until: this.elapsed + seconds });
  }

  /** Brightness (0 to 1) of a space right now: the strongest of its tubes. */
  levelOf(spaceId: string): number {
    let best = 0;
    for (const v of this.views) if (v.def.spaceId === spaceId) best = Math.max(best, v.level);
    return best;
  }

  get activeLights(): number {
    return this.pool.filter((p) => p.light.intensity > 0.01).length;
  }

  /** Call once per frame. `player` is in plan coordinates. */
  update(dt: number, elapsed: number, player: { x: number; y: number }): void {
    this.elapsed = elapsed;
    for (const [space, o] of this.overrides) if (elapsed >= o.until) this.overrides.delete(space);

    for (const v of this.views) {
      let level = v.def.working ? 1 : 0;
      const o = this.overrides.get(v.def.spaceId);
      if (o?.kind === 'off') level = 0;
      else if (o?.kind === 'flicker') level = level > 0 ? flickerFactor(v.def.seed + 17, elapsed * 2.2) : flickerFactor(v.def.seed + 17, elapsed * 2.2) * 0.6;
      else if (v.def.flickers) level *= flickerFactor(v.def.seed, elapsed);
      v.level = level;
      v.material.color.copy(OFF_COLOR).lerp(ZONE_COLOR.get(v.def.zone) ?? OFF_COLOR, level);
    }

    this.assignPool(player);
    const blend = Math.min(1, dt * RAMP_SPEED);
    for (const p of this.pool) {
      const v = this.views[p.fixture];
      const target = v ? LIGHT_INTENSITY * v.level : 0;
      p.current += (target - p.current) * blend;
      p.light.intensity = p.current;
    }
    for (const [space, meshes] of this.leaks) {
      const lit = this.levelOf(space) > 0.3;
      for (const m of meshes) m.visible = lit;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.ambient.dispose();
    this.pool.forEach((p) => p.light.dispose());
  }

  /** Give the pool lights to the tubes that matter most: the player's own room first, then close neighbours. */
  private assignPool(player: { x: number; y: number }): void {
    const here = spaceIdAt(player.x, player.y);
    const byCourtyard = here !== null && COURTYARD_RING.includes(here);
    const scored: Array<{ index: number; score: number }> = [];
    this.views.forEach((v, index) => {
      if (!v.def.working || v.level <= 0.01) return;
      const dist = Math.hypot(v.def.x - player.x, v.def.y - player.y);
      const sameSpace = v.def.spaceId === here;
      const range = byCourtyard && COURTYARD_RING.includes(v.def.spaceId) ? COURTYARD_RANGE : NEIGHBOUR_RANGE;
      if (!sameSpace && dist > range) return;
      scored.push({ index, score: dist + (sameSpace ? 0 : 5) });
    });
    scored.sort((a, b) => a.score - b.score);
    const wanted = scored.slice(0, LIGHT_POOL_SIZE).map((s) => s.index);

    const free: PoolLight[] = [];
    const kept = new Set<number>();
    for (const p of this.pool) {
      if (wanted.includes(p.fixture) && !kept.has(p.fixture)) kept.add(p.fixture);
      else free.push(p);
    }
    for (const index of wanted) {
      if (kept.has(index)) continue;
      const p = free.pop();
      if (!p) break;
      const v = this.views[index];
      if (!v) continue;
      p.fixture = index;
      p.current = 0;
      p.light.color.setHex(LIGHT_COLOR[v.def.zone]);
      p.light.position.set(v.def.x, WALL_HEIGHT - 0.4, -v.def.y);
    }
    for (const p of free) p.fixture = -1;
  }

  /** A pale strip of light on the corridor floor in front of each door of a lit room. */
  private buildLeaks(materials: HospitalMaterials): void {
    const strip = new PlaneGeometry(1, 1);
    strip.rotateX(-Math.PI / 2);
    this.geometries.push(strip);
    for (const door of DOORS) {
      const probe = (offset: number): string | null =>
        door.orient === 'h' ? spaceIdAt(door.center, door.line + offset) : spaceIdAt(door.line + offset, door.center);
      const a = probe(-0.2);
      const b = probe(0.2);
      if (!a || !b) continue;
      const aCorridor = CORRIDORS.some((c) => c.id === a);
      const bCorridor = CORRIDORS.some((c) => c.id === b);
      if (aCorridor === bCorridor) continue;
      const room = aCorridor ? b : a;
      const towardCorridor = aCorridor ? -1 : 1;
      const mesh = new Mesh(strip, materials.leak);
      // The strip stops at the far wall of a narrow corridor.
      const across = CORRIDORS.find((c) => c.id === (aCorridor ? a : b))?.rect;
      const depth = !across ? LEAK_LENGTH : door.orient === 'h' ? across.y1 - across.y0 : across.x1 - across.x0;
      const length = Math.min(LEAK_LENGTH, depth - 0.2);
      const width = door.width + 0.6;
      if (door.orient === 'h') {
        mesh.scale.set(width, 1, length);
        mesh.position.set(door.center, 0.03, -(door.line + (towardCorridor * length) / 2));
      } else {
        mesh.scale.set(length, 1, width);
        mesh.position.set(door.line + (towardCorridor * length) / 2, 0.03, -door.center);
      }
      this.root.add(mesh);
      const list = this.leaks.get(room);
      if (list) list.push(mesh);
      else this.leaks.set(room, [mesh]);
    }
  }
}
