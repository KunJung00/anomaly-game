/** What happens after a wrong decision. */
export type FailureConsequence = 'loseLife' | 'resetProgress' | 'endGame';

/** Where the player may submit a decision. */
export type DecisionLocation = 'exit' | 'anywhere';

/**
 * GameRules — the one place where gameplay rules live (specification section 4).
 * Nothing here is hardcoded into map objects. The defaults are initial values
 * chosen by the developer, not taken from the specification, and are meant to be tuned.
 */
export interface GameRules {
  /** Correct decisions needed to complete the session. */
  totalRounds: number;
  /** Chance (0-1) that a round contains an anomaly. */
  anomalyChance: number;
  failureConsequence: FailureConsequence;
  /** Used by 'loseLife'; the session ends when lives reach 0. */
  startingLives: number;
  decisionLocation: DecisionLocation;
  /** Seed for anomaly selection; same seed + same decisions = same session. */
  seed: number;
}

export const DEFAULT_RULES: GameRules = {
  totalRounds: 8,
  anomalyChance: 0.6,
  failureConsequence: 'loseLife',
  startingLives: 3,
  decisionLocation: 'exit',
  seed: 1,
};

export function validateRules(rules: GameRules): string[] {
  const problems: string[] = [];
  if (!Number.isInteger(rules.totalRounds) || rules.totalRounds < 1) problems.push('totalRounds must be an integer >= 1');
  if (rules.anomalyChance < 0 || rules.anomalyChance > 1) problems.push('anomalyChance must be between 0 and 1');
  if (!Number.isInteger(rules.startingLives) || rules.startingLives < 1) problems.push('startingLives must be an integer >= 1');
  return problems;
}
