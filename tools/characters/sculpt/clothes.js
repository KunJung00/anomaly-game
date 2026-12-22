// Clothes and things people carry. Every maker returns a layer (see build.js) that the figures in people.js put together.
import { blend, box, bump, clamp, cone, ellipsoid, fbm, hex, lerp, line2, mirrored, mix, noise, placed, polygon, ridge, scale, smax, smin, smooth } from './sdf.js';
import { ELBOW, SHOULDER, WRIST, bone, legSkin, shoeSkin, topSkin } from './body.js';

const FORE = [(WRIST[0] - ELBOW[0]) / 0.25986, (WRIST[1] - ELBOW[1]) / 0.25986];
/** Distance past the elbow along the forearm (m); the wrist is at 0.26. */
export const alongFore = (x, y) => (Math.abs(x) - ELBOW[0]) * FORE[0] + (y - ELBOW[1]) * FORE[1];
const UPPER = [(ELBOW[0] - SHOULDER[0]) / 0.289, (ELBOW[1] - SHOULDER[1]) / 0.289];
export const alongUpper = (x, y) => (Math.abs(x) - SHOULDER[0]) * UPPER[0] + (y - SHOULDER[1]) * UPPER[1];
/** 1 on a sleeve, 0 on the trunk. */
export const onSleeve = (x, y) => smooth(0.19, 0.215, Math.abs(x) - 0.15 * Math.max(0, 1.3 - y));

/** Woven cloth: colour, slight mottling, dust and worn edges. */
export const cloth = (tone, { melange = 0.05, dirt = 0.18, rough = 0.88, twill = 0 } = {}) => {
  const base = hex(tone);
  return (x, y, z) => {
    let k = 1 + melange * noise(x * 420, y * 420, z * 420) + 0.07 * fbm(x * 14, y * 14, z * 14);
    if (twill) k += twill * Math.sin((x + y * 0.9 + z) * 2600);
    const d = dirt * smooth(0.05, 0.55, fbm(x * 9 + 4, y * 7, z * 9 + 2, 4));
    return [...mix(scale(base, k), scale(mix(base, [0.3, 0.28, 0.25], 0.5), 0.75), d), rough, 0];
  };
};

/** A layer painted by several rules; each rule may change the colour c. */
const painted = (base, paint) => (x, y, z, n, out) => {
  out.c = base(x, y, z);
  if (paint) paint(x, y, z, n, out.c, out);
};
export const put = (c, rgb, k) => { c[0] = lerp(c[0], rgb[0], k); c[1] = lerp(c[1], rgb[1], k); c[2] = lerp(c[2], rgb[2], k); };

/**
 * Jacket, coat or shirt.
 * loose: distance from the body; hem: height of the lower edge; skirt: [rx, rz] at the hem of a long coat;
 * cuff: sleeve length past the elbow; arm: sleeve radii at shoulder, elbow, cuff; cut: 2D polygons left open at the front.
 */
export function makeTop({ name = 'top', loose = 0.014, hem = 0.93, skirt = [0.18, 0.135], cuff = 0.245, arm = [0.064, 0.053, 0.043], fold = 0.0055, bust = 0, waist = 0, broad = 0, belly = 0, cut, band = 0, neck = 1.535, relief, base, paint, tris = 9000, h = 0.0045, extraBump, gather }) {
  const chest = blend(0.05, ellipsoid(0, 1.32, -0.004, 0.156 + broad, 0.17, 0.108), cone([-0.135 - broad, 1.446, -0.008], [0.135 + broad, 1.446, -0.008], 0.047), mirrored(cone([0.13, 1.462, -0.012], [0.025, 1.525, -0.022], 0.034, 0.034)));
  const bosom = mirrored(ellipsoid(0.068, 1.315, 0.07, 0.06, 0.062, 0.05));
  const gut = ellipsoid(0, 1.12, 0.03, 0.12 + belly * 0.5, 0.13, 0.075 + belly);
  const mid = ellipsoid(0, 1.14, 0, 0.143 - waist, 0.2, 0.098 - waist * 0.5);
  const hips = ellipsoid(0, 0.95, -0.006, 0.16, 0.13, 0.112);
  const blade = mirrored(ellipsoid(0.075, 1.36, -0.075, 0.06, 0.08, 0.04));
  const throat = cone([0, 1.46, -0.02], [0, 1.56, -0.013], band, band - 0.002);
  const upper = cone([SHOULDER[0] - 0.012, SHOULDER[1] - 0.012, 0], ELBOW, arm[0], arm[1]), fore = cone(ELBOW, WRIST, arm[1], arm[2]);
  const body = (x, y, z) => {
    let d = smin(smin(chest(x, y, z), mid(x, y, z), 0.09), hips(x, y, z), 0.09);
    d = smin(d, blade(x, y, z), 0.04);
    if (bust) d = smin(d, bosom(x, y, z) + 0.012 - bust, 0.04);
    if (belly) d = smin(d, gut(x, y, z), 0.05);
    if (band) d = smin(d, throat(x, y, z) + loose, 0.02);
    d -= loose;
    if (hem < 0.9) {
      const t = clamp((1.02 - y) / (1.02 - hem)), rx = lerp(0.158, skirt[0], t), rz = lerp(0.112, skirt[1], t), a = Math.atan2(z, x);
      const wave = 0.007 * t * Math.sin(a * 7 + 1.3 + 2 * noise(a, y * 3, 5));
      const s = Math.max((Math.hypot(x / rx, z / rz) - 1) * Math.min(rx, rz) * 1.1 - wave, y - 1.04);
      d = smin(d, s, 0.05);
    }
    return d;
  };
  const folds = (x, y, z) => {
    const ax = Math.abs(x), s = x > 0 ? 1 : 7, sl = onSleeve(x, y), f = alongFore(x, y), u = alongUpper(x, y);
    // sleeve: rings that gather at the elbow and above the cuff, slanted by the noise
    const ring = ridge(f * 26 + z * 9, z * 7 + s, ax * 5) * (0.35 + bump(f, 0, 0.07) + 0.9 * bump(f, cuff - 0.05, 0.05)) + 0.5 * ridge(u * 11, z * 13 + s, 3) * bump(u, 0.05, 0.07);
    // trunk: pulls from the armpits, and sag at the waist
    const drape = 0.8 * ridge(x * 13 + y * 6 * Math.sign(x), y * 4 + 3, z * 9) * (0.35 + 0.8 * bump(y, 1.27, 0.1) * smooth(0.04, 0.13, ax)) + 0.9 * ridge(x * 5 + 2, y * 17 + x * 4, z * 6) * bump(y, gather || hem + 0.09, 0.085);
    return fold * (lerp(drape, ring, sl) - 0.25);
  };
  const cuts = (cut || []).map(polygon);
  const cutPoly = cuts.length && ((x, y) => { let d = Infinity; for (const c of cuts) d = Math.min(d, c(x, y)); return d; });
  const f = (x, y, z) => {
    let a = smin(upper(Math.abs(x), y, z), fore(Math.abs(x), y, z), 0.03);
    const b = body(x, y, z);
    if (Math.min(a, b) > 0.08) return Math.min(a, b) - 0.03;
    a = smax(a, alongFore(x, y) - cuff, 0.005);
    let d = smin(a, b, 0.04) - folds(x, y, z);
    if (relief) d -= relief(x, y, z, body);
    d = smax(d, hem - y, 0.005);
    d = smax(d, y - neck - 0.25 * z - 1.2 * Math.max(0, Math.abs(x) - 0.07), 0.006);
    if (cutPoly) d = smax(d, -Math.max(cutPoly(x, y), 0.01 - z), 0.004);
    return d;
  };
  return {
    name, f, body, bounds: [[-0.56, hem - 0.02, -0.22], [0.56, 1.57, 0.24]], h, tris, skin: topSkin(hem < 0.9 ? 0.92 : 0.6),
    bump: (x, y, z) => 0.0011 * (ridge(x * 38, y * 38, z * 38) - 0.3) + 0.0002 * noise(x * 620, y * 620, z * 620) + (extraBump ? extraBump(x, y, z) : 0),
    color: painted(base, paint),
  };
}

export function makePants({ loose = 0.012, knee = 0.066, ankle = 0.058, hem = 0.07, fold = 0.007, base, paint, relief, tris = 7000, h = 0.0045, extraBump }) {
  const pelvis = blend(0.05, ellipsoid(0, 0.95, -0.008, 0.155, 0.1, 0.108), ellipsoid(0, 1.03, 0, 0.143, 0.08, 0.098));
  const seat = mirrored(ellipsoid(0.06, 0.9, -0.045, 0.078, 0.085, 0.075));
  const thigh = cone([0.088, 0.88, 0], [0.095, 0.5, 0.004], 0.084 + loose * 0.5, knee), shin = cone([0.095, 0.5, 0.004], [0.1, 0.08, -0.004], knee, ankle), calf = ellipsoid(0.097, 0.37, -0.022, 0.045, 0.12, 0.045);
  const f = (x, y, z) => {
    const ax = Math.abs(x), s = x > 0 ? 2 : 9;
    let leg = smin(smin(thigh(ax, y, z), shin(ax, y, z), 0.03), calf(ax, y, z) - loose * 0.5, 0.03);
    const p = smin(pelvis(x, y, z), seat(x, y, z), 0.04) - loose;
    if (Math.min(leg, p) > 0.08) return Math.min(leg, p) - 0.03;
    const w = ridge(ax * 9 + z * 7, y * 21 + z * 14, s) * (0.25 + 0.9 * bump(y, 0.5, 0.07) + 1.0 * bump(y, hem + 0.05, 0.06)) + 0.7 * ridge(ax * 16 - y * 13, y * 5, z * 8 + s) * bump(y, 0.84, 0.07);
    leg = smax(leg, -(ax - 0.004), 0.008); // the legs do not merge into a skirt
    let d = smin(leg, p, 0.035) - fold * (w - 0.25);
    if (relief) d -= relief(x, y, z);
    return smax(d, hem - 0.012 * smooth(0.04, -0.05, z) - y, 0.004);
  };
  return {
    name: 'pants', f, bounds: [[-0.21, hem - 0.03, -0.17], [0.21, 1.12, 0.17]], h, tris, skin: legSkin,
    bump: (x, y, z) => 0.001 * (ridge(x * 40, y * 40, z * 40) - 0.3) + 0.0002 * noise(x * 620, y * 620, z * 620) + (extraBump ? extraBump(x, y, z) : 0),
    color: painted(base, paint),
  };
}

/** style: 'shoe', 'sneaker' or 'boot'. */
export function makeShoes({ tone, sole = '#17150f', style = 'shoe', shaft = 0.1, rough = 0.38, tris = 3600, slim = 1, cap }) {
  const X = 0.1, base = hex(tone), sc = hex(sole), sneaker = style === 'sneaker', st = sneaker ? 0.026 : 0.016;
  const heel = ellipsoid(X, 0.045, -0.022, 0.037 * slim, 0.05, 0.05), toe = ellipsoid(X + 0.003, 0.03, 0.135, 0.044 * slim, sneaker ? 0.042 : 0.036, 0.078), mid = cone([X, 0.055, 0], [X, 0.036, 0.11], 0.04 * slim, 0.036 * slim);
  const leg = cone([X, 0.07, -0.008], [X, shaft + 0.05, -0.012], style === 'boot' ? 0.05 : 0.044, style === 'boot' ? 0.063 : 0.046);
  const outline = (x, z) => { const t = clamp((z + 0.03) / 0.17), cx = X + 0.004 * t, r = lerp(0.036, 0.043, smooth(0.2, 0.9, t)) * slim * (1 - 0.1 * bump(t, 0.4, 0.15)); return Math.hypot(x - cx, z - lerp(-0.03, 0.155, t)) - r - 0.004; };
  const lace = (x, y, z) => (z > 0.035 && z < 0.108 ? smooth(0.024, 0.018, Math.abs(x - X)) * smooth(0.0035, 0.0015, Math.abs(((z * 1000) % 15) - 7.5) / 1000) : 0);
  const f = (sx, y, z) => {
    const x = Math.abs(sx);
    let d = smin(smin(heel(x, y, z), toe(x, y, z), 0.05), mid(x, y, z), 0.03);
    d = smin(d, smax(leg(x, y, z), y - shaft, 0.006), 0.025);
    d -= 0.0015 * bump(z, 0.098, 0.006) * smooth(0.03, 0.05, y) + (style === 'boot' ? 0.004 * (ridge(x * 20, y * 30, z * 20) - 0.3) * smooth(0.06, 0.12, y) : 0) + 0.0028 * lace(x, y, z) * smooth(0.04, 0.05, y);
    const o = outline(x, z), s = smax(o, Math.abs(y - st / 2 - 0.001) - st / 2, 0.003);
    return Math.min(smax(d, st * 0.6 - y, 0.004), s);
  };
  return {
    name: 'shoes', f, bounds: [[-0.17, -0.01, -0.1], [0.17, shaft + 0.02, 0.24]], h: 0.0034, tris, density: 1.2, skin: shoeSkin,
    bump: (x, y, z) => 0.0003 * noise(x * 260, y * 260, z * 260) + 0.0004 * (ridge(x * 60, y * 60, z * 60) - 0.3),
    color: (sx, y, z, n, out) => {
      const x = Math.abs(sx), k = 1 + 0.12 * fbm(x * 40, y * 40, z * 40), worn = 0.25 * smooth(0.05, 0.45, fbm(x * 30, y * 30, z * 30 + 5));
      if (y < st + 0.001) { out.c = [...scale(sc, k * (0.8 + 0.2 * smooth(0, 0.01, y))), 0.85, 0]; return; }
      if (cap && smax(0.118 - z, y - 0.056, 0.004) < 0) { out.c = [...scale(hex(cap), k), 0.6, 0]; stitch(Math.abs(z - 0.119), out.c, 0.5); return; } // rubber toe cap
      const c = mix(scale(base, k), [0.32, 0.3, 0.27], worn * smooth(0.09, 0.02, y));
      const l = lace(x, y, z) * smooth(0.04, 0.05, y);
      out.c = [...mix(c, sneaker ? [0.93, 0.92, 0.9] : [0.05, 0.05, 0.05], l * 0.7), rough + 0.3 * worn, 0];
    },
  };
}

/** A strip or panel lying on another garment: `region` is a 2D distance (x, y, z) => m, negative inside. */
export const patch = (under, region, thick, { name = 'patch', bounds, color, skin = topSkin(), h = 0.003, tris = 1200, density = 1.3, bump: b } = {}) => {
  const f = (x, y, z) => {
    const u = under(x, y, z);
    if (u > 0.05) return u - 0.02;
    return Math.max(smax(u - thick, region(x, y, z), 0.0025), -u - 0.012);
  };
  return { name, f, bounds, h, tris, density, skin, color, bump: b, hidden: (x, y, z) => under(x, y, z) < -0.004 };
};

/** Fold-down collar. top/bottom: heights; flare: how far the lower edge stands out; gap: half opening at the front. */
export const makeCollar = ({ name = 'collar', top = 1.552, bottom = 1.498, r = 0.0605, flare = 0.42, point = 0.034, gap = 0.004, thick = 0.0036, color, bump: b, tris = 1500 }) => {
  const f = (x, y, z) => {
    const Y = y + 0.32 * (z < 0 ? 0 : -z) + 0.0, a = Math.hypot(x / 1.04, z + 0.013);
    const front = smooth(-0.02, 0.06, z);
    const R = r + Math.max(0, top - Y) * flare;
    const spread = gap + (top - Y) * 0.45;
    let d = (Math.abs(a - R) - thick) * 0.85;
    d = smax(d, Y - top + 0.012 * front, 0.003);
    d = smax(d, bottom - point * front * smooth(0.06, 0.02, Math.abs(x)) - Y, 0.003);
    return smax(d, front > 0.3 ? spread - Math.abs(x) : -1, 0.003);
  };
  return { name, f, bounds: [[-0.13, bottom - 0.06, -0.13], [0.13, top + 0.06, 0.15]], h: 0.0027, tris, density: 1.4, skin: topSkin(), color, bump: b };
};

export const paintOf = (fn) => (x, y, z, n, out) => { out.c = fn(x, y, z); };
export const flat = (tone, rough = 0.6, metal = 0, vary = 0.1) => { const b = hex(tone); return (x, y, z, n, out) => { out.c = [...scale(b, 1 + vary * fbm(x * 45, y * 45, z * 45)), rough, metal]; }; };

/** Small hard parts of one colour: buttons, buckles, radios. */
export const solid = (name, f, bounds, color, { skin = topSkin(), h = 0.002, tris = 700, density = 1.6, bump: b } = {}) => ({ name, f, bounds, color, skin, h, tris, density, bump: b });

/** Buttons sitting on the front of a garment at the points [[x, y], ...]. */
export const makeButtons = (under, pts, tone, { r = 0.0075, metal = 0, rough = 0.35 } = {}) => {
  const spots = pts.map(([x, y]) => { let z = 0.25; while (z > 0 && under(x, y, z) > 0.0005) z -= Math.max(0.0004, under(x, y, z) * 0.5); return [x, y, z]; });
  const f = (x, y, z) => { let d = Infinity; for (const [a, b, c] of spots) { const q = Math.hypot(x - a, y - b); d = Math.min(d, Math.max(q - r, Math.abs(z - c - 0.0015) - 0.0025 + 0.0012 * smooth(r * 0.75, r * 0.45, q))); } return d; };
  const xs = spots.map((s) => s[0]), ys = spots.map((s) => s[1]), zs = spots.map((s) => s[2]);
  return solid('buttons', f, [[Math.min(...xs) - 0.015, Math.min(...ys) - 0.015, Math.min(...zs) - 0.01], [Math.max(...xs) + 0.015, Math.max(...ys) + 0.015, Math.max(...zs) + 0.015]], flat(tone, rough, metal), { h: 0.0014, tris: 90 * pts.length });
};

export const stitch = (d, c, k = 0.5) => { const s = Math.exp(-((d / 0.0011) ** 2)) * k; c[0] *= 1 - s; c[1] *= 1 - s; c[2] *= 1 - s; };
export { box, bone, line2, polygon, placed };
