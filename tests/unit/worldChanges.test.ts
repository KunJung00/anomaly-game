import { describe, expect, it } from 'vitest';
import { ANOMALY_DEFINITIONS } from '../../src/anomalies/AnomalyDatabase';
import { AnomalyManager } from '../../src/anomalies/AnomalyManager';
import type { AnomalyTargets } from '../../src/anomalies/AnomalyManager';
import { anomalyChange, decoyChange, normalPatchOf } from '../../src/anomalies/AnomalyPatches';
import { ANOMALY_SOUNDS } from '../../src/anomalies/AnomalySounds';
import type { SoundCue, SoundEffects } from '../../src/audio/SoundTypes';
import { DEFAULT_RULES } from '../../src/gameplay/GameRules';
import type { GameRules } from '../../src/gameplay/GameRules';
import { MultiplayerGame } from '../../src/multiplayer/MultiplayerGame';
import { PROP_PLACEMENTS } from '../../src/world/maps/abandoned-station/StationProps';
import type { PropStatePatch } from '../../src/world/props/PropState';
import { PROP_TYPES } from '../../src/world/props/PropTypes';

/** In-memory stand-in for the scene (same rules as StationProps: apply sets fields, normal comes from the placement). */
class FakeTargets implements AnomalyTargets {
  state = new Map<string, PropStatePatch>();
  brokenApply = false;
  constructor() {
    for (const p of PROP_PLACEMENTS) if (PROP_TYPES[p.type].targetable) this.state.set(p.id, normalPatchOf(p.id));
  }
  normalPatch = normalPatchOf;
  positionOf(): { x: number; y: number; z: number } {
    return { x: 0, y: 0, z: 0 };
  }
  applyPatch(id: string, patch: PropStatePatch): void {
    const cur = this.state.get(id);
    if (!cur) throw new Error(`Unknown target ID: ${id}`);
    if (this.brokenApply) return;
    this.state.set(id, { ...cur, ...patch, faces: { ...cur.faces, ...patch.faces } });
  }
  restoreNormal(id: string): void {
    this.state.set(id, normalPatchOf(id));
  }
  mismatches(id: string, patch: PropStatePatch): string[] {
    const cur = this.state.get(id);
    const want = { ...cur, ...patch, faces: { ...cur?.faces, ...patch.faces } };
    return JSON.stringify(cur) === JSON.stringify(want) ? [] : ['differs'];
  }
  isNormal(id: string): boolean {
    return JSON.stringify(this.state.get(id)) === JSON.stringify(normalPatchOf(id));
  }
  nonNormalTargets(): string[] {
    return [...this.state.keys()].filter((id) => !this.isNormal(id));
  }
}

class FakeSound implements SoundEffects {
  playing = new Map<string, SoundCue>();
  startCue(key: string, cue: SoundCue): void {
    this.playing.set(key, cue);
  }
  stopCue(key: string): void {
    this.playing.delete(key);
  }
  isCuePlaying(key: string): boolean {
    return this.playing.has(key);
  }
}

const usable = ANOMALY_DEFINITIONS.filter((d) => d.enabled && d.multiplayerSupported);

/** The structure of a value: keys and types, not values. */
function shape(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(shape);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)]));
  return typeof v;
}

function rules(over: Partial<GameRules> = {}): GameRules {
  return { ...DEFAULT_RULES, totalRounds: 5, startingLives: 3, anomalyChance: 1, seed: 11, ...over };
}

describe('world changes built by the server', () => {
  it('every usable anomaly gives a complete patch that survives JSON and equals what activate does', () => {
    expect(usable.length).toBeGreaterThan(0);
    for (const def of usable) {
      const change = anomalyChange(def);
      expect(Object.keys(change.patch).sort(), def.id).toEqual(['faces', 'variant', 'visible', 'yawOffset']);
      expect(change.targetId).toBe(def.targetId);
      expect(change.cue, def.id).toEqual(ANOMALY_SOUNDS[def.id]?.cue ?? null);
      expect(JSON.parse(JSON.stringify(change)), def.id).toEqual(change);

      const viaActivate = new FakeTargets();
      const viaChange = new FakeTargets();
      new AnomalyManager(ANOMALY_DEFINITIONS, viaActivate, undefined, new FakeSound()).activate(def.id);
      const r = new AnomalyManager(ANOMALY_DEFINITIONS, viaChange, undefined, new FakeSound()).applyChange(JSON.parse(JSON.stringify(change)));
      expect(r.ok, `${def.id}: ${JSON.stringify(r)}`).toBe(true);
      expect(viaChange.state.get(def.targetId), def.id).toEqual(viaActivate.state.get(def.targetId));
      // A visual anomaly really changes the target; a sound-only one keeps it normal.
      expect(viaChange.isNormal(def.targetId), def.id).toBe(Boolean(ANOMALY_SOUNDS[def.id]?.soundOnly));
    }
  });

  it('a decoy is the normal state of its target and changes nothing', () => {
    for (const def of usable) {
      const decoy = decoyChange(def.targetId);
      const targets = new FakeTargets();
      const manager = new AnomalyManager(ANOMALY_DEFINITIONS, targets, undefined, null);
      expect(manager.applyChange(decoy), def.id).toEqual({ ok: true });
      expect(targets.isNormal(def.targetId), def.id).toBe(true);
      expect(decoy.cue).toBeNull();
      expect(shape(decoy.patch)).toEqual(shape(normalPatchOf(def.targetId)));
    }
  });

  it('applyChange: unknown target, failed verification and a sound without audio are reported and leave the world normal', () => {
    const targets = new FakeTargets();
    const manager = new AnomalyManager(ANOMALY_DEFINITIONS, targets, undefined, null);
    expect(manager.applyChange({ targetId: 'NOPE', patch: {}, cue: null }).ok).toBe(false);

    const broken = new FakeTargets();
    broken.brokenApply = true;
    const sample = anomalyChange(usable.find((d) => !ANOMALY_SOUNDS[d.id]) as (typeof usable)[number]);
    expect(new AnomalyManager(ANOMALY_DEFINITIONS, broken, undefined, null).applyChange(sample).ok).toBe(false);
    expect(broken.nonNormalTargets()).toEqual([]);

    const soundOnly = usable.find((d) => ANOMALY_SOUNDS[d.id]?.soundOnly) as (typeof usable)[number];
    expect(manager.applyChange(anomalyChange(soundOnly)).ok).toBe(false);
    expect(targets.nonNormalTargets()).toEqual([]);
  });

  it('reset restores changed targets and stops their sounds', () => {
    const targets = new FakeTargets();
    const sound = new FakeSound();
    const manager = new AnomalyManager(ANOMALY_DEFINITIONS, targets, undefined, sound);
    const withSound = usable.find((d) => ANOMALY_SOUNDS[d.id] && !ANOMALY_SOUNDS[d.id]?.soundOnly) as (typeof usable)[number];
    expect(manager.applyChange(anomalyChange(withSound)).ok).toBe(true);
    expect(targets.nonNormalTargets()).toEqual([withSound.targetId]);
    expect(sound.playing.size).toBe(1);
    expect(manager.reset()).toEqual({ ok: true });
    expect(targets.nonNormalTargets()).toEqual([]);
    expect(sound.playing.size).toBe(0);
  });
});

describe('roundStart does not reveal the round', () => {
  const rounds = (g: MultiplayerGame) => g.roundStart();

  it('has exactly one change with the same structure in an anomaly round and in a round without one', () => {
    const withAnomaly = new MultiplayerGame(rules({ anomalyChance: 1 }), ['p1', 'p2'], 0);
    const without = new MultiplayerGame(rules({ anomalyChance: 0 }), ['p1', 'p2'], 0);
    expect(withAnomaly.currentAnomalyId).not.toBeNull();
    expect(without.currentAnomalyId).toBeNull();
    expect(rounds(withAnomaly).world).toHaveLength(1);
    expect(rounds(without).world).toHaveLength(1);
    const topKeys = (m: ReturnType<typeof rounds>) => ({
      message: Object.keys(m).sort(),
      change: Object.keys(m.world[0] ?? {}).sort(),
      patch: Object.keys(m.world[0]?.patch ?? {}).sort(),
    });
    expect(topKeys(rounds(withAnomaly))).toEqual(topKeys(rounds(without)));
    expect(topKeys(rounds(without)).patch).toEqual(['faces', 'variant', 'visible', 'yawOffset']);
  });

  it('contains no anomaly id, name, category or flag, in either kind of round', () => {
    for (const chance of [0, 1]) {
      const g = new MultiplayerGame(rules({ anomalyChance: chance, seed: 3 }), ['p1', 'p2'], 0);
      const text = JSON.stringify(g.roundStart());
      expect(text).not.toMatch(/AN\d{3}/);
      expect(text).not.toContain('anomalyId');
      for (const d of ANOMALY_DEFINITIONS) expect(text).not.toContain(d.name);
      for (const word of ['hadAnomaly', 'isAnomaly', 'primaryType', 'decoy']) expect(text).not.toContain(word);
    }
  });

  it('the decoy of a round is stable across repeated roundStart calls (a reconnecting player)', () => {
    const g = new MultiplayerGame(rules({ anomalyChance: 0, seed: 3 }), ['p1', 'p2'], 0);
    const first = JSON.stringify(g.roundStart());
    expect(JSON.stringify(g.roundStart())).toBe(first);
    expect(JSON.stringify(g.roundStart())).toBe(first);
  });

  it('decoys use their own random stream: the anomalies a seed produces do not depend on how often roundStart is built', () => {
    const picks = (extraCalls: number): Array<string | null> => {
      const g = new MultiplayerGame(rules({ anomalyChance: 0.5, seed: 9, totalRounds: 6, startingLives: 9 }), ['p1', 'p2'], 0);
      const out: Array<string | null> = [];
      for (let i = 0; i < 5 && !g.isFinished; i++) {
        for (let k = 0; k < extraCalls; k++) g.roundStart();
        out.push(g.currentAnomalyId);
        const truth = g.currentAnomalyId !== null ? 'anomaly' : 'normal';
        for (const p of ['p1', 'p2']) g.submitDecision(p, g.roundId, truth, true, 0);
        for (const p of ['p1', 'p2']) g.continueRound(p, g.roundId);
      }
      return out;
    };
    const base = picks(1);
    expect(picks(4)).toEqual(base);
    expect(base.some((x) => x === null)).toBe(true);
    expect(base.some((x) => x !== null)).toBe(true);
  });
});
