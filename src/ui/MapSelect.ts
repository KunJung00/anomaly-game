import type { MapId } from '../multiplayer/messages/Messages';

/** Menu screens that can be reopened after the page reloads for another map. */
export type ReopenScreen = 'play' | 'multiplayer';

/**
 * The address that loads `map` and reopens `screen`. A map is built once when the page starts, so choosing
 * another one reloads the page. Other parameters are kept.
 */
export function mapUrl(href: string, map: MapId, screen: ReopenScreen): string {
  const url = new URL(href);
  if (map === 'MAP_002') url.searchParams.set('map', 'hospital');
  else url.searchParams.delete('map');
  url.searchParams.set('open', screen);
  return url.toString();
}

export function reopenScreen(search: string): ReopenScreen | null {
  const value = new URLSearchParams(search).get('open');
  return value === 'play' || value === 'multiplayer' ? value : null;
}
