import type { SoundCue } from '../audio/SoundTypes';

export interface AnomalySound {
  cue: SoundCue;
  /** true = the sound IS the anomaly (nothing visual changes), so it cannot spawn without audio. */
  soundOnly: boolean;
}

/** Sounds that belong to anomalies. Assignments to the sound library are the developer's choice. */
export const ANOMALY_SOUNDS: Readonly<Record<string, AnomalySound>> = {
  AN008: { cue: { soundId: 'SND009', mode: 'repeat', intervalSec: 6, gain: 1 }, soundOnly: true },
  AN013: { cue: { soundId: 'SND010', mode: 'loop', gain: 0.8 }, soundOnly: false },
  AN015: { cue: { soundId: 'SND003', mode: 'repeat', intervalSec: 7, gain: 0.9 }, soundOnly: true },
  AN016: { cue: { soundId: 'SND004', mode: 'loop', gain: 0.6 }, soundOnly: false },
  AN018: { cue: { soundId: 'SND009', mode: 'repeat', intervalSec: 8, gain: 0.9, rate: 0.6 }, soundOnly: true },
  AN023: { cue: { soundId: 'SND007', mode: 'once', gain: 1 }, soundOnly: false },
};
