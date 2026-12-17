import { describe, expect, it } from 'vitest';
import { ANOMALY_DEFINITIONS } from '../../src/anomalies/AnomalyDatabase';
import { ANOMALY_SOUNDS } from '../../src/anomalies/AnomalySounds';
import { ROUND_START_CUE, STATION_AMBIENCE } from '../../src/audio/StationAudio';
import { SCARE_CATALOG, scareDef } from '../../src/jumpscare/ScareCatalog';
import { SCARE_SOUNDS } from '../../src/jumpscare/ScareSounds';
import { ScareSilhouette } from '../../src/jumpscare/ScareSilhouette';

describe('scare catalog audit (overlap with anomalies)', () => {
  it('uses only SCR sounds that exist, never an anomaly, ambient or round-start sound', () => {
    const forbidden = new Set<string>([
      ...Object.values(ANOMALY_SOUNDS).map((s) => s.cue.soundId),
      ...STATION_AMBIENCE.map((e) => e.cue.soundId),
      ROUND_START_CUE.soundId,
    ]);
    const known = new Set(SCARE_SOUNDS.map((s) => s.id));
    for (const d of SCARE_CATALOG) {
      expect(d.soundId.startsWith('SCR'), d.id).toBe(true);
      expect(forbidden.has(d.soundId), d.id).toBe(false);
      expect(known.has(d.soundId), d.id).toBe(true);
    }
  });

  it('references no anomaly or prop target', () => {
    const targets = new Set(ANOMALY_DEFINITIONS.map((a) => a.targetId));
    for (const d of SCARE_CATALOG) {
      expect(JSON.stringify(d)).not.toMatch(/STATION_/);
      expect(targets.has(d.id)).toBe(false);
    }
  });

  it('never uses area H, silhouettes never in G or E, light scares never in F or H', () => {
    for (const d of SCARE_CATALOG) {
      expect(d.areas.includes('H'), d.id).toBe(false);
      if (['shadow', 'doorway', 'lunge', 'blackout'].includes(d.visual)) {
        expect(d.areas.includes('G'), d.id).toBe(false);
        expect(d.areas.includes('E'), d.id).toBe(false);
      }
      if (['lightDip', 'lightsOut'].includes(d.visual)) {
        expect(d.areas.includes('F'), d.id).toBe(false);
      }
    }
  });

  it('T3 only comes from location or linger, only in A-D; every scare has at least 3 variants', () => {
    for (const d of SCARE_CATALOG) {
      expect(d.variants, d.id).toBeGreaterThanOrEqual(3);
      if (d.tier === 3) {
        expect([...d.sources].sort()).toEqual(['linger', 'location']);
        expect(d.areas).toBe('ABCD');
      }
    }
    expect(SCARE_CATALOG.map((d) => d.id)).toEqual(['SC101', 'SC102', 'SC103', 'SC104', 'SC105', 'SC106', 'SC201', 'SC202', 'SC203', 'SC204', 'SC301', 'SC302']);
    expect(scareDef('SC301')?.tier).toBe(3);
    expect(scareDef('nope')).toBeNull();
  });

  it('the silhouette is a low-poly figure (about 100 triangles)', () => {
    const s = new ScareSilhouette();
    expect(s.triangleCount).toBeGreaterThanOrEqual(60);
    expect(s.triangleCount).toBeLessThanOrEqual(110);
    s.dispose();
  });
});
