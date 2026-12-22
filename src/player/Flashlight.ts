import {
  AdditiveBlending,
  BoxGeometry,
  ConeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SpotLight,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { FlashlightState, TAP_TIMES } from './FlashlightState';

/** Cold light, as approved (LEVEL_DESIGN_MAP_002.md 6.9). */
const BEAM_COLOR = 0xd4e8ff;
/** Medium range target: 8 to 12 m (6.10). The beam light reaches 12 m; the soft light reaches 9 m. */
export const BEAM_RANGE = 12;
const SOFT_RANGE = 9;
const BEAM_INTENSITY = 45;
const SOFT_INTENSITY = 9;
/** Where the light sits relative to the player's feet: chest height, slightly to the right. */
const HAND_HEIGHT = 1.35;
const HAND_SIDE = 0.28;
/** How far ahead of the camera the beam converges, so it points where the player looks. Near enough
 * that close objects are lit too, although the camera is over the shoulder. */
const AIM_DISTANCE = 8;

const forward = new Vector3();
const right = new Vector3();
const origin = new Vector3();
const aim = new Vector3();
const dir = new Vector3();

/**
 * Flashlight — the player's only exploration light (approved: hybrid beam, cold tone, medium range, full dynamic
 * shadows). A bright, narrow spot gives the focused centre and casts shadows; a wide dim spot lights the periphery
 * so the player can still navigate. A faint additive cone suggests scattering in the fog.
 *
 * Malfunction logic lives in FlashlightState. The free hand that taps the light during recovery is a small
 * procedural overlay, because the character models have no tap animation.
 */
export class Flashlight {
  readonly state: FlashlightState;
  readonly root = new Group();

  private readonly beam = new SpotLight(BEAM_COLOR, BEAM_INTENSITY, BEAM_RANGE, 0.24, 0.55, 2);
  private readonly soft = new SpotLight(BEAM_COLOR, SOFT_INTENSITY, SOFT_RANGE, 0.75, 1, 2);
  private readonly body = new Group();
  private readonly hand = new Mesh();
  private readonly cone: Mesh;
  private readonly coneMaterial = new MeshBasicMaterial({ color: BEAM_COLOR, transparent: true, opacity: 0.05, blending: AdditiveBlending, depthWrite: false });
  private readonly lensMaterial = new MeshBasicMaterial({ color: 0xe8f4ff });
  private readonly resources: Array<{ dispose(): void }> = [];

  constructor(state: FlashlightState = new FlashlightState()) {
    this.state = state;
    this.root.name = 'Flashlight';

    this.beam.castShadow = true;
    this.beam.shadow.mapSize.set(1024, 1024);
    this.beam.shadow.camera.near = 0.3;
    this.beam.shadow.camera.far = BEAM_RANGE + 2;
    this.beam.shadow.bias = -0.0004;
    this.beam.shadow.normalBias = 0.02;
    this.soft.castShadow = false;
    this.root.add(this.beam, this.beam.target, this.soft, this.soft.target);

    const bodyGeometry = new BoxGeometry(0.07, 0.07, 0.26);
    const lensGeometry = new BoxGeometry(0.075, 0.075, 0.02);
    const bodyMaterial = new MeshStandardMaterial({ color: 0x2a2f32, roughness: 0.5, metalness: 0.6 });
    const bodyMesh = new Mesh(bodyGeometry, bodyMaterial);
    const lens = new Mesh(lensGeometry, this.lensMaterial);
    lens.position.z = 0.14;
    this.body.add(bodyMesh, lens);

    const handGeometry = new BoxGeometry(0.1, 0.1, 0.1);
    const handMaterial = new MeshStandardMaterial({ color: 0x8a7a6a, roughness: 0.9 });
    this.hand.geometry = handGeometry;
    this.hand.material = handMaterial;
    this.hand.visible = false;

    const coneGeometry = new ConeGeometry(2.1, BEAM_RANGE * 0.8, 16, 1, true);
    coneGeometry.rotateX(-Math.PI / 2); // the cone's axis along +Z, the tip toward the player
    coneGeometry.translate(0, 0, (BEAM_RANGE * 0.8) / 2);
    this.cone = new Mesh(coneGeometry, this.coneMaterial);

    this.body.add(this.cone);
    this.root.add(this.body, this.hand);
    this.resources.push(bodyGeometry, lensGeometry, bodyMaterial, handGeometry, handMaterial, coneGeometry, this.coneMaterial, this.lensMaterial);
  }

  /** Current beam strength (0 to 1), for tests and for sound. */
  get level(): number {
    return this.state.level;
  }

  /** Show or hide the flashlight in the player's hand (hidden together with the player's model). The light itself stays. */
  setBodyVisible(visible: boolean): void {
    this.body.visible = visible;
  }

  /**
   * Call once per frame. `feet` is the player's interpolated feet position and `camera` the third-person camera,
   * so the beam follows the player's viewing direction. `tap` is the recovery button, pressed this frame.
   */
  update(dt: number, camera: Camera, feet: Vector3, ghostDistance: number | null, tap: boolean): void {
    if (tap) this.state.pressRecover();
    this.state.update(dt, ghostDistance);

    camera.getWorldDirection(forward);
    right.set(-forward.z, 0, forward.x).normalize(); // the camera's right, on the ground
    origin.copy(feet).addScaledVector(right, HAND_SIDE);
    origin.y += HAND_HEIGHT;
    aim.copy(camera.position).addScaledVector(forward, AIM_DISTANCE);
    dir.copy(aim).sub(origin).normalize();

    const level = this.state.level;
    this.beam.intensity = BEAM_INTENSITY * level;
    this.soft.intensity = SOFT_INTENSITY * level;
    this.coneMaterial.opacity = 0.05 * level;
    this.lensMaterial.color.setScalar(0.25 + 0.75 * level);
    this.beam.visible = level > 0.001;
    this.soft.visible = level > 0.001;

    for (const light of [this.beam, this.soft]) {
      light.position.copy(origin);
      light.target.position.copy(origin).addScaledVector(dir, 10);
    }
    this.body.position.copy(origin);
    this.body.lookAt(origin.x + dir.x, origin.y + dir.y, origin.z + dir.z);
    this.animateHand(origin, dir);
  }

  /** The free hand rises to the flashlight and taps it once or twice while recovering. */
  private animateHand(at: Vector3, direction: Vector3): void {
    const progress = this.state.recoverProgress;
    this.hand.visible = this.state.phase === 'recovering';
    if (!this.hand.visible) return;
    const seconds = progress; // recoverSeconds is 1.0 in the default config, so progress equals seconds
    const rest = -0.35;
    const tapDip = (t: number): number => Math.max(0, 1 - Math.abs(seconds - t) / 0.08);
    const dip = Math.max(tapDip(TAP_TIMES[0]), tapDip(TAP_TIMES[1]));
    const rise = Math.min(1, seconds / 0.25);
    this.hand.position.copy(at).addScaledVector(direction, 0.05);
    this.hand.position.y += 0.1 + (1 - rise) * rest - dip * 0.05;
    this.hand.position.addScaledVector(right, -0.12 * (1 - dip));
  }

  dispose(): void {
    this.root.removeFromParent();
    this.beam.shadow.map?.dispose();
    this.resources.forEach((r) => r.dispose());
  }
}
