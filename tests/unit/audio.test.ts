import { describe, expect, it } from 'vitest';
import { ANOMALY_SOUNDS } from '../../src/anomalies/AnomalySounds';
import { renderSamples, SOUND_LIBRARY } from '../../src/audio/SoundLibrary';
import { ROUND_START_CUE, STATION_AMBIENCE } from '../../src/audio/StationAudio';

const RATE = 22050;

describe('SoundLibrary', () => {
  it('has SND001-SND008 from the specification', () => {
    const ids = SOUND_LIBRARY.filter((d) => d.source === 'specification').map((d) => d.id);
    expect(ids).toEqual(['SND001', 'SND002', 'SND003', 'SND004', 'SND005', 'SND006', 'SND007', 'SND008']);
  });

  it.each(SOUND_LIBRARY.map((d) => [d.id, d] as const))('%s renders valid, audible, deterministic samples', (id, def) => {
    const a = renderSamples(id, RATE);
    const b = renderSamples(id, RATE);
    expect(a.length).toBeGreaterThanOrEqual(Math.round(def.duration * RATE) - Math.round(0.1 * RATE));
    let peak = 0;
    for (const v of a) {
      expect(Number.isFinite(v)).toBe(true);
      peak = Math.max(peak, Math.abs(v));
    }
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThanOrEqual(1);
    expect(Array.from(a.slice(0, 200))).toEqual(Array.from(b.slice(0, 200)));
  });

  it('loopable sounds start and end without a big jump', () => {
    for (const def of SOUND_LIBRARY.filter((d) => d.loopable && d.id !== 'SND005')) {
      const s = renderSamples(def.id, RATE);
      const jump = Math.abs((s[0] as number) - (s[s.length - 1] as number));
      expect(jump, def.id).toBeLessThan(0.6);
    }
  });

  it('every sound used by ambience or anomalies exists', () => {
    const ids = new Set(SOUND_LIBRARY.map((d) => d.id));
    for (const e of STATION_AMBIENCE) expect(ids.has(e.cue.soundId)).toBe(true);
    for (const s of Object.values(ANOMALY_SOUNDS)) expect(ids.has(s.cue.soundId)).toBe(true);
    expect(ids.has(ROUND_START_CUE.soundId)).toBe(true);
  });

  it('repeating cues have an interval', () => {
    for (const s of Object.values(ANOMALY_SOUNDS)) {
      if (s.cue.mode === 'repeat') expect(s.cue.intervalSec).toBeGreaterThan(0);
    }
  });
});
