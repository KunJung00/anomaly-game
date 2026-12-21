import { areaAt } from '../world/maps/abandoned-station/StationLayout';
import { dbToGain, TIER_CEILING_DB } from './ScareConfig';
import { scareDef } from './ScareCatalog';
import { planFor, sampleTrack } from './ScareProfiles';
import type { EffectPlan } from './ScareProfiles';
import { recordedBuffer } from '../audio/RecordedSounds';
import { renderScareSamples } from './ScareSounds';
import type { ScareDef, ScareEvent, ScareProfile } from './ScareTypes';

/** What the presenter needs from the rest of the game (all small, so tests can fake them). */
export interface PresenterDeps {
  overlay: { set(dim: number, vignette: number, flash: number): void };
  silhouette: { setOpacity(o: number): void; place(x: number, y: number, z: number, yaw: number): void; hide(): void };
  lighting: { setAreaScale(areaId: string, scale: number): void; resetAreaScales(): void } | null;
  audio: {
    scareBus(): { context: AudioContext; input: AudioNode } | null;
    duck(o: { factor: number; attackMs: number; holdMs: number; releaseMs: number }): number;
    cancelDuck(handle: number, releaseMs?: number): void;
  };
  pose(): { x: number; y: number; z: number; yaw: number };
  areaCenter(areaId: string): { x: number; z: number } | null;
}

interface Active {
  def: ScareDef;
  event: ScareEvent;
  plan: EffectPlan;
  elapsed: number;
  soundDone: boolean;
  duckDone: boolean;
  duckHandle: number;
  /** Silhouette placement: where it stands and how it moves. */
  place: { x: number; z: number; y: number; dirX: number; dirZ: number; sx: number; sz: number } | null;
  /** Fade-out after a cancel (ms left, ms total). */
  cancel: { left: number; total: number } | null;
  /** Gain of the scare sound (tier ceiling). */
  gain: number;
  /** Set for the Settings preview: shows sound and overlay only. */
  preview: boolean;
}

/** Deterministic 0..1 values from the scare seed. */
function unit(seed: number, n: number): number {
  let h = (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * ScarePresenter — plays one scare at a time in the player's profile: sound on the scare bus, the
 * "held breath" duck, overlay layers, area light scaling and the silhouette. It never touches a prop,
 * the anomaly system, the player or the camera.
 */
export class ScarePresenter {
  private readonly deps: PresenterDeps;
  private current: Active | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private bufferContext: AudioContext | null = null;
  private lastFlashAt = -1e9;
  private clock = 0;

  constructor(deps: PresenterDeps) {
    this.deps = deps;
  }

  get active(): boolean {
    return this.current !== null;
  }

  get activeKind(): string | null {
    return this.current?.def.id ?? null;
  }

  start(event: ScareEvent, profile: ScareProfile, preview = false): boolean {
    const def = scareDef(event.kind);
    if (!def || this.current) return false;
    let plan = planFor(def, profile);
    if (preview) plan = { ...plan, tracks: plan.tracks.filter((t) => t.kind === 'vignette' || t.kind === 'flash'), duck: null, placement: 'none' };
    const active: Active = {
      def,
      event,
      plan,
      elapsed: 0,
      soundDone: false,
      duckDone: false,
      duckHandle: -1,
      place: null,
      cancel: null,
      gain: dbToGain(TIER_CEILING_DB[def.tier]),
      preview,
    };
    if (plan.placement !== 'none') active.place = this.placement(plan, event);
    this.current = active;
    // a flash may not repeat within 3 seconds
    if (plan.tracks.some((t) => t.kind === 'flash') && this.clock - this.lastFlashAt < 3000) {
      active.plan = { ...plan, tracks: plan.tracks.filter((t) => t.kind !== 'flash') };
    } else if (plan.tracks.some((t) => t.kind === 'flash')) {
      this.lastFlashAt = this.clock;
    }
    return true;
  }

  /** Stop the running scare, fading its effects out over `fadeMs` (0 = at once). */
  cancel(fadeMs = 150): void {
    const a = this.current;
    if (!a) return;
    if (a.duckHandle >= 0) this.deps.audio.cancelDuck(a.duckHandle, 300);
    if (fadeMs <= 0) {
      this.finish();
      return;
    }
    a.cancel = { left: fadeMs, total: fadeMs };
  }

  update(dtMs: number): void {
    this.clock += dtMs;
    const a = this.current;
    if (!a) return;
    a.elapsed += dtMs;
    let k = 1;
    if (a.cancel) {
      a.cancel.left -= dtMs;
      if (a.cancel.left <= 0) {
        this.finish();
        return;
      }
      k = a.cancel.left / a.cancel.total;
    }
    const { plan } = a;
    if (!a.cancel) {
      if (!a.soundDone && a.elapsed >= plan.soundAtMs) {
        a.soundDone = true;
        this.playSound(a);
      }
      if (!a.duckDone && plan.duck && a.elapsed >= plan.duck.atMs) {
        a.duckDone = true;
        a.duckHandle = this.deps.audio.duck(plan.duck);
      }
    }
    let dim = 0;
    let vignette = 0;
    let flash = 0;
    let light = 1;
    let sil = 0;
    for (const tr of plan.tracks) {
      const v = sampleTrack(tr, a.elapsed);
      if (tr.kind === 'dim') dim = Math.max(dim, v);
      else if (tr.kind === 'vignette') vignette = Math.max(vignette, v);
      else if (tr.kind === 'flash') flash = Math.max(flash, v);
      else if (tr.kind === 'lightScale') light = Math.min(light, v);
      else sil = Math.max(sil, v);
    }
    this.deps.overlay.set(dim * k, vignette * k, flash * k);
    if (this.deps.lighting && a.event.areaId && plan.tracks.some((t) => t.kind === 'lightScale')) {
      this.deps.lighting.setAreaScale(a.event.areaId, 1 - (1 - light) * k);
    }
    if (a.place) {
      const slide = Math.min(Math.max((a.elapsed - plan.impactMs) / 1500, 0), 1);
      const x = a.place.x + a.place.dirX * plan.approachMetres * slide + a.place.sx * (a.elapsed / plan.durationMs);
      const z = a.place.z + a.place.dirZ * plan.approachMetres * slide + a.place.sz * (a.elapsed / plan.durationMs);
      const pose = this.deps.pose();
      this.deps.silhouette.place(x, a.place.y, z, Math.atan2(pose.x - x, pose.z - z));
      this.deps.silhouette.setOpacity(sil * k);
    }
    if (a.elapsed >= plan.durationMs) this.finish();
  }

  /** Back to normal: overlay, lights, silhouette and any duck. */
  finish(): void {
    const a = this.current;
    this.current = null;
    this.deps.overlay.set(0, 0, 0);
    this.deps.lighting?.resetAreaScales();
    this.deps.silhouette.hide();
    if (a && a.duckHandle >= 0) this.deps.audio.cancelDuck(a.duckHandle, 300);
  }

  /** Where the silhouette stands, from the seed and the player's pose. Null when no valid spot exists. */
  private placement(plan: EffectPlan, event: ScareEvent): Active['place'] {
    const pose = this.deps.pose();
    const forwardX = -Math.sin(pose.yaw);
    const forwardZ = -Math.cos(pose.yaw);
    const side = unit(event.seed, 1) < 0.5 ? -1 : 1;
    // The camera is behind the player, so a figure straight ahead would hide behind the player's own model:
    // stand a little to one side. The camera sees about 45 degrees to each side, so "peripheral" stays inside that.
    const degrees = plan.placement === 'ahead' ? 14 + unit(event.seed, 2) * 10 : 28 + unit(event.seed, 2) * 10;
    const base = degrees * (Math.PI / 180) * side;
    const dist0 = plan.placement === 'ahead' ? 3 + unit(event.seed, 3) : plan.placement === 'peripheral' ? 4 + unit(event.seed, 3) : 4.5;
    for (const d of [dist0, dist0 * 0.7, dist0 * 0.45]) {
      const ang = base;
      const dx = forwardX * Math.cos(ang) - forwardZ * Math.sin(ang);
      const dz = forwardX * Math.sin(ang) + forwardZ * Math.cos(ang);
      const x = pose.x + dx * d;
      const z = pose.z + dz * d;
      if (!areaAt(x, z)) continue;
      // a doorway pass slides sideways while visible
      const lateral = plan.placement === 'doorway' ? 2.2 * -side : 0;
      return { x, z, y: pose.y, dirX: -dx, dirZ: -dz, sx: -dz * lateral, sz: dx * lateral };
    }
    return null;
  }

  private playSound(a: Active): void {
    const bus = this.deps.audio.scareBus();
    if (!bus) return;
    const { context, input } = bus;
    if (this.bufferContext !== context) {
      this.buffers.clear();
      this.bufferContext = context;
    }
    // a recording (see RecordedSounds) wins over the procedural sound once it has loaded
    let buffer = recordedBuffer(context, a.def.soundId) ?? this.buffers.get(a.def.soundId);
    if (!buffer) {
      const samples = renderScareSamples(a.def.soundId, context.sampleRate);
      buffer = context.createBuffer(1, samples.length, context.sampleRate);
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
      this.buffers.set(a.def.soundId, buffer);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 0.92 + unit(a.event.seed, 4) * 0.16;
    const gain = context.createGain();
    gain.gain.value = a.gain;
    source.connect(gain);
    if (a.def.positional) {
      const panner = context.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = 2;
      panner.rolloffFactor = 1.2;
      const center = (a.event.areaId ? this.deps.areaCenter(a.event.areaId) : null) ?? this.deps.pose();
      const ang = unit(a.event.seed, 5) * Math.PI * 2;
      panner.positionX.value = center.x + Math.cos(ang) * 8;
      panner.positionY.value = 1;
      panner.positionZ.value = center.z + Math.sin(ang) * 8;
      gain.connect(panner);
      panner.connect(input);
    } else {
      gain.connect(input);
    }
    source.start();
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
  }
}
