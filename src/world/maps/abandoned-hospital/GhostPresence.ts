import { Group } from 'three';
import type { GhostId } from '../../../hospital/ghosts/GhostCatalog';
import { GHOST_TARGETS } from './HospitalAnomalies';
import type { HospitalTargets } from './HospitalTargets';

/**
 * GhostPresence — which ghost, if any, haunts this round. Each ghost is an anomaly target like an event: the anomaly
 * system arms it and restores it, and the ghost director asks here who may appear. Nothing in the scene changes.
 */
export class GhostPresence {
  private ghost: GhostId | null = null;

  /** The ghost of this round, or null: then no ghost appears at all. */
  get current(): GhostId | null {
    return this.ghost;
  }

  registerTargets(targets: HospitalTargets): void {
    for (const [targetId, ghostId] of GHOST_TARGETS) {
      targets.register({
        id: targetId,
        object: new Group(),
        collider: null,
        home: { x: 0, y: 0, z: 0, yaw: 0 },
        extra: false,
        event: {
          isArmed: () => this.ghost === ghostId,
          setArmed: (armed) => {
            if (armed) this.ghost = ghostId;
            else if (this.ghost === ghostId) this.ghost = null;
          },
        },
      });
    }
  }
}
