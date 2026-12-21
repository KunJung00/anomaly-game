import { recordedBuffer } from '../../../../audio/RecordedSounds';
import { RECORDED_ALIAS, renderEventSamples } from './EventSounds';

/** The audio system as event sounds need it: the effects bus (and the scare bus for the jump scare sting). */
export interface EventAudioDeps {
  effectsBus(): { context: AudioContext; input: AudioNode } | null;
  scareBus(): { context: AudioContext; input: AudioNode } | null;
}

/** Sounds that go through the scare bus, so the "scare volume" setting applies to them. */
const SCARE_SOUNDS = new Set(['HEV_STING']);

/**
 * EventAudio — plays the anomaly event sounds at a place in the hospital. Buffers are rendered once per audio context;
 * a recorded file replaces the procedural sound once it has loaded (RECORDED_ALIAS).
 */
export class EventAudio {
  private readonly deps: EventAudioDeps;
  private readonly buffers = new Map<string, AudioBuffer>();
  private context: AudioContext | null = null;

  constructor(deps: EventAudioDeps) {
    this.deps = deps;
  }

  /** Play `id` at plan (x, y). Returns a function that fades it out. */
  play(id: string, x: number, y: number, gainValue: number, refDistance: number): () => void {
    const bus = SCARE_SOUNDS.has(id) ? this.deps.scareBus() : this.deps.effectsBus();
    if (!bus) return () => undefined;
    const { context, input } = bus;
    if (this.context !== context) {
      this.buffers.clear();
      this.context = context;
    }
    const alias = RECORDED_ALIAS[id];
    let buffer = (alias ? recordedBuffer(context, alias) : null) ?? this.buffers.get(id);
    if (!buffer) {
      const samples = renderEventSamples(id, context.sampleRate);
      buffer = context.createBuffer(1, samples.length, context.sampleRate);
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
      this.buffers.set(id, buffer);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = gainValue;
    const panner = context.createPanner();
    panner.panningModel = 'equalpower';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.rolloffFactor = 1.3;
    panner.maxDistance = 60;
    panner.positionX.value = x;
    panner.positionY.value = 1.3;
    panner.positionZ.value = -y;
    source.connect(gain);
    gain.connect(panner);
    panner.connect(input);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      panner.disconnect();
    };
    source.start();
    return () => {
      const now = context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.08);
      try {
        source.stop(now + 0.1);
      } catch {
        /* already stopped */
      }
    };
  }
}
