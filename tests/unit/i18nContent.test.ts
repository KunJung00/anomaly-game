import { afterEach, describe, expect, it } from 'vitest';
import { ANOMALY_DEFINITIONS } from '../../src/anomalies/AnomalyDatabase';
import { ANOMALY_BEHAVIORS } from '../../src/anomalies/AnomalyBehavior';
import { CHARACTERS } from '../../src/player/CharacterCatalog';
import { POSTER_STYLES } from '../../src/world/props/FaceTextures';
import { PROP_PLACEMENTS } from '../../src/world/maps/abandoned-station/StationProps';
import type { FaceContent } from '../../src/world/props/FaceContent';
import { en } from '../../src/i18n/en';
import { th } from '../../src/i18n/th';
import { DEFAULT_LANGUAGE, setLanguage } from '../../src/i18n/I18n';
import { SCENE_TEXT_TH } from '../../src/i18n/sceneText';
import { anomalyName, characterName, sceneText } from '../../src/i18n/labels';

afterEach(() => setLanguage(DEFAULT_LANGUAGE));

/** Every piece of text a face can draw. */
function textsOf(c: FaceContent): string[] {
  switch (c.kind) {
    case 'sign':
    case 'screen':
      return [...c.lines];
    case 'priceBoard':
      return c.rows.map((r) => r[0]);
    case 'warning':
      return [c.text];
    default:
      return [];
  }
}

/** Text that is only digits and symbols needs no translation. */
const isUniversal = (s: string): boolean => !/[A-Za-z]{2,}/.test(s.replace(/\d{1,2}:\d{2}/g, ''));

describe('i18n content', () => {
  it('has an English and Thai name for every anomaly, equal to the database name in English', () => {
    for (const a of ANOMALY_DEFINITIONS) {
      expect(en[`anomaly.${a.id}.name` as keyof typeof en]).toBe(a.name);
      expect(th[`anomaly.${a.id}.name` as keyof typeof th]).toBeTruthy();
    }
    expect(ANOMALY_DEFINITIONS).toHaveLength(24);
  });

  it('translates anomaly and character names, and returns null / the id for unknown ones', () => {
    expect(anomalyName('AN010')).toBe('Missing Bench');
    expect(anomalyName('AN999')).toBeNull();
    expect(anomalyName(null)).toBeNull();
    setLanguage('th');
    expect(anomalyName('AN010')).toBe('ม้านั่งหายไป');
    for (const c of CHARACTERS) expect(characterName(c.id)).not.toBe(c.id);
    expect(characterName('nobody')).toBe('nobody');
  });

  it('every text on a placed prop has a Thai scene text', () => {
    const missing: string[] = [];
    for (const p of PROP_PLACEMENTS) {
      for (const c of p.content ?? []) for (const text of textsOf(c)) if (!isUniversal(text) && !(text in SCENE_TEXT_TH)) missing.push(`${p.id}: ${text}`);
    }
    expect(missing).toEqual([]);
  });

  it('every text produced by an anomaly change and every poster text has a Thai scene text', () => {
    const missing: string[] = [];
    for (const a of ANOMALY_DEFINITIONS) {
      const behavior = ANOMALY_BEHAVIORS[a.id];
      const placement = PROP_PLACEMENTS.find((p) => p.id === a.targetId);
      if (!behavior || !placement) continue;
      const normal = { faces: Object.fromEntries((placement.content ?? []).map((c, i) => [i, c])) };
      const patch = behavior(normal);
      for (const c of Object.values(patch.faces ?? {})) for (const text of textsOf(c)) if (!isUniversal(text) && !(text in SCENE_TEXT_TH)) missing.push(`${a.id}: ${text}`);
    }
    for (const s of POSTER_STYLES) for (const text of [s.title, s.sub]) if (!(text in SCENE_TEXT_TH)) missing.push(`poster: ${text}`);
    if (!('FARES' in SCENE_TEXT_TH)) missing.push('FARES');
    expect(missing).toEqual([]);
  });

  it('keeps English scene text as it is, uses Thai only in Thai, and the AN002 typo stays different', () => {
    expect(sceneText('ASHFORD CENTRAL')).toBe('ASHFORD CENTRAL');
    setLanguage('th');
    expect(sceneText('ASHFORD CENTRAL')).toBe('แอชฟอร์ด เซ็นทรัล');
    expect(sceneText('ASHFORD CENTAL')).not.toBe(sceneText('ASHFORD CENTRAL'));
    expect(sceneText('04:12')).toBe('04:12');
    expect(sceneText('- - - -')).toBe('- - - -');
  });

  it('no Thai scene text is empty', () => {
    for (const v of Object.values(SCENE_TEXT_TH)) expect(v.trim().length).toBeGreaterThan(0);
  });
});
