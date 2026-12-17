import type { Rng } from '../core/Random';
import type { SpawnResult } from '../anomalies/AnomalySpawner';
import { judge } from './DecisionManager';
import type { Decision, DecisionOutcome } from './DecisionManager';
import type { GameRules } from './GameRules';

/** What the round manager needs from the anomaly system. */
export interface AnomalyControl {
  /** Restore everything and verify. */
  reset(): { ok: true } | { ok: false; reason: string };
  spawn(stage: number): SpawnResult;
}

export type Phase = 'idle' | 'exploring' | 'feedback' | 'finished';
export type SessionResult = 'won' | 'lost' | null;

export interface Feedback extends DecisionOutcome {
  /** Revealed only after the decision. */
  anomalyId: string | null;
  progress: number;
  lives: number;
  sessionResult: SessionResult;
  /** Human-readable note on the consequence that was applied. */
  consequence: 'none' | 'lifeLost' | 'progressReset' | 'gameEnded';
}

/** State safe to show the player: it never contains the answer. */
export interface PublicState {
  phase: Phase;
  /** 1-based count of rounds played in this session, including the current one. */
  roundNumber: number;
  progress: number;
  totalRounds: number;
  lives: number;
  sessionResult: SessionResult;
}

/**
 * RoundManager — round lifecycle and progression.
 * idle -> exploring -> (decision) -> feedback -> exploring ... -> finished.
 */
export class RoundManager {
  private readonly rules: GameRules;
  private readonly anomalies: AnomalyControl;
  private readonly rng: Rng;
  private phase: Phase = 'idle';
  private roundNumber = 0;
  private progress = 0;
  private lives = 0;
  private result: SessionResult = null;
  private hasAnomaly = false;
  private anomalyId: string | null = null;
  /** Anomaly spawns that failed (round ran without an anomaly instead). */
  spawnFailures: string[] = [];
  lastFeedback: Feedback | null = null;

  constructor(rules: GameRules, anomalies: AnomalyControl, rng: Rng) {
    this.rules = rules;
    this.anomalies = anomalies;
    this.rng = rng;
  }

  get publicState(): PublicState {
    return {
      phase: this.phase,
      roundNumber: this.roundNumber,
      progress: this.progress,
      totalRounds: this.rules.totalRounds,
      lives: this.lives,
      sessionResult: this.result,
    };
  }

  startSession(): void {
    this.progress = 0;
    this.lives = this.rules.startingLives;
    this.roundNumber = 0;
    this.result = null;
    this.lastFeedback = null;
    this.spawnFailures = [];
    this.beginRound();
  }

  /** Leave the feedback screen and start the next round. */
  nextRound(): boolean {
    if (this.phase !== 'feedback') return false;
    this.beginRound();
    return true;
  }

  /**
   * Multiplayer: replace the current round's anomaly (clients could not apply it).
   * Only while exploring. If nothing can be spawned the round continues without an anomaly.
   */
  respawn(): SpawnResult | null {
    if (this.phase !== 'exploring') return null;
    this.hasAnomaly = false;
    this.anomalyId = null;
    const spawned = this.anomalies.spawn(this.progress + 1);
    if (spawned.ok) {
      this.hasAnomaly = true;
      this.anomalyId = spawned.anomalyId;
    } else {
      this.spawnFailures.push(spawned.reason);
    }
    return spawned;
  }

  /** Whether the current round has an anomaly. Server-side only: never put this in a client message. */
  get currentAnomalyId(): string | null {
    return this.anomalyId;
  }

  submitDecision(decision: Decision): Feedback | null {
    if (this.phase !== 'exploring') return null;
    const outcome = judge(decision, this.hasAnomaly);
    let consequence: Feedback['consequence'] = 'none';
    if (outcome.correct) {
      this.progress += 1;
      if (this.progress >= this.rules.totalRounds) this.result = 'won';
    } else {
      switch (this.rules.failureConsequence) {
        case 'loseLife':
          this.lives -= 1;
          consequence = 'lifeLost';
          if (this.lives <= 0) this.result = 'lost';
          break;
        case 'resetProgress':
          this.progress = 0;
          consequence = 'progressReset';
          break;
        case 'endGame':
          this.result = 'lost';
          consequence = 'gameEnded';
          break;
      }
    }
    const feedback: Feedback = {
      ...outcome,
      anomalyId: this.anomalyId,
      progress: this.progress,
      lives: this.lives,
      sessionResult: this.result,
      consequence,
    };
    this.lastFeedback = feedback;
    this.phase = this.result ? 'finished' : 'feedback';
    return feedback;
  }

  private beginRound(): void {
    this.roundNumber += 1;
    this.hasAnomaly = false;
    this.anomalyId = null;
    const reset = this.anomalies.reset();
    if (!reset.ok) {
      throw new Error(`Environment reset failed: ${reset.reason}`);
    }
    if (this.rng.next() < this.rules.anomalyChance) {
      // Difficulty stage follows progress, so a reset-to-start also resets the difficulty.
      const spawned = this.anomalies.spawn(this.progress + 1);
      if (spawned.ok) {
        this.hasAnomaly = true;
        this.anomalyId = spawned.anomalyId;
      } else {
        this.spawnFailures.push(spawned.reason);
      }
    }
    this.phase = 'exploring';
  }
}
