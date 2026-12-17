import { DoubleSide, MeshStandardMaterial } from 'three';
import type { CanvasTexture, Material } from 'three';
import type { FloorSurface, WallStyle } from './StationLayout';
import { createConcreteTexture, createPaintTexture, createTileTexture } from './StationTextures';

/** Palette from the project specification (section 7). */
export const PALETTE = {
  concrete: 0x55534f,
  dirtyBeige: 0xa39a82,
  darkGreen: 0x454e48,
  mutedGrey: 0x777875,
  safetyYellow: 0xc9a91c,
  emergencyRed: 0xb3261e,
} as const;

/**
 * StationMaterials — the shared material library for MAP_001. All surfaces of
 * a kind use one material instance (and one draw call after merging).
 *
 * STATUS: procedural textures generated at start-up (stylised, not final art).
 */
export class StationMaterials {
  private readonly textures: CanvasTexture[] = [];
  private readonly all: Material[] = [];

  private readonly concreteTex = this.tex(createConcreteTexture());
  private readonly tileTex = this.tex(createTileTexture());
  private readonly paintTex = this.tex(createPaintTexture());

  private readonly floors: Record<FloorSurface, MeshStandardMaterial> = {
    concrete: this.mat({ color: PALETTE.concrete, map: this.concreteTex, roughness: 0.95 }),
    concreteDark: this.mat({ color: 0x3b3d3a, map: this.concreteTex, roughness: 0.95 }),
    tile: this.mat({ color: PALETTE.mutedGrey, map: this.tileTex, roughness: 0.7 }),
    tileCool: this.mat({ color: 0x6b7a7c, map: this.tileTex, roughness: 0.6 }),
  };

  private readonly walls: Record<WallStyle, MeshStandardMaterial> = {
    paintBeige: this.mat({ color: PALETTE.dirtyBeige, map: this.paintTex, roughness: 0.9 }),
    paintGreen: this.mat({ color: PALETTE.darkGreen, map: this.paintTex, roughness: 0.9 }),
    concrete: this.mat({ color: PALETTE.concrete, map: this.concreteTex, roughness: 0.95 }),
    tile: this.mat({ color: 0x8a9496, map: this.tileTex, roughness: 0.55 }),
  };

  readonly ceiling = this.mat({ color: 0x3a3b39, map: this.concreteTex, roughness: 1 });
  readonly lintel = this.mat({ color: 0x5d5e5a, map: this.concreteTex, roughness: 0.95 });
  readonly sealedMetal = this.mat({ color: 0x39443d, roughness: 0.5, metalness: 0.5 });
  readonly glass = this.mat({
    color: 0x9fc4d0,
    roughness: 0.1,
    transparent: true,
    opacity: 0.3,
    side: DoubleSide,
    depthWrite: false,
  });
  readonly safetyLine = this.mat({ color: PALETTE.safetyYellow, roughness: 0.8 });

  floor(surface: FloorSurface): MeshStandardMaterial {
    return this.floors[surface];
  }

  wall(style: WallStyle): MeshStandardMaterial {
    return this.walls[style];
  }

  /** Register a material created elsewhere (e.g. light fixtures) for disposal. */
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
}
