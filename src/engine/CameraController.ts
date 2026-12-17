import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

export interface CameraConfig {
  /** Orbit distance behind the pivot in metres. */
  distance: number;
  /** Height of the look-at pivot above the player's feet (m). */
  pivotHeight: number;
  /** Mouse sensitivity in radians per pixel. */
  sensitivity: number;
  minPitch: number;
  maxPitch: number;
  initialPitch: number;
  /** Pivot follow smoothing (1/s); higher is snappier. */
  followSharpness: number;
  /** Rate at which the camera eases back out after a collision (1/s). */
  recoverSharpness: number;
  /** Gap kept between the camera and a hit surface (m). */
  collisionMargin: number;
  minDistance: number;
}

/**
 * Specification values: distance 4 m, height ~2 m (pivot 1.2 m + orbit at the
 * initial pitch), sensitivity 0.002. FOV 65 is set where the camera is created.
 */
export const DEFAULT_CAMERA_CONFIG: CameraConfig = {
  distance: 4,
  pivotHeight: 1.2,
  sensitivity: 0.002,
  minPitch: -0.35,
  maxPitch: 1.2,
  initialPitch: 0.2,
  followSharpness: 18,
  recoverSharpness: 8,
  collisionMargin: 0.25,
  minDistance: 0.4,
};

/**
 * CameraController — third-person orbit camera.
 *
 * Mouse look changes yaw/pitch. The camera follows a smoothed pivot above the
 * player and is pulled in by a Rapier ray cast so it never passes through
 * walls or floors. Forward direction on the ground is (-sin yaw, -cos yaw).
 */
export class CameraController {
  yaw = 0;
  /** Multiplier from the settings menu on top of the configured sensitivity. */
  sensitivityScale = 1;
  pitch: number;
  /** Actual camera distance after collision handling (for debugging/tests). */
  currentDistance: number;

  private readonly camera: PerspectiveCamera;
  private readonly physics: PhysicsWorld;
  private readonly config: CameraConfig;
  private readonly pivot = new Vector3();
  private readonly back = new Vector3();
  private initialised = false;

  constructor(
    camera: PerspectiveCamera,
    physics: PhysicsWorld,
    config: CameraConfig = DEFAULT_CAMERA_CONFIG,
  ) {
    this.camera = camera;
    this.physics = physics;
    this.config = config;
    this.pitch = config.initialPitch;
    this.currentDistance = config.distance;
  }

  get sensitivity(): number {
    return this.config.sensitivity;
  }

  /** Apply mouse movement in pixels. */
  look(deltaX: number, deltaY: number): void {
    const sensitivity = this.config.sensitivity * this.sensitivityScale;
    this.yaw -= deltaX * sensitivity;
    this.pitch = clamp(
      this.pitch + deltaY * sensitivity,
      this.config.minPitch,
      this.config.maxPitch,
    );
  }

  /**
   * @param delta frame time in seconds
   * @param target the player's (interpolated) feet position
   * @param exclude the player's collider, ignored by the collision ray
   */
  update(delta: number, target: Vector3, exclude: RAPIER.Collider): void {
    const { config } = this;
    const goalY = target.y + config.pivotHeight;
    if (!this.initialised) {
      this.pivot.set(target.x, goalY, target.z);
      this.initialised = true;
    } else {
      const t = 1 - Math.exp(-config.followSharpness * delta);
      this.pivot.x += (target.x - this.pivot.x) * t;
      this.pivot.y += (goalY - this.pivot.y) * t;
      this.pivot.z += (target.z - this.pivot.z) * t;
    }

    const cosPitch = Math.cos(this.pitch);
    this.back.set(
      Math.sin(this.yaw) * cosPitch,
      Math.sin(this.pitch),
      Math.cos(this.yaw) * cosPitch,
    );

    const allowed = this.allowedDistance(exclude);
    if (allowed < this.currentDistance) {
      this.currentDistance = allowed; // snap in so geometry is never visible
    } else {
      const t = 1 - Math.exp(-config.recoverSharpness * delta);
      this.currentDistance += (allowed - this.currentDistance) * t;
    }

    this.camera.position.copy(this.pivot).addScaledVector(this.back, this.currentDistance);
    this.camera.lookAt(this.pivot);
  }

  /** Free distance from the pivot toward the desired camera spot. */
  private allowedDistance(exclude: RAPIER.Collider): number {
    const { config } = this;
    const ray = new this.physics.rapier.Ray(
      { x: this.pivot.x, y: this.pivot.y, z: this.pivot.z },
      { x: this.back.x, y: this.back.y, z: this.back.z },
    );
    const hit = this.physics.world.castRay(
      ray,
      config.distance + config.collisionMargin,
      true,
      undefined,
      undefined,
      exclude,
    );
    if (hit === null) {
      return config.distance;
    }
    return clamp(hit.timeOfImpact - config.collisionMargin, config.minDistance, config.distance);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
