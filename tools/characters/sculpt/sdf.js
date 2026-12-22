// Small signed-distance toolbox. A shape is a function (x, y, z) => distance in metres (negative inside).
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

/** Smooth union, smooth intersection (k: blend width in metres). */
export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a, b, k) => -smin(-a, -b, k);

export const ellipsoid = (cx, cy, cz, rx, ry, rz) => (x, y, z) => {
  const px = x - cx, py = y - cy, pz = z - cz;
  const ax = px / rx, ay = py / ry, az = pz / rz;
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const bx = ax / rx, by = ay / ry, bz = az / rz;
  return (k0 * (k0 - 1)) / Math.sqrt(bx * bx + by * by + bz * bz);
};

/** Capsule from a to b whose radius goes from ra to rb. */
export const cone = (a, b, ra, rb = ra) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const l2 = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    const t = clamp((px * dx + py * dy + pz * dz) / l2);
    return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t);
  };
};

export const box = (cx, cy, cz, hx, hy, hz, r = 0.004) => (x, y, z) => {
  const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r, qz = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};

/** Shape `f` written around the origin, turned by the Euler angles (applied x, then y, then z) and moved to `t`. */
export const placed = (f, t, rx = 0, ry = 0, rz = 0) => {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
  return (x, y, z) => {
    let px = x - t[0], py = y - t[1], pz = z - t[2], a, b;
    a = px * cz + py * sz; b = -px * sz + py * cz; px = a; py = b;
    a = px * cy - pz * sy; b = px * sy + pz * cy; px = a; pz = b;
    a = py * cx + pz * sx; b = -py * sx + pz * cx;
    return f(px, a, b);
  };
};

/** Smooth union of many shapes. */
export const blend = (k, ...fs) => (x, y, z) => {
  let d = fs[0](x, y, z);
  for (let i = 1; i < fs.length; i++) d = smin(d, fs[i](x, y, z), k);
  return d;
};
export const union = (...fs) => (x, y, z) => {
  let d = Infinity;
  for (const f of fs) d = Math.min(d, f(x, y, z));
  return d;
};
/** Mirror: the shape is written for +X and appears on both sides. */
export const mirrored = (f) => (x, y, z) => f(Math.abs(x), y, z);

/** Signed distance to a 2D polygon [[x, y], ...]. */
export const polygon = (pts) => (x, y) => {
  let d = Infinity, s = 1;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[j];
    const ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay;
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
    d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
    const c1 = y >= ay, c2 = y < by, c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
};
/** Distance to a polyline in 2D. */
export const line2 = (pts) => (x, y) => {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], ex = pts[i][0] - ax, ey = pts[i][1] - ay;
    const t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey));
    d = Math.min(d, Math.hypot(x - ax - ex * t, y - ay - ey * t));
  }
  return d;
};

// ---- noise (deterministic) ----
const hash = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Value noise, -1..1. */
export const noise = (x, y, z) => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let u = x - ix, v = y - iy, w = z - iz;
  u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10); w = w * w * w * (w * (w * 6 - 15) + 10);
  const f = (a, b, c) => hash(ix + a, iy + b, iz + c);
  return 2 * lerp(lerp(lerp(f(0, 0, 0), f(1, 0, 0), u), lerp(f(0, 1, 0), f(1, 1, 0), u), v),
    lerp(lerp(f(0, 0, 1), f(1, 0, 1), u), lerp(f(0, 1, 1), f(1, 1, 1), u), v), w) - 1;
};
export const fbm = (x, y, z, n = 3) => {
  let s = 0, a = 0.5;
  for (let i = 0; i < n; i++) { s += a * noise(x, y, z); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 5.3; a *= 0.5; }
  return s;
};
/** Soft ridges, 0..1: the crests of cloth folds. */
export const ridge = (x, y, z) => { // sampled on a turned grid, or the creases line up into bricks
  const r = 1 - Math.abs(noise(0.36 * x + 0.48 * y - 0.8 * z, -0.8 * x + 0.6 * y, 0.48 * x + 0.64 * y + 0.6 * z));
  return r * r * r;
};
export const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
