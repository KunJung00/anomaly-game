import type { TranslationKey } from '../i18n/en';
import type { KeyValueStorage } from './Settings';

/** One page of the intro: a title and a few lines of text (translation keys). */
export interface IntroPage {
  title: TranslationKey;
  lines: TranslationKey[];
}

/** Story first, then how to play. */
export const INTRO_PAGES: readonly IntroPage[] = [
  { title: 'intro.story.title', lines: ['intro.story.1', 'intro.story.2', 'intro.story.3'] },
  { title: 'intro.goal.title', lines: ['intro.goal.1', 'intro.goal.2', 'intro.goal.3'] },
  { title: 'intro.controls.title', lines: ['intro.controls.1', 'intro.controls.2', 'intro.controls.3'] },
  { title: 'intro.decide.title', lines: ['intro.decide.1', 'intro.decide.2', 'intro.decide.3'] },
];

const SEEN_KEY = 'anomaly-game.introSeen';

/** Whether the player already saw (or skipped) the intro on this device. */
export function introSeen(storage: KeyValueStorage | null): boolean {
  try {
    return storage?.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markIntroSeen(storage: KeyValueStorage | null): void {
  try {
    storage?.setItem(SEEN_KEY, '1');
  } catch {
    /* storage may be blocked: the intro will simply show again next time */
  }
}
