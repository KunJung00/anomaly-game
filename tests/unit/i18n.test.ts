import { afterEach, describe, expect, it } from 'vitest';
import { en } from '../../src/i18n/en';
import { th } from '../../src/i18n/th';
import { DEFAULT_LANGUAGE, LANGUAGES, getLanguage, onLanguageChange, sanitizeLanguage, setLanguage, t } from '../../src/i18n/I18n';
import { DEFAULT_SETTINGS, SettingsStore, sanitizeSettings } from '../../src/ui/Settings';

afterEach(() => setLanguage(DEFAULT_LANGUAGE));

describe('i18n', () => {
  it('en and th have exactly the same keys and no empty text', () => {
    expect(Object.keys(th).sort()).toEqual(Object.keys(en).sort());
    for (const dict of [en, th]) for (const v of Object.values(dict)) expect(v.trim().length).toBeGreaterThan(0);
  });

  it('translates by language and falls back to the key for unknown keys', () => {
    expect(t('settings.language')).toBe('Language');
    setLanguage('th');
    expect(t('settings.language')).toBe('ภาษา');
    expect(t('nope' as never)).toBe('nope');
  });

  it('replaces {placeholders} and keeps unknown ones', async () => {
    const mod = await import('../../src/i18n/en');
    (mod.en as Record<string, string>)['test.p'] = 'Hi {name}, {x}';
    expect(t('test.p' as never, { name: 'Ann' })).toBe('Hi Ann, {x}');
    delete (mod.en as Record<string, string>)['test.p'];
  });

  it('sanitizes bad language values and notifies only on a real change', () => {
    expect(sanitizeLanguage('fr')).toBe('en');
    expect(sanitizeLanguage(undefined)).toBe('en');
    let calls = 0;
    onLanguageChange(() => calls++);
    setLanguage('en');
    expect(calls).toBe(0);
    setLanguage('th');
    expect(calls).toBe(1);
    expect(getLanguage()).toBe('th');
    setLanguage('xx' as never);
    expect(getLanguage()).toBe('en');
  });

  it('lists both languages, each labelled in itself', () => {
    expect(LANGUAGES.map((l) => l.id)).toEqual(['en', 'th']);
    expect(LANGUAGES.map((l) => l.label)).toEqual(['English', 'ไทย']);
  });

  it('stores the language in settings, with a default and sanitizing', () => {
    expect(DEFAULT_SETTINGS.language).toBe('en');
    expect(sanitizeSettings({ language: 'th' }).language).toBe('th');
    expect(sanitizeSettings({ language: 'zz' }).language).toBe('en');
    const store = new SettingsStore(null);
    store.update({ language: 'th' });
    expect(store.value.language).toBe('th');
  });
});
