import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AMBIENT_SOUNDS } from '../../src/ambient/AmbientSounds';
import { HOSPITAL_AMBIENCE } from '../../src/audio/HospitalAudio';
import { HOSPITAL_SOUNDS } from '../../src/audio/hospital/HospitalSounds';
import { loadRecordedSounds, recordedBuffer, RECORDED_SOUNDS } from '../../src/audio/RecordedSounds';
import { SOUND_LIBRARY } from '../../src/audio/SoundLibrary';
import { SCARE_SOUNDS } from '../../src/jumpscare/ScareSounds';
import { ASSET_CREDITS } from '../../src/ui/AssetCredits';
import { EVENT_SOUNDS } from '../../src/world/maps/abandoned-hospital/events/EventSounds';
import { modelScale, PROP_MODELS } from '../../src/world/maps/abandoned-hospital/HospitalPropModels';
import { FOOTPRINTS } from '../../src/world/maps/abandoned-hospital/HospitalProps';
import type { PropKind } from '../../src/world/maps/abandoned-hospital/HospitalProps';
import { STATION_MODELS, stationModelScale } from '../../src/world/maps/abandoned-station/StationPropModels';
import { PROP_TYPES } from '../../src/world/props/PropTypes';
import type { PropTypeId } from '../../src/world/props/PropTypes';

const PACK_TITLES: Record<string, string> = {
  'tunnel-ambience': 'Dark Tunnel Ambience',
  'horror-sound-pack': 'Horror Sound Pack',
  'psx-footsteps': '40 Free PSX Crunchy Footsteps',
  'horror-sfx-vol1': 'Horror SFX Volume 1',
  'big-sound-bank': 'Big Sound Bank',
  sfxmint: 'SFXMint',
  pixabay: 'Pixabay Sound Effects',
};

describe('recorded sounds', () => {
  it('every file is shipped in public/assets/audio, and nothing unused is', () => {
    for (const d of RECORDED_SOUNDS) expect(existsSync(`public/assets/audio/${d.file}`), d.file).toBe(true);
    const shipped = readdirSync('public/assets/audio').filter((f) => !f.startsWith('.'));
    expect(shipped.sort()).toEqual(RECORDED_SOUNDS.map((d) => d.file).sort());
  });

  it('replaces only sounds that exist (HSP01 is the one new id) and each id once', () => {
    const known = new Set([...SOUND_LIBRARY, ...AMBIENT_SOUNDS, ...SCARE_SOUNDS, ...EVENT_SOUNDS, ...HOSPITAL_SOUNDS].map((s) => s.id));
    for (const d of RECORDED_SOUNDS) if (d.id !== 'HSP01') expect(known.has(d.id), d.id).toBe(true);
    expect(new Set(RECORDED_SOUNDS.map((d) => d.id)).size).toBe(RECORDED_SOUNDS.length);
  });

  it('the hospital bed loop uses the recording-only id', () => {
    expect(HOSPITAL_AMBIENCE.map((e) => e.cue.soundId)).toEqual(['HSP01']);
    expect(HOSPITAL_AMBIENCE[0]?.cue.mode).toBe('loop');
  });

  it('keeps the procedural sound when a context cannot decode (nothing loaded, no error)', async () => {
    const ctx = {} as BaseAudioContext;
    await expect(loadRecordedSounds(ctx, '/')).resolves.toBeUndefined();
    expect(recordedBuffer(ctx, 'SND001')).toBeNull();
  });

  it('every pack used is credited', () => {
    const titles = new Set(ASSET_CREDITS.map((c) => c.title));
    for (const d of RECORDED_SOUNDS) expect(titles.has(PACK_TITLES[d.pack] ?? '?'), d.pack).toBe(true);
    expect(ASSET_CREDITS.find((c) => c.title === 'Horror SFX Volume 1')?.licence).toBe('CC BY 4.0');
  });
});

describe('imported prop models', () => {
  it('hospital model files exist and a model scaled to fit stays inside the footprint', () => {
    for (const [kind, def] of Object.entries(PROP_MODELS) as [PropKind, { file: string }][]) {
      expect(existsSync(`public/assets/models/hospital/${def.file}`), def.file).toBe(true);
      const fp = FOOTPRINTS[kind];
      const size = { x: 2.3, y: 1.2, z: 0.8 };
      const s = modelScale(kind, size);
      if (PROP_MODELS[kind]?.fit === 'height') expect(size.y * s).toBeCloseTo(fp.h, 6);
      else {
        expect(size.x * s).toBeLessThanOrEqual(fp.w + 1e-9);
        expect(size.z * s).toBeLessThanOrEqual(fp.d + 1e-9);
      }
    }
  });

  it('station model files exist and are scaled to the prop size', () => {
    for (const [type, def] of Object.entries(STATION_MODELS) as [PropTypeId, { file: string; fit: string }][]) {
      expect(existsSync(`public/assets/models/station/${def.file}`), def.file).toBe(true);
      const size = { x: 2.27, y: 0.95, z: 0.54 };
      const s = stationModelScale(type, size);
      const want = PROP_TYPES[type].size;
      if (def.fit === 'box') {
        expect([size.x * s.x, size.y * s.y, size.z * s.z]).toEqual([want.w, want.h, want.d].map((v) => expect.closeTo(v, 6)));
      } else if (def.fit === 'height') {
        expect(size.y * s.y).toBeCloseTo(want.h, 6);
        expect([s.x, s.z]).toEqual([s.y, s.y]);
      } else {
        expect(size.x * s.x).toBeLessThanOrEqual(want.w + 1e-9);
        expect(size.z * s.z).toBeLessThanOrEqual(want.d + 1e-9);
      }
    }
  });

  it('the platform figure stands on the floor and fits its collider', () => {
    const buf = readFileSync('public/assets/models/station/human_figure.glb');
    const json = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12))) as {
      meshes: { primitives: { attributes: { POSITION: number } }[] }[];
      accessors: { min?: number[]; max?: number[] }[];
    };
    const boxes = json.meshes.flatMap((m) => m.primitives).map((p) => json.accessors[p.attributes.POSITION]!);
    const lo = [0, 1, 2].map((a) => Math.min(...boxes.map((b) => b.min![a]!)));
    const hi = [0, 1, 2].map((a) => Math.max(...boxes.map((b) => b.max![a]!)));
    const want = PROP_TYPES.humanFigure.size;
    const k = want.h / (hi[1]! - lo[1]!);
    expect(Math.abs(lo[1]!)).toBeLessThan(0.01);
    expect((hi[0]! - lo[0]!) * k).toBeLessThan(want.w + 0.06);
    expect((hi[2]! - lo[2]!) * k).toBeLessThan(want.d + 0.06);
  });

  it('models are credited', () => {
    const titles = ASSET_CREDITS.filter((c) => c.use === 'model').map((c) => c.title);
    expect(titles).toEqual(['Free Modular 3D Hospital Environment', 'Metro (PSX)']);
  });
});
