import { en } from './en';
import type { TranslationKey } from './en';
import { th } from './th';

export type Language = 'en' | 'th';

/** Languages offered in Settings. `label` is written in the language itself, so it is always readable. */
export const LANGUAGES: ReadonlyArray<{ id: Language; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'th', label: 'ไทย' },
];

export const DEFAULT_LANGUAGE: Language = 'en';

export function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'th';
}

/** Any value in, a valid language out. */
export function sanitizeLanguage(value: unknown): Language {
  return isLanguage(value) ? value : DEFAULT_LANGUAGE;
}

const DICTIONARIES: Record<Language, Record<TranslationKey, string>> = { en, th };

let current: Language = DEFAULT_LANGUAGE;
const listeners = new Set<(language: Language) => void>();

export function getLanguage(): Language {
  return current;
}

/** Switch the active language and notify listeners (only when it actually changes). */
export function setLanguage(language: Language): void {
  const next = sanitizeLanguage(language);
  if (next === current) return;
  current = next;
  listeners.forEach((l) => l(current));
}

export function onLanguageChange(listener: (language: Language) => void): void {
  listeners.add(listener);
}

/**
 * Translate a key. `{name}` placeholders are replaced from `params`.
 * Falls back to English, then to the key itself, so a missing string never shows as empty.
 */
export function t(key: TranslationKey, params?: Readonly<Record<string, string | number>>): string {
  const text = DICTIONARIES[current][key] ?? en[key] ?? key;
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

export type { TranslationKey };
