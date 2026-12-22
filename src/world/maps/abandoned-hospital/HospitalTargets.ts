import type { Collider } from '@dimforge/rapier3d-compat';
import type { Object3D } from 'three';
import type { AnomalyTargets } from '../../../anomalies/AnomalyManager';
import type { PropStatePatch } from '../../props/PropState';
import { ARMED_VARIANT } from './events/HospitalEventDefs';

/** Where a target prop started; used to restore the normal state. */
export interface TargetHome {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export interface TargetRecord {
  readonly id: string;
  readonly object: Object3D;
  readonly collider: Collider | null;
  readonly home: TargetHome;
  /** Absent in the normal state: an anomaly adds it. */
  readonly extra: boolean;
  /** An anomaly event (see events/HospitalEvents) or a ghost (GhostPresence): variant 'event' arms it, 'default' restores it. */
  readonly event?: {
    isArmed(): boolean;
    setArmed(armed: boolean): void;
  };
}

const YAW_EPSILON = 1e-4;

/** Rapier quaternion for a rotation about the vertical axis. */
function yawQuaternion(yaw: number): { x: number; y: number; z: number; w: number } {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

/**
 * HospitalTargets — the props of MAP_002 that an anomaly may change, found by stable target id. It implements the
 * same AnomalyTargets contract as MAP_001's StationProps, so the existing AnomalyManager, AnomalySpawner and
 * RoundManager work on this map without changes. The normal state of a target is derived from its home, so
 * restoring never depends on remembering what an anomaly did.
 */
export class HospitalTargets implements AnomalyTargets {
  private readonly records = new Map<string, TargetRecord>();

  register(record: TargetRecord): void {
    if (this.records.has(record.id)) throw new Error(`Duplicate target ID: ${record.id}`);
    this.records.set(record.id, record);
    this.restoreNormal(record.id);
  }

  has(targetId: string): boolean {
    return this.records.has(targetId);
  }

  get size(): number {
    return this.records.size;
  }

  ids(): string[] {
    return [...this.records.keys()];
  }

  isExtra(targetId: string): boolean {
    return this.get(targetId).extra;
  }

  normalPatch(targetId: string): PropStatePatch {
    const r = this.get(targetId);
    return r.event ? { visible: true, yawOffset: 0, variant: 'default' } : { visible: !r.extra, yawOffset: 0 };
  }

  applyPatch(targetId: string, patch: PropStatePatch): void {
    const r = this.get(targetId);
    if (r.event) {
      // An event target: only its variant means something (the object itself never hides or turns as a whole).
      if (patch.variant !== undefined) r.event.setArmed(patch.variant === ARMED_VARIANT);
      return;
    }
    if (patch.visible !== undefined) {
      r.object.visible = patch.visible;
      r.collider?.setEnabled(patch.visible);
    }
    if (patch.yawOffset !== undefined) {
      const yaw = r.home.yaw + patch.yawOffset;
      r.object.rotation.y = yaw;
      r.collider?.setRotation(yawQuaternion(yaw));
    }
  }

  restoreNormal(targetId: string): void {
    this.applyPatch(targetId, this.normalPatch(targetId));
  }

  mismatches(targetId: string, patch: PropStatePatch): string[] {
    const r = this.get(targetId);
    const problems: string[] = [];
    if (r.event) {
      if (patch.variant !== undefined && r.event.isArmed() !== (patch.variant === ARMED_VARIANT)) {
        problems.push(`event is ${r.event.isArmed() ? 'armed' : 'not armed'}, expected variant ${patch.variant}`);
      }
      return problems;
    }
    if (patch.visible !== undefined && r.object.visible !== patch.visible) problems.push(`visible is ${r.object.visible}, expected ${patch.visible}`);
    if (patch.yawOffset !== undefined) {
      const actual = r.object.rotation.y - r.home.yaw;
      if (Math.abs(actual - patch.yawOffset) > YAW_EPSILON) problems.push(`yaw offset is ${actual}, expected ${patch.yawOffset}`);
    }
    return problems;
  }

  isNormal(targetId: string): boolean {
    return this.mismatches(targetId, this.normalPatch(targetId)).length === 0;
  }

  nonNormalTargets(): string[] {
    return this.ids().filter((id) => !this.isNormal(id));
  }

  positionOf(targetId: string): { x: number; y: number; z: number } {
    const { x, y, z } = this.get(targetId).home;
    return { x, y, z };
  }

  private get(targetId: string): TargetRecord {
    const r = this.records.get(targetId);
    if (!r) throw new Error(`Unknown target ID: ${targetId}`);
    return r;
  }
}
