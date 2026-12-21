/**
 * Recorded sounds from free asset packs (sources and licences: ASSET_REGISTER.md and the Credits screen).
 *
 * A recorded sound takes the id of the procedural sound it replaces (SND..., AMB..., SCR...). The procedural
 * sound plays until the file has loaded and decoded, and keeps playing when loading fails, so the game never
 * goes silent because of a missing file. `HSP01` has no procedural version: it is silent until it loads.
 *
 * Files live in `public/assets/audio/`. They are mono, trimmed and peak-normalised to the level of the sound
 * they replace (SND: -6 dBFS, the others: -1 dBFS); the original packs are not shipped.
 */
export interface RecordedSoundDef {
  /** Id of the sound this file replaces (or a new id, see `HSP01`). */
  readonly id: string;
  readonly file: string;
  /** Pack it was made from (see ASSET_REGISTER.md). */
  readonly pack: 'tunnel-ambience' | 'horror-sound-pack' | 'psx-footsteps' | 'horror-sfx-vol1';
}

export const RECORDED_SOUNDS: readonly RecordedSoundDef[] = [
  { id: 'SND001', file: 'subway_tunnel_loop.wav', pack: 'tunnel-ambience' },
  { id: 'SND003', file: 'stall_footsteps.mp3', pack: 'psx-footsteps' },
  { id: 'AMB05', file: 'far_footsteps.mp3', pack: 'horror-sound-pack' },
  { id: 'AMB06', file: 'tunnel_wind.mp3', pack: 'tunnel-ambience' },
  { id: 'AMB11', file: 'ghost_piano.mp3', pack: 'horror-sfx-vol1' },
  { id: 'AMB13', file: 'ghost_sting.mp3', pack: 'horror-sfx-vol1' },
  { id: 'SCR07', file: 'scare_low_stinger.mp3', pack: 'horror-sfx-vol1' },
  { id: 'SCR08', file: 'scare_close_stinger.mp3', pack: 'horror-sfx-vol1' },
  { id: 'SCR09', file: 'scare_impact.mp3', pack: 'horror-sfx-vol1' },
  { id: 'HSP01', file: 'hospital_ambience.mp3', pack: 'horror-sound-pack' },
];

export function recordedSoundUrl(file: string, base: string): string {
  return `${base}assets/audio/${file}`;
}

interface Bank {
  readonly buffers: Map<string, AudioBuffer>;
  readonly ready: Promise<void>;
}

const banks = new WeakMap<BaseAudioContext, Bank>();

/**
 * Fetch and decode every recorded sound for this audio context (once per context). Resolves when all files
 * have loaded or failed; a failed file is skipped. Does nothing where fetch or decoding is unavailable (tests).
 */
export function loadRecordedSounds(ctx: BaseAudioContext, base: string = import.meta.env.BASE_URL): Promise<void> {
  const existing = banks.get(ctx);
  if (existing) return existing.ready;
  const buffers = new Map<string, AudioBuffer>();
  const canLoad = typeof fetch === 'function' && typeof ctx.decodeAudioData === 'function';
  const ready = canLoad
    ? Promise.all(
        RECORDED_SOUNDS.map(async (def) => {
          try {
            const res = await fetch(recordedSoundUrl(def.file, base));
            if (!res.ok) return;
            buffers.set(def.id, await ctx.decodeAudioData(await res.arrayBuffer()));
          } catch {
            /* keep the procedural sound */
          }
        }),
      ).then(() => undefined)
    : Promise.resolve();
  banks.set(ctx, { buffers, ready });
  return ready;
}

/** The decoded recording for a sound id, or null (not recorded, not loaded yet, or failed). */
export function recordedBuffer(ctx: BaseAudioContext, id: string): AudioBuffer | null {
  return banks.get(ctx)?.buffers.get(id) ?? null;
}
