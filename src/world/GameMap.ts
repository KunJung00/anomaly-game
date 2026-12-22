import type { Object3D } from 'three';

export interface Atmosphere {
  background: number;
  fogColor: number;
  fogDensity: number;
}

/** What the application needs from any playable map. */
export interface GameMap {
  readonly root: Object3D;
  /** Player spawn (feet position). */
  readonly spawn: { readonly x: number; readonly y: number; readonly z: number };
  /** Optional scene mood (background colour and fog). */
  readonly atmosphere?: Atmosphere;
  /** Human-readable area at a world position, or null outside every area. */
  areaNameAt?(x: number, z: number): string | null;
  /** Per-frame update for animated map content (flickering lights, etc.). */
  update?(elapsedSeconds: number): void;
  /** Repaint text that is drawn on 3D objects after the language changed. */
  refreshLanguage?(): void;
  /** Raise the map's ambient fill light (player setting): 0 = as designed, 1 = the most this map allows. */
  setBrightness?(boost: number): void;
  dispose(): void;
}
