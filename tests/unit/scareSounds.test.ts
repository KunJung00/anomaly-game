import { describe, expect, it } from 'vitest';
import { SCARE_CATALOG } from '../../src/jumpscare/ScareCatalog';
import { dbToGain, TIER_CEILING_DB } from '../../src/jumpscare/ScareConfig';
import { renderScareSamples, SCARE_SOUNDS } from '../../src/jumpscare/ScareSounds';

const RATE = 22050;

describe('scare sounds', () => {
  it.each(SCARE_SOUNDS.map((d) => [d.id] as const))('%s is valid, deterministic, short, gentle at the start and peaks at 1.0', (id) => {
    const a = renderScareSamples(id, RATE);
    const b = renderScareSamples(id, RATE);
    expect(a.length / RATE).toBeLessThanOrEqual(1.2);
    let peak = 0;
    let argmax = 0;
    a.forEach((v, i) => {
      expect(Number.isFinite(v)).toBe(true);
      if (Math.abs(v) > peak) {
        peak = Math.abs(v);
        argmax = i;
      }
    });
    expect(peak).toBeCloseTo(1, 5);
    // attack of at least 10 ms: the peak is not inside the first 10 ms and the start is quiet
    expect(argmax / RATE).toBeGreaterThanOrEqual(0.01);
    let early = 0;
    for (let i = 0; i < Math.round(0.01 * RATE); i++) early = Math.max(early, Math.abs(a[i] as number));
    expect(early).toBeLessThan(0.6);
    expect(Array.from(a.slice(0, 300))).toEqual(Array.from(b.slice(0, 300)));
  });

  it('after the tier gain every scare stays under its loudness ceiling', () => {
    for (const d of SCARE_CATALOG) {
      const samples = renderScareSamples(d.soundId, RATE);
      let peak = 0;
      for (const v of samples) peak = Math.max(peak, Math.abs(v));
      const db = 20 * Math.log10(peak * dbToGain(TIER_CEILING_DB[d.tier]));
      expect(db, d.id).toBeLessThanOrEqual(TIER_CEILING_DB[d.tier] + 1e-6);
    }
    expect(TIER_CEILING_DB).toEqual({ 1: -18, 2: -12, 3: -6 });
  });
});
