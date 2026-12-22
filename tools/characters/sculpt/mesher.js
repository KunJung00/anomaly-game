// Shape -> triangle mesh (surface nets), reduced with meshoptimizer.
import { MeshoptSimplifier } from 'meshoptimizer';

export const gradient = (f, x, y, z, e = 0.0007) => {
  const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
  let nx = a - b - c + d, ny = -a - b + c + d, nz = -a + b - c + d;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
};

/** bounds: [[x0,y0,z0],[x1,y1,z1]]; h: cell size. Blocks far from the surface are skipped. */
export function surfaceNets(f, bounds, h) {
  const [lo, hi] = bounds;
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1);
  const [nx, ny, nz] = n;
  const grid = new Float32Array(nx * ny * nz).fill(1);
  const B = 8, reach = B * h * 0.5 * Math.sqrt(3) * 1.8 + 0.012;
  for (let bz = 0; bz < nz; bz += B) for (let by = 0; by < ny; by += B) for (let bx = 0; bx < nx; bx += B) {
    const c = f(lo[0] + (bx + B / 2) * h, lo[1] + (by + B / 2) * h, lo[2] + (bz + B / 2) * h);
    const far = Math.abs(c) > reach;
    for (let z = bz; z < Math.min(bz + B, nz); z++) for (let y = by; y < Math.min(by + B, ny); y++) for (let x = bx; x < Math.min(bx + B, nx); x++) {
      grid[x + nx * (y + ny * z)] = far ? c : f(lo[0] + x * h, lo[1] + y * h, lo[2] + z * h);
    }
  }
  const cell = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const at = (x, y, z) => x + nx * (y + ny * z);
  const EDGES = [];
  for (let i = 0; i < 8; i++) for (let b = 0; b < 3; b++) if (!(i & (1 << b))) EDGES.push([i, i | (1 << b)]);
  const v = new Float64Array(8);
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    let mask = 0;
    for (let i = 0; i < 8; i++) { v[i] = grid[at(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2))]; if (v[i] < 0) mask |= 1 << i; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (const [a, b] of EDGES) {
      if (v[a] < 0 === v[b] < 0) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += (a & 1) + t * ((b & 1) - (a & 1));
      sy += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1));
      sz += (a >> 2) + t * ((b >> 2) - (a >> 2));
      c++;
    }
    cell[at(x, y, z)] = pos.length / 3;
    pos.push(lo[0] + (x + sx / c) * h, lo[1] + (y + sy / c) * h, lo[2] + (z + sz / c) * h);
  }
  const idx = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const s = grid[at(x, y, z)] < 0;
    if (s !== grid[at(x + 1, y, z)] < 0) quad(cell[at(x, y - 1, z - 1)], cell[at(x, y, z - 1)], cell[at(x, y, z)], cell[at(x, y - 1, z)], !s);
    if (s !== grid[at(x, y + 1, z)] < 0) quad(cell[at(x - 1, y, z - 1)], cell[at(x - 1, y, z)], cell[at(x, y, z)], cell[at(x, y, z - 1)], !s);
    if (s !== grid[at(x, y, z + 1)] < 0) quad(cell[at(x - 1, y - 1, z)], cell[at(x, y - 1, z)], cell[at(x, y, z)], cell[at(x - 1, y, z)], !s);
  }
  // pull the vertices onto the true surface
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 2; k++) {
    const d = f(pos[i], pos[i + 1], pos[i + 2]);
    if (Math.abs(d) > h) break;
    const g = gradient(f, pos[i], pos[i + 1], pos[i + 2], h * 0.25);
    for (let a = 0; a < 3; a++) pos[i + a] -= g[a] * d * 0.8;
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}

/** Drop triangles for which hidden(x, y, z) holds at all three corners. */
export function cull(mesh, hidden) {
  const n = mesh.pos.length / 3;
  const h = new Uint8Array(n);
  for (let i = 0; i < n; i++) h[i] = hidden(mesh.pos[i * 3], mesh.pos[i * 3 + 1], mesh.pos[i * 3 + 2]) ? 1 : 0;
  const out = [];
  for (let i = 0; i < mesh.idx.length; i += 3) {
    const [a, b, c] = [mesh.idx[i], mesh.idx[i + 1], mesh.idx[i + 2]];
    if (!(h[a] && h[b] && h[c])) out.push(a, b, c);
  }
  return compact({ pos: mesh.pos, idx: new Uint32Array(out) });
}

export function compact({ pos, idx }) {
  const map = new Int32Array(pos.length / 3).fill(-1);
  const p = [];
  const out = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i];
    if (map[v] < 0) { map[v] = p.length / 3; p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); }
    out[i] = map[v];
  }
  return { pos: new Float32Array(p), idx: out };
}

export async function simplify(mesh, triangles) {
  await MeshoptSimplifier.ready;
  if (mesh.idx.length / 3 <= triangles) return mesh;
  const [idx] = MeshoptSimplifier.simplify(mesh.idx, mesh.pos, 3, triangles * 3, 0.05);
  return compact({ pos: mesh.pos, idx: new Uint32Array(idx) });
}
