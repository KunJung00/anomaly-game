import { renderSamples, SOUND_LIBRARY } from './SoundLibrary';
import type { SoundCue, SoundEffects, SoundPosition } from './SoundTypes';

interface ActiveCue {
  cue: SoundCue;
  position: SoundPosition | null;
  /** Seconds until the next repeat (mode 'repeat'). */
  timer: number;
  /** Node to stop (loops only), when the audio context is running. */
  stop: (() => void) | null;
}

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
      this.sfx.connect(this.master);
      for (const def of SOUND_LIBRARY) {
        const samples = renderSamples(def.id, this.ctx.sampleRate);
        const buffer = this.ctx.createBuffer(1, samples.length, this.ctx.sampleRate);
        buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
        this.buffers.set(def.id, buffer);
      }
    }
    void this.ctx.resume();
    for (const [key, entry] of this.active) {
      if (entry.cue.mode === 'loop' && !entry.stop) this.startLoopNodes(key, entry);
      else if (entry.cue.mode === 'once') this.playOnce(entry);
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
    const entry: ActiveCue = { cue, position, timer: cue.intervalSec ?? 5, stop: null };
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

  isCuePlaying(key: string): boolean {
    return this.active.has(key);
  }

  /** Advance repeating cues. `dt` in seconds. */
  update(dt: number): void {
    for (const entry of this.active.values()) {
      if (entry.cue.mode !== 'repeat') continue;
      entry.timer -= dt;
      if (entry.timer <= 0) {
        entry.timer += entry.cue.intervalSec ?? 5;
        this.playOnce(entry);
      }
    }
  }

  dispose(): void {
    for (const key of [...this.active.keys()]) this.stopCue(key);
    void this.ctx?.close();
    this.ctx = null;
  }

  private connect(source: AudioBufferSourceNode, entry: ActiveCue): GainNode[] {
    const ctx = this.ctx as AudioContext;
    const gain = ctx.createGain();
    gain.gain.value = entry.cue.gain ?? 1;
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
    entry.stop = () => {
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
