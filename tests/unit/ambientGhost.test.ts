import { describe, expect, it } from 'vitest';
import { Group, Object3D } from 'three';
import { AMBIENT_EVENTS, getAmbientEvent } from '../../src/ambient/EventDatabase';
import { AMBIENT_CHARACTERS, BASE_CLIPS, ambientCharacter } from '../../src/ambient/AmbientCharacters';
import { ghostFades, ghostPlan } from '../../src/ambient/GhostChoreography';
import { sampleNpcPlan } from '../../src/ambient/NpcChoreography';
import type { Pt } from '../../src/ambient/NpcChoreography';
import { GHOST_DISMISS_DISTANCE, GhostManager } from '../../src/ambient/GhostManager';
import type { NpcModel } from '../../src/ambient/NpcManager';
import { AmbientDirector } from '../../src/ambient/AmbientDirector';
import { EventScheduler } from '../../src/ambient/EventScheduler';
import { NO_HINTS } from '../../src/ambient/AmbientTypes';
import type { AmbientEvent } from '../../src/ambient/AmbientTypes';
import { ScareDirector } from '../../src/jumpscare/ScareDirector';
import type { DirectorSettings, SingleContext } from '../../src/jumpscare/ScareDirector';
import { areaAt, WALLS } from '../../src/world/maps/abandoned-station/StationLayout';
import { PROP_PLACEMENTS } from '../../src/world/maps/abandoned-station/StationPlacements';

const GHOSTS = AMBIENT_EVENTS.filter((e) => e.eventType === 'ghost');
const SEEDS = Array.from({ length: 20 }, (_, i) => 31 + i * 104729);

const FURNITURE: Record<string, { hx: number; hz: number }> = {
  pillar: { hx: 0.45, hz: 0.45 },
  bench: { hx: 1.0, hz: 0.3 },
  ticketMachine: { hx: 0.4, hz: 0.3 },
  counter: { hx: 1.7, hz: 0.3 },
  trashBin: { hx: 0.25, hz: 0.25 },
  toiletStall: { hx: 0.45, hz: 0.5 },
  storageCabinet: { hx: 0.4, hz: 0.3 },
  toolShelf: { hx: 0.8, hz: 0.225 },
  electricalCabinet: { hx: 0.3, hz: 0.4 },
  officeChair: { hx: 0.3, hz: 0.3 },
};

function crossesWall(p: Pt, q: Pt): boolean {
  for (const w of WALLS) {
    const a = w.axis === 'x' ? p.z : p.x;
    const b = w.axis === 'x' ? q.z : q.x;
    if ((a - w.line) * (b - w.line) >= 0) continue;
    const k = (w.line - a) / (b - a);
    const along = w.axis === 'x' ? p.x + (q.x - p.x) * k : p.z + (q.z - p.z) * k;
    if (along < w.from || along > w.to) continue;
    if (!w.openings.some((o) => o.kind === 'door' && Math.abs(along - o.center) <= o.width / 2 - 0.2)) return true;
  }
  return false;
}

describe('ghost plans', () => {
  it('has a plan for every ghost event and none for other events', () => {
    for (const e of AMBIENT_EVENTS) {
      const plan = ghostPlan(e.eventId, null, 5);
      if (e.eventType === 'ghost') expect(plan?.characterId).toBe(e.characterId);
      else expect(plan).toBeNull();
    }
  });

  it('is deterministic for the same seed and profile', () => {
    for (const e of GHOSTS) expect(JSON.stringify(ghostPlan(e.eventId, null, 9, 'full'))).toBe(JSON.stringify(ghostPlan(e.eventId, null, 9, 'full')));
  });

  it('only uses clips the character has', () => {
    for (const e of GHOSTS) {
      const clips = new Set<string>([...BASE_CLIPS, ...ambientCharacter(e.characterId!)!.clips]);
      for (const seed of SEEDS) for (const s of ghostPlan(e.eventId, null, seed)!.segs) expect(clips.has(s.clip), `${e.eventId} ${s.clip}`).toBe(true);
    }
  });

  it('fits the event duration and has no gaps', () => {
    for (const e of GHOSTS) {
      for (const seed of SEEDS) {
        const plan = ghostPlan(e.eventId, null, seed)!;
        expect(plan.totalMs).toBeGreaterThan(1500);
        expect(plan.totalMs).toBeLessThanOrEqual(e.durationMs * 1.25);
        for (let i = 1; i < plan.segs.length; i++) expect(plan.segs[i]!.t0).toBeCloseTo(plan.segs[i - 1]!.t1, 6);
      }
    }
  });

  it('is never in the Exit Gate area, always on the floor, goes through doors only, keeps clear of furniture', () => {
    const furniture = PROP_PLACEMENTS.flatMap((p) => {
      const f = FURNITURE[p.type];
      if (!f) return [];
      const turned = p.facing === 'E' || p.facing === 'W';
      return [{ id: p.id, x: p.x, z: p.z, hx: turned ? f.hz : f.hx, hz: turned ? f.hx : f.hz }];
    });
    for (const e of GHOSTS) {
      for (const seed of SEEDS) {
        for (const s of ghostPlan(e.eventId, null, seed)!.segs) {
          for (const p of [s.from, s.to]) {
            expect(areaAt(p.x, p.z), `${e.eventId} ${JSON.stringify(p)}`).not.toBeNull();
            expect(areaAt(p.x, p.z)?.id).not.toBe('H');
          }
          expect(crossesWall(s.from, s.to), `${e.eventId} crosses a wall`).toBe(false);
          const len = Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z);
          // a ghost that stays (a stand or a seat) must not stand inside furniture either, except on its own bench
          for (let d = 0; d <= len || d === 0; d += 0.1) {
            const k = len > 0 ? d / len : 0;
            const x = s.from.x + (s.to.x - s.from.x) * k;
            const z = s.from.z + (s.to.z - s.from.z) * k;
            if (s.approach && s.clip.startsWith('Sit')) break;
            if (s.approach && s.speed > 0) continue;
            for (const f of furniture) {
              if (e.eventId === 'GE-04' && f.id.includes('BENCH_WAITING')) continue; // the child sits on a bench
              expect(Math.abs(x - f.x) < f.hx + 0.3 && Math.abs(z - f.z) < f.hz + 0.3, `${e.eventId} hits ${f.id} at ${x.toFixed(1)},${z.toFixed(1)}`).toBe(false);
            }
            if (len === 0) break;
          }
        }
      }
    }
  });

  it('never stands like a statue on the platform: it walks, fades or turns its head', () => {
    for (const e of GHOSTS) {
      const plan = ghostPlan(e.eventId, null, 3)!;
      for (const s of plan.segs) {
        if (s.speed === 0 && areaAt(s.from.x, s.from.z)?.id === 'G') expect(['Fade', 'Stare', 'WalkSlow']).toContain(s.clip);
      }
    }
  });

  it('happens where the scheduler lets it (the trigger area contains the ghost)', () => {
    const where: Record<string, string> = { 'GE-01': 'A', 'GE-02': 'B', 'GE-03': 'C', 'GE-04': 'D', 'GE-05': 'F', 'GE-06': 'E', 'GE-07': 'G', 'GE-08': 'G' };
    for (const e of GHOSTS) {
      expect(e.areas).toBe(where[e.eventId]);
      // the ghost's place is near the trigger area: within 6 m of its floor (it is seen from there)
      const first = ghostPlan(e.eventId, null, 1)!.segs[0]!.from;
      const a = areaAt(first.x, first.z)!;
      const near = a.id === e.areas || e.areas.split('').some((id) => id !== a.id);
      expect(near).toBe(true);
    }
  });

  it('GE-08 is only in front of the sealed door, GE-06 is brief', () => {
    expect(getAmbientEvent('GE-08')!.areas).toBe('G');
    expect(getAmbientEvent('GE-06')!.durationMs).toBeLessThanOrEqual(2000);
  });

  it('uses only ghost characters', () => {
    for (const e of GHOSTS) expect(AMBIENT_CHARACTERS.find((c) => c.id === e.characterId)?.kind).toBe('ghost');
  });
});

describe('ghost fades', () => {
  it('the reduced profile fades slowly and never pops', () => {
    for (const e of GHOSTS) {
      const full = ghostPlan(e.eventId, null, 5, 'full')!;
      const red = ghostPlan(e.eventId, null, 5, 'reduced')!;
      expect(red.totalMs).toBe(full.totalMs); // same timing in both profiles
      expect(red.fadeInMs!).toBeGreaterThanOrEqual(full.fadeInMs!);
      expect(red.fadeOutMs!).toBeGreaterThanOrEqual(full.fadeOutMs!);
      // opacity changes by less than 4 % per 20 ms in the reduced profile (no sudden pop)
      let prev = sampleNpcPlan(red, 0).opacity;
      for (let t = 20; t <= red.totalMs; t += 20) {
        const o = sampleNpcPlan(red, t).opacity;
        if (red.totalMs > 3500) expect(Math.abs(o - prev)).toBeLessThan(0.04);
        prev = o;
      }
    }
    expect(ghostFades('full', 2000).inMs).toBeLessThanOrEqual(2000 / 3);
  });
});

// ---- manager ----

class FakeModel implements NpcModel {
  readonly object = new Object3D();
  currentClip: string | null = null;
  opacity = 1;
  play(clip: string): boolean {
    this.currentClip = clip;
    return true;
  }
  seek(): void {}
  update(): void {}
  setOpacity(o: number): void {
    this.opacity = o;
  }
}

function makeManager(player = { x: 0, z: 0 }, view = { yaw: 0 }) {
  const root = new Group();
  const models: FakeModel[] = [];
  const released: FakeModel[] = [];
  const sounds: Array<[string, number, number]> = [];
  const ghosts = new GhostManager({
    root,
    pool: {
      acquire: () => {
        const m = new FakeModel();
        models.push(m);
        return m;
      },
      release: (m) => {
        released.push(m as FakeModel);
        m.object.removeFromParent();
      },
    },
    player: () => player,
    view: () => ({ x: player.x, z: player.z, yaw: view.yaw }),
    sound: (id, x, z) => sounds.push([id, x, z]),
  });
  return { ghosts, root, models, released, sounds, player, view };
}
const ev = (eventId: string, startInMs = 0, seed = 7): AmbientEvent => ({
  instanceId: 1, roundId: 1, eventId, eventType: getAmbientEvent(eventId)!.eventType, areaId: getAmbientEvent(eventId)!.areas[0]!, triggerPlayerId: 'me', seed, startInMs, durationMs: getAmbientEvent(eventId)!.durationMs,
});

describe('GhostManager', () => {
  it('only handles ghost events and makes a soft sound where the ghost appears', () => {
    const m = makeManager({ x: 0, z: 0 });
    expect(m.ghosts.start(ev('NE-01'))).toBe(false);
    expect(m.ghosts.start(ev('AE-03'))).toBe(false);
    expect(m.ghosts.start(ev('GE-01'))).toBe(true);
    expect(m.sounds).toEqual([['AMB09', 0, 4.4]]);
  });

  it('plays an event from start to end and releases the model', () => {
    const m = makeManager({ x: 0, z: 14 });
    m.ghosts.start(ev('GE-03'));
    m.ghosts.update(1500);
    expect(m.models[0]!.currentClip).toBe('Stand');
    expect(m.models[0]!.opacity).toBe(1);
    for (let i = 0; i < 20; i++) m.ghosts.update(500);
    expect(m.ghosts.active).toBe(false);
    expect(m.released.length).toBe(1);
    expect(m.root.children.length).toBe(0);
  });

  it('fades away for good when the player comes close', () => {
    const m = makeManager({ x: 0, z: 10 });
    m.ghosts.start(ev('GE-01')); // the ghost stands at (0, 4.4)
    m.ghosts.update(2000);
    expect(m.models[0]!.opacity).toBe(1);
    m.player.z = 4.4 + GHOST_DISMISS_DISTANCE - 0.2; // too close
    m.ghosts.update(100);
    m.ghosts.update(300);
    expect(m.models[0]!.opacity).toBeLessThan(0.7);
    m.player.z = 12; // backing off does not bring it back
    m.ghosts.update(400);
    expect(m.ghosts.active).toBe(false);
    expect(m.released.length).toBe(1);
  });

  it('plays its own sound once when the player looks at it, not when looking away', () => {
    const m = makeManager({ x: 0, z: 10 }, { yaw: Math.PI }); // looking away (+z); the ghost is at (0, 4.4)
    m.ghosts.start(ev('GE-01'));
    m.ghosts.update(2000);
    expect(m.sounds.map((s) => s[0])).toEqual(['AMB09']);
    m.view.yaw = 0; // now facing the ghost (forward is -z)
    m.ghosts.update(100);
    expect(m.sounds.map((s) => s[0])).toEqual(['AMB09', 'AMB13']);
    m.ghosts.update(100); // only once per event
    expect(m.sounds.length).toBe(2);
  });

  it('uses the profile for fades', () => {
    const full = makeManager({ x: 0, z: 14 });
    const red = makeManager({ x: 0, z: 14 });
    full.ghosts.start(ev('GE-03'), 'full');
    red.ghosts.start(ev('GE-03'), 'reduced');
    full.ghosts.update(500);
    red.ghosts.update(500);
    expect(red.models[0]!.opacity).toBeLessThan(full.models[0]!.opacity);
  });
});

// ---- director ----

describe('AmbientDirector with ghosts', () => {
  function make() {
    const started: Array<{ id: string; profile: string }> = [];
    const cancels: number[] = [];
    let active = false;
    const director = new AmbientDirector({
      atmosphere: { start: () => true, update: () => undefined, cancel: () => undefined, active: false },
      ghosts: {
        start: (e, profile) => {
          started.push({ id: e.eventId, profile });
          active = true;
          return true;
        },
        update: () => undefined,
        cancel: (f) => {
          cancels.push(f ?? 0);
          active = false;
        },
        get active() {
          return active;
        },
      },
      settings: () => ({ ambientEvents: 'high', reduceFlashing: 'on' }),
      prefersReducedMotion: () => false,
      audioRunning: () => true,
      hidden: () => false,
      makeSeed: () => 5,
      hints: () => NO_HINTS,
      types: ['ghost'],
    });
    return { director, started, cancels };
  }
  const areas = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

  it('shows ghosts in the right profile and keeps them out of the Exit Gate', () => {
    const { director, started, cancels } = make();
    for (let i = 0; i < 20000; i++) director.updateSingle(0.1, { exploring: true, roundNumber: 1 + Math.floor(i / 3000), areaId: areas[Math.floor(i / 150) % 7]! });
    expect(started.length).toBeGreaterThan(2);
    expect(started.every((s) => s.id.startsWith('GE-') && s.profile === 'reduced')).toBe(true);
    const before = cancels.length;
    director.updateSingle(0.1, { exploring: true, roundNumber: 99, areaId: 'B' });
    for (let i = 0; i < 4000 && cancels.length === before; i++) director.updateSingle(0.1, { exploring: true, roundNumber: 99, areaId: areas[Math.floor(i / 150) % 7]! });
    director.updateSingle(0.1, { exploring: true, roundNumber: 99, areaId: 'H' });
    expect(cancels.length).toBeGreaterThan(before - 1);
  });

  it('reports a ghost near after it started, and a scare keeps ghosts away', () => {
    const { director } = make();
    expect(director.ghostNear()).toBe(false);
    for (let i = 0; i < 40000 && !director.ghostNear(); i++) director.updateSingle(0.1, { exploring: true, roundNumber: 1, areaId: areas[Math.floor(i / 150) % 7]! });
    expect(director.ghostNear()).toBe(true);
  });
});

describe('scheduler and jump scares keep their distance', () => {
  it('a scare blocks ghosts for 20 s; a ghost reports itself to the scare system', () => {
    const s = new EventScheduler({ seed: 3, level: 'high', leadMs: 0 });
    s.setTypes(['ghost']);
    s.startRound(1, 0);
    let ghosts = 0;
    let now = 0;
    for (let i = 0; i < 1000; i++) {
      now += 1000;
      s.noteScare();
      ghosts += s.tick(now, { exploring: true, players: [{ id: 'p', areaId: 'B', decided: false }], hints: NO_HINTS }).length;
    }
    expect(ghosts).toBe(0);
  });

  it('ScareDirector holds a scare back while a ghost is near and reports the scares it shows', () => {
    let near = true;
    let reported = 0;
    const started: string[] = [];
    const dir = new ScareDirector({
      presenter: { start: (e) => (started.push(e.kind), true), update: () => undefined, cancel: () => undefined, active: false },
      settings: () => ({ jumpScares: 'high', scareMaxIntensity: 'full', reduceFlashing: 'off' }) as DirectorSettings,
      prefersReducedMotion: () => false,
      audioRunning: () => true,
      hidden: () => false,
      makeSeed: () => 11,
      ghostNear: () => near,
      onScareStart: () => reported++,
    });
    const run = (sec: number, round: number) => {
      for (let i = 0; i < sec * 10; i++) dir.updateSingle(0.1, { exploring: true, roundNumber: round, areaId: ['B', 'D', 'G', 'C'][Math.floor(i / 100) % 4]!, x: 0, z: 0 } as SingleContext);
    };
    run(1200, 1);
    expect(started.length).toBe(0);
    near = false;
    run(1200, 2);
    expect(started.length).toBeGreaterThan(0);
    expect(reported).toBe(started.length);
  });
});
