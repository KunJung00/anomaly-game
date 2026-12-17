import { resolveProfile } from '../jumpscare/ScareProfiles';
import type { ReduceFlashing, ScareProfile } from '../jumpscare/ScareTypes';
import { EventScheduler } from './EventScheduler';
import type { AmbientEvent, AmbientEventType, AmbientLevel, AnomalyHints } from './AmbientTypes';

export interface AmbientSettings {
  ambientEvents: AmbientLevel;
  reduceFlashing: ReduceFlashing;
}

export interface AmbientDirectorDeps {
  atmosphere: {
    start(event: AmbientEvent, profile: ScareProfile): boolean;
    update(dtMs: number): void;
    cancel(fadeMs?: number): void;
    readonly active: boolean;
  };
  /** Normal NPC events (optional: omit to run atmosphere only). */
  npcs?: {
    start(event: AmbientEvent): boolean;
    update(dtMs: number): void;
    cancel(fadeMs?: number): void;
    readonly active: boolean;
  };
  /** Ghost events (optional). */
  ghosts?: {
    start(event: AmbientEvent, profile: ScareProfile): boolean;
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
  /** How many events were shown in total (tests and QA). */
  shown = 0;

  constructor(deps: AmbientDirectorDeps) {
    this.deps = deps;
  }

  /** New singleplayer session: a new scheduler with a fresh seed. */
  resetSession(): void {
    this.scheduler = null;
    this.lastRound = -1;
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
      if (this.deps.npcs?.active) this.deps.npcs.cancel(500);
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
}
