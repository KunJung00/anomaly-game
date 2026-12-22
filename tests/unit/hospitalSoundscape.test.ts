import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioSystem } from '../../src/audio/AudioSystem';
import { HOSPITAL_SOUNDS } from '../../src/audio/hospital/HospitalSounds';
import { BASE_LEVEL, HospitalSoundscape } from '../../src/audio/HospitalSoundscape';
import type { SoundscapeFrame } from '../../src/audio/HospitalSoundscape';

/** Just enough of Web Audio to follow what is connected and what is playing. */
class FakeParam {
  value = 0;
  setTargetAtTime(v: number): void { this.value = v; }
  setValueAtTime(v: number): void { this.value = v; }
  linearRampToValueAtTime(v: number): void { this.value = v; }
  cancelScheduledValues(): void { /* nothing is scheduled */ }
}
class FakeNode {
  readonly gain = new FakeParam();
  readonly pan = new FakeParam();
  readonly frequency = new FakeParam();
  readonly Q = new FakeParam();
  readonly playbackRate = new FakeParam();
  readonly positionX = new FakeParam();
  readonly positionY = new FakeParam();
  readonly positionZ = new FakeParam();
  readonly context: FakeContext;
  readonly kind: string;
  readonly to = new Set<unknown>();
  buffer: { length: number } | null = null;
  loop = false;
  playing = false;
  onended: (() => void) | null = null;
  constructor(context: FakeContext, kind: string) {
    this.context = context;
    this.kind = kind;
    context.nodes.push(this);
  }
  connect(n: unknown): void { this.to.add(n); }
  disconnect(): void { this.to.clear(); }
  start(): void { this.playing = true; }
  stop(when?: number): void { if (when === undefined) this.playing = false; }
}
class FakeContext {
  state = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = {};
  readonly nodes: FakeNode[] = [];
  createGain = (): FakeNode => new FakeNode(this, 'gain');
  createPanner = (): FakeNode => new FakeNode(this, 'panner');
  createStereoPanner = (): FakeNode => new FakeNode(this, 'pan');
  createBiquadFilter = (): FakeNode => new FakeNode(this, 'filter');
  createConvolver = (): FakeNode => new FakeNode(this, 'convolver');
  createBufferSource = (): FakeNode => new FakeNode(this, 'source');
  createBuffer = (_c: number, length: number, rate: number): object => ({ length, duration: length / rate, copyToChannel: () => undefined });
  resume(): Promise<void> { this.state = 'running'; return Promise.resolve(); }
  suspend(): Promise<void> { this.state = 'suspended'; return Promise.resolve(); }
  close(): Promise<void> { this.state = 'closed'; return Promise.resolve(); }
  get playing(): FakeNode[] { return this.nodes.filter((n) => n.playing); }
  get connected(): FakeNode[] { return this.nodes.filter((n) => n.to.size > 0); }
}

const lengthOf = (id: string): number => {
  const d = HOSPITAL_SOUNDS.find((s) => s.id === id);
  return d ? Math.round(d.duration * d.rate) : -1;
};
const frame = (over: Partial<SoundscapeFrame> = {}): SoundscapeFrame => ({ x: 60, y: 5, speed: 0, grounded: true, exploring: true, elevator: { x: 25, y: 7, door: 'closed' }, ...over });

function setup(random: () => number = () => 0.5) {
  const ctx = new FakeContext();
  const input = {};
  const base: number[] = [];
  let live = true;
  const s = new HospitalSoundscape({
    effectsBus: () => (live && ctx.state === 'running' ? ({ context: ctx, input } as unknown as { context: AudioContext; input: AudioNode }) : null),
    setBaseLevel: (level) => base.push(level),
    random,
  });
  const heard = (id: string): FakeNode[] => ctx.playing.filter((n) => n.buffer?.length === lengthOf(id) && !n.loop);
  return { ctx, input, base, s, heard, setLive: (v: boolean) => { live = v; } };
}

describe('HospitalSoundscape', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('waits for sound to be allowed, then sends everything through the effects bus only', () => {
    const { ctx, input, s, setLive } = setup();
    setLive(false);
    s.update(0.016, frame());
    expect(ctx.nodes).toHaveLength(0);
    setLive(true);
    s.update(0.016, frame());
    expect(s.liveSources).toBe(13); // five zones on two sides, two compressors, the motor
    expect(ctx.nodes.filter((n) => n.to.has(input))).toHaveLength(1);
    expect(ctx.nodes.some((n) => n.to.has(ctx.destination))).toBe(false);
  });

  it('lets go of every source and node on stop, and starts again afterwards', () => {
    const { ctx, s, base } = setup();
    s.update(0.016, frame());
    s.ghost('HGH_NURSE', 50, 16, 0.5, 5);
    s.button();
    expect(s.liveSources).toBe(15);
    s.stop();
    expect(s.liveSources).toBe(0);
    expect(ctx.playing).toHaveLength(0);
    expect(ctx.connected).toHaveLength(0);
    expect(base[base.length - 1]).toBe(BASE_LEVEL);
    s.update(0.016, frame());
    expect(s.liveSources).toBe(13);
    s.dispose();
    expect(ctx.connected).toHaveLength(0);
  });

  it('a new round fades the old sounds out and lets go of them', () => {
    const { ctx, s } = setup();
    s.update(0.016, frame());
    s.ghost('HGH_DOCTOR', 6, 60, 0.5, 5);
    s.resetRound();
    s.update(0.016, frame()); // the next round already runs while the last one fades
    expect(ctx.playing.length).toBeGreaterThan(13);
    vi.advanceTimersByTime(500);
    expect(ctx.playing).toHaveLength(13);
    s.resetRound();
    s.stop(); // pausing in the middle of that fade leaves nothing behind either
    expect(ctx.connected).toHaveLength(0);
    expect(ctx.playing).toHaveLength(0);
  });

  it('plays the doors once per movement and stays quiet when a round moves the elevator', () => {
    const { s, heard } = setup();
    s.update(0.016, frame());
    const door = (d: SoundscapeFrame['elevator']['door']): void => s.update(0.016, frame({ elevator: { x: 25, y: 7, door: d } }));
    door('opening');
    door('opening');
    door('open');
    expect(heard('HEL_DOOR_OPEN')).toHaveLength(1);
    door('closing');
    door('closed');
    expect(heard('HEL_DOOR_CLOSE')).toHaveLength(1);
    door('open');
    s.resetRound();
    vi.advanceTimersByTime(500);
    door('closed');
    expect(heard('HEL_DOOR_CLOSE')).toHaveLength(0);
  });

  it('marks the result with one sound from the elevator', () => {
    const { s, heard } = setup();
    s.update(0.016, frame());
    s.update(0.016, frame({ exploring: false }));
    s.update(0.016, frame({ exploring: false }));
    expect(heard('HEL_RESULT')).toHaveLength(1);
  });

  it('whispers only near the elevator, and at moments of its own for each player', () => {
    const whispers = (x: number, y: number, roll: number): number => {
      const { ctx, s } = setup(() => roll);
      for (let t = 0; t < 40; t += 0.1) s.update(0.1, frame({ x, y }));
      const lengths = [1, 2, 3].map((i) => lengthOf(`HEL_WHISPER_${i}`));
      return ctx.nodes.filter((n) => n.kind === 'source' && !n.loop && lengths.includes(n.buffer?.length ?? 0)).length;
    };
    expect(whispers(60, 5, 0.1)).toBe(0);
    const often = whispers(25, 7, 0.1);
    const seldom = whispers(25, 7, 0.9);
    expect(often).toBeGreaterThan(seldom);
    expect(seldom).toBeGreaterThan(0);
  });

  it('walks at the pace of the figure and makes no step in the air', () => {
    const { ctx, s } = setup();
    const steps = (): number => ctx.nodes.filter((n) => n.kind === 'source' && n.buffer?.length === lengthOf('HFT_TILE_1')).length;
    for (let i = 0; i < 120; i++) s.update(1 / 60, frame({ speed: 3 }));
    expect(steps()).toBe(4);
    for (let i = 0; i < 120; i++) s.update(1 / 60, frame({ speed: 3, grounded: false }));
    expect(steps()).toBe(4);
  });
});

describe('AudioSystem.setCueLevel', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is off unless it is called: a cue plays at its own gain', () => {
    const ctx = new FakeContext();
    vi.stubGlobal('AudioContext', function AudioContextStub() { return ctx; });
    const audio = new AudioSystem();
    audio.startCue('bed', { soundId: 'SND001', mode: 'loop', gain: 0.35 }, null);
    audio.unlock();
    const source = ctx.nodes.find((n) => n.kind === 'source') as FakeNode;
    const gain = [...source.to][0] as FakeNode;
    expect(gain.gain.value).toBeCloseTo(0.35, 6);
    audio.setCueLevel('bed', 0.5, 1);
    expect(gain.gain.value).toBeCloseTo(0.175, 6);
    audio.setCueLevel('missing', 0.5);
    audio.dispose();
  });
});
