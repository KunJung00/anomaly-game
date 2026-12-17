import type { SoundCue, SoundPosition } from './SoundTypes';

export interface AmbientEmitter {
  key: string;
  cue: SoundCue;
  /** null = not spatial (heard everywhere equally). */
  position: SoundPosition | null;
}

/** Ambient sound layout for MAP_001 (positions are world coordinates in metres). */
export const STATION_AMBIENCE: readonly AmbientEmitter[] = [
  { key: 'ambient:hum', cue: { soundId: 'SND001', mode: 'loop', gain: 0.35 }, position: null },
  { key: 'ambient:hall-buzz', cue: { soundId: 'SND002', mode: 'loop', gain: 0.5 }, position: { x: 0, y: 3.6, z: 0 } },
  { key: 'ambient:restroom-drip', cue: { soundId: 'SND005', mode: 'loop', gain: 0.5 }, position: { x: -9, y: 1, z: -7.5 } },
  { key: 'ambient:platform-rail', cue: { soundId: 'SND006', mode: 'loop', gain: 0.6 }, position: { x: 20.5, y: 0.5, z: -4 } },
];

/** Played once when a round starts (placeholder chime, not speech). */
export const ROUND_START_CUE: SoundCue = { soundId: 'SND008', mode: 'once', gain: 0.5 };
