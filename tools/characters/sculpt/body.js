// The human parts shared by every figure: head, eyes, hands, hair, and how the surface follows the bones.
// Same conventions as ../generator.js: metres, feet at y = 0, facing +Z, A-pose, +X is the figure's left.
import { bump, blend, clamp, cone, ellipsoid, fbm, hex, lerp, line2, mirrored, mix, noise, placed, random, ridge, scale, smax, smin, smooth } from './sdf.js';

export const SHOULDER = [0.19, 1.45, 0], ELBOW = [0.335, 1.2, 0], WRIST = [0.465, 0.975, 0];
const EYE = [0.0315, 1.672, 0.0665], EYE_R = 0.0125;

// ------------------------------------------------------------------ skinning
const armAxis = (x, y, z) => {
  // position along the arm (0 shoulder, 1 elbow, 2 wrist) and the distance to its axis
  const seg = (a, b) => {
    const d = [b[0] - a[0], b[1] - a[1]], l2 = d[0] ** 2 + d[1] ** 2;
    const t = ((x - a[0]) * d[0] + (y - a[1]) * d[1]) / l2, c = clamp(t);
    return [t, Math.hypot(x - a[0] - d[0] * c, y - a[1] - d[1] * c, z), Math.sqrt(l2)];
  };
  return [seg(SHOULDER, ELBOW), seg(ELBOW, WRIST)];
};
const trunk = blend(0.05, ellipsoid(0, 0.96, 0, 0.155, 0.12, 0.105), ellipsoid(0, 1.13, 0, 0.135, 0.15, 0.095), ellipsoid(0, 1.32, 0, 0.158, 0.17, 0.11), cone([-0.13, 1.445, 0], [0.13, 1.445, 0], 0.05));

const spineWeights = (y, k, out) => {
  const stops = [['Hips', 0.98], ['Spine', 1.1], ['Spine1', 1.24], ['Spine2', 1.38]];
  if (y <= stops[0][1]) out.push(['Hips', k]);
  else if (y >= stops[3][1]) out.push(['Spine2', k]);
  else for (let i = 0; i < 3; i++) if (y < stops[i + 1][1]) {
    const t = smooth(stops[i][1], stops[i + 1][1], y);
    out.push([stops[i][0], k * (1 - t)], [stops[i + 1][0], k * t]);
    break;
  }
};
const armWeights = (x, y, z, k, out) => {
  const side = x >= 0 ? 'Left' : 'Right';
  const [[t0, , l0], [t1, , l1]] = armAxis(Math.abs(x), y, z);
  const bend = smooth(-0.045, 0.045, (t0 - 1) * l0), hand = smooth(-0.02, 0.03, (t1 - 1) * l1);
  out.push([`${side}Arm`, k * (1 - bend)], [`${side}ForeArm`, k * bend * (1 - hand)], [`${side}Hand`, k * bend * hand]);
};
/** Tops, coats and shirts. skirt: how much of the part below the hips follows the thighs. */
export const topSkin = (skirt = 0.85) => (x, y, z) => {
  const out = [];
  const [a, b] = armAxis(Math.abs(x), y, z);
  const arm = Math.min(a[1], b[1]) - 0.05, wa = Math.abs(x) > 0.09 ? smooth(-0.035, 0.035, trunk(x, y, z) - arm) : 0;
  if (wa > 0) armWeights(x, y, z, wa, out);
  const wl = smooth(1.0, 0.8, y) * skirt * (1 - wa), left = smooth(-0.09, 0.09, x);
  if (wl > 0) out.push(['LeftUpLeg', wl * left], ['RightUpLeg', wl * (1 - left)]);
  spineWeights(y, (1 - wa) * (1 - (wl / (1 - wa || 1))), out);
  return out;
};
export const legSkin = (x, y, z) => {
  const out = [], wl = smooth(1.0, 0.8, y), soft = lerp(0.004, 0.05, smooth(0.8, 0.95, y)), left = smooth(-soft, soft, x);
  for (const [side, s] of [['Left', left], ['Right', 1 - left]]) {
    const k = wl * s;
    if (k <= 0) continue;
    const knee = smooth(0.56, 0.44, y), foot = smooth(0.13, 0.07, y);
    out.push([`${side}UpLeg`, k * (1 - knee)], [`${side}Leg`, k * knee * (1 - foot)], [`${side}Foot`, k * knee * foot]);
  }
  spineWeights(y, 1 - wl, out);
  return out;
};
export const shoeSkin = (x, y, z) => {
  const side = x > 0 ? 'Left' : 'Right', shin = smooth(0.09, 0.16, y), toe = smooth(0.11, 0.16, z) * (1 - shin);
  return [[`${side}Leg`, shin], [`${side}ToeBase`, toe], [`${side}Foot`, 1 - shin - toe]];
};
export const handSkin = (x, y, z) => { const o = []; armWeights(x, y, z, 1, o); return o; };
export const headSkin = (x, y, z) => {
  const head = smooth(1.535, 1.6, y + z * 0.35), chest = smooth(1.52, 1.45, y);
  return [['Head', head], ['Spine2', (1 - head) * chest], ['Neck', (1 - head) * (1 - chest)]];
};
export const bone = (name) => () => [[name, 1]];

// ------------------------------------------------------------------ head
export const FACE = {
  width: 1, jaw: 1, chin: 0, noseW: 1, noseL: 0, cheek: 1, lips: 1, eyeOpen: 1, eyeTilt: 0, browY: 0, neck: 0.054,
  age: 0, stubble: 0, female: false, iris: '#3b2616', brow: '#1a1210', browThick: 1, lip: '#9c5a4c', seed: 1, blank: false,
};

export function makeHead(opts, tone) {
  const F = { ...FACE, ...opts };
  const W = F.width, J = F.jaw;
  const skull = blend(0.05, ellipsoid(0, 1.702, -0.014, 0.0745 * W, 0.09, 0.093), ellipsoid(0, 1.645, 0.018, 0.0595 * W, 0.075, 0.068));
  const jaw = mirrored(cone([0.047 * J * W, 1.61, 0.006], [0.013 * J, 1.576 + F.chin, 0.066], 0.017, 0.0145));
  const cheeks = mirrored(ellipsoid(0.042 * W, 1.645, 0.052, 0.021, 0.02 * F.cheek, 0.022));
  const muzzle = ellipsoid(0, 1.612, 0.068, 0.029, 0.026, 0.024);
  const brow = mirrored(cone([0.012, 1.6905, 0.0815], [0.05 * W, 1.69, 0.057], F.female ? 0.0075 : 0.01, 0.007));
  const nl = 1.645 - F.noseL;
  const bridge = cone([0, 1.69, 0.082], [0, nl + 0.006, 0.106], 0.0062, 0.0082 * F.noseW);
  const tip = ellipsoid(0, nl + 0.001, 0.106, 0.0095 * F.noseW, 0.0085, 0.01);
  const alae = mirrored(ellipsoid(0.0115 * F.noseW, nl - 0.001, 0.0955, 0.0072, 0.0072, 0.0095));
  const nostril = mirrored(ellipsoid(0.0058 * F.noseW, nl - 0.0085, 0.102, 0.0034, 0.0045, 0.0052));
  const orbit = mirrored(ellipsoid(EYE[0], EYE[1] + 0.0005, 0.091, 0.0205, 0.0125, 0.0155));
  const neck = blend(0.03, cone([0, 1.46, -0.022], [0, 1.62, -0.018], F.neck + 0.004, F.neck), mirrored(cone([0.022, 1.468, 0.028], [0.058, 1.63, -0.02], 0.011, 0.013)),
    cone([-0.15, 1.44, -0.012], [0.15, 1.44, -0.012], 0.045), mirrored(cone([0.13, 1.45, -0.02], [0.03, 1.545, -0.032], 0.032, 0.026)));
  const apple = ellipsoid(0, 1.538, 0.027, 0.009, 0.013, 0.011);
  const ear = mirrored(placed((x, y, z) => {
    const o = ellipsoid(0, 0, 0, 0.0075, 0.031, 0.0185)(x, y, z);
    const lobe = ellipsoid(-0.001, -0.026, 0.004, 0.006, 0.01, 0.009)(x, y, z);
    const conch = ellipsoid(0.0075, 0.001, 0.0035, 0.0065, 0.021, 0.0105)(x, y, z);
    const canal = ellipsoid(0.004, -0.006, 0.007, 0.007, 0.009, 0.006)(x, y, z);
    return smax(smax(smin(o, lobe, 0.008), -conch, 0.004), -canal, 0.004);
  }, [0.0765 * W, 1.662, -0.008], 0.12, -0.42, -0.1));
  const lidOpen = (ax, y) => {
    // almond opening, seen from the front: < 0 inside
    const u = (ax - EYE[0]) / 0.0142, tilt = (ax - EYE[0]) * (0.09 + F.eyeTilt);
    const v = y - EYE[1] - 0.0002 - tilt, h = Math.max(1 - u * u, 0);
    return Math.max(v - 0.0052 * F.eyeOpen * Math.pow(h, 0.6), -v - 0.0042 * F.eyeOpen * Math.pow(h, 0.75), (Math.abs(u) - 1) * 0.0142);
  };
  const mouthY = (x) => 1.6135 + 0.0016 * bump(Math.abs(x), 0.009, 0.007) - 0.0008 * bump(x, 0, 0.004) + 2.2 * x * x;
  const upper = (x, y, z) => ellipsoid(0, mouthY(x) + 0.0042, 0.0885 - 6 * x * x, 0.0245, 0.0052 * F.lips, 0.0085)(x, y, z);
  const lower = (x, y, z) => ellipsoid(0, mouthY(x) - 0.0055, 0.0875 - 7 * x * x, 0.021, 0.0066 * F.lips, 0.0085)(x, y, z);

  const bare = (x, y, z) => { // without ears, lids and mouth: what hair and hats sit on
    let d = smin(skull(x, y, z), jaw(x, y, z), 0.035);
    d = smin(d, cheeks(x, y, z), 0.025);
    d = smin(d, muzzle(x, y, z), 0.028);
    return smin(d, neck(x, y, z), 0.022);
  };
  const lines = (x, y, z) => { // creases that come with age (depth in metres)
    const ax = Math.abs(x);
    let h = 0;
    if (z > 0.02 && !F.blank) {
      h += (0.0004 + 0.0011 * F.age) * Math.exp(-((line2(FOLD)(ax, y) / 0.0022) ** 2));
      h += 0.0007 * F.age * smooth(0.045, 0.02, ax) * (bump(y + 0.3 * x * x, 1.717, 0.0016) + bump(y - 0.3 * x * x, 1.728, 0.0016) + bump(y, 1.739, 0.0016));
      for (const e of [-0.35, 0.05, 0.45]) h += 0.0006 * F.age * Math.exp(-((((y - 1.671) - (ax - 0.05) * e) / 0.0011) ** 2)) * smooth(0.047, 0.051, ax) * smooth(0.066, 0.058, ax);
      h += (0.0002 + 0.0008 * F.age) * Math.exp(-((line2(BAG)(ax, y) / 0.0016) ** 2));
      h += 0.0004 * Math.exp(-((line2(LID)(ax, y) / 0.0008) ** 2));
    }
    return h;
  };
  const f = (x, y, z) => {
    const ax = Math.abs(x);
    let d = bare(x, y, z);
    if (d > 0.06) return Math.min(d - 0.03, ear(x, y, z));
    d = smin(d, brow(x, y, z), 0.016);
    d = smin(d, bridge(x, y, z), 0.014);
    d = smin(d, smin(tip(x, y, z), alae(x, y, z), 0.006), 0.009);
    d = smax(d, -orbit(x, y, z), 0.016);
    if (!F.female) d = smin(d, apple(x, y, z), 0.02);
    if (F.blank) { // almost a face: hollows for the eyes, no opening anywhere
      d = smax(d, -ellipsoid(EYE[0], EYE[1], 0.092, 0.017, 0.0125, 0.021)(ax, y, z), 0.01);
      d = smin(d, ear(x, y, z), 0.005);
      return d;
    }
    d = smax(d, -nostril(x, y, z), 0.003);
    // lids: a thin shell round the eyeball with an almond cut out of it
    const ex = ax - EYE[0], ey = y - EYE[1], ez = z - EYE[2], er = Math.hypot(ex, ey, ez);
    d = smin(d, er - 0.0142, 0.006);
    if (z > 0.05) d = smax(d, -Math.max(lidOpen(ax, y), 0.066 - z), 0.0012);
    d = Math.max(d, -(er - EYE_R + 0.0008));
    // lips, and the line between them
    d = smin(d, upper(x, y, z), 0.005);
    d = smin(d, lower(x, y, z), 0.0045);
    d += 0.0026 * Math.exp(-(((y - mouthY(x)) / 0.0011) ** 2)) * smooth(0.029, 0.02, ax) * smooth(0.05, 0.07, z);
    d += 0.0012 * bump(x, 0, 0.0034) * bump(y, 1.6285, 0.0055) * smooth(0.06, 0.08, z);
    d = smin(d, ear(x, y, z), 0.005);
    return d + lines(x, y, z) * 0.6;
  };

  const base = hex(tone), lip = hex(F.lip), browC = hex(F.brow);
  const color = (x, y, z, n, out) => {
    const ax = Math.abs(x);
    let c = scale(base, 1 + 0.05 * fbm(x * 40, y * 40, z * 40) + 0.03 * noise(x * 400, y * 400, z * 400));
    if (F.blank) { // cold, and stained like something that has been under water
      const st = smooth(0.0, 0.5, fbm(x * 18 + 3, y * 9, z * 18, 4));
      c = mix(c, scale(base, 0.55), st * 0.7);
      const hollow = Math.exp(-(((ax - EYE[0]) / 0.0155) ** 2 + ((y - EYE[1]) / 0.012) ** 2)) * (z > 0.03 ? 1 : 0);
      c = mix(c, [0.012, 0.012, 0.015], clamp(hollow * 1.5));
      const vein = ridge(x * 30, y * 22, z * 30) * smooth(0.55, 0.95, ridge(x * 30, y * 22, z * 30));
      out.c = [...mix(c, [0.2, 0.22, 0.27], vein * 0.45), 0.42, 0];
      return;
    }
    const face = z > 0.02 ? 1 : 0;
    const red = 0.32 * face * (bump(ax, 0.045, 0.018) * bump(y, 1.642, 0.016) + bump(ax, 0, 0.013) * bump(y, 1.645, 0.013)) + 0.3 * smooth(0.071, 0.08, ax) * bump(y, 1.662, 0.04);
    c = mix(c, [base[0] * 1.0, base[1] * 0.74, base[2] * 0.68], red);
    c = mix(c, scale([base[0], base[1] * 0.88, base[2] * 0.9], 0.72), face * (0.35 + 0.3 * F.age) * Math.exp(-(((ax - EYE[0]) / 0.018) ** 2 + ((y - 1.6635) / 0.008) ** 2)));
    let rough = 0.52 - 0.1 * face * bump(ax, 0, 0.02) + 0.06 * noise(x * 300, y * 300, z * 300);
    if (F.stubble && z > 0) {
      const s = smooth(1.635, 1.618, y - ax * 0.35 * smooth(0.02, 0.05, ax)) * smooth(1.535, 1.57, y + z * 0.2) * smooth(0.0, 0.04, z);
      const dots = 0.55 + 0.45 * smooth(-0.1, 0.5, noise(x * 1300, y * 900, z * 1300));
      c = mix(c, scale(browC, 1.3), clamp(s * F.stubble * dots * 0.75));
    }
    if (face && z > 0.055) {
      const my = y - mouthY(x), top = 0.0078 * F.lips * (1 - (ax / 0.0265) ** 2) - 0.001 * bump(x, 0, 0.003), low = -0.0108 * F.lips * (1 - (ax / 0.0235) ** 2);
      const m = smooth(0.0012, -0.0006, my - top) * smooth(-0.0012, 0.0006, my - low) * smooth(0.0265, 0.023, ax);
      c = mix(c, scale(lip, 1 + 0.12 * noise(x * 900, y * 120, z)), m * 0.85);
      rough = lerp(rough, 0.36, m);
      c = mix(c, scale(lip, 0.22), 0.85 * Math.exp(-((my / 0.0009) ** 2)) * smooth(0.028, 0.022, ax));
      // eyebrows: short slanted hairs
      const by = 1.6945 + F.browY, arch = by + 0.004 * smooth(0.012, 0.036, ax) - 0.0075 * smooth(0.038, 0.058, ax);
      const thick = 0.0036 * F.browThick * smooth(0.058, 0.03, ax);
      const b = smooth(thick + 0.001, thick * 0.3, Math.abs(y - arch)) * smooth(0.0095, 0.015, ax) * smooth(0.058, 0.05, ax);
      const hair = 0.62 + 0.38 * noise((ax * 0.75 - y) * 1300, (ax + y) * 160, 3);
      c = mix(c, browC, clamp(b * hair * 1.35));
      // lash line and the wet rim
      const lo = lidOpen(ax, y), up = y > EYE[1] + 0.0005;
      if (Math.abs(ax - EYE[0]) < 0.018) c = mix(c, up ? [0.05, 0.035, 0.03] : [base[0] * 0.6, base[1] * 0.4, base[2] * 0.38], clamp(Math.exp(-((lo / (up ? (F.female ? 0.0017 : 0.0012) : 0.0009)) ** 2))) * (up ? 0.95 : 0.6));
    }
    c = mix(c, [0.09, 0.04, 0.035], face * smooth(0.0012, -0.0012, nostril(x, y, z)));
    out.c = [...c, rough, 0];
  };
  const pores = (x, y, z) => 0.00012 * noise(x * 700, y * 700, z * 700) - lines(x, y, z) * 0.6;
  const eyes = {
    name: 'eyes', f: mirrored((x, y, z) => Math.hypot(x - EYE[0], y - EYE[1], z - EYE[2]) - EYE_R), bounds: [[-0.05, 1.65, 0.05], [0.05, 1.69, 0.085]], h: 0.0014, tris: 500, density: 4.5,
    skin: bone('Head'),
    color: (x, y, z, n, out) => {
      const dx = Math.abs(x) - EYE[0], r = Math.hypot(dx + 0.0004, y - EYE[1] - 0.0004), a = Math.atan2(y - EYE[1], dx);
      const iris = hex(F.iris);
      let c = mix([0.82, 0.79, 0.76], [0.72, 0.5, 0.46], clamp(smooth(0.006, 0.013, Math.abs(dx)) * 0.6 + 0.25 * smooth(0.6, 1, ridge(dx * 500, y * 500, 1))));
      if (r < 0.0064) c = mix(scale(iris, 1.25 + 0.5 * noise(a * 9, r * 300, 2)), scale(iris, 0.35), smooth(0.0045, 0.0062, r));
      c = mix([0.01, 0.01, 0.012], c, smooth(0.0021, 0.0026, r));
      c = scale(c, lerp(0.45, 1, smooth(0.0056, 0.0015, y - EYE[1]))); // the upper lid's shadow
      out.c = [...c, 0.12, 0];
    },
  };
  const skinLayer = { name: 'head', f, bounds: [[-0.1, 1.44, -0.12], [0.1, 1.81, 0.13]], h: 0.0021, tris: 11000, density: 2.7, skin: headSkin, color, bump: pores };
  return { layers: F.blank ? [skinLayer] : [skinLayer, eyes], bare, f, F };
}
const FOLD = [[0.016, 1.645], [0.026, 1.63], [0.031, 1.612]];
const BAG = [[0.017, 1.665], [0.026, 1.6595], [0.038, 1.661], [0.046, 1.666]];
const LID = [[0.018, 1.677], [0.026, 1.6815], [0.036, 1.6825], [0.047, 1.676]];

// ------------------------------------------------------------------ hands
/** grip: 0 relaxed .. 1 closed round a handle, per side. glove: colour of a glove, or undefined for skin. */
export function makeHands(tone, { gripL = 0.15, gripR = 0.15, size = 1, glove, rubber = false, fat = 0, fingerless = false } = {}) {
  const make = (grip) => {
    // local frame: +y towards the fingertips, +z the thumb side, -x the palm
    const S = size, r = (v) => v * S + fat;
    const parts = [cone([0, -0.03, 0], [0, 0.012, 0], r(0.0235), r(0.027))];
    const palm = placed((x, y, z) => ellipsoid(0, 0, 0, r(0.0165), r(0.05), r(0.041))(x, y, z), [0, 0.045 * S, 0]);
    const fingers = [[0.03, 0.082, 0.0088, 0.92], [0.0105, 0.088, 0.0092, 1.02], [-0.0095, 0.085, 0.0088, 0.96], [-0.0285, 0.076, 0.0078, 0.78]];
    const digits = [];
    for (const [z, y, rad, len] of fingers) {
      let p = [0, (y - 0.012) * S, z * S], a = 0.12 + grip * 1.25;
      for (const [l, k] of [[0.04, 1], [0.026, 0.92], [0.021, 0.82]]) {
        const q = [p[0] - Math.sin(a) * l * len * S, p[1] + Math.cos(a) * l * len * S, p[2] * (1 + 0.05 * (1 - grip))];
        digits.push(cone(p, q, r(rad * k), r(rad * k * 0.92)));
        p = q; a += 0.16 + grip * 1.35;
      }
    }
    const t0 = [-0.006 * S, 0.018 * S, 0.03 * S], t1 = [-0.02 * S - 0.012 * grip, 0.052 * S, 0.056 * S - 0.02 * grip], t2 = [-0.026 * S - 0.022 * grip, 0.082 * S, 0.06 * S - 0.045 * grip];
    const thumb = [cone(t0, t1, r(0.0155), r(0.011)), cone(t1, t2, r(0.0105), r(0.0088))];
    return (x, y, z) => {
      let d = smin(parts[0](x, y, z), palm(x, y, z), 0.022);
      if (d > 0.14) return d;
      d = smin(d, smin(thumb[0](x, y, z), thumb[1](x, y, z), 0.004), 0.012);
      let g = Infinity;
      for (let i = 0; i < digits.length; i += 3) g = Math.min(g, smin(smin(digits[i](x, y, z), digits[i + 1](x, y, z), 0.004), digits[i + 2](x, y, z), 0.003));
      return smin(d, g, 0.007);
    };
  };
  const put = (f) => (x, y, z) => { // the hand continues the forearm: down and out by 30 degrees
    const px = x - WRIST[0], py = y - WRIST[1];
    return f(px * 0.866 + py * 0.5, px * 0.5 - py * 0.866, z);
  };
  const L = put(make(gripL)), R = put(make(gripR));
  const f = (x, y, z) => (x > 0 ? L(x, y, z) : R(-x, y, z));
  const base = hex(glove || tone), skinTone = hex(tone);
  return {
    name: 'hands', f, bounds: [[-0.62, 0.8, -0.075], [0.62, 1.02, 0.09]], h: 0.0027, tris: 7000, density: 1.6, skin: handSkin,
    bump: (x, y, z) => (glove ? 0.0006 * ridge(x * 60, y * 40, z * 60) : 0.0002 * noise(x * 500, y * 500, z * 500) - 0.0005 * smooth(0.75, 1, ridge(x * 90, y * 90, z * 60))),
    color: (x, y, z, n, out) => {
      const k = 1 + 0.08 * fbm(x * 50, y * 50, z * 50);
      const reach = (Math.abs(x) - WRIST[0]) * 0.5 - (y - WRIST[1]) * 0.866, bare = fingerless ? smooth(0.0875, 0.0895, reach) : 0; // fingerless: skin past the knuckles
      if (glove && bare < 0.5) { out.c = [...scale(base, k * (1 - 0.25 * smooth(0, 0.5, fbm(x * 25, y * 25, z * 25 + 9)))), rubber ? 0.38 : 0.8, 0]; if (fingerless && reach > 0.082) for (let a = 0; a < 3; a++) out.c[a] *= 0.55; return; }
      const tipness = smooth(0.89, 0.86, y);
      const c = mix(scale(skinTone, k), [skinTone[0] * 0.98, skinTone[1] * 0.76, skinTone[2] * 0.7], 0.25 + 0.3 * tipness);
      out.c = [...c, 0.55, 0];
    },
  };
}

// ------------------------------------------------------------------ hair
/** g(x,y,z) > 0 where hair grows. */
const hairline = (front, side, nape) => (x, y, z) => {
  const pts = [[-0.12, nape], [-0.06, nape + 0.01], [-0.026, 1.64], [-0.014, side], [0.012, side], [0.022, 1.7], [0.045, front - 0.018], [0.07, front], [0.12, front + 0.006]];
  let h = pts[pts.length - 1][1];
  for (let i = 1; i < pts.length; i++) if (z < pts[i][0]) { h = lerp(pts[i - 1][1], pts[i][1], smooth(pts[i - 1][0], pts[i][0], z)); break; }
  return y - h + 0.003 * noise(x * 160, y * 60, z * 160);
};

/**
 * A cap of hair on the head plus loose strands that break up its outline.
 * flow(x, y, z) -> combing direction; thick(x, y, z) -> hair depth; extra: more shapes (a ponytail, a bun).
 */
export function makeHair(head, { color, grey = 0, front = 1.742, side = 1.645, nape = 1.585, thick = () => 0.014, flow, extra, strands = 700, length = 0.05, lift = 0.004, seed = 7, keep = () => true, skin = bone('Head'), low = 1.3, tris = 5200 }) {
  const grows = hairline(front, side, nape), base = hex(color);
  const groove = (x, y, z) => {
    const d = flow(x, y, z), l = Math.hypot(...d) || 1;
    // noise stretched along the combing direction
    const s = (x * d[0] + y * d[1] + z * d[2]) / l, q = [x - (d[0] / l) * s * 0.9, y - (d[1] / l) * s * 0.9, z - (d[2] / l) * s * 0.9];
    return [noise(q[0] * 170, q[1] * 170, q[2] * 170), noise(q[0] * 620, q[1] * 620, q[2] * 620)];
  };
  const cap = (x, y, z) => {
    const d = head.bare(x, y, z);
    if (d > 0.06) return d - 0.03;
    const g = smooth(-0.008, 0.034, grows(x, y, z));
    return d - lerp(-0.005, thick(x, y, z) + 0.0022 * groove(x, y, z)[0], g);
  };
  const f = extra ? (x, y, z) => smin(cap(x, y, z), extra(x, y, z), 0.01) : cap;
  const tint = (x, y, z, k) => { const gr = clamp(grey + 0.2 * grey * noise(x * 300, y * 40, z * 300)); return scale(mix(base, [0.52, 0.51, 0.49], gr), k); };
  const layer = {
    name: 'hair', f, bounds: [[-0.15, low, -0.24], [0.15, 1.86, 0.14]], h: 0.003, tris, density: 1.7, skin,
    hidden: (x, y, z) => grows(x, y, z) < -0.012 && (!extra || extra(x, y, z) > 0.012),
    bump: (x, y, z) => { const [a, b] = groove(x, y, z); return 0.0005 * a + 0.00012 * b; },
    color: (x, y, z, n, out) => { const [a, b] = groove(x, y, z); out.c = [...tint(x, y, z, 0.85 + 0.2 * a + 0.2 * b), 0.74, 0]; },
  };
  const ribbons = (project) => {
    const rnd = random(seed), out = [];
    let guard = 0;
    while (out.length < strands && guard++ < strands * 60) {
      let p = [(rnd() - 0.5) * 0.24, 1.58 + rnd() * 0.27, -0.13 + rnd() * 0.24];
      if (Math.abs(f(...p)) > 0.02) continue;
      p = project(f, p);
      if (grows(...p) < 0.004 || !keep(...p)) continue;
      const steps = 6, len = length * (0.5 + rnd()), up = lift * rnd() * rnd(), pts = [], jitter = [(rnd() - 0.5) * 0.35, (rnd() - 0.5) * 0.35, (rnd() - 0.5) * 0.35];
      for (let i = 0; i <= steps; i++) {
        const { n } = project.normal(f, p);
        pts.push({ p: p.map((v, a) => v + n[a] * (0.0004 + up * (i / steps) ** 1.5 * 3)), n });
        const d = flow(...p), l = Math.hypot(...d) || 1;
        p = project(f, p.map((v, a) => v + ((d[a] / l + jitter[a]) * len) / steps), 0.02);
      }
      if (pts.some(({ p: q }) => (!extra || extra(...q) > 0.008) && grows(...q) < -0.012 && q[2] > -0.05)) continue; // slipped onto the face
      out.push({ pts, w: 0.0011 + rnd() * 0.0012, c: tint(...pts[0].p, 0.7 + rnd() * 0.75) });
    }
    return out;
  };
  return { layer, ribbons };
}
