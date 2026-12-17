import { describe, expect, it } from 'vitest';
import { SCARE_CATALOG } from '../../src/jumpscare/ScareCatalog';
import { analysePlan, FULL_LIMITS, planFor, REDUCED_LIMITS, resolveProfile } from '../../src/jumpscare/ScareProfiles';

const VISUAL = SCARE_CATALOG.filter((d) => d.visual !== 'none');

describe('reduced profile (R1-R6)', () => {
  it.each(VISUAL.map((d) => [d.id, d] as const))('%s satisfies the reduced-flashing rules', (_id, def) => {
    const plan = planFor(def, 'reduced');
    const a = analysePlan(plan);
    expect(a.minRampMs).toBeGreaterThanOrEqual(REDUCED_LIMITS.minRampMs); // R1
    expect(a.maxDarkening).toBeLessThanOrEqual(REDUCED_LIMITS.maxDarkening + 1e-9); // R2
    expect(a.brightens).toBe(false); // R2: never brighter than normal, no flash
    expect(a.cycles).toBeLessThanOrEqual(REDUCED_LIMITS.maxCycles); // R3
    expect(plan.tracks.every((t) => ['dim', 'vignette', 'lightScale', 'silhouette'].includes(t.kind))).toBe(true); // R4: no shake or zoom exists
    expect(a.minSilhouetteFadeMs).toBeGreaterThanOrEqual(REDUCED_LIMITS.minSilhouetteFadeMs); // R5
    expect(plan.durationMs).toBeLessThanOrEqual(REDUCED_LIMITS.maxDurationMs); // R6
  });
});

describe('full profile', () => {
  it.each(VISUAL.map((d) => [d.id, d] as const))('%s stays within the flash limits', (_id, def) => {
    const plan = planFor(def, 'full');
    const a = analysePlan(plan);
    expect(a.flashes).toBeLessThanOrEqual(1);
    expect(a.maxFlashOpacity).toBeLessThanOrEqual(FULL_LIMITS.maxFlashOpacity);
    expect(a.maxFlashMs).toBeLessThanOrEqual(FULL_LIMITS.maxFlashMs);
    expect(a.cycles).toBeLessThanOrEqual(FULL_LIMITS.maxFlashesPerSecond);
    expect(plan.durationMs).toBeLessThanOrEqual(2500);
  });
});

describe('T3 in both profiles', () => {
  for (const id of ['SC301', 'SC302']) {
    const def = SCARE_CATALOG.find((d) => d.id === id)!;
    it(`${id}: same impact beat, silhouette visible long enough, held-breath duck in both`, () => {
      const full = planFor(def, 'full');
      const reduced = planFor(def, 'reduced');
      expect(full.impactMs).toBe(reduced.impactMs);
      expect(full.soundAtMs).toBe(reduced.soundAtMs);
      expect(full.soundAtMs).toBe(def.impactMs);
      expect(full.duck?.factor).toBe(0.25);
      expect(reduced.duck?.factor).toBe(0.25);
      const ar = analysePlan(reduced);
      expect(ar.silhouetteVisibleMs).toBeGreaterThanOrEqual(id === 'SC301' ? 1200 : 700);
      expect(analysePlan(full).silhouetteVisibleMs).toBeLessThan(ar.silhouetteVisibleMs + 1);
      // the silhouette is fully visible at the impact beat in both profiles
      for (const plan of [full, reduced]) {
        const sil = plan.tracks.find((t) => t.kind === 'silhouette')!;
        const at = sil.frames.find((k) => k.t === def.impactMs);
        expect(at?.v).toBe(1);
      }
    });
  }
});

describe('profile resolution', () => {
  it('auto follows prefers-reduced-motion and is reduced when it cannot be read', () => {
    expect(resolveProfile('auto', true)).toBe('reduced');
    expect(resolveProfile('auto', false)).toBe('full');
    expect(resolveProfile('auto', null)).toBe('reduced');
    expect(resolveProfile('on', false)).toBe('reduced');
    expect(resolveProfile('off', true)).toBe('full');
  });
});
