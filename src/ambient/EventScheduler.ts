import { between, drawAt } from '../jumpscare/ScareRandom';
import { AMBIENT_CONFIG as C, AMBIENT_LEVEL_PARAMS, AREA_NEIGHBOURS } from './AmbientConfig';
import { AMBIENT_EVENTS, getAmbientEvent } from './EventDatabase';
import { EventArbiter } from './EventArbiter';
import type { ArbiterSnapshot } from './EventArbiter';
import type { AmbientEvent, AmbientEventDef, AmbientEventType, AmbientLevel, AmbientWorld, AnomalyHints } from './AmbientTypes';

export interface AmbientSchedulerOptions {
  /** Seed of the ambient stream (separate from the anomaly and the scare seeds). */
  seed: number;
  level: AmbientLevel;
  /** Milliseconds between the decision and the start (0 in singleplayer, `mpLeadMs` on the server). */
  leadMs: number;
}

export interface AmbientSnapshot {
  v: 1;
  seed: number;
  round: number;
  counter: number;
  nextInstanceId: number;
  roundElapsedMs: number;
  dueInMs: number;
  lastStartAgoMs: number | null;
  ghostsThisRound: number;
  eventsThisRound: number;
  history: string[];
  perEvent: Array<{ eventId: string; count: number; cooldownMs: number }>;
  arbiter: ArbiterSnapshot;
}

const PURPOSE_GAP = 1;
const PURPOSE_PICK = 2;
const PURPOSE_AREA = 3;
const PURPOSE_SEED = 4;

interface Candidate {
  def: AmbientEventDef;
  areaId: string | null;
  triggerPlayerId: string | null;
  triggerArea: string | null;
  weight: number;
}

/**
 * EventScheduler — pure scheduling logic for ambient events (no DOM, no network, no clock of its own).
 *
 * `tick` is the only thing that starts events. It enforces the round state, the pacing (about one event
 * per 60-120 s at Normal, never several in a few seconds), cooldowns, per-round caps, the no-repeat
 * history, the anomaly look-alike guards and the overlap rules (EventArbiter). Randomness is counter
 * based: every draw is a pure function of (seed, round, purpose, counter), so a scheduler can be
 * rebuilt from a snapshot. It never reads or advances the anomaly RNG.
 *
 * Time is "game time": it advances only while the world is exploring, by the gap between ticks (clamped).
 */
export class EventScheduler {
  private opts: AmbientSchedulerOptions;
  private arbiter = new EventArbiter();
  private gt = 0;
  private lastNow: number | null = null;
  private round = 0;
  private active = false;
  private roundStartGt = 0;
  private counter = 0;
  private nextInstanceId = 1;
  private dueAt = Number.POSITIVE_INFINITY;
  private lastStartAt: number | null = null;
  private ghostsThisRound = 0;
  private eventsThisRound = 0;
  private history: string[] = [];
  private counts = new Map<string, number>();
  private cooldownUntil = new Map<string, number>();
  /** Events that were started and may still be running (for late joiners). */
  private live = new Map<number, { event: AmbientEvent; startGt: number }>();
  private types: ReadonlySet<AmbientEventType> = new Set<AmbientEventType>(['ghost', 'normal_npc', 'atmosphere']);

  constructor(options: AmbientSchedulerOptions) {
    this.opts = { ...options };
  }

  setLevel(level: AmbientLevel): void {
    this.opts = { ...this.opts, level };
  }

  /** Only these kinds of event are scheduled (the others are not implemented yet or are switched off). */
  setTypes(types: readonly AmbientEventType[]): void {
    this.types = new Set(types);
  }

  // ---- diagnostics ----

  get roundNumber(): number {
    return this.round;
  }
  get gameTimeMs(): number {
    return this.gt;
  }
  get eventCount(): number {
    return this.eventsThisRound;
  }
  get ghostCount(): number {
    return this.ghostsThisRound;
  }
  get running(): ReadonlyArray<{ instanceId: number; eventId: string }> {
    return this.arbiter.activeEvents;
  }
  /** For the jump scare system: a ghost is running or ended very recently. */
  ghostNear(ms: number): boolean {
    return this.arbiter.ghostNear(this.gt, ms);
  }
  /** The jump scare system reports a scare start so a ghost keeps its distance. */
  noteScare(): void {
    this.arbiter.noteScare(this.gt);
  }

  /**
   * The events that are running now, with how far each has played, for a player who joins (or reconnects) late.
   * `startInMs` is only set for an event whose lead time has not passed yet.
   */
  liveEvents(): Array<{ event: AmbientEvent; elapsedMs: number; startInMs: number }> {
    const out: Array<{ event: AmbientEvent; elapsedMs: number; startInMs: number }> = [];
    for (const r of this.arbiter.activeEvents) {
      const l = this.live.get(r.instanceId);
      if (!l) continue;
      const sinceStart = this.gt - l.startGt;
      out.push({ event: l.event, elapsedMs: Math.max(0, sinceStart), startInMs: Math.max(0, -sinceStart) });
    }
    return out;
  }

  // ---- lifecycle ----

  /** A round begins exploring. Returns the instance ids that were still running (to cancel). */
  startRound(round: number, now: number): number[] {
    const cancelled = this.arbiter.clear();
    this.live.clear();
    this.round = round;
    this.active = true;
    this.lastNow = now;
    this.roundStartGt = this.gt;
    this.counter = 0;
    this.ghostsThisRound = 0;
    this.eventsThisRound = 0;
    this.counts.clear();
    this.history = [];
    const rate = Math.max(AMBIENT_LEVEL_PARAMS[this.opts.level].rate, 0.01);
    this.dueAt = this.gt + C.graceMs + between(this.draw(PURPOSE_GAP), C.firstDelayMs[0], C.firstDelayMs[1]) / rate;
    return cancelled;
  }

  /** The round ended or the game stopped. Returns the instance ids to cancel. */
  endRound(): number[] {
    this.active = false;
    this.dueAt = Number.POSITIVE_INFINITY;
    this.live.clear();
    return this.arbiter.clear();
  }

  // ---- the funnel ----

  /** Advance the clock and return the events to start (usually none). */
  tick(now: number, world: AmbientWorld): AmbientEvent[] {
    const gap = this.lastNow === null ? 0 : Math.min(Math.max(now - this.lastNow, 0), C.maxTickGapMs);
    this.lastNow = now;
    if (!this.active || !world.exploring) return [];
    this.gt += gap;
    this.arbiter.expire(this.gt);
    const params = AMBIENT_LEVEL_PARAMS[this.opts.level];
    if (params.rate === 0 || this.eventsThisRound >= params.totalCap) return [];
    // Decision window: nothing happens while anyone is at the Exit Gate or has decided.
    if (world.players.some((p) => p.areaId === 'H' || p.decided)) return [];
    if (this.gt < this.dueAt) return [];

    const pick = this.pick(world);
    if (!pick) {
      this.dueAt = this.gt + C.retryMs;
      return [];
    }
    const { def } = pick;
    const instanceId = this.nextInstanceId++;
    const startGt = this.gt + this.opts.leadMs;
    this.arbiter.begin(def, instanceId, startGt);
    this.counts.set(def.eventId, (this.counts.get(def.eventId) ?? 0) + 1);
    this.cooldownUntil.set(def.eventId, startGt + Math.max(def.durationMs, def.cooldownMs * C.cooldownScale));
    this.eventsThisRound++;
    if (def.eventType === 'ghost') this.ghostsThisRound++;
    const ev: AmbientEvent = {
      instanceId,
      roundId: this.round,
      eventId: def.eventId,
      eventType: def.eventType,
      areaId: pick.areaId,
      triggerPlayerId: pick.triggerPlayerId,
      seed: Math.floor(this.draw(PURPOSE_SEED) * 0x100000000) >>> 0,
      startInMs: this.opts.leadMs,
      durationMs: def.durationMs,
    };
    this.live.set(instanceId, { event: ev, startGt });
    for (const id of [...this.live.keys()]) if (!this.arbiter.activeEvents.some((r) => r.instanceId === id)) this.live.delete(id);
    this.history.push(def.eventId);
    if (this.history.length > C.historyLength) this.history.shift();
    this.lastStartAt = startGt;
    const rate = params.rate;
    const nextGap = Math.max(C.minGapMs, between(this.draw(PURPOSE_GAP), C.gapMs[0], C.gapMs[1]) / rate);
    this.dueAt = this.gt + nextGap;
    return [ev];
  }

  // ---- picking ----

  private draw(purpose: number): number {
    return drawAt(this.opts.seed, this.round, purpose, this.counter++);
  }

  private pick(world: AmbientWorld): Candidate | null {
    const params = AMBIENT_LEVEL_PARAMS[this.opts.level];
    const all = this.candidates(world, params.ghostCap);
    if (all.length === 0) return null;
    // No-repeat: exclude the recent history; if nothing is left, exclude only the last event.
    let pool = all.filter((c) => !this.history.includes(c.def.eventId));
    if (pool.length === 0) pool = all.filter((c) => c.def.eventId !== this.history[this.history.length - 1]);
    if (pool.length === 0) return null;
    const total = pool.reduce((s, c) => s + c.weight, 0);
    let r = this.draw(PURPOSE_PICK) * total;
    for (const c of pool) {
      r -= c.weight;
      if (r < 0) return this.resolveArea(c, world);
    }
    return this.resolveArea(pool[pool.length - 1], world);
  }

  private candidates(world: AmbientWorld, ghostCap: number): Candidate[] {
    const out: Candidate[] = [];
    const roundMs = this.gt - this.roundStartGt;
    for (const def of AMBIENT_EVENTS) {
      if (!def.enabled || def.isAnomaly || !this.types.has(def.eventType)) continue;
      if (roundMs < def.minRoundMs) continue;
      if ((this.counts.get(def.eventId) ?? 0) >= def.maxPerRound) continue;
      if (this.gt < (this.cooldownUntil.get(def.eventId) ?? 0)) continue;
      if (def.eventType === 'ghost' && this.ghostsThisRound >= ghostCap) continue;
      if (!this.guardOk(def, world.hints)) continue;
      if (def.requires && !this.arbiter.isActiveOrRecent(def.requires.eventId, this.gt, def.requires.withinMs)) continue;
      if (!this.arbiter.canStart(def, this.gt)) continue;
      // Where can it happen? Location/condition events need a player in one of its areas.
      let trigger: string | null = null;
      let triggerArea: string | null = null;
      if (def.triggerType === 'location' || def.triggerType === 'condition') {
        const here = world.players.find((p) => p.areaId !== null && def.areas.includes(p.areaId));
        if (!here) continue;
        trigger = here.id;
        triggerArea = here.areaId;
      }
      if (this.allowedAreas(def, world.hints).length === 0) continue;
      out.push({ def, areaId: null, triggerPlayerId: trigger, triggerArea, weight: def.spawnWeight * C.categoryWeight[def.eventType] });
    }
    return out;
  }

  private guardOk(def: AmbientEventDef, h: AnomalyHints): boolean {
    switch (def.guard) {
      case 'mirror':
        return !h.mirrorActive;
      case 'platformFigure':
        return !h.platformFigureActive;
      case 'bench':
        return !h.benchMissing;
      case 'electrical':
        // The station-wide outage is skipped if any electrical anomaly is active; a flicker avoids those areas.
        return def.stationWide ? h.electricalAreas.length === 0 : true;
      default:
        return true;
    }
  }

  private allowedAreas(def: AmbientEventDef, h: AnomalyHints): string[] {
    let areas = def.areas.split('');
    if (def.guard === 'electrical' && !def.stationWide) areas = areas.filter((a) => !h.electricalAreas.includes(a));
    return areas;
  }

  private resolveArea(c: Candidate, world: AmbientWorld): Candidate {
    if (c.def.stationWide) return { ...c, areaId: null };
    // Location events happen where the triggering player is.
    if (c.triggerArea) return { ...c, areaId: c.triggerArea };
    const areas = this.allowedAreas(c.def, world.hints);
    // Otherwise prefer areas a player is in or next to, so the event is not wasted far away.
    const near = new Set<string>();
    for (const p of world.players) {
      if (!p.areaId) continue;
      near.add(p.areaId);
      for (const n of AREA_NEIGHBOURS[p.areaId] ?? []) near.add(n);
    }
    const close = areas.filter((a) => near.has(a));
    const from = close.length > 0 ? close : areas;
    return { ...c, areaId: from[Math.floor(this.draw(PURPOSE_AREA) * from.length)] };
  }

  // ---- snapshot (Durable Object eviction) ----

  snapshot(): AmbientSnapshot {
    const perEvent = AMBIENT_EVENTS.filter((e) => this.counts.has(e.eventId) || this.cooldownUntil.has(e.eventId)).map((e) => ({
      eventId: e.eventId,
      count: this.counts.get(e.eventId) ?? 0,
      cooldownMs: Math.max(0, (this.cooldownUntil.get(e.eventId) ?? 0) - this.gt),
    }));
    return {
      v: 1,
      seed: this.opts.seed,
      round: this.round,
      counter: this.counter,
      nextInstanceId: this.nextInstanceId,
      roundElapsedMs: this.gt - this.roundStartGt,
      dueInMs: Number.isFinite(this.dueAt) ? Math.max(0, this.dueAt - this.gt) : -1,
      lastStartAgoMs: this.lastStartAt === null ? null : Math.max(0, this.gt - this.lastStartAt),
      ghostsThisRound: this.ghostsThisRound,
      eventsThisRound: this.eventsThisRound,
      history: [...this.history],
      perEvent,
      arbiter: this.arbiter.snapshot(this.gt),
    };
  }

  restore(s: AmbientSnapshot, now: number): boolean {
    if (!validateSnapshot(s)) return false;
    this.opts = { ...this.opts, seed: s.seed };
    this.gt = s.roundElapsedMs;
    this.roundStartGt = 0;
    this.lastNow = now;
    this.round = s.round;
    this.active = true;
    this.counter = s.counter;
    this.nextInstanceId = s.nextInstanceId;
    this.dueAt = s.dueInMs < 0 ? Number.POSITIVE_INFINITY : this.gt + s.dueInMs;
    this.lastStartAt = s.lastStartAgoMs === null ? null : this.gt - s.lastStartAgoMs;
    this.ghostsThisRound = s.ghostsThisRound;
    this.eventsThisRound = s.eventsThisRound;
    this.history = [...s.history];
    this.counts = new Map(s.perEvent.map((p) => [p.eventId, p.count]));
    this.cooldownUntil = new Map(s.perEvent.map((p) => [p.eventId, this.gt + p.cooldownMs]));
    this.arbiter = new EventArbiter();
    this.arbiter.restore(s.arbiter, this.gt, getAmbientEvent);
    return true;
  }
}

/** Strict check of data that came from storage. */
export function validateSnapshot(s: unknown): s is AmbientSnapshot {
  if (typeof s !== 'object' || s === null) return false;
  const o = s as Record<string, unknown>;
  const num = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);
  if (o.v !== 1 || !num(o.seed) || !num(o.round) || !num(o.counter) || !num(o.nextInstanceId)) return false;
  if (!num(o.roundElapsedMs) || !num(o.dueInMs) || !num(o.ghostsThisRound) || !num(o.eventsThisRound)) return false;
  if (o.lastStartAgoMs !== null && !num(o.lastStartAgoMs)) return false;
  if (!Array.isArray(o.history) || !o.history.every((h) => typeof h === 'string')) return false;
  if (!Array.isArray(o.perEvent) || !o.perEvent.every((p) => typeof p === 'object' && p !== null && num((p as { count: unknown }).count) && num((p as { cooldownMs: unknown }).cooldownMs))) return false;
  const a = o.arbiter as Record<string, unknown> | null;
  if (typeof a !== 'object' || a === null || !Array.isArray(a.active) || !Array.isArray(a.ended)) return false;
  return true;
}
