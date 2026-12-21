import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_LANGUAGE, setLanguage } from '../../src/i18n/I18n';
import { AREA_NAMES_TH, anomalyName, areaLabel } from '../../src/i18n/labels';
import { HOSPITAL_ANOMALIES } from '../../src/world/maps/abandoned-hospital/HospitalAnomalies';
import { CORRIDORS, ROOMS } from '../../src/world/maps/abandoned-hospital/HospitalLayout';
import { mapUrl, reopenScreen } from '../../src/ui/MapSelect';

afterEach(() => setLanguage(DEFAULT_LANGUAGE));

describe('hospital translation', () => {
  it('names every anomaly in both languages', () => {
    for (const a of HOSPITAL_ANOMALIES) expect(anomalyName(a.id)).toBe(a.name);
    setLanguage('th');
    for (const a of HOSPITAL_ANOMALIES) expect(anomalyName(a.id)).toMatch(/[\u0E00-\u0E7F]/);
  });
  it('has a Thai name for every room and corridor', () => {
    for (const r of [...ROOMS, ...CORRIDORS]) expect(AREA_NAMES_TH[r.name]).toBeTruthy();
    expect(areaLabel('Morgue')).toBe('Morgue');
    setLanguage('th');
    expect(areaLabel('Morgue')).toBe('ห้องเก็บศพ');
  });
});

describe('map selection address', () => {
  it('switches map, asks to reopen the screen and keeps other parameters', () => {
    expect(mapUrl('http://x/?test=1', 'MAP_002', 'play')).toBe('http://x/?test=1&map=hospital&open=play');
    expect(mapUrl('http://x/?map=hospital', 'MAP_001', 'multiplayer')).toBe('http://x/?open=multiplayer');
  });
  it('reads only known screens', () => {
    expect(reopenScreen('?open=play')).toBe('play');
    expect(reopenScreen('?open=pause')).toBeNull();
    expect(reopenScreen('')).toBeNull();
  });
});
