import { AREA_NEIGHBOURS } from './AmbientConfig';
import { recordedBuffer } from '../audio/RecordedSounds';
import { renderAmbientSamples } from './AmbientSounds';
import { atmospherePlan, sampleLight } from './AtmospherePlan';
import type { AtmospherePlan } from './AtmospherePlan';
import type { AmbientEvent } from './AmbientTypes';
import type { ScareProfile } from '../jumpscare/ScareTypes';

export interface AtmosphereDeps {
  /** The ambient layer of the station lights (separate from the jump scare layer). */
  lighting: { setAmbientScale(areaId: string, scale: number): void; resetAmbientScales(): void } | null;
  audio: { effectsBus(): { context: AudioContext; input: AudioNode } | null };
  pose(): { x: number; y: number; z: number };
  areaCenter(areaId: string): { x: number; z: number } | null;
}

interface Active {
  event: AmbientEvent;
  plan: AtmospherePlan;
  elapsed: number;
  areas: string[];
  stop: ((fadeMs: number) => void) | null;
}

const STATION_AREAS = 'ABCDEFG';

/**
 * AtmosphereManager — plays atmosphere events (AE-01..08): sound and light only.
 * It never touches props, anomalies, rounds, the player or the camera. Every light change goes through
 * the ambient layer of StationLighting and is undone when the event ends or is cancelled.
 */
export class AtmosphereManager {
  private readonly deps: AtmosphereDeps;
  private readonly running: Active[] = [];
  private readonly buffers = new Map<string, AudioBuffer>();
  private bufferContext: AudioContext | null = null;
  private touched = new Set<string>();
  /** How many events were started (tests and QA). */
  started = 0;

  constructor(deps: AtmosphereDeps) {
    this.deps = deps;
  }

  get active(): boolean {
    return this.running.length > 0;
  }

  get activeIds(): string[] {
    return this.running.map((a) => a.event.eventId);
  }

  /** Start an event. Returns false for events this manager does not handle. */
  start(event: AmbientEvent, profile: ScareProfile, elapsedMs = 0): boolean {
    if (event.eventType !== 'atmosphere') return false;
    const plan = atmospherePlan(event.eventId, profile);
    if (!plan) return false;
    const areas = plan.lightStationWide ? STATION_AREAS.split('') : event.areaId ? [event.areaId] : [];
    const entry: Active = { event, plan, elapsed: Math.max(0, elapsedMs), areas, stop: null };
    entry.stop = this.playSound(entry);
    this.running.push(entry);
    this.started++;
    return true;
  }

  update(dtMs: number): void {
    if (this.running.length === 0 && this.touched.size === 0) return;
    const scale = new Map<string, number>();
    for (const a of [...this.running]) {
      a.elapsed += dtMs;
      const t = a.elapsed - a.event.startInMs;
      if (a.event.durationMs <= t) {
        this.running.splice(this.running.indexOf(a), 1);
        continue;
      }
      if (a.plan.light && t >= 0) {
        const s = sampleLight(a.plan.light, t);
        for (const area of a.areas) scale.set(area, Math.min(scale.get(area) ?? 1, s));
      }
    }
    const lighting = this.deps.lighting;
    if (!lighting) return;
    for (const [area, s] of scale) lighting.setAmbientScale(area, s);
    for (const area of this.touched) if (!scale.has(area)) lighting.setAmbientScale(area, 1);
    this.touched = new Set(scale.keys());
  }

  /** Stop everything and give the lights back (menu, pause, round change, leaving the game). */
  cancel(fadeMs = 0): void {
    for (const a of this.running) a.stop?.(fadeMs);
    this.running.length = 0;
    this.touched.clear();
    this.deps.lighting?.resetAmbientScales();
  }

  // ---- sound ----

  /** Play one ambient sound at a place in the station (used by ghosts). Returns a function that stops it. */
  playAt(soundId: string, x: number, z: number, gain: number, refDistance: number, seed = 0): () => void {
    return this.playBuffer(soundId, gain, { x, z }, refDistance, 0, seed);
  }

  private playSound(a: Active): (fadeMs: number) => void {
    const s = a.plan.sound;
    return this.playBuffer(s.soundId, s.gain, this.position(a), s.refDistance, a.event.startInMs, a.event.seed, a.elapsed / 1000) as (fadeMs: number) => void;
  }

  private playBuffer(soundId: string, gainValue: number, pos: { x: number; z: number } | null, refDistance: number, startInMs: number, seed: number, offsetSec = 0): (fadeMs?: number) => void {
    const bus = this.deps.audio.effectsBus();
    if (!bus) return () => undefined;
    const { context, input } = bus;
    if (this.bufferContext !== context) {
      this.buffers.clear();
      this.bufferContext = context;
    }
    // a recording (see RecordedSounds) wins over the procedural sound once it has loaded
    let buffer = recordedBuffer(context, soundId) ?? this.buffers.get(soundId);
    if (!buffer) {
      const samples = renderAmbientSamples(soundId, context.sampleRate);
      buffer = context.createBuffer(1, samples.length, context.sampleRate);
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
      this.buffers.set(soundId, buffer);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    // a small pitch change from the event seed, so repeats do not sound identical
    source.playbackRate.value = 0.95 + ((seed % 1000) / 1000) * 0.1;
    const gain = context.createGain();
    gain.gain.value = gainValue;
    source.connect(gain);
    const nodes: AudioNode[] = [gain];
    if (pos) {
      const panner = context.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = refDistance;
      panner.rolloffFactor = 1.2;
      panner.maxDistance = 80;
      panner.positionX.value = pos.x;
      panner.positionY.value = 1.5;
      panner.positionZ.value = pos.z;
      gain.connect(panner);
      panner.connect(input);
      nodes.push(panner);
    } else {
      gain.connect(input);
    }
    // a late joiner starts in the middle of the sound (nothing to play if it is already over)
    if (offsetSec >= buffer.duration / source.playbackRate.value) return () => undefined;
    source.start(context.currentTime + startInMs / 1000, offsetSec * source.playbackRate.value);
    return (fadeMs = 100) => {
      const now = context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + Math.max(fadeMs, 20) / 1000);
      try {
        source.stop(now + Math.max(fadeMs, 20) / 1000 + 0.02);
      } catch {
        /* already stopped */
      }
      source.onended = () => nodes.forEach((n) => n.disconnect());
    };
  }

  /** The world position of a sound, or null when it comes from everywhere. */
  private position(a: Active): { x: number; z: number } | null {
    const where = a.plan.sound.where;
    if (where === 'station') return null;
    let areaId = a.event.areaId;
    if (where === 'platform') areaId = 'G';
    if (where === 'far' && areaId) {
      const near = AREA_NEIGHBOURS[areaId] ?? [];
      const options = near.filter((n) => n !== 'H');
      if (options.length > 0) areaId = options[a.event.seed % options.length]!;
    }
    if (!areaId) return null;
    return this.deps.areaCenter(areaId);
  }
}
