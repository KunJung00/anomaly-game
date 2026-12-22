import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { CameraController, DEFAULT_CAMERA_CONFIG, SHOULDER_CAMERA_CONFIG } from '../../src/engine/CameraController';
import type { CameraConfig } from '../../src/engine/CameraController';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';

const FAR_AWAY = 100;

/** A camera looking north (-Z) at a player in the origin, with walls (their near faces) to the right and behind. */
async function setup(config: CameraConfig, wallRight = FAR_AWAY, wallBehind = FAR_AWAY) {
  const physics = await PhysicsWorld.create();
  const R = physics.rapier;
  const player = physics.world.createCollider(R.ColliderDesc.capsule(0.55, 0.35).setTranslation(0, 0.9, 0));
  physics.world.createCollider(R.ColliderDesc.cuboid(0.15, 5, 50).setTranslation(wallRight + 0.15, 0, 0));
  physics.world.createCollider(R.ColliderDesc.cuboid(50, 5, 0.15).setTranslation(0, 0, wallBehind + 0.15));
  physics.syncQueries();
  const camera = new PerspectiveCamera(65, 16 / 9, 0.1, 200);
  const controller = new CameraController(camera, physics, config);
  controller.update(0, new Vector3(), player);
  camera.updateMatrixWorld();
  return { camera, controller };
}

describe('CameraController', () => {
  it('keeps the player in the centre with the default configuration', async () => {
    const { camera, controller } = await setup(DEFAULT_CAMERA_CONFIG);
    const p = new Vector3(0, 1.2, 0).project(camera);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(0);
    expect(controller.modelHidden).toBe(false);
  });

  it('moves the player to the left of the centre with the shoulder configuration', async () => {
    const { camera } = await setup(SHOULDER_CAMERA_CONFIG);
    // Even the player's right side (0.35 m) stays left of the centre of the view.
    expect(new Vector3(0.35, 1.2, 0).project(camera).x).toBeLessThan(0);
    const look = camera.getWorldDirection(new Vector3());
    expect(look.x).toBeCloseTo(0);
    expect(look.z).toBeLessThan(0);
  });

  it('keeps the full offset in the middle of a 2.5 m corridor and never reaches the wall beside it', async () => {
    const middle = await setup(SHOULDER_CAMERA_CONFIG, 1.25);
    expect(middle.controller.currentSide).toBeCloseTo(0.8);
    const beside = await setup(SHOULDER_CAMERA_CONFIG, 0.4);
    expect(beside.controller.currentSide).toBeGreaterThan(0);
    expect(beside.camera.position.x).toBeLessThanOrEqual(0.4 - 0.19);
    // The wall only takes away the offset, not the distance.
    expect(beside.controller.currentDistance).toBeCloseTo(4);
  });

  it('stops before a wall behind, and hides the model only when the camera is close', async () => {
    const far = await setup(SHOULDER_CAMERA_CONFIG, FAR_AWAY, 2.5);
    expect(far.camera.position.z).toBeLessThan(2.5 - 0.19);
    expect(far.controller.modelHidden).toBe(false);
    const near = await setup(SHOULDER_CAMERA_CONFIG, FAR_AWAY, 0.8);
    expect(near.camera.position.z).toBeLessThan(0.8 - 0.19);
    expect(near.controller.modelHidden).toBe(true);
    // The player's back against the wall (capsule radius 0.35).
    const against = await setup(SHOULDER_CAMERA_CONFIG, FAR_AWAY, 0.36);
    expect(against.camera.position.z).toBeLessThan(0.36 - 0.15);
  });
});
