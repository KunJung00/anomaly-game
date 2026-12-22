import { describe, expect, it } from 'vitest';
import { CORRIDORS, ROOMS } from '../../src/world/maps/abandoned-hospital/HospitalLayout';
import { ALL_PROPS } from '../../src/world/maps/abandoned-hospital/HospitalPlacements';
import { FOOTPRINTS, placementBounds } from '../../src/world/maps/abandoned-hospital/HospitalProps';
import { ghostAnchors } from '../../src/hospital/ghosts/GhostAnchors';
import { GHOSTS, GHOST_IDS } from '../../src/hospital/ghosts/GhostCatalog';
import type { GhostId } from '../../src/hospital/ghosts/GhostCatalog';
import { cabHauntSpot, ELEVATOR_IDS, elevatorPosition, insideElevatorCab } from '../../src/hospital/elevator/ElevatorSpawn';
import { GhostActor } from '../../src/hospital/ghosts/GhostActor';
import type { ObserverState } from '../../src/hospital/ghosts/GhostActor';
import { DEFAULT_SCHEDULER_CONFIG, GhostScheduler, ghostDef } from '../../src/hospital/ghosts/GhostScheduler';
import type { GhostEvent } from '../../src/hospital/ghosts/GhostScheduler';

const spaceIds = new Set([...ROOMS.map((r) => r.id), ...CORRIDORS.map((c) => c.id)]);
const lobbyPlayers = [{ id: 'p1', x: 60, y: 6 }];
const exploring = { exploring: true, ghostId: 'nurse' as GhostId, players: lobbyPlayers };

/** Run a scheduler for `seconds` with one ghost haunting the round, and collect its appearances. */
function collect(seed: number, seconds: number, ghostId: GhostId | null = 'nurse', players = lobbyPlayers): Array<{ at: number; event: GhostEvent }> {
  const s = new GhostScheduler(seed);
  const out: Array<{ at: number; event: GhostEvent }> = [];
  for (let t = 0; t < seconds; t += 0.5) {
    const e = s.update(0.5, { exploring: true, ghostId, players });
    if (e) out.push({ at: t + 0.5, event: e });
  }
  return out;
}

describe('Ghost catalog', () => {
  it('has the ten approved ghosts, each with its own definition', () => {
    expect(GHOST_IDS).toHaveLength(10);
    expect(new Set(GHOSTS.map((g) => g.id)).size).toBe(10);
    expect(GHOSTS.map((g) => g.id).sort()).toEqual([...GHOST_IDS].sort());
  });

  it('keeps ghosts in spaces that exist', () => {
    for (const g of GHOSTS) for (const s of g.spaces) expect(spaceIds.has(s), `${g.id}: ${s}`).toBe(true);
  });

  it('puts each ghost where the approved table says', () => {
    const where = (id: GhostId) => ghostDef(id).spaces;
    expect(where('nurse')).toEqual(['MC1', 'SC1', 'SC2', 'SC3', 'SC4', 'SC5']); // SC3 to SC5 ring the courtyard
    expect(where('patient')).toEqual(['PATIENT_WARD_B']);
    expect(where('surgeon')).toEqual(['OPERATING_ROOM']);
    expect(where('silentPatient')).toEqual(['ISOLATION_ROOM']);
    expect(where('reflection')).toEqual(['STAFF_LOCKER_ROOM', 'DOCTOR_OFFICE', 'PATIENT_ROOM_01']);
    expect(where('forgotten')).toEqual(['COLD_STORAGE', 'AUTOPSY_ROOM']);
    // the morgue belongs to the anomaly events (a corpse in a drawer, a corpse under a sheet)
    for (const g of GHOSTS) expect(g.spaces, g.id).not.toContain('MORGUE');
  });

  it('gives every ghost a distinct profile (no two share visibility, movement, reactions and height)', () => {
    const keys = GHOSTS.map((g) => JSON.stringify([g.visibility, g.movement, g.reacts, g.height]));
    expect(new Set(keys).size).toBe(GHOSTS.length);
  });

  it('only uses effects that leave no trace (no doors or machines: those belong to the events)', () => {
    const allowed = new Set(['flicker', 'blackout', 'shadow', 'flashlight', 'sound']);
    for (const g of GHOSTS) for (const e of g.effects) expect(allowed.has(e.type)).toBe(true);
  });
});

describe('Ghost anchors', () => {
  it('has places for a ghost in every room and corridor a ghost may use', () => {
    for (const g of GHOSTS) for (const s of g.spaces) expect(ghostAnchors(s).length, `${g.id} in ${s}`).toBeGreaterThan(0);
  });

  it('keeps anchors out of props', () => {
    for (const [space, list] of [['PATIENT_WARD_A', ghostAnchors('PATIENT_WARD_A')], ['MORGUE', ghostAnchors('MORGUE')], ['MC1', ghostAnchors('MC1')]] as const) {
      for (const a of list) {
        for (const p of ALL_PROPS) {
          if (FOOTPRINTS[p.kind].floating) continue;
          const b = placementBounds(p);
          const hit = a.x > b.x0 - 0.4 && a.x < b.x1 + 0.4 && a.y > b.y0 - 0.4 && a.y < b.y1 + 0.4;
          expect(hit, `${space} anchor ${a.x},${a.y} is inside a ${p.kind}`).toBe(false);
        }
      }
    }
  });
});

describe('GhostScheduler (approved 2026-12-22: only the ghost of the round, and it keeps coming back)', () => {
  const C = DEFAULT_SCHEDULER_CONFIG;
  /** Far from every place the surgeon haunts. */
  const far = [{ id: 'p1', x: 4, y: 24 }];

  it('never shows a ghost in a round that no ghost haunts', () => {
    expect(collect(1, 5000, null)).toEqual([]);
  });

  it('shows only the ghost that was chosen, for every ghost', () => {
    for (const id of GHOST_IDS) {
      const events = collect(7, 600, id);
      expect(events.length, id).toBeGreaterThan(5);
      expect(new Set(events.map((e) => e.event.ghostId)), id).toEqual(new Set([id]));
    }
  });

  it('comes first after 15 to 25 seconds, and again 15 to 25 seconds after it left', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const events = collect(seed, 600, 'surgeon', far);
      expect(events[0]?.at).toBeGreaterThanOrEqual(C.gapMin);
      expect(events[0]?.at).toBeLessThanOrEqual(C.gapMax + 0.5);
      for (let i = 1; i < events.length; i += 1) {
        const before = events[i - 1] as { at: number; event: GhostEvent };
        const gap = (events[i] as { at: number }).at - before.at - before.event.durationSec;
        expect(gap).toBeGreaterThanOrEqual(C.gapMin - 0.5);
        expect(gap).toBeLessThanOrEqual(C.gapMax + 0.5);
      }
    }
  });

  it('shows itself within seconds to a player who visits any place it haunts, but rests between appearances', () => {
    for (const g of GHOSTS) {
      for (const space of g.spaces) {
        const a = ghostAnchors(space)[0] as { x: number; y: number };
        const events = collect(3, 200, g.id, [{ id: 'p1', x: a.x, y: a.y }]);
        expect(events[0]?.at, `${g.id} in ${space}`).toBeLessThanOrEqual(C.nearDelay + 1);
        for (let i = 1; i < events.length; i += 1) {
          const before = events[i - 1] as { at: number; event: GhostEvent };
          const pause = (events[i] as { at: number }).at - before.at - before.event.durationSec;
          expect(pause).toBeGreaterThanOrEqual(C.rest - 0.5);
          expect(pause).toBeLessThanOrEqual(C.rest + C.nearDelay + 1);
        }
      }
    }
  });

  it('comes to the player who is near its place, not to the others', () => {
    const near = { id: 'p2', x: 46, y: 36 }; // at the door of the operating room
    for (const { event } of collect(5, 300, 'surgeon', [...far, near])) expect(Math.hypot(event.x - near.x, event.y - near.y)).toBeLessThan(15);
  });

  it('only passes time while the round is exploring', () => {
    const s = new GhostScheduler(2);
    for (let i = 0; i < 1000; i += 1) expect(s.update(1, { ...exploring, exploring: false })).toBeNull();
    expect(s.secondsToNext).toBeGreaterThanOrEqual(C.gapMin);
  });

  it('restarts the gap when a new round begins', () => {
    const s = new GhostScheduler(2);
    for (let i = 0; i < 40; i += 1) s.update(1, exploring);
    s.resetRound();
    expect(s.secondsToNext).toBeGreaterThanOrEqual(C.gapMin);
  });

  it('is deterministic: the same seed and the same players give the same events', () => {
    const a = collect(21, 1500);
    const b = collect(21, 1500);
    expect(b).toEqual(a);
  });

  it('places an event in a space the ghost may use, never on top of a player', () => {
    for (const { event } of collect(5, 3000)) {
      expect(ghostDef(event.ghostId).spaces).toContain(event.spaceId);
      expect(Math.hypot(event.x - 60, event.y - 6)).toBeGreaterThanOrEqual(2.5);
      expect(event.forPlayer).toBeNull();
    }
  });

  it('mixes close and far encounters', () => {
    const ranges = new Set(collect(4, 20000).map((e) => e.event.range));
    expect(ranges).toEqual(new Set(['close', 'far']));
  });

  it('haunts one player with a close event for that player only', () => {
    const s = new GhostScheduler(9);
    const e = s.haunt({ id: 'p2', x: 30, y: 18 });
    expect(e).not.toBeNull();
    expect(e?.forPlayer).toBe('p2');
    expect(e?.range).toBe('close');
    expect(e?.durationSec).toBeLessThan(8); // it is over before the next round starts
  });

  it('haunts a player inside the elevator beside their line of sight', () => {
    for (const id of ELEVATOR_IDS) {
      const c = elevatorPosition(id);
      for (const [dx, dy] of [[0, 0], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8], [0.8, 0]] as const) {
        const player = { x: c.x + dx, y: c.y + dy };
        for (let b = 0; b < Math.PI * 2; b += Math.PI / 8) {
          const s = cabHauntSpot(id, player.x, player.y, b) as { x: number; y: number };
          expect(insideElevatorCab(id, s.x, s.y)).toBe(true);
          expect(Math.hypot(s.x - player.x, s.y - player.y), `${id} ${dx},${dy} looking ${b}`).toBeGreaterThanOrEqual(0.7);
        }
        const spot = cabHauntSpot(id, player.x, player.y, 0);
        if (!spot) continue;
        const e = new GhostScheduler(3).haunt({ id: 'p1', ...player }, spot) as GhostEvent;
        const actor = new GhostActor(e, ghostDef(e.ghostId));
        let pose = actor.update(0.05, { ...player, bearing: 0, beamLevel: 0 });
        for (let t = 0; t < 3; t += 0.05) pose = actor.update(0.05, { ...player, bearing: 0, beamLevel: 0 });
        expect(pose.alpha).toBeGreaterThan(0.9);
        expect([pose.x, pose.y]).toEqual([spot.x, spot.y]);
      }
      expect(cabHauntSpot(id, c.x, c.y + 5, 0)).toBeNull();
    }
  });

  it('carries no anomaly information in an event', () => {
    for (const { event } of collect(8, 800)) expect(JSON.stringify(event)).not.toMatch(/anomaly|answer|HA\d{3}|T-/i);
  });
});

describe('GhostActor', () => {
  const facing = (x: number, y: number, ex: number, ey: number): number => Math.atan2(ex - x, ey - y);
  const run = (actor: GhostActor, seconds: number, observer: (t: number) => ObserverState): ReturnType<GhostActor['update']> => {
    let pose = actor.update(0.016, observer(0));
    for (let t = 0; t < seconds; t += 0.05) pose = actor.update(0.05, observer(t));
    return pose;
  };
  const eventOf = (ghostId: GhostId, spaceId: string, x: number, y: number, seed = 1): GhostEvent => ({
    instanceId: 1, ghostId, spaceId, x, y, yaw: 0, seed, durationSec: ghostDef(ghostId).duration, range: 'far', forPlayer: null,
  });
  const lookingAt = (px: number, py: number, gx: number, gy: number, beam = 1): ObserverState => ({ x: px, y: py, bearing: facing(px, py, gx, gy), beamLevel: beam });
  const lookingAway = (px: number, py: number, gx: number, gy: number, beam = 1): ObserverState => ({ x: px, y: py, bearing: facing(px, py, gx, gy) + Math.PI, beamLevel: beam });

  it('fades in, stays, and fades out; then it is finished', () => {
    const a = new GhostActor(eventOf('nurse', 'MC1', 30, 16), ghostDef('nurse'));
    const obs = lookingAt(10, 16, 30, 16);
    expect(a.update(0.01, obs).alpha).toBeLessThan(0.2);
    expect(run(a, 5, () => obs).alpha).toBeGreaterThan(0.9);
    expect(a.finished).toBe(false);
    run(a, 20, () => obs);
    expect(a.finished).toBe(true);
  });

  it('The Faceless is only visible inside the flashlight beam', () => {
    const def = ghostDef('faceless');
    const inBeam = run(new GhostActor(eventOf('faceless', 'MC1', 30, 16), def), 3, () => lookingAt(20, 16, 30, 16));
    const away = run(new GhostActor(eventOf('faceless', 'MC1', 30, 16), def), 3, () => lookingAway(20, 16, 30, 16));
    const dark = run(new GhostActor(eventOf('faceless', 'MC1', 30, 16), def), 3, () => lookingAt(20, 16, 30, 16, 0));
    expect(inBeam.alpha).toBeGreaterThan(0.8);
    expect(away.alpha).toBeLessThan(0.05);
    expect(dark.alpha).toBeLessThan(0.05);
  });

  it('The Faceless turns to face the light and vanishes when approached', () => {
    const def = ghostDef('faceless');
    const a = new GhostActor(eventOf('faceless', 'MC1', 30, 16), def);
    const pose = run(a, 3, () => lookingAt(20, 16, 30, 16));
    expect(Math.abs(pose.headBearing - facing(30, 16, 20, 16))).toBeLessThan(0.3);
    const close = new GhostActor(eventOf('faceless', 'MC1', 30, 16), def);
    run(close, 3, () => lookingAt(29, 16, 30, 16));
    expect(close.finished).toBe(true);
  });

  it('The Nurse walks, but stops while the player looks at her', () => {
    const def = ghostDef('nurse');
    const watched = new GhostActor(eventOf('nurse', 'MC1', 40, 16), def);
    const w0 = watched.position;
    run(watched, 4, () => lookingAt(20, 16, watched.position.x, 16));
    const walkedWatched = Math.hypot(watched.position.x - w0.x, watched.position.y - w0.y);
    const free = new GhostActor(eventOf('nurse', 'MC1', 40, 16), def);
    const f0 = free.position;
    run(free, 4, () => lookingAway(20, 16, free.position.x, 16));
    const walkedFree = Math.hypot(free.position.x - f0.x, free.position.y - f0.y);
    expect(walkedWatched).toBeLessThan(0.1);
    expect(walkedFree).toBeGreaterThan(1.5);
  });

  it('The Forgotten creeps toward the player when unseen and vanishes when seen', () => {
    const def = ghostDef('forgotten');
    const creeper = new GhostActor(eventOf('forgotten', 'MORGUE', 82, 57), def);
    const start = Math.hypot(82 - 88, 57 - 51);
    run(creeper, 6, () => lookingAway(88, 51, creeper.position.x, creeper.position.y));
    expect(Math.hypot(creeper.position.x - 88, creeper.position.y - 51)).toBeLessThan(start - 2);
    const seen = new GhostActor(eventOf('forgotten', 'MORGUE', 82, 57), def);
    run(seen, 6, () => lookingAt(88, 51, seen.position.x, seen.position.y));
    expect(seen.finished).toBe(true);
  });

  it('The Lost Child runs away when the player comes close, and stays put when far', () => {
    const def = ghostDef('lostChild');
    const far = new GhostActor(eventOf('lostChild', 'MC1', 50, 16), def);
    run(far, 3, () => lookingAt(10, 16, 50, 16));
    expect(far.position.x).toBeCloseTo(50, 1);
    const near = new GhostActor(eventOf('lostChild', 'MC1', 50, 16), def);
    run(near, 2, () => lookingAt(46, 16, near.position.x, 16));
    // it backs off until it is about 6 m away, then stops
    expect(near.position.x).toBeGreaterThan(51.5);
    expect(near.position.x - 46).toBeGreaterThanOrEqual(5.9);
  });

  it('The Crawler is fast when unseen and freezes when seen in the beam', () => {
    const def = ghostDef('crawler');
    const fast = new GhostActor(eventOf('crawler', 'EMERGENCY_ROOM', 4, 44, 3), def);
    const p0 = fast.position;
    run(fast, 2, () => lookingAway(10, 44, fast.position.x, fast.position.y));
    const moved = Math.hypot(fast.position.x - p0.x, fast.position.y - p0.y);
    const frozen = new GhostActor(eventOf('crawler', 'EMERGENCY_ROOM', 4, 44, 3), def);
    const q0 = frozen.position;
    run(frozen, 2, () => lookingAt(10, 44, frozen.position.x, frozen.position.y));
    const still = Math.hypot(frozen.position.x - q0.x, frozen.position.y - q0.y);
    expect(moved).toBeGreaterThan(2);
    expect(still).toBeLessThan(0.2);
  });

  it('The Patient turns its head slowly toward the player', () => {
    const def = ghostDef('patient');
    const a = new GhostActor(eventOf('patient', 'PATIENT_WARD_B', 42, 26), def);
    const early = a.update(0.1, lookingAt(34, 22, 42, 26));
    const late = run(a, 6, () => lookingAt(34, 22, 42, 26));
    const target = facing(42, 26, 34, 22);
    expect(Math.abs(late.headBearing - target)).toBeLessThan(Math.abs(early.headBearing - target));
    // ...but slower than the Silent Patient, which turns slowest of all
    const slow = new GhostActor(eventOf('silentPatient', 'ISOLATION_ROOM', 90, 26), ghostDef('silentPatient'));
    const medium = new GhostActor(eventOf('patient', 'PATIENT_WARD_B', 42, 26), def);
    const obsSlow = lookingAt(80, 26, 90, 26);
    const obsMedium = lookingAt(34, 26, 42, 26);
    slow.update(0.016, obsSlow);
    medium.update(0.016, obsMedium);
    const slowPose = run(slow, 1, () => obsSlow);
    const mediumPose = run(medium, 1, () => obsMedium);
    const turned = (p: { headBearing: number }, from: number): number => Math.abs(p.headBearing - from);
    expect(turned(mediumPose, 0)).toBeGreaterThan(turned(slowPose, 0));
  });

  it('The Reflection copies the player sideways, inside a small range', () => {
    const def = ghostDef('reflection');
    const ev: GhostEvent = { ...eventOf('reflection', 'STAFF_LOCKER_ROOM', 18.5, 45), yaw: -Math.PI / 2 };
    const a = new GhostActor(ev, def);
    const left = run(a, 3, () => ({ x: 13, y: 43, bearing: facing(13, 43, 18.5, 45), beamLevel: 1 }));
    const right = run(a, 3, () => ({ x: 13, y: 47, bearing: facing(13, 47, 18.5, 45), beamLevel: 1 }));
    expect(Math.abs(left.y - right.y)).toBeGreaterThan(0.2);
    expect(Math.abs(left.y - 45)).toBeLessThanOrEqual(0.36);
  });

  it('dismiss() fades a ghost out quickly', () => {
    const a = new GhostActor(eventOf('nurse', 'MC1', 30, 16), ghostDef('nurse'));
    run(a, 3, () => lookingAt(10, 16, 30, 16));
    a.dismiss();
    run(a, 1, () => lookingAt(10, 16, 30, 16));
    expect(a.finished).toBe(true);
  });

  it('is deterministic for the same event', () => {
    const def = ghostDef('faceless');
    const make = () => new GhostActor(eventOf('faceless', 'SC1', 40, 34, 77), def);
    const obs = (): ObserverState => ({ x: 10, y: 34, bearing: Math.PI, beamLevel: 1 });
    const a = run(make(), 20, obs);
    const b = run(make(), 20, obs);
    expect(b).toEqual(a);
  });
});
