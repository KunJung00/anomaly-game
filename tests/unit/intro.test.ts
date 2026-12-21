import { describe, expect, it } from 'vitest';
import { en } from '../../src/i18n/en';
import { th } from '../../src/i18n/th';
import { HOSPITAL_INTRO_PAGES, INTRO_PAGES, introSeen, markIntroSeen } from '../../src/ui/Intro';

function fakeStorage(): { getItem(k: string): string | null; setItem(k: string, v: string): void } {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('intro', () => {
  it('is not seen at first, seen after marking, and tolerates missing storage', () => {
    const s = fakeStorage();
    expect(introSeen(s)).toBe(false);
    markIntroSeen(s);
    expect(introSeen(s)).toBe(true);
    expect(introSeen(null)).toBe(false);
    expect(() => markIntroSeen(null)).not.toThrow();
  });
  it('remembers the intro of each map separately', () => {
    const s = fakeStorage();
    markIntroSeen(s, 'MAP_001');
    expect(introSeen(s, 'MAP_002')).toBe(false);
    markIntroSeen(s, 'MAP_002');
    expect(introSeen(s, 'MAP_002')).toBe(true);
  });
  it('every page key exists in English and Thai', () => {
    for (const page of [...INTRO_PAGES, ...HOSPITAL_INTRO_PAGES]) {
      for (const key of [page.title, ...page.lines]) {
        expect(en[key].length).toBeGreaterThan(0);
        expect(th[key].length).toBeGreaterThan(0);
      }
    }
  });
});
