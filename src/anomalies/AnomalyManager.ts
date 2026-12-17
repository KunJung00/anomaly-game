import { ANOMALY_BEHAVIORS } from './AnomalyBehavior';
import { ANOMALY_SOUNDS } from './AnomalySounds';
import type { SoundEffects } from '../audio/SoundTypes';
import type { AnomalyBehavior } from './AnomalyBehavior';
import type { AnomalyDefinition } from './AnomalyTypes';
import type { PropStatePatch } from '../world/props/PropState';
import type { SoundCue } from '../audio/SoundTypes';

/** A change the multiplayer server sends: the complete target state and an optional sound. */
export interface AppliedChange {
  targetId: string;
  patch: PropStatePatch;
  cue: SoundCue | null;
}

/** What the manager needs from the world (implemented by StationProps). */
export interface AnomalyTargets {
  normalPatch(targetId: string): PropStatePatch;
  applyPatch(targetId: string, patch: PropStatePatch): void;
  restoreNormal(targetId: string): void;
  mismatches(targetId: string, patch: PropStatePatch): string[];
  isNormal(targetId: string): boolean;
  nonNormalTargets(): string[];
  /** World position of the prop (used to place anomaly sounds). */
  positionOf(targetId: string): { x: number; y: number; z: number };
}

export type AnomalyResult = { ok: true } | { ok: false; reason: string };

/**
 * AnomalyManager — apply / verify / restore anomalies (specification 9.5).
 * It does not choose anomalies; the spawner (a later task) does.
 */
export class AnomalyManager {
  private readonly definitions: ReadonlyMap<string, AnomalyDefinition>;
  private readonly behaviors: Readonly<Record<string, AnomalyBehavior>>;
  private readonly targets: AnomalyTargets;
  private readonly activeIds = new Set<string>();
  /** Targets changed by `applyChange` (multiplayer), restored by `reset`. */
  private readonly changedTargets = new Set<string>();
  private readonly sound: SoundEffects | null;

  constructor(
    definitions: readonly AnomalyDefinition[],
    targets: AnomalyTargets,
    behaviors: Readonly<Record<string, AnomalyBehavior>> = ANOMALY_BEHAVIORS,
    sound: SoundEffects | null = null,
  ) {
    this.sound = sound;
    this.definitions = new Map(definitions.map((d) => [d.id, d]));
    this.targets = targets;
    this.behaviors = behaviors;
  }

  get active(): string[] {
    return [...this.activeIds];
  }

  /** Whether the anomaly could be activated right now (enabled, has a behaviour, no conflict). */
  canActivate(id: string): AnomalyResult {
    const def = this.definitions.get(id);
    if (!def) return fail(`unknown anomaly ${id}`);
    if (!def.enabled) return fail(`${id} is disabled`);
    if (!this.behaviors[id]) return fail(`${id} has no behaviour`);
    if (this.activeIds.has(id)) return fail(`${id} is already active`);
    if (ANOMALY_SOUNDS[id]?.soundOnly && !this.sound) return fail(`${id} needs the audio system`);
    for (const otherId of this.activeIds) {
      const other = this.definitions.get(otherId);
      if (other && (other.conflictGroup === def.conflictGroup || other.targetId === def.targetId)) {
        return fail(`${id} conflicts with active ${otherId}`);
      }
    }
    return { ok: true };
  }

  activate(id: string): AnomalyResult {
    const check = this.canActivate(id);
    if (!check.ok) return check;
    const def = this.definitions.get(id) as AnomalyDefinition;
    const behavior = this.behaviors[id] as AnomalyBehavior;
    try {
      if (!this.targets.isNormal(def.targetId)) {
        return fail(`target ${def.targetId} is not in its normal state`);
      }
      const patch = behavior(this.targets.normalPatch(def.targetId));
      const sound = ANOMALY_SOUNDS[id];
      const hasPatch = Object.keys(patch).length > 0;
      if (hasPatch) {
        this.targets.applyPatch(def.targetId, patch);
        const problems = this.targets.mismatches(def.targetId, patch);
        if (problems.length > 0) {
          this.targets.restoreNormal(def.targetId);
          return fail(`verification failed: ${problems.join('; ')}`);
        }
        if (this.targets.isNormal(def.targetId)) {
          this.targets.restoreNormal(def.targetId);
          return fail(`${id} changed nothing (target still normal)`);
        }
      } else if (!sound) {
        return fail(`${id} has neither a visual change nor a sound`);
      }
      if (sound && this.sound) {
        this.sound.startCue(`anomaly:${id}`, sound.cue, this.targets.positionOf(def.targetId));
        if (!this.sound.isCuePlaying(`anomaly:${id}`)) {
          this.sound.stopCue(`anomaly:${id}`);
          if (hasPatch) this.targets.restoreNormal(def.targetId);
          return fail(`sound for ${id} did not start`);
        }
      }
    } catch (error) {
      this.sound?.stopCue(`anomaly:${id}`);
      this.tryRestore(def.targetId);
      return fail((error as Error).message);
    }
    this.activeIds.add(id);
    return { ok: true };
  }

  deactivate(id: string): AnomalyResult {
    const def = this.definitions.get(id);
    if (!def || !this.activeIds.has(id)) return fail(`${id} is not active`);
    this.sound?.stopCue(`anomaly:${id}`);
    this.targets.restoreNormal(def.targetId);
    if (!this.targets.isNormal(def.targetId)) return fail(`${def.targetId} did not return to normal`);
    if (this.sound?.isCuePlaying(`anomaly:${id}`)) return fail(`sound for ${id} did not stop`);
    this.activeIds.delete(id);
    return { ok: true };
  }

  /**
   * Apply a change that the multiplayer server built (no anomaly id): set the target to the
   * given state, verify it on the real scene objects, and start the sound. The change may be a
   * decoy (the normal state): that succeeds and changes nothing. On failure the target is
   * restored and the reason returned, so the caller can report it.
   */
  applyChange(change: AppliedChange): AnomalyResult {
    const key = `change:${change.targetId}`;
    try {
      this.targets.applyPatch(change.targetId, change.patch);
      this.changedTargets.add(change.targetId);
      const problems = this.targets.mismatches(change.targetId, change.patch);
      if (problems.length > 0) {
        this.targets.restoreNormal(change.targetId);
        return fail(`verification failed: ${problems.join('; ')}`);
      }
      if (change.cue) {
        if (!this.sound) {
          // A sound-only anomaly cannot be perceived without audio; a visual one still can.
          if (this.targets.isNormal(change.targetId)) {
            return fail(`${change.targetId}: the change is a sound and audio is not available`);
          }
        } else {
          this.sound.startCue(key, change.cue, this.targets.positionOf(change.targetId));
          if (!this.sound.isCuePlaying(key)) {
            this.sound.stopCue(key);
            this.targets.restoreNormal(change.targetId);
            return fail(`sound for ${change.targetId} did not start`);
          }
        }
      }
    } catch (error) {
      this.sound?.stopCue(key);
      this.tryRestore(change.targetId);
      return fail((error as Error).message);
    }
    return { ok: true };
  }

  /** Restore every active anomaly, then verify that no target anywhere is changed. */
  reset(): AnomalyResult {
    for (const id of [...this.activeIds]) {
      const result = this.deactivate(id);
      if (!result.ok) return result;
    }
    for (const targetId of [...this.changedTargets]) {
      this.sound?.stopCue(`change:${targetId}`);
      this.targets.restoreNormal(targetId);
      this.changedTargets.delete(targetId);
    }
    const stray = this.targets.nonNormalTargets();
    return stray.length === 0 ? { ok: true } : fail(`targets not normal after reset: ${stray.join(', ')}`);
  }

  private tryRestore(targetId: string): void {
    try {
      this.targets.restoreNormal(targetId);
    } catch {
      /* the original error is reported */
    }
  }
}

function fail(reason: string): AnomalyResult {
  return { ok: false, reason };
}
