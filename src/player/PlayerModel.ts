import {
  BoxGeometry,
  CapsuleGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
} from 'three';
import type { PlayerConfig } from './PlayerConfig';
import { CharacterModel } from './CharacterModel';

/**
 * PlayerModel — visual representation of the player.
 *
 * Shows the chosen character (GLB, procedural low-poly) once it has loaded; until then, or if
 * loading fails, a placeholder capsule plus a "nose" box is shown. The rest of the player code
 * only touches `object`. The origin of `object` is at the player's feet; local -Z is "forward".
 */
export class PlayerModel {
  readonly object = new Group();
  private readonly placeholder = new Group();
  private character: CharacterModel | null = null;
  private characterId: string | null = null;

  constructor(config: PlayerConfig) {
    const bodyMaterial = new MeshStandardMaterial({ color: 0xd9822b, roughness: 0.8 });
    const noseMaterial = new MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6 });

    const cylinderLength = config.height - 2 * config.radius;
    const body = new Mesh(new CapsuleGeometry(config.radius, cylinderLength, 4, 12), bodyMaterial);
    body.position.y = config.height / 2;
    body.castShadow = true;

    const nose = new Mesh(new BoxGeometry(0.16, 0.16, 0.2), noseMaterial);
    nose.position.set(0, config.height * 0.8, -config.radius);
    nose.castShadow = true;

    this.placeholder.add(body, nose);
    this.object.add(this.placeholder);
  }

  /** Switch to a character. The placeholder stays visible until the model has loaded. */
  setCharacter(id: string): void {
    if (this.characterId === id) return;
    this.characterId = id;
    this.character?.dispose();
    const model = new CharacterModel(id);
    this.character = model;
    void model.ready.then((ok) => {
      if (this.character !== model) return;
      if (ok) {
        this.object.add(model.object);
        this.placeholder.visible = false;
      } else {
        this.placeholder.visible = true;
      }
    });
  }

  /** Current locomotion clip name (for tests). */
  get animationState(): string | null {
    return this.character?.state ?? null;
  }

  get characterReady(): boolean {
    return this.character !== null && !this.placeholder.visible;
  }

  /** Advance the character animation (speed = horizontal speed in m/s). */
  update(dt: number, speed: number): void {
    this.character?.update(dt, speed);
  }

  setTransform(x: number, y: number, z: number, yaw: number): void {
    this.object.position.set(x, y, z);
    this.object.rotation.y = yaw;
  }
}
