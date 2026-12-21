import { Group, Quaternion, Vector3 } from 'three';
import type { PerspectiveCamera, WebGLRenderTarget } from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../../../../physics/PhysicsWorld';
import type { HospitalMaterials } from '../HospitalMaterials';
import type { HospitalPropModels } from '../HospitalPropModels';
import type { PropPlacement } from '../HospitalProps';
import { spaceIdAt } from '../HospitalLighting';
import type { HospitalTargets } from '../HospitalTargets';
import { EventKit } from './EventKit';
import { autopsySitUp, bloodyWindow, droppingPhone, freezerDoor, isolationCurtain, morgueDrawer, morgueSheet, rollingWheelchair, scatteredFiles, shakingBed, wardLump } from './EventPropsA';
import { bangingLocker, corridorGurney, fallingBottles, heartMonitor, laundryMachine, operatingLamp, pointingSkeleton, receptionBell, securityMonitor, staffTv, xrayViewer } from './EventPropsB';
import { TriggerWatch } from './EventTrigger';
import type { EventObserver } from './EventTrigger';
import type { EventContext, EventProp, EventPropFactory, EventSolid } from './EventTypes';
import { HOSPITAL_EVENTS } from './HospitalEventDefs';

/** One factory per event id, in the order of HOSPITAL_EVENTS. */
const FACTORIES: Readonly<Record<string, EventPropFactory>> = {
  HE01: morgueDrawer,
  HE02: morgueSheet,
  HE03: autopsySitUp,
  HE04: freezerDoor,
  HE05: wardLump,
  HE06: rollingWheelchair,
  HE07: shakingBed,
  HE08: isolationCurtain,
  HE09: bloodyWindow,
  HE10: droppingPhone,
  HE11: scatteredFiles,
  HE12: heartMonitor,
  HE13: operatingLamp,
  HE14: xrayViewer,
  HE15: fallingBottles,
  HE16: pointingSkeleton,
  HE17: laundryMachine,
  HE18: bangingLocker,
  HE19: staffTv,
  HE20: securityMonitor,
  HE21: receptionBell,
  HE22: corridorGurney,
};

type Stage = 'normal' | 'armed' | 'playing' | 'done';

interface Slot {
  readonly prop: EventProp;
  readonly watch: TriggerWatch;
  readonly colliders: Array<{ solid: EventSolid; collider: Collider }>;
  stage: Stage;
  t: number;
  at: EventObserver | null;
}

/** Where the hooks that need the browser go (set by the application; tests leave them empty). */
export interface EventSink {
  sound(id: string, x: number, y: number, gain: number, refDistance: number): () => void;
  flash(amount: number): void;
  renderView(camera: PerspectiveCamera, target: WebGLRenderTarget): boolean;
}

const pos = new Vector3();
const quat = new Quaternion();

/**
 * HospitalEvents — the 22 anomaly events of MAP_002. Each event is an anomaly target: the anomaly system arms it
 * (variant 'event') and restores it (variant 'default'), exactly like any other target, so single player, the server
 * and multiplayer clients need nothing new. Once armed, the event waits for its trigger on this player's screen,
 * plays, and leaves its final state in place until the round ends.
 */
export class HospitalEvents {
  readonly root = new Group();
  readonly kit: EventKit;

  private readonly slots = new Map<string, Slot>();
  private readonly physics: PhysicsWorld | null;
  private sink: EventSink | null = null;
  private observer: EventObserver = { x: 0, y: 0, bearing: 0 };
  private readonly context: EventContext;

  constructor(materials: HospitalMaterials, physics: PhysicsWorld | null, models: HospitalPropModels | null = null) {
    this.root.name = 'AbandonedHospitalEvents';
    this.physics = physics;
    this.kit = new EventKit(materials);
    this.context = {
      kit: this.kit,
      sound: (id, x, y, gain = 1, ref = 4) => this.sink?.sound(id, x, y, gain, ref) ?? (() => undefined),
      flash: (amount) => this.sink?.flash(amount),
      renderView: (camera, target) => this.sink?.renderView(camera, target) ?? false,
      observer: () => this.observer,
    };
    for (const def of HOSPITAL_EVENTS) {
      const factory = FACTORIES[def.id];
      if (!factory) throw new Error(`No event prop for ${def.id}`);
      const prop = factory(def, this.kit);
      this.root.add(prop.root);
      // Beds and wheelchairs get the same imported model as all the others, so an event prop does not stand out.
      for (const m of prop.models ?? []) {
        const placement: PropPlacement = { kind: m.kind, x: 0, y: 0, rot: 0, lift: 0, variant: m.variant };
        models?.addTarget(placement, m.group);
      }
      const slot: Slot = { prop, watch: new TriggerWatch(def.trigger, def.space, def.x, def.y), colliders: [], stage: 'normal', t: 0, at: null };
      if (physics) {
        for (const solid of prop.solids) {
          const R = physics.rapier;
          slot.colliders.push({ solid, collider: physics.world.createCollider(R.ColliderDesc.cuboid(solid.w / 2, solid.h / 2, solid.d / 2)) });
        }
      }
      this.slots.set(def.targetId, slot);
      prop.reset();
      this.syncColliders(slot);
    }
  }

  /** Register every event as an anomaly target. */
  registerTargets(targets: HospitalTargets): void {
    for (const [targetId, slot] of this.slots) {
      const def = slot.prop.def;
      targets.register({
        id: targetId,
        object: slot.prop.root,
        collider: null,
        home: { x: def.x, y: 0, z: -def.y, yaw: 0 },
        extra: false,
        event: {
          isArmed: () => slot.stage !== 'normal',
          setArmed: (armed) => this.setArmed(slot, armed),
        },
      });
    }
  }

  setSink(sink: EventSink | null): void {
    this.sink = sink;
  }

  /** Ids of the targets that are armed now (debug and tests). */
  get armed(): string[] {
    return [...this.slots].filter(([, s]) => s.stage !== 'normal').map(([id]) => id);
  }

  /** Stage of one event (debug and tests). */
  stageOf(targetId: string): Stage | null {
    return this.slots.get(targetId)?.stage ?? null;
  }

  /** Start an armed event at once (debug: `?test=1`). */
  forceStart(targetId: string): boolean {
    const slot = this.slots.get(targetId);
    if (!slot || slot.stage !== 'armed') return false;
    this.begin(slot);
    return true;
  }

  /** Call every frame while the game is played. `observer` is the local player. */
  update(dt: number, observer: EventObserver): void {
    this.observer = observer;
    const space = spaceIdAt(observer.x, observer.y);
    for (const slot of this.slots.values()) {
      if (slot.stage === 'normal') continue;
      if (slot.stage === 'armed') {
        slot.t += dt;
        slot.prop.idle?.(slot.t, dt, this.context);
        if (slot.watch.update(dt, observer, space)) this.begin(slot);
        continue;
      }
      const prev = slot.t;
      slot.t += dt;
      if (slot.stage === 'playing') {
        if (slot.prop.play(prev, slot.t, slot.at ?? observer, this.context)) {
          slot.stage = 'done';
          slot.t = 0;
        }
        this.syncColliders(slot);
      } else {
        slot.prop.after?.(slot.t, dt, this.context);
      }
    }
  }

  dispose(): void {
    for (const slot of this.slots.values()) {
      slot.prop.reset();
      slot.prop.dispose?.();
      if (this.physics) for (const c of slot.colliders) this.physics.world.removeCollider(c.collider, false);
    }
    this.kit.dispose();
    this.root.removeFromParent();
  }

  private begin(slot: Slot): void {
    slot.stage = 'playing';
    slot.t = 0;
    slot.at = { ...this.observer };
    // the first frame of the event, at t = 0
    if (slot.prop.play(-1e-6, 0, slot.at, this.context)) {
      slot.stage = 'done';
      slot.t = 0;
    }
    this.syncColliders(slot);
  }

  private setArmed(slot: Slot, armed: boolean): void {
    if (armed && slot.stage !== 'normal') return; // already armed: keep its progress
    slot.prop.reset();
    slot.watch.reset();
    slot.t = 0;
    slot.at = null;
    slot.stage = armed ? 'armed' : 'normal';
    this.syncColliders(slot);
  }

  private syncColliders(slot: Slot): void {
    if (slot.colliders.length === 0) return;
    slot.prop.root.updateMatrixWorld(true);
    for (const { solid, collider } of slot.colliders) {
      let shown = solid.node.visible;
      for (let p = solid.node.parent; p && shown; p = p.parent) shown = p.visible;
      collider.setEnabled(shown);
      solid.node.getWorldPosition(pos);
      solid.node.getWorldQuaternion(quat);
      const up = new Vector3(0, solid.lift, 0).applyQuaternion(quat);
      collider.setTranslation({ x: pos.x + up.x, y: pos.y + up.y, z: pos.z + up.z });
      collider.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w });
    }
  }
}
