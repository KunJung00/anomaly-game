import { Vector3 } from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { PlayerConfig } from './PlayerConfig';

/**
 * Vertical velocity while grounded. Zero: the controller's snap-to-ground keeps
 * contact, and any extra downward push cancels out stair climbing (verified).
 */
const GROUNDED_PUSH = 0;
const MAX_FALL_SPEED = 40;

/**
 * PlayerMovement — kinematic character movement driven by the Rapier
 * KinematicCharacterController. No dynamic rigid body is used, so movement is
 * fully controlled (walls, floors and steps are resolved by the controller).
 *
 * `position` is the point between the player's feet. Call `fixedUpdate`
 * once per physics step, before the world step.
 */
export class PlayerMovement {
  readonly position = new Vector3();
  readonly previousPosition = new Vector3();
  readonly velocity = new Vector3();
  readonly collider: RAPIER.Collider;

  private readonly config: PlayerConfig;
  private readonly body: RAPIER.RigidBody;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly world: RAPIER.World;
  private readonly centerOffset: number;
  private grounded = false;

  constructor(physics: PhysicsWorld, config: PlayerConfig, spawn: Vector3) {
    const R = physics.rapier;
    this.config = config;
    this.world = physics.world;
    this.centerOffset = config.height / 2;

    this.position.copy(spawn);
    this.previousPosition.copy(spawn);

    this.body = this.world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(
        spawn.x,
        spawn.y + this.centerOffset,
        spawn.z,
      ),
    );
    const halfCylinder = (config.height - 2 * config.radius) / 2;
    this.collider = this.world.createCollider(
      R.ColliderDesc.capsule(halfCylinder, config.radius),
      this.body,
    );

    this.controller = this.world.createCharacterController(0.01);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.setSlideEnabled(true);
    this.controller.setMaxSlopeClimbAngle((config.maxSlopeDegrees * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((60 * Math.PI) / 180);
    this.controller.enableAutostep(config.maxStepHeight, 0.1, false);
    this.controller.enableSnapToGround(0.3);
  }

  get isGrounded(): boolean {
    return this.grounded;
  }

  /**
   * @param dt fixed step in seconds
   * @param dirX world-space desired direction X (length 0..1)
   * @param dirZ world-space desired direction Z (length 0..1)
   * @param sprint whether sprint speed applies
   */
  fixedUpdate(dt: number, dirX: number, dirZ: number, sprint: boolean): void {
    this.previousPosition.copy(this.position);

    const speed = sprint ? this.config.sprintSpeed : this.config.walkSpeed;
    const hasInput = dirX !== 0 || dirZ !== 0;
    const rate = hasInput ? this.config.acceleration : this.config.deceleration;

    // Move horizontal velocity toward the target at a limited rate.
    const diffX = dirX * speed - this.velocity.x;
    const diffZ = dirZ * speed - this.velocity.z;
    const diffLength = Math.hypot(diffX, diffZ);
    const maxChange = rate * dt;
    if (diffLength <= maxChange || diffLength === 0) {
      this.velocity.x += diffX;
      this.velocity.z += diffZ;
    } else {
      const scale = maxChange / diffLength;
      this.velocity.x += diffX * scale;
      this.velocity.z += diffZ * scale;
    }

    if (this.grounded) {
      this.velocity.y = GROUNDED_PUSH;
    } else {
      this.velocity.y = Math.max(this.velocity.y - this.config.gravity * dt, -MAX_FALL_SPEED);
    }

    this.controller.computeColliderMovement(this.collider, {
      x: this.velocity.x * dt,
      y: this.velocity.y * dt,
      z: this.velocity.z * dt,
    });
    const movement = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();

    // Use the movement actually achieved so walls absorb velocity.
    this.velocity.x = movement.x / dt;
    this.velocity.z = movement.z / dt;

    const current = this.body.translation();
    const next = { x: current.x + movement.x, y: current.y + movement.y, z: current.z + movement.z };
    this.body.setNextKinematicTranslation(next);
    this.position.set(next.x, next.y - this.centerOffset, next.z);
  }

  /** Move instantly to a new position (new round); clears velocity. */
  teleport(x: number, y: number, z: number): void {
    this.velocity.set(0, 0, 0);
    this.grounded = false;
    this.position.set(x, y, z);
    this.previousPosition.set(x, y, z);
    const target = { x, y: y + this.centerOffset, z };
    this.body.setTranslation(target, true);
    this.body.setNextKinematicTranslation(target);
  }

  dispose(): void {
    this.world.removeCharacterController(this.controller);
    this.world.removeCollider(this.collider, false);
    this.world.removeRigidBody(this.body);
  }
}
