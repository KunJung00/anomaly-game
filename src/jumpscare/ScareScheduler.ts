import { SCARE_CONFIG as C, LEVEL_PARAMS } from './ScareConfig';
import { SCARE_CATALOG } from './ScareCatalog';
import { between, drawAt } from './ScareRandom';
import type { ScareDef, ScareEvent, ScareLevel, ScarePlayer, ScareSource, ScareTier, ScareWorld } from './ScareTypes';

export interface SchedulerOptions {
  /** Seed of the scare stream (separate from the anomaly seed). */
  seed: number;
  level: ScareLevel;
  /** Strongest tier this scheduler may choose (singleplayer passes the player's setting; the server passes 3). */
  maxTier: ScareTier;
  /** Milliseconds between the decision and the start (0 in singleplayer). */
  leadMs: number;
}

export interface ScareSnapshot {
  v: 1;
  seed: number;
  round: number;
  /** Counter for draws inside the round. */
  counter: number;
  nextScareId: number;
  /** Durations (ms), so a restored scheduler does not depend on the old clock. */
  roundElapsedMs: number;
  globalRemainingMs: number;
  highRemainingMs: number;
  playingRemainingMs: number;
  randomRemainingMs: number | null;
  earlyAtMs: number | null;
  scaresThisRound: number;
  t3Used: boolean;
  eligible: boolean;
  armed: string[];
  usedAreas: string[];
  earlyDone: boolean;
  lingerDone: boolean;
  isolationDone: boolean;
  prevT3Fired: boolean;
  prevArmed: string[];
  history: string[];
  /** Armed areas whose timer is running (time left, and the player it is waiting for). */
  fireAt: Array<{ area: string; inMs: number; target: string }>;
  /** What the scheduler knows about each player (area, time in the area, time isolated). */
  tracks: Array<{ id: string; area: string | null; lingerMs: number; isolatedMs: number }>;
}

interface Track {
  area: string | null;
  lingerMs: number;
  isolatedMs: number;
}

interface Request {
  source: ScareSource;
  player: ScarePlayer;
}

const PURPOSE_INIT = 1;
const PURPOSE_EVENT = 2;

const AREA_IDS = 'ABCDEFGH';

function isBlocked(p: ScarePlayer): boolean {
  return p.areaId === null || p.areaId === 'H' || p.decided;
}

/**
 * ScareScheduler — pure scheduling logic (no DOM, no network, no clock of its own).
 *
 * One funnel: triggers only create requests, and only `tick` fires. It enforces the round state
 * machine, the single-flight lock, cooldowns, caps and the T3 rules. It runs on the client in
 * singleplayer and on the server (inside RoomServer) in multiplayer.
 *
 * Time is "game time": it advances only while the world is exploring, by the gap between ticks
 * (clamped), so pauses, feedback screens and hidden tabs never add up scares.
 */
export class ScareScheduler {
  private opts: SchedulerOptions;
  private gt = 0;
  private lastNow: number | null = null;
  private round = 0;
  private active = false;
  private roundStartGt = 0;
  private counter = 0;
  private nextScareId = 1;
  private globalUntil = 0;
  private highUntil = 0;
  private playingUntil = 0;
  private randomDue = Number.POSITIVE_INFINITY;
  private earlyAt: number | null = null;
  private scaresThisRound = 0;
  private t3Used = false;
  private eligible = false;
  private armed: string[] = [];
  private usedAreas = new Set<string>();
  private fireAt = new Map<string, { at: number; target: string }>();
  private earlyDone = false;
  private lingerDone = false;
  private isolationDone = false;
  private prevT3Fired = false;
  private prevArmed: string[] = [];
  private history: string[] = [];
  private tracks = new Map<string, Track>();

  constructor(options: SchedulerOptions) {
    this.opts = { ...options };
  }

  // ---- settings ----

  setOptions(level: ScareLevel, maxTier: ScareTier): void {
    this.opts = { ...this.opts, level, maxTier };
  }

  // ---- diagnostics (tests and debug) ----

  get roundNumber(): number {
    return this.round;
  }
  get scareCount(): number {
    return this.scaresThisRound;
  }
  get t3ThisRound(): boolean {
    return this.t3Used;
  }
  get t3Eligible(): boolean {
    return this.eligible;
  }
  get armedAreas(): readonly string[] {
    return this.armed;
  }
  get previousRoundT3(): boolean {
    return this.prevT3Fired;
  }
  get gameTimeMs(): number {
    return this.gt;
  }

  // ---- lifecycle ----

  /** Start a round (draw order is fixed, so the same seed gives the same round). */
  startRound(roundNumber: number): void {
    const consecutive = this.round > 0 && roundNumber === this.round + 1;
    this.prevT3Fired = consecutive ? this.t3Used : false;
    this.prevArmed = consecutive ? [...this.armed] : [];
    this.round = roundNumber;
    this.active = true;
    this.roundStartGt = this.gt;
    this.counter = 0;
    this.scaresThisRound = 0;
    this.t3Used = false;
    this.usedAreas = new Set();
    this.fireAt = new Map();
    this.earlyDone = false;
    this.lingerDone = false;
    this.isolationDone = false;
    this.tracks = new Map();
    const level = LEVEL_PARAMS[this.opts.level];
    let i = 0;
    const init = (): number => drawAt(this.opts.seed, roundNumber, PURPOSE_INIT, i++);
    // 1. T3 eligibility
    const eligibleRoll = init();
    this.eligible = roundNumber >= C.t3MinRound && !this.prevT3Fired && eligibleRoll < level.t3Chance;
    // 2. arming
    const countRoll = init();
    const [p0, p1] = C.armCountProbs;
    const count = countRoll < p0 ? 0 : countRoll < p0 + p1 ? 1 : 2;
    const pool = [...C.armableAreas].filter((a) => !this.prevArmed.includes(a));
    this.armed = [];
    for (let k = 0; k < count && pool.length > 0; k++) {
      this.armed.push(pool.splice(Math.floor(init() * pool.length), 1)[0] as string);
    }
    if (this.eligible && C.t3ForceArm && !this.armed.some((a) => 'BCD'.includes(a))) {
      const forced = 'BCD'[Math.floor(init() * 3)] as string;
      if (this.armed.length >= 2) this.armed.shift();
      this.armed.push(forced);
    }
    // 3. early window
    const earlyRoll = init();
    const earlyTime = init();
    this.earlyAt = earlyRoll < C.earlyChance ? between(earlyTime, C.earlyWindowMs[0], C.earlyWindowMs[1]) : null;
    // 4. random timer
    this.randomDue = this.randomDelayFrom(this.gt + C.graceMs, init());
  }

  /** Stop the round (feedback, finished, menu): pending requests are dropped, the clock freezes. */
  endRound(): void {
    this.active = false;
    this.fireAt = new Map();
  }

  // ---- the funnel ----

  /** Call about once a second. Returns the scare to play, or null. */
  tick(world: ScareWorld, nowMs: number): ScareEvent | null {
    const dt = this.lastNow === null ? 0 : Math.min(Math.max(nowMs - this.lastNow, 0), C.maxTickGapMs);
    this.lastNow = nowMs;
    if (!world.exploring) {
      this.active = false;
      return null;
    }
    if (!this.active || world.roundNumber !== this.round) this.startRound(world.roundNumber);
    this.gt += dt;
    const level = LEVEL_PARAMS[this.opts.level];
    this.updateTracks(world, dt);
    if (level.cap === 0 || level.rate === 0) return null;

    const roundMs = this.gt - this.roundStartGt;
    // G1 grace, single-flight lock, G3 cooldown, G4 cap
    if (roundMs < C.graceMs || this.gt < this.playingUntil || this.gt < this.globalUntil) return null;
    if (this.scaresThisRound >= level.cap) return null;

    const request = this.pickRequest(world, roundMs);
    if (!request) return null;
    return this.fire(request, roundMs);
  }

  // ---- internals ----

  private draw(): number {
    return drawAt(this.opts.seed, this.round, PURPOSE_EVENT, this.counter++);
  }

  private randomDelayFrom(base: number, u: number): number {
    const rate = LEVEL_PARAMS[this.opts.level].rate;
    if (rate <= 0) return Number.POSITIVE_INFINITY;
    return base + between(u, C.randomDelayMs[0], C.randomDelayMs[1]) / rate;
  }

  private updateTracks(world: ScareWorld, dt: number): void {
    const seen = new Set<string>();
    for (const p of world.players) {
      seen.add(p.id);
      let tr = this.tracks.get(p.id);
      if (!tr) {
        tr = { area: null, lingerMs: 0, isolatedMs: 0 };
        this.tracks.set(p.id, tr);
        // The first sighting counts as an entry only when the player is not in the spawn area A
        // (A is never armed, so nothing depends on it).
      }
      if (p.areaId !== tr.area) {
        tr.area = p.areaId;
        tr.lingerMs = 0;
        const a = p.areaId;
        if (a && this.armed.includes(a) && !this.usedAreas.has(a) && !this.fireAt.has(a)) {
          this.fireAt.set(a, { at: this.gt + between(this.draw(), C.armDelayMs[0], C.armDelayMs[1]), target: p.id });
        }
      } else if (p.areaId) {
        tr.lingerMs += dt;
      }
      // isolation: far from every other player
      if (world.players.length >= 2) {
        let nearest = Number.POSITIVE_INFINITY;
        for (const o of world.players) if (o.id !== p.id) nearest = Math.min(nearest, Math.hypot(o.x - p.x, o.z - p.z));
        tr.isolatedMs = nearest >= C.isolationDistance ? tr.isolatedMs + dt : 0;
      } else {
        tr.isolatedMs = 0;
      }
    }
    for (const id of [...this.tracks.keys()]) if (!seen.has(id)) this.tracks.delete(id);
    // keep armed-area timers pointing at a player who is still inside
    for (const [area, f] of [...this.fireAt]) {
      const stillIn = world.players.find((p) => p.id === f.target && p.areaId === area);
      if (stillIn) continue;
      const other = world.players.find((p) => p.areaId === area);
      if (other) this.fireAt.set(area, { at: f.at, target: other.id });
      else this.fireAt.delete(area);
    }
  }

  private pickRequest(world: ScareWorld, roundMs: number): Request | null {
    const free = world.players.filter((p) => !isBlocked(p));
    if (free.length === 0) return null;
    // 1. location (armed area)
    for (const area of this.armed) {
      const f = this.fireAt.get(area);
      if (!f || this.usedAreas.has(area) || this.gt < f.at) continue;
      const player = free.find((p) => p.id === f.target && p.areaId === area);
      if (player) return { source: 'location', player };
    }
    // 2. early window
    if (this.earlyAt !== null && !this.earlyDone && roundMs >= this.earlyAt) {
      return { source: 'early', player: free[Math.floor(this.draw() * free.length)] as ScarePlayer };
    }
    // 3. lingering
    if (!this.lingerDone) {
      const p = free.find((q) => (this.tracks.get(q.id)?.lingerMs ?? 0) >= C.lingerMs);
      if (p) return { source: 'linger', player: p };
    }
    // 4. isolation (multiplayer)
    if (!this.isolationDone) {
      const p = free.find((q) => (this.tracks.get(q.id)?.isolatedMs ?? 0) >= C.isolationMs);
      if (p) return { source: 'isolation', player: p };
    }
    // 5. random timer
    if (this.gt >= this.randomDue) {
      return { source: 'random', player: free[Math.floor(this.draw() * free.length)] as ScarePlayer };
    }
    return null;
  }

  private chooseTier(req: Request, roundMs: number, highOk: boolean): ScareTier {
    const area = req.player.areaId as string;
    const src = req.source;
    const t3ok =
      this.eligible &&
      !this.t3Used &&
      (src === 'location' || src === 'linger') &&
      C.t3Areas.includes(area) &&
      highOk &&
      roundMs >= C.t3MinRoundMs &&
      !req.player.recentDecisionInput;
    let tier: ScareTier;
    if (t3ok) {
      tier = 3;
    } else if (src === 'early') {
      tier = 1;
    } else {
      const share = src === 'random' ? C.randomT2Share : src === 'isolation' ? 0.5 : C.locationT2Share;
      tier = this.draw() < share && highOk ? 2 : 1;
    }
    if (req.player.recentDecisionInput && tier > 1) tier = 1;
    if (tier > this.opts.maxTier) tier = this.opts.maxTier;
    return tier;
  }

  private candidates(tier: ScareTier, req: Request): ScareDef[] {
    const area = req.player.areaId as string;
    const recent = this.history.slice(-C.historyLength);
    const last = this.history.length > 0 ? (this.history[this.history.length - 1] as string).split('@')[0] : null;
    let list = SCARE_CATALOG.filter((d) => d.tier === tier && d.sources.includes(req.source) && d.areas.includes(area));
    list = list.filter((d) => !recent.includes(`${d.id}@${area}`));
    // never the same kind twice in a row
    list = list.filter((d) => d.id !== last);
    return list;
  }

  private fire(req: Request, roundMs: number): ScareEvent | null {
    const level = LEVEL_PARAMS[this.opts.level];
    const highOk = this.gt >= this.highUntil;
    let tier = this.chooseTier(req, roundMs, highOk);
    let list: ScareDef[] = [];
    for (; tier >= 1; tier = (tier - 1) as ScareTier) {
      list = this.candidates(tier, req);
      if (list.length > 0) break;
    }
    if (list.length === 0) {
      // Nothing allowed right now: keep the request pending, but a random request redraws its delay.
      if (req.source === 'random') this.randomDue = this.randomDelayFrom(this.gt, this.draw());
      return null;
    }
    const def = list[Math.floor(this.draw() * list.length)] as ScareDef;
    const variant = Math.floor(this.draw() * def.variants);
    const seed = Math.floor(this.draw() * 0x7fffffff);
    const roll = Math.floor(this.draw() * 1000);
    const area = req.player.areaId as string;

    // FIRE: the only place where scheduler state changes.
    const event: ScareEvent = {
      scareId: this.nextScareId++,
      roundId: this.round,
      kind: def.id,
      tier: def.tier,
      variant,
      seed,
      roll,
      scope: def.scope,
      areaId: area,
      targetId: req.player.id,
      delayMs: this.opts.leadMs,
      source: req.source,
    };
    this.scaresThisRound += 1;
    this.playingUntil = this.gt + this.opts.leadMs + def.durationMs + 500;
    this.globalUntil = this.gt + C.gapMs[def.tier];
    if (def.tier === 3) {
      this.highUntil = this.gt + C.highGapMs;
      this.t3Used = true;
    }
    this.history.push(`${def.id}@${area}`);
    if (this.history.length > 24) this.history.splice(0, this.history.length - 24);
    switch (req.source) {
      case 'location':
        this.usedAreas.add(area);
        this.fireAt.delete(area);
        break;
      case 'early':
        this.earlyDone = true;
        break;
      case 'linger':
        this.lingerDone = true;
        break;
      case 'isolation':
        this.isolationDone = true;
        break;
      case 'random':
        break;
    }
    this.randomDue = this.randomDelayFrom(this.playingUntil, this.draw());
    void level;
    return event;
  }

  // ---- snapshot / restore ----

  snapshot(): ScareSnapshot {
    const rem = (until: number): number => Math.max(0, until - this.gt);
    return {
      v: 1,
      seed: this.opts.seed,
      round: this.round,
      counter: this.counter,
      nextScareId: this.nextScareId,
      roundElapsedMs: Math.max(0, this.gt - this.roundStartGt),
      globalRemainingMs: rem(this.globalUntil),
      highRemainingMs: rem(this.highUntil),
      playingRemainingMs: rem(this.playingUntil),
      randomRemainingMs: Number.isFinite(this.randomDue) ? rem(this.randomDue) : null,
      earlyAtMs: this.earlyAt,
      scaresThisRound: this.scaresThisRound,
      t3Used: this.t3Used,
      eligible: this.eligible,
      armed: [...this.armed],
      usedAreas: [...this.usedAreas],
      earlyDone: this.earlyDone,
      lingerDone: this.lingerDone,
      isolationDone: this.isolationDone,
      prevT3Fired: this.prevT3Fired,
      prevArmed: [...this.prevArmed],
      history: this.history.slice(-C.historyLength),
      fireAt: [...this.fireAt].map(([area, f]) => ({ area, inMs: Math.max(0, f.at - this.gt), target: f.target })),
      tracks: [...this.tracks].map(([id, t]) => ({ id, area: t.area, lingerMs: t.lingerMs, isolatedMs: t.isolatedMs })),
    };
  }

  /**
   * Rebuild a scheduler from a snapshot. Anything missing, invalid, from another version, seed or
   * round falls back to `safeResume`, which cannot produce an extra scare or break a cap.
   */
  static restore(snapshot: unknown, options: SchedulerOptions, expectedRound: number): ScareScheduler {
    const s = validateSnapshot(snapshot);
    if (!s || s.seed !== options.seed || s.round !== expectedRound) return ScareScheduler.safeResume(options, expectedRound);
    const sch = new ScareScheduler(options);
    sch.round = s.round;
    sch.active = true;
    sch.counter = s.counter;
    sch.nextScareId = s.nextScareId;
    sch.gt = s.roundElapsedMs;
    sch.roundStartGt = 0;
    sch.globalUntil = sch.gt + s.globalRemainingMs;
    sch.highUntil = sch.gt + s.highRemainingMs;
    sch.playingUntil = sch.gt + s.playingRemainingMs;
    sch.randomDue = s.randomRemainingMs === null ? Number.POSITIVE_INFINITY : sch.gt + s.randomRemainingMs;
    sch.earlyAt = s.earlyAtMs;
    sch.scaresThisRound = s.scaresThisRound;
    sch.t3Used = s.t3Used;
    sch.eligible = s.eligible;
    sch.armed = [...s.armed];
    sch.usedAreas = new Set(s.usedAreas);
    sch.earlyDone = s.earlyDone;
    sch.lingerDone = s.lingerDone;
    sch.isolationDone = s.isolationDone;
    sch.prevT3Fired = s.prevT3Fired;
    sch.prevArmed = [...s.prevArmed];
    sch.history = [...s.history];
    sch.fireAt = new Map(s.fireAt.map((f) => [f.area, { at: sch.gt + f.inMs, target: f.target }]));
    sch.tracks = new Map(s.tracks.map((t) => [t.id, { area: t.area, lingerMs: t.lingerMs, isolatedMs: t.isolatedMs }]));
    return sch;
  }

  /**
   * A scheduler that starts in the middle of a round (restart, or a snapshot that cannot be used):
   * nothing more happens this round, no T3 next round, and a long cooldown. No extra scare is possible.
   */
  static safeResume(options: SchedulerOptions, roundNumber: number): ScareScheduler {
    const sch = new ScareScheduler(options);
    sch.round = roundNumber;
    sch.active = true;
    sch.scaresThisRound = Number.MAX_SAFE_INTEGER;
    sch.t3Used = true;
    sch.eligible = false;
    sch.armed = [];
    sch.globalUntil = C.safeResumeMs;
    sch.highUntil = C.safeResumeMs;
    sch.randomDue = Number.POSITIVE_INFINITY;
    sch.earlyAt = null;
    sch.earlyDone = true;
    sch.lingerDone = true;
    sch.isolationDone = true;
    return sch;
  }
}

function isNum(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function isAreaList(v: unknown): v is string[] {
  return Array.isArray(v) && v.length <= 8 && v.every((a) => typeof a === 'string' && a.length === 1 && AREA_IDS.includes(a));
}

/** Strict validation of untrusted snapshot data. Returns null when anything is off. */
export function validateSnapshot(raw: unknown): ScareSnapshot | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const s = raw as Record<string, unknown>;
  const DAY = 86_400_000;
  if (s.v !== 1) return null;
  if (!isNum(s.seed, 0, 0xffffffff) || !isNum(s.round, 0, 1_000_000) || !isNum(s.counter, 0, 1_000_000) || !isNum(s.nextScareId, 1, 1_000_000_000)) return null;
  for (const key of ['roundElapsedMs', 'globalRemainingMs', 'highRemainingMs', 'playingRemainingMs']) if (!isNum(s[key], 0, DAY)) return null;
  if (s.randomRemainingMs !== null && !isNum(s.randomRemainingMs, 0, DAY)) return null;
  if (s.earlyAtMs !== null && !isNum(s.earlyAtMs, 0, DAY)) return null;
  if (!isNum(s.scaresThisRound, 0, 1000)) return null;
  for (const key of ['t3Used', 'eligible', 'earlyDone', 'lingerDone', 'isolationDone', 'prevT3Fired']) if (typeof s[key] !== 'boolean') return null;
  if (!isAreaList(s.armed) || !isAreaList(s.usedAreas) || !isAreaList(s.prevArmed)) return null;
  if (!Array.isArray(s.history) || s.history.length > 24 || !s.history.every((h) => typeof h === 'string' && /^SC\d{3}@[A-H]$/.test(h))) return null;
  if (!Array.isArray(s.fireAt) || s.fireAt.length > 8) return null;
  for (const f of s.fireAt as unknown[]) {
    const o = f as Record<string, unknown>;
    if (typeof o !== 'object' || o === null || typeof o.area !== 'string' || !isAreaList([o.area]) || !isNum(o.inMs, 0, DAY) || typeof o.target !== 'string' || o.target.length > 64) return null;
  }
  if (!Array.isArray(s.tracks) || s.tracks.length > 8) return null;
  for (const tr of s.tracks as unknown[]) {
    const o = tr as Record<string, unknown>;
    if (typeof o !== 'object' || o === null || typeof o.id !== 'string' || o.id.length > 64) return null;
    if (o.area !== null && !(typeof o.area === 'string' && isAreaList([o.area]))) return null;
    if (!isNum(o.lingerMs, 0, DAY) || !isNum(o.isolatedMs, 0, DAY)) return null;
  }
  return s as unknown as ScareSnapshot;
}
