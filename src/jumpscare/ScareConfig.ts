import type { ScareLevel, ScareTier } from './ScareTypes';

/**
 * All tuning numbers in one place. Initial values (see the design proposal); meant to be tuned
 * by play-testing. The measured effect of these numbers is checked by tests/unit/scareSimulation.test.ts.
 */
export interface LevelParams {
  /** Divides the random delay (0 = never). */
  rate: number;
  /** Most scares in one round. */
  cap: number;
  /** Chance that a round (number 3 or later) is T3-eligible. */
  t3Chance: number;
}

export const LEVEL_PARAMS: Record<ScareLevel, LevelParams> = {
  off: { rate: 0, cap: 0, t3Chance: 0 },
  low: { rate: 0.5, cap: 2, t3Chance: 0.12 },
  normal: { rate: 1, cap: 3, t3Chance: 0.25 },
  high: { rate: 1.5, cap: 4, t3Chance: 0.35 },
};

export const SCARE_CONFIG = {
  /** No scare during the first part of a round (also covers the round-start announcement). */
  graceMs: 12_000,
  /** Gap before the next scare of any tier, by the tier that just played. */
  gapMs: { 1: 30_000, 2: 60_000, 3: 120_000 } as Record<ScareTier, number>,
  /** After a T3, no T2 or T3 for this long. */
  highGapMs: 150_000,
  randomDelayMs: [45_000, 110_000] as const,
  /** Chance of arming 0, 1 or 2 areas at round start. */
  armCountProbs: [0.35, 0.45, 0.2] as const,
  /** Areas that can be armed: never the spawn area A, never the decision area H. */
  armableAreas: 'BCDEFG',
  armDelayMs: [2_000, 10_000] as const,
  earlyChance: 0.15,
  earlyWindowMs: [12_000, 40_000] as const,
  lingerMs: 45_000,
  /** Multiplayer: a player this far from every other player (metres) for isolationMs is "isolated". */
  isolationDistance: 20,
  isolationMs: 30_000,
  /** Share of random scares that are T2 (the rest T1) and of location/linger scares. */
  randomT2Share: 0.3,
  locationT2Share: 0.4,
  /** First round that may be T3-eligible. */
  t3MinRound: 3,
  /** A T3 needs this much round time and no recent decision key. */
  t3MinRoundMs: 30_000,
  decisionQuietMs: 3_000,
  /** Areas where a T3 may happen. */
  t3Areas: 'ABCD',
  /**
   * Option T3-A (off by default; see the design notes): an eligible round also arms at least one of B, C or D.
   * T3 stays unguaranteed.
   */
  t3ForceArm: false,
  historyLength: 6,
  /** Longest gap the scheduler clock accepts between two ticks (a hidden tab must not add up scares). */
  maxTickGapMs: 2_000,
  /** Multiplayer lead time between the server decision and the start on the clients. */
  mpLeadMs: 1_500,
  /** A scare message that arrives later than this after its start time is dropped. */
  maxLateMs: 1_500,
  /** SafeResume: how long nothing happens after a scheduler is born mid-round. */
  safeResumeMs: 150_000,
};

/** Multiplayer: the server schedules at the High rate and each client shows this share (by its own level). */
export const MP_PRESENT_CHANCE: Record<ScareLevel, { low: number; t3: number }> = {
  off: { low: 0, t3: 0 },
  low: { low: 0.4, t3: 0.12 / 0.35 },
  normal: { low: 0.72, t3: 0.25 / 0.35 },
  high: { low: 1, t3: 1 },
};

/** Loudness ceilings (dBFS) by tier; the sound is normalised to 1.0 and played at this gain. */
export const TIER_CEILING_DB: Record<ScareTier, number> = { 1: -18, 2: -12, 3: -6 };

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}
