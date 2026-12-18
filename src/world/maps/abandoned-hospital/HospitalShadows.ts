import { DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { CORRIDORS, ROOMS } from './HospitalLayout';

interface Walker {
  readonly mesh: Mesh;
  left: number;
  total: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

const POOL = 2;
const FIGURE_HEIGHT = 1.9;
const WALL_OFFSET = 0.32;

/**
 * HospitalShadows — a dark, flat figure that slides along a wall for a few seconds ("shadows appear on walls").
 * It is a thin plane with no collider; it is atmosphere only. A small fixed pool is reused, nothing is created per event.
 */
export class HospitalShadows {
  readonly root = new Group();

  private readonly walkers: Walker[] = [];
  private readonly geometry = new PlaneGeometry(0.62, FIGURE_HEIGHT);
  private readonly material = new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, side: DoubleSide, depthWrite: false });

  constructor() {
    this.root.name = 'AbandonedHospitalShadows';
    for (let i = 0; i < POOL; i += 1) {
      const mesh = new Mesh(this.geometry, this.material);
      mesh.visible = false;
      this.root.add(mesh);
      this.walkers.push({ mesh, left: 0, total: 1, from: { x: 0, y: 0 }, to: { x: 0, y: 0 } });
    }
  }

  /** Walk a shadow along the south wall of a room or corridor (or the north wall, picked from `seed`). */
  walk(spaceId: string, seconds: number, seed: number): void {
    const rect = ROOMS.find((r) => r.id === spaceId)?.rect ?? CORRIDORS.find((c) => c.id === spaceId)?.rect;
    const walker = this.walkers.find((w) => w.left <= 0);
    if (!rect || !walker) return;
    const north = (seed & 1) === 1;
    const y = north ? rect.y1 - WALL_OFFSET : rect.y0 + WALL_OFFSET;
    const span = Math.min(8, rect.x1 - rect.x0 - 2);
    const start = rect.x0 + 1 + (((seed >>> 3) % 1000) / 1000) * Math.max(0, rect.x1 - rect.x0 - 2 - span);
    walker.from = { x: start, y };
    walker.to = { x: start + span, y };
    walker.left = seconds;
    walker.total = seconds;
    walker.mesh.visible = true;
    walker.mesh.rotation.y = north ? Math.PI : 0;
  }

  update(dt: number): void {
    for (const w of this.walkers) {
      if (w.left <= 0) continue;
      w.left = Math.max(0, w.left - dt);
      const t = 1 - w.left / w.total;
      const fade = Math.min(1, t * 6, (1 - t) * 6);
      this.material.opacity = 0.55;
      w.mesh.position.set(w.from.x + (w.to.x - w.from.x) * t, FIGURE_HEIGHT / 2, -(w.from.y + (w.to.y - w.from.y) * t));
      w.mesh.scale.set(1, 0.4 + 0.6 * fade, 1);
      if (w.left <= 0) w.mesh.visible = false;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
