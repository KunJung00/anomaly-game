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
  /** Sideways shift of the camera past the player's right shoulder (m); 0 keeps the player in the centre of the view. */
  shoulderOffset: number;
  /** The player's model is hidden while the camera is closer to the pivot than this (m); 0 never hides it. */
  hideModelDistance: number;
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
  shoulderOffset: 0,
  hideModelDistance: 0,
};

/** MAP_002: over the right shoulder, so the player does not cover what they look at (LEVEL_DESIGN_MAP_002.md section 1). */
export const SHOULDER_CAMERA_CONFIG: CameraConfig = {
  ...DEFAULT_CAMERA_CONFIG,
  shoulderOffset: 0.8,
  hideModelDistance: 1,
  // The model is hidden this close, so the camera can stay in front of a wall right behind the player.
  minDistance: 0.1,
};

/** Radius of the ball swept through the world for the shoulder camera (m); it covers the camera's near plane. */
const SWEEP_RADIUS = 0.2;
/** Gap left between that ball and a surface (m), so the next sweep does not start in contact. */
const SWEEP_GAP = 0.03;
/** Once hidden, the model comes back only this much further out (m), so it does not blink at the limit. */
const HIDE_HYSTERESIS = 0.15;
/** Closer than this (m) the sideways shift shrinks with the distance, so the view in tight places stays centred. */
const FULL_OFFSET_DISTANCE = 2;
const NO_ROTATION = { x: 0, y: 0, z: 0, w: 1 };

/**
 * CameraController — third-person orbit camera.
 *
 * Mouse look changes yaw/pitch. The camera follows a smoothed pivot above the
 * player and is pulled in by a Rapier ray cast so it never passes through
 * walls or floors. With a shoulder offset the camera then moves sideways as
 * well, as far as the walls allow, and looks straight ahead past the player.
 * Forward direction on the ground is (-sin yaw, -cos yaw).
 */
export class CameraController {
  yaw = 0;
  /** Multiplier from the settings menu on top of the configured sensitivity. */
  sensitivityScale = 1;
  pitch: number;
  /** Actual camera distance after collision handling (for debugging/tests). */
  currentDistance: number;
  /** Actual sideways shift after collision handling (for debugging/tests). */
  currentSide: number;
  /** The camera is so close that the player's model would fill the view; the caller hides it. */
  modelHidden = false;

  private readonly camera: PerspectiveCamera;
  private readonly physics: PhysicsWorld;
  private readonly config: CameraConfig;
  private readonly pivot = new Vector3();
  private readonly back = new Vector3();
  private readonly right = new Vector3();
  /** Where the camera looks: the pivot, shifted sideways as far as the camera is. */
  private readonly lookTarget = new Vector3();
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
    this.currentSide = config.shoulderOffset;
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

    const shoulder = config.shoulderOffset > 0;
    const allowed = shoulder
      ? Math.max(this.sweep(this.pivot, this.back, config.distance, exclude), config.minDistance)
      : this.allowedDistance(exclude);
    this.currentDistance = this.approach(this.currentDistance, allowed, delta);
    this.camera.position.copy(this.pivot).addScaledVector(this.back, this.currentDistance);
    this.lookTarget.copy(this.pivot);

    if (shoulder) {
      // Sideways last: beside a wall only the offset shrinks, never the distance.
      this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const wanted = config.shoulderOffset * Math.min(1, this.currentDistance / FULL_OFFSET_DISTANCE);
      this.currentSide = this.approach(this.currentSide, this.sweep(this.camera.position, this.right, wanted, exclude), delta);
      this.camera.position.addScaledVector(this.right, this.currentSide);
      this.lookTarget.addScaledVector(this.right, this.currentSide);
    }
    this.camera.lookAt(this.lookTarget);

    const limit = config.hideModelDistance + (this.modelHidden ? HIDE_HYSTERESIS : 0);
    this.modelHidden = config.hideModelDistance > 0 && this.camera.position.distanceTo(this.pivot) < limit;
  }

  /** Snap in, so geometry is never visible; ease back out. */
  private approach(current: number, allowed: number, delta: number): number {
    if (allowed < current) return allowed;
    return current + (allowed - current) * (1 - Math.exp(-this.config.recoverSharpness * delta));
  }

  /** How far a small ball can move from `from` along the unit vector `direction`, up to `distance`. */
  private sweep(from: Vector3, direction: Vector3, distance: number, exclude: RAPIER.Collider): number {
    const ball = new this.physics.rapier.Ball(SWEEP_RADIUS);
    const hit = this.physics.world.castShape(from, NO_ROTATION, direction, ball, 0, distance, true, undefined, undefined, exclude);
    return hit === null ? distance : clamp(hit.time_of_impact - SWEEP_GAP, 0, distance);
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
