import type { ScareMessage } from '../multiplayer/messages/Messages';
import { LEVEL_PARAMS, MP_PRESENT_CHANCE, SCARE_CONFIG as C } from './ScareConfig';
import { parseScareMessage } from './ScareMessage';
import { resolveProfile } from './ScareProfiles';
import { ScareScheduler } from './ScareScheduler';
import { MAX_TIER_OF } from './ScareTypes';
import type { ReduceFlashing, ScareEvent, ScareLevel, ScareMaxIntensity, ScareProfile } from './ScareTypes';

export interface DirectorSettings {
  jumpScares: ScareLevel;
  scareMaxIntensity: ScareMaxIntensity;
  reduceFlashing: ReduceFlashing;
}

export interface DirectorDeps {
  presenter: {
    start(event: ScareEvent, profile: ScareProfile, preview?: boolean): boolean;
    update(dtMs: number): void;
    cancel(fadeMs?: number): void;
    readonly active: boolean;
  };
  settings(): DirectorSettings;
  /** `prefers-reduced-motion`, or null when the browser cannot say. */
  prefersReducedMotion(): boolean | null;
  audioRunning(): boolean;
  hidden(): boolean;
  makeSeed(): number;
  /** A ghost is on screen or just left: hold the scare back (optional). */
  ghostNear?(): boolean;
  /** A scare started (optional): lets the ambient system keep its distance. */
  onScareStart?(): void;
}

export interface SingleContext {
  exploring: boolean;
  roundNumber: number;
  areaId: string | null;
  x: number;
  z: number;
}

export interface MultiContext {
  exploring: boolean;
  roundId: number;
  myId: string | null;
  areaId: string | null;
  decided: boolean;
}

/** Shortest time between two scares this client shows (a safety net on top of the server's cooldowns). */
const MIN_PRESENT_GAP_MS = 5_000;

/**
 * ScareDirector — the client side of the scare system.
 *
 * Singleplayer: it feeds a local scheduler (once per second) and shows what it fires.
 * Multiplayer: the server schedules; this class only validates, queues and decides locally
 * whether and how to show each scare (settings, thinning by level, caps, scope, blocked contexts).
 * Showing or skipping a scare never changes any game state.
 */
export class ScareDirector {
  private readonly deps: DirectorDeps;
  private scheduler: ScareScheduler | null = null;
  private clockMs = 0;
  private tickAccumMs = 0;
  private sinceDecisionKeyMs = 1e9;
  // multiplayer
  private queue: Array<{ event: ScareMessage; dueMs: number }> = [];
  private readonly seen = new Set<string>();
  private lastRound = -1;
  private presentedThisRound = 0;
  private lastPresentedAt = -1e9;
  /** How many scares this client showed in total (tests and QA). */
  shown = 0;

  constructor(deps: DirectorDeps) {
    this.deps = deps;
  }

  /** New singleplayer session (menu Start Game, leaving multiplayer): a new scheduler with a fresh seed. */
  resetSession(): void {
    this.scheduler = null;
    this.tickAccumMs = 0;
    this.cancelAll(0);
  }

  /** A decision key was pressed (tier 2 and 3 scares are held back for a moment). */
  noteDecisionKey(): void {
    this.sinceDecisionKeyMs = 0;
  }

  /** Stop what is playing and forget what is queued (menu, pause, leaving the game, round change). */
  cancelAll(fadeMs = 0): void {
    this.queue.length = 0;
    this.deps.presenter.cancel(fadeMs);
  }

  /** Play a sample (sound and overlay only) for the Settings screen. */
  preview(): void {
    if (this.deps.presenter.active) return;
    const event: ScareEvent = {
      scareId: 0, roundId: 0, kind: 'SC301', tier: 3, variant: 0, seed: 12345, roll: 0,
      scope: 'player', areaId: null, targetId: null, delayMs: 0, source: 'random',
    };
    this.deps.presenter.start(event, this.profile(), true);
  }

  // ---- singleplayer ----

  updateSingle(dtSeconds: number, ctx: SingleContext): void {
    const dtMs = dtSeconds * 1000;
    this.clockMs += dtMs;
    this.sinceDecisionKeyMs += dtMs;
    this.deps.presenter.update(dtMs);
    const s = this.deps.settings();
    if (s.jumpScares === 'off') {
      if (this.deps.presenter.active) this.deps.presenter.cancel(150);
      return;
    }
    if (!ctx.exploring && this.deps.presenter.active) this.deps.presenter.cancel(150);
    this.tickAccumMs += dtMs;
    if (this.tickAccumMs < 1000) return;
    this.tickAccumMs -= 1000;
    const maxTier = MAX_TIER_OF[s.scareMaxIntensity];
    if (!this.scheduler) this.scheduler = new ScareScheduler({ seed: this.deps.makeSeed(), level: s.jumpScares, maxTier, leadMs: 0 });
    else this.scheduler.setOptions(s.jumpScares, maxTier);
    const event = this.scheduler.tick(
      {
        exploring: ctx.exploring,
        roundNumber: ctx.roundNumber,
        players: [{ id: 'me', areaId: ctx.areaId, x: ctx.x, z: ctx.z, decided: false, recentDecisionInput: this.sinceDecisionKeyMs < C.decisionQuietMs }],
      },
      this.clockMs,
    );
    if (!event) return;
    if (this.localGate(ctx.exploring, ctx.areaId, false, event.tier)) this.start(event);
  }

  // ---- multiplayer ----

  /** A `scare` message arrived from the server. Returns false when it was dropped as invalid or stale. */
  onServerScare(raw: unknown, ctx: MultiContext): boolean {
    const m = parseScareMessage(raw);
    if (!m) return false;
    this.syncRound(ctx.roundId);
    if (m.roundId !== ctx.roundId || !ctx.exploring) return false;
    const key = `${m.roundId}:${m.scareId}`;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    if (this.queue.length >= 8) return false;
    this.queue.push({ event: m, dueMs: this.clockMs + m.delayMs });
    return true;
  }

  updateMulti(dtSeconds: number, ctx: MultiContext): void {
    const dtMs = dtSeconds * 1000;
    this.clockMs += dtMs;
    this.sinceDecisionKeyMs += dtMs;
    this.deps.presenter.update(dtMs);
    this.syncRound(ctx.roundId);
    if (!ctx.exploring) {
      this.queue.length = 0;
      if (this.deps.presenter.active) this.deps.presenter.cancel(150);
      return;
    }
    if (this.deps.settings().jumpScares === 'off') {
      this.queue.length = 0;
      if (this.deps.presenter.active) this.deps.presenter.cancel(150);
      return;
    }
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const item = this.queue[i] as { event: ScareMessage; dueMs: number };
      if (item.dueMs > this.clockMs) continue;
      this.queue.splice(i, 1);
      if (this.clockMs - item.dueMs > C.maxLateMs) continue;
      this.resolveMulti(item.event, ctx);
    }
  }

  // ---- internals ----

  /** A new round: per-round counters and queued scares start fresh. */
  private syncRound(roundId: number): void {
    if (roundId === this.lastRound) return;
    this.lastRound = roundId;
    this.presentedThisRound = 0;
    this.seen.clear();
    this.queue.length = 0;
  }

  private resolveMulti(m: ScareMessage, ctx: MultiContext): void {
    const s = this.deps.settings();
    if (m.tier > MAX_TIER_OF[s.scareMaxIntensity]) return;
    const chance = MP_PRESENT_CHANCE[s.jumpScares];
    if (m.roll / 1000 >= (m.tier === 3 ? chance.t3 : chance.low)) return;
    if (this.presentedThisRound >= LEVEL_PARAMS[s.jumpScares].cap) return;
    if (this.clockMs - this.lastPresentedAt < MIN_PRESENT_GAP_MS) return;
    if (this.deps.presenter.active) return;
    if (m.scope === 'area' && ctx.areaId !== m.areaId) return;
    if (m.scope === 'player' && (ctx.myId === null || ctx.myId !== m.targetId)) return;
    if (!this.localGate(ctx.exploring, ctx.areaId, ctx.decided, m.tier)) return;
    this.start({
      scareId: m.scareId, roundId: m.roundId, kind: m.kind, tier: m.tier, variant: m.variant, seed: m.seed, roll: m.roll,
      scope: m.scope, areaId: m.areaId ?? ctx.areaId, targetId: m.targetId, delayMs: 0, source: 'random',
    });
  }

  /** The last check before a scare starts. Any failure skips the scare silently. */
  private localGate(exploring: boolean, areaId: string | null, decided: boolean, tier: number): boolean {
    if (!exploring || decided) return false;
    if (areaId === null || areaId === 'H') return false;
    if (!this.deps.audioRunning() || this.deps.hidden()) return false;
    if (tier >= 2 && this.sinceDecisionKeyMs < C.decisionQuietMs) return false;
    if (this.deps.ghostNear?.()) return false;
    return true;
  }

  private start(event: ScareEvent): void {
    if (!this.deps.presenter.start(event, this.profile())) return;
    this.shown += 1;
    this.presentedThisRound += 1;
    this.lastPresentedAt = this.clockMs;
    this.deps.onScareStart?.();
  }

  private profile(): ScareProfile {
    return resolveProfile(this.deps.settings().reduceFlashing, this.deps.prefersReducedMotion());
  }
}
