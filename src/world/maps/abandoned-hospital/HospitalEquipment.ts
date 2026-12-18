import { AdditiveBlending, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { ALL_PROPS } from './HospitalPlacements';
import { partsOf } from './HospitalProps';
import { spaceIdAt } from './HospitalLighting';

interface Glow {
  readonly mesh: Mesh;
  readonly spaceId: string;
}

/**
 * HospitalEquipment — a glow in front of every monitor and computer screen. They are dark in normal play; a ghost
 * can switch the equipment of one room on for a few seconds ("medical equipment activates"), with a nervous flicker.
 */
export class HospitalEquipment {
  readonly root = new Group();

  private readonly glows: Glow[] = [];
  private readonly until = new Map<string, number>();
  private readonly geometry = new PlaneGeometry(1, 1);
  private readonly material = new MeshBasicMaterial({ color: 0x9fe0c8, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false });
  private clock = 0;

  constructor() {
    this.root.name = 'AbandonedHospitalEquipment';
    for (const p of ALL_PROPS) {
      if (p.kind !== 'monitor' && p.kind !== 'computer') continue;
      const screen = partsOf(p.kind, p.variant).find((part) => part.m === 'screen');
      if (!screen) continue;
      const cos = Math.cos(p.rot);
      const sin = Math.sin(p.rot);
      const v = screen.cv + screen.sv / 2 + 0.01;
      const x = p.x + screen.cu * cos - v * sin;
      const y = p.y + screen.cu * sin + v * cos;
      const mesh = new Mesh(this.geometry, this.material);
      mesh.scale.set(screen.su, screen.sh, 1);
      mesh.position.set(x, p.lift + screen.ch, -y);
      mesh.rotation.y = p.rot + Math.PI; // faces the prop's front
      mesh.visible = false;
      this.root.add(mesh);
      this.glows.push({ mesh, spaceId: spaceIdAt(p.x, p.y) ?? '' });
    }
  }

  get count(): number {
    return this.glows.length;
  }

  /** Switch the equipment of a room on for `seconds`. */
  activate(spaceId: string, seconds: number): void {
    this.until.set(spaceId, this.clock + seconds);
  }

  update(dt: number): void {
    this.clock += dt;
    for (const [space, end] of this.until) if (this.clock >= end) this.until.delete(space);
    for (const g of this.glows) {
      const end = this.until.get(g.spaceId);
      g.mesh.visible = end !== undefined && (Math.sin(this.clock * 31 + g.mesh.position.x) > -0.6 || end - this.clock > 1.5);
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
