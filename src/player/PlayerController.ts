import { Vector3 } from 'three';
import type { Object3D } from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { InputManager } from '../input/InputManager';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { DEFAULT_PLAYER_CONFIG } from './PlayerConfig';
import type { PlayerConfig } from './PlayerConfig';
import { PlayerModel } from './PlayerModel';
import { PlayerMovement } from './PlayerMovement';

/**
 * PlayerController — connects input, movement and the visual model.
 * Movement is relative to the camera yaw and normalised so diagonal movement
 * is not faster. The model is interpolated between fixed physics steps.
 */
export class PlayerController {
  readonly model: PlayerModel;
  /** Interpolated feet position for rendering and camera follow. */
  readonly renderPosition = new Vector3();

  private readonly movement: PlayerMovement;
  private readonly config: PlayerConfig;
  private facingYaw = 0;
  private targetYaw = 0;

  constructor(
    physics: PhysicsWorld,
    spawn: Vector3,
    config: PlayerConfig = DEFAULT_PLAYER_CONFIG,
  ) {
    this.config = config;
    this.model = new PlayerModel(config);
    this.movement = new PlayerMovement(physics, config, spawn);
    this.renderPosition.copy(spawn);
    this.syncModel();
  }

  get object(): Object3D {
    return this.model.object;
  }

  get collider(): RAPIER.Collider {
    return this.movement.collider;
  }

  /** Feet position at the latest physics step (not interpolated). */
  get position(): Vector3 {
    return this.movement.position;
  }

  /** Horizontal speed (m/s) at the latest physics step. */
  get horizontalSpeed(): number {
    return Math.hypot(this.movement.velocity.x, this.movement.velocity.z);
  }

  get isGrounded(): boolean {
    return this.movement.isGrounded;
  }

  /** Run once per fixed physics step, before the physics world steps. */
  fixedUpdate(dt: number, input: InputManager, cameraYaw: number): void {
    const axes = input.moveAxes();
    // Camera forward is (-sin yaw, -cos yaw); camera right is (cos yaw, -sin yaw).
    const sin = Math.sin(cameraYaw);
    const cos = Math.cos(cameraYaw);
    let dirX = -sin * axes.forward + cos * axes.right;
    let dirZ = -cos * axes.forward - sin * axes.right;
    const length = Math.hypot(dirX, dirZ);
    if (length > 1) {
      dirX /= length;
      dirZ /= length;
    }

    if (dirX !== 0 || dirZ !== 0) {
      this.targetYaw = Math.atan2(-dirX, -dirZ);
    }
    this.movement.fixedUpdate(dt, dirX, dirZ, input.isDown('sprint'));
    this.facingYaw = turnToward(this.facingYaw, this.targetYaw, this.config.turnRate * dt);
  }

  /** Update the rendered transform; alpha is the physics interpolation factor. */
  interpolate(alpha: number): void {
    const a = Math.min(Math.max(alpha, 0), 1);
    this.renderPosition.lerpVectors(this.movement.previousPosition, this.movement.position, a);
    this.syncModel();
  }

  /** Advance the character animation once per rendered frame. */
  animate(dt: number): void {
    this.model.update(dt, this.horizontalSpeed);
  }

  /** Move the player instantly and face `facingYaw` (radians). */
  teleport(x: number, y: number, z: number, facingYaw = 0): void {
    this.movement.teleport(x, y, z);
    this.renderPosition.set(x, y, z);
    this.facingYaw = facingYaw;
    this.targetYaw = facingYaw;
    this.syncModel();
  }

  dispose(): void {
    this.movement.dispose();
  }

  private syncModel(): void {
    this.model.setTransform(
      this.renderPosition.x,
      this.renderPosition.y,
      this.renderPosition.z,
      this.facingYaw,
    );
  }
}

/** Rotate `current` toward `target` along the shortest arc by a fraction. */
function turnToward(current: number, target: number, fraction: number): number {
  const twoPi = Math.PI * 2;
  let diff = (target - current) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  if (diff < -Math.PI) diff += twoPi;
  return current + diff * Math.min(fraction, 1);
}
