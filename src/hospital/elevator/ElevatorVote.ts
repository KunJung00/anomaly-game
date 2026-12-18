/**
 * ElevatorVote — the team decision in MAP_002's elevator. Pure logic (no DOM, no three.js), so the client and
 * a server can share it.
 *
 * Approved rules (LEVEL_DESIGN_MAP_002.md section 5):
 *  - Floor 1 = anomaly found. Floor 2 = no anomaly. Majority of the votes decides.
 *  - Votes can be changed until the timer ends. The timer is 15 seconds.
 *  - A tie, or no votes at all, records floor 1 (anomaly found).
 *  - After a tie, players whose own vote contradicts the true map state may be haunted (10% each).
 *
 * Choices made here, inside those rules: the 15 s timer starts at the first vote; once every player has voted the
 * remaining time is shortened to a short grace period (so a solo player is not kept waiting), and votes can still
 * change during it.
 */

export type Floor = 1 | 2;
export type Decision = 'anomaly' | 'normal';

export interface VoteConfig {
  seconds: number;
  /** Once everybody has voted, at most this many seconds remain. */
  allVotedGraceSeconds: number;
  /** Chance that a wrong voter is haunted after a tie. */
  hauntChance: number;
}

export const DEFAULT_VOTE_CONFIG: VoteConfig = { seconds: 15, allVotedGraceSeconds: 3, hauntChance: 0.1 };

export interface VoteTally {
  floor1: number;
  floor2: number;
  /** Players who have not voted. */
  none: number;
}

export interface VoteOutcome {
  floor: Floor;
  decision: Decision;
  /** Floor 1 and floor 2 had the same number of votes (including no votes at all). */
  tie: boolean;
  /** What each player voted (null = no vote). */
  votes: Readonly<Record<string, Floor | null>>;
}

export function floorToDecision(floor: Floor): Decision {
  return floor === 1 ? 'anomaly' : 'normal';
}

export class ElevatorVote {
  private readonly config: VoteConfig;
  private players: string[];
  private readonly votes = new Map<string, Floor>();
  private remainingSeconds: number | null = null;
  private result: VoteOutcome | null = null;

  constructor(players: readonly string[], config: VoteConfig = DEFAULT_VOTE_CONFIG) {
    this.config = config;
    this.players = [...players];
  }

  get isOpen(): boolean {
    return this.result === null;
  }

  /** Seconds left, or null while nobody has voted yet (the timer has not started). */
  get remaining(): number | null {
    return this.remainingSeconds;
  }

  get outcome(): VoteOutcome | null {
    return this.result;
  }

  voteOf(playerId: string): Floor | null {
    return this.votes.get(playerId) ?? null;
  }

  tally(): VoteTally {
    let floor1 = 0;
    let floor2 = 0;
    for (const id of this.players) {
      const v = this.votes.get(id);
      if (v === 1) floor1 += 1;
      else if (v === 2) floor2 += 1;
    }
    return { floor1, floor2, none: this.players.length - floor1 - floor2 };
  }

  /** Players in the vote changed (someone joined or left). Votes of players who left are dropped. */
  setPlayers(players: readonly string[]): void {
    this.players = [...players];
    for (const id of [...this.votes.keys()]) if (!this.players.includes(id)) this.votes.delete(id);
    this.shortenIfEveryoneVoted();
  }

  /** Cast or change a vote. Returns false if the vote is closed or the player is not part of it. */
  cast(playerId: string, floor: Floor): boolean {
    if (!this.isOpen || !this.players.includes(playerId)) return false;
    this.votes.set(playerId, floor);
    if (this.remainingSeconds === null) this.remainingSeconds = this.config.seconds;
    this.shortenIfEveryoneVoted();
    return true;
  }

  /** Advance the timer. Returns the outcome once the vote has ended (and on every later call). */
  update(dt: number): VoteOutcome | null {
    if (this.result) return this.result;
    if (this.remainingSeconds === null) return null;
    this.remainingSeconds = Math.max(0, this.remainingSeconds - dt);
    if (this.remainingSeconds > 0) return null;
    this.result = this.resolve();
    return this.result;
  }

  private shortenIfEveryoneVoted(): void {
    if (this.remainingSeconds === null || this.players.length === 0) return;
    if (this.tally().none === 0) this.remainingSeconds = Math.min(this.remainingSeconds, this.config.allVotedGraceSeconds);
  }

  private resolve(): VoteOutcome {
    const { floor1, floor2 } = this.tally();
    const tie = floor1 === floor2;
    const floor: Floor = tie || floor1 > floor2 ? 1 : 2;
    const votes: Record<string, Floor | null> = {};
    for (const id of this.players) votes[id] = this.votes.get(id) ?? null;
    return { floor, decision: floorToDecision(floor), tie, votes };
  }
}

/**
 * Who is haunted after the vote. Only a tie haunts. A player is "wrong" when their own vote contradicts the true state
 * of the map (a player who did not vote counts with the recorded floor 1). Each wrong player is haunted with
 * `hauntChance`. Individual: only that player sees it, and it never changes the recorded result.
 */
export function hauntTargets(outcome: VoteOutcome, hadAnomaly: boolean, roll: () => number, chance: number = DEFAULT_VOTE_CONFIG.hauntChance): string[] {
  if (!outcome.tie) return [];
  const haunted: string[] = [];
  for (const [id, vote] of Object.entries(outcome.votes)) {
    const effective: Floor = vote ?? outcome.floor;
    const wrong = effective === 1 ? !hadAnomaly : hadAnomaly;
    if (wrong && roll() < chance) haunted.push(id);
  }
  return haunted;
}
