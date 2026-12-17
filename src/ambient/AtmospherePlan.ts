import type { ScareProfile } from '../jumpscare/ScareTypes';

/** Light level over time: linear between keyframes (t in ms from the start of the event, scale 0-1). */
export type LightKeys = ReadonlyArray<readonly [number, number]>;

export interface AtmosphereSound {
  soundId: string;
  gain: number;
  /** Where it comes from: the event area, a neighbouring area ("far"), or everywhere (null). */
  where: 'area' | 'far' | 'station' | 'platform';
  /** Distance where the sound starts to fall off (metres). */
  refDistance: number;
}

export interface AtmospherePlan {
  light: LightKeys | null;
  /** Light affects every area (A-G) instead of just the event area. */
  lightStationWide: boolean;
  sound: AtmosphereSound;
}

/** The lowest light level of an outage: emergency lighting keeps the station faintly lit. */
export const OUTAGE_FLOOR = 0.12;
export const OUTAGE_FLOOR_REDUCED = 0.55;

/**
 * What an atmosphere event does, per profile. In the `reduced` profile (reduce flashing) there is no
 * flicker and no sharp drop: light changes are slow and shallow, so the 3-flashes-per-second and the
 * large-sudden-change limits are never reached.
 */
export function atmospherePlan(eventId: string, profile: ScareProfile): AtmospherePlan | null {
  const full = profile === 'full';
  switch (eventId) {
    case 'AE-01':
      return { light: null, lightStationWide: false, sound: { soundId: 'AMB01', gain: 0.55, where: 'platform', refDistance: 12 } };
    case 'AE-02':
      return { light: null, lightStationWide: false, sound: { soundId: 'AMB02', gain: 0.4, where: 'station', refDistance: 1 } };
    case 'AE-03':
      return {
        light: full
          ? [[0, 1], [110, 0.3], [170, 1], [800, 1], [860, 0.2], [1000, 1], [3000, 1]]
          : [[0, 1], [700, 0.7], [1500, 0.7], [2400, 1], [3000, 1]],
        lightStationWide: false,
        sound: { soundId: 'AMB03', gain: 0.3, where: 'area', refDistance: 4 },
      };
    case 'AE-04': {
      const floor = full ? OUTAGE_FLOOR : OUTAGE_FLOOR_REDUCED;
      return {
        light: full
          ? [[0, 1], [250, floor], [3300, floor], [3550, 0.55], [3800, 1], [4000, 1]]
          : [[0, 1], [1500, floor], [2600, floor], [3800, 1], [4000, 1]],
        lightStationWide: true,
        sound: { soundId: 'AMB04', gain: 0.45, where: 'station', refDistance: 1 },
      };
    }
    case 'AE-05':
      return { light: null, lightStationWide: false, sound: { soundId: 'AMB05', gain: 0.5, where: 'far', refDistance: 3 } };
    case 'AE-06':
      return { light: null, lightStationWide: false, sound: { soundId: 'AMB06', gain: 0.4, where: 'area', refDistance: 6 } };
    case 'AE-07':
      return { light: null, lightStationWide: false, sound: { soundId: 'AMB07', gain: 0.45, where: 'area', refDistance: 3 } };
    case 'AE-08':
      return { light: null, lightStationWide: false, sound: { soundId: 'AMB08', gain: 0.55, where: 'platform', refDistance: 12 } };
    default:
      return null;
  }
}

/** Light scale at time t (ms). */
export function sampleLight(keys: LightKeys, t: number): number {
  if (t <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i]!;
    if (t <= t1) {
      const [t0, v0] = keys[i - 1]!;
      return t1 === t0 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return keys[keys.length - 1]![1];
}
