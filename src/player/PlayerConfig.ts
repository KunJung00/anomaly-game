/** Player tuning values (project specification, section 11). */
export interface PlayerConfig {
  /** Total capsule height in metres. */
  height: number;
  /** Capsule radius in metres. */
  radius: number;
  walkSpeed: number;
  sprintSpeed: number;
  /** Horizontal acceleration while input is held (m/s^2). */
  acceleration: number;
  /** Horizontal deceleration when no input is held (m/s^2). */
  deceleration: number;
  gravity: number;
  /** Highest step the character climbs automatically (m). */
  maxStepHeight: number;
  /** Maximum walkable slope in degrees. */
  maxSlopeDegrees: number;
  /** How quickly the model turns to face the movement direction (1/s). */
  turnRate: number;
}

export const DEFAULT_PLAYER_CONFIG: PlayerConfig = {
  height: 1.8,
  radius: 0.35,
  walkSpeed: 3,
  sprintSpeed: 5,
  acceleration: 12,
  deceleration: 16,
  gravity: 9.81,
  maxStepHeight: 0.35,
  maxSlopeDegrees: 50,
  turnRate: 12,
};
