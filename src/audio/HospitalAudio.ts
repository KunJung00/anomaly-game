import type { AmbientEmitter } from './StationAudio';

/**
 * Ambient sound layout for MAP_002. One quiet, non-spatial bed under everything; it is a recording only
 * (HSP01, see RecordedSounds), so it starts once the file has loaded. Kept low so ghost sounds stay clear.
 */
export const HOSPITAL_AMBIENCE: readonly AmbientEmitter[] = [
  { key: 'ambient:hospital-bed', cue: { soundId: 'HSP01', mode: 'loop', gain: 0.3 }, position: null },
];
