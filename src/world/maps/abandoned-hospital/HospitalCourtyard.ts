import { CylinderGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { createRng } from '../../../core/Random';

const UP = new Vector3(0, 1, 0);

/** The bare tree in the courtyard (world x, z). Fixed seed: it is scenery, the same in every round and on every client. */
export function buildDeadTree(x: number, z: number): BufferGeometry[] {
  const rng = createRng(0x7ee);
  const parts: BufferGeometry[] = [];
  const branch = (from: Vector3, dir: Vector3, length: number, radius: number, depth: number): void => {
    const geometry = new CylinderGeometry(radius * 0.62, radius, length, 6);
    const turn = new Quaternion().setFromUnitVectors(UP, dir);
    geometry.applyMatrix4(new Matrix4().compose(from.clone().addScaledVector(dir, length / 2), turn, new Vector3(1, 1, 1)));
    parts.push(geometry);
    if (depth === 0) return;
    const tip = from.clone().addScaledVector(dir, length * 0.96);
    const count = depth > 2 ? 3 : 2;
    const spin = rng.next() * Math.PI * 2;
    for (let i = 0; i < count; i += 1) {
      const a = spin + (i / count) * Math.PI * 2 + (rng.next() - 0.5) * 0.9;
      const lean = 0.55 + rng.next() * 0.5;
      const next = dir.clone().add(new Vector3(Math.cos(a) * lean, 0.1, Math.sin(a) * lean)).normalize();
      branch(tip, next, length * (0.62 + rng.next() * 0.2), radius * 0.6, depth - 1);
    }
  };
  branch(new Vector3(x, 0, z), new Vector3(0.1, 1, 0.06).normalize(), 1.7, 0.2, 4);
  return parts;
}
