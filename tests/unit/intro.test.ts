import { describe, expect, it } from 'vitest';
import { en } from '../../src/i18n/en';
import { th } from '../../src/i18n/th';
import { HOSPITAL_INTRO_PAGES, INTRO_PAGES } from '../../src/ui/Intro';

describe('intro', () => {
  it('every map has a story, hints and how to play', () => {
    for (const pages of [INTRO_PAGES, HOSPITAL_INTRO_PAGES]) {
      const titles = pages.map((p) => p.title);
      expect(titles[0]).toMatch(/story\.title$/);
      expect(titles).toContain('intro.hints.title');
      expect(titles).toContain('intro.controls.title');
      expect(titles).toContain('intro.decide.title');
    }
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
