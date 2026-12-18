/**
 * FlashlightState — the flashlight's malfunction logic, with no three.js so it can be tested and reused.
 *
 * Approved behaviour (LEVEL_DESIGN_MAP_002.md section 7): the flashlight is always on, has unlimited battery, and
 * rarely malfunctions. A malfunction starts from a random event, from a ghost being close (hybrid trigger) or from a
 * script. The light then flickers out and stays off until the player presses the recovery button ONCE. There is
 * no countdown and no automatic recovery. Recovery plays a quick tap: one or two taps, a short flicker, then on.
 */

export type FlashlightPhase = 'on' | 'flickering' | 'off' | 'recovering';
export type MalfunctionSource = 'random' | 'proximity' | 'scripted';

export interface FlashlightConfig {
  /** Average seconds between random malfunctions (rare). */
  randomMeanSeconds: number;
  /** After a recovery, no new malfunction for this many seconds. */
  quietSeconds: number;
  /** A ghost closer than this (metres) can make the light fail. */
  proximityRange: number;
  /** Chance per second of a proximity malfunction while a ghost is in range. */
  proximityChancePerSecond: number;
  flickerSeconds: number;
  recoverSeconds: number;
}

export const DEFAULT_FLASHLIGHT_CONFIG: FlashlightConfig = {
  randomMeanSeconds: 300,
  quietSeconds: 60,
  proximityRange: 9,
  proximityChancePerSecond: 0.06,
  flickerSeconds: 0.9,
  recoverSeconds: 1.0,
};

/** Seconds into the recovery at which the free hand taps the flashlight. */
export const TAP_TIMES: readonly [number, number] = [0.3, 0.6];

export class FlashlightState {
  private readonly config: FlashlightConfig;
  private readonly rng: () => number;
  private current: FlashlightPhase = 'on';
  private phaseTime = 0;
  private quiet: number;
  private lastSource: MalfunctionSource | null = null;
  /** Called when a malfunction begins (for sound). */
  onMalfunction: ((source: MalfunctionSource) => void) | null = null;

  constructor(config: FlashlightConfig = DEFAULT_FLASHLIGHT_CONFIG, rng: () => number = Math.random) {
    this.config = config;
    this.rng = rng;
    this.quiet = config.quietSeconds;
  }

  get phase(): FlashlightPhase {
    return this.current;
  }

  get source(): MalfunctionSource | null {
    return this.lastSource;
  }

  /** True while the player must press the recovery button. */
  get needsRecovery(): boolean {
    return this.current === 'off';
  }

  /** 0 to 1 progress of the recovery tap animation (0 when not recovering). */
  get recoverProgress(): number {
    return this.current === 'recovering' ? Math.min(1, this.phaseTime / this.config.recoverSeconds) : 0;
  }

  /** Light level 0 to 1 for the beam right now. */
  get level(): number {
    switch (this.current) {
      case 'on':
        return 1;
      case 'off':
        return 0;
      case 'flickering': {
        const fade = 1 - (this.phaseTime / this.config.flickerSeconds) * 0.6;
        return Math.sin(this.phaseTime * 42) > -0.25 ? Math.max(0.15, fade) : 0.05;
      }
      case 'recovering': {
        const t = this.phaseTime;
        if (t < TAP_TIMES[0]) return 0;
        if (t < TAP_TIMES[0] + 0.1) return 0.5;
        if (t < TAP_TIMES[1]) return 0.05;
        if (t < TAP_TIMES[1] + 0.1) return 0.8;
        if (t < TAP_TIMES[1] + 0.2) return 0.3;
        return 1;
      }
    }
  }

  /**
   * Advance the state. `ghostDistance` is the distance in metres to the nearest ghost, or null when no ghost is
   * present. Malfunctions only start while the light is on.
   */
  update(dt: number, ghostDistance: number | null): void {
    this.phaseTime += dt;
    switch (this.current) {
      case 'on': {
        this.quiet += dt;
        if (this.quiet < this.config.quietSeconds) break;
        if (this.rng() < 1 - Math.exp(-dt / this.config.randomMeanSeconds)) {
          this.start('random');
        } else if (ghostDistance !== null && ghostDistance < this.config.proximityRange && this.rng() < this.config.proximityChancePerSecond * dt) {
          this.start('proximity');
        }
        break;
      }
      case 'flickering':
        if (this.phaseTime >= this.config.flickerSeconds) this.enter('off');
        break;
      case 'off':
        break; // never recovers by itself
      case 'recovering':
        if (this.phaseTime >= this.config.recoverSeconds) {
          this.enter('on');
          this.quiet = 0;
        }
        break;
    }
  }

  /** A scripted malfunction (ghost event or designed scene). Ignored unless the light is on. */
  triggerScripted(): boolean {
    if (this.current !== 'on') return false;
    this.start('scripted');
    return true;
  }

  /** The single recovery press. Returns true if it started the recovery. */
  pressRecover(): boolean {
    if (this.current !== 'off') return false;
    this.enter('recovering');
    return true;
  }

  private start(source: MalfunctionSource): void {
    this.lastSource = source;
    this.enter('flickering');
    this.onMalfunction?.(source);
  }

  private enter(phase: FlashlightPhase): void {
    this.current = phase;
    this.phaseTime = 0;
  }
}
