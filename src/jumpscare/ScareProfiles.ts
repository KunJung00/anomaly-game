import type { ScareDef, ScareProfile } from './ScareTypes';

/**
 * Effect plans: what a visual scare does over time, per profile. A plan is plain data, so the
 * accessibility rules can be checked by tests without a browser.
 *
 * Track values (all 0..1, linear between key frames, times in ms from the start of the scare):
 *  - dim         screen darkening (overlay)
 *  - vignette    darkening of the screen edges
 *  - lightScale  multiplier of the area lights (1 = normal); darkening is 1 - value
 *  - flash       brightening (full profile only, at most one short, weak flash)
 *  - silhouette  opacity of the silhouette
 */
export type TrackKind = 'dim' | 'vignette' | 'lightScale' | 'flash' | 'silhouette';
export interface KeyFrame {
  t: number;
  v: number;
}
export interface Track {
  kind: TrackKind;
  frames: KeyFrame[];
}
export interface DuckPlan {
  atMs: number;
  factor: number;
  attackMs: number;
  holdMs: number;
  releaseMs: number;
}
export type Placement = 'none' | 'peripheral' | 'doorway' | 'ahead';
export interface EffectPlan {
  durationMs: number;
  /** Identical in both profiles (shared timing between clients). */
  impactMs: number;
  soundAtMs: number;
  tracks: Track[];
  duck: DuckPlan | null;
  placement: Placement;
  /** Metres the silhouette moves toward the player while visible. */
  approachMetres: number;
}

const f = (t: number, v: number): KeyFrame => ({ t, v });

/** Limits of the reduced profile (rules R1-R6) and of the full profile. Checked by tests. */
export const REDUCED_LIMITS = {
  /** R1: every luminance ramp lasts at least this long (ms). */
  minRampMs: 250,
  /** R2: the screen is only ever darkened, by at most this much. */
  maxDarkening: 0.55,
  /** R3: at most this many dark-and-back cycles in the whole plan. */
  maxCycles: 1,
  /** R5: the silhouette fades in and out over at least this long (ms). */
  minSilhouetteFadeMs: 250,
  /** R6: a whole scare lasts at most this long (ms). */
  maxDurationMs: 2500,
};
export const FULL_LIMITS = {
  /** At most this many flashes per second (WCAG 2.3.1). */
  maxFlashesPerSecond: 3,
  maxFlashOpacity: 0.35,
  maxFlashMs: 80,
};

export function planFor(def: ScareDef, profile: ScareProfile): EffectPlan {
  const reduced = profile === 'reduced';
  const base: EffectPlan = {
    durationMs: def.durationMs,
    impactMs: def.impactMs,
    soundAtMs: def.tier >= 2 && def.visual !== 'none' && def.visual !== 'lightsOut' ? def.impactMs : 0,
    tracks: [],
    duck: null,
    placement: 'none',
    approachMetres: 0,
  };
  switch (def.visual) {
    case 'none':
      return base;
    case 'lightDip':
      base.tracks = [{ kind: 'lightScale', frames: reduced ? [f(0, 1), f(400, 0.5), f(500, 0.5), f(900, 1)] : [f(0, 1), f(50, 0.1), f(400, 0.1), f(500, 1)] }];
      return base;
    case 'lightsOut':
      base.tracks = [{ kind: 'lightScale', frames: reduced ? [f(0, 1), f(600, 0.45), f(800, 0.45), f(1400, 1)] : [f(0, 1), f(40, 0.05), f(640, 0.05), f(760, 1)] }];
      return base;
    case 'shadow':
      base.placement = 'peripheral';
      base.tracks = [{ kind: 'silhouette', frames: reduced ? [f(150, 0), f(400, 1), f(850, 1), f(1100, 0)] : [f(250, 0), f(400, 1), f(850, 1), f(1000, 0)] }];
      return base;
    case 'doorway':
      base.placement = 'doorway';
      base.tracks = [{ kind: 'silhouette', frames: reduced ? [f(50, 0), f(300, 1), f(800, 1), f(1050, 0)] : [f(200, 0), f(300, 1), f(500, 1), f(700, 0)] }];
      return base;
    case 'lunge':
      base.placement = 'ahead';
      base.duck = reduced ? { atMs: 0, factor: 0.25, attackMs: 500, holdMs: 700, releaseMs: 900 } : { atMs: 0, factor: 0.25, attackMs: 300, holdMs: 700, releaseMs: 900 };
      if (reduced) {
        base.approachMetres = 0.6;
        base.tracks = [
          { kind: 'silhouette', frames: [f(450, 0), f(700, 1), f(1950, 1), f(2350, 0)] },
          { kind: 'vignette', frames: [f(700, 0), f(1100, 0.45), f(1500, 0.45), f(2200, 0)] },
        ];
      } else {
        base.tracks = [
          { kind: 'silhouette', frames: [f(650, 0), f(700, 1), f(950, 1), f(1100, 0)] },
          { kind: 'vignette', frames: [f(700, 0), f(780, 0.7), f(930, 0.7), f(1330, 0)] },
          { kind: 'flash', frames: [f(700, 0), f(720, 0.35), f(780, 0)] },
        ];
      }
      return base;
    case 'blackout':
      base.placement = 'ahead';
      base.duck = reduced ? { atMs: 0, factor: 0.25, attackMs: 500, holdMs: 500, releaseMs: 800 } : { atMs: 0, factor: 0.25, attackMs: 300, holdMs: 500, releaseMs: 800 };
      if (reduced) {
        base.tracks = [
          { kind: 'dim', frames: [f(100, 0), f(600, 0.55), f(700, 0.55), f(1300, 0)] },
          { kind: 'silhouette', frames: [f(350, 0), f(600, 1), f(1000, 1), f(1400, 0)] },
        ];
      } else {
        base.tracks = [
          { kind: 'dim', frames: [f(100, 0), f(133, 0.95), f(560, 0.95), f(660, 0)] },
          { kind: 'silhouette', frames: [f(580, 0), f(600, 1), f(1000, 1), f(1100, 0)] },
        ];
      }
      return base;
  }
}

/** Linear interpolation of a track at time t (0 before the first frame, the last value after). */
export function sampleTrack(track: Track, t: number): number {
  const fr = track.frames;
  const first = fr[0] as KeyFrame;
  if (t <= first.t) return first.v;
  for (let i = 1; i < fr.length; i++) {
    const a = fr[i - 1] as KeyFrame;
    const b = fr[i] as KeyFrame;
    if (t <= b.t) return b.t === a.t ? b.v : a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
  }
  return (fr[fr.length - 1] as KeyFrame).v;
}

export interface PlanAnalysis {
  /** Largest darkening of the screen (0..1) over all luminance tracks. */
  maxDarkening: number;
  /** Shortest ramp of a luminance track (ms), or Infinity if there is none. */
  minRampMs: number;
  /** Number of dark-and-back cycles of the combined darkening. */
  cycles: number;
  /** Number of flash events and the strongest one. */
  flashes: number;
  maxFlashOpacity: number;
  maxFlashMs: number;
  /** Shortest fade of the silhouette (ms), or Infinity. */
  minSilhouetteFadeMs: number;
  /** Longest time the silhouette is visible (opacity above 0.5), in ms. */
  silhouetteVisibleMs: number;
  /** Brightening above normal (flash tracks and lightScale above 1). */
  brightens: boolean;
}

function darkeningAt(tracks: Track[], t: number): number {
  let d = 0;
  for (const tr of tracks) {
    if (tr.kind === 'dim' || tr.kind === 'vignette') d = Math.max(d, sampleTrack(tr, t));
    else if (tr.kind === 'lightScale') d = Math.max(d, 1 - sampleTrack(tr, t));
  }
  return d;
}

/** Numbers the accessibility tests check. */
export function analysePlan(plan: EffectPlan): PlanAnalysis {
  const lum = plan.tracks.filter((t) => t.kind === 'dim' || t.kind === 'vignette' || t.kind === 'lightScale');
  let minRamp = Number.POSITIVE_INFINITY;
  for (const tr of lum) {
    for (let i = 1; i < tr.frames.length; i++) {
      const a = tr.frames[i - 1] as KeyFrame;
      const b = tr.frames[i] as KeyFrame;
      if (Math.abs(b.v - a.v) > 0.05) minRamp = Math.min(minRamp, b.t - a.t);
    }
  }
  let maxDark = 0;
  const samples: number[] = [];
  for (let t = 0; t <= plan.durationMs + 500; t += 5) {
    const d = darkeningAt(plan.tracks, t);
    samples.push(d);
    maxDark = Math.max(maxDark, d);
  }
  // cycles: count rises of at least 0.1 that are later followed by a fall back
  let cycles = 0;
  let low = samples[0] as number;
  let high = low;
  let rising = false;
  for (const d of samples) {
    if (!rising) {
      low = Math.min(low, d);
      if (d - low >= 0.1) {
        rising = true;
        high = d;
      }
    } else {
      high = Math.max(high, d);
      if (high - d >= 0.1) {
        cycles += 1;
        rising = false;
        low = d;
      }
    }
  }
  if (rising) cycles += 1;
  const flashTracks = plan.tracks.filter((t) => t.kind === 'flash');
  let maxFlashOpacity = 0;
  let maxFlashMs = 0;
  for (const tr of flashTracks) {
    maxFlashOpacity = Math.max(maxFlashOpacity, ...tr.frames.map((k) => k.v));
    maxFlashMs = Math.max(maxFlashMs, (tr.frames[tr.frames.length - 1] as KeyFrame).t - (tr.frames[0] as KeyFrame).t);
  }
  let minFade = Number.POSITIVE_INFINITY;
  let visible = 0;
  const sil = plan.tracks.find((t) => t.kind === 'silhouette');
  if (sil) {
    for (let i = 1; i < sil.frames.length; i++) {
      const a = sil.frames[i - 1] as KeyFrame;
      const b = sil.frames[i] as KeyFrame;
      if (Math.abs(b.v - a.v) > 0.5) minFade = Math.min(minFade, b.t - a.t);
    }
    for (let t = 0; t <= plan.durationMs; t += 5) if (sampleTrack(sil, t) > 0.5) visible += 5;
  }
  const brightens = flashTracks.length > 0 || plan.tracks.some((t) => t.kind === 'lightScale' && t.frames.some((k) => k.v > 1));
  return {
    maxDarkening: maxDark,
    minRampMs: minRamp,
    cycles,
    flashes: flashTracks.length,
    maxFlashOpacity,
    maxFlashMs,
    minSilhouetteFadeMs: minFade,
    silhouetteVisibleMs: visible,
    brightens,
  };
}

/** Resolve the player's setting to a profile. `prefersReduced` is null when the browser cannot say. */
export function resolveProfile(setting: 'auto' | 'on' | 'off', prefersReduced: boolean | null): ScareProfile {
  if (setting === 'on') return 'reduced';
  if (setting === 'off') return 'full';
  return prefersReduced === false ? 'full' : 'reduced';
}
