import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GhostDirector } from '../../src/hospital/ghosts/GhostDirector';
import type { GhostDirectorDeps } from '../../src/hospital/ghosts/GhostDirector';
import { GHOSTS } from '../../src/hospital/ghosts/GhostCatalog';
import type { GhostEvent } from '../../src/hospital/ghosts/GhostScheduler';
import { createGhostModel } from '../../src/hospital/ghosts/GhostModels';
import { GHOST_IDS } from '../../src/hospital/ghosts/GhostCatalog';

interface Calls {
  flicker: string[];
  blackout: string[];
  shadow: string[];
  sound: string[];
  flashlight: number;
}

function makeDirector(over: Partial<GhostDirectorDeps> = {}, exploring = true): { director: GhostDirector; calls: Calls; state: { exploring: boolean; x: number; y: number; bearing: number } } {
  const calls: Calls = { flicker: [], blackout: [], shadow: [], sound: [], flashlight: 0 };
  const state = { exploring, x: 60, y: 6, bearing: 0 };
  const director = new GhostDirector({
    world: {
      lighting: { flickerSpace: (id) => calls.flicker.push(id), blackoutSpace: (id) => calls.blackout.push(id) },
      shadows: { walk: (id) => calls.shadow.push(id) },
    },
    flashlight: { triggerScripted: () => { calls.flashlight += 1; return true; } },
    sound: (id) => calls.sound.push(id),
    observer: () => ({ x: state.x, y: state.y, bearing: state.bearing, beamLevel: 1 }),
    localPlayerId: 'local',
    roundGhost: () => 'nurse',
    exploring: () => state.exploring,
    seed: 4,
    ...over,
  });
  return { director, calls, state };
}

const event = (ghostId: GhostEvent['ghostId'], over: Partial<GhostEvent> = {}): GhostEvent => ({
  instanceId: 1, ghostId, spaceId: 'MAIN_LOBBY', x: 52, y: 8, yaw: 0, seed: 3, durationSec: 12, range: 'close', forPlayer: null, ...over,
});

const run = (d: GhostDirector, seconds: number, step = 0.1): void => {
  for (let t = 0; t < seconds; t += step) d.update(step);
};

describe('GhostDirector', () => {
  it('starts an event, shows a model, and removes it when the event ends', () => {
    const { director } = makeDirector({ roundGhost: () => null });
    director.start(event('nurse', { spaceId: 'MC1', x: 30, y: 16 }));
    expect(director.activeGhosts).toHaveLength(1);
    expect(director.root.children.length).toBe(1);
    run(director, 25);
    expect(director.activeGhosts).toHaveLength(0);
    expect(director.root.children.length).toBe(0);
  });

  it('runs the atmosphere effects of an event at the right time', () => {
    const { director, calls } = makeDirector();
    director.start(event('surgeon', { spaceId: 'OPERATING_ROOM', x: 18, y: 40 }));
    run(director, 0.1);
    expect(calls.sound).toEqual([]); // the creak is due at 0.2 s
    run(director, 0.3);
    expect(calls.sound).toEqual(['HGH_SURGEON']);
    expect(calls.flicker).toEqual([]); // due at 1 s
    run(director, 0.8);
    expect(calls.flicker).toEqual(['OPERATING_ROOM']);
    expect(calls.shadow).toEqual([]); // due at 1.5 s
    run(director, 0.8);
    expect(calls.shadow).toEqual(['OPERATING_ROOM']);
  });

  it('plays the sound of an event, from the ghost position', () => {
    const { director, calls } = makeDirector();
    director.start(event('nurse', { spaceId: 'MC1', x: 30, y: 16 }));
    run(director, 1);
    expect(calls.sound).toContain('HGH_NURSE');
  });

  it('only fails the flashlight when the player is close to the event', () => {
    const near = makeDirector();
    near.state.x = 40;
    near.state.y = 16;
    near.state.bearing = -Math.PI / 2; // looking at the ghost, so it stays where it is
    near.director.start(event('faceless', { spaceId: 'MC1', x: 30, y: 16 }));
    run(near.director, 4);
    expect(near.calls.flashlight).toBe(1);
    const far = makeDirector();
    far.state.x = 90;
    far.state.y = 16;
    far.director.start(event('faceless', { spaceId: 'MC1', x: 30, y: 16 }));
    run(far.director, 4);
    expect(far.calls.flashlight).toBe(0);
  });

  it('reports the distance to the nearest visible ghost, and null when there is none', () => {
    const { director, state } = makeDirector();
    expect(director.nearestGhostDistance()).toBeNull();
    state.x = 30;
    state.y = 10;
    director.start(event('nurse', { spaceId: 'MC1', x: 36, y: 16 }));
    run(director, 3);
    const d = director.nearestGhostDistance();
    expect(d).not.toBeNull();
    expect(d as number).toBeGreaterThan(4);
    expect(d as number).toBeLessThan(12);
  });

  it('only schedules events while the round is exploring, and fades ghosts out when it is not', () => {
    const { director, state } = makeDirector({}, false);
    run(director, 300);
    expect(director.activeGhosts).toHaveLength(0);
    state.exploring = true;
    director.start(event('nurse', { spaceId: 'MC1', x: 30, y: 16 }));
    run(director, 3);
    expect(director.activeGhosts).toHaveLength(1);
    state.exploring = false;
    run(director, 2);
    expect(director.activeGhosts).toHaveLength(0);
  });

  it('shows nothing at all in a round without a ghost', () => {
    const { director } = makeDirector({ roundGhost: () => null });
    let events = 0;
    director.onEvent = () => (events += 1);
    run(director, 600);
    expect(events).toBe(0);
  });

  it('keeps bringing back the ghost of the round, and only that one', () => {
    const { director } = makeDirector({ roundGhost: () => 'surgeon' });
    const seen: GhostEvent[] = [];
    director.onEvent = (e) => seen.push(e);
    run(director, 150);
    expect(seen.length).toBeGreaterThan(2);
    expect(new Set(seen.map((e) => e.ghostId))).toEqual(new Set(['surgeon']));
  });

  it('resetRound removes ghosts and starts a fresh gap', () => {
    const { director } = makeDirector();
    director.start(event('nurse', { spaceId: 'MC1', x: 30, y: 16 }));
    director.resetRound();
    expect(director.activeGhosts).toHaveLength(0);
    expect(director.scheduler.secondsToNext).toBeGreaterThanOrEqual(15);
  });

  it('plays a haunt for the local player on the result screen, never during a round, and ignores other players', () => {
    const { director, state } = makeDirector({ roundGhost: () => null });
    const seen: GhostEvent[] = [];
    director.onEvent = (e) => seen.push(e);
    director.queueHaunt('someone-else');
    director.queueHaunt('local', 2.5);
    run(director, 20);
    expect(seen).toHaveLength(0); // still exploring: it would look like an anomaly
    state.exploring = false;
    run(director, 2);
    expect(seen).toHaveLength(0);
    run(director, 2);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.forPlayer).toBe('local');
    expect(director.activeGhosts[0]?.alpha).toBeGreaterThan(0.5); // the end of the round does not fade it out
    director.queueHaunt('local', 2.5);
    state.exploring = true;
    director.resetRound();
    expect(director.activeGhosts).toHaveLength(0);
    state.exploring = false;
    run(director, 10);
    expect(seen).toHaveLength(1); // a haunt does not carry over
  });

  it('puts a haunt from the server where the player is looking, but never moves a shared ghost', () => {
    const { director, state } = makeDirector({ external: true, roundGhost: () => null, hauntSpot: () => ({ spaceId: 'RECEPTION', x: 21, y: 6.5 }) });
    state.exploring = false;
    director.start(event('nurse', { forPlayer: 'local' }));
    expect(director.activeGhosts[0]).toMatchObject({ x: 21, y: 6.5 });
    director.cancelAll();
    director.start(event('nurse'));
    expect(director.activeGhosts[0]).toMatchObject({ x: 52, y: 8 });
  });

  it('ignores an event that is meant for another player', () => {
    const { director } = makeDirector();
    director.start(event('nurse', { forPlayer: 'p2', spaceId: 'MC1', x: 30, y: 16 }));
    expect(director.activeGhosts).toHaveLength(0);
  });

  it('reuses ghost models instead of building new ones (object pooling)', () => {
    const { director } = makeDirector({ roundGhost: () => null });
    director.start(event('lostChild', { spaceId: 'MC1', x: 50, y: 16 }));
    const first = director.root.children[0];
    run(director, 20);
    director.start(event('lostChild', { instanceId: 2, spaceId: 'MC1', x: 50, y: 16 }));
    expect(director.root.children[0]).toBe(first);
  });
});

describe('Ghost models', () => {
  it('builds ten different models', () => {
    const signatures = new Set<string>();
    for (const id of GHOST_IDS) {
      const m = createGhostModel(id);
      let meshes = 0;
      let height = 0;
      m.root.traverse((o) => {
        if ((o as { isMesh?: boolean }).isMesh) meshes += 1;
        height = Math.max(height, o.position.y);
      });
      signatures.add(`${meshes}:${height.toFixed(2)}`);
      expect(meshes, id).toBeGreaterThan(2);
      m.dispose();
    }
    expect(signatures.size).toBe(10);
  });

  it('fades in and out with setAlpha', () => {
    const m = createGhostModel('nurse');
    m.setAlpha(0);
    expect(m.root.visible).toBe(false);
    m.setAlpha(1);
    expect(m.root.visible).toBe(true);
    m.dispose();
  });
});

describe('Ghost events stay separate from the anomaly system', () => {
  const dir = join(__dirname, '../../src/hospital/ghosts');
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));

  it('no ghost module imports anomalies, rounds, scoring or the hospital game', () => {
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const imports = readFileSync(join(dir, f), 'utf8').split('\n').filter((l) => /^\s*import /.test(l));
      for (const line of imports) {
        expect(line, `${f}: ${line}`).not.toMatch(/anomal|RoundManager|DecisionManager|gameplay\/|HospitalGame|HospitalTargets|HospitalAnomalies|ElevatorVote/i);
      }
    }
  });

  it('every effect type is atmosphere', () => {
    const types = new Set(GHOSTS.flatMap((g) => g.effects.map((e) => e.type)));
    expect([...types].sort()).toEqual(['blackout', 'flashlight', 'flicker', 'shadow', 'sound']);
  });
});
