export type SoundMode = 'loop' | 'repeat' | 'once';

/** How a sound is used by an anomaly or by the environment. */
export interface SoundCue {
  soundId: string;
  /** loop: plays continuously; repeat: replayed every `intervalSec`; once: played one time at start. */
  mode: SoundMode;
  intervalSec?: number;
  gain?: number;
  /** Playback rate (pitch); 1 = unchanged. */
  rate?: number;
}

export interface SoundPosition {
  x: number;
  y: number;
  z: number;
}

/** What gameplay code needs from the audio system (kept small so it can be faked in tests). */
export interface SoundEffects {
  startCue(key: string, cue: SoundCue, position: SoundPosition | null): void;
  stopCue(key: string): void;
  isCuePlaying(key: string): boolean;
}
