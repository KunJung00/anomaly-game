import type { AnomalyDefinition } from '../anomalies/AnomalyTypes';
import { createRng } from '../core/Random';
import type { Rng } from '../core/Random';
import type { GameRules } from '../gameplay/GameRules';
import { validateRules } from '../gameplay/GameRules';
import { RoundManager } from '../gameplay/RoundManager';
import type { PublicState } from '../gameplay/RoundManager';
import { ElevatorVote, hauntTargets } from '../hospital/elevator/ElevatorVote';
import type { Floor, VoteOutcome } from '../hospital/elevator/ElevatorVote';
import { pickElevator } from '../hospital/elevator/ElevatorSpawn';
import type { ElevatorId } from '../hospital/elevator/ElevatorSpawn';
import { anomalyReachable, isSpaceOpen, openRoomCount, pickFocus, pickOpenRooms } from '../world/maps/abandoned-hospital/HospitalAccess';
import type { OpenRooms } from '../world/maps/abandoned-hospital/HospitalAccess';
import { HOSPITAL_ANOMALIES } from '../world/maps/abandoned-hospital/HospitalAnomalies';
import { anomalyChange, decoyChange } from '../world/maps/abandoned-hospital/HospitalPatches';
import { MAX_RESPAWNS } from './MultiplayerGame';
import type { GameResult } from './MultiplayerGame';
import type { RoundStartMessage } from './messages/Messages';

export interface HospitalTimeouts {
  /** With fewer than 2 connected players for this long, the game ends as abandoned. */
  abandonMs: number;
  /** How long the result stays before the next round starts by itself (approved: 10 s). */
  resultMs: number;
}

export const DEFAULT_HOSPITAL_TIMEOUTS: HospitalTimeouts = { abandonMs: 60_000, resultMs: 10_000 };

export interface HospitalFeedback {
  roundId: number;
  correct: boolean;
  /** Players whose own vote matched the true state of the map. */
  correctVotes: number;
  voters: number;
  /** The vote ended in a tie (or with no votes): floor 1 was recorded. */
  tie: boolean;
  anomalyId: string | null;
  anomalyName: string | null;
  lives: number;
  progress: number;
}

function fail<T>(code: 'badState' | 'unauthorized', message: string): GameResult<T> {
  return { ok: false, code, message };
}

/**
 * HospitalMultiplayerGame — the server-side game for one MAP_002 room. The team decides in the elevator: majority of the
 * votes wins, a tie or no votes records floor 1 (anomaly found), lives and progress are shared, and the next round starts
 * 10 s after the result. Pure logic: no network and no scene.
 *
 * A ghost is an anomaly like any other here; the room server schedules its appearances. After a tie this class remembers which
 * players are to be haunted; the room server turns that into an individual ghost event for each of them.
 */
export class HospitalMultiplayerGame {
  private readonly rules: GameRules;
  private readonly definitions: readonly AnomalyDefinition[];
  private readonly timeouts: HospitalTimeouts;
  private readonly rounds: RoundManager;
  private readonly pickRng: Rng;
  private readonly decoyRng: Rng;
  private readonly hauntRng: Rng;
  private readonly members: string[];
  private readonly connected = new Set<string>();

  private vote: ElevatorVote;
  private elevatorId: ElevatorId;
  /** Null only while a new round picks its anomaly: the rooms are chosen after it. */
  private openRooms: OpenRooms | null = null;
  private revision = 0;
  private respawns = 0;
  private excluded = new Set<string>();
  private decoy: { key: string; def: AnomalyDefinition } | null = null;
  private failureReports = new Set<string>();
  private lowSince: number | null = null;
  private abandoned = false;
  private lastTickAt: number;
  private nextRoundAt: number | null = null;
  private lastFeedback: HospitalFeedback | null = null;
  private pendingHaunts: string[] = [];

  constructor(rules: GameRules, playerIds: readonly string[], now: number, definitions: readonly AnomalyDefinition[] = HOSPITAL_ANOMALIES, timeouts: HospitalTimeouts = DEFAULT_HOSPITAL_TIMEOUTS) {
    const problems = validateRules(rules);
    if (problems.length > 0) throw new Error(`Invalid game rules: ${problems.join('; ')}`);
    this.rules = rules;
    this.definitions = definitions;
    this.timeouts = timeouts;
    this.members = [...playerIds];
    for (const id of playerIds) this.connected.add(id);
    // The same stream derivation as the single-player game, so a seed means the same sequence there and here.
    this.pickRng = createRng((rules.seed ^ 0x9e3779b9) >>> 0);
    this.decoyRng = createRng((rules.seed ^ 0x85ebca6b) >>> 0);
    this.hauntRng = createRng((rules.seed ^ 0x2545f491) >>> 0);
    this.rounds = new RoundManager(
      rules,
      {
        reset: () => {
          this.excluded = new Set();
          this.openRooms = null;
          return { ok: true };
        },
        spawn: (stage) => this.pick(stage),
      },
      createRng(rules.seed),
    );
    this.rounds.startSession();
    this.lastTickAt = now;
    this.elevatorId = pickElevator(rules.seed, 1);
    this.vote = new ElevatorVote([...this.connected]);
    this.resetRoundState();
    this.lowSince = this.connected.size < 2 ? now : null;
  }

  get state(): PublicState {
    return this.rounds.publicState;
  }

  get roundId(): number {
    return this.rounds.publicState.roundNumber;
  }

  get elevator(): ElevatorId {
    return this.elevatorId;
  }

  get isFinished(): boolean {
    return this.abandoned || this.rounds.publicState.phase === 'finished';
  }

  get result(): 'won' | 'lost' | 'abandoned' | null {
    if (this.abandoned) return 'abandoned';
    return this.rounds.publicState.sessionResult;
  }

  get feedback(): HospitalFeedback | null {
    return this.lastFeedback;
  }

  /** Milliseconds until the next round starts, or null when none is pending. */
  nextRoundInMs(now: number): number | null {
    return this.nextRoundAt === null ? null : Math.max(0, this.nextRoundAt - now);
  }

  /** The anomaly of the current round (server side only: it never goes into a message). */
  get currentAnomalyId(): string | null {
    return this.rounds.currentAnomalyId;
  }

  /** Whether a room or corridor can be entered this round. */
  isOpen(spaceId: string): boolean {
    return this.openRooms === null || isSpaceOpen(this.openRooms, spaceId);
  }

  /** Players to haunt while the result is shown. Returns them once. */
  takeHaunts(): string[] {
    const list = this.pendingHaunts;
    this.pendingHaunts = [];
    return list;
  }

  /** The message that starts (or restarts, after a respawn) the current round: exactly one change, an anomaly or a decoy. */
  roundStart(): RoundStartMessage {
    const id = this.rounds.currentAnomalyId;
    const def = id ? this.definitions.find((d) => d.id === id) : undefined;
    const change = def ? anomalyChange(def) : decoyChange(this.decoyForRound().targetId);
    return { v: 1, type: 'roundStart', roundId: this.roundId, roundNumber: this.roundId, revision: this.revision, elevator: this.elevatorId, openRooms: [...(this.openRooms ?? [])], world: [change] };
  }

  /** The vote as everybody may see it: counts and who has voted, never what each player chose. */
  voteState(now: number): { roundId: number; floor1: number; floor2: number; none: number; remainingMs: number | null; voted: string[] } {
    const tally = this.vote.tally();
    const remaining = this.vote.remaining;
    void now;
    const voted = [...this.connected].filter((id) => this.vote.voteOf(id) !== null);
    return { roundId: this.roundId, ...tally, remainingMs: remaining === null ? null : Math.round(remaining * 1000), voted };
  }

  setConnected(id: string, connected: boolean, now: number): void {
    if (!this.members.includes(id)) return;
    if (connected) this.connected.add(id);
    else this.connected.delete(id);
    this.updateLow(now);
    if (this.rounds.publicState.phase === 'exploring') this.vote.setPlayers([...this.connected]);
  }

  /**
   * A vote from one player. `inElevator` is the server's own check that the player's last accepted position is inside the
   * cab of this round's elevator (the client's claim is never used). Votes can change until the vote ends.
   */
  castVote(id: string, roundId: number, floor: Floor, inElevator: boolean): GameResult<null> {
    if (this.isFinished || this.rounds.publicState.phase !== 'exploring') return fail('badState', 'No vote is possible now.');
    if (!this.members.includes(id)) return fail('unauthorized', 'You are not in this game.');
    if (roundId !== this.roundId) return fail('badState', 'That round is over.');
    if (!inElevator) return fail('badState', 'Step inside the elevator to vote.');
    if (!this.vote.cast(id, floor)) return fail('badState', 'The vote is closed.');
    return { ok: true, value: null };
  }

  /** A client could not apply the round's anomaly: when more than half of the connected players report it, the server picks another. */
  reportAnomalyFailed(id: string, roundId: number): GameResult<RoundStartMessage | null> {
    if (this.isFinished || this.rounds.publicState.phase !== 'exploring') return fail('badState', 'No round is running.');
    if (!this.members.includes(id)) return fail('unauthorized', 'You are not in this game.');
    if (roundId !== this.roundId) return fail('badState', 'That round is over.');
    const tally = this.vote.tally();
    if (tally.floor1 + tally.floor2 > 0) return { ok: true, value: null }; // too late to change the round
    const anomalyId = this.rounds.currentAnomalyId;
    if (anomalyId === null) return { ok: true, value: null };
    this.failureReports.add(id);
    const needed = Math.floor(this.connected.size / 2) + 1;
    if (this.failureReports.size < needed) return { ok: true, value: null };
    this.excluded.add(anomalyId);
    this.failureReports = new Set();
    if (this.respawns >= MAX_RESPAWNS) {
      for (const d of this.definitions) this.excluded.add(d.id);
      this.rounds.respawn();
    } else {
      this.respawns += 1;
      this.rounds.respawn();
    }
    this.revision += 1;
    return { ok: true, value: this.roundStart() };
  }

  /** Time-based rules. Returns what happened, if anything. */
  tick(now: number): 'resolved' | 'nextRound' | 'abandoned' | null {
    const dt = Math.min(5, Math.max(0, (now - this.lastTickAt) / 1000));
    this.lastTickAt = now;
    if (this.isFinished) return null;
    this.updateLow(now);
    if (this.lowSince !== null && now - this.lowSince >= this.timeouts.abandonMs) {
      this.abandoned = true;
      return 'abandoned';
    }
    const phase = this.rounds.publicState.phase;
    if (phase === 'exploring') {
      const outcome = this.vote.update(dt);
      if (outcome) {
        this.resolve(outcome, now);
        return 'resolved';
      }
    } else if (phase === 'feedback' && this.nextRoundAt !== null && now >= this.nextRoundAt) {
      this.rounds.nextRound();
      this.resetRoundState();
      return 'nextRound';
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
    this.nextRoundAt = null;
    this.elevatorId = pickElevator(this.rules.seed, this.roundId);
    // The real anomaly or the decoy: both open the rooms in the same way, so the rooms never hint at the answer.
    const focus = this.definitions.find((d) => d.id === this.rounds.currentAnomalyId) ?? this.decoyForRound();
    this.openRooms = pickOpenRooms({ seed: this.rules.seed, roundNumber: this.roundId, rooms: openRoomCount(this.connected.size), elevator: this.elevatorId, focus });
    this.vote = new ElevatorVote([...this.connected]);
  }

  /** Feed the team's vote into the single-player round logic as one decision, and remember who is to be haunted. */
  private resolve(outcome: VoteOutcome, now: number): void {
    const truth = this.rounds.currentAnomalyId !== null;
    const roundId = this.roundId;
    const result = this.rounds.submitDecision(outcome.decision);
    if (!result) return;
    const voters = Object.keys(outcome.votes);
    let correctVotes = 0;
    for (const id of voters) {
      const v = outcome.votes[id];
      if (v !== null && v !== undefined && (v === 1) === truth) correctVotes += 1;
    }
    const def = result.anomalyId ? this.definitions.find((d) => d.id === result.anomalyId) : undefined;
    this.lastFeedback = {
      roundId,
      correct: result.correct,
      correctVotes,
      voters: voters.length,
      tie: outcome.tie,
      anomalyId: result.anomalyId,
      anomalyName: def?.name ?? null,
      lives: result.lives,
      progress: result.progress,
    };
    this.pendingHaunts = hauntTargets(outcome, truth, () => this.hauntRng.next());
    this.nextRoundAt = this.rounds.publicState.phase === 'finished' ? null : now + this.timeouts.resultMs;
  }

  /** What a round without an anomaly pretends to have: it shapes the message and the open rooms like a real one. */
  private decoyForRound(): AnomalyDefinition {
    const key = `${this.roundId}:${this.revision}`;
    if (this.decoy?.key !== key) {
      const reachable = this.definitions.filter((d) => this.isReachable(d));
      this.decoy = { key, def: pickFocus(reachable.length > 0 ? reachable : this.definitions, this.rounds.publicState.progress + 1, this.decoyRng) };
    }
    return this.decoy.def;
  }

  /** When an anomaly is replaced during a round, the new one must fit the rooms that are open already. */
  private isReachable(def: AnomalyDefinition): boolean {
    return this.openRooms === null || anomalyReachable(def, this.openRooms);
  }

  private pick(stage: number): { ok: true; anomalyId: string } | { ok: false; reason: string } {
    const pool = this.definitions.filter((d) => d.enabled && d.multiplayerSupported && stage >= d.minRound && (d.maxRound === null || stage <= d.maxRound) && !this.excluded.has(d.id) && this.isReachable(d));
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
