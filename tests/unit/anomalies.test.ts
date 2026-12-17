import { describe, expect, it } from 'vitest';
import { ANOMALY_DEFINITIONS } from '../../src/anomalies/AnomalyDatabase';
import { difficultyLabel, difficultyScore } from '../../src/anomalies/Difficulty';
import { validateAnomalies } from '../../src/anomalies/AnomalyValidator';

describe('AnomalyDatabase', () => {
  it('has the 24 initial anomalies AN001-AN024 in order', () => {
    expect(ANOMALY_DEFINITIONS.map((a) => a.id)).toEqual(Array.from({ length: 24 }, (_, i) => `AN${String(i + 1).padStart(3, '0')}`));
  });

  it('covers all eight categories', () => {
    const types = new Set(ANOMALY_DEFINITIONS.map((a) => a.primaryType));
    expect([...types].sort()).toEqual(['audio', 'entity', 'event', 'information', 'object', 'spatial', 'temporal', 'visual']);
  });

  it('matches the specification categories', () => {
    const byId = new Map(ANOMALY_DEFINITIONS.map((a) => [a.id, a.primaryType]));
    expect(byId.get('AN001')).toBe('event');
    expect(byId.get('AN004')).toBe('temporal');
    expect(byId.get('AN010')).toBe('object');
    expect(byId.get('AN021')).toBe('entity');
    expect(byId.get('AN024')).toBe('visual');
  });

  it('passes static validation for every enabled anomaly', () => {
    expect(validateAnomalies(ANOMALY_DEFINITIONS)).toEqual([]);
  });

  it('explains every disabled anomaly', () => {
    for (const a of ANOMALY_DEFINITIONS.filter((x) => !x.enabled)) {
      expect(a.note, a.id).toBeTruthy();
    }
  });

  it('detects a missing target and an unsupported tag', () => {
    const base = ANOMALY_DEFINITIONS[0]!;
    expect(validateAnomalies([{ ...base, targetId: 'STATION_NOPE' }])[0]?.message).toContain('does not exist');
    expect(validateAnomalies([{ ...base, requiredTags: ['temporal'] }])[0]?.message).toContain('does not support');
  });
});

describe('difficulty', () => {
  it('computes D = 20 x (0.25V + 0.20S + 0.15T + 0.20M + 0.20A)', () => {
    expect(difficultyScore({ visibility: 0, subtlety: 0, detectionTime: 0, memoryLoad: 0, ambiguity: 0 })).toBe(0);
    expect(difficultyScore({ visibility: 5, subtlety: 5, detectionTime: 5, memoryLoad: 5, ambiguity: 5 })).toBeCloseTo(100);
    expect(difficultyScore({ visibility: 4, subtlety: 0, detectionTime: 0, memoryLoad: 0, ambiguity: 0 })).toBeCloseTo(20);
  });

  it('rejects out-of-range scores', () => {
    expect(() => difficultyScore({ visibility: 6, subtlety: 0, detectionTime: 0, memoryLoad: 0, ambiguity: 0 })).toThrow(RangeError);
  });

  it('keeps every anomaly score within 0-100 and labels it', () => {
    for (const a of ANOMALY_DEFINITIONS) {
      const d = difficultyScore(a.scores);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(100);
      expect(difficultyLabel(d)).toBeTruthy();
    }
  });
});
