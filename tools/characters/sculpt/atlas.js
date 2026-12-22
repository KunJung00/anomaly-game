// UV charts (flat projections of regions that face one way), packing, and texture baking.
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Split a mesh into charts: [{ tris, axis }]. */
function charts(mesh) {
  const { pos, idx } = mesh, nt = idx.length / 3;
  const fn = new Array(nt), area = new Float64Array(nt), edge = new Map(), near = Array.from({ length: nt }, () => []);
  const V = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [V(idx[t * 3]), V(idx[t * 3 + 1]), V(idx[t * 3 + 2])];
    const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    area[t] = Math.hypot(...n) / 2; fn[t] = norm(n);
    for (let e = 0; e < 3; e++) {
      const p = idx[t * 3 + e], q = idx[t * 3 + ((e + 1) % 3)], key = p < q ? p * 1e7 + q : q * 1e7 + p;
      const o = edge.get(key);
      if (o === undefined) edge.set(key, t); else { near[t].push(o); near[o].push(t); }
    }
  }
  const id = new Int32Array(nt).fill(-1), out = [];
  const order = [...area.keys()].sort((a, b) => area[b] - area[a]);
  for (const seed of order) {
    if (id[seed] >= 0) continue;
    const k = out.length, tris = [seed];
    let sum = fn[seed].map((v) => v * area[seed]), axis = fn[seed];
    id[seed] = k;
    for (let i = 0; i < tris.length; i++) for (const o of near[tris[i]]) {
      if (id[o] >= 0 || dot(fn[o], axis) < 0.55) continue;
      id[o] = k; tris.push(o);
      sum = sum.map((v, a) => v + fn[o][a] * area[o]); axis = norm(sum);
    }
    out.push({ tris, axis });
  }
  // small charts join a neighbour that faces roughly the same way
  for (let pass = 0; pass < 4; pass++) for (let k = 0; k < out.length; k++) {
    const c = out[k];
    if (!c.tris.length || c.tris.length > 24) continue;
    const votes = new Map();
    for (const t of c.tris) for (const o of near[t]) if (id[o] !== k) votes.set(id[o], (votes.get(id[o]) || 0) + 1);
    for (const [to] of [...votes].sort((a, b) => b[1] - a[1])) {
      if (!c.tris.every((t) => dot(fn[t], out[to].axis) > 0.22)) continue;
      for (const t of c.tris) { id[t] = to; out[to].tris.push(t); }
      c.tris = [];
      break;
    }
  }
  return out.filter((c) => c.tris.length);
}

/** Give every layer mesh UVs in one square atlas. Returns the final triangles and vertices of all layers. */
export function unwrap(layers, size, pad = 3) {
  const all = [];
  for (const L of layers) for (const c of charts(L.mesh)) {
    const up = Math.abs(c.axis[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
    const U = norm(cross(up, c.axis)), V = cross(U, c.axis); // V points down the image
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    const verts = new Set();
    for (const t of c.tris) for (let e = 0; e < 3; e++) verts.add(L.mesh.idx[t * 3 + e]);
    const uv = new Map();
    for (const i of verts) {
      const p = [L.mesh.pos[i * 3], L.mesh.pos[i * 3 + 1], L.mesh.pos[i * 3 + 2]];
      const u = dot(p, U), v = dot(p, V);
      uv.set(i, [u, v]);
      u0 = Math.min(u0, u); v0 = Math.min(v0, v); u1 = Math.max(u1, u); v1 = Math.max(v1, v);
    }
    all.push({ L, c, U, V, uv, u0, v0, w: (u1 - u0) * (L.density || 1), h: (v1 - v0) * (L.density || 1) });
  }
  all.sort((a, b) => b.h - a.h || b.w - a.w);
  const pack = (s) => {
    // skyline packing
    let sky = [{ x: 0, y: 0, w: size }];
    for (const r of all) {
      const w = Math.ceil(r.w * s) + pad * 2 + 1, h = Math.ceil(r.h * s) + pad * 2 + 1;
      let best = null;
      for (let i = 0; i < sky.length; i++) {
        if (sky[i].x + w > size) break;
        let y = 0, left = w;
        for (let j = i; left > 0 && j < sky.length; j++) { y = Math.max(y, sky[j].y); left -= sky[j].w; }
        if (y + h <= size && (!best || y < best.y)) best = { x: sky[i].x, y };
      }
      if (!best) return false;
      r.px = best.x + pad; r.py = best.y + pad;
      const next = [], x1 = best.x + w;
      let put = false;
      for (const g of sky) {
        const ge = g.x + g.w;
        if (ge <= best.x) { next.push(g); continue; }
        if (g.x < best.x) next.push({ x: g.x, y: g.y, w: best.x - g.x });
        if (!put) { next.push({ x: best.x, y: best.y + h, w }); put = true; }
        if (ge > x1) next.push({ x: Math.max(g.x, x1), y: g.y, w: ge - Math.max(g.x, x1) });
      }
      sky = next;
    }
    return true;
  };
  let lo = 50, hi = 6000;
  while (hi - lo > 4) { const m = (lo + hi) / 2; if (pack(m)) lo = m; else hi = m; }
  pack(lo);
  for (const r of all) r.s = lo * (r.L.density || 1);
  return { charts: all, size, scale: lo };
}

/**
 * Fill the atlas. shade(layer, x, y, z, normal, out) is called per texel and sets
 * out.n (detailed normal) and out.c = [r, g, b, roughness, metalness].
 */
export function bake(atlas, normals, shade, { color, normal: nrm, orm, done }) {
  const S = atlas.size;
  const out = { n: [0, 0, 1], c: [0, 0, 0, 1, 0] };
  for (const r of atlas.charts) {
    const { pos, idx } = r.L.mesh, N = normals.get(r.L);
    for (const t of r.c.tris) {
      const v = [0, 1, 2].map((e) => idx[t * 3 + e]);
      const q = v.map((i) => { const [a, b] = r.uv.get(i); return [(a - r.u0) * r.s + r.px + 0.5, (b - r.v0) * r.s + r.py + 0.5]; });
      const A = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
      if (Math.abs(A) < 1e-9) continue;
      const x0 = Math.floor(Math.min(q[0][0], q[1][0], q[2][0]) - 1), x1 = Math.ceil(Math.max(q[0][0], q[1][0], q[2][0]) + 1);
      const y0 = Math.floor(Math.min(q[0][1], q[1][1], q[2][1]) - 1), y1 = Math.ceil(Math.max(q[0][1], q[1][1], q[2][1]) + 1);
      const slack = 0.8 * Math.max(...[0, 1, 2].map((e) => Math.hypot(q[e][0] - q[(e + 1) % 3][0], q[e][1] - q[(e + 1) % 3][1]))) / Math.abs(A);
      for (let py = Math.max(0, y0); py <= Math.min(S - 1, y1); py++) for (let px = Math.max(0, x0); px <= Math.min(S - 1, x1); px++) {
        const cx = px + 0.5, cy = py + 0.5;
        const b1 = ((cx - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (cy - q[0][1])) / A;
        const b2 = ((q[1][0] - q[0][0]) * (cy - q[0][1]) - (cx - q[0][0]) * (q[1][1] - q[0][1])) / A;
        const b0 = 1 - b1 - b2, inside = b0 >= 0 && b1 >= 0 && b2 >= 0, i = py * S + px;
        if (!inside && (Math.min(b0, b1, b2) < -slack || done[i])) continue;
        if (inside && done[i] === 2) continue;
        done[i] = inside ? 2 : 1;
        const g = (arr, a) => arr[v[0] * 3 + a] * b0 + arr[v[1] * 3 + a] * b1 + arr[v[2] * 3 + a] * b2;
        const n = norm([g(N, 0), g(N, 1), g(N, 2)]);
        out.n = n;
        shade(r.L, g(pos, 0), g(pos, 1), g(pos, 2), n, out, (arr, a) => g(arr, a));
        // object-space detail normal -> the tangent frame three.js derives from the UVs
        const T = r.U.map((u, a) => u - n[a] * dot(r.U, n)), Bt = r.V.map((u, a) => u - n[a] * dot(r.V, n));
        const k = 1 / Math.max(Math.hypot(...T), Math.hypot(...Bt), 1e-6);
        let z = Math.max(dot(out.n, n), 0.15);
        const d = out.n.map((c, a) => c - n[a] * dot(out.n, n));
        const tt = dot(T, T) * k * k, bb = dot(Bt, Bt) * k * k, tb = dot(T, Bt) * k * k, dt = dot(d, T) * k, db = dot(d, Bt) * k;
        const det = tt * bb - tb * tb;
        let x = 0, y = 0;
        if (det > 0.01) { x = (dt * bb - db * tb) / det; y = (db * tt - dt * tb) / det; }
        const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
        for (let a = 0; a < 3; a++) color[i * 3 + a] = Math.max(0, Math.min(255, Math.round(out.c[a] * 255)));
        nrm[i * 3] = Math.round((x * 0.5 + 0.5) * 255); nrm[i * 3 + 1] = Math.round((-y * 0.5 + 0.5) * 255); nrm[i * 3 + 2] = Math.round((z * 0.5 + 0.5) * 255);
        orm[i * 3] = 255; orm[i * 3 + 1] = Math.round(Math.max(0.04, Math.min(1, out.c[3])) * 255); orm[i * 3 + 2] = Math.round((out.c[4] || 0) * 255);
      }
    }
  }
}

/** Spread the colours into the gaps between charts, so mipmaps do not pick up black. */
export function bleed({ color, normal: nrm, orm, done }, S) {
  let front = [];
  for (let i = 0; i < S * S; i++) if (done[i]) front.push(i);
  while (front.length) {
    const next = [];
    for (const i of front) {
      const x = i % S, y = (i / S) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy, j = Y * S + X;
        if (X < 0 || Y < 0 || X >= S || Y >= S || done[j]) continue;
        done[j] = 1; next.push(j);
        for (const m of [color, nrm, orm]) m.copyWithin(j * 3, i * 3, i * 3 + 3);
      }
    }
    front = next;
  }
}

/** Vertices for the GPU: one per (chart, vertex). */
export function assemble(atlas, normals) {
  const pos = [], nor = [], uv = [], idx = [], from = [];
  for (const r of atlas.charts) {
    const { pos: P, idx: I } = r.L.mesh, N = normals.get(r.L), map = new Map();
    for (const t of r.c.tris) for (let e = 0; e < 3; e++) {
      const i = I[t * 3 + e];
      let k = map.get(i);
      if (k === undefined) {
        k = pos.length / 3; map.set(i, k);
        pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); nor.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
        const [a, b] = r.uv.get(i);
        uv.push(((a - r.u0) * r.s + r.px + 0.5) / atlas.size, ((b - r.v0) * r.s + r.py + 0.5) / atlas.size);
        from.push([r.L, i]);
      }
      idx.push(k);
    }
  }
  return { pos, nor, uv, idx, from };
}
