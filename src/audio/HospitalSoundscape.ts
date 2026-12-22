import type { DoorState } from '../hospital/elevator/ElevatorDoor';
import { recordedBuffer } from './RecordedSounds';
import type { ZoneId } from '../world/maps/abandoned-hospital/HospitalLayout';
import { NoRepeat, pickStep, StepClock } from './hospital/Footsteps';
import { farPlace, renderImpulse, REVERB_IDS, reverbAt, surfaceAt, ZONE_IDS, zoneWeightsAt } from './hospital/HospitalAcoustics';
import type { ReverbId, ZoneWeights } from './hospital/HospitalAcoustics';
import { HOSPITAL_SOUND_BY_ID, HOSPITAL_SOUNDS, renderHospitalSamples, stepSoundId } from './hospital/HospitalSounds';

/**
 * HospitalSoundscape — the atmosphere sound of MAP_002: a bed for each zone, rare far sounds, moments of near silence, the
 * player's footsteps, the ghosts, the elevator, and the echo of the place the player stands in.
 *
 * Silence is the frightening part, so everything here is quiet, far off, and hard to place. The anomaly events
 * (EventAudio) are the clues and stay louder: this class never touches them, and its own echo does not apply to them.
 *
 * All sound goes into the effects bus, so the volume setting and the held-breath dip apply. Nothing plays until `update` is
 * called with a running audio context, and `stop` lets go of every node.
 */
export interface SoundscapeDeps {
  effectsBus(): { context: AudioContext; input: AudioNode } | null;
  /** Level (0 to 1) of the recorded bed under everything (HSP01), reached over `seconds`. */
  setBaseLevel?(level: number, seconds: number): void;
  /** Random numbers for this player's own details: far sounds, silences, whispers. */
  random?(): number;
}

export interface SoundscapeFrame {
  /** Plan position of the player. */
  x: number;
  y: number;
  /** Horizontal speed of the player (m/s). */
  speed: number;
  grounded: boolean;
  /** The round is in its exploring phase. */
  exploring: boolean;
  elevator: { x: number; y: number; door: DoorState };
}

/** Seconds a zone needs to give way to the next one. */
export const ZONE_FADE_SECONDS = 3;
export const FAR_GAP = { min: 20, max: 60 } as const;
export const SILENCE_HOLD = { min: 5, max: 8 } as const;
/** Level of the beds during a silence. */
export const SILENCE_LEVEL = 0.05;
const SILENCE_GAP = { min: 60, max: 150 } as const;
const SILENCE_DOWN = 2.5;
const SILENCE_UP = 3.5;
/** HSP01 gives way a little, so that it and a zone bed together are no louder than HSP01 alone used to be. */
export const BASE_LEVEL = 0.55;

/**
 * Playback level of each bed, set so that every zone is about as loud to the ear (A-weighted) as HSP01 next to it, and both
 * together no louder than HSP01 used to be alone. The deep beds need more, because the ear hears them less.
 */
export const BED_GAIN: Readonly<Record<ZoneId, number>> = { A: 0.018, B: 0.024, C: 0.044, D: 0.018, E: 0.075 };
const COLD_GAIN = 0.1;
/** Where the cold store compressors stand (plan): in Cold Storage and by the Morgue's drawers. */
export const COMPRESSORS = [{ x: 93.25, y: 42 }, { x: 85.2, y: 58.5 }] as const;

const HUM_GAIN = 0.1;
const STEP_GAIN = { walk: 0.2, run: 0.3 } as const;
/** The short click of tile carries less energy than the scuff of concrete. */
const TILE_TRIM = 1.3;
const WHISPER_RANGE = 7;
const WHISPER_GAP = { min: 9, max: 24 } as const;

/** Levels that put the ghosts on an even footing (their sounds differ a lot in density). The last ghost is meant to be barely there. */
export const GHOST_TRIM: Readonly<Record<string, number>> = {
  HGH_FACELESS: 0.65,
  HGH_NURSE: 1.2,
  HGH_PATIENT: 0.85,
  HGH_LOST_CHILD: 0.5,
  HGH_DOCTOR: 1.4,
  HGH_REFLECTION: 0.9,
  HGH_FORGOTTEN: 1.1,
  HGH_CRAWLER: 1.4,
  HGH_SURGEON: 0.75,
  HGH_SILENT_PATIENT: 1,
};

export interface FarSound {
  readonly id: string;
  readonly gain: number;
  /** Distance from the player (m) and height (m) it comes from. */
  readonly near: number;
  readonly far: number;
  readonly height: number;
  /** The walls between: a low-pass (Hz). */
  readonly muffle: number;
}

export const FAR_SOUNDS: readonly FarSound[] = [
  { id: 'HFX_METAL_GROAN', gain: 0.4, near: 18, far: 34, height: 2, muffle: 700 },
  { id: 'HFX_VENT_WIND', gain: 0.12, near: 7, far: 18, height: 3.4, muffle: 1200 },
  { id: 'HFX_DRIPS', gain: 0.12, near: 8, far: 20, height: 0.3, muffle: 2400 },
  { id: 'HFX_DRAG_ABOVE', gain: 0.18, near: 3, far: 12, height: 6, muffle: 400 },
  { id: 'HFX_PIPE_MOAN', gain: 0.35, near: 12, far: 26, height: 3, muffle: 700 },
  { id: 'HFX_SETTLE', gain: 0.28, near: 10, far: 26, height: 4, muffle: 500 },
];

const between = (range: { readonly min: number; readonly max: number }, roll: number): number => range.min + (range.max - range.min) * roll;
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Moves the zone levels toward the player's place. A full change takes ZONE_FADE_SECONDS; the loudness stays even on the way. */
export class ZoneFade {
  private from: Record<ZoneId, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };

  update(dt: number, target: ZoneWeights): void {
    const step = dt / ZONE_FADE_SECONDS;
    for (const z of ZONE_IDS) this.from[z] += Math.min(Math.max(target[z] - this.from[z], -step), step);
  }

  /** Equal-power level of a zone. */
  level(z: ZoneId): number {
    return Math.sqrt(this.from[z]);
  }

  reset(): void {
    for (const z of ZONE_IDS) this.from[z] = 0;
  }
}

type QuietState = 'none' | 'falling' | 'silent' | 'rising';

/**
 * When far sounds play and when the beds fall silent. A silence only starts when no far sound is due before it is over, so the
 * two never meet and the gap between far sounds stays 20 to 60 seconds.
 */
export class QuietPlan {
  private readonly random: () => number;
  private farIn = 0;
  private silenceIn = 0;
  private state: QuietState = 'none';
  private left = 0;
  private hold = 0;

  constructor(random: () => number) {
    this.random = random;
    this.reset();
  }

  reset(): void {
    this.farIn = between(FAR_GAP, this.random());
    this.silenceIn = between(SILENCE_GAP, this.random());
    this.state = 'none';
  }

  /** Advance. `far`: a far sound is due now. `fade`: the beds must move to `level` over `seconds`. */
  update(dt: number, farPlaying: boolean): { far: boolean; fade: { level: number; seconds: number } | null } {
    this.farIn -= dt;
    this.silenceIn -= dt;
    let fade: { level: number; seconds: number } | null = null;
    if (this.state !== 'none') {
      this.left -= dt;
      if (this.left <= 0) {
        if (this.state === 'falling') {
          this.state = 'silent';
          this.left += this.hold;
        } else if (this.state === 'silent') {
          this.state = 'rising';
          this.left += SILENCE_UP;
          fade = { level: 1, seconds: SILENCE_UP };
        } else {
          this.state = 'none';
          this.silenceIn = between(SILENCE_GAP, this.random());
        }
      }
    } else if (this.silenceIn <= 0 && !farPlaying && this.farIn > SILENCE_DOWN + SILENCE_HOLD.max + SILENCE_UP) {
      this.state = 'falling';
      this.hold = between(SILENCE_HOLD, this.random());
      this.left = SILENCE_DOWN;
      fade = { level: SILENCE_LEVEL, seconds: SILENCE_DOWN };
    }
    const far = this.farIn <= 0;
    if (far) this.farIn += between(FAR_GAP, this.random());
    return { far, fade };
  }
}

/**
 * Hears button presses in the vote counts the server sends (multiplayer), so that every player hears every press and all
 * hear the same. The count says nothing new: it is on the screen of everyone in the cab.
 */
export class VoteListener {
  private round = -1;
  private floor1 = 0;
  private floor2 = 0;

  /** True when somebody pressed a button since the last message. The first message of a round only sets the starting point. */
  heard(m: { roundId: number; floor1: number; floor2: number }): boolean {
    const known = m.roundId === this.round;
    const pressed = known && (m.floor1 > this.floor1 || m.floor2 > this.floor2);
    this.round = m.roundId;
    this.floor1 = m.floor1;
    this.floor2 = m.floor2;
    return pressed;
  }

  reset(): void {
    this.round = -1;
  }
}

type VoiceKind = 'step' | 'far' | 'ghost' | 'elevator' | 'whisper';

interface Voice {
  readonly kind: VoiceKind;
  readonly gain: GainNode;
  readonly end: () => void;
  readonly source: AudioBufferSourceNode;
}

interface PlayOptions {
  gain: number;
  rate?: number;
  /** World place; null = at the player. */
  at: { x: number; y: number; height: number; ref: number; rolloff: number } | null;
  /** Share sent to the echo. */
  echo: number;
  muffle?: number;
}

/** Everything that lives as long as the soundscape is running in one audio context. */
interface Graph {
  readonly context: AudioContext;
  readonly out: GainNode;
  readonly beds: GainNode;
  readonly echoIn: GainNode;
  readonly zones: Map<ZoneId, GainNode>;
  readonly echoes: Map<ReverbId, GainNode>;
  readonly hum: { gain: GainNode; source: AudioBufferSourceNode };
  readonly sources: AudioBufferSourceNode[];
  readonly nodes: AudioNode[];
  readonly applied: Map<AudioNode, number>;
}

export class HospitalSoundscape {
  private readonly deps: SoundscapeDeps;
  private readonly random: () => number;
  private readonly samples = new Map<string, Float32Array>();
  private buffers = new Map<string, AudioBuffer>();
  private impulses = new Map<ReverbId, AudioBuffer>();
  private bufferContext: AudioContext | null = null;
  private graph: Graph | null = null;
  private readonly fading = new Set<() => void>();
  private readonly voices = new Set<Voice>();
  private warmTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly zoneFade = new ZoneFade();
  private readonly plan: QuietPlan;
  private readonly clock = new StepClock();
  private readonly stepPick = new NoRepeat();
  private readonly farPick = new NoRepeat();
  private readonly whisperPick = new NoRepeat();
  private stepSide = 1;
  private door: DoorState | null = null;
  private exploring = false;
  private voting = false;
  private whisperIn = 0;
  private elevatorAt = { x: 0, y: 0 };

  constructor(deps: SoundscapeDeps) {
    this.deps = deps;
    this.random = deps.random ?? Math.random;
    this.plan = new QuietPlan(this.random);
    this.whisperIn = between(WHISPER_GAP, this.random());
  }

  /** Render the sounds one by one between frames (while the menu is open), so that nothing is rendered during play. */
  warmUp(): void {
    if (this.warmTimer !== null) return;
    const queue = HOSPITAL_SOUNDS.map((s) => s.id);
    const next = (): void => {
      const id = queue.shift();
      if (id === undefined) {
        this.warmTimer = null;
        return;
      }
      this.samplesOf(id);
      this.warmTimer = setTimeout(next, 30);
    };
    this.warmTimer = setTimeout(next, 30);
  }

  /** Once per frame while the game is being played. */
  update(dt: number, frame: SoundscapeFrame): void {
    const graph = this.ensureGraph(frame);
    if (!graph) return;
    this.updateZones(graph, dt, frame);
    this.updateFar(graph, dt, frame);
    this.updateSteps(dt, frame);
    this.updateElevator(graph, dt, frame);
  }

  /** A ghost makes its sound (GhostDirector's `sound` hook: plan position, gain and reference distance). */
  ghost(id: string, x: number, y: number, gain: number, refDistance: number): void {
    this.play('ghost', id, { gain: gain * (GHOST_TRIM[id] ?? 1), at: { x, y, height: 1.4, ref: refDistance, rolloff: 1.2 }, echo: 0.8 });
  }

  /** Somebody pressed a floor button. Both buttons sound the same. */
  button(): void {
    this.voting = true;
    this.atElevator('HEL_BUTTON', 0.35);
  }

  /** A new round begins: end every sound softly and start over at the lobby. */
  resetRound(): void {
    this.release(0.25);
    this.resetState();
  }

  /** Pause, menu, or leaving the map: silence now, and nothing is kept running. */
  stop(): void {
    this.release(0);
    this.clock.reset();
  }

  dispose(): void {
    this.stop();
    if (this.warmTimer !== null) clearTimeout(this.warmTimer);
    this.warmTimer = null;
    this.samples.clear();
    this.buffers.clear();
    this.impulses.clear();
    this.bufferContext = null;
  }

  /** Running sources (tests and debugging): 0 after `stop`. */
  get liveSources(): number {
    return (this.graph?.sources.length ?? 0) + this.voices.size;
  }

  private resetState(): void {
    this.zoneFade.reset();
    this.plan.reset();
    this.clock.reset();
    this.door = null;
    this.voting = false;
    this.exploring = false;
    this.whisperIn = between(WHISPER_GAP, this.random());
  }

  // ---- parts ----

  private updateZones(graph: Graph, dt: number, frame: SoundscapeFrame): void {
    this.zoneFade.update(dt, zoneWeightsAt(frame.x, frame.y));
    for (const [z, node] of graph.zones) this.glide(graph, node, this.zoneFade.level(z) * BED_GAIN[z], 0.05);
    const mix = reverbAt(frame.x, frame.y);
    for (const [id, node] of graph.echoes) this.glide(graph, node, mix[id], 0.35);
  }

  private updateFar(graph: Graph, dt: number, frame: SoundscapeFrame): void {
    const { far, fade } = this.plan.update(dt, [...this.voices].some((v) => v.kind === 'far'));
    if (fade) {
      ramp(graph.context, graph.beds.gain, fade.level, fade.seconds);
      this.deps.setBaseLevel?.(BASE_LEVEL * fade.level, fade.seconds);
    }
    if (!far || !frame.exploring) return;
    const s = FAR_SOUNDS[this.farPick.next(FAR_SOUNDS.length, this.random())] as FarSound;
    const from = farPlace(frame.x, frame.y, s.near, s.far, this.random());
    this.play('far', s.id, {
      gain: s.gain * lerp(0.8, 1, this.random()),
      rate: lerp(0.92, 1.06, this.random()),
      at: { ...from, height: s.height, ref: 6, rolloff: 1 },
      echo: 1.4,
      muffle: s.muffle,
    });
  }

  private updateSteps(dt: number, frame: SoundscapeFrame): void {
    if (!this.clock.update(dt, frame.speed) || !frame.grounded) return;
    const surface = surfaceAt(frame.x, frame.y);
    const id = stepSoundId(surface, pickStep(this.stepPick, this.random()));
    const level = (surface === 'tile' ? TILE_TRIM : 1) * lerp(STEP_GAIN.walk, STEP_GAIN.run, Math.min(Math.max((frame.speed - 3) / 2, 0), 1));
    this.play('step', id, { gain: level * lerp(0.82, 1, this.random()), rate: lerp(0.95, 1.05, this.random()), at: null, echo: 0.55 });
  }

  private updateElevator(graph: Graph, dt: number, frame: SoundscapeFrame): void {
    const { door, x, y } = frame.elevator;
    this.elevatorAt = { x, y };
    // `null` = first look (new round, or back from a pause): only a change that happens now makes a sound.
    if (this.door !== null && door !== this.door) {
      if (door === 'opening') this.atElevator('HEL_DOOR_OPEN', 0.4);
      else if (door === 'closing') this.atElevator('HEL_DOOR_CLOSE', 0.4);
    }
    this.door = door;

    if (this.exploring && !frame.exploring) {
      // The round is decided: only the elevator is heard from here on.
      this.endVoices(['ghost', 'far', 'whisper'], 0.6);
      this.atElevator('HEL_RESULT', 0.35);
      this.voting = false;
    }
    this.exploring = frame.exploring;

    this.glide(graph, graph.hum.gain, HUM_GAIN * (this.voting ? 1.12 : 1), 1);
    const rate = this.voting ? 0.985 : 1;
    if (graph.applied.get(graph.hum.source) !== rate) {
      graph.applied.set(graph.hum.source, rate);
      graph.hum.source.playbackRate.setTargetAtTime(rate, graph.context.currentTime, 1);
    }

    if (!frame.exploring || Math.hypot(frame.x - x, frame.y - y) > WHISPER_RANGE) return;
    this.whisperIn -= dt;
    if (this.whisperIn > 0) return;
    this.whisperIn = between(WHISPER_GAP, this.random());
    const id = `HEL_WHISPER_${this.whisperPick.next(3, this.random()) + 1}`;
    this.play('whisper', id, {
      gain: 0.1,
      rate: lerp(0.86, 1.02, this.random()),
      at: { x: x + (this.random() - 0.5) * 2, y: y + (this.random() - 0.5) * 2, height: 1.7, ref: 1.5, rolloff: 1.4 },
      echo: 0.8,
    });
  }

  /** A sound of the elevator that every player hears the same way: no random part. */
  private atElevator(id: string, gain: number): void {
    this.play('elevator', id, { gain, at: { ...this.elevatorAt, height: 1.4, ref: 3, rolloff: 1.4 }, echo: 0.7 });
  }

  // ---- playback ----

  private play(kind: VoiceKind, id: string, o: PlayOptions): void {
    const graph = this.graph;
    if (!graph || graph.context.state !== 'running') return;
    const buffer = this.bufferOf(graph.context, id);
    if (!buffer) return;
    const ctx = graph.context;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = o.rate ?? 1;
    const gain = ctx.createGain();
    gain.gain.value = o.gain;
    source.connect(gain);
    const nodes: AudioNode[] = [source, gain];
    let tail: AudioNode = gain;
    const chain = (node: AudioNode): void => {
      tail.connect(node);
      nodes.push(node);
      tail = node;
    };
    if (o.muffle !== undefined) {
      const wall = ctx.createBiquadFilter();
      wall.type = 'lowpass';
      wall.frequency.value = o.muffle;
      wall.Q.value = 0.5;
      chain(wall);
    }
    if (o.at) {
      chain(place(ctx, o.at));
    } else {
      const pan = ctx.createStereoPanner();
      this.stepSide = -this.stepSide;
      pan.pan.value = this.stepSide * 0.12;
      chain(pan);
    }
    tail.connect(graph.out);
    const send = ctx.createGain();
    send.gain.value = o.echo;
    chain(send);
    send.connect(graph.echoIn);
    const voice: Voice = {
      kind,
      gain,
      source,
      end: () => {
        if (!this.voices.delete(voice)) return;
        source.onended = null;
        for (const n of nodes) n.disconnect();
      },
    };
    this.voices.add(voice);
    source.onended = voice.end;
    source.start();
  }

  private endVoices(kinds: readonly VoiceKind[], fadeSec: number): void {
    for (const v of this.voices) {
      if (!kinds.includes(v.kind)) continue;
      const now = v.gain.context.currentTime;
      ramp(v.gain.context, v.gain.gain, 0, fadeSec);
      halt(v.source, now + fadeSec + 0.02);
    }
  }

  private samplesOf(id: string): Float32Array {
    let s = this.samples.get(id);
    if (!s) {
      s = renderHospitalSamples(id);
      this.samples.set(id, s);
    }
    return s;
  }

  private bufferOf(ctx: AudioContext, id: string): AudioBuffer | null {
    // a recording (see RecordedSounds) wins over the procedural sound once it has loaded
    const recorded = recordedBuffer(ctx, id);
    if (recorded) return recorded;
    const ready = this.buffers.get(id);
    if (ready) return ready;
    const def = HOSPITAL_SOUND_BY_ID.get(id);
    if (!def) return null;
    const samples = this.samplesOf(id);
    const buffer = ctx.createBuffer(1, samples.length, def.rate);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    this.buffers.set(id, buffer);
    this.samples.delete(id); // the buffer has its own copy
    return buffer;
  }

  private impulseOf(ctx: AudioContext, id: ReverbId): AudioBuffer {
    let buffer = this.impulses.get(id);
    if (!buffer) {
      const [left, right] = renderImpulse(id, ctx.sampleRate);
      buffer = ctx.createBuffer(2, left.length, ctx.sampleRate);
      buffer.copyToChannel(left as Float32Array<ArrayBuffer>, 0);
      buffer.copyToChannel(right as Float32Array<ArrayBuffer>, 1);
      this.impulses.set(id, buffer);
    }
    return buffer;
  }

  // ---- graph ----

  private ensureGraph(frame: SoundscapeFrame): Graph | null {
    const bus = this.deps.effectsBus();
    if (!bus) return null;
    if (this.graph?.context === bus.context) return this.graph;
    if (this.graph) this.release(0);
    if (this.bufferContext !== bus.context) {
      this.buffers.clear();
      this.impulses.clear();
      this.bufferContext = bus.context;
    }
    this.graph = this.build(bus.context, bus.input, frame);
    this.zoneFade.reset();
    this.plan.reset();
    this.door = null;
    this.exploring = frame.exploring;
    this.deps.setBaseLevel?.(BASE_LEVEL, 1);
    return this.graph;
  }

  private build(ctx: AudioContext, input: AudioNode, frame: SoundscapeFrame): Graph {
    const nodes: AudioNode[] = [];
    const sources: AudioBufferSourceNode[] = [];
    const gain = (value: number, to: AudioNode): GainNode => {
      const g = ctx.createGain();
      g.gain.value = value;
      g.connect(to);
      nodes.push(g);
      return g;
    };
    const loop = (id: string, to: AudioNode, offset = 0): AudioBufferSourceNode => {
      const source = ctx.createBufferSource();
      source.buffer = this.bufferOf(ctx, id);
      source.loop = true;
      source.connect(to);
      source.start(0, offset);
      sources.push(source);
      nodes.push(source);
      return source;
    };
    const out = gain(1, input);
    const beds = gain(1, out);
    const zones = new Map<ZoneId, GainNode>();
    for (const z of ZONE_IDS) {
      const level = gain(0, beds);
      zones.set(z, level);
      // The same loop on both sides, half a loop apart: wide, and with nothing in the middle to point at.
      const seconds = HOSPITAL_SOUND_BY_ID.get(`HBD_${z}`)?.duration ?? 0;
      for (const side of [-1, 1]) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = side * 0.8;
        pan.connect(level);
        nodes.push(pan);
        loop(`HBD_${z}`, pan, side < 0 ? 0 : seconds / 2);
      }
    }
    for (const [i, c] of COMPRESSORS.entries()) {
      const panner = place(ctx, { ...c, height: 1.2, ref: 3, rolloff: 1.8 });
      panner.connect(beds);
      nodes.push(panner);
      loop('HBD_COMPRESSOR', gain(COLD_GAIN, panner), i * 5);
    }
    const cab = place(ctx, { ...frame.elevator, height: 2.4, ref: 1.8, rolloff: 1.8 });
    cab.connect(out);
    nodes.push(cab);
    const humGain = gain(HUM_GAIN, cab);
    const hum = { gain: humGain, source: loop('HEL_HUM', humGain) };

    const echoIn = ctx.createGain();
    nodes.push(echoIn);
    const echoes = new Map<ReverbId, GainNode>();
    const mix = reverbAt(frame.x, frame.y);
    for (const id of REVERB_IDS) {
      const convolver = ctx.createConvolver();
      convolver.buffer = this.impulseOf(ctx, id);
      nodes.push(convolver);
      echoIn.connect(convolver);
      const level = gain(mix[id], out);
      convolver.connect(level);
      echoes.set(id, level);
    }
    return { context: ctx, out, beds, echoIn, zones, echoes, hum, sources, nodes, applied: new Map() };
  }

  /** Let go of the graph and of every voice, after a fade when `fadeSec` > 0. */
  private release(fadeSec: number): void {
    if (fadeSec <= 0) for (const finish of [...this.fading]) finish();
    const graph = this.graph;
    if (!graph) return;
    this.graph = null;
    const voices = [...this.voices];
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (): void => {
      this.fading.delete(finish);
      if (timer !== null) clearTimeout(timer);
      for (const v of voices) {
        halt(v.source);
        v.end();
      }
      for (const s of graph.sources) halt(s);
      for (const n of graph.nodes) n.disconnect();
    };
    if (fadeSec <= 0) {
      finish();
      this.deps.setBaseLevel?.(BASE_LEVEL, 0); // a silence must not outlive a pause
      return;
    }
    ramp(graph.context, graph.out.gain, 0, fadeSec);
    this.fading.add(finish);
    timer = setTimeout(finish, fadeSec * 1000 + 60);
  }

  /** Move a gain toward a value with a short glide, and only when the value has changed. */
  private glide(graph: Graph, node: GainNode, value: number, time: number): void {
    const last = graph.applied.get(node);
    if (last !== undefined && (last === value || (Math.abs(last - value) < 1e-5 && value !== 0))) return;
    graph.applied.set(node, value);
    node.gain.setTargetAtTime(value, graph.context.currentTime, time);
  }
}

/** Plan position to a panner in the world (world z = -plan y). */
function place(ctx: AudioContext, at: { x: number; y: number; height: number; ref: number; rolloff: number }): PannerNode {
  const p = ctx.createPanner();
  p.panningModel = 'equalpower';
  p.distanceModel = 'inverse';
  p.refDistance = at.ref;
  p.rolloffFactor = at.rolloff;
  p.maxDistance = 80;
  p.positionX.value = at.x;
  p.positionY.value = at.height;
  p.positionZ.value = -at.y;
  return p;
}

function ramp(ctx: BaseAudioContext, param: AudioParam, to: number, seconds: number): void {
  const now = ctx.currentTime;
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(to, now + Math.max(seconds, 0.02));
}

function halt(source: AudioBufferSourceNode, when?: number): void {
  try {
    source.stop(when);
  } catch {
    /* not started or already stopped */
  }
}
