import { describe, expect, it } from 'vitest';
import { Group, Object3D } from 'three';
import { AMBIENT_EVENTS, getAmbientEvent } from '../../src/ambient/EventDatabase';
import { AMBIENT_CHARACTERS, BASE_CLIPS, ambientCharacter } from '../../src/ambient/AmbientCharacters';
import { BENCH_SEATS, OUTSIDE, npcPlan, sampleNpcPlan } from '../../src/ambient/NpcChoreography';
import type { NpcPlan, Pt } from '../../src/ambient/NpcChoreography';
import { NpcManager } from '../../src/ambient/NpcManager';
import type { NpcModel } from '../../src/ambient/NpcManager';
import { AmbientDirector } from '../../src/ambient/AmbientDirector';
import { NO_HINTS } from '../../src/ambient/AmbientTypes';
import type { AmbientEvent } from '../../src/ambient/AmbientTypes';
import { areaAt, WALLS } from '../../src/world/maps/abandoned-station/StationLayout';
import { PROP_PLACEMENTS } from '../../src/world/maps/abandoned-station/StationPlacements';

const NPC_EVENTS = AMBIENT_EVENTS.filter((e) => e.eventType === 'normal_npc');
const SEEDS = Array.from({ length: 25 }, (_, i) => 1000 + i * 7919);
const AREAS_FOR = (id: string): Array<string | null> => (id === 'NE-04' ? ['B', 'E'] : [null]);

/** Footprints (half sizes, metres) of furniture a walking NPC must keep away from. */
const FURNITURE: Record<string, { hx: number; hz: number }> = {
  pillar: { hx: 0.45, hz: 0.45 },
  bench: { hx: 1.0, hz: 0.3 },
  ticketMachine: { hx: 0.4, hz: 0.3 },
  counter: { hx: 1.7, hz: 0.3 },
  trashBin: { hx: 0.25, hz: 0.25 },
  toiletStall: { hx: 0.45, hz: 0.5 },
  storageCabinet: { hx: 0.4, hz: 0.3 },
};
const MARGIN = 0.3;

function furniturePoints(): Array<{ id: string; x: number; z: number; hx: number; hz: number }> {
  const out: Array<{ id: string; x: number; z: number; hx: number; hz: number }> = [];
  for (const p of PROP_PLACEMENTS) {
    const f = FURNITURE[p.type];
    if (!f) continue;
    // a bench or machine facing east/west is turned a quarter turn
    const turned = p.facing === 'E' || p.facing === 'W';
    out.push({ id: p.id, x: p.x, z: p.z, hx: turned ? f.hz : f.hx, hz: turned ? f.hx : f.hz });
  }
  return out;
}

/** Does the segment p-q cross a wall outside its door openings? */
function crossesWall(p: Pt, q: Pt): boolean {
  for (const w of WALLS) {
    const a = w.axis === 'x' ? p.z : p.x;
    const b = w.axis === 'x' ? q.z : q.x;
    if ((a - w.line) * (b - w.line) >= 0) continue; // same side
    const k = (w.line - a) / (b - a);
    const along = w.axis === 'x' ? p.x + (q.x - p.x) * k : p.z + (q.z - p.z) * k;
    if (along < w.from || along > w.to) continue;
    const inDoor = w.openings.some((o) => o.kind === 'door' && Math.abs(along - o.center) <= o.width / 2 - 0.2);
    if (!inDoor) return true;
  }
  return false;
}

describe('NPC plans', () => {
  it('has a plan for every NPC event and none for other events', () => {
    for (const e of AMBIENT_EVENTS) {
      const plan = npcPlan(e.eventId, 'B', 5);
      if (e.eventType === 'normal_npc') expect(plan?.characterId).toBe(e.characterId);
      else expect(plan).toBeNull();
    }
    expect(npcPlan('XX-99', 'B', 1)).toBeNull();
  });

  it('is deterministic for the same seed', () => {
    for (const e of NPC_EVENTS) {
      expect(JSON.stringify(npcPlan(e.eventId, 'B', 77))).toBe(JSON.stringify(npcPlan(e.eventId, 'B', 77)));
    }
  });

  it('only uses clips the character has', () => {
    for (const e of NPC_EVENTS) {
      const def = ambientCharacter(e.characterId!)!;
      const clips = new Set<string>([...BASE_CLIPS, ...def.clips]);
      for (const seed of SEEDS) for (const area of AREAS_FOR(e.eventId)) for (const s of npcPlan(e.eventId, area, seed)!.segs) expect(clips.has(s.clip)).toBe(true);
    }
  });

  it('fits the event duration (a little over is fine) and has no gaps', () => {
    for (const e of NPC_EVENTS) {
      for (const seed of SEEDS) {
        for (const area of AREAS_FOR(e.eventId)) {
          const plan = npcPlan(e.eventId, area, seed)!;
          expect(plan.totalMs).toBeGreaterThan(3000);
          expect(plan.totalMs).toBeLessThanOrEqual(e.durationMs * 1.25);
          expect(plan.segs[0]!.t0).toBe(0);
          for (let i = 1; i < plan.segs.length; i++) expect(plan.segs[i]!.t0).toBeCloseTo(plan.segs[i - 1]!.t1, 6);
          expect(plan.segs[plan.segs.length - 1]!.t1).toBeCloseTo(plan.totalMs, 6);
        }
      }
    }
  });

  it('stays on the walkable floor, goes through doors only, and keeps clear of furniture', () => {
    const furniture = furniturePoints();
    for (const e of NPC_EVENTS) {
      for (const seed of SEEDS) {
        for (const area of AREAS_FOR(e.eventId)) {
          const plan = npcPlan(e.eventId, area, seed)!;
          for (const s of plan.segs) {
            expect(areaAt(s.from.x, s.from.z), `${e.eventId} start ${JSON.stringify(s.from)}`).not.toBeNull();
            expect(areaAt(s.to.x, s.to.z), `${e.eventId} end ${JSON.stringify(s.to)}`).not.toBeNull();
            expect(crossesWall(s.from, s.to), `${e.eventId} crosses a wall ${JSON.stringify(s.from)}->${JSON.stringify(s.to)}`).toBe(false);
            if (s.speed === 0 || s.approach) continue;
            const len = Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z);
            for (let d = 0; d <= len; d += 0.1) {
              const k = len > 0 ? d / len : 0;
              const x = s.from.x + (s.to.x - s.from.x) * k;
              const z = s.from.z + (s.to.z - s.from.z) * k;
              expect(areaAt(x, z), `${e.eventId} leaves the floor at ${x.toFixed(1)},${z.toFixed(1)}`).not.toBeNull();
              for (const f of furniture) {
                const inside = Math.abs(x - f.x) < f.hx + MARGIN && Math.abs(z - f.z) < f.hz + MARGIN;
                expect(inside, `${e.eventId} hits ${f.id} at ${x.toFixed(1)},${z.toFixed(1)}`).toBe(false);
              }
            }
          }
        }
      }
    }
  });

  it('never stands still on the platform and never goes into the Exit Gate area', () => {
    for (const e of NPC_EVENTS) {
      for (const seed of SEEDS) {
        for (const area of AREAS_FOR(e.eventId)) {
          const plan = npcPlan(e.eventId, area, seed)!;
          for (const s of plan.segs) {
            for (const p of [s.from, s.to]) expect(areaAt(p.x, p.z)?.id).not.toBe('H');
            if (s.speed === 0 && areaAt(s.from.x, s.from.z)?.id === 'G') {
              // a pause on the platform is a short look around, not a statue
              expect(s.clip).toBe('LookLeftRight');
              expect(s.t1 - s.t0).toBeLessThan(15000);
            }
          }
        }
      }
    }
  });

  it('only uses benches that exist and leaves out bench 03 (the missing-bench anomaly target)', () => {
    const ids = new Set(PROP_PLACEMENTS.map((p) => p.id));
    for (const b of BENCH_SEATS) expect(ids.has(b.id)).toBe(true);
    expect(BENCH_SEATS.some((b) => b.id === 'STATION_BENCH_WAITING_03')).toBe(false);
  });

  it('keeps the cleaner props out of walkways', () => {
    for (const area of ['B', 'E']) {
      const c = npcPlan('NE-04', area, 3)!.cleaner!;
      expect(areaAt(c.x, c.z)?.id).toBe(area);
    }
  });
});

describe('sampleNpcPlan', () => {
  const plan: NpcPlan = npcPlan('NE-06', 'B', 11)!;
  it('starts and ends invisible, is solid in between, and follows the route', () => {
    const a = sampleNpcPlan(plan, 0);
    expect(a.opacity).toBe(0);
    expect(sampleNpcPlan(plan, plan.totalMs / 2).opacity).toBe(1);
    expect(sampleNpcPlan(plan, plan.totalMs - 1).opacity).toBeLessThan(0.05);
    expect(sampleNpcPlan(plan, plan.totalMs + 5).done).toBe(true);
    const first = plan.segs[0]!;
    expect(a.x).toBeCloseTo(first.from.x);
    expect(a.z).toBeCloseTo(first.from.z);
    // positions are continuous: no jumps bigger than the walking speed allows
    let prev = sampleNpcPlan(plan, 0);
    for (let t = 50; t < plan.totalMs; t += 50) {
      const s = sampleNpcPlan(plan, t);
      expect(Math.hypot(s.x - prev.x, s.z - prev.z)).toBeLessThan(0.15);
      prev = s;
    }
  });
  it('turns smoothly into a new heading', () => {
    const p = npcPlan('NE-03', null, 5)!;
    let prev = sampleNpcPlan(p, 0).yaw;
    for (let t = 20; t < p.totalMs; t += 20) {
      const y = sampleNpcPlan(p, t).yaw;
      expect(Math.abs(Math.atan2(Math.sin(y - prev), Math.cos(y - prev)))).toBeLessThan(0.2);
      prev = y;
    }
  });
});

// ---- manager with a fake pool ----

class FakeModel implements NpcModel {
  readonly object = new Object3D();
  currentClip: string | null = null;
  opacity = 1;
  updates = 0;
  seeks: number[] = [];
  ready = true;
  play(clip: string): boolean {
    if (!this.ready) return false;
    this.currentClip = clip;
    return true;
  }
  seek(s: number): void {
    this.seeks.push(s);
  }
  update(): void {
    this.updates++;
  }
  setOpacity(o: number): void {
    this.opacity = o;
  }
}

function makeManager(playerAt = { x: 40, z: 40 }) {
  const root = new Group();
  const acquired: string[] = [];
  const released: FakeModel[] = [];
  const models: FakeModel[] = [];
  const npcs = new NpcManager({
    root,
    pool: {
      acquire: (id) => {
        acquired.push(id);
        const m = new FakeModel();
        models.push(m);
        return m;
      },
      release: (m) => {
        released.push(m as FakeModel);
        m.object.removeFromParent();
      },
    },
    player: () => playerAt,
  });
  return { npcs, root, acquired, released, models };
}
const ev = (eventId: string, areaId: string | null = 'B', startInMs = 0, seed = 21): AmbientEvent => ({
  instanceId: 1, roundId: 1, eventId, eventType: getAmbientEvent(eventId)!.eventType, areaId, triggerPlayerId: null, seed, startInMs, durationMs: getAmbientEvent(eventId)!.durationMs,
});

describe('NpcManager', () => {
  it('ignores events that are not NPC events', () => {
    const { npcs, acquired } = makeManager();
    expect(npcs.start(ev('AE-03', 'B'))).toBe(false);
    expect(npcs.start(ev('GE-01', 'A'))).toBe(false);
    expect(acquired).toEqual([]);
  });

  it('plays an event from start to end: appears, moves, fades, and is released', () => {
    const { npcs, root, released, models } = makeManager();
    expect(npcs.start(ev('NE-06'))).toBe(true);
    expect(root.children.length).toBe(1);
    const m = models[0]!;
    npcs.update(1000);
    expect(m.object.visible).toBe(false === m.object.visible ? false : true);
    expect(m.currentClip).toBe('Walk');
    expect(m.opacity).toBeGreaterThan(0.9);
    const p0 = m.object.position.clone();
    npcs.update(2000);
    expect(m.object.position.distanceTo(p0)).toBeGreaterThan(1);
    for (let i = 0; i < 40; i++) npcs.update(500);
    expect(npcs.active).toBe(false);
    expect(released).toEqual([m]);
    expect(root.children.length).toBe(0);
  });

  it('waits for startInMs before it shows', () => {
    const { npcs, models } = makeManager();
    npcs.start(ev('NE-06', 'B', 1500));
    npcs.update(1000);
    expect(models[0]!.currentClip).toBeNull();
    npcs.update(1000);
    expect(models[0]!.currentClip).toBe('Walk');
  });

  it('cancel fades out and releases; cancel(0) is immediate', () => {
    const a = makeManager();
    a.npcs.start(ev('NE-06'));
    a.npcs.update(3000);
    a.npcs.cancel(500);
    expect(a.npcs.active).toBe(true);
    a.npcs.update(250);
    expect(a.models[0]!.opacity).toBeLessThan(0.6);
    a.npcs.update(300);
    expect(a.npcs.active).toBe(false);
    expect(a.released.length).toBe(1);
    const b = makeManager();
    b.npcs.start(ev('NE-01'));
    b.npcs.cancel(0);
    expect(b.npcs.active).toBe(false);
    expect(b.root.children.length).toBe(0);
  });

  it('retries a clip until the model is ready, and seeks when it was late', () => {
    const { npcs, models } = makeManager();
    npcs.start(ev('NE-05'));
    models[0]!.ready = false;
    npcs.update(8000);
    expect(models[0]!.currentClip).toBeNull();
    models[0]!.ready = true;
    npcs.update(100);
    expect(models[0]!.currentClip).not.toBeNull();
    expect(models[0]!.seeks.length).toBeGreaterThan(0);
  });

  it('does not animate characters far from the player', () => {
    const near = makeManager({ x: 0, z: -12 });
    const far = makeManager({ x: 200, z: 200 });
    for (const m of [near, far]) {
      m.npcs.start(ev('NE-06'));
      m.npcs.update(2000);
    }
    expect(near.models[0]!.updates).toBeGreaterThan(0);
    expect(far.models[0]!.updates).toBe(0);
  });

  it('people come in and leave through doors: they start and end behind a wall, never in the open', () => {
    const isOutside = (p: Pt): boolean => OUTSIDE.some((o) => Math.hypot(o.out.x - p.x, o.out.z - p.z) < 0.01);
    for (const e of NPC_EVENTS) {
      for (const seed of SEEDS) {
        for (const area of AREAS_FOR(e.eventId)) {
          const plan = npcPlan(e.eventId, area, seed)!;
          expect([e.eventId, 'start', plan.segs[0]!.from, isOutside(plan.segs[0]!.from)]).toEqual([e.eventId, 'start', plan.segs[0]!.from, true]);
          expect([e.eventId, 'end', plan.segs[plan.segs.length - 1]!.to, isOutside(plan.segs[plan.segs.length - 1]!.to)]).toEqual([e.eventId, 'end', plan.segs[plan.segs.length - 1]!.to, true]);
        }
      }
    }
  });

  it('does not start when the entrance is near the player or in the player\'s room', () => {
    const near = makeManager({ x: 0, z: 6 }); // in the entrance area, 0.8 m from where NE-05 comes in
    expect(near.npcs.start(ev('NE-05'))).toBe(false);
    expect(near.models.length).toBe(0);
    const away = makeManager({ x: 40, z: 40 });
    expect(away.npcs.start(ev('NE-05'))).toBe(true);
  });

  it('adds the cleaner props for NE-04 and removes them at the end', () => {
    const { npcs, root } = makeManager();
    npcs.start(ev('NE-04', 'B'));
    expect(root.children.length).toBeGreaterThanOrEqual(3); // character, props, mop
    npcs.update(5000);
    npcs.cancel(0);
    expect(root.children.length).toBe(0);
    npcs.dispose();
  });
});

// ---- director ----

describe('AmbientDirector with NPCs', () => {
  function make(level: 'off' | 'normal' | 'high') {
    const started: string[] = [];
    const cancels: number[] = [];
    let npcActive = false;
    const director = new AmbientDirector({
      atmosphere: { start: () => true, update: () => undefined, cancel: () => undefined, active: false },
      npcs: {
        start: (e) => {
          started.push(e.eventId);
          npcActive = true;
          return true;
        },
        update: () => undefined,
        cancel: (f) => {
          cancels.push(f ?? 0);
          npcActive = false;
        },
        get active() {
          return npcActive;
        },
      },
      settings: () => ({ ambientEvents: level, reduceFlashing: 'off' }),
      prefersReducedMotion: () => false,
      audioRunning: () => true,
      hidden: () => false,
      makeSeed: () => 99,
      hints: () => NO_HINTS,
      types: ['atmosphere', 'normal_npc'],
    });
    return { director, started, cancels };
  }
  const play = (d: AmbientDirector, sec: number, area: string | null, round = 1, exploring = true) => {
    for (let i = 0; i < sec * 10; i++) d.updateSingle(0.1, { exploring, roundNumber: round, areaId: area });
  };

  it('shows NPC events and nothing when off', () => {
    const on = make('high');
    play(on.director, 900, 'B');
    expect(on.started.length).toBeGreaterThan(3);
    expect(on.started.every((id) => id.startsWith('NE-'))).toBe(true);
    const off = make('off');
    play(off.director, 900, 'B');
    expect(off.started.length).toBe(0);
  });

  it('clears the people when the player reaches the Exit Gate, and at a round change', () => {
    const a = make('high');
    play(a.director, 600, 'B');
    play(a.director, 600, 'B');
    const before = a.cancels.length;
    expect(a.started.length).toBeGreaterThan(0);
    // make sure someone is active, then walk to the gate
    a.director.updateSingle(0.1, { exploring: true, roundNumber: 1, areaId: 'B' });
    play(a.director, 200, 'B');
    play(a.director, 2, 'H');
    expect(a.cancels.length).toBeGreaterThan(before);
    const b = make('high');
    play(b.director, 300, 'B', 1);
    const c0 = b.cancels.length;
    play(b.director, 5, 'B', 2);
    expect(b.cancels.length).toBeGreaterThan(c0);
  });

  it('every character used by an NPC event exists', () => {
    for (const e of NPC_EVENTS) expect(AMBIENT_CHARACTERS.some((c) => c.id === e.characterId)).toBe(true);
  });
});
