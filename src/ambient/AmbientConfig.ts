import type { AmbientLevel } from './AmbientTypes';

/** Level parameters: `rate` scales how often events happen, caps are per round. */
export const AMBIENT_LEVEL_PARAMS: Record<AmbientLevel, { rate: number; ghostCap: number; totalCap: number }> = {
  off: { rate: 0, ghostCap: 0, totalCap: 0 },
  low: { rate: 0.5, ghostCap: 1, totalCap: 6 },
  normal: { rate: 1, ghostCap: 2, totalCap: 12 },
  high: { rate: 1.5, ghostCap: 3, totalCap: 18 },
};

/**
 * Multiplayer: the server schedules at the High rate and every client shows the share that matches its own level
 * (an event is shown when its `roll`, 0-999, is below the number). Normal is 2/3 of High, which is the same rate as
 * Normal in singleplayer (rate 1 against 1.5).
 */
export const AMBIENT_MP_SHARE: Record<AmbientLevel, number> = { off: 0, low: 333, normal: 667, high: 1000 };

export const AMBIENT_CONFIG = {
  /** Nothing happens in the first part of a round. */
  graceMs: 5000,
  /** Extra random wait before the first event (at rate 1). */
  firstDelayMs: [2000, 8000] as const,
  /** Wait between events (at rate 1; divided by the level rate). About one event per 60-120 s at Normal. */
  gapMs: [12000, 25000] as const,
  /** Hard minimum between two event starts, whatever the level. */
  minGapMs: 8000,
  /** A candidate is re-tried every tick; if none fits, retry no sooner than this. */
  retryMs: 5000,
  /** Category weights multiply each event's spawnWeight. A ghost needs the player to be in the right area, so its weight is raised to make up for that. */
  categoryWeight: { ghost: 24, normal_npc: 1.2, atmosphere: 1 },
  /** Max characters (ghosts + NPCs) alive at once. */
  maxVisibleCharacters: 2,
  maxActiveAtmosphere: 2,
  /** Event cooldowns in the database are scaled by this (rounds are short, about 30-60 s, so 4-8 minute cooldowns would mean an event is seen once in ten rounds). */
  cooldownScale: 0.25,
  /** Between two ghost starts. */
  ghostGapMs: 40000,
  /** Between a jump scare and a ghost (either order). */
  scareGapMs: 20000,
  /** The last N events are not repeated (relaxed to the last 1 if nothing else fits). */
  historyLength: 4,
  /** Game time never advances by more than this per tick (pauses, hidden tabs). */
  maxTickGapMs: 2000,
  /** The server tells clients this many ms ahead so every client starts together (multiplayer). */
  mpLeadMs: 1500,
};

/** Doors between station areas (the same graph as the station layout; kept here so the scheduler stays pure). */
export const AREA_NEIGHBOURS: Record<string, readonly string[]> = {
  A: ['B'],
  B: ['A', 'C', 'D', 'E', 'F'],
  C: ['B'],
  D: ['B', 'G'],
  E: ['B'],
  F: ['B'],
  G: ['D', 'H'],
  H: ['G'],
};
