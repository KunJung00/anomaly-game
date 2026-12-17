import type { Rng } from '../core/Random';
import type { AnomalyManager } from './AnomalyManager';
import type { AnomalyDefinition } from './AnomalyTypes';

export type SpawnResult = { ok: true; anomalyId: string } | { ok: false; reason: string };

/**
 * AnomalySpawner — specification 9.4:
 * candidate selection -> weighted random selection -> compatibility, conflict and round
 * validation -> apply -> verify -> register. The manager does the last four steps; if a
 * candidate fails, the next weighted pick is tried, so one broken anomaly cannot stall a round.
 */
export class AnomalySpawner {
  private readonly definitions: readonly AnomalyDefinition[];
  private readonly manager: AnomalyManager;
  private readonly rng: Rng;
  /** Why each rejected candidate was skipped in the last `spawn` call (for diagnostics). */
  lastRejections: string[] = [];

  constructor(definitions: readonly AnomalyDefinition[], manager: AnomalyManager, rng: Rng) {
    this.definitions = definitions;
    this.manager = manager;
    this.rng = rng;
  }

  /** Enabled anomalies whose round window contains `round` and that the manager could activate now. */
  candidates(round: number, multiplayer = false): AnomalyDefinition[] {
    return this.definitions.filter(
      (d) =>
        d.enabled &&
        round >= d.minRound &&
        (d.maxRound === null || round <= d.maxRound) &&
        (!multiplayer || d.multiplayerSupported) &&
        this.manager.canActivate(d.id).ok,
    );
  }

  spawn(round: number, multiplayer = false): SpawnResult {
    this.lastRejections = [];
    const pool = this.candidates(round, multiplayer);
    while (pool.length > 0) {
      const index = this.pickIndex(pool);
      const picked = pool.splice(index, 1)[0] as AnomalyDefinition;
      const result = this.manager.activate(picked.id);
      if (result.ok) {
        return { ok: true, anomalyId: picked.id };
      }
      this.lastRejections.push(`${picked.id}: ${result.reason}`);
    }
    return { ok: false, reason: `no spawnable anomaly for round ${round}` };
  }

  private pickIndex(pool: readonly AnomalyDefinition[]): number {
    const total = pool.reduce((sum, d) => sum + d.spawnWeight, 0);
    let roll = this.rng.next() * total;
    for (let i = 0; i < pool.length; i++) {
      roll -= (pool[i] as AnomalyDefinition).spawnWeight;
      if (roll < 0) return i;
    }
    return pool.length - 1;
  }
}
