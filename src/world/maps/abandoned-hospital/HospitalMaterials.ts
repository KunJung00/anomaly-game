import { DoubleSide, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import type { CanvasTexture, Material } from 'three';
import { createConcreteTexture, createPaintTexture, createTileTexture } from '../abandoned-station/StationTextures';
import type { WallZone, ZoneId } from './HospitalLayout';

/** Colours from the approved palette: charcoal, concrete, hospital green, faded medical blue, dark steel, aged off-white. */
export const HOSPITAL_PALETTE = {
  concrete: 0x6b6e6c,
  offWhite: 0xb8b9b0,
  hospitalGreen: 0x6e7f78,
  medicalBlue: 0x7d96a8,
  steel: 0x5a636b,
  charcoal: 0x3a3d3f,
  emergencyRed: 0x8c2f2a,
  paleCyan: 0xa9d6dc,
  sicklyGreen: 0x8fb39a,
} as const;

/** Surface tint per zone (zones A to E, see LEVEL_DESIGN_MAP_002.md section 8.3). */
const WALL_TINT: Record<WallZone, number> = {
  A: 0xa7aeb0,
  B: 0x7f9289,
  C: 0x8aa3b3,
  D: 0x7d8274,
  E: 0x4f5d69,
  X: 0x55534f,
};

const FLOOR_TINT: Record<ZoneId | 'corridor', number> = {
  A: 0x848c8e,
  B: 0x66746d,
  C: 0x6a8191,
  D: 0x666a5d,
  E: 0x3e4852,
  corridor: 0x70736f,
};

/**
 * HospitalMaterials — the shared material library for MAP_002. One instance per surface kind, so merged
 * geometry costs one draw call per material. Textures are the same procedural ones MAP_001 uses, tinted.
 */
export class HospitalMaterials {
  private readonly textures: CanvasTexture[] = [];
  private readonly all: Material[] = [];

  private readonly concreteTex = this.tex(createConcreteTexture());
  private readonly tileTex = this.tex(createTileTexture());
  private readonly paintTex = this.tex(createPaintTexture());

  private readonly walls = new Map<WallZone, MeshStandardMaterial>();
  private readonly floors = new Map<ZoneId | 'corridor', MeshStandardMaterial>();

  readonly ceiling = this.mat({ color: 0x3c3f3e, map: this.concreteTex, roughness: 1 });
  readonly lintel = this.mat({ color: 0x5d5e5a, map: this.concreteTex, roughness: 0.95 });

  // Props
  readonly steel = this.mat({ color: HOSPITAL_PALETTE.steel, roughness: 0.45, metalness: 0.6 });
  readonly rust = this.mat({ color: 0x5b4636, roughness: 0.9, metalness: 0.3 });
  readonly wood = this.mat({ color: 0x5a4a3a, roughness: 0.9 });
  readonly plastic = this.mat({ color: 0x8d9593, roughness: 0.7 });
  readonly fabric = this.mat({ color: 0x6a7770, roughness: 1 });
  readonly fabricStained = this.mat({ color: 0x5c5e52, roughness: 1 });
  readonly curtain = this.mat({ color: 0x7e9488, roughness: 1, side: DoubleSide });
  readonly paper = this.mat({ color: 0xb4b1a2, roughness: 1 });
  readonly cardboard = this.mat({ color: 0x7c6a50, roughness: 1 });
  readonly locker = this.mat({ color: 0x5f7468, roughness: 0.6, metalness: 0.4 });
  readonly white = this.mat({ color: 0xa9aca7, roughness: 0.8 });
  readonly dark = this.mat({ color: 0x1c1f21, roughness: 0.8 });
  readonly doorLeaf = this.mat({ color: 0x6d6a5c, map: this.paintTex, roughness: 0.85 });
  readonly glass = this.mat({ color: 0x9fc4d0, roughness: 0.1, transparent: true, opacity: 0.28, side: DoubleSide, depthWrite: false });
  readonly mirror = this.mat({ color: 0xbfd4da, roughness: 0.05, metalness: 0.9 });

  // Courtyard
  readonly windowGlass = this.mat({ color: 0x6f8f98, roughness: 0.15, transparent: true, opacity: 0.16, side: DoubleSide, depthWrite: false });
  readonly soil = this.mat({ color: 0x2f2c26, map: this.concreteTex, roughness: 1 });
  readonly bark = this.mat({ color: 0x3b352e, roughness: 1 });

  // Emissive (not affected by light): fixtures, screens, signs
  readonly screen = this.basic(0x3f6a58);
  readonly exitSign = this.basic(HOSPITAL_PALETTE.emergencyRed);
  readonly indicator = this.basic(0x8b2a24);
  readonly leak = this.basic(HOSPITAL_PALETTE.paleCyan, { transparent: true, opacity: 0.1, depthWrite: false });

  wall(zone: WallZone): MeshStandardMaterial {
    let m = this.walls.get(zone);
    if (!m) {
      const map = zone === 'X' || zone === 'E' ? this.concreteTex : this.paintTex;
      m = this.mat({ color: WALL_TINT[zone], map, roughness: 0.9 });
      this.walls.set(zone, m);
    }
    return m;
  }

  floor(zone: ZoneId | 'corridor'): MeshStandardMaterial {
    let m = this.floors.get(zone);
    if (!m) {
      const map = zone === 'E' || zone === 'D' ? this.concreteTex : this.tileTex;
      m = this.mat({ color: FLOOR_TINT[zone], map, roughness: zone === 'C' ? 0.6 : 0.8 });
      this.floors.set(zone, m);
    }
    return m;
  }

  /** Register a material created elsewhere (for example a fixture) for disposal. */
  adopt<T extends Material>(material: T): T {
    this.all.push(material);
    return material;
  }

  dispose(): void {
    this.all.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
  }

  private tex(texture: CanvasTexture): CanvasTexture {
    this.textures.push(texture);
    return texture;
  }

  private mat(params: ConstructorParameters<typeof MeshStandardMaterial>[0]): MeshStandardMaterial {
    const material = new MeshStandardMaterial(params);
    this.all.push(material);
    return material;
  }

  private basic(color: number, extra: ConstructorParameters<typeof MeshBasicMaterial>[0] = {}): MeshBasicMaterial {
    const material = new MeshBasicMaterial({ color, ...extra });
    this.all.push(material);
    return material;
  }
}
