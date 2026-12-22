import { loadRecordedSounds, recordedBuffer, RECORDED_SOUNDS } from './RecordedSounds';
import { renderSamples, SOUND_LIBRARY } from './SoundLibrary';
import type { SoundCue, SoundEffects, SoundPosition } from './SoundTypes';

interface ActiveCue {
  cue: SoundCue;
  position: SoundPosition | null;
  /** Seconds until the next repeat (mode 'repeat'). */
  timer: number;
  /** Node to stop (loops only), when the audio context is running. */
  stop: (() => void) | null;
  /** Extra level on top of the cue's gain; only `setCueLevel` changes it (1 = the cue as written). */
  level: number;
  /** The loop's gain node while it plays. */
  gain: GainNode | null;
}

/** A "held breath" dip of the ambient and effect sounds (see AudioSystem.duck). */
export interface DuckOptions {
  /** Lowest level reached (0.25 - 1; 1 = no dip). */
  factor: number;
  attackMs: number;
  holdMs: number;
  releaseMs: number;
}

interface DuckEnvelope {
  start: number;
  factor: number;
  attack: number;
  hold: number;
  release: number;
  /** Set when cancelled: the level at that moment, the time, and the release length. */
  cancel: { at: number; from: number; release: number } | null;
}

/** The hardest dip allowed and the longest dip allowed (seconds). */
const MIN_DUCK_FACTOR = 0.25;
const MAX_DUCK_SECONDS = 4;

/**
 * AudioSystem — Web Audio playback of the procedural sound library.
 *
 * Cues are tracked logically from the moment they start, even while the browser
 * keeps the audio context locked (it needs a user gesture); real playback begins
 * when `unlock()` is called from an input event. The server never sends audio:
 * only cue information is shared, each client plays its own copy.
 */
export class AudioSystem implements SoundEffects {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private sfxVolume = 1;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly active = new Map<string, ActiveCue>();
  private volume: number;
  /** Unity-gain node between the effects bus and the master: only ducks change it. */
  private duckNode: GainNode | null = null;
  private readonly ducks = new Map<number, DuckEnvelope>();
  private nextDuckId = 1;
  private appliedDuck = 1;
  /** Scare sounds go through their own bus straight to the master, so a duck never lowers them. */
  private scareIn: GainNode | null = null;
  private scareLevel = 0.35;

  constructor(masterVolume = 0.6) {
    this.volume = masterVolume;
  }

  get contextState(): string {
    return this.ctx?.state ?? 'not created';
  }

  setMasterVolume(volume: number): void {
    this.volume = Math.min(Math.max(volume, 0), 1);
    if (this.master) this.master.gain.value = this.volume;
  }

  setSfxVolume(volume: number): void {
    this.sfxVolume = Math.min(Math.max(volume, 0), 1);
    if (this.sfx) this.sfx.gain.value = this.sfxVolume;
  }

  /** Suspend or resume all sound (pause menu). */
  setPaused(paused: boolean): void {
    // A dip must never survive a pause, a menu or a round change.
    if (paused) this.clearDucks();
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  /** Create/resume the audio context. Call from a user gesture (click or key press). */
  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this.sfx = this.ctx.createGain();
      this.sfx.gain.value = this.sfxVolume;
      this.duckNode = this.ctx.createGain();
      this.duckNode.gain.value = 1;
      this.sfx.connect(this.duckNode);
      this.duckNode.connect(this.master);
      for (const def of SOUND_LIBRARY) {
        const samples = renderSamples(def.id, this.ctx.sampleRate);
        const buffer = this.ctx.createBuffer(1, samples.length, this.ctx.sampleRate);
        buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
        this.buffers.set(def.id, buffer);
      }
      const ctx = this.ctx;
      void loadRecordedSounds(ctx).then(() => this.adoptRecorded(ctx));
    }
    void this.ctx.resume();
    for (const [key, entry] of this.active) {
      if (entry.cue.mode === 'loop' && !entry.stop) this.startLoopNodes(key, entry);
      else if (entry.cue.mode === 'once') this.playOnce(entry);
    }
  }

  /**
   * Use the recorded sounds that loaded in place of the procedural ones (see RecordedSounds). Loops that are
   * already running restart with the recording; a loop that had no buffer yet (HSP01) starts now.
   */
  private adoptRecorded(ctx: AudioContext): void {
    if (this.ctx !== ctx) return;
    const swapped = new Set<string>();
    for (const def of RECORDED_SOUNDS) {
      const buffer = recordedBuffer(ctx, def.id);
      // only the library sounds live in this map; the other systems ask `recordedBuffer` themselves
      if (!buffer || !(def.id.startsWith('SND') || def.id.startsWith('HSP'))) continue;
      this.buffers.set(def.id, buffer);
      swapped.add(def.id);
    }
    for (const [key, entry] of this.active) {
      if (entry.cue.mode !== 'loop' || !swapped.has(entry.cue.soundId)) continue;
      entry.stop?.();
      entry.stop = null;
      if (ctx.state !== 'closed') this.startLoopNodes(key, entry);
    }
  }

  /** Position the listener at the player; `yaw` is the camera yaw. */
  setListener(x: number, y: number, z: number, yaw: number): void {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = x;
      l.positionY.value = y;
      l.positionZ.value = z;
      l.forwardX.value = -Math.sin(yaw);
      l.forwardY.value = 0;
      l.forwardZ.value = -Math.cos(yaw);
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    }
  }

  startCue(key: string, cue: SoundCue, position: SoundPosition | null): void {
    this.stopCue(key);
    const entry: ActiveCue = { cue, position, timer: cue.intervalSec ?? 5, stop: null, level: 1, gain: null };
    this.active.set(key, entry);
    if (!this.ctx || this.ctx.state === 'closed') return;
    if (cue.mode === 'loop') this.startLoopNodes(key, entry);
    else if (cue.mode === 'once') this.playOnce(entry);
    else this.playOnce(entry);
  }

  stopCue(key: string): void {
    const entry = this.active.get(key);
    entry?.stop?.();
    this.active.delete(key);
  }

  /**
   * Optional: fade a running cue to `level` (0 to 1, times the cue's own gain) over `seconds`. MAP_002 uses it to let its bed
   * sink into silence. A cue nobody calls this for plays exactly as its data says.
   */
  setCueLevel(key: string, level: number, seconds = 0): void {
    const entry = this.active.get(key);
    if (!entry) return;
    entry.level = Math.min(Math.max(level, 0), 1);
    if (!entry.gain || !this.ctx) return;
    const now = this.ctx.currentTime;
    const param = entry.gain.gain;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime((entry.cue.gain ?? 1) * entry.level, now + Math.max(seconds, 0.02));
  }

  isCuePlaying(key: string): boolean {
    return this.active.has(key);
  }

  /** Advance repeating cues. `dt` in seconds. */
  update(dt: number): void {
    if (this.ducks.size > 0 || this.appliedDuck !== 1) this.applyDucks();
    for (const entry of this.active.values()) {
      if (entry.cue.mode !== 'repeat') continue;
      entry.timer -= dt;
      if (entry.timer <= 0) {
        entry.timer += entry.cue.intervalSec ?? 5;
        this.playOnce(entry);
      }
    }
  }

  /**
   * Dip the ambient and effect sounds for a moment ("held breath"). Returns a handle, or -1 when sound is
   * not running. Several dips may overlap: the deepest one wins, and each ends on its own, so the level
   * is always computed from the dips that are still active (nothing stores an "original" volume).
   */
  duck(options: DuckOptions): number {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.duckNode) return -1;
    const attack = Math.max(options.attackMs, 1) / 1000;
    const release = Math.max(options.releaseMs, 1) / 1000;
    const hold = Math.min(Math.max(options.holdMs, 0) / 1000, Math.max(MAX_DUCK_SECONDS - attack - release, 0));
    const id = this.nextDuckId++;
    this.ducks.set(id, { start: ctx.currentTime, factor: Math.min(Math.max(options.factor, MIN_DUCK_FACTOR), 1), attack, hold, release, cancel: null });
    this.applyDucks();
    // Failsafe for a hidden tab (no animation frames): re-evaluate shortly after the dip should have ended.
    setTimeout(() => this.applyDucks(), (attack + hold + release) * 1000 + 400);
    return id;
  }

  /** End one dip softly (it returns to normal over `releaseMs`). */
  cancelDuck(handle: number, releaseMs = 200): void {
    const env = this.ducks.get(handle);
    const ctx = this.ctx;
    if (!env || !ctx) return;
    const now = ctx.currentTime;
    env.cancel = { at: now, from: this.envelopeLevel(env, now) ?? 1, release: Math.max(releaseMs, 1) / 1000 };
    this.applyDucks();
    setTimeout(() => this.applyDucks(), releaseMs + 400);
  }

  /** Hard reset to normal volume (pause, menu, round change, leaving the game). */
  clearDucks(): void {
    this.ducks.clear();
    this.applyDucks();
  }

  /** Current level of the dip node (1 = no dip). */
  get duckLevel(): number {
    return this.appliedDuck;
  }

  /** Input of the scare bus (limiter, then master), or null when sound is not running. */
  scareBus(): { context: AudioContext; input: AudioNode } | null {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.master) return null;
    if (!this.scareIn) {
      const gain = ctx.createGain();
      gain.gain.value = this.scareLevel;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.1;
      gain.connect(limiter);
      limiter.connect(this.master);
      this.scareIn = gain;
    }
    return { context: ctx, input: this.scareIn };
  }

  /** Input of the effects bus (it is ducked by the held-breath dip), or null when sound is not running. */
  effectsBus(): { context: AudioContext; input: AudioNode } | null {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.sfx) return null;
    return { context: ctx, input: this.sfx };
  }

  /** Loudness of the scare bus (the caller passes effects volume x scare volume). */
  setScareLevel(level: number): void {
    this.scareLevel = Math.min(Math.max(level, 0), 1);
    if (this.scareIn) this.scareIn.gain.value = this.scareLevel;
  }

  private envelopeLevel(env: DuckEnvelope, now: number): number | null {
    if (env.cancel) {
      const k = (now - env.cancel.at) / env.cancel.release;
      return k >= 1 ? null : env.cancel.from + (1 - env.cancel.from) * Math.max(k, 0);
    }
    const t = now - env.start;
    if (t < 0) return 1;
    if (t < env.attack) return 1 + (env.factor - 1) * (t / env.attack);
    if (t < env.attack + env.hold) return env.factor;
    const r = (t - env.attack - env.hold) / env.release;
    return r >= 1 ? null : env.factor + (1 - env.factor) * r;
  }

  private applyDucks(): void {
    const ctx = this.ctx;
    const node = this.duckNode;
    if (!ctx || !node) {
      this.ducks.clear();
      this.appliedDuck = 1;
      return;
    }
    const now = ctx.currentTime;
    let level = 1;
    for (const [id, env] of [...this.ducks]) {
      const l = this.envelopeLevel(env, now);
      if (l === null) this.ducks.delete(id);
      else level = Math.min(level, l);
    }
    if (this.ducks.size === 0) {
      if (this.appliedDuck === 1) return;
      node.gain.cancelScheduledValues(now);
      node.gain.value = 1;
      this.appliedDuck = 1;
      return;
    }
    node.gain.setTargetAtTime(level, now, 0.02);
    this.appliedDuck = level;
  }

  dispose(): void {
    this.clearDucks();
    for (const key of [...this.active.keys()]) this.stopCue(key);
    void this.ctx?.close();
    this.ctx = null;
  }

  private connect(source: AudioBufferSourceNode, entry: ActiveCue): GainNode[] {
    const ctx = this.ctx as AudioContext;
    const gain = ctx.createGain();
    gain.gain.value = (entry.cue.gain ?? 1) * entry.level;
    source.connect(gain);
    if (entry.position) {
      const panner = ctx.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = 2;
      panner.rolloffFactor = 1.2;
      panner.maxDistance = 60;
      panner.positionX.value = entry.position.x;
      panner.positionY.value = entry.position.y;
      panner.positionZ.value = entry.position.z;
      gain.connect(panner);
      panner.connect(this.sfx as GainNode);
    } else {
      gain.connect(this.sfx as GainNode);
    }
    return [gain];
  }

  private source(entry: ActiveCue): AudioBufferSourceNode | null {
    const buffer = this.buffers.get(entry.cue.soundId);
    if (!this.ctx || !buffer) return null;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = entry.cue.rate ?? 1;
    return source;
  }

  private startLoopNodes(_key: string, entry: ActiveCue): void {
    const source = this.source(entry);
    if (!source) return;
    source.loop = true;
    const nodes = this.connect(source, entry);
    source.start();
    entry.gain = nodes[0] ?? null;
    entry.stop = () => {
      entry.gain = null;
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
      source.disconnect();
      nodes.forEach((n) => n.disconnect());
    };
  }

  private playOnce(entry: ActiveCue): void {
    const source = this.source(entry);
    if (!source) return;
    this.connect(source, entry);
    source.start();
  }
}
