import { en } from './en';
import type { TranslationKey } from './en';
import { getLanguage, t } from './I18n';
import { SCENE_TEXT_TH } from './sceneText';

/** Translated anomaly name, or null for an unknown id. */
export function anomalyName(id: string | null | undefined): string | null {
  if (!id) return null;
  const key = `anomaly.${id}.name`;
  return key in en ? t(key as TranslationKey) : null;
}

/** Translated character name; unknown ids are returned as they are. */
export function characterName(id: string): string {
  const key = `character.${id}`;
  return key in en ? t(key as TranslationKey) : id;
}

/** Text to paint on a 3D prop in the current language (English text is the source). */
export function sceneText(text: string): string {
  return getLanguage() === 'th' ? (SCENE_TEXT_TH[text] ?? text) : text;
}

/** Font stack for painted text: Thai-capable fonts first, then any sans-serif. */
export const SCENE_FONT_FAMILY = '"Noto Sans Thai", "Leelawadee UI", Tahoma, sans-serif';
