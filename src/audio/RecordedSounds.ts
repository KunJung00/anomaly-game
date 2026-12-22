/**
 * Recorded sounds from free asset packs (sources and licences: ASSET_REGISTER.md and the Credits screen).
 *
 * A recorded sound takes the id of the procedural sound it replaces (SND, AMB, SCR, HEV_, HBD_, HFX_ ...). The procedural
 * sound plays until the file has loaded and decoded, and keeps playing when loading fails, so the game never
 * goes silent because of a missing file. `HSP01` has no procedural version: it is silent until it loads.
 *
 * Files live in `public/assets/audio/`. They are mono, trimmed and peak-normalised to the level of the sound
 * they replace; the original packs are not shipped.
 */
export interface RecordedSoundDef {
  /** Id of the sound this file replaces (or a new id, see `HSP01`). */
  readonly id: string;
  readonly file: string;
  /** Pack it was made from (see ASSET_REGISTER.md). */
  readonly pack: 'tunnel-ambience' | 'horror-sound-pack' | 'psx-footsteps' | 'horror-sfx-vol1' | 'big-sound-bank' | 'sfxmint' | 'pixabay';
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
  { id: 'SCR09', file: 'scare_impact.mp3', pack: 'pixabay' },
  { id: 'HSP01', file: 'hospital_ambience.mp3', pack: 'horror-sound-pack' },
  { id: 'HEV_SWISH', file: 'curtain_yank.mp3', pack: 'pixabay' },
  { id: 'HGH_FACELESS', file: 'faceless_scream.mp3', pack: 'pixabay' },
  { id: 'HGH_REFLECTION', file: 'reflection_moan.mp3', pack: 'pixabay' },
  // Big Sound Bank (cut by tools/audio/build_sounds.py)
  { id: 'SND005', file: 'water_drip_loop.wav', pack: 'big-sound-bank' },
  { id: 'SND006', file: 'rail_rumble_loop.wav', pack: 'big-sound-bank' },
  { id: 'SND007', file: 'gate_creak.mp3', pack: 'big-sound-bank' },
  { id: 'SND009', file: 'door_knock.mp3', pack: 'big-sound-bank' },
  { id: 'SND010', file: 'water_flow_loop.wav', pack: 'big-sound-bank' },
  { id: 'SND004', file: 'transformer_buzz_loop.wav', pack: 'big-sound-bank' },
  { id: 'AMB01', file: 'train_arrive.mp3', pack: 'big-sound-bank' },
  { id: 'AMB08', file: 'train_depart.mp3', pack: 'big-sound-bank' },
  { id: 'AMB07', file: 'door_creak.mp3', pack: 'big-sound-bank' },
  { id: 'AMB09', file: 'heartbeat_presence.mp3', pack: 'big-sound-bank' },
  { id: 'AMB10', file: 'ghost_whisper.mp3', pack: 'big-sound-bank' },
  { id: 'HEV_SLAM', file: 'metal_slam.mp3', pack: 'big-sound-bank' },
  { id: 'HEV_BANG', file: 'locker_bang.mp3', pack: 'big-sound-bank' },
  { id: 'HEV_RING', file: 'phone_ring.mp3', pack: 'big-sound-bank' },
  { id: 'HEV_BEEP', file: 'monitor_beep.mp3', pack: 'big-sound-bank' },
  { id: 'HEV_FLAT', file: 'monitor_flatline.mp3', pack: 'big-sound-bank' },
  { id: 'HEV_GLASS', file: 'glass_break.mp3', pack: 'big-sound-bank' },
  { id: 'HEV_CLATTER', file: 'steel_fall.mp3', pack: 'big-sound-bank' },
  { id: 'HEV_STATIC', file: 'radio_static.mp3', pack: 'big-sound-bank' },
  { id: 'HEV_HISS', file: 'steam_burst.mp3', pack: 'big-sound-bank' },
  { id: 'HBD_A', file: 'bed_wind_loop.wav', pack: 'big-sound-bank' },
  { id: 'HBD_B', file: 'bed_vent_loop.wav', pack: 'big-sound-bank' },
  { id: 'HBD_COMPRESSOR', file: 'compressor_loop.wav', pack: 'big-sound-bank' },
  { id: 'HFX_METAL_GROAN', file: 'metal_groan.mp3', pack: 'big-sound-bank' },
  { id: 'HFX_VENT_WIND', file: 'duct_wind.mp3', pack: 'big-sound-bank' },
  { id: 'HGH_PATIENT', file: 'patient_breath.mp3', pack: 'big-sound-bank' },
  { id: 'HEL_HUM', file: 'elevator_hum_loop.wav', pack: 'big-sound-bank' },
  { id: 'HEL_DOOR_OPEN', file: 'elevator_door_open.mp3', pack: 'big-sound-bank' },
  { id: 'HEL_DOOR_CLOSE', file: 'elevator_door_close.mp3', pack: 'big-sound-bank' },
  { id: 'HEL_RESULT', file: 'elevator_stop.mp3', pack: 'big-sound-bank' },
  { id: 'HEL_WHISPER_1', file: 'whisper_1.mp3', pack: 'big-sound-bank' },
  { id: 'HEL_WHISPER_2', file: 'whisper_2.mp3', pack: 'big-sound-bank' },
  { id: 'HEL_WHISPER_3', file: 'whisper_3.mp3', pack: 'big-sound-bank' },
  { id: 'HFT_CONCRETE_1', file: 'step_concrete_1.mp3', pack: 'sfxmint' },
  { id: 'HFT_CONCRETE_2', file: 'step_concrete_2.mp3', pack: 'sfxmint' },
  { id: 'HFT_CONCRETE_3', file: 'step_concrete_3.mp3', pack: 'sfxmint' },
  { id: 'HFT_CONCRETE_4', file: 'step_concrete_4.mp3', pack: 'sfxmint' },
  { id: 'HFT_CONCRETE_5', file: 'step_concrete_5.mp3', pack: 'sfxmint' },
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
