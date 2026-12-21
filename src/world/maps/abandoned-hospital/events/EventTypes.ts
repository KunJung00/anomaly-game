import type { Group, Object3D, PerspectiveCamera, WebGLRenderTarget } from 'three';
import type { PropKind } from '../HospitalProps';
import type { EventKit } from './EventKit';
import type { EventObserver } from './EventTrigger';
import type { HospitalEventDef } from './HospitalEventDefs';

/** What an event prop may do outside its own objects. Every hook is optional in practice: tests run without them. */
export interface EventContext {
  readonly kit: EventKit;
  /** Play an event sound (EventSounds id) at a plan position. Returns a function that stops it. */
  sound(id: string, x: number, y: number, gain?: number, refDistance?: number): () => void;
  /** A short white flash over the screen (jump scare), 0 to 1. */
  flash(amount: number): void;
  /** Render the scene from `camera` into `target`. False where it is not available (tests, no renderer). */
  renderView(camera: PerspectiveCamera, target: WebGLRenderTarget): boolean;
  /** The player now (the observer passed to `play` is a snapshot from the moment the event started). */
  observer(): EventObserver;
}

/** A solid part of an event prop: a box collider that follows `node` (and is off while `node` is hidden). */
export interface EventSolid {
  readonly node: Object3D;
  readonly w: number;
  readonly h: number;
  readonly d: number;
  /** Height of the box centre above the node's origin. */
  readonly lift: number;
}

/**
 * One anomaly event prop. Its normal state is what `reset` builds; `play` runs the event once it has started and
 * returns true when the final state (the trace that stays) is reached.
 */
export interface EventProp {
  readonly def: HospitalEventDef;
  readonly root: Group;
  readonly solids: readonly EventSolid[];
  /** Groups built with `kit.prop` for a kind that has an imported model: the model replaces their boxes, like every other prop of that kind. */
  readonly models?: ReadonlyArray<{ readonly kind: PropKind; readonly variant: number; readonly group: Group }>;
  /** Back to the normal state (also stops any sound the prop started). */
  reset(): void;
  /** While armed and waiting (lures: knocking, ringing, banging). `t` = seconds since armed. */
  idle?(t: number, dt: number, ctx: EventContext): void;
  /** The event. `prev`/`t` = seconds since it started (last frame and now); `at` = the player when it started. */
  play(prev: number, t: number, at: EventObserver, ctx: EventContext): boolean;
  /** After the final state is reached, for things that keep going (a running machine, a live camera). */
  after?(t: number, dt: number, ctx: EventContext): void;
  /** Free what the prop created on its own (render targets, canvases). */
  dispose?(): void;
}

export type EventPropFactory = (def: HospitalEventDef, kit: EventKit) => EventProp;
