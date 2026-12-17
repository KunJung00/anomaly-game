import RAPIER from '@dimforge/rapier3d-compat';

export type Rapier = typeof RAPIER;

export interface PhysicsWorldOptions {
  /** Fixed simulation step in seconds. */
  fixedStep?: number;
  /** Upper bound on steps per frame, to avoid a spiral of death. */
  maxSubSteps?: number;
  gravity?: { x: number; y: number; z: number };
}

const DEFAULT_FIXED_STEP = 1 / 60;
const DEFAULT_MAX_SUBSTEPS = 5;
const DEFAULT_GRAVITY = { x: 0, y: -9.81, z: 0 };

let rapierReady: Promise<void> | null = null;

/** Initialise the Rapier WASM module once; safe to call repeatedly. */
function initRapier(): Promise<void> {
  rapierReady ??= RAPIER.init();
  return rapierReady;
}

/**
 * PhysicsWorld — owns the Rapier world and advances it with a fixed
 * timestep accumulator. Contains no rendering or gameplay logic.
 * Create with `PhysicsWorld.create()` because Rapier init is asynchronous.
 */
export class PhysicsWorld {
  readonly rapier: Rapier = RAPIER;
  readonly world: RAPIER.World;
  readonly fixedStep: number;

  private readonly maxSubSteps: number;
  private accumulator = 0;

  private constructor(world: RAPIER.World, fixedStep: number, maxSubSteps: number) {
    this.world = world;
    this.fixedStep = fixedStep;
    this.maxSubSteps = maxSubSteps;
  }

  static async create(options: PhysicsWorldOptions = {}): Promise<PhysicsWorld> {
    await initRapier();
    const fixedStep = options.fixedStep ?? DEFAULT_FIXED_STEP;
    const world = new RAPIER.World(options.gravity ?? DEFAULT_GRAVITY);
    world.timestep = fixedStep;
    return new PhysicsWorld(world, fixedStep, options.maxSubSteps ?? DEFAULT_MAX_SUBSTEPS);
  }

  /**
   * Run one world step so that the query pipeline (ray casts, character
   * controller) knows about colliders created since the last step.
   */
  syncQueries(): void {
    this.world.step();
  }

  /**
   * Advance the simulation by `delta` real seconds using fixed steps.
   * `onFixedStep(fixedStep)` runs before each world step (use it for
   * kinematic movement). Returns the number of physics steps performed.
   */
  step(delta: number, onFixedStep?: (fixedStep: number) => void): number {
    this.accumulator += delta;
    let steps = 0;
    while (this.accumulator >= this.fixedStep && steps < this.maxSubSteps) {
      onFixedStep?.(this.fixedStep);
      this.world.step();
      this.accumulator -= this.fixedStep;
      steps += 1;
    }
    if (steps === this.maxSubSteps) {
      // Drop the backlog rather than trying to catch up.
      this.accumulator = 0;
    }
    return steps;
  }

  /** Interpolation factor (0..1) between the last two physics states. */
  get alpha(): number {
    return this.accumulator / this.fixedStep;
  }

  dispose(): void {
    this.world.free();
  }
}
