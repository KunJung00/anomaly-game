import { AMBIENT_CONFIG as C } from './AmbientConfig';
import type { AmbientEventDef } from './AmbientTypes';

export interface ActiveEvent {
  instanceId: number;
  eventId: string;
  eventType: AmbientEventDef['eventType'];
  characterId: string | null;
  /** Game time (ms) when it ends. */
  endsAt: number;
}

export interface ArbiterSnapshot {
  active: Array<{ instanceId: number; eventId: string; remainingMs: number }>;
  ended: Array<{ eventId: string; agoMs: number }>;
  lastScareAgoMs: number | null;
  lastGhostAgoMs: number | null;
}

/**
 * EventArbiter — the shared "can this happen right now?" check for ambient events.
 * It knows which events are running and enforces the overlap rules: one ghost at a time, at most two
 * characters visible, no ghost in a blackout, no ghost right next to a jump scare, and so on.
 * It has no clock of its own: every method is given the game time in ms.
 */
export class EventArbiter {
  private active: ActiveEvent[] = [];
  /** Recently ended events, kept so "after the announcement" style requirements can be checked. */
  private ended: Array<{ eventId: string; at: number }> = [];
  private lastScareAt: number | null = null;
  private lastGhostAt: number | null = null;

  /** Forget everything that is running (round start/end). Returns the instance ids that were running. */
  clear(): number[] {
    const ids = this.active.map((a) => a.instanceId);
    this.active = [];
    this.ended = [];
    return ids;
  }

  /** Drop events whose time is over and remember when they ended. */
  expire(gt: number): void {
    const still: ActiveEvent[] = [];
    for (const a of this.active) {
      if (a.endsAt <= gt) this.ended.push({ eventId: a.eventId, at: a.endsAt });
      else still.push(a);
    }
    this.active = still;
    this.ended = this.ended.filter((e) => gt - e.at <= 120000);
  }

  isActive(eventId: string): boolean {
    return this.active.some((a) => a.eventId === eventId);
  }

  /** Running now, or ended not more than `withinMs` ago. */
  isActiveOrRecent(eventId: string, gt: number, withinMs: number): boolean {
    if (this.isActive(eventId)) return true;
    return this.ended.some((e) => e.eventId === eventId && gt - e.at <= withinMs);
  }

  get activeEvents(): readonly ActiveEvent[] {
    return this.active;
  }

  /** A ghost is running or ended less than `ms` ago (for the jump scare system to keep its distance). */
  ghostNear(gt: number, ms: number): boolean {
    return this.active.some((a) => a.eventType === 'ghost') || (this.lastGhostAt !== null && gt - this.lastGhostAt < ms);
  }

  /** The jump scare system tells us when a scare started. */
  noteScare(gt: number): void {
    this.lastScareAt = gt;
  }

  /** May this event start now (overlap rules only; cooldowns, caps and triggers live in the scheduler)? */
  canStart(def: AmbientEventDef, gt: number): boolean {
    if (this.isActive(def.eventId)) return false;
    const act = this.active;
    const characters = act.filter((a) => a.characterId !== null);
    const outage = act.some((a) => a.eventId === 'AE-04');
    if (def.characterId !== null) {
      if (characters.length >= C.maxVisibleCharacters) return false;
      if (characters.some((a) => a.characterId === def.characterId)) return false;
    }
    if (def.eventType === 'ghost') {
      if (act.some((a) => a.eventType === 'ghost')) return false;
      if (outage) return false;
      if (this.lastGhostAt !== null && gt - this.lastGhostAt < C.ghostGapMs) return false;
      if (this.lastScareAt !== null && gt - this.lastScareAt < C.scareGapMs) return false;
    }
    if (def.eventType === 'atmosphere') {
      if (act.filter((a) => a.eventType === 'atmosphere').length >= C.maxActiveAtmosphere) return false;
      if (def.eventId === 'AE-04' && act.some((a) => a.eventId === 'AE-03' || a.eventType === 'ghost')) return false;
      if (def.eventId === 'AE-03' && outage) return false;
    }
    return true;
  }

  begin(def: AmbientEventDef, instanceId: number, startGt: number): void {
    this.active.push({ instanceId, eventId: def.eventId, eventType: def.eventType, characterId: def.characterId, endsAt: startGt + def.durationMs });
    if (def.eventType === 'ghost') this.lastGhostAt = startGt;
  }

  snapshot(gt: number): ArbiterSnapshot {
    return {
      active: this.active.map((a) => ({ instanceId: a.instanceId, eventId: a.eventId, remainingMs: Math.max(0, a.endsAt - gt) })),
      ended: this.ended.map((e) => ({ eventId: e.eventId, agoMs: Math.max(0, gt - e.at) })),
      lastScareAgoMs: this.lastScareAt === null ? null : Math.max(0, gt - this.lastScareAt),
      lastGhostAgoMs: this.lastGhostAt === null ? null : Math.max(0, gt - this.lastGhostAt),
    };
  }

  /** Rebuild from a snapshot; `defs` resolves event ids (unknown ids are dropped). */
  restore(s: ArbiterSnapshot, gt: number, defs: (id: string) => AmbientEventDef | undefined): void {
    this.active = [];
    for (const a of s.active) {
      const d = defs(a.eventId);
      if (d) this.active.push({ instanceId: a.instanceId, eventId: d.eventId, eventType: d.eventType, characterId: d.characterId, endsAt: gt + a.remainingMs });
    }
    this.ended = s.ended.map((e) => ({ eventId: e.eventId, at: gt - e.agoMs }));
    this.lastScareAt = s.lastScareAgoMs === null ? null : gt - s.lastScareAgoMs;
    this.lastGhostAt = s.lastGhostAgoMs === null ? null : gt - s.lastGhostAgoMs;
  }
}
