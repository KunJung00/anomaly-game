import { Color, FogExp2, Object3D, Scene } from 'three';

/**
 * SceneManager — owns the THREE.Scene and the add/remove lifecycle of
 * scene content. Map-specific content is supplied by the world layer.
 */
export class SceneManager {
  readonly scene = new Scene();

  constructor(backgroundColor = 0x050606) {
    this.scene.background = new Color(backgroundColor);
  }

  /** Apply background colour and exponential fog (null fog density clears it). */
  setAtmosphere(atmosphere: { background: number; fogColor: number; fogDensity: number }): void {
    this.scene.background = new Color(atmosphere.background);
    this.scene.fog = atmosphere.fogDensity > 0 ? new FogExp2(atmosphere.fogColor, atmosphere.fogDensity) : null;
  }

  add(object: Object3D): void {
    this.scene.add(object);
  }

  remove(object: Object3D): void {
    this.scene.remove(object);
  }

  dispose(): void {
    this.scene.clear();
  }
}
