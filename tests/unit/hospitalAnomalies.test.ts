import { Group } from 'three';
import { describe, expect, it } from 'vitest';
import { AnomalyManager } from '../../src/anomalies/AnomalyManager';
import { AnomalySpawner } from '../../src/anomalies/AnomalySpawner';
import { difficultyScore } from '../../src/anomalies/Difficulty';
import { createRng } from '../../src/core/Random';
import { RoundManager } from '../../src/gameplay/RoundManager';
import { DEFAULT_RULES } from '../../src/gameplay/GameRules';
import { ROOMS } from '../../src/world/maps/abandoned-hospital/HospitalLayout';
import { HOSPITAL_ANOMALIES, HOSPITAL_BEHAVIORS } from '../../src/world/maps/abandoned-hospital/HospitalAnomalies';
import { ALL_PROPS } from '../../src/world/maps/abandoned-hospital/HospitalPlacements';
import { HospitalTargets } from '../../src/world/maps/abandoned-hospital/HospitalTargets';

const targetPlacements = ALL_PROPS.filter((p) => p.target);

/** A HospitalTargets with a plain Group for every target prop (no renderer, no physics). */
function makeTargets(): HospitalTargets {
  const targets = new HospitalTargets();
  for (const p of targetPlacements) {
    const object = new Group();
    object.rotation.y = p.rot;
    targets.register({ id: p.target as string, object, collider: null, home: { x: p.x, y: p.lift, z: -p.y, yaw: p.rot }, extra: p.hidden ?? false });
  }
  return targets;
}

const zoneOf = (x: number, y: number): string | undefined =>
  ROOMS.find((r) => x >= r.rect.x0 && x < r.rect.x1 && y >= r.rect.y0 && y < r.rect.y1 && r.id !== 'MAIN_ENTRANCE')?.zone;

describe('Hospital anomalies (starter set)', () => {
  it('has 20 enabled definitions with unique ids and a behaviour each', () => {
    expect(HOSPITAL_ANOMALIES).toHaveLength(20);
    expect(new Set(HOSPITAL_ANOMALIES.map((a) => a.id)).size).toBe(20);
    for (const a of HOSPITAL_ANOMALIES) {
      expect(a.enabled).toBe(true);
      expect(HOSPITAL_BEHAVIORS[a.id], a.id).toBeDefined();
      expect(difficultyScore(a.scores)).toBeGreaterThan(0);
      expect(a.spawnWeight).toBeGreaterThan(0);
    }
  });

  it('points every anomaly at an existing target, one anomaly per target', () => {
    const ids = new Set(targetPlacements.map((p) => p.target));
    expect(ids.size).toBe(targetPlacements.length);
    const used = HOSPITAL_ANOMALIES.map((a) => a.targetId);
    expect(new Set(used).size).toBe(used.length);
    for (const t of used) expect(ids.has(t), t).toBe(true);
  });

  it('says the right zone for every target that stands in a room', () => {
    for (const a of HOSPITAL_ANOMALIES) {
      const p = targetPlacements.find((t) => t.target === a.targetId);
      expect(p).toBeDefined();
      if (!p || p.hidden) continue;
      expect(zoneOf(p.x, p.y), a.id).toBe(a.areaId);
    }
  });

  it('applies, verifies and restores every anomaly through the shared AnomalyManager', () => {
    const targets = makeTargets();
    const manager = new AnomalyManager(HOSPITAL_ANOMALIES, targets, HOSPITAL_BEHAVIORS, null);
    for (const a of HOSPITAL_ANOMALIES) {
      expect(manager.activate(a.id), a.id).toEqual({ ok: true });
      expect(targets.isNormal(a.targetId), `${a.id} changed nothing`).toBe(false);
      expect(manager.deactivate(a.id), a.id).toEqual({ ok: true });
      expect(targets.isNormal(a.targetId), `${a.id} did not restore`).toBe(true);
    }
    expect(targets.nonNormalTargets()).toEqual([]);
  });

  it('hides the added props until an anomaly adds them', () => {
    const targets = makeTargets();
    for (const p of targetPlacements.filter((t) => t.hidden)) expect(targets.positionOf(p.target as string)).toBeDefined();
    const manager = new AnomalyManager(HOSPITAL_ANOMALIES, targets, HOSPITAL_BEHAVIORS, null);
    expect(targets.nonNormalTargets()).toEqual([]);
    manager.activate('HA016');
    expect(targets.nonNormalTargets()).toEqual(['T-X-WHEELCHAIR-MC1']);
    expect(manager.reset()).toEqual({ ok: true });
  });

  it('runs a full session with the existing RoundManager: right and wrong decisions', () => {
    const targets = makeTargets();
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
    const right = rounds.submitDecision('anomaly');
    expect(right?.correct).toBe(true);
    rounds.nextRound();
    expect(manager.active).toHaveLength(1);
    const wrong = rounds.submitDecision('normal');
    expect(wrong?.correct).toBe(false);
    expect(wrong?.lives).toBe(DEFAULT_RULES.startingLives - 1);
  });

  it('never reveals the answer in the public state', () => {
    const targets = makeTargets();
    const manager = new AnomalyManager(HOSPITAL_ANOMALIES, targets, HOSPITAL_BEHAVIORS, null);
    const spawner = new AnomalySpawner(HOSPITAL_ANOMALIES, manager, createRng(1));
    const rounds = new RoundManager(DEFAULT_RULES, { reset: () => manager.reset(), spawn: (s) => spawner.spawn(s) }, createRng(1));
    rounds.startSession();
    const json = JSON.stringify(rounds.publicState);
    expect(json).not.toMatch(/HA\d{3}|T-/);
  });
});
