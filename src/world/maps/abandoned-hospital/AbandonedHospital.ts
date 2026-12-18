import { Group } from 'three';
import type { PhysicsWorld } from '../../../physics/PhysicsWorld';
import type { GameMap } from '../../GameMap';
import { areaNameAtPlan, PLAYER_SPAWN_PLAN } from './HospitalLayout';
import { HospitalBlockout } from './HospitalBlockout';

/** Player spawn in world metres (P1, south-east corner of Main Lobby, facing north). */
const SPAWN = { x: PLAYER_SPAWN_PLAN.x, y: 0, z: -PLAYER_SPAWN_PLAN.y } as const;

/** MAP_002 — Abandoned Hospital. Blockout of the approved floor plan. */
export class AbandonedHospital implements GameMap {
  readonly id = 'MAP_002';
  readonly name = 'Abandoned Hospital';
  readonly root = new Group();
  readonly spawn = SPAWN;
  readonly atmosphere = { background: 0x060809, fogColor: 0x0b0e10, fogDensity: 0.02 };

  private readonly blockout: HospitalBlockout;

  constructor(physics: PhysicsWorld) {
    this.root.name = this.id;
    this.blockout = new HospitalBlockout(physics);
    this.root.add(this.blockout.root);
  }

  /** Room or corridor name at a world position (world z = -plan y). */
  areaNameAt(x: number, z: number): string | null {
    return areaNameAtPlan(x, -z);
  }

  dispose(): void {
    this.blockout.dispose();
    this.root.removeFromParent();
  }
}
