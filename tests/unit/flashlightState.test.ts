import { describe, expect, it } from 'vitest';
import { DEFAULT_FLASHLIGHT_CONFIG, FlashlightState } from '../../src/player/FlashlightState';
import type { FlashlightConfig } from '../../src/player/FlashlightState';

const cfg = (over: Partial<FlashlightConfig> = {}): FlashlightConfig => ({ ...DEFAULT_FLASHLIGHT_CONFIG, quietSeconds: 0, ...over });
const run = (s: FlashlightState, seconds: number, ghost: number | null = null, step = 0.05): void => {
  for (let t = 0; t < seconds; t += step) s.update(step, ghost);
};

describe('FlashlightState', () => {
  it('starts on, at full level', () => {
    const s = new FlashlightState(cfg(), () => 0.99);
    expect(s.phase).toBe('on');
    expect(s.level).toBe(1);
  });

  it('never malfunctions when the dice never hit', () => {
    const s = new FlashlightState(cfg(), () => 0.999999);
    run(s, 3600);
    expect(s.phase).toBe('on');
  });

  it('a random malfunction flickers, then stays off with no automatic recovery', () => {
    const s = new FlashlightState(cfg({ randomMeanSeconds: 0.01 }), () => 0);
    run(s, 0.1);
    expect(s.phase).toBe('flickering');
    expect(s.source).toBe('random');
    run(s, 5);
    expect(s.phase).toBe('off');
    expect(s.level).toBe(0);
    run(s, 600); // no countdown, no forced recovery
    expect(s.phase).toBe('off');
    expect(s.needsRecovery).toBe(true);
  });

  it('one press starts the recovery and the light comes back on by itself', () => {
    const s = new FlashlightState(cfg(), () => 0.5);
    expect(s.triggerScripted()).toBe(true);
    run(s, 2);
    expect(s.phase).toBe('off');
    expect(s.pressRecover()).toBe(true);
    expect(s.phase).toBe('recovering');
    run(s, 2);
    expect(s.phase).toBe('on');
    expect(s.level).toBe(1);
  });

  it('ignores the recovery button while the light is on, flickering or recovering', () => {
    const s = new FlashlightState(cfg(), () => 0.5);
    expect(s.pressRecover()).toBe(false);
    s.triggerScripted();
    expect(s.pressRecover()).toBe(false); // flickering
    run(s, 2);
    s.pressRecover();
    expect(s.pressRecover()).toBe(false); // already recovering
  });

  it('a scripted malfunction only works while the light is on', () => {
    const s = new FlashlightState(cfg(), () => 0.5);
    expect(s.triggerScripted()).toBe(true);
    expect(s.triggerScripted()).toBe(false);
    expect(s.source).toBe('scripted');
  });

  it('can fail when a ghost is close, but not when it is far or absent', () => {
    const far = new FlashlightState(cfg({ proximityChancePerSecond: 100 }), () => 0.5);
    run(far, 10, 40);
    run(far, 10, null);
    expect(far.phase).toBe('on');
    const near = new FlashlightState(cfg({ proximityChancePerSecond: 100 }), () => 0.001);
    run(near, 1, 3);
    expect(near.source).toBe('proximity');
    expect(near.phase).not.toBe('on');
  });

  it('keeps quiet for a while after a recovery', () => {
    let dice = 0.5; // no random hit while setting up
    const s = new FlashlightState(cfg({ quietSeconds: 30, randomMeanSeconds: 0.01 }), () => dice);
    s.triggerScripted();
    run(s, 2);
    s.pressRecover();
    run(s, 2);
    expect(s.phase).toBe('on');
    dice = 0; // from now on every roll would hit, but the quiet time still holds
    run(s, 25);
    expect(s.phase).toBe('on');
    run(s, 6);
    expect(s.phase).not.toBe('on');
  });

  it('reports a malfunction to the listener', () => {
    const s = new FlashlightState(cfg(), () => 0.5);
    const seen: string[] = [];
    s.onMalfunction = (source) => seen.push(source);
    s.triggerScripted();
    expect(seen).toEqual(['scripted']);
  });

  it('flickers while failing, with the level always between 0 and 1', () => {
    const s = new FlashlightState(cfg(), () => 0.5);
    s.triggerScripted();
    const levels = new Set<number>();
    for (let t = 0; t < 0.9; t += 0.01) {
      s.update(0.01, null);
      expect(s.level).toBeGreaterThanOrEqual(0);
      expect(s.level).toBeLessThanOrEqual(1);
      levels.add(Math.round(s.level * 100));
    }
    expect(levels.size).toBeGreaterThan(2);
  });
});
