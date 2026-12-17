import type { Collider } from '@dimforge/rapier3d-compat';
import type { Mesh, Object3D } from 'three';
import type { AreaId } from '../maps/abandoned-station/StationLayout';
import type { PropTypeId } from './PropTypes';

/** Where a prop started; used to restore the normal state. */
export interface PropHome {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/**
 * One registered prop. Anomaly targets are always found through `targetId`,
 * never by scene-object name.
 */
export interface PropRecord {
  targetId: string;
  assetId: string;
  type: PropTypeId;
  area: AreaId;
  /** Individual scene object, or null when the prop was merged into decor. */
  object: Object3D | null;
  /** Face meshes (sign/clock/poster/screen) so content can be swapped later. */
  faces: Mesh[];
  collider: Collider | null;
  home: PropHome;
  anomalyTags: readonly string[];
  targetable: boolean;
}

/** PropRegistry — stable-ID lookup for every placed prop. */
export class PropRegistry {
  private readonly records = new Map<string, PropRecord>();

  register(record: PropRecord): void {
    if (this.records.has(record.targetId)) {
      throw new Error(`Duplicate target ID: ${record.targetId}`);
    }
    this.records.set(record.targetId, record);
  }

  get(targetId: string): PropRecord | undefined {
    return this.records.get(targetId);
  }

  has(targetId: string): boolean {
    return this.records.has(targetId);
  }

  get size(): number {
    return this.records.size;
  }

  all(): IterableIterator<PropRecord> {
    return this.records.values();
  }

  byArea(area: AreaId): PropRecord[] {
    return [...this.records.values()].filter((r) => r.area === area);
  }

  /** Show/hide a prop and enable/disable its collider (individual props only). */
  setActive(targetId: string, active: boolean): boolean {
    const record = this.records.get(targetId);
    if (!record || !record.object) {
      return false;
    }
    record.object.visible = active;
    record.collider?.setEnabled(active);
    return true;
  }
}
