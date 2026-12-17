import { AmbientLight, DirectionalLight, HemisphereLight } from 'three';
import type { Object3D } from 'three';

/**
 * Neutral, even lighting for greybox review (one shadow-casting light).
 * Replaced by the per-area atmospheric lighting in Phase 3.
 *
 * @param centerX,centerZ centre of the area to cover with shadows
 * @param extent half-size of the shadowed square (metres)
 */
export function createGreyboxLights(centerX: number, centerZ: number, extent: number): Object3D[] {
  const ambient = new AmbientLight(0x707880, 0.5);
  const hemisphere = new HemisphereLight(0xb8c4c0, 0x20221f, 0.8);
  const sun = new DirectionalLight(0xfff2dd, 2.2);
  sun.position.set(centerX + 14, 24, centerZ + 10);
  sun.target.position.set(centerX, 0, centerZ);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -extent;
  sun.shadow.camera.right = extent;
  sun.shadow.camera.top = extent;
  sun.shadow.camera.bottom = -extent;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 80;
  sun.shadow.bias = -0.0005;
  return [ambient, hemisphere, sun, sun.target];
}
