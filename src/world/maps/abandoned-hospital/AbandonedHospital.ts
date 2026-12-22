import { Group } from 'three';
import type { PhysicsWorld } from '../../../physics/PhysicsWorld';
import type { GameMap } from '../../GameMap';
import { GhostPresence } from './GhostPresence';
import { HospitalBlockout } from './HospitalBlockout';
import { HospitalDoors } from './HospitalDoors';
import { isSpaceOpen, LOCKABLE_ROOMS } from './HospitalAccess';
import type { OpenRooms } from './HospitalAccess';
import { HospitalElevator } from './HospitalElevator';
import { HospitalLocks } from './HospitalLocks';
import { HospitalShadows } from './HospitalShadows';
import { HospitalEvents } from './events/HospitalEvents';
import { HospitalLighting } from './HospitalLighting';
import { areaNameAtPlan, PLAYER_SPAWN_PLAN } from './HospitalLayout';

/** Player spawn in world metres (P1, south-east corner of Main Lobby, facing north). */
const SPAWN = { x: PLAYER_SPAWN_PLAN.x, y: 0, z: -PLAYER_SPAWN_PLAN.y } as const;

/** Plan position (x east, y north) of the player, supplied by the application. */
export type PlanPosition = () => { x: number; y: number };

/** MAP_002 — Abandoned Hospital: architecture, props and lighting. */
export class AbandonedHospital implements GameMap {
  readonly id = 'MAP_002';
  readonly name = 'Abandoned Hospital';
  readonly root = new Group();
  readonly spawn = SPAWN;
  readonly atmosphere = { background: 0x050708, fogColor: 0x0a0d0f, fogDensity: 0.022 };
  readonly blockout: HospitalBlockout;
  readonly lighting: HospitalLighting;
  readonly elevator: HospitalElevator;
  readonly doors: HospitalDoors;
  readonly locks: HospitalLocks;
  /** The anomaly events (each one an anomaly target). */
  readonly events: HospitalEvents;
  readonly shadows: HospitalShadows;
  /** The ghost that haunts this round, when a ghost is the anomaly. */
  readonly ghostPresence = new GhostPresence();
  /** Props that anomalies may change. */
  get targets() {
    return this.blockout.targets;
  }

  private playerPlan: PlanPosition = () => ({ x: PLAYER_SPAWN_PLAN.x, y: PLAYER_SPAWN_PLAN.y });
  private lastElapsed = 0;
  private open: OpenRooms = new Set(LOCKABLE_ROOMS);

  constructor(physics: PhysicsWorld) {
    this.root.name = this.id;
    const showMarkers = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('markers') === '1';
    this.blockout = new HospitalBlockout(physics, showMarkers);
    this.lighting = new HospitalLighting(this.blockout.materials);
    this.elevator = new HospitalElevator(physics);
    this.doors = new HospitalDoors(this.blockout.materials.doorLeaf);
    this.locks = new HospitalLocks(physics, this.blockout.materials.doorLeaf, this.blockout.materials.wood);
    this.shadows = new HospitalShadows();
    this.events = new HospitalEvents(this.blockout.materials, physics, this.blockout.models);
    this.events.registerTargets(this.blockout.targets);
    this.ghostPresence.registerTargets(this.blockout.targets);
    this.root.add(this.blockout.root, this.lighting.root, this.elevator.root, this.doors.root, this.locks.root, this.shadows.root, this.events.root);
  }

  /** Tell the map where the player is, so the light pool can follow. */
  bindPlayer(position: PlanPosition): void {
    this.playerPlan = position;
  }

  /** The rooms that are open in this round; the others are boarded up (HospitalAccess decides which). */
  get openRooms(): OpenRooms {
    return this.open;
  }

  setOpenRooms(open: OpenRooms): void {
    this.open = open;
    this.locks.setOpenRooms(open);
    this.doors.hideWhere((door) => this.locks.isLocked(door));
    this.lighting.setLeaks((spaceId) => isSpaceOpen(open, spaceId));
  }

  /** Room or corridor name at a world position (world z = -plan y). */
  areaNameAt(x: number, z: number): string | null {
    return areaNameAtPlan(x, -z);
  }

  setBrightness(boost: number): void {
    this.lighting.setBrightness(boost);
  }

  update(elapsedSeconds: number): void {
    const dt = Math.min(0.1, Math.max(0, elapsedSeconds - this.lastElapsed));
    this.lastElapsed = elapsedSeconds;
    this.lighting.update(dt, elapsedSeconds, this.playerPlan());
    this.elevator.update(dt);
    this.doors.update(dt);
    this.shadows.update(dt);
  }

  dispose(): void {
    this.shadows.dispose();
    this.events.dispose();
    this.locks.dispose();
    this.doors.dispose();
    this.elevator.dispose();
    this.lighting.dispose();
    this.blockout.dispose();
    this.root.removeFromParent();
  }
}
