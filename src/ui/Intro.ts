import type { TranslationKey } from '../i18n/en';
import type { MapId } from '../multiplayer/messages/Messages';

/** One page of the intro: a title and a few lines of text (translation keys). */
export interface IntroPage {
  title: TranslationKey;
  lines: TranslationKey[];
}

/**
 * Shown every time a game starts, single player and multiplayer. Every map must have a story, hints on what
 * to look for (never the answer) and how to play.
 */
export const INTRO_PAGES: readonly IntroPage[] = [
  { title: 'intro.story.title', lines: ['intro.story.1', 'intro.story.2', 'intro.story.3'] },
  { title: 'intro.goal.title', lines: ['intro.goal.1', 'intro.goal.2', 'intro.goal.3'] },
  { title: 'intro.hints.title', lines: ['intro.hints.1', 'intro.hints.2', 'intro.hints.3'] },
  { title: 'intro.controls.title', lines: ['intro.controls.1', 'intro.controls.2', 'intro.controls.3'] },
  { title: 'intro.decide.title', lines: ['intro.decide.1', 'intro.decide.2', 'intro.decide.3'] },
];

export const HOSPITAL_INTRO_PAGES: readonly IntroPage[] = [
  { title: 'intro.hospital.story.title', lines: ['intro.hospital.story.1', 'intro.hospital.story.2', 'intro.hospital.story.3'] },
  { title: 'intro.goal.title', lines: ['intro.hospital.goal.1', 'intro.hospital.goal.2', 'intro.hospital.goal.3'] },
  { title: 'intro.hints.title', lines: ['intro.hospital.hints.1', 'intro.hospital.hints.2', 'intro.hospital.hints.3'] },
  { title: 'intro.controls.title', lines: ['intro.controls.1', 'intro.controls.2', 'intro.hospital.controls.3'] },
  { title: 'intro.decide.title', lines: ['intro.hospital.decide.1', 'intro.hospital.decide.2', 'intro.hospital.decide.3'] },
];

export function introPages(map: MapId): readonly IntroPage[] {
  return map === 'MAP_002' ? HOSPITAL_INTRO_PAGES : INTRO_PAGES;
}
