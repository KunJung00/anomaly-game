import {
  AmbientLight,
  BoxGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PointLight,
} from 'three';
import { WALL_HEIGHT } from './StationLayout';
import type { AreaId } from './StationLayout';

interface FlickerConfig {
  /** Fraction of intensity lost during a weak flicker (0..1). */
  depth: number;
  seed: number;
}

interface PulseConfig {
  /** Radians per second. */
  speed: number;
  /** Lowest intensity factor (0..1). */
  min: number;
}

export interface AreaLightingDef {
  areaId: AreaId;
  color: number;
  /** Point light intensity (candela) per light. */
  intensity: number;
  /** Light range (metres). */
  distance: number;
  /** Height of the point lights above the floor. */
  height: number;
  /** Point light positions; `scale` multiplies the intensity (uneven light). */
  lights: ReadonlyArray<{ x: number; z: number; scale?: number }>;
  /** Visible ceiling fixtures (one instanced mesh per area). */
  fixtures: ReadonlyArray<{ x: number; z: number }>;
  fixtureColor: number;
  flicker?: FlickerConfig;
  pulse?: PulseConfig;
}

/**
 * Lighting per area (project specification section 8). Eleven point lights in
 * total, no shadow maps. Positions are world coordinates (see StationLayout).
 */
export const AREA_LIGHTING: readonly AreaLightingDef[] = [
  { areaId: 'A', color: 0xcfc6a6, intensity: 9, distance: 9, height: 3.2, lights: [{ x: 0, z: 7.5 }], fixtures: [{ x: 0, z: 7.5 }], fixtureColor: 0xd8cfae },
  {
    areaId: 'B',
    color: 0xe6e8dc,
    intensity: 26,
    distance: 14,
    height: 3.3,
    lights: [
      { x: -3, z: 0 },
      { x: 3, z: 0 },
    ],
    fixtures: [
      { x: -3, z: -2.5 },
      { x: 3, z: -2.5 },
      { x: -3, z: 2.5 },
      { x: 3, z: 2.5 },
      { x: -4.75, z: -7.5 },
    ],
    fixtureColor: 0xeef0e0,
  },
  { areaId: 'C', color: 0xffd49a, intensity: 14, distance: 9, height: 3.3, lights: [{ x: 0, z: -7 }], fixtures: [{ x: 0, z: -7 }], fixtureColor: 0xffe0b0 },
  {
    areaId: 'D',
    color: 0xdde8d6,
    intensity: 20,
    distance: 11,
    height: 3.3,
    lights: [
      { x: 8.5, z: -5, scale: 1 },
      { x: 12, z: -5, scale: 0.45 },
    ],
    fixtures: [
      { x: 8.5, z: -6 },
      { x: 8.5, z: -4 },
      { x: 12, z: -5 },
    ],
    fixtureColor: 0xe4f0dc,
    flicker: { depth: 0.55, seed: 3.7 },
  },
  { areaId: 'E', color: 0xb4d8ea, intensity: 14, distance: 9, height: 3.3, lights: [{ x: -9, z: -7.5 }], fixtures: [{ x: -9, z: -7.5 }], fixtureColor: 0xc8e6f4 },
  {
    areaId: 'F',
    color: 0x9fe6b4,
    intensity: 16,
    distance: 10,
    height: 3.3,
    lights: [{ x: -9.5, z: -2 }],
    fixtures: [
      { x: -10.5, z: -3 },
      { x: -10.5, z: 0 },
      { x: -8, z: -1.5 },
    ],
    fixtureColor: 0xb4f0c4,
  },
  {
    areaId: 'G',
    color: 0xe0e4d8,
    intensity: 24,
    distance: 16,
    height: 3.4,
    lights: [
      { x: 16.75, z: -8, scale: 1 },
      { x: 16.75, z: 1.5, scale: 0.6 },
    ],
    fixtures: [
      { x: 16.75, z: -9 },
      { x: 16.75, z: -3 },
      { x: 16.75, z: 3 },
    ],
    fixtureColor: 0xe8ecdc,
  },
  {
    areaId: 'H',
    color: 0xff3a2a,
    intensity: 14,
    distance: 8,
    height: 3.2,
    lights: [{ x: 17, z: -14 }],
    fixtures: [{ x: 17, z: -14 }],
    fixtureColor: 0xff4a3a,
    pulse: { speed: 3, min: 0.35 },
  },
];

/** Scene mood: dark background and subtle fog. */
export const STATION_ATMOSPHERE = {
  background: 0x050706,
  fogColor: 0x0a0e0c,
  fogDensity: 0.018,
} as const;

interface RuntimeArea {
  def: AreaLightingDef;
  lights: PointLight[];
  baseIntensity: number[];
  fixtureMaterial: MeshStandardMaterial;
  /** Multiplier set from outside (jump scares); 1 = untouched. */
  scale: number;
  /** Layer used by ambient events (see setAmbientScale). */
  ambientScale: number;
  appliedScale: number;
}

/** Occasional dropouts: the product of three slow sines rarely peaks. */
function flickerFactor(t: number, flicker: FlickerConfig): number {
  const n =
    Math.sin(t * 41.7 + flicker.seed) * Math.sin(t * 13.1 + flicker.seed * 1.7) * Math.sin(t * 5.3 + flicker.seed * 0.3);
  if (n > 0.5) return 0.08;
  if (n > 0.3) return 1 - flicker.depth;
  return 1;
}

const AMBIENT_INTENSITY = 1.1;
const HEMISPHERE_INTENSITY = 0.5;
/** Ambient multiplier at the highest brightness setting. */
const MAX_BRIGHTNESS = 3;

/**
 * StationLighting — ambient fill, per-area point lights (some flickering or
 * pulsing) and emissive ceiling fixtures drawn with one InstancedMesh per area.
 */
export class StationLighting {
  readonly root = new Group();

  private readonly areas: RuntimeArea[] = [];
  private readonly fixtureGeometry = new BoxGeometry(1, 0.08, 0.3);
  private readonly instanced: InstancedMesh[] = [];
  private readonly ambient = new AmbientLight(0x2c3631, AMBIENT_INTENSITY);
  private readonly hemisphere = new HemisphereLight(0x4a5a52, 0x141614, HEMISPHERE_INTENSITY);

  constructor() {
    this.root.name = 'StationLighting';
    this.root.add(this.ambient, this.hemisphere);
    const matrix = new Matrix4();
    for (const def of AREA_LIGHTING) {
      const fixtureMaterial = new MeshStandardMaterial({
        color: 0x222222,
        emissive: def.fixtureColor,
        emissiveIntensity: 1.6,
        roughness: 0.6,
      });
      const mesh = new InstancedMesh(this.fixtureGeometry, fixtureMaterial, def.fixtures.length);
      def.fixtures.forEach((f, i) => {
        matrix.makeTranslation(f.x, WALL_HEIGHT - 0.06, f.z);
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.instanced.push(mesh);

      const lights = def.lights.map((l) => {
        const light = new PointLight(def.color, def.intensity * (l.scale ?? 1), def.distance, 2);
        light.position.set(l.x, def.height, l.z);
        this.root.add(light);
        return light;
      });
      this.areas.push({
        def,
        lights,
        baseIntensity: lights.map((light) => light.intensity),
        fixtureMaterial,
        scale: 1,
        ambientScale: 1,
        appliedScale: 1,
      });
    }
  }

  get pointLightCount(): number {
    return this.areas.reduce((sum, a) => sum + a.lights.length, 0);
  }

  /** Multiply the lights of one area (1 = normal). Used by jump scares; the effect is local to this client. */
  setAreaScale(areaId: string, scale: number): void {
    const area = this.areas.find((a) => a.def.areaId === areaId);
    if (area) area.scale = Math.min(Math.max(scale, 0), 1);
  }

  /** Back to normal in every area. */
  resetAreaScales(): void {
    for (const a of this.areas) a.scale = 1;
  }

  /** A second, separate layer used by ambient events (flicker, outage). It multiplies with the scare layer. */
  setAmbientScale(areaId: string, scale: number): void {
    const area = this.areas.find((a) => a.def.areaId === areaId);
    if (area) area.ambientScale = Math.min(Math.max(scale, 0), 1);
  }

  resetAmbientScales(): void {
    for (const a of this.areas) a.ambientScale = 1;
  }

  /** Player setting: raises the ambient fill only, from 0 (as designed) to 1. */
  setBrightness(boost: number): void {
    const scale = 1 + (MAX_BRIGHTNESS - 1) * boost;
    this.ambient.intensity = AMBIENT_INTENSITY * scale;
    this.hemisphere.intensity = HEMISPHERE_INTENSITY * scale;
  }

  update(elapsed: number): void {
    for (const area of this.areas) {
      const { flicker, pulse } = area.def;
      const layers = area.scale * area.ambientScale;
      if (!flicker && !pulse) {
        if (layers !== area.appliedScale) {
          area.lights.forEach((light, i) => {
            light.intensity = (area.baseIntensity[i] ?? 0) * layers;
          });
          area.fixtureMaterial.emissiveIntensity = 1.6 * layers;
          area.appliedScale = layers;
        }
        continue;
      }
      let factor = 1;
      if (flicker) {
        factor = flickerFactor(elapsed, flicker);
      } else if (pulse) {
        factor = pulse.min + (1 - pulse.min) * (0.5 + 0.5 * Math.sin(elapsed * pulse.speed));
      }
      factor *= layers;
      area.appliedScale = layers;
      area.lights.forEach((light, i) => {
        light.intensity = (area.baseIntensity[i] ?? 0) * factor;
      });
      area.fixtureMaterial.emissiveIntensity = 1.6 * factor;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.fixtureGeometry.dispose();
    this.areas.forEach((a) => a.fixtureMaterial.dispose());
    this.instanced.forEach((m) => m.dispose());
    this.ambient.dispose();
    this.hemisphere.dispose();
  }
}
