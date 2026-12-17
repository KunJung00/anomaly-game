import { describe, expect, it } from 'vitest';
import { ANOMALY_BEHAVIORS } from '../../src/anomalies/AnomalyBehavior';
import { ANOMALY_DEFINITIONS } from '../../src/anomalies/AnomalyDatabase';
import { ANOMALY_SOUNDS } from '../../src/anomalies/AnomalySounds';
import { AnomalyManager } from '../../src/anomalies/AnomalyManager';
import type { AnomalyTargets } from '../../src/anomalies/AnomalyManager';
import { PROP_PLACEMENTS } from '../../src/world/maps/abandoned-station/StationProps';
import { PROP_TYPES } from '../../src/world/props/PropTypes';
import type { PropStatePatch } from '../../src/world/props/PropState';
import type { SoundCue, SoundEffects } from '../../src/audio/SoundTypes';

const placements = new Map(PROP_PLACEMENTS.map((p) => [p.id, p]));

function normalPatch(id: string): PropStatePatch {
  const p = placements.get(id);
  if (!p) throw new Error(`unknown ${id}`);
  const faces: Record<number, never> = {};
  (p.content ?? []).forEach((c, i) => ((faces as Record<number, unknown>)[i] = c));
  return { visible: !p.startHidden, yawOffset: 0, variant: 'default', faces };
}

/** In-memory stand-in for the scene: stores a state per target. */
class FakeTargets implements AnomalyTargets {
  state = new Map<string, PropStatePatch>();
  brokenApply = false;
  constructor() {
    for (const p of PROP_PLACEMENTS) if (PROP_TYPES[p.type].targetable) this.state.set(p.id, normalPatch(p.id));
  }
  normalPatch = normalPatch;
  positionOf(): { x: number; y: number; z: number } {
    return { x: 1, y: 1, z: 1 };
  }
  applyPatch(id: string, patch: PropStatePatch): void {
    const cur = this.state.get(id);
    if (!cur) throw new Error(`Unknown target ID: ${id}`);
    if (this.brokenApply) return;
    this.state.set(id, { ...cur, ...patch, faces: { ...cur.faces, ...patch.faces } });
  }
  restoreNormal(id: string): void {
    this.state.set(id, normalPatch(id));
  }
  mismatches(id: string, patch: PropStatePatch): string[] {
    const cur = JSON.stringify({ ...this.state.get(id), faces: this.state.get(id)?.faces });
    const want = JSON.stringify({ ...this.state.get(id), ...patch, faces: { ...this.state.get(id)?.faces, ...patch.faces } });
    return cur === want ? [] : ['differs'];
  }
  isNormal(id: string): boolean {
    return JSON.stringify(this.state.get(id)) === JSON.stringify(normalPatch(id));
  }
  nonNormalTargets(): string[] {
    return [...this.state.keys()].filter((id) => !this.isNormal(id));
  }
}

class FakeSound implements SoundEffects {
  playing = new Map<string, SoundCue>();
  refuseStart = false;
  startCue(key: string, cue: SoundCue): void {
    if (!this.refuseStart) this.playing.set(key, cue);
  }
  stopCue(key: string): void {
    this.playing.delete(key);
  }
  isCuePlaying(key: string): boolean {
    return this.playing.has(key);
  }
}

describe('anomaly behaviours', () => {
  it('exist for every enabled anomaly and for no disabled one', () => {
    for (const a of ANOMALY_DEFINITIONS) {
      expect(Boolean(ANOMALY_BEHAVIORS[a.id]), a.id).toBe(a.enabled);
    }
  });

  it('change the target, and only use variants and faces the prop has', () => {
    for (const a of ANOMALY_DEFINITIONS.filter((x) => x.enabled)) {
      const p = placements.get(a.targetId)!;
      const type = PROP_TYPES[p.type];
      const patch = ANOMALY_BEHAVIORS[a.id]!(normalPatch(a.targetId));
      if (ANOMALY_SOUNDS[a.id]?.soundOnly) {
        expect(Object.keys(patch), a.id).toEqual([]);
        continue;
      }
      expect(JSON.stringify(patch), a.id).not.toBe(JSON.stringify(normalPatch(a.targetId)));
      if (patch.variant) expect(Object.keys(type.variants ?? {}), a.id).toContain(patch.variant);
      for (const i of Object.keys(patch.faces ?? {})) expect(type.faces?.[Number(i)], `${a.id} face ${i}`).toBeDefined();
    }
  });
});

describe('AnomalyManager', () => {
  it('activates, verifies and restores every enabled anomaly one at a time', () => {
    for (const a of ANOMALY_DEFINITIONS.filter((x) => x.enabled)) {
      const t = new FakeTargets();
      const m = new AnomalyManager(ANOMALY_DEFINITIONS, t, undefined, new FakeSound());
      expect(m.activate(a.id), a.id).toEqual({ ok: true });
      if (!ANOMALY_SOUNDS[a.id]?.soundOnly) expect(t.isNormal(a.targetId), a.id).toBe(false);
      expect(m.deactivate(a.id)).toEqual({ ok: true });
      expect(t.nonNormalTargets()).toEqual([]);
    }
  });

  it('refuses disabled, unknown and duplicate anomalies', () => {
    const defs = ANOMALY_DEFINITIONS.map((d) => (d.id === 'AN013' ? { ...d, enabled: false } : d));
    const m = new AnomalyManager(defs, new FakeTargets(), undefined, new FakeSound());
    expect(m.activate('AN013').ok).toBe(false);
    expect(m.activate('AN999').ok).toBe(false);
    expect(m.activate('AN004').ok).toBe(true);
    expect(m.activate('AN004').ok).toBe(false);
  });

  it('refuses a second anomaly in the same conflict group', () => {
    const defs = ANOMALY_DEFINITIONS.map((d) => (d.id === 'AN010' ? { ...d, conflictGroup: 'hall-clock' } : d));
    const m = new AnomalyManager(defs, new FakeTargets());
    expect(m.activate('AN004').ok).toBe(true);
    const r = m.activate('AN010');
    expect(r.ok).toBe(false);
  });

  it('rolls back and reports when the change does not verify', () => {
    const t = new FakeTargets();
    t.brokenApply = true;
    const m = new AnomalyManager(ANOMALY_DEFINITIONS, t);
    const r = m.activate('AN007');
    expect(r.ok).toBe(false);
    expect(m.active).toEqual([]);
    expect(t.nonNormalTargets()).toEqual([]);
  });

  it('reset restores everything and checks no target is left changed', () => {
    const t = new FakeTargets();
    const m = new AnomalyManager(ANOMALY_DEFINITIONS, t);
    m.activate('AN001');
    m.activate('AN004');
    m.activate('AN010');
    expect(t.nonNormalTargets()).toHaveLength(3);
    expect(m.reset()).toEqual({ ok: true });
    expect(m.active).toEqual([]);
    t.state.set('STATION_CLOCK_MAIN', { ...normalPatch('STATION_CLOCK_MAIN'), yawOffset: 1 });
    expect(m.reset().ok).toBe(false);
  });
});

describe('AnomalyManager sounds', () => {
  it('starts the sound with the anomaly and stops it when restored', () => {
    const sound = new FakeSound();
    const m = new AnomalyManager(ANOMALY_DEFINITIONS, new FakeTargets(), undefined, sound);
    expect(m.activate('AN008')).toEqual({ ok: true });
    expect(sound.playing.get('anomaly:AN008')?.soundId).toBe('SND009');
    expect(m.deactivate('AN008')).toEqual({ ok: true });
    expect(sound.playing.size).toBe(0);
  });

  it('keeps visual anomalies with an accompanying sound working and cleans up', () => {
    const sound = new FakeSound();
    const t = new FakeTargets();
    const m = new AnomalyManager(ANOMALY_DEFINITIONS, t, undefined, sound);
    expect(m.activate('AN016').ok).toBe(true);
    expect(sound.playing.has('anomaly:AN016')).toBe(true);
    expect(m.reset()).toEqual({ ok: true });
    expect(sound.playing.size).toBe(0);
    expect(t.nonNormalTargets()).toEqual([]);
  });

  it('refuses sound-only anomalies without an audio system', () => {
    const m = new AnomalyManager(ANOMALY_DEFINITIONS, new FakeTargets());
    expect(m.activate('AN008').ok).toBe(false);
    expect(m.activate('AN004').ok).toBe(true);
  });

  it('rolls back when the sound does not start', () => {
    const sound = new FakeSound();
    sound.refuseStart = true;
    const t = new FakeTargets();
    const m = new AnomalyManager(ANOMALY_DEFINITIONS, t, undefined, sound);
    expect(m.activate('AN013').ok).toBe(false);
    expect(m.active).toEqual([]);
    expect(t.nonNormalTargets()).toEqual([]);
  });
});

