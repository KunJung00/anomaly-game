import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioSystem } from '../../src/audio/AudioSystem';

class FakeParam {
  value = 1;
  targets: number[] = [];
  cancelled = 0;
  setTargetAtTime(v: number): void {
    this.targets.push(v);
  }
  cancelScheduledValues(): void {
    this.cancelled++;
  }
}
class FakeNode {
  to: FakeNode[] = [];
  gain = new FakeParam();
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
  connect(n: FakeNode): FakeNode {
    this.to.push(n);
    return n;
  }
  disconnect(): void {
    this.to = [];
  }
}
let ctx: FakeCtx;
class FakeCtx {
  currentTime = 0;
  state = 'running';
  sampleRate = 8000;
  destination = new FakeNode();
  listener = {};
  created: FakeNode[] = [];
  constructor() {
    ctx = this;
  }
  createGain(): FakeNode {
    const n = new FakeNode();
    this.created.push(n);
    return n;
  }
  createDynamicsCompressor(): FakeNode {
    const n = new FakeNode();
    this.created.push(n);
    return n;
  }
  createPanner(): FakeNode {
    return new FakeNode();
  }
  createBufferSource(): FakeNode {
    return new FakeNode();
  }
  createBuffer(_c: number, length: number): { copyToChannel(): void; length: number } {
    return { copyToChannel() {}, length };
  }
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.state = 'suspended';
    return Promise.resolve();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
}

function make(): { audio: AudioSystem; duckNode: FakeNode; sfx: FakeNode; master: FakeNode } {
  const audio = new AudioSystem(0.6);
  audio.unlock();
  // graph: sources -> sfx -> duck -> master -> destination (the nodes are created in this order)
  const [master, sfx, duckNode] = ctx.created as [FakeNode, FakeNode, FakeNode];
  return { audio, duckNode, sfx, master };
}

beforeEach(() => {
  (globalThis as unknown as Record<string, unknown>).AudioContext = FakeCtx;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as unknown as Record<string, unknown>).AudioContext;
});

describe('held-breath duck', () => {
  it('builds sfx -> duck (unity) -> master, and changes nothing while no duck is active', () => {
    const { audio, duckNode, sfx, master } = make();
    expect(sfx.to).toEqual([duckNode]);
    expect(duckNode.to).toEqual([master]);
    expect(duckNode.gain.value).toBe(1);
    for (let i = 0; i < 100; i++) {
      ctx.currentTime += 0.016;
      audio.update(0.016);
    }
    expect(duckNode.gain.targets).toEqual([]);
    expect(duckNode.gain.cancelled).toBe(0);
    expect(audio.duckLevel).toBe(1);
  });

  it('dips to the factor, holds, and returns to exactly 1 on its own', () => {
    const { audio, duckNode } = make();
    const h = audio.duck({ factor: 0.25, attackMs: 300, holdMs: 700, releaseMs: 900 });
    expect(h).toBeGreaterThan(0);
    ctx.currentTime = 0.15;
    audio.update(0.15);
    expect(audio.duckLevel).toBeCloseTo(0.625, 3);
    ctx.currentTime = 0.8;
    audio.update(0.65);
    expect(audio.duckLevel).toBeCloseTo(0.25, 3);
    ctx.currentTime = 1.45;
    audio.update(0.65);
    expect(audio.duckLevel).toBeGreaterThan(0.25);
    expect(audio.duckLevel).toBeLessThan(1);
    ctx.currentTime = 2.0;
    audio.update(0.5);
    expect(audio.duckLevel).toBe(1);
    expect(duckNode.gain.value).toBe(1);
  });

  it('overlapping dips: the deepest wins and each one restores on its own', () => {
    const { audio } = make();
    audio.duck({ factor: 0.5, attackMs: 100, holdMs: 1000, releaseMs: 100 });
    audio.duck({ factor: 0.25, attackMs: 100, holdMs: 200, releaseMs: 100 });
    ctx.currentTime = 0.25;
    audio.update(0.25);
    expect(audio.duckLevel).toBeCloseTo(0.25, 3);
    ctx.currentTime = 0.6; // second one is over, first still holds
    audio.update(0.35);
    expect(audio.duckLevel).toBeCloseTo(0.5, 3);
    ctx.currentTime = 2;
    audio.update(1.4);
    expect(audio.duckLevel).toBe(1);
  });

  it('a user volume change during a dip is never lost or overwritten', () => {
    const { audio, duckNode, sfx } = make();
    audio.duck({ factor: 0.25, attackMs: 10, holdMs: 500, releaseMs: 100 });
    audio.setSfxVolume(0.4);
    expect(sfx.gain.value).toBe(0.4);
    ctx.currentTime = 5;
    audio.update(5);
    expect(audio.duckLevel).toBe(1);
    expect(sfx.gain.value).toBe(0.4);
    expect(duckNode.gain.value).toBe(1);
  });

  it('pause, dispose and clearDucks leave nothing ducked', () => {
    const { audio, duckNode } = make();
    audio.duck({ factor: 0.25, attackMs: 10, holdMs: 3000, releaseMs: 100 });
    audio.setPaused(true);
    expect(audio.duckLevel).toBe(1);
    expect(duckNode.gain.value).toBe(1);
    audio.duck({ factor: 0.25, attackMs: 10, holdMs: 3000, releaseMs: 100 });
    audio.clearDucks();
    expect(audio.duckLevel).toBe(1);
    audio.duck({ factor: 0.25, attackMs: 10, holdMs: 3000, releaseMs: 100 });
    audio.dispose();
    expect(audio.duckLevel).toBe(1);
  });

  it('cancelDuck releases softly and then restores exactly', () => {
    const { audio } = make();
    const h = audio.duck({ factor: 0.25, attackMs: 10, holdMs: 3000, releaseMs: 100 });
    ctx.currentTime = 0.5;
    audio.update(0.5);
    expect(audio.duckLevel).toBeCloseTo(0.25, 3);
    audio.cancelDuck(h, 300);
    ctx.currentTime = 0.65;
    audio.update(0.15);
    expect(audio.duckLevel).toBeGreaterThan(0.25);
    expect(audio.duckLevel).toBeLessThan(1);
    ctx.currentTime = 1;
    audio.update(0.35);
    expect(audio.duckLevel).toBe(1);
  });

  it('a hidden tab (no frames) is restored by the failsafe timer', () => {
    const { audio, duckNode } = make();
    audio.duck({ factor: 0.25, attackMs: 100, holdMs: 500, releaseMs: 100 });
    ctx.currentTime = 0.3;
    audio.update(0.3);
    expect(audio.duckLevel).toBeLessThan(1);
    ctx.currentTime = 3; // the audio clock moved on, but update() is never called again (hidden tab)
    vi.advanceTimersByTime(1500);
    expect(audio.duckLevel).toBe(1);
    expect(duckNode.gain.value).toBe(1);
  });

  it('limits: never below 0.25, never longer than 4 s, not possible without running sound', () => {
    const { audio } = make();
    audio.duck({ factor: 0, attackMs: 10, holdMs: 60_000, releaseMs: 10 });
    ctx.currentTime = 0.5;
    audio.update(0.5);
    expect(audio.duckLevel).toBeCloseTo(0.25, 3);
    ctx.currentTime = 4.5;
    audio.update(4);
    expect(audio.duckLevel).toBe(1);
    ctx.state = 'suspended';
    expect(audio.duck({ factor: 0.5, attackMs: 10, holdMs: 10, releaseMs: 10 })).toBe(-1);
    expect(new AudioSystem().duck({ factor: 0.5, attackMs: 1, holdMs: 1, releaseMs: 1 })).toBe(-1);
  });
});

describe('scare bus', () => {
  it('goes through a limiter straight to the master (never through the duck) and follows the scare level', () => {
    const { audio, duckNode, master } = make();
    const bus = audio.scareBus();
    expect(bus).not.toBeNull();
    const input = bus!.input as unknown as FakeNode;
    const limiter = input.to[0] as FakeNode;
    expect(limiter.to).toEqual([master]);
    expect(input.to.includes(duckNode)).toBe(false);
    audio.setScareLevel(0.42);
    expect(input.gain.value).toBe(0.42);
    audio.duck({ factor: 0.25, attackMs: 10, holdMs: 500, releaseMs: 100 });
    expect(input.gain.value).toBe(0.42);
    expect(audio.scareBus()?.input).toBe(bus!.input);
  });

  it('is unavailable when sound is not running', () => {
    expect(new AudioSystem().scareBus()).toBeNull();
    const { audio } = make();
    ctx.state = 'suspended';
    expect(audio.scareBus()).toBeNull();
  });
});
