import { resolveProfile } from '../jumpscare/ScareProfiles';
import type { ReduceFlashing, ScareProfile } from '../jumpscare/ScareTypes';
import { AMBIENT_MP_SHARE } from './AmbientConfig';
import { parseWorldEventMessage } from './AmbientMessage';
import { getAmbientEvent } from './EventDatabase';
import { EventScheduler } from './EventScheduler';
import type { AmbientEvent, AmbientEventType, AmbientLevel, AnomalyHints } from './AmbientTypes';

export interface AmbientSettings {
  ambientEvents: AmbientLevel;
  reduceFlashing: ReduceFlashing;
}

export interface AmbientDirectorDeps {
  atmosphere: {
    start(event: AmbientEvent, profile: ScareProfile, elapsedMs?: number): boolean;
    update(dtMs: number): void;
    cancel(fadeMs?: number): void;
    readonly active: boolean;
  };
  /** Normal NPC events (optional: omit to run atmosphere only). */
  npcs?: {
    start(event: AmbientEvent, profile?: ScareProfile, elapsedMs?: number): boolean;
    update(dtMs: number): void;
    cancel(fadeMs?: number): void;
    readonly active: boolean;
  };
  /** Ghost events (optional). */
  ghosts?: {
    start(event: AmbientEvent, profile: ScareProfile, elapsedMs?: number): boolean;
    update(dtMs: number): void;
    cancel(fadeMs?: number): void;
    readonly active: boolean;
  };
  settings(): AmbientSettings;
  prefersReducedMotion(): boolean | null;
  audioRunning(): boolean;
  hidden(): boolean;
  makeSeed(): number;
  /** Read-only facts about active anomalies (never which anomaly it is). */
  hints(): AnomalyHints;
  /** Which kinds of event are implemented and may be scheduled. */
  types: readonly AmbientEventType[];
}

export interface AmbientMultiContext {
  exploring: boolean;
  roundId: number;
  areaId: string | null;
  decided: boolean;
}

export interface AmbientSingleContext {
  exploring: boolean;
  roundNumber: number;
  areaId: string | null;
}

/**
 * AmbientDirector — the client side of ambient events in singleplayer: feeds a local EventScheduler once per
 * second and shows what it fires. Showing or skipping an event never changes any game state.
 */
export class AmbientDirector {
  private readonly deps: AmbientDirectorDeps;
  private scheduler: EventScheduler | null = null;
  private clockMs = 0;
  private tickAccumMs = 0;
  private lastRound = -1;
  private mpRound = -1;
  private readonly seen = new Set<string>();
  /** How many events were shown in total (tests and QA). */
  shown = 0;

  constructor(deps: AmbientDirectorDeps) {
    this.deps = deps;
  }

  /** New singleplayer session: a new scheduler with a fresh seed. */
  resetSession(): void {
    this.scheduler = null;
    this.lastRound = -1;
    this.mpRound = -1;
    this.seen.clear();
    this.tickAccumMs = 0;
    this.cancelAll(0);
  }

  cancelAll(fadeMs = 0): void {
    this.deps.atmosphere.cancel(fadeMs);
    this.deps.npcs?.cancel(fadeMs);
    this.deps.ghosts?.cancel(fadeMs);
  }

  /** The jump scare system started a scare: a ghost keeps its distance. */
  noteScare(): void {
    this.scheduler?.noteScare();
  }

  /** A ghost is on screen or just left (the jump scare system waits). */
  ghostNear(ms = 20000): boolean {
    return this.scheduler?.ghostNear(ms) ?? false;
  }

  get profile(): ScareProfile {
    return resolveProfile(this.deps.settings().reduceFlashing, this.deps.prefersReducedMotion());
  }

  updateSingle(dtSeconds: number, ctx: AmbientSingleContext): void {
    const dtMs = dtSeconds * 1000;
    this.clockMs += dtMs;
    this.deps.atmosphere.update(dtMs);
    this.deps.npcs?.update(dtMs);
    this.deps.ghosts?.update(dtMs);
    const s = this.deps.settings();
    if (s.ambientEvents === 'off') {
      if (this.deps.atmosphere.active) this.deps.atmosphere.cancel(150);
      if (this.deps.npcs?.active) this.deps.npcs.cancel(400);
      if (this.deps.ghosts?.active) this.deps.ghosts.cancel(400);
      return;
    }
    if (!ctx.exploring && this.deps.atmosphere.active) this.deps.atmosphere.cancel(150);
    // Nobody walks around while the player is at the Exit Gate (the decision), and a round change clears the people.
    if (!ctx.exploring || ctx.areaId === 'H') {
      if (this.deps.npcs?.active) this.deps.npcs.cancel(1500);
      if (this.deps.ghosts?.active) this.deps.ghosts.cancel(500);
    }
    this.tickAccumMs += dtMs;
    if (this.tickAccumMs < 1000) return;
    this.tickAccumMs -= 1000;
    if (!this.scheduler) {
      this.scheduler = new EventScheduler({ seed: this.deps.makeSeed(), level: s.ambientEvents, leadMs: 0 });
      this.scheduler.setTypes(this.deps.types);
    } else {
      this.scheduler.setLevel(s.ambientEvents);
    }
    if (ctx.exploring && ctx.roundNumber !== this.lastRound) {
      this.lastRound = ctx.roundNumber;
      this.deps.atmosphere.cancel(0);
      this.deps.npcs?.cancel(0);
      this.deps.ghosts?.cancel(0);
      this.scheduler.startRound(ctx.roundNumber, this.clockMs);
    }
    const events = this.scheduler.tick(this.clockMs, {
      exploring: ctx.exploring,
      players: [{ id: 'me', areaId: ctx.areaId, decided: false }],
      hints: this.deps.hints(),
    });
    for (const e of events) {
      if (this.deps.hidden()) continue;
      if (e.eventType === 'ghost') {
        if (this.deps.ghosts?.start(e, this.profile)) this.shown++;
      } else if (e.eventType === 'normal_npc') {
        if (this.deps.npcs?.start(e)) this.shown++;
      } else if (this.deps.audioRunning() && this.deps.atmosphere.start(e, this.profile)) this.shown++;
    }
  }

  // ---- multiplayer ----

  /** A new round (or a new game): forget the old events and stop what is playing. */
  private syncRound(roundId: number): void {
    if (roundId === this.mpRound) return;
    this.mpRound = roundId;
    this.seen.clear();
    this.cancelAll(0);
  }

  /**
   * A `worldEvent` message arrived from the server. Returns true when the event was started. Anything invalid, from
   * another round, already seen, or not shown at this player's level / situation is skipped silently: showing or
   * skipping an event never changes any game state.
   */
  onWorldEvent(raw: unknown, ctx: AmbientMultiContext): boolean {
    const m = parseWorldEventMessage(raw);
    if (!m) return false;
    this.syncRound(ctx.roundId);
    if (m.roundId !== ctx.roundId || !ctx.exploring || ctx.decided) return false;
    const key = `${m.roundId}:${m.instanceId}`;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    const level = this.deps.settings().ambientEvents;
    if (m.roll >= AMBIENT_MP_SHARE[level]) return false;
    if (this.deps.hidden()) return false;
    const def = getAmbientEvent(m.eventId);
    if (!def) return false;
    if (def.eventType !== 'atmosphere' && ctx.areaId === 'H') return false;
    // Someone who joins (or reconnects) late does not get a person popping into the middle of a route.
    if (def.eventType !== 'atmosphere' && m.elapsedMs > 1500) return false;
    const event: AmbientEvent = {
      instanceId: m.instanceId,
      roundId: m.roundId,
      eventId: m.eventId,
      eventType: def.eventType,
      areaId: m.areaId,
      triggerPlayerId: m.triggerPlayerId,
      seed: m.seed,
      startInMs: m.startInMs,
      durationMs: m.durationMs,
    };
    let ok: boolean;
    if (event.eventType === 'ghost') ok = this.deps.ghosts?.start(event, this.profile, m.elapsedMs) ?? false;
    else if (event.eventType === 'normal_npc') ok = this.deps.npcs?.start(event, this.profile, m.elapsedMs) ?? false;
    else ok = this.deps.audioRunning() && this.deps.atmosphere.start(event, this.profile, m.elapsedMs);
    if (ok) this.shown++;
    return ok;
  }

  /** Once per frame while the multiplayer game is being played. */
  updateMulti(dtSeconds: number, ctx: AmbientMultiContext): void {
    const dtMs = dtSeconds * 1000;
    this.clockMs += dtMs;
    this.deps.atmosphere.update(dtMs);
    this.deps.npcs?.update(dtMs);
    this.deps.ghosts?.update(dtMs);
    this.syncRound(ctx.roundId);
    if (this.deps.settings().ambientEvents === 'off') {
      this.cancelAll(400);
      return;
    }
    if (!ctx.exploring || ctx.decided) {
      if (this.deps.atmosphere.active) this.deps.atmosphere.cancel(150);
      if (this.deps.npcs?.active) this.deps.npcs.cancel(1500);
      if (this.deps.ghosts?.active) this.deps.ghosts.cancel(500);
      return;
    }
    if (ctx.areaId === 'H') {
      if (this.deps.npcs?.active) this.deps.npcs.cancel(1500);
      if (this.deps.ghosts?.active) this.deps.ghosts.cancel(500);
    }
  }
}
