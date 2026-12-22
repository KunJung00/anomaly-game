import { STEP_VARIANTS } from './HospitalSounds';

/**
 * StepClock — tells when a foot of the player's figure touches the floor. It runs the same clock as the Walk and Run
 * clips (CharacterModel: which clip, its speed, and a restart whenever the clip changes) and reports the moments in those clips
 * where a leg is fully forward and straight: a quarter and three quarters of the way through. It only watches the speed, so the
 * figure and the movement code know nothing about it.
 */
const CLIPS = {
  /** Clip length (s), the speed it was made for (m/s) and its slowest playback (see CharacterModel.update). */
  Walk: { length: 1, speed: 3, slowest: 0.4 },
  Run: { length: 0.6, speed: 5, slowest: 0.6 },
} as const;
const IDLE_BELOW = 0.3;
const WALK_UP_TO = 3.6;
const CONTACTS = [0.25, 0.75] as const;

export type Gait = 'Idle' | 'Walk' | 'Run';
export const gaitAt = (speed: number): Gait => (speed < IDLE_BELOW ? 'Idle' : speed <= WALK_UP_TO ? 'Walk' : 'Run');

export class StepClock {
  private gait: Gait = 'Idle';
  private phase = 0;

  /** Advance by one frame. Returns true when a foot lands in it. */
  update(dt: number, speed: number): boolean {
    const gait = gaitAt(speed);
    if (gait !== this.gait) {
      this.gait = gait;
      this.phase = 0;
    }
    if (gait === 'Idle') return false;
    const clip = CLIPS[gait];
    const before = this.phase;
    const after = before + (dt * Math.max(speed / clip.speed, clip.slowest)) / clip.length;
    this.phase = after % 1;
    return CONTACTS.some((c) => (before < c && after >= c) || after >= c + 1);
  }

  reset(): void {
    this.gait = 'Idle';
    this.phase = 0;
  }
}

/** Pick any index except the last one, so nothing is heard twice in a row. */
export class NoRepeat {
  private last = -1;

  next(count: number, roll: number): number {
    const free = this.last >= 0 && this.last < count && count > 1;
    let i = Math.min(Math.floor(roll * (free ? count - 1 : count)), count - 1);
    if (free && i >= this.last) i += 1;
    this.last = i;
    return i;
  }
}

export const pickStep = (picker: NoRepeat, roll: number): number => picker.next(STEP_VARIANTS, roll);
