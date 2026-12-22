import { Group } from 'three';
import type { PhysicsWorld } from '../../../physics/PhysicsWorld';
import type { GameMap } from '../../GameMap';
import { StationBuilder } from './StationBuilder';
import { areaAt, SPAWN } from './StationLayout';
import { StationLighting, STATION_ATMOSPHERE } from './StationLighting';
import { StationMaterials } from './StationMaterials';
import { StationProps } from './StationProps';

/** MAP_001 — Abandoned Underground Station. */
export class AbandonedStation implements GameMap {
  readonly id = 'MAP_001';
  readonly name = 'Abandoned Underground Station';
  readonly root = new Group();
  readonly spawn = SPAWN;
  readonly atmosphere = STATION_ATMOSPHERE;
  readonly lighting: StationLighting;
  readonly builder: StationBuilder;
  readonly props: StationProps;

  private readonly materials: StationMaterials;

  constructor(physics: PhysicsWorld) {
    this.root.name = this.id;
    this.materials = new StationMaterials();
    this.builder = new StationBuilder(physics, this.materials);
    this.props = new StationProps(physics);
    this.lighting = new StationLighting();
    this.root.add(this.builder.root, this.props.root, this.lighting.root);
  }

  areaNameAt(x: number, z: number): string | null {
    return areaAt(x, z)?.name ?? null;
  }

  /** Paint the text on signs, screens and posters again in the current language. */
  refreshLanguage(): void {
    this.props.refreshFaceTextures();
  }

  setBrightness(boost: number): void {
    this.lighting.setBrightness(boost);
  }

  update(elapsedSeconds: number): void {
    this.lighting.update(elapsedSeconds);
  }

  dispose(): void {
    this.lighting.dispose();
    this.props.dispose();
    this.builder.dispose();
    this.materials.dispose();
    this.root.removeFromParent();
  }
}
