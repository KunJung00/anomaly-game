"""Cut the downloaded recordings in sound-inbox/ into the game files in public/assets/audio/.

Run from the project root:  python tools/audio/build_sounds.py   (needs numpy, soundfile, scipy)

Each file is mono, trimmed and faded. Its level is matched to the procedural sound it replaces:
same RMS, but the peak never goes above the procedural peak.
"""
import glob
import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

INBOX = Path('sound-inbox')
OUT = Path('public/assets/audio')

# id: (file, BigSoundBank number or file name, start s, end s, procedural peak, procedural rms, options)
SOUNDS = {
    'SND005': ('water_drip_loop.wav', 1384, 4.30, 8.65, 0.50, 0.0413, {}),
    'SND006': ('rail_rumble_loop.wav', 90, 55.0, 61.0, 0.50, 0.0998, {'loop': 1.0, 'lowpass': 500}),
    'SND007': ('gate_creak.mp3', 303, 0.0, 1.21, 0.50, 0.16, {}),
    'SND009': ('door_knock.mp3', 95, 7.25, 8.45, 0.70, 0.0747, {}),
    'SND010': ('water_flow_loop.wav', 1522, 5.0, 9.4, 0.35, 0.1436, {'drive': 1.5, 'loop': 0.4}),
    'SND004': ('transformer_buzz_loop.wav', 2118, 2.0, 4.3, 0.40, 0.176, {'loop': 0.3}),
    'AMB01': ('train_arrive.mp3', 90, 80.0, 90.0, 1.0, 0.1793, {'fade': (3.0, 1.5)}),
    'AMB08': ('train_depart.mp3', 90, 87.0, 96.0, 1.0, 0.1727, {'fade': (1.0, 4.0)}),
    'AMB07': ('door_creak.mp3', 3211, 0.0, 2.46, 1.0, 0.2798, {'drive': 1.5}),
    'AMB09': ('heartbeat_presence.mp3', 1929, 0.0, 2.2, 1.0, 0.2681, {}),
    'AMB10': ('ghost_whisper.mp3', 3256, 1.5, 3.9, 1.0, 0.156, {'drive': 2.0, 'fade': (0.15, 0.4)}),
    'HEV_SLAM': ('metal_slam.mp3', 2359, 1.08, 2.4, 1.0, 0.1379, {}),
    'HEV_BANG': ('locker_bang.mp3', 2359, 1.08, 1.62, 1.0, 0.1274, {'rate': 1.25}),
    'HEV_RING': ('phone_ring.mp3', 253, 0.0, 1.94, 1.0, 0.3175, {}),
    'HEV_BEEP': ('monitor_beep.mp3', 457, 0.99, 1.19, 1.0, 0.6285, {'fade': (0.005, 0.01)}),
    'HEV_FLAT': ('monitor_flatline.mp3', 1309, 14.0, 17.2, 1.0, 0.6845, {'fade': (0.02, 0.3)}),
    'HEV_GLASS': ('glass_break.mp3', 148, 0.0, 1.3, 1.0, 0.1293, {}),
    'HEV_CLATTER': ('steel_fall.mp3', 1776, 0.05, 1.65, 1.0, 0.1802, {}),
    'HEV_STATIC': ('radio_static.mp3', 310, 3.2, 4.4, 1.0, 0.4175, {'fade': (0.01, 0.08)}),
    'HEV_HISS': ('steam_burst.mp3', 227, 0.0, 1.9, 1.0, 0.2028, {'fade': (0.005, 0.5)}),
    'HBD_A': ('bed_wind_loop.wav', 147, 20.0, 46.0, 0.8, 0.118, {'loop': 2.0, 'rate_out': 16000}),
    'HBD_B': ('bed_vent_loop.wav', 3598, 10.0, 36.0, 0.8, 0.187, {'loop': 2.0, 'lowpass': 900, 'rate_out': 16000}),
    'HBD_COMPRESSOR': ('compressor_loop.wav', 3597, 25.0, 38.0, 0.8, 0.3361, {'drive': 1.5, 'loop': 1.0, 'rate_out': 16000}),
    'HFX_METAL_GROAN': ('metal_groan.mp3', 206, 6.8, 12.3, 0.9, 0.147, {'lowpass': 2500, 'fade': (0.05, 1.5)}),
    'HFX_VENT_WIND': ('duct_wind.mp3', 147, 52.0, 58.5, 0.9, 0.1315, {'fade': (2.0, 2.0)}),
    'HGH_PATIENT': ('patient_breath.mp3', 2195, 0.0, 5.4, 0.9, 0.1349, {'fade': (0.1, 0.4)}),
    'HEV_SWISH': ('curtain_yank.mp3', 'freesound_community-cortinas-101613.mp3', 1.07, 2.45, 1.0, 0.3028, {'drive': 1.0, 'fade': (0.005, 0.3)}),
    'HGH_FACELESS': ('faceless_scream.mp3', 'freesound_community-ghost-creature-*.mp3', 0.03, 2.55, 0.9, 0.2334, {'lowpass': 2200, 'fade': (0.04, 0.3)}),
    'HGH_REFLECTION': ('reflection_moan.mp3', 'freesound_community-creepy-moan-87456.mp3', 0.5, 4.26, 0.9, 0.1331, {'fade': (0.3, 0.4)}),
    'SCR09': ('scare_impact.mp3', 'universfield-sudden-scary-impact-635906.mp3', 0.09, 1.29, 1.0, 0.25, {'fade': (0.02, 0.35)}),
    'HEL_HUM': ('elevator_hum_loop.wav', 1711, 9.0, 19.0, 0.8, 0.3225, {'drive': 1.5, 'loop': 1.0, 'rate_out': 16000}),
    'HEL_DOOR_OPEN': ('elevator_door_open.mp3', 1711, 3.3, 5.9, 0.9, 0.2325, {'fade': (0.03, 0.4)}),
    'HEL_DOOR_CLOSE': ('elevator_door_close.mp3', 1711, 23.7, 26.3, 0.9, 0.2316, {'fade': (0.03, 0.4)}),
    'HEL_RESULT': ('elevator_stop.mp3', 1711, 18.4, 20.6, 0.9, 0.2887, {'fade': (0.05, 0.5)}),
    'HEL_WHISPER_1': ('whisper_1.mp3', 3255, 8.2, 10.6, 0.9, 0.1367, {'drive': 2.0, 'fade': (0.1, 0.3)}),
    'HEL_WHISPER_2': ('whisper_2.mp3', 3255, 12.4, 14.4, 0.9, 0.1113, {'drive': 2.0, 'fade': (0.1, 0.3)}),
    'HEL_WHISPER_3': ('whisper_3.mp3', 3256, 6.8, 9.6, 0.9, 0.1472, {'drive': 2.5, 'fade': (0.1, 0.3)}),
}

# Single footsteps: five steps of a walk on concrete (SFXMint), cut at their measured onsets.
STEP_SOURCE = 'sfxmint-footsteps-concrete-98.wav'
STEP_STARTS = [0.572, 1.158, 1.688, 2.284, 2.801]
STEP_PEAK = 0.9
STEP_RMS = [0.1061, 0.1049, 0.0775, 0.0882, 0.0923]
STEP_LENGTH = 0.40


def load(source):
    """"source" is a Big Sound Bank number, or the file name of a recording from another site."""
    pattern = source if isinstance(source, str) else f'*(ID {source:04d})*.wav'
    found = glob.glob(str(INBOX / pattern))
    if not found:
        raise SystemExit(f'sound-inbox/ has no file matching {pattern}')
    x, sr = sf.read(found[0], always_2d=True)
    return x.mean(axis=1), sr


def level(x, peak, rms, drive=0.0):
    # "drive" squashes the spikes first, so that a quiet recording with a few clicks can get as loud as it should
    if drive:
        x = np.tanh(drive * x / (np.percentile(np.abs(x), 99.5) + 1e-12))
    gain = min(rms / (np.sqrt(np.mean(x ** 2)) + 1e-12), peak / (np.max(np.abs(x)) + 1e-12))
    return x * gain


def fade(x, sr, head, tail):
    a, b = int(head * sr), int(tail * sr)
    x[:a] *= np.linspace(0, 1, a)
    x[len(x) - b:] *= np.linspace(1, 0, b)
    return x


def make_loop(x, sr, seconds):
    """Equal-power crossfade of the tail into the head."""
    n = int(seconds * sr)
    t = np.linspace(0, np.pi / 2, n)
    out = x[:-n].copy()
    out[:n] = x[:n] * np.sin(t) + x[-n:] * np.cos(t)
    return out


def save(name, x, sr):
    path = OUT / name
    if name.endswith('.wav'):
        sf.write(path, x, sr, subtype='PCM_16')
    else:
        sf.write(path, x, sr, format='MP3', subtype='MPEG_LAYER_III')


def build(number, start, end, opts):
    x, sr = load(number)
    x = x[int(start * sr):int(end * sr)].copy()
    if 'lowpass' in opts:
        x = sosfilt(butter(4, opts['lowpass'], fs=sr, output='sos'), x)
    x = x - x.mean()
    rate_out = opts.get('rate_out', 24000)
    # "rate" > 1 plays the cut faster and higher
    x = resample_poly(x, rate_out, int(round(sr * opts.get('rate', 1.0))))
    if 'loop' in opts:
        x = make_loop(x, rate_out, opts['loop'])
    elif not opts.get('no_fade'):
        x = fade(x, rate_out, *opts.get('fade', (0.005, 0.08)))
    return x, rate_out


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    report = {}
    for sound_id, (name, number, start, end, peak, rms, opts) in SOUNDS.items():
        # the drip loop starts and ends in silence: only a tiny fade is needed
        if sound_id == 'SND005':
            opts = {'fade': (0.01, 0.01)}
        x, sr = build(number, start, end, opts)
        x = level(x, peak, rms, opts.get('drive', 0.0))
        save(name, x, sr)
        report[sound_id] = (name, round(len(x) / sr, 2), round(float(np.abs(x).max()), 2), round(float(np.sqrt(np.mean(x ** 2))), 3))

    for n, onset in enumerate(STEP_STARTS):
        start = onset - 0.012
        step, rate = build(STEP_SOURCE, start, start + STEP_LENGTH, {'fade': (0.004, 0.12)})
        step = level(step, STEP_PEAK, STEP_RMS[n])
        name = f'step_concrete_{n + 1}.mp3'
        save(name, step, rate)
        report[f'HFT_CONCRETE_{n + 1}'] = (name, round(len(step) / rate, 2), round(float(np.abs(step).max()), 2), round(float(np.sqrt(np.mean(step ** 2))), 3))

    print(json.dumps(report, indent=0))


if __name__ == '__main__':
    main()
