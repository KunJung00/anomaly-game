import { Group } from 'three';
import { describe, expect, it } from 'vitest';
import { AnomalyManager } from '../../src/anomalies/AnomalyManager';
import { AnomalySpawner } from '../../src/anomalies/AnomalySpawner';
import { difficultyScore } from '../../src/anomalies/Difficulty';
import { createRng } from '../../src/core/Random';
import { RoundManager } from '../../src/gameplay/RoundManager';
import { DEFAULT_RULES } from '../../src/gameplay/GameRules';
import { CORRIDORS, ROOMS } from '../../src/world/maps/abandoned-hospital/HospitalLayout';
import { GHOST_ANOMALY_WEIGHT, GHOST_TARGETS, ghostOfAnomaly, HOSPITAL_ANOMALIES, HOSPITAL_BEHAVIORS } from '../../src/world/maps/abandoned-hospital/HospitalAnomalies';
import { anomalyChange, decoyChange } from '../../src/world/maps/abandoned-hospital/HospitalPatches';
import { GhostPresence } from '../../src/world/maps/abandoned-hospital/GhostPresence';
import { GHOST_IDS } from '../../src/hospital/ghosts/GhostCatalog';
import { HospitalTargets } from '../../src/world/maps/abandoned-hospital/HospitalTargets';
import { HOSPITAL_EVENTS } from '../../src/world/maps/abandoned-hospital/events/HospitalEventDefs';

/** A HospitalTargets with a stand-in event for every anomaly (no renderer, no physics). */
function makeTargets(): { targets: HospitalTargets; armed: Map<string, boolean> } {
  const targets = new HospitalTargets();
  const armed = new Map<string, boolean>();
  for (const targetId of HOSPITAL_ANOMALIES.map((a) => a.targetId)) {
    armed.set(targetId, false);
    targets.register({
      id: targetId,
      object: new Group(),
      collider: null,
      home: { x: 0, y: 0, z: 0, yaw: 0 },
      extra: false,
      event: { isArmed: () => armed.get(targetId) === true, setArmed: (on) => armed.set(targetId, on) },
    });
  }
  return { targets, armed };
}

const spaceRect = (id: string) => ROOMS.find((r) => r.id === id)?.rect ?? CORRIDORS.find((c) => c.id === id)?.rect;

describe('Hospital anomalies (events and ghosts)', () => {
  it('has the 22 approved events and the ten ghosts, enabled, with unique ids, targets and a behaviour each', () => {
    expect(HOSPITAL_ANOMALIES).toHaveLength(32);
    expect(new Set(HOSPITAL_ANOMALIES.map((a) => a.id)).size).toBe(32);
    expect(new Set(HOSPITAL_ANOMALIES.map((a) => a.targetId)).size).toBe(32);
    for (const a of HOSPITAL_ANOMALIES) {
      expect(a.enabled).toBe(true);
      expect(a.primaryType).toBe(a.id.startsWith('HG') ? 'entity' : 'event');
      expect(HOSPITAL_BEHAVIORS[a.id], a.id).toBeDefined();
      expect(difficultyScore(a.scores)).toBeGreaterThan(0);
      expect(a.spawnWeight).toBeGreaterThan(0);
    }
  });

  it('has no anomaly that is only a missing or turned object any more', () => {
    for (const a of HOSPITAL_ANOMALIES) {
      expect(a.secondaryTags).not.toContain('missing');
      expect(a.secondaryTags).not.toContain('turned');
      expect(a.name).not.toMatch(/is missing|is turned/i);
    }
  });

  it('places every event inside the room or corridor it watches, in the right zone', () => {
    for (const e of HOSPITAL_EVENTS) {
      const r = spaceRect(e.space);
      expect(r, e.id).toBeDefined();
      if (!r) continue;
      // the anchor may sit on the wall surface (windows, screens, doors), so allow the wall's half thickness
      expect(e.x, e.id).toBeGreaterThanOrEqual(r.x0 - 0.2);
      expect(e.x, e.id).toBeLessThanOrEqual(r.x1 + 0.2);
      expect(e.y, e.id).toBeGreaterThanOrEqual(r.y0 - 0.2);
      expect(e.y, e.id).toBeLessThanOrEqual(r.y1 + 0.2);
      const room = ROOMS.find((x) => x.id === e.space);
      if (room) expect(e.zone, e.id).toBe(room.zone);
    }
  });

  it('lures the player with a sound only where the event waits for them to come close', () => {
    for (const e of HOSPITAL_EVENTS.filter((x) => x.lure)) expect(e.trigger.kind, e.id).toBe('near');
  });

  it('arms, verifies and restores every event through the shared AnomalyManager', () => {
    const { targets, armed } = makeTargets();
    const manager = new AnomalyManager(HOSPITAL_ANOMALIES, targets, HOSPITAL_BEHAVIORS, null);
    expect(targets.nonNormalTargets()).toEqual([]);
    for (const a of HOSPITAL_ANOMALIES) {
      expect(manager.activate(a.id), a.id).toEqual({ ok: true });
      expect(armed.get(a.targetId), a.id).toBe(true);
      expect(targets.isNormal(a.targetId)).toBe(false);
      expect(manager.deactivate(a.id), a.id).toEqual({ ok: true });
      expect(armed.get(a.targetId), a.id).toBe(false);
    }
    expect(targets.nonNormalTargets()).toEqual([]);
  });

  it('applies the server changes: an anomaly arms its event, a decoy changes nothing', () => {
    const { targets, armed } = makeTargets();
    const manager = new AnomalyManager(HOSPITAL_ANOMALIES, targets, HOSPITAL_BEHAVIORS, null);
    const a = HOSPITAL_ANOMALIES[0]!;
    const real = anomalyChange(a);
    const decoy = decoyChange(a.targetId);
    expect(real.patch).toEqual({ visible: true, yawOffset: 0, variant: 'event', faces: {} });
    expect(decoy.patch).toEqual({ visible: true, yawOffset: 0, variant: 'default', faces: {} });
    // same shape, so a client cannot tell them apart before the event happens
    expect(Object.keys(real.patch).sort()).toEqual(Object.keys(decoy.patch).sort());
    expect(manager.applyChange({ targetId: decoy.targetId, patch: decoy.patch, cue: null })).toEqual({ ok: true });
    expect(armed.get(a.targetId)).toBe(false);
    expect(manager.applyChange({ targetId: real.targetId, patch: real.patch, cue: null })).toEqual({ ok: true });
    expect(armed.get(a.targetId)).toBe(true);
    expect(manager.reset()).toEqual({ ok: true });
    expect(armed.get(a.targetId)).toBe(false);
  });

  it('runs a full session with the existing RoundManager: right and wrong decisions', () => {
    const { targets } = makeTargets();
    const manager = new AnomalyManager(HOSPITAL_ANOMALIES, targets, HOSPITAL_BEHAVIORS, null);
    const spawner = new AnomalySpawner(HOSPITAL_ANOMALIES, manager, createRng(7));
    const rounds = new RoundManager(
      { ...DEFAULT_RULES, totalRounds: 3, anomalyChance: 1 },
      { reset: () => manager.reset(), spawn: (stage) => spawner.spawn(stage) },
      createRng(3),
    );
    rounds.startSession();
    expect(rounds.publicState.phase).toBe('exploring');
    expect(manager.active).toHaveLength(1);
    expect(rounds.submitDecision('anomaly')?.correct).toBe(true);
    rounds.nextRound();
    expect(manager.active).toHaveLength(1);
    const wrong = rounds.submitDecision('normal');
    expect(wrong?.correct).toBe(false);
    expect(wrong?.lives).toBe(DEFAULT_RULES.startingLives - 1);
  });

  it('never reveals the answer in the public state', () => {
    const { targets } = makeTargets();
    const manager = new AnomalyManager(HOSPITAL_ANOMALIES, targets, HOSPITAL_BEHAVIORS, null);
    const spawner = new AnomalySpawner(HOSPITAL_ANOMALIES, manager, createRng(1));
    const rounds = new RoundManager(DEFAULT_RULES, { reset: () => manager.reset(), spawn: (s) => spawner.spawn(s) }, createRng(1));
    rounds.startSession();
    expect(JSON.stringify(rounds.publicState)).not.toMatch(/H[EG]\d{2}|T-(EV|GH)/);
  });

  it('makes each ghost an anomaly: arming it haunts the round, restoring it leaves no ghost', () => {
    expect([...GHOST_TARGETS.values()].sort()).toEqual([...GHOST_IDS].sort());
    const targets = new HospitalTargets();
    const presence = new GhostPresence();
    presence.registerTargets(targets);
    const ghosts = HOSPITAL_ANOMALIES.filter((a) => a.primaryType === 'entity');
    const manager = new AnomalyManager(ghosts, targets, HOSPITAL_BEHAVIORS, null);
    expect(presence.current).toBeNull();
    for (const a of ghosts) {
      expect(manager.activate(a.id), a.id).toEqual({ ok: true });
      expect(presence.current).toBe(ghostOfAnomaly(a.id));
      expect(manager.reset()).toEqual({ ok: true });
      expect(presence.current).toBeNull();
    }
    expect(ghostOfAnomaly('HE01')).toBeNull();
    expect(ghostOfAnomaly(null)).toBeNull();
  });

  it('chooses a ghost in about one round of five', () => {
    expect(GHOST_ANOMALY_WEIGHT).toBe(10);
    const { targets } = makeTargets();
    const manager = new AnomalyManager(HOSPITAL_ANOMALIES, targets, HOSPITAL_BEHAVIORS, null);
    const spawner = new AnomalySpawner(HOSPITAL_ANOMALIES, manager, createRng(11));
    const chance = createRng(12);
    let ghosts = 0;
    const seen = new Set<string>();
    for (let i = 0; i < 4000; i += 1) {
      if (chance.next() >= DEFAULT_RULES.anomalyChance) continue;
      const r = spawner.spawn(1 + (i % 8));
      if (r.ok && ghostOfAnomaly(r.anomalyId)) {
        ghosts += 1;
        seen.add(r.anomalyId);
      }
      manager.reset();
    }
    expect(ghosts / 4000).toBeGreaterThan(0.16);
    expect(ghosts / 4000).toBeLessThan(0.23);
    expect(seen.size).toBe(10);
  });
});
