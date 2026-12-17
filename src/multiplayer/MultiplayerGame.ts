import { ANOMALY_DEFINITIONS } from '../anomalies/AnomalyDatabase';
import { anomalyChange, decoyChange } from '../anomalies/AnomalyPatches';
import type { AnomalyDefinition } from '../anomalies/AnomalyTypes';
import { createRng } from '../core/Random';
import type { Rng } from '../core/Random';
import type { Decision } from '../gameplay/DecisionManager';
import type { GameRules } from '../gameplay/GameRules';
import { validateRules } from '../gameplay/GameRules';
import { RoundManager } from '../gameplay/RoundManager';
import type { PublicState } from '../gameplay/RoundManager';
import type { ErrorCode, RoundStartMessage, WorldChange } from './messages/Messages';

export interface GameTimeouts {
  /** After the first decision of a round, the others have this long (ms). */
  decisionMs: number;
  /** With fewer than 2 connected players for this long, the game ends as abandoned. */
  abandonMs: number;
}

export const DEFAULT_GAME_TIMEOUTS: GameTimeouts = { decisionMs: 90_000, abandonMs: 60_000 };

/** How often the server replaces an anomaly that clients cannot apply, before it gives up for that round. */
export const MAX_RESPAWNS = 3;

export type GameResult<T> = { ok: true; value: T } | { ok: false; code: ErrorCode; message: string };

function fail<T>(code: ErrorCode, message: string): GameResult<T> {
  return { ok: false, code, message };
}

export interface TeamFeedback {
  roundId: number;
  correct: boolean;
  correctVotes: number;
  voters: number;
  anomalyId: string | null;
  anomalyName: string | null;
  lives: number;
  progress: number;
}

/**
 * MultiplayerGame — the server-side game for one room (rule A: everyone decides, the team is
 * correct when more than half of the voters are correct, ties are wrong, lives and progress are
 * shared). Pure logic: no network and no scene. The server picks anomalies from data and seed;
 * clients apply them and may report `anomalyFailed`.
 */
export class MultiplayerGame {
  private readonly rules: GameRules;
  private readonly definitions: readonly AnomalyDefinition[];
  private readonly timeouts: GameTimeouts;
  private readonly rounds: RoundManager;
  private readonly pickRng: Rng;
  /** Separate stream for decoys, so adding them did not change which anomalies a seed produces. */
  private readonly decoyRng: Rng;
  private readonly members: string[];
  private readonly connected = new Set<string>();

  private revision = 0;
  private respawns = 0;
  /** Anomalies that clients could not apply in this round. */
  private excluded = new Set<string>();
  /** The decoy of the current round and revision (stable across reconnects). */
  private decoy: { key: string; change: WorldChange } | null = null;
  private failureReports = new Set<string>();
  private decisions = new Map<string, Decision>();
  private firstDecisionAt: number | null = null;
  private continues = new Set<string>();
  private lowSince: number | null = null;
  private abandoned = false;
  private lastFeedback: TeamFeedback | null = null;

  constructor(
    rules: GameRules,
    playerIds: readonly string[],
    now: number,
    definitions: readonly AnomalyDefinition[] = ANOMALY_DEFINITIONS,
    timeouts: GameTimeouts = DEFAULT_GAME_TIMEOUTS,
  ) {
    const problems = validateRules(rules);
    if (problems.length > 0) throw new Error(`Invalid game rules: ${problems.join('; ')}`);
    this.rules = rules;
    this.definitions = definitions;
    this.timeouts = timeouts;
    this.members = [...playerIds];
    for (const id of playerIds) this.connected.add(id);
    // Same stream derivation as singleplayer, so a seed means the same sequence.
    this.pickRng = createRng((rules.seed ^ 0x9e3779b9) >>> 0);
    this.decoyRng = createRng((rules.seed ^ 0x85ebca6b) >>> 0);
    this.rounds = new RoundManager(
      rules,
      {
        reset: () => {
          this.excluded = new Set();
          return { ok: true };
        },
        spawn: (stage) => this.pick(stage),
      },
      createRng(rules.seed),
    );
    this.rounds.startSession();
    this.resetRoundState();
    this.lowSince = this.connected.size < 2 ? now : null;
  }

  get state(): PublicState {
    return this.rounds.publicState;
  }

  get roundId(): number {
    return this.rounds.publicState.roundNumber;
  }

  get isFinished(): boolean {
    return this.abandoned || this.rounds.publicState.phase === 'finished';
  }

  get result(): 'won' | 'lost' | 'abandoned' | null {
    if (this.abandoned) return 'abandoned';
    return this.rounds.publicState.sessionResult;
  }

  get feedback(): TeamFeedback | null {
    return this.lastFeedback;
  }

  /**
   * Message that starts (or restarts, after a respawn) the current round. It always holds exactly
   * one change: the real anomaly, or a decoy (a target's normal state) in a round without one.
   * It carries no anomaly id and no flag, so the message does not tell whether the round has one.
   */
  roundStart(): RoundStartMessage {
    const id = this.rounds.currentAnomalyId;
    const def = id ? this.definitions.find((d) => d.id === id) : undefined;
    const change = def ? anomalyChange(def) : this.decoyForRound();
    return { v: 1, type: 'roundStart', roundId: this.roundId, roundNumber: this.roundId, revision: this.revision, world: [change] };
  }

  private decoyForRound(): WorldChange {
    const key = `${this.roundId}:${this.revision}`;
    if (this.decoy?.key !== key) {
      const stage = this.rounds.publicState.progress + 1;
      const pool = this.definitions.filter(
        (d) => d.enabled && d.multiplayerSupported && stage >= d.minRound && (d.maxRound === null || stage <= d.maxRound),
      );
      const from = pool.length > 0 ? pool : this.definitions;
      const total = from.reduce((sum, d) => sum + d.spawnWeight, 0);
      let roll = this.decoyRng.next() * total;
      let chosen = from[from.length - 1] as AnomalyDefinition;
      for (const d of from) {
        roll -= d.spawnWeight;
        if (roll < 0) {
          chosen = d;
          break;
        }
      }
      this.decoy = { key, change: decoyChange(chosen.targetId) };
    }
    return (this.decoy as { key: string; change: WorldChange }).change;
  }

  /** The anomaly of the current round (server side only: it never goes into `roundStart`). */
  get currentAnomalyId(): string | null {
    return this.rounds.currentAnomalyId;
  }

  /** Ids of players who have already decided this round (not what they chose). */
  get decided(): string[] {
    return [...this.decisions.keys()];
  }

  setConnected(id: string, connected: boolean, now: number): void {
    if (!this.members.includes(id)) return;
    if (connected) this.connected.add(id);
    else this.connected.delete(id);
    this.updateLow(now);
    // Everyone still connected may already have decided.
    if (!connected && !this.isFinished && this.rounds.publicState.phase === 'exploring' && this.decisions.size > 0) this.resolveIfReady();
  }

  /**
   * A decision from one player. `inGate` is the server's own check that the player's last accepted
   * position is in the decision area (the client's claim is never used).
   */
  submitDecision(id: string, roundId: number, choice: Decision, inGate: boolean, now: number): GameResult<{ resolved: boolean }> {
    if (this.isFinished || this.rounds.publicState.phase !== 'exploring') return fail('badState', 'No decision is possible now.');
    if (!this.members.includes(id)) return fail('unauthorized', 'You are not in this game.');
    if (roundId !== this.roundId) return fail('badState', 'That round is over.');
    if (this.decisions.has(id)) return fail('badState', 'You already decided this round.');
    if (this.rules.decisionLocation === 'exit' && !inGate) return fail('badState', 'Decide at the Exit Gate.');
    this.decisions.set(id, choice);
    if (this.firstDecisionAt === null) this.firstDecisionAt = now;
    return { ok: true, value: { resolved: this.resolveIfReady() } };
  }

  /**
   * A client could not apply the round's anomaly. When more than half of the connected players
   * report it for the current revision, the server picks another anomaly (at most MAX_RESPAWNS times).
   * Returns the new round start message when the anomaly was replaced.
   */
  reportAnomalyFailed(id: string, roundId: number): GameResult<RoundStartMessage | null> {
    if (this.isFinished || this.rounds.publicState.phase !== 'exploring') return fail('badState', 'No round is running.');
    if (!this.members.includes(id)) return fail('unauthorized', 'You are not in this game.');
    if (roundId !== this.roundId) return fail('badState', 'That round is over.');
    if (this.decisions.size > 0) return { ok: true, value: null }; // too late to change the round
    const anomalyId = this.rounds.currentAnomalyId;
    if (anomalyId === null) return { ok: true, value: null };
    this.failureReports.add(id);
    const needed = Math.floor(this.connected.size / 2) + 1;
    if (this.failureReports.size < needed) return { ok: true, value: null };
    this.excluded.add(anomalyId);
    this.failureReports = new Set();
    if (this.respawns >= MAX_RESPAWNS) {
      // Give up: the round runs without an anomaly (the clients get an empty world).
      this.excludeAllForRound();
      this.rounds.respawn();
    } else {
      this.respawns += 1;
      this.rounds.respawn();
    }
    this.revision += 1;
    return { ok: true, value: this.roundStart() };
  }

  /** Player confirms the feedback screen. The next round starts when more than half of the connected players did. */
  continueRound(id: string, roundId: number): GameResult<{ nextRound: boolean }> {
    if (this.isFinished || this.rounds.publicState.phase !== 'feedback') return fail('badState', 'Nothing to continue.');
    if (!this.members.includes(id)) return fail('unauthorized', 'You are not in this game.');
    if (roundId !== this.roundId) return fail('badState', 'That round is over.');
    this.continues.add(id);
    const needed = Math.floor(this.connected.size / 2) + 1;
    const confirmed = [...this.continues].filter((p) => this.connected.has(p)).length;
    if (confirmed < needed) return { ok: true, value: { nextRound: false } };
    this.rounds.nextRound();
    this.resetRoundState();
    return { ok: true, value: { nextRound: true } };
  }

  /** Time-based rules. Returns what happened, if anything. */
  tick(now: number): 'resolved' | 'abandoned' | null {
    if (this.isFinished) return null;
    this.updateLow(now);
    if (this.lowSince !== null && now - this.lowSince >= this.timeouts.abandonMs) {
      this.abandoned = true;
      return 'abandoned';
    }
    if (
      this.rounds.publicState.phase === 'exploring' &&
      this.firstDecisionAt !== null &&
      now - this.firstDecisionAt >= this.timeouts.decisionMs
    ) {
      this.resolve();
      return 'resolved';
    }
    return null;
  }

  private updateLow(now: number): void {
    if (this.connected.size >= 2) this.lowSince = null;
    else if (this.lowSince === null) this.lowSince = now;
  }

  private resetRoundState(): void {
    this.revision = 0;
    this.respawns = 0;
    this.failureReports = new Set();
    this.decisions = new Map();
    this.firstDecisionAt = null;
    this.continues = new Set();
  }

  /** Resolve early when every connected player has decided. */
  private resolveIfReady(): boolean {
    const waiting = [...this.connected].filter((p) => !this.decisions.has(p));
    if (waiting.length > 0) return false;
    this.resolve();
    return true;
  }

  /**
   * Rule A. Voters = players who are connected or have decided. Players who did not decide
   * (timeout) count as wrong. The team is correct when more than half of the voters are correct.
   */
  private resolve(): void {
    const truth = this.rounds.currentAnomalyId !== null;
    const voters = this.members.filter((p) => this.connected.has(p) || this.decisions.has(p));
    let correctVotes = 0;
    for (const p of voters) {
      const d = this.decisions.get(p);
      if (d !== undefined && (d === 'anomaly') === truth) correctVotes += 1;
    }
    const teamCorrect = voters.length > 0 && correctVotes * 2 > voters.length;
    // Feed the team result into the single-player round logic as one decision.
    const truthDecision: Decision = truth ? 'anomaly' : 'normal';
    const wrongDecision: Decision = truth ? 'normal' : 'anomaly';
    const roundId = this.roundId;
    const outcome = this.rounds.submitDecision(teamCorrect ? truthDecision : wrongDecision);
    if (!outcome) return;
    const def = outcome.anomalyId ? this.definitions.find((d) => d.id === outcome.anomalyId) : undefined;
    this.lastFeedback = {
      roundId,
      correct: outcome.correct,
      correctVotes,
      voters: voters.length,
      anomalyId: outcome.anomalyId,
      anomalyName: def?.name ?? null,
      lives: outcome.lives,
      progress: outcome.progress,
    };
  }

  private excludeAllForRound(): void {
    for (const d of this.definitions) this.excluded.add(d.id);
  }

  /** Weighted pick from data and the seed, like AnomalySpawner but without a scene. */
  private pick(stage: number): { ok: true; anomalyId: string } | { ok: false; reason: string } {
    const pool = this.definitions.filter(
      (d) =>
        d.enabled &&
        d.multiplayerSupported &&
        stage >= d.minRound &&
        (d.maxRound === null || stage <= d.maxRound) &&
        !this.excluded.has(d.id),
    );
    if (pool.length === 0) return { ok: false, reason: `no anomaly available for stage ${stage}` };
    const total = pool.reduce((sum, d) => sum + d.spawnWeight, 0);
    let roll = this.pickRng.next() * total;
    for (const d of pool) {
      roll -= d.spawnWeight;
      if (roll < 0) return { ok: true, anomalyId: d.id };
    }
    return { ok: true, anomalyId: (pool[pool.length - 1] as AnomalyDefinition).id };
  }
}
