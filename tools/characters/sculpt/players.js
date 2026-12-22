// The seven playable characters, after docs/character_concepts.png (01-06) and the turnaround of 07.
// The camera sits behind the player, so the back carries as much detail as the front: hoods, bags, lettering.
import { bone, legSkin, makeHair, makeHands, makeHead, topSkin } from './body.js';
import { alongFore, alongUpper, cloth, flat, makeButtons, makeCollar, makePants, makeShoes, makeTop, onSleeve, patch, put, solid, stitch } from './clothes.js';
import { hung, jeans, seams, shortBack, smoothUnion, specsShape } from './people.js';
import { blend, box, bump, clamp, cone, ellipsoid, fbm, hex, lerp, line2, mix, noise, placed, ridge, scale, smax, smin, smooth, union } from './sdf.js';

const player = (file, name, make) => ({ name, clips: [], make, out: [`assets/characters/${file}.glb`, `public/characters/${file}.glb`] });

// ------------------------------------------------------------------ shared pieces
/** A hood lying on the back: a roll round the neck that comes down to the front opening, and the pouch behind it. open: half gap at the front. */
const makeHood = (under, paint, { size = 1, open = 0.013, end = 1.455 } = {}) => {
  const N = 20, path = [];
  for (let i = 0; i <= N; i++) {
    const b = i / N, a = b * Math.PI * 0.98, at = (r, y) => [Math.max(Math.sin(a) * r, b > 0.5 ? open : 0), y, -0.018 - Math.cos(a) * r];
    let r = lerp(0.094, 0.084, smooth(0, 0.5, b)), y = 1.532;
    if (b < 0.68) while (y > 1.47 && under(...at(r, y)) > 0.002) y -= 0.001; // over the shoulders: rest on top
    else { y = lerp(1.505, end, smooth(0.66, 1, b)); r = 0.17; while (r > 0.066 && under(...at(r, y)) > 0.002) r -= 0.001; } // down the chest: lie against it
    path.push({ at, r, y, t: lerp(0.021 * size, 0.0115, smooth(0.05, 0.8, b)) });
  }
  for (let k = 0; k < 4; k++) for (const key of ['r', 'y']) { const v = path.map((q) => q[key]); path.forEach((q, i) => { q[key] = (v[Math.max(0, i - 1)] + 2 * v[i] + v[Math.min(N, i + 1)]) / 4; }); }
  const roll = [];
  for (let i = 0; i < N; i++) {
    const [p, q] = [path[i], path[i + 1]], P = p.at(p.r + p.t * 0.35, p.y + p.t * 0.3), Q = q.at(q.r + q.t * 0.35, q.y + q.t * 0.3), lower = ([x, y, z]) => [x * 1.09, y - 0.016, (z + 0.018) * 1.09 - 0.018];
    roll.push(cone(P, Q, p.t, q.t), cone(lower(P), lower(Q), p.t * 0.85, q.t * 0.85));
  }
  const zb = surfaceZ(under, 0, 1.43, -1), pouch = blend(0.03, ellipsoid(0, 1.478, zb - 0.002, 0.104 * size, 0.05 * size, 0.036 * size), ellipsoid(0, 1.42, zb - 0.004, 0.072 * size, 0.078 * size, 0.032 * size));
  const sag = (x, y) => y - 2.6 * x * x; // cloth hangs in U-shaped folds
  const f = (sx, y, z) => {
    const x = Math.abs(sx);
    let d = Infinity;
    for (const c of roll) d = smin(d, c(x, y, z), 0.005);
    d = smin(d, pouch(x, y, z), 0.016);
    if (d > 0.05) return d - 0.02;
    const back = smooth(-0.03, -0.09, z), v = sag(sx, y) + 0.004 * noise(sx * 20, y * 20, 3);
    d += back * (0.0065 * Math.exp(-(((v - 1.497) / 0.0055) ** 2)) + 0.0035 * Math.exp(-(((v - 1.452) / 0.007) ** 2)) + 0.0025 * Math.exp(-(((v - 1.412) / 0.007) ** 2)));
    return d - 0.0035 * (ridge(sx * 15, y * 15, z * 15) - 0.35);
  };
  return {
    name: 'hood', f, bounds: [[-0.2, 1.31, -0.24], [0.2, 1.6, 0.17]], h: 0.0036, tris: 4600, density: 1.3, skin: topSkin(), hidden: (x, y, z) => under(x, y, z) < -0.006,
    bump: (x, y, z) => 0.0008 * (ridge(x * 38, y * 38, z * 38) - 0.3) + 0.0002 * noise(x * 620, y * 620, z * 620),
    color: (x, y, z, n, out) => { out.c = paint(x, y, z); if (z < -0.06) { stitch(Math.abs(x) + (sag(x, y) > 1.49 ? 1 : 0), out.c, 0.45); stitch(Math.abs(sag(x, y) - 1.508), out.c, 0.45); } },
  };
};

/** Trousers drawn in above height y, so they stay under a loose hem. */
const tuck = (pants, y0, by = 0.02) => { const f = pants.f; pants.f = (x, y, z) => f(x, y, z) + by * smooth(y0 - 0.02, y0 + 0.01, y); return pants; };

/** Bulging side pockets with a flap on cargo trousers. */
const cargo = (pants, paint, { y0 = 0.68, w = 0.058, h = 0.075 } = {}) => {
  const side = (x) => (Math.abs(x) < 0.118 ? 1 : 0);
  const body = (x, y, z) => Math.max(Math.abs(z + 0.004) - w, Math.abs(y - y0) - h) + side(x), flap = (x, y, z) => Math.max(Math.abs(z + 0.004) - w - 0.003, Math.abs(y - y0 - h + 0.012) - 0.02) + side(x);
  const b = [[-0.24, y0 - h - 0.02, -0.09], [0.24, y0 + h + 0.03, 0.09]], edge = (r) => (x, y, z, n, out) => { out.c = paint(x, y, z); stitch(Math.abs(r(x, y, z) + 0.005), out.c, 0.5); };
  return [
    patch(pants.f, body, 0.0135, { name: 'cargo', bounds: b, skin: legSkin, color: edge(body), tris: 1400, bump: (x, y, z) => 0.002 * (ridge(y * 30, z * 25, x > 0 ? 1 : 5) - 0.3) }),
    patch(pants.f, flap, 0.0185, { name: 'cargoFlaps', bounds: b, skin: legSkin, color: edge(flap), tris: 900 }),
  ];
};

const leatherOf = (tone) => (x, y, z, n, out) => { const w = smooth(0.05, 0.5, fbm(x * 22, y * 22, z * 22 + 4)), b = hex(tone); out.c = [...mix(scale(b, 1 + 0.25 * fbm(x * 40, y * 40, z * 40)), scale(mix(b, [0.5, 0.42, 0.33], 0.4), 1.2), 0.4 * w), 0.5 + 0.2 * w, 0]; };

/** Bag on a strap from one shoulder to the opposite hip. It rests behind the hip, clear of the swinging arm. s: side of the bag. */
const satchel = (under, s, tone, strapTone, { w = 0.095, h = 0.078 } = {}) => {
  const line = line2([[-0.098 * s, 1.545], [0.02 * s, 1.27], [0.15 * s, 1.0], [0.17 * s, 0.93]]), strap = (x, y) => line(x, y) - 0.0165;
  const c = [0.105 * s, 0.945, -0.175], body = placed(box(0, 0, 0, w, h, 0.036, 0.018), c, 0.06, 0.35 * -s, 0.07 * s), lid = placed(box(0, 0.026, -0.012, w + 0.003, h - 0.022, 0.032, 0.014), c, 0.06, 0.35 * -s, 0.07 * s);
  const leather = leatherOf(tone), buckle = placed(union(box(0.045, -0.022, -0.046, 0.009, 0.013, 0.004, 0.002), box(-0.045, -0.022, -0.046, 0.009, 0.013, 0.004, 0.002)), c, 0.06, 0.35 * -s, 0.07 * s);
  return [
    patch(under, strap, 0.0065, { name: 'strap', bounds: [[-0.21, 0.9, -0.2], [0.21, 1.58, 0.22]], tris: 2000, color: (x, y, z, n, out) => { leatherOf(strapTone)(x, y, z, n, out); stitch(Math.abs(strap(x, y) + 0.004), out.c, 0.45); } }),
    solid('satchel', (x, y, z) => Math.min(body(x, y, z), lid(x, y, z)) - 0.002 * (ridge(x * 18, y * 18, z * 18) - 0.4), [[c[0] - 0.14, 0.83, -0.26], [c[0] + 0.14, 1.05, -0.09]], (x, y, z, n, out) => { leather(x, y, z, n, out); const e = lid(x, y, z); if (e > 0.002) for (let i = 0; i < 3; i++) out.c[i] *= 0.78; }, { skin: bone('Hips'), h: 0.0032, tris: 1500, density: 1.2, bump: (x, y, z) => 0.0003 * noise(x * 350, y * 350, z * 350) }),
    solid('buckles', buckle, [[c[0] - 0.14, 0.85, -0.27], [c[0] + 0.14, 1.0, -0.12]], flat('#8d8468', 0.35, 1), { skin: bone('Hips'), h: 0.0018, tris: 260 }),
  ];
};

/** Point on the front (s = 1) or back (s = -1) of a garment. */
const surfaceZ = (f, x, y, s = 1) => { let z = 0.28; while (z > 0 && f(x, y, z * s) > 0.0004) z -= Math.max(0.0004, f(x, y, z * s) * 0.5); return z * s; };
const cords = (under, tone, len = 0.13) => {
  const part = [];
  for (const s of [1, -1]) {
    let p = null;
    for (let i = 0; i <= 5; i++) { const x = s * (0.026 + 0.012 * (i / 5) + 0.003 * Math.sin(i * 2 + s)), y = 1.462 - (len * i) / 5 - (s > 0 ? 0 : 0.012 * (i / 5)), q = [x, y, surfaceZ(under, x, y) + 0.0035]; if (p) part.push(cone(p, q, 0.0029)); p = q; }
    part.push(cone(p, [p[0], p[1] - 0.014, p[2]], 0.0038));
  }
  return solid('cords', union(...part), [[-0.06, 1.28, 0.04], [0.06, 1.48, 0.2]], flat(tone, 0.8), { h: 0.0018, tris: 800 });
};
const ribs = (hem, cuff = 0.215) => (x, y) => Math.max(smooth(hem + 0.05, hem + 0.046, y) * (1 - onSleeve(x, y)), smooth(cuff - 0.002, cuff + 0.001, alongFore(x, y)) * onSleeve(x, y));

const makeHoodie = ({ paint, dark, hem = 0.9, zip = 0, pocket = true, extra, ...more }) => {
  const rib = ribs(hem);
  return makeTop({
    name: 'hoodie', loose: 0.022, hem, cuff: 0.247, arm: [0.069, 0.06, 0.046], fold: 0.0082, gather: hem + 0.1, neck: 1.52, base: paint,
    relief: (x, y, z) => -0.004 * rib(x, y) + (pocket && z > 0.03 ? 0.0042 * smooth(0.003, -0.002, Math.max(Math.abs(y - 1.055) - 0.062, Math.abs(x) - lerp(0.135, 0.075, smooth(1.03, 1.117, y)))) : 0) + (zip && z > 0.03 ? 0.0025 * smooth(0.013, 0.009, Math.abs(x)) : 0),
    paint: (x, y, z, n, c) => {
      put(c, dark(x, y, z), rib(x, y));
      if (pocket && z > 0.03) stitch(Math.abs(Math.max(Math.abs(y - 1.055) - 0.062, Math.abs(x) - lerp(0.135, 0.075, smooth(1.03, 1.117, y))) + 0.004), c, 0.5);
      if (zip && z > 0.03) { const w = Math.abs(x); put(c, hex('#b9b4ac'), smooth(0.0085, 0.0075, w)); if (w < 0.0035) { put(c, [0.5, 0.5, 0.5], (y * 1000) % 5 < 2.5 ? 0.9 : 0.1); c[3] = 0.4; } }
      stitch(Math.abs(alongUpper(x, y) - 0.02) + (Math.abs(x) > 0.17 ? 0 : 1), c, 0.45); // shoulder seam
      if (extra) extra(x, y, z, n, c);
    },
    extraBump: (x, y, z) => 0.0011 * Math.sin((onSleeve(x, y) > 0.5 ? z * 700 : Math.atan2(z, x) * 95)) * rib(x, y),
    ...more,
  });
};

/** Block letters. at: [centre x, centre y] of the text, size: letter height; ink(x, y) -> 0..1. Pass -x for the back. */
const FONT = { S: '01111 10000 10000 01110 00001 00001 11110', E: '11111 10000 10000 11110 10000 10000 11111', C: '01111 10000 10000 10000 10000 10000 01111', U: '10001 10001 10001 10001 10001 10001 01110', R: '11110 10001 10001 11110 10100 10010 10001', I: '111 010 010 010 010 010 111', T: '11111 00100 00100 00100 00100 00100 00100', Y: '10001 10001 01010 00100 00100 00100 00100' };
const lettering = (text, [cx, cy], size) => {
  const p = size / 7, glyphs = [...text].map((c) => FONT[c].split(' ')), total = glyphs.reduce((s, g) => s + g[0].length + 1, -1) * p;
  return (x, y) => {
    let u = (x - cx + total / 2) / p;
    const v = (cy + size / 2 - y) / p;
    if (v < 0 || v >= 7 || u < 0) return 0;
    for (const g of glyphs) { if (u < g[0].length) return g[Math.floor(v)][Math.floor(u)] === '1' ? 1 : 0; u -= g[0].length + 1; if (u < 0) return 0; }
    return 0;
  };
};

const longHairSkin = (x, y) => { const k = smooth(1.42, 1.56, y); return [['Head', k], ['Spine2', 1 - k]]; };
const tousled = (x, y, z) => { const n = noise(x * 38, y * 38, z * 38) * 0.8; return y > 1.735 ? [0.5 * Math.sign(x) + n, -0.45, z > 0.0 ? 0.55 : -0.8] : [0.2 * n, -1, z > 0.03 ? 0.25 : -0.25]; };
const falling = (x, y, z) => (y > 1.76 ? [Math.sign(x) * 0.9, -0.5, z > 0.03 ? 0.7 : -0.7] : [0.12 * Math.sign(x), -1, 0.02]);

export const PLAYERS = {
  '01': player('01_the_wanderer', 'The_Wanderer', () => {
    const tone = '#d2a27d', char = cloth('#33353b', { melange: 0.14, dirt: 0.2 }), dark = cloth('#25272c', { melange: 0.08 });
    const head = makeHead({ width: 0.98, jaw: 0.88, noseW: 0.92, eyeOpen: 1.05, iris: '#3a2718', brow: '#17120f', browThick: 1.2, stubble: 0.14, lip: '#a5695a', seed: 2 }, tone);
    const fringe = union(...[[-0.05, 1.7], [-0.03, 1.693], [-0.011, 1.712], [0.012, 1.698], [0.033, 1.706], [0.052, 1.695]].map(([x, y]) => cone([x * 0.75 - 0.004, 1.768, 0.066], [x * 1.12 + 0.005, y, 0.096 - 7 * x * x], 0.0145, 0.0025)));
    const hair = makeHair(head, { color: '#1b1613', front: 1.722, side: 1.635, nape: 1.572, thick: (x, y, z) => 0.017 + 0.018 * smooth(1.69, 1.78, y) + 0.007 * noise(x * 42, y * 34, z * 42), flow: tousled, length: 0.062, lift: 0.009, strands: 1300, extra: fringe });
    const hoodie = makeHoodie({ paint: char, dark, hem: 0.89, skirt: [0.192, 0.152] });
    const pants = tuck(makePants({ base: cloth('#2d2723', { dirt: 0.28 }), paint: seams(0.5), loose: 0.018, knee: 0.074, ankle: 0.068, hem: 0.11, fold: 0.0095 }), 0.905);
    return {
      layers: [...head.layers, hair.layer, makeHands(tone, { glove: '#1a1a1c', fingerless: true, fat: 0.0012, gripL: 0.22, gripR: 0.22 }), hoodie, makeHood(hoodie.f, char, { size: 1.06 }), cords(hoodie.f, '#8a8c90'), pants,
        ...cargo(pants, cloth('#352e28', { dirt: 0.25 })), ...satchel(hoodie.f, 1, '#4c3b2a', '#372b20'), makeShoes({ tone: '#3b2e25', sole: '#1d1916', style: 'boot', shaft: 0.2, rough: 0.62 })],
      ribbons: hair.ribbons,
    };
  }),

  '02': player('02_the_commuter', 'The_Commuter', () => {
    const tone = '#dcb08f', beige = cloth('#ab8e66', { melange: 0.05, dirt: 0.12, rough: 0.82 }), beigeDark = cloth('#8f744f', { dirt: 0.1 });
    const head = makeHead({ female: true, width: 0.9, jaw: 0.6, chin: 0.003, noseW: 0.78, noseL: -0.004, cheek: 1.05, lips: 1.1, eyeOpen: 1.2, browThick: 0.8, iris: '#33221a', brow: '#15110f', lip: '#a3524c', neck: 0.041 }, tone);
    const bobShape = (x, y, z) => { const w = noise(Math.atan2(x, z) * 6, y * 5, 2); let d = ellipsoid(0, 1.668, -0.016, 0.1, 0.128, 0.112)(x, y, z); d = smin(d, ellipsoid(0, 1.618, -0.03, 0.103, 0.062, 0.098)(x, y, z), 0.03) - 0.003 * w; d = smax(d, 1.572 + 0.006 * w - 0.12 * z - y, 0.008); return smax(d, -ellipsoid(0, 1.625, 0.115, 0.071, 0.118, 0.112)(x, y, z), 0.01); };
    const hair = makeHair(head, { color: '#15110f', front: 1.735, side: 1.6, nape: 1.6, thick: () => 0.02, flow: falling, length: 0.09, lift: 0.002, strands: 1100, extra: bobShape, tris: 6000 });
    const coat = makeTop({
      name: 'coat', loose: 0.015, hem: 0.56, skirt: [0.225, 0.19], cuff: 0.235, arm: [0.06, 0.052, 0.046], broad: -0.011, bust: 0.008, waist: 0.022, fold: 0.0062, base: beige, gather: 1.08, tris: 11000, band: 0.05, neck: 1.53, cut: [[[0, 1.33], [0.05, 1.47], [0.04, 1.6], [-0.04, 1.6], [-0.05, 1.47]]],
      relief: (x, y, z) => (z > 0.02 ? 0.003 * smooth(0.046, 0.05, x + 0.01) : 0) + 0.003 * smooth(0.185, 0.189, alongFore(x, y)) * onSleeve(x, y) + (z < 0 ? 0.0016 * smooth(1.33, 1.336, y - 0.25 * x * x) * (1 - onSleeve(x, y)) : 0),
      paint: (x, y, z, n, c) => { if (z > 0.02) stitch(Math.abs(x - 0.039), c, 0.7); if (z < -0.03) { stitch(Math.abs(x) + (y > 1.32 ? 1 : 0), c, y < 0.82 ? 1 : 0.5); stitch(Math.abs(y - 1.338 - 0.25 * x * x), c, 0.4); } if (onSleeve(x, y) > 0.5) stitch(Math.abs(alongFore(x, y) - 0.186), c, 0.6); },
    });
    const shirt = makeTop({ name: 'shirt', loose: 0.003, hem: 1.25, cuff: 0.02, band: 0.0, neck: 1.49, bust: 0.006, broad: -0.01, arm: [0.048, 0.042, 0.036], fold: 0.002, base: cloth('#29292e'), tris: 700 }); shirt.hidden = (x, y, z) => coat.f(x, y, z) < -0.012;
    const lapel = (x, y, z) => { const ax = Math.abs(x); return Math.max(lerp(0.0, 0.05, smooth(1.32, 1.47, y)) - ax, ax - lerp(0.0, 0.112, smooth(1.32, 1.42, y)), 1.325 - y, y - 1.475 + 0.3 * ax) + (z < 0 ? 1 : 0); };
    const lapels = patch(coat.f, lapel, 0.006, { name: 'lapels', bounds: [[-0.13, 1.3, 0], [0.13, 1.5, 0.2]], color: (x, y, z, n, out) => { out.c = beigeDark(x, y, z); stitch(Math.abs(lapel(x, y, z) + 0.004), out.c, 0.4); }, tris: 1100 });
    const front = smoothUnion(coat.f, shirt.f, 0.012), under = (x, y, z) => (z > 0 ? smin(front(x, y, z), lapels.f(x, y, z), 0.006) : front(x, y, z));
    const belt = (x, y) => Math.abs(y - 1.085) - 0.021;
    return {
      layers: [...head.layers, hair.layer, makeHands(tone, { size: 0.9, glove: '#1d1b1c', fingerless: true, fat: 0.001, gripL: 0.2, gripR: 0.2 }), coat, shirt,
        makeCollar({ top: 1.55, r: 0.056, flare: 0.72, bottom: 1.488, point: 0.022, gap: 0.03, thick: 0.0045, color: (x, y, z, n, out) => { out.c = beigeDark(x, y, z); }, tris: 1700 }),
        lapels,
        patch(coat.f, belt, 0.0065, { name: 'belt', bounds: [[-0.2, 1.05, -0.17], [0.2, 1.12, 0.18]], color: leatherOf('#43331f'), tris: 1300 }),
        patch(coat.f, (x, y, z) => Math.abs(Math.max(Math.abs(x) - 0.02, Math.abs(y - 1.085) - 0.02)) - 0.0035 + (z < 0 ? 1 : 0), 0.0105, { name: 'buckle', bounds: [[-0.035, 1.05, 0.04], [0.035, 1.12, 0.19]], color: flat('#b8a25a', 0.3, 1), h: 0.0018, tris: 450 }),
        patch(coat.f, (x, y, z) => Math.max(Math.abs(Math.abs(alongUpper(x, y) - 0.012)) - 0.05, Math.abs(z + 0.004) - 0.0135) + (Math.abs(x) < 0.1 || y < 1.42 ? 1 : 0), 0.0055, { name: 'epaulettes', bounds: [[-0.25, 1.4, -0.03], [0.25, 1.54, 0.03]], color: (x, y, z, n, out) => { out.c = beigeDark(x, y, z); }, tris: 400 }),
        makeButtons(coat.f, [[0.06, 1.215], [-0.045, 1.215], [0.06, 0.97], [-0.045, 0.97], [0.064, 0.86], [-0.048, 0.86]], '#3f2f1e', { r: 0.0105 }),
        ...satchel(under, -1, '#3e3024', '#2f251c', { w: 0.1, h: 0.072 }),
        tuck(makePants({ base: cloth('#28282d', { dirt: 0.12 }), loose: 0.008, knee: 0.068, ankle: 0.074, hem: 0.1, fold: 0.006, paint: seams(0.4) }), 0.64, 0.03), makeShoes({ tone: '#2b2420', style: 'boot', shaft: 0.17, slim: 0.93, rough: 0.5 })],
      ribbons: hair.ribbons,
    };
  }),

  '03': player('03_the_technician', 'The_Technician', () => {
    const tone = '#c4946f', navy = cloth('#28364c', { melange: 0.07, dirt: 0.2 }), navyDark = cloth('#1c2737', { dirt: 0.12 }), sage = cloth('#5f6a62', { melange: 0.14 });
    const head = makeHead({ width: 1.0, jaw: 0.92, noseW: 1.0, cheek: 0.95, iris: '#2e1e13', brow: '#1a1411', browThick: 1.05, stubble: 0.2, age: 0.15, lip: '#985f50' }, tone);
    const hair = makeHair(head, { color: '#1d1814', front: 1.732, side: 1.645, nape: 1.58, thick: (x, y, z) => 0.012 + 0.017 * smooth(1.7, 1.78, y) + 0.005 * noise(x * 40, y * 30, z * 40), flow: (x, y, z) => (y > 1.735 ? [0.8, -0.2, z > 0.03 ? 0.5 : -0.6] : [0.05 * Math.sign(x), -1, -0.15]), length: 0.05, lift: 0.006, strands: 950 });
    const tape = (x, y) => (onSleeve(x, y) > 0.5 ? Math.abs(alongUpper(x, y) - 0.16) - 0.021 : Math.abs(y - 1.245) - 0.017);
    const jacket = makeTop({
      name: 'jacket', loose: 0.019, hem: 0.955, cuff: 0.215, arm: [0.067, 0.058, 0.05], broad: 0.004, fold: 0.0072, gather: 1.05, neck: 1.52, base: navy,
      relief: (x, y, z) => (z > 0.03 ? 0.0026 * smooth(0.018, 0.014, Math.abs(x)) : 0) + 0.0045 * smooth(0.168, 0.172, alongFore(x, y)) * onSleeve(x, y) + 0.001 * smooth(0.001, -0.001, tape(x, y)),
      paint: (x, y, z, n, c) => {
        const t = smooth(0.0008, -0.0008, tape(x, y)); put(c, scale([0.7, 0.72, 0.73], 1 + 0.07 * noise(x * 200, y * 200, z * 200)), t); c[3] = lerp(c[3], 0.42, t);
        if (z > 0.03) { stitch(Math.abs(Math.abs(x) - 0.017), c, 0.55); put(c, [0.07, 0.08, 0.1], smooth(0.0045, 0.0035, Math.abs(x))); }
        if (z < 0) stitch(Math.abs(y - 1.4 - 0.1 * x * x) + onSleeve(x, y), c, 0.55);
        put(c, navyDark(x, y, z), 0.75 * smooth(0.98, 0.978, y)); if (onSleeve(x, y) > 0.5) stitch(Math.abs(alongFore(x, y) - 0.17), c, 0.6);
      },
    });
    const pocketAt = (x, y, z) => Math.max(Math.abs(Math.abs(x) - 0.09) - 0.035, Math.abs(y - 1.335) - 0.036) + (z < 0 ? 1 : 0);
    const badge = (x, y, z) => Math.max(Math.abs(x - 0.088) - 0.021, Math.abs(y - 1.3) - 0.03) + (z < 0 ? 1 : 0);
    const pants = makePants({ base: cloth('#38362f', { dirt: 0.3 }), paint: seams(0.5), loose: 0.018, knee: 0.074, ankle: 0.067, hem: 0.105, fold: 0.009 });
    const tan = leatherOf('#5a432b');
    const under = (x, y, z) => Math.min(jacket.f(x, y, z), pants.f(x, y, z)), belt = (x, y) => Math.abs(y - 0.968) - 0.023;
    const pouches = union(placed(box(0, 0, 0, 0.052, 0.062, 0.028, 0.012), [-0.115, 0.905, -0.135], 0.05, 0.6, 0), placed(box(0, 0, 0, 0.05, 0.055, 0.03, 0.012), [0.115, 0.91, -0.13], 0.05, -0.6, 0), placed(box(0, 0, 0, 0.034, 0.045, 0.022, 0.009), [0.02, 0.915, -0.158], 0.03));
    const tools = union(cone([-0.135, 0.94, -0.13], [-0.14, 1.035, -0.138], 0.0095, 0.012), cone([-0.105, 0.94, -0.145], [-0.108, 1.02, -0.153], 0.0075, 0.0085), cone([0.105, 0.94, -0.14], [0.1, 1.02, -0.15], 0.006), box(0.1, 1.028, -0.151, 0.017, 0.011, 0.007, 0.003));
    const glasses = specsShape();
    return {
      layers: [...head.layers, hair.layer, makeHands(tone, { glove: '#232326', fingerless: true, fat: 0.0014, gripL: 0.22, gripR: 0.22 }), jacket, makeHood(jacket.f, sage, { open: 0.02 }), pants, ...cargo(pants, cloth('#424038', { dirt: 0.25 })),
        solid('glasses', glasses, [[-0.095, 1.645, -0.02], [0.095, 1.7, 0.125]], flat('#14161a', 0.25), { skin: bone('Head'), h: 0.00115, tris: 1800, density: 1.2 }),
        patch(jacket.f, pocketAt, 0.004, { name: 'pockets', bounds: [[-0.14, 1.28, 0.03], [0.14, 1.39, 0.2]], tris: 700, color: (x, y, z, n, out) => { out.c = navy(x, y, z); stitch(Math.abs(pocketAt(x, y, z) + 0.004), out.c, 0.5); stitch(Math.abs(y - 1.352), out.c, 0.6); } }),
        patch(jacket.f, badge, 0.0085, { name: 'badge', bounds: [[0.05, 1.25, 0.03], [0.125, 1.35, 0.21]], tris: 300, density: 2.2, color: (x, y, z, n, out) => { out.c = [0.86, 0.86, 0.83, 0.3, 0]; put(out.c, hex('#d79a26'), smooth(1.3175, 1.3185, y)); put(out.c, [0.2, 0.24, 0.3], smooth(0.001, -0.001, Math.max(Math.abs(x - 0.08) - 0.008, Math.abs(y - 1.301) - 0.01))); put(out.c, [0.2, 0.2, 0.22], 0.8 * smooth(0.0018, 0.001, Math.abs(((y * 1000) % 6) - 3) / 1000) * (y < 1.289 && y > 1.274 && Math.abs(x - 0.088) < 0.015 ? 1 : 0)); } }),
        patch(under, belt, 0.0085, { name: 'toolbelt', bounds: [[-0.22, 0.93, -0.18], [0.22, 1.01, 0.19]], color: tan, tris: 1600 }),
        patch(under, (x, y, z) => Math.abs(Math.max(Math.abs(x) - 0.021, Math.abs(y - 0.968) - 0.02)) - 0.0035 + (z < 0 ? 1 : 0), 0.0125, { name: 'buckle', bounds: [[-0.035, 0.93, 0.04], [0.035, 1.0, 0.2]], color: flat('#a7a08c', 0.3, 1), h: 0.0018, tris: 450 }),
        solid('pouches', pouches, [[-0.2, 0.82, -0.21], [0.2, 0.99, -0.07]], tan, { skin: bone('Hips'), h: 0.003, tris: 1500, density: 1.2 }),
        solid('tools', tools, [[-0.17, 0.92, -0.18], [0.13, 1.06, -0.1]], (x, y, z, n, out) => { if (x > 0) out.c = [0.55, 0.56, 0.57, 0.3, 1]; else flat(x < -0.122 ? '#d08c1c' : '#a8322a', 0.4)(x, y, z, n, out); }, { skin: bone('Hips'), h: 0.0022, tris: 700 }),
        makeShoes({ tone: '#39322c', sole: '#1c1a18', style: 'boot', shaft: 0.19, rough: 0.6 })],
      ribbons: hair.ribbons,
    };
  }),

  '04': player('04_the_student', 'The_Student', () => {
    const tone = '#e2b796', red = cloth('#9c2d2b', { melange: 0.07, dirt: 0.12 }), redDark = cloth('#74201f', { melange: 0.05 });
    const head = makeHead({ female: true, width: 0.89, jaw: 0.56, chin: 0.005, noseW: 0.72, noseL: -0.005, cheek: 1.1, lips: 1.1, eyeOpen: 1.32, browThick: 0.65, iris: '#3b2519', brow: '#1c1512', lip: '#b8605a', neck: 0.041 }, tone);
    const tail = blend(0.03, cone([0, 1.745, -0.1], [0, 1.75, -0.15], 0.016, 0.03), cone([0, 1.745, -0.152], [0.005, 1.62, -0.185], 0.033, 0.036), cone([0.005, 1.62, -0.185], [0.0, 1.46, -0.17], 0.036, 0.008));
    const locks = blend(0.012, cone([0.058, 1.735, 0.062], [0.071, 1.66, 0.056], 0.013, 0.0105), cone([0.071, 1.66, 0.056], [0.066, 1.592, 0.062], 0.0105, 0.005)); // hair left loose beside the face
    const hair = makeHair(head, { color: '#1c1513', front: 1.72, side: 1.63, nape: 1.59, thick: (x, y, z) => 0.01 + 0.008 * smooth(1.71, 1.79, y) + 0.004 * bump(z, 0.075, 0.03), flow: (x, y, z) => (z > 0.045 ? [0.35 * Math.sign(x), -1, 0.3] : z < -0.09 ? [0, y < 1.73 ? -1 : 0.1, 0.02] : [-0.3 * Math.sign(x) * smooth(0, -0.08, z), y < 1.69 ? 0.6 : 0.1, -1]), length: 0.065, lift: 0.004, strands: 1000, extra: (x, y, z) => Math.min(tail(x, y, z), locks(Math.abs(x), y, z)) + 0.004 * noise(x * 170, y * 14, z * 170) });
    const hoodie = makeHoodie({ paint: red, dark: redDark, zip: 1, hem: 0.88, skirt: [0.206, 0.168], broad: -0.008, arm: [0.063, 0.058, 0.045], loose: 0.024 });
    const a22 = (x, z) => Math.atan2(z / 0.85, x) * 22;
    const skirt = {
      name: 'skirt', bounds: [[-0.27, 0.54, -0.24], [0.27, 1.0, 0.24]], h: 0.0042, tris: 5000, skin: topSkin(0.94),
      f: (x, y, z) => { const t = clamp((0.99 - y) / 0.43), rx = lerp(0.162, 0.235, t), rz = lerp(0.118, 0.198, t), p = a22(x, z) / (2 * Math.PI), saw = p - Math.floor(p); return Math.max((Math.hypot(x / rx, z / rz) - 1) * rz * 0.9 - 0.009 * t * (saw - 0.5), 0.565 - y, y - 0.985); },
      bump: (x, y, z) => 0.0002 * noise(x * 600, y * 600, z * 600), hidden: (x, y, z) => hoodie.f(x, y, z) < -0.012,
      color: (x, y, z, n, out) => { out.c = cloth('#25252d', { dirt: 0.08 })(x, y, z); put(out.c, [0.42, 0.42, 0.46], 0.8 * smooth(0.003, 0.002, Math.abs(y - 0.592))); },
    };
    const canvas = cloth('#2f3743', { melange: 0.1, dirt: 0.2 }), bag = blend(0.012, placed(box(0, 0, 0, 0.142, 0.2, 0.066, 0.045), [0, 1.265, -0.2], -0.05), placed(box(0, 0, 0, 0.108, 0.085, 0.03, 0.024), [0, 1.175, -0.273], -0.05), placed(box(0, 0, 0, 0.078, 0.032, 0.018, 0.014), [0, 1.35, -0.262], -0.05));
    const bagF = (x, y, z) => bag(x, y, z) - 0.003 * (ridge(x * 13, y * 13, z * 13) - 0.4) + 0.002 * Math.exp(-(((y - 1.415 + 0.25 * (z + 0.2)) / 0.0026) ** 2)) + 0.002 * Math.exp(-(((y - 1.24) / 0.0024) ** 2)) * smooth(-0.255, -0.27, z);
    const strapAt = (x, y, z) => Math.max(Math.abs(Math.abs(x) - lerp(0.12, 0.085, smooth(1.2, 1.45, y))) - 0.0195, z > 0 ? 1.16 - y : 1.36 - y);
    return {
      layers: [...head.layers, hair.layer, makeHands(tone, { size: 0.87, gripL: 0.15, gripR: 0.15 }), hoodie, makeHood(hoodie.f, red, { size: 0.98, open: 0.017 }), cords(hoodie.f, '#d8d2c8', 0.1), skirt,
        solid('hairband', (x, y, z) => Math.hypot(Math.hypot(x, y - 1.748) - 0.0235, z + 0.122) - 0.0085, [[-0.04, 1.7, -0.14], [0.04, 1.79, -0.1]], flat('#b8392e', 0.8), { skin: bone('Head'), tris: 350 }),
        solid('backpack', bagF, [[-0.17, 1.03, -0.33], [0.17, 1.5, -0.11]], (x, y, z, n, out) => { out.c = canvas(x, y, z); const zip = Math.min(Math.abs(y - 1.415 + 0.25 * (z + 0.2)), Math.abs(y - 1.24) + (z > -0.26 ? 1 : 0)); put(out.c, [0.05, 0.05, 0.06], smooth(0.004, 0.003, zip)); if (y < 1.1) put(out.c, [0.13, 0.12, 0.12], 0.8); const p = Math.max(Math.abs(x) - 0.02, Math.abs(y - 1.19) - 0.012); if (z < -0.28) put(out.c, [0.62, 0.6, 0.55], smooth(0.001, -0.001, p) * 0.9); }, { skin: bone('Spine2'), h: 0.004, tris: 2800, density: 1.1 }),
        patch(hoodie.f, strapAt, 0.007, { name: 'straps', bounds: [[-0.16, 1.14, -0.16], [0.16, 1.56, 0.2]], tris: 1600, color: (x, y, z, n, out) => { out.c = cloth('#232932')(x, y, z); stitch(Math.abs(strapAt(x, y, z) + 0.004), out.c, 0.4); } }),
        makePants({ base: cloth('#1d1d22', { dirt: 0.04, rough: 0.8 }), loose: -0.004, knee: 0.051, ankle: 0.033, hem: 0.1, fold: 0.0008 }),
        makeShoes({ tone: '#3a3d49', sole: '#d8d5ce', cap: '#d4d1ca', style: 'sneaker', shaft: 0.145, slim: 0.92, rough: 0.72 })],
      ribbons: hair.ribbons,
    };
  }),

  '05': player('05_the_night_guard', 'The_Night_Guard', () => {
    const tone = '#bb8763', navy = cloth('#1d2538', { melange: 0.05, dirt: 0.14 }), navyDark = cloth('#141a29', { dirt: 0.1 });
    const head = makeHead({ width: 1.03, jaw: 1.05, noseW: 1.05, chin: -0.002, age: 0.55, eyeOpen: 0.92, iris: '#2a1b10', brow: '#161110', browThick: 1.2, stubble: 0.45, neck: 0.056, lip: '#8d5546' }, tone);
    const hair = makeHair(head, { color: '#161210', grey: 0.08, front: 1.73, side: 1.65, nape: 1.592, thick: (x, y) => (y > 1.715 ? 0.004 : 0.0065), flow: shortBack, length: 0.02, strands: 320, lift: 0.0015, keep: (x, y) => y < 1.705 });
    const peak = (x, y, z) => Math.max(placed(ellipsoid(0, 0, 0, 0.076, 0.0064, 0.066), [0, 1.733 - 5 * x * x, 0.122], 0.2)(x, y, z), 0.07 - z);
    const dome = (x, y, z) => smax(smin(head.bare(x, y, z) - 0.013, smax(ellipsoid(0, 1.745, 0.0, 0.094, 0.09, 0.108)(x, y, z), y - 1.808 - 0.12 * z, 0.012), 0.02), 1.722 - 0.03 * z - y, 0.004);
    const capText = lettering('SECURITY', [0, 1.768], 0.0135), front = lettering('SECURITY', [0.09, 1.384], 0.0125), back = lettering('SECURITY', [0, 1.375], 0.037), white = [0.8, 0.81, 0.8];
    const jacket = makeTop({
      name: 'jacket', loose: 0.02, hem: 0.945, cuff: 0.238, arm: [0.069, 0.059, 0.047], broad: 0.011, belly: 0.008, fold: 0.0068, gather: 1.05, neck: 1.52, base: navy, cut: [[[0, 1.25], [0.048, 1.46], [0.044, 1.6], [-0.044, 1.6], [-0.048, 1.46]]],
      relief: (x, y, z) => (z > 0.03 ? 0.0025 * smooth(0.004, 0.008, x) : 0) - 0.003 * smooth(0.99, 0.985, y) * (1 - onSleeve(x, y)),
      paint: (x, y, z, n, c) => {
        if (z > 0.03 && y < 1.27) stitch(Math.abs(x - 0.005), c, 0.7);
        put(c, navyDark(x, y, z), 0.7 * Math.max(smooth(0.989, 0.986, y) * (1 - onSleeve(x, y)), smooth(0.205, 0.208, alongFore(x, y)) * onSleeve(x, y)));
        if (z < 0) stitch(Math.abs(y - 1.425) + onSleeve(x, y), c, 0.5);
      },
    });
    const shirtTone = cloth('#87a3c0', { melange: 0.03, dirt: 0.05, rough: 0.8 });
    const shirt = makeTop({ name: 'shirt', loose: 0.005, hem: 1.15, cuff: 0.02, band: 0.063, neck: 1.54, arm: [0.05, 0.043, 0.036], fold: 0.002, base: shirtTone, tris: 1200 }); shirt.hidden = (x, y, z) => jacket.f(x, y, z) < -0.012;
    const tie = (x, y, z) => Math.min(Math.max(Math.abs(x) - lerp(0.02, 0.011, smooth(1.25, 1.49, y)), y - 1.51, 1.18 - y), Math.max(Math.abs(x) - lerp(0.011, 0.017, smooth(1.49, 1.53, y)), Math.abs(y - 1.51) - 0.02)) + (z < 0 ? 1 : 0);
    const pocketAt = (x, y, z) => Math.max(Math.abs(Math.abs(x) - 0.09) - 0.036, Math.abs(y - 1.315) - 0.042) + (z < 0 ? 1 : 0), flapAt = (x, y, z) => Math.max(Math.abs(Math.abs(x) - 0.09) - 0.038, Math.abs(y - 1.346 + 0.18 * Math.abs(Math.abs(x) - 0.09)) - 0.0125) + (z < 0 ? 1 : 0);
    // the words sit on sewn-on labels, which get more texture than the cloth round them
    const label = (name, x0, y0, w, h, side, ink, density) => patch(jacket.f, (x, y, z) => Math.max(Math.abs(x - x0) - w, Math.abs(y - y0) - h) + (z * side < 0 ? 1 : 0), 0.0016, { name, bounds: [[x0 - w - 0.01, y0 - h - 0.01, side > 0 ? 0.02 : -0.2], [x0 + w + 0.01, y0 + h + 0.01, side > 0 ? 0.2 : -0.02]], tris: 700, density, color: (x, y, z, n, out) => { out.c = navyDark(x, y, z); put(out.c, white, 0.92 * ink(x * side, y)); } });
    const pants = makePants({ base: cloth('#1a2132', { dirt: 0.14 }), paint: seams(0.4), loose: 0.014, ankle: 0.07, hem: 0.09, fold: 0.008 });
    const under = (x, y, z) => Math.min(jacket.f(x, y, z), pants.f(x, y, z)), belt = (x, y) => Math.abs(y - 0.948) - 0.022;
    const radio = union(box(-0.12, 0.945, -0.158, 0.026, 0.05, 0.017, 0.006), cone([-0.135, 0.985, -0.158], [-0.136, 1.075, -0.163], 0.0045, 0.0035), box(0.1, 0.945, -0.163, 0.04, 0.032, 0.018, 0.008), box(0.0, 0.94, -0.168, 0.026, 0.026, 0.013, 0.006));
    const torch = hung(-1, union(cone([0.2, 0.835, -0.075], [0.2, 0.828, 0.085], 0.0165), cone([0.2, 0.828, 0.085], [0.2, 0.8265, 0.115], 0.0175, 0.029), cone([0.2, 0.8265, 0.115], [0.2, 0.826, 0.135], 0.029)));
    return {
      layers: [...head.layers, hair.layer, makeHands(tone, { glove: '#121214', fat: 0.0018, gripL: 0.25, gripR: 0.85 }), jacket, shirt, label('nameTag', 0.09, 1.384, 0.046, 0.0105, 1, front, 3.5), label('backLabel', 0, 1.375, 0.122, 0.026, -1, back, 2.2),
        makeCollar({ name: 'shirtCollar', color: (x, y, z, n, out) => { out.c = shirtTone(x, y, z); }, r: 0.0615, top: 1.556 }),
        makeCollar({ top: 1.545, r: 0.071, flare: 0.62, bottom: 1.48, gap: 0.036, thick: 0.0045, point: 0.02, color: (x, y, z, n, out) => { out.c = navyDark(x, y, z); }, tris: 1700 }),
        patch(shirt.f, tie, 0.0065, { name: 'tie', bounds: [[-0.03, 1.16, 0.02], [0.03, 1.55, 0.17]], color: (x, y, z, n, out) => { out.c = cloth('#151b2d', { dirt: 0 })(x, y, z); out.c[3] = 0.6; }, h: 0.0022, tris: 700, bump: (x, y) => 0.002 * bump(y, 1.488, 0.004) }),
        patch(jacket.f, pocketAt, 0.0035, { name: 'pockets', bounds: [[-0.14, 1.26, 0.03], [0.14, 1.37, 0.2]], tris: 700, color: (x, y, z, n, out) => { out.c = navy(x, y, z); stitch(Math.abs(pocketAt(x, y, z) + 0.004), out.c, 0.4); } }),
        patch(jacket.f, flapAt, 0.0066, { name: 'flaps', bounds: [[-0.14, 1.32, 0.03], [0.14, 1.375, 0.2]], tris: 500, color: (x, y, z, n, out) => { out.c = navyDark(x, y, z); } }),
        solid('cap', (x, y, z) => smin(dome(x, y, z), peak(x, y, z), 0.005), [[-0.12, 1.68, -0.14], [0.12, 1.86, 0.21]], (x, y, z, n, out) => { out.c = navyDark(x, y, z); stitch(Math.abs(y - 1.742 + 0.02 * z) + (z > 0.09 ? 1 : 0), out.c, 0.4); if (z > 0.04) put(out.c, white, 0.95 * capText(x, y)); }, { skin: bone('Head'), h: 0.0027, tris: 2600, density: 2.6 }),
        patch(under, belt, 0.0085, { name: 'belt', bounds: [[-0.22, 0.91, -0.18], [0.22, 0.99, 0.19]], color: flat('#131316', 0.42), tris: 1500 }),
        patch(under, (x, y, z) => Math.abs(Math.max(Math.abs(x) - 0.021, Math.abs(y - 0.948) - 0.019)) - 0.0035 + (z < 0 ? 1 : 0), 0.0125, { name: 'buckle', bounds: [[-0.035, 0.91, 0.04], [0.035, 0.98, 0.2]], color: flat('#b8b4a4', 0.28, 1), h: 0.0018, tris: 450 }),
        solid('radio', radio, [[-0.16, 0.88, -0.19], [0.15, 1.09, -0.13]], flat('#111215', 0.5), { skin: bone('Hips'), h: 0.0025, tris: 1300 }),
        solid('torch', torch, [[-0.66, 0.68, -0.1], [-0.42, 0.98, 0.17]], (x, y, z, n, out) => { if (z > 0.155 || (n[2] > 0.75 && z > 0.13)) out.c = [1, 0.96, 0.82, 0.15, 0]; else flat('#25262b', 0.35, 0.6)(x, y, z, n, out); }, { skin: bone('RightHand'), h: 0.0024, tris: 900 }),
        pants, ...cargo(pants, cloth('#1d2537', { dirt: 0.12 })), makeShoes({ tone: '#141518', style: 'boot', shaft: 0.135, rough: 0.4 })],
      ribbons: hair.ribbons,
    };
  }),

  '06': player('06_the_stranger', 'The_Stranger', () => {
    const tone = '#d0a17e', olive = cloth('#535a38', { melange: 0.07, dirt: 0.25 }), oliveDark = cloth('#3e4429', { dirt: 0.15 });
    const head = makeHead({ female: true, width: 0.91, jaw: 0.63, chin: 0.001, noseW: 0.84, cheek: 1.15, lips: 1.05, eyeOpen: 1.05, eyeTilt: 0.04, browThick: 0.95, iris: '#2b1c13', brow: '#120e0c', lip: '#95504a', neck: 0.041 }, tone);
    const long = (x, y, z) => {
      const ax = Math.abs(x), a = Math.atan2(x, z), w = noise(a * 7, y * 5, 3);
      let d = ellipsoid(0, 1.672, -0.018, 0.097, 0.124, 0.111)(x, y, z);
      d = smin(d, blend(0.03, cone([-0.05, 1.62, -0.075], [-0.055, 1.485, -0.1], 0.05, 0.03), cone([0.05, 1.62, -0.075], [0.055, 1.485, -0.1], 0.05, 0.03), cone([0, 1.62, -0.085], [0, 1.48, -0.108], 0.052, 0.03))(x, y, z), 0.03);
      d = smin(d, cone([0.083, 1.66, 0.012], [0.084, 1.485, 0.05], 0.024, 0.013)(ax, y, z), 0.02);
      return smax(d - 0.0045 * w, -ellipsoid(0, 1.625, 0.12, 0.069, 0.125, 0.117)(x, y, z), 0.01);
    };
    const hair = makeHair(head, { color: '#14100e', front: 1.738, side: 1.6, nape: 1.57, thick: () => 0.018, flow: falling, length: 0.13, lift: 0.0022, strands: 1400, extra: long, skin: longHairSkin, low: 1.27, tris: 8000 });
    const jacket = makeTop({
      name: 'jacket', loose: 0.024, hem: 0.865, skirt: [0.198, 0.158], bust: 0.016, cuff: 0.24, arm: [0.069, 0.062, 0.049], broad: -0.004, fold: 0.0086, base: olive, gather: 1.06, neck: 1.52, tris: 10000, cut: [[[-0.03, 0.8], [0.036, 0.8], [0.03, 1.2], [0.05, 1.45], [0.045, 1.6], [-0.045, 1.6], [-0.05, 1.45], [-0.026, 1.2]]],
      relief: (x, y, z) => -0.006 * bump(y, 1.075, 0.008) * (1 - onSleeve(x, y)) + 0.0025 * smooth(0.2, 0.203, alongFore(x, y)) * onSleeve(x, y),
      paint: (x, y, z, n, c) => { if (z < 0) { stitch(Math.abs(y - 1.415 - 0.1 * x * x) + onSleeve(x, y), c, 0.5); stitch(Math.abs(x) + (y > 1.41 ? 1 : 0), c, 0.4); } if (z > 0.03) stitch(Math.abs(Math.abs(x) - lerp(0.052, 0.066, smooth(1.2, 1.45, y))), c, 0.45); if (onSleeve(x, y) > 0.5) stitch(Math.abs(alongFore(x, y) - 0.201), c, 0.6); },
    });
    const top = makeTop({ name: 'top', loose: 0.006, hem: 0.93, cuff: 0.02, neck: 1.475, bust: 0.006, broad: -0.012, arm: [0.048, 0.042, 0.036], fold: 0.003, base: cloth('#1c1c1f'), tris: 1500 }); top.hidden = (x, y, z) => jacket.f(x, y, z) < -0.012;
    const pocketAt = (x, y, z) => Math.max(Math.abs(Math.abs(x) - 0.113) - 0.036, Math.abs(y - 0.96) - 0.046) + (z < 0 ? 1 : 0), flapAt = (x, y, z) => Math.max(Math.abs(Math.abs(x) - 0.113) - 0.039, Math.abs(y - 1.0) - 0.015) + (z < 0 ? 1 : 0);
    const pants = tuck(makePants({ base: cloth('#33342a', { dirt: 0.3 }), paint: seams(0.5), loose: 0.015, knee: 0.07, ankle: 0.067, hem: 0.12, fold: 0.0095 }), 0.89);
    return {
      layers: [...head.layers, hair.layer, makeHands(tone, { size: 0.9, gripL: 0.2, gripR: 0.2 }), jacket, top, makeHood(jacket.f, oliveDark, { size: 1.05, open: 0.056, end: 1.42 }),
        patch(jacket.f, pocketAt, 0.0055, { name: 'pockets', bounds: [[-0.17, 0.9, 0.0], [0.17, 1.03, 0.2]], tris: 700, color: (x, y, z, n, out) => { out.c = olive(x, y, z); stitch(Math.abs(pocketAt(x, y, z) + 0.004), out.c, 0.5); } }),
        patch(jacket.f, flapAt, 0.0088, { name: 'flaps', bounds: [[-0.17, 0.97, 0.0], [0.17, 1.03, 0.2]], tris: 500, color: (x, y, z, n, out) => { out.c = oliveDark(x, y, z); } }),
        ...satchel(smoothUnion(jacket.f, top.f, 0.01), 1, '#3b3127', '#2a231b'), pants, ...cargo(pants, cloth('#3c3d30', { dirt: 0.25 })), makeShoes({ tone: '#2e2821', style: 'boot', shaft: 0.21, slim: 0.94, rough: 0.6 })],
      ribbons: hair.ribbons,
    };
  }),

  '07': player('07_hoodie_visor', 'Hoodie_Visor', () => {
    const tone = '#dcaa87', navy = cloth('#262d42', { melange: 0.12, dirt: 0.14 }), navyDark = cloth('#1a2031', { melange: 0.08 });
    const head = makeHead({ width: 0.98, jaw: 0.86, noseW: 0.9, brow: '#4b301f', stubble: 0.08, lip: '#b0705f' }, tone);
    const hair = makeHair(head, { color: '#553520', front: 1.735, side: 1.65, nape: 1.58, thick: (x, y, z) => 0.011 + 0.021 * smooth(1.7, 1.785, y) + 0.012 * bump(z, 0.07, 0.035) * smooth(1.72, 1.75, y), flow: (x, y, z) => (y > 1.725 ? [0.35 + 0.4 * noise(x * 40, 2, z * 40), z > 0.05 ? 0.7 : -0.2, -0.75] : [0.05 * Math.sign(x), -1, -0.25]), length: 0.058, lift: 0.007, strands: 1100 });
    const hoodie = makeHoodie({ paint: navy, dark: navyDark, hem: 0.88, skirt: [0.206, 0.17], loose: 0.027, arm: [0.074, 0.066, 0.048], fold: 0.0095, broad: 0.004 });
    const baggy = jeans('#3d5b88'), pants = tuck(makePants({ base: baggy, paint: seams(0.5), loose: 0.026, knee: 0.086, ankle: 0.079, hem: 0.075, fold: 0.012 }), 0.9, 0.03);
    const strap = (x, y, z) => smax(head.bare(x, y, z) - 0.0215, Math.abs(y - 1.682 - 0.08 * z) - 0.0135, 0.003);
    const shell = (x, y, z) => Math.max(smax(ellipsoid(0, 1.675, 0.012, 0.102, 0.2, 0.112)(x, y, z), Math.abs(y - 1.676) - lerp(0.031, 0.026, smooth(0.02, 0.09, Math.abs(x))) + 0.011 * bump(x, 0, 0.014) * (y < 1.676 ? 1 : 0), 0.009), 0.028 - z);
    const lens = (x, y, z) => Math.max(smax(ellipsoid(0, 1.675, 0.012, 0.1045, 0.2, 0.1155)(x, y, z), Math.abs(y - 1.677) - lerp(0.0225, 0.018, smooth(0.02, 0.09, Math.abs(x))) + 0.01 * bump(x, 0, 0.014) * (y < 1.676 ? 1 : 0), 0.006), Math.abs(x) - 0.083, 0.04 - z);
    const lace = solid('beltEnd', cone([0.02, 0.9, 0.137], [0.024, 0.82, 0.139], 0.006), [[0, 0.8, 0.12], [0.05, 0.92, 0.16]], flat('#2a2d33', 0.7), { skin: legSkin, tris: 150 });
    return {
      layers: [head.layers[0], hair.layer, makeHands(tone, { gripL: 0.2, gripR: 0.2 }), hoodie, makeHood(hoodie.f, navy, { size: 1.1 }), cords(hoodie.f, '#dcdce0', 0.14), pants, ...cargo(pants, jeans('#33507a'), { w: 0.066, h: 0.082 }), lace,
        solid('visorStrap', strap, [[-0.12, 1.65, -0.15], [0.12, 1.71, 0.1]], (x, y, z, n, out) => { out.c = cloth('#22272f')(x, y, z); put(out.c, [0.35, 0.42, 0.52], smooth(0.0025, 0.0015, Math.abs(y - 1.682 - 0.08 * z))); }, { skin: bone('Head'), h: 0.0026, tris: 1300 }),
        solid('visor', shell, [[-0.12, 1.63, 0.02], [0.12, 1.72, 0.14]], flat('#454f60', 0.4, 0.2), { skin: bone('Head'), tris: 1000 }),
        solid('lens', lens, [[-0.1, 1.64, 0.03], [0.1, 1.71, 0.14]], (x, y, z, n, out) => { const t = smooth(1.655, 1.7, y); out.c = [...mix([0.1, 0.13, 0.19], [0.38, 0.5, 0.64], t), 0.08, 0.35]; }, { skin: bone('Head'), tris: 800 }),
        makeShoes({ tone: '#2b231e', sole: '#cfcfd3', style: 'sneaker', shaft: 0.13, rough: 0.68 })],
      ribbons: hair.ribbons,
    };
  }),
};
