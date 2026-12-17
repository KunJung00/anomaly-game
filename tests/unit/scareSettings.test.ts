import { describe, expect, it } from 'vitest';
import { en } from '../../src/i18n/en';
import { th } from '../../src/i18n/th';
import { INTRO_PAGES } from '../../src/ui/Intro';
import { DEFAULT_SETTINGS, sanitizeSettings, SETTING_LIMITS } from '../../src/ui/Settings';

describe('scare settings', () => {
  it('has the approved defaults', () => {
    expect(DEFAULT_SETTINGS.jumpScares).toBe('normal');
    expect(DEFAULT_SETTINGS.scareMaxIntensity).toBe('full');
    expect(DEFAULT_SETTINGS.reduceFlashing).toBe('auto');
    expect(DEFAULT_SETTINGS.scareVolume).toBe(0.7);
    expect(SETTING_LIMITS.scareVolume).toEqual({ min: 0.2, max: 1 });
  });
  it('fills the new defaults for old saved settings and rejects bad values', () => {
    const old = sanitizeSettings({ masterVolume: 0.3, graphicsQuality: 'low' });
    expect(old).toMatchObject({ masterVolume: 0.3, jumpScares: 'normal', scareMaxIntensity: 'full', reduceFlashing: 'auto', scareVolume: 0.7 });
    const bad = sanitizeSettings({ jumpScares: 'insane', scareMaxIntensity: 3, reduceFlashing: 'maybe', scareVolume: 9 });
    expect(bad).toMatchObject({ jumpScares: 'normal', scareMaxIntensity: 'full', reduceFlashing: 'auto', scareVolume: 1 });
    expect(sanitizeSettings({ scareVolume: 0 }).scareVolume).toBe(0.2);
    expect(sanitizeSettings({ jumpScares: 'off', scareMaxIntensity: 'subtle', reduceFlashing: 'on' })).toMatchObject({ jumpScares: 'off', scareMaxIntensity: 'subtle', reduceFlashing: 'on' });
  });
  it('the flashing notice and the new labels exist in English and Thai', () => {
    for (const key of ['intro.warning', 'settings.scares', 'settings.scareMax', 'settings.reduceFlashing', 'settings.scareVolume', 'settings.scarePreview', 'settings.scareNote'] as const) {
      expect(en[key].length).toBeGreaterThan(0);
      expect(th[key].length).toBeGreaterThan(0);
    }
    expect(INTRO_PAGES.length).toBeGreaterThan(0);
    expect(Object.keys(en).sort()).toEqual(Object.keys(th).sort());
  });
});
