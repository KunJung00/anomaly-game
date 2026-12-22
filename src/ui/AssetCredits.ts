/**
 * Third-party assets shown on the Credits screen (details and licence notes: ASSET_REGISTER.md).
 * Titles, authors and licence names are proper names, so they are not translated.
 * "Horror SFX Volume 1" is CC BY 4.0: this credit (title, author, link, licence, changes) is required.
 */
export interface AssetCredit {
  readonly title: string;
  readonly author: string;
  readonly url: string;
  readonly licence: string;
  /** What the game uses it for. */
  readonly use: 'sound' | 'model';
}

export const ASSET_CREDITS: readonly AssetCredit[] = [
  { title: 'Horror SFX Volume 1', author: 'ObsydianX', url: 'https://obsydianx.itch.io/horror-sfx-volume-1', licence: 'CC BY 4.0', use: 'sound' },
  { title: 'Dark Tunnel Ambience', author: 'BROOT', url: 'https://brooto.itch.io/tunnel-ambience', licence: 'CC0 1.0', use: 'sound' },
  { title: 'Horror Sound Pack', author: 'Phlegmlee', url: 'https://phlegmlee.itch.io/horror-sound-pack', licence: 'CC0 1.0', use: 'sound' },
  { title: '40 Free PSX Crunchy Footsteps', author: 'Hazard Pay', url: 'https://hazardpay.itch.io/40-free-psx-crunchy-footsteps', licence: 'royalty free', use: 'sound' },
  { title: 'Big Sound Bank', author: 'Joseph Sardin', url: 'https://bigsoundbank.com', licence: 'CC0 1.0', use: 'sound' },
  { title: 'SFXMint', author: 'SFXMint', url: 'https://sfxmint.com/license', licence: 'CC0 1.0', use: 'sound' },
  { title: 'Pixabay Sound Effects', author: 'universfield, freesound_community', url: 'https://pixabay.com/service/license-summary/', licence: 'Pixabay Content License', use: 'sound' },
  { title: 'Free Modular 3D Hospital Environment', author: 'Madduck', url: 'https://madduck.itch.io/modular-3d-hospital-environment', licence: 'free for commercial use', use: 'model' },
  { title: 'Metro (PSX)', author: 'Elbolilloduro', url: 'https://elbolilloduro.itch.io/metro', licence: 'CC0 1.0', use: 'model' },
];

/** One line of the Credits screen. */
export function creditLine(c: AssetCredit): string {
  return `"${c.title}" by ${c.author} — ${c.licence} — ${c.url}`;
}
