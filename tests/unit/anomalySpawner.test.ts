import { describe, expect, it } from 'vitest';
import { ANOMALY_DEFINITIONS } from '../../src/anomalies/AnomalyDatabase';
import { AnomalyManager } from '../../src/anomalies/AnomalyManager';
import type { AnomalyTargets } from '../../src/anomalies/AnomalyManager';
import { AnomalySpawner } from '../../src/anomalies/AnomalySpawner';
import { createRng } from '../../src/core/Random';
import type { PropStatePatch } from '../../src/world/props/PropState';

/** Minimal targets: every target is a bag of fields; any ID is accepted. */
class MemTargets implements AnomalyTargets {
  broken = new Set<string>();
  state = new Map<string, PropStatePatch>();
  positionOf(): { x: number; y: number; z: number } {
    return { x: 0, y: 0, z: 0 };
  }
  normalPatch(): PropStatePatch {
    return { visible: true, yawOffset: 0, variant: 'default', faces: { 0: { kind: 'sign', lines: ['X'], bg: '#000', fg: '#fff' }, 1: { kind: 'sign', lines: ['X'], bg: '#000', fg: '#fff' } } };
  }
  private cur(id: string): PropStatePatch {
    return this.state.get(id) ?? this.normalPatch();
  }
  applyPatch(id: string, patch: PropStatePatch): void {
    if (this.broken.has(id)) throw new Error('boom');
    const c = this.cur(id);
    this.state.set(id, { ...c, ...patch, faces: { ...c.faces, ...patch.faces } });
  }
  restoreNormal(id: string): void {
    this.state.delete(id);
  }
  mismatches(): string[] {
    return [];
  }
  isNormal(id: string): boolean {
    return !this.state.has(id);
  }
  nonNormalTargets(): string[] {
    return [...this.state.keys()];
  }
}

function setup(seed: number, targets = new MemTargets()) {
  const manager = new AnomalyManager(ANOMALY_DEFINITIONS, targets);
  return { targets, manager, spawner: new AnomalySpawner(ANOMALY_DEFINITIONS, manager, createRng(seed)) };
}

describe('createRng', () => {
  it('is deterministic and in [0, 1)', () => {
    const a = createRng(42), b = createRng(42);
    for (let i = 0; i < 100; i++) {
      const v = a.next();
      expect(v).toBe(b.next());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('AnomalySpawner', () => {
  it('respects minRound and the enabled flag', () => {
    const { spawner } = setup(1);
    const round1 = spawner.candidates(1).map((d) => d.id);
    expect(round1).toContain('AN001');
    expect(round1).not.toContain('AN003'); // minRound 2
    expect(round1).not.toContain('AN006'); // disabled
    expect(spawner.candidates(5).map((d) => d.id)).toContain('AN017'); // minRound 3
  });

  it('spawns one valid anomaly and registers it', () => {
    const { spawner, manager } = setup(7);
    const r = spawner.spawn(1);
    expect(r.ok).toBe(true);
    expect(manager.active).toHaveLength(1);
  });

  it('is reproducible for the same seed', () => {
    const run = (seed: number) => {
      const { spawner, manager } = setup(seed);
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) {
        manager.reset();
        const r = spawner.spawn(4);
        if (r.ok) ids.push(r.anomalyId);
      }
      return ids;
    };
    expect(run(99)).toEqual(run(99));
    expect(run(99)).not.toEqual(run(100));
  });

  it('follows the weights roughly (spawn weight, not difficulty, decides)', () => {
    const { spawner, manager } = setup(5);
    const counts = new Map<string, number>();
    for (let i = 0; i < 3000; i++) {
      manager.reset();
      const r = spawner.spawn(1);
      if (r.ok) counts.set(r.anomalyId, (counts.get(r.anomalyId) ?? 0) + 1);
    }
    // Round 1 pool: all weights are 10 except AN020 (8)
    const a = counts.get('AN001') ?? 0;
    const b = counts.get('AN020') ?? 0;
    expect(a).toBeGreaterThan(b * 0.9);
    expect(counts.size).toBe(spawner.candidates(1).length);
  });

  it('skips a failing candidate and tries another', () => {
    let rejectionsSeen = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const t = new MemTargets();
      for (const d of ANOMALY_DEFINITIONS) if (d.id !== 'AN004') t.broken.add(d.targetId);
      const { spawner } = setup(seed, t);
      expect(spawner.spawn(1)).toEqual({ ok: true, anomalyId: 'AN004' });
      rejectionsSeen += spawner.lastRejections.length;
    }
    expect(rejectionsSeen).toBeGreaterThan(0);
  });

  it('reports failure when nothing can spawn', () => {
    const t = new MemTargets();
    for (const d of ANOMALY_DEFINITIONS) t.broken.add(d.targetId);
    const { spawner, manager } = setup(3, t);
    expect(spawner.spawn(1).ok).toBe(false);
    expect(manager.active).toEqual([]);
    expect(spawner.lastRejections.length).toBeGreaterThan(0);
  });
});
