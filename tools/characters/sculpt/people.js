// The people of MAP_001: six normal NPCs and the motionless figure on the platform (anomaly AN021).
// Roles and main colours follow the earlier low-poly versions (../ambient_specs.js), and so do the bones and the clips.
import { SHOULDER, bone, makeHair, makeHands, makeHead, topSkin } from './body.js';
import { alongFore, cloth, flat, makeButtons, makeCollar, makePants, makeShoes, makeTop, onSleeve, patch, put, solid, stitch } from './clothes.js';
import { blend, box, bump, clamp, cone, ellipsoid, fbm, hex, lerp, line2, mix, noise, placed, polygon, ridge, scale, smax, smin, smooth, union } from './sdf.js';

const npc = (file, name, clips, make, more = {}) => ({ name, clips, make, out: [`assets/characters/${file}.glb`, `public/characters/ambient/${file}.glb`], ...more });

/** A shape written for the arm hanging straight down (as in the clips), moved to where the A-pose has it. s: +1 left, -1 right. */
export const hung = (s, f) => {
  const c = Math.cos(0.5), n = Math.sin(0.5);
  return (x, y, z) => { const px = s * x - SHOULDER[0], py = y - SHOULDER[1]; return f(px * c + py * n + SHOULDER[0], -px * n + py * c + SHOULDER[1], z); };
};

// combing directions
export const shortBack = (x, y, z) => { const s = Math.sign(x) || 1; return y > 1.75 ? [0.3 * s + 0.35, -0.2, z > 0 ? -0.5 : -1] : [0.05 * s, -1, z > 0.02 ? -0.7 : -0.35]; };
const sidePart = (x, y, z) => (y > 1.735 ? [x > 0.03 ? 1 : -1, -0.25, z > 0.02 ? 0.15 : -0.6] : [0, -1, z > 0 ? -0.55 : -0.25]);

export const jeans = (tone) => {
  const c = cloth(tone, { melange: 0.12, dirt: 0.12, rough: 0.9, twill: 0.05 });
  return (x, y, z) => { const o = c(x, y, z); put(o, [0.5, 0.58, 0.68], 0.3 * smooth(0.02, 0.07, z) * (bump(y, 0.72, 0.14) + 0.7 * bump(y, 0.5, 0.05)) * (0.7 + 0.4 * fbm(x * 30, y * 30, z * 30))); return o; };
};
/** Side seams, the inner seam and the fly of trousers. */
export const seams = (k = 0.45) => (x, y, z, n, c) => { stitch(Math.abs(z + 0.004), c, k); if (z > 0.05 && y > 0.86) stitch(Math.abs(x - 0.004), c, k); };

export const PEOPLE = {
  N06: npc('npc_06_passing_commuter', 'NPC_06_Passing_Commuter', [], () => {
    const tone = '#c99a78', suit = cloth('#474b54', { melange: 0.09, dirt: 0.06 });
    const head = makeHead({ jaw: 0.97, noseW: 1.05, stubble: 0.35, age: 0.3, iris: '#2e1c10', brow: '#17110d', browThick: 1.1, lip: '#9a5e50' }, tone);
    const hair = makeHair(head, { color: '#17110d', front: 1.744, side: 1.648, nape: 1.59, thick: (x, y, z) => 0.009 + 0.013 * smooth(1.71, 1.78, y) + 0.004 * bump(x, -0.02, 0.04), flow: sidePart, length: 0.045, seed: 6 });
    const V = [[0, 1.165], [0.05, 1.44], [0.048, 1.57], [-0.048, 1.57], [-0.05, 1.44]];
    const jacket = makeTop({
      name: 'jacket', loose: 0.016, hem: 0.845, skirt: [0.178, 0.135], cuff: 0.232, arm: [0.063, 0.053, 0.042], broad: 0.006, fold: 0.0048, cut: [V, [[0.006, 1.0], [0.05, 0.83], [-0.035, 0.83]]], neck: 1.52, gather: 1.1,
      relief: (x, y, z) => (z > 0.03 && Math.abs(x) < 0.12 ? 0.0028 * smooth(0.004, 0.008, x) : 0), base: suit,
      paint: (x, y, z, n, c) => { if (z > 0.03 && y < 1.2) stitch(Math.abs(x - 0.005), c, 0.7); if (z < -0.03) stitch(Math.abs(x), c, 0.4); const f = alongFore(x, y); if (onSleeve(x, y) > 0.5) stitch(Math.abs(f - 0.222), c, 0.3); },
    });
    const shirt = makeTop({ name: 'shirt', loose: 0.004, hem: 1.12, cuff: 0.25, arm: [0.05, 0.043, 0.0365], fold: 0.002, band: 0.0615, neck: 1.54, base: cloth('#e4e2dc', { melange: 0.02, dirt: 0.05, rough: 0.8 }), tris: 1800 });
    shirt.hidden = (x, y, z) => jacket.f(x, y, z) < -0.012;
    const lapel = polygon([[0.046, 1.515], [0.047, 1.44], [-0.002, 1.165], [0.016, 1.185], [0.088, 1.375], [0.071, 1.39], [0.098, 1.425], [0.074, 1.515]]);
    const cover = (x, y, z) => jacket.f(x, y, z);
    const tieShape = polygon([[-0.011, 1.52], [0.011, 1.52], [0.012, 1.49], [0.028, 1.2], [0.0, 1.13], [-0.028, 1.2], [-0.012, 1.49]]);
    const knot = polygon([[-0.018, 1.53], [0.018, 1.53], [0.011, 1.49], [-0.011, 1.49]]);
    const stripes = (x, y, z, n, out) => { const a = hex('#6d2027'), t = ((x + y * 0.9) * 1000) % 26; out.c = [...scale(mix(a, [0.62, 0.55, 0.42], smooth(1.6, 0.8, Math.abs(t - 13))), 1 + 0.07 * noise(x * 700, y * 700, 1)), 0.5, 0]; };
    const leather = (x, y, z, n, out) => { const c = scale(hex('#3b2718'), 1 + 0.25 * fbm(x * 40, y * 40, z * 40)); const w = smooth(0.1, 0.5, fbm(x * 22, y * 22, z * 22 + 4)); out.c = [...mix(c, [0.36, 0.26, 0.18], 0.4 * w), 0.42 + 0.2 * w, 0]; };
    const caseBody = blend(0.002, box(0.204, 0.61, 0.0, 0.038, 0.135, 0.19, 0.014), box(0.204, 0.655, 0.0, 0.041, 0.075, 0.192, 0.014));
    const brief = hung(1, union((x, y, z) => caseBody(x, y, z) - 0.0012 * (ridge(x * 30, y * 30, z * 30) - 0.4), cone([0.204, 0.79, -0.05], [0.204, 0.79, 0.05], 0.0085), cone([0.204, 0.79, 0.05], [0.204, 0.742, 0.062], 0.007), cone([0.204, 0.79, -0.05], [0.204, 0.742, -0.062], 0.007)));
    const metal = hung(1, union(box(0.247, 0.6, 0.1, 0.004, 0.018, 0.014, 0.002), box(0.247, 0.6, -0.1, 0.004, 0.018, 0.014, 0.002)));
    const b = [[0.38, 0.5, -0.22], [0.78, 0.96, 0.22]];
    return {
      layers: [
        ...head.layers, hair.layer, makeHands(tone, { gripL: 0.95 }), jacket, shirt,
        makeCollar({ color: flat('#e4e2dc', 0.8, 0, 0.04) }),
        patch(cover, (x, y) => lapel(Math.abs(x), y), 0.0052, { name: 'lapels', bounds: [[-0.12, 1.14, 0], [0.12, 1.54, 0.2]], color: (x, y, z, n, out) => { out.c = suit(x, y, z); stitch(Math.abs(lapel(Math.abs(x), y) + 0.005), out.c, 0.35); }, tris: 1500 }),
        patch(cover, (x, y, z) => Math.min(Math.max(Math.abs(Math.abs(x) - 0.105) - 0.037, Math.abs(y - 0.985 - 0.1 * (Math.abs(x) - 0.1)) - 0.016), Math.max(Math.abs(x - 0.095) - 0.03, Math.abs(y - 1.335 - 0.12 * x + 0.011) - 0.0065)) + (z < 0 ? 1 : 0), 0.004, { name: 'pockets', bounds: [[-0.16, 0.95, 0.02], [0.16, 1.37, 0.18]], color: (x, y, z, n, out) => { out.c = suit(x, y, z); }, tris: 700 }),
        patch(shirt.f, (x, y, z) => smin(tieShape(x, y), knot(x, y), 0.002) + (z < 0 ? 1 : 0), 0.0065, { name: 'tie', bounds: [[-0.04, 1.11, 0.02], [0.04, 1.55, 0.16]], color: stripes, h: 0.0022, tris: 900, bump: (x, y) => 0.002 * smooth(1.498, 1.49, y) * smooth(1.482, 1.49, y) }),
        makeButtons(jacket.f, [[0.017, 1.135], [0.017, 1.04]], '#1b1a1c'),
        makePants({ loose: 0.008, knee: 0.063, ankle: 0.053, base: cloth('#3f424b', { melange: 0.08, dirt: 0.1 }), paint: seams(0.4), extraBump: (x, y, z) => (z > 0 && y < 0.8 ? 0.0022 * Math.exp(-(((Math.abs(x) - 0.095) / 0.002) ** 2)) : 0) }),
        makeShoes({ tone: '#1d1613', rough: 0.24 }),
        solid('briefcase', brief, b, leather, { skin: bone('LeftHand'), h: 0.004, tris: 1500, density: 0.9, bump: (x, y, z) => 0.0004 * noise(x * 350, y * 350, z * 350) }),
        solid('locks', metal, b, flat('#b59a5a', 0.3, 1), { skin: bone('LeftHand'), h: 0.0025, tris: 260 }),
      ],
      ribbons: hair.ribbons,
    };
  }),

  N01: npc('npc_01_waiting_passenger', 'NPC_01_Waiting_Passenger', ['CheckWatch', 'LookAround', 'PhoneCall'], () => {
    const tone = '#d3a37e', teal = '#2b626a', shell = cloth(teal, { melange: 0.03, dirt: 0.1, rough: 0.6 }), dark = cloth('#1f4b52', { rough: 0.8 });
    const head = makeHead({ width: 0.98, jaw: 0.92, noseW: 0.95, iris: '#4a3520', brow: '#33241a', stubble: 0.12, browThick: 1.05, seed: 3 }, tone);
    const hair = makeHair(head, { color: '#35251a', front: 1.735, side: 1.65, nape: 1.578, thick: (x, y, z) => 0.012 + 0.017 * smooth(1.7, 1.78, y) + 0.006 * bump(z, 0.07, 0.03), flow: (x, y, z) => (y > 1.725 ? [0.35 * Math.sin(x * 60) - 0.4, -0.35, z > -0.03 ? 0.9 : -0.9] : [0.1 * Math.sign(x), -1, 0.1]), length: 0.055, lift: 0.006, strands: 900 });
    const front = (x, y, z) => z > 0.03;
    const jacket = makeTop({
      name: 'jacket', loose: 0.021, hem: 0.895, cuff: 0.25, arm: [0.068, 0.058, 0.045], fold: 0.0075, cut: [[[0, 1.4], [0.036, 1.6], [-0.036, 1.6]]], gather: 0.99,
      relief: (x, y, z) => (z > 0.03 ? 0.002 * smooth(0.013, 0.009, Math.abs(x)) : 0) - 0.004 * smooth(0.945, 0.935, y) - 0.0035 * smooth(0.21, 0.216, alongFore(x, y)) * onSleeve(x, y), base: shell,
      paint: (x, y, z, n, c) => {
        const rib = Math.max(smooth(0.942, 0.938, y), smooth(0.212, 0.215, alongFore(x, y)) * onSleeve(x, y));
        put(c, dark(x, y, z), rib);
        if (front(x, y, z)) { const w = Math.abs(x); put(c, [0.05, 0.05, 0.055], smooth(0.0085, 0.0075, w)); if (w < 0.0035) { put(c, [0.62, 0.62, 0.6], (y * 1000) % 5 < 2.5 ? 0.9 : 0.2); c[3] = 0.35; } }
        stitch(Math.abs(y - 1.405 - 0.02 * Math.cos(x * 9)), c, 0.45);
      },
      extraBump: (x, y, z) => 0.0012 * Math.sin(Math.atan2(z, x) * 95) * smooth(0.942, 0.938, y),
    });
    const tee = makeTop({ name: 'tee', loose: 0.004, hem: 1.25, cuff: 0.02, arm: [0.05, 0.043, 0.036], fold: 0.002, neck: 1.5, base: cloth('#d9d6ce', { dirt: 0.05 }), tris: 700 });
    tee.hidden = (x, y, z) => jacket.f(x, y, z) < -0.012;
    const strapAt = (x, y, z) => Math.max(Math.abs(Math.abs(x) - lerp(0.118, 0.085, smooth(1.2, 1.45, y))) - 0.021, z > 0 ? 1.185 - y : 1.36 - y);
    const bag = blend(0.012, placed(box(0, 0, 0, 0.148, 0.205, 0.068, 0.05), [0, 1.275, -0.198], -0.05), placed(box(0, 0, 0, 0.112, 0.105, 0.03, 0.026), [0, 1.2, -0.272], -0.05));
    const bagF = (x, y, z) => bag(x, y, z) - 0.003 * (ridge(x * 13, y * 13, z * 13) - 0.4) + 0.0022 * Math.exp(-(((y - 1.405 + 0.25 * (z + 0.2)) / 0.0026) ** 2)) + 0.0022 * Math.exp(-(((y - 1.283) / 0.0024) ** 2)) * smooth(-0.255, -0.27, z);
    const orange = cloth('#ad5027', { melange: 0.1, dirt: 0.22, rough: 0.82 });
    const phone = slab([0.0365, 0.075, 0.0045]);
    // the phone lies in the right palm; it is tucked away (tiny) except during the call
    const seat = (k) => phone.place((x, y, z) => { const a = 0.35, u = x * Math.cos(a) - y * Math.sin(a), v = x * Math.sin(a) + y * Math.cos(a); return handSpace(-1, [-0.0265 + z * k, 0.075 + v * k, u * k + 0.004]); });
    return {
      layers: [
        ...head.layers, hair.layer, makeHands(tone, { gripL: 0.18, gripR: 0.3 }), jacket, tee,
        makeCollar({ top: 1.556, bottom: 1.49, r: 0.066, flare: 0.5, point: 0.012, gap: 0.014, thick: 0.005, color: (x, y, z, n, out) => { out.c = dark(x, y, z); } }),
        patch(jacket.f, strapAt, 0.007, { name: 'straps', bounds: [[-0.16, 1.16, -0.16], [0.16, 1.56, 0.2]], tris: 1600, color: (x, y, z, n, out) => { out.c = cloth('#26262a')(x, y, z); stitch(Math.abs(strapAt(x, y, z) + 0.004), out.c, 0.4); } }),
        solid('backpack', bagF, [[-0.17, 1.04, -0.33], [0.17, 1.51, -0.11]], (x, y, z, n, out) => { out.c = orange(x, y, z); const zip = Math.min(Math.abs(y - 1.405 + 0.25 * (z + 0.2)), Math.abs(y - 1.283) + (z > -0.26 ? 1 : 0)); put(out.c, [0.06, 0.06, 0.06], smooth(0.004, 0.003, zip)); if (y < 1.12) put(out.c, [0.12, 0.12, 0.13], 0.85); }, { skin: bone('Spine2'), h: 0.0042, tris: 2600, density: 1 }),
        solid('watch', union(cone([0.4595, 0.9845, 0], [0.4605, 0.983, 0], 0.0335), (x, y, z) => Math.hypot(x - 0.4595 - 0.026, y - 0.9845 - 0.017, z) - 0.017), [[0.41, 0.93, -0.05], [0.52, 1.03, 0.05]], flat('#16171a', 0.3), { skin: bone('LeftForeArm'), tris: 300 }),
        makePants({ base: jeans('#2b3a55'), paint: (x, y, z, n, c) => { seams(0.5)(x, y, z, n, c); stitch(Math.abs(y - 0.093), c, 0.4); }, loose: 0.01 }),
        makeShoes({ tone: '#d8d4ca', sole: '#bdb8ac', style: 'sneaker', rough: 0.7 }),
        phone.layer({ skin: bone('RightHand'), color: (x, y, z, n, out) => { const face = z < -0.9, in_ = Math.abs(x) < 0.92 && Math.abs(y) < 0.95; out.c = face && in_ ? [0.03, 0.04, 0.06, 0.1, 0] : [0.09, 0.09, 0.1, 0.35, 0.3]; } }, seat(0.02), seat(1)),
      ],
      morphClips: ['PhoneCall'], ribbons: hair.ribbons,
    };
  }),

  N02: npc('npc_02_security_patrol', 'NPC_02_Security_Patrol', ['LookLeftRight'], () => {
    const tone = '#b98660', navy = cloth('#1c2637', { melange: 0.05, dirt: 0.12 }), navyDark = cloth('#141c2a', { dirt: 0.1 });
    const head = makeHead({ width: 1.04, jaw: 1.12, noseW: 1.15, chin: -0.002, age: 0.45, iris: '#23150c', brow: '#130e0b', browThick: 1.25, stubble: 0.3, neck: 0.058, lip: '#8d5344' }, tone);
    const hair = makeHair(head, { color: '#15100d', front: 1.73, side: 1.655, nape: 1.6, thick: () => 0.0045, flow: shortBack, length: 0.018, strands: 260, lift: 0.001, keep: (x, y) => y < 1.715 });
    const crown = blend(0.018, placed(ellipsoid(0, 0, 0, 0.12, 0.031, 0.13), [0, 1.803, 0.002], -0.13), (x, y, z) => Math.max(Math.hypot(x / 0.09, (z + 0.008) / 0.107) - 1, 0) * 0.095 + Math.max(Math.abs(y - 1.758 - 0.08 * z) - 0.026, 0) - 0.002);
    const visor = (x, y, z) => { const d = placed(ellipsoid(0, 0, 0, 0.08, 0.0065, 0.062), [0, 1.728 - 4.5 * x * x, 0.098], 0.5)(x, y, z); return Math.max(d, 0.06 - z); };
    const cap = smoothUnion(crown, visor, 0.004);
    const chest = (x, y, z) => z > 0.03;
    const jacket = makeTop({
      name: 'jacket', loose: 0.02, hem: 0.885, cuff: 0.236, arm: [0.069, 0.058, 0.046], broad: 0.012, belly: 0.012, fold: 0.006, gather: 1.08, base: navy,
      relief: (x, y, z) => (chest(x, y, z) ? 0.0026 * smooth(0.02, 0.016, Math.abs(x)) : 0),
      paint: (x, y, z, n, c) => {
        if (chest(x, y, z)) stitch(Math.abs(Math.abs(x) - 0.0195), c, 0.5);
        const band = Math.max(smooth(0.0235, 0.0225, Math.abs(y - 1.225)) * (1 - onSleeve(x, y)), smooth(0.02, 0.019, Math.abs(alongFore(x, y) - 0.02)) * onSleeve(x, y) * (Math.abs(x) > 0.24 ? 1 : 0));
        put(c, scale([0.8, 0.78, 0.16], 1 + 0.1 * noise(x * 90, y * 90, z * 90)), band * 0.95);
        const mid = Math.max(smooth(0.0095, 0.0085, Math.abs(y - 1.225)) * (1 - onSleeve(x, y)), smooth(0.0085, 0.0075, Math.abs(alongFore(x, y) - 0.02)) * onSleeve(x, y) * (Math.abs(x) > 0.24 ? 1 : 0));
        put(c, [0.72, 0.74, 0.76], mid); c[3] = lerp(c[3], 0.4, mid);
      },
    });
    const pocket = (x, y, z) => Math.max(Math.abs(Math.abs(x) - 0.086) - 0.036, Math.abs(y - 1.33) - 0.044) + (z < 0 ? 1 : 0), flap = (x, y, z) => Math.max(Math.abs(Math.abs(x) - 0.086) - 0.038, Math.abs(y - 1.365 + 0.18 * Math.abs(Math.abs(x) - 0.086)) - 0.013) + (z < 0 ? 1 : 0);
    const beltAt = (x, y) => Math.abs(y - 0.985) - 0.0225;
    const badge = (x, y, z) => { const a = Math.atan2(y - 1.415, x - 0.082), r = Math.hypot(x - 0.082, y - 1.415); return r - 0.019 - 0.0035 * Math.cos(a * 6) + (z < 0 ? 1 : 0); };
    const radio = union(box(-0.182, 0.975, 0.062, 0.017, 0.055, 0.026, 0.006), cone([-0.182, 1.02, 0.072], [-0.183, 1.105, 0.072], 0.0045, 0.0035), box(-0.182, 1.03, 0.052, 0.006, 0.01, 0.006, 0.002));
    const torch = cone([0.175, 0.99, 0.055], [0.18, 0.87, 0.055], 0.0165, 0.013), holder = box(-0.05, 0.965, -0.165, 0.05, 0.035, 0.022, 0.008);
    const mic = union(box(-0.122, 1.43, 0.107, 0.017, 0.024, 0.013, 0.005), cone([-0.122, 1.41, 0.1], [-0.15, 1.3, 0.12], 0.0032), cone([-0.15, 1.3, 0.12], [-0.178, 1.05, 0.105], 0.0032));
    const black = flat('#101114', 0.45);
    return {
      layers: [
        ...head.layers, hair.layer, makeHands(tone, { glove: '#141416', gripL: 0.25, gripR: 0.25, fat: 0.0018 }), jacket,
        makeCollar({ top: 1.556, r: 0.0655, flare: 0.5, gap: 0.003, thick: 0.0042, color: (x, y, z, n, out) => { out.c = navyDark(x, y, z); } }),
        solid('cap', cap, [[-0.13, 1.68, -0.145], [0.13, 1.85, 0.17]], (x, y, z, n, out) => {
          const v = visor(x, y, z) < crown(x, y, z);
          out.c = v ? [0.025, 0.026, 0.03, 0.18, 0] : navyDark(x, y, z);
          if (!v) { const h = y - 0.08 * z; put(out.c, [0.03, 0.03, 0.035], smooth(1.777, 1.775, h) * smooth(1.73, 1.732, h)); stitch(Math.abs(h - 1.805), out.c, 0.5); }
        }, { skin: bone('Head'), h: 0.0028, tris: 2600, bump: (x, y, z) => 0.0006 * (ridge(x * 30, y * 30, z * 30) - 0.3) }),
        solid('capBadge', placed((x, y, z) => Math.max(Math.hypot(x, y * 0.9) - 0.0165 - 0.002 * Math.cos(6 * Math.atan2(y, x)), Math.abs(z) - 0.003) - 0.001 * smooth(0.009, 0.006, Math.hypot(x, y)), [0, 1.777, 0.107], -0.25), [[-0.03, 1.74, 0.08], [0.03, 1.81, 0.135]], flat('#b9a25a', 0.28, 1), { skin: bone('Head'), h: 0.0015, tris: 400 }),
        patch(jacket.f, pocket, 0.0032, { name: 'pockets', bounds: [[-0.14, 1.27, 0.03], [0.14, 1.39, 0.19]], color: (x, y, z, n, out) => { out.c = navy(x, y, z); stitch(Math.abs(pocket(x, y, z) + 0.004), out.c, 0.4); }, tris: 700 }),
        patch(jacket.f, flap, 0.0062, { name: 'flaps', bounds: [[-0.14, 1.33, 0.03], [0.14, 1.4, 0.19]], color: (x, y, z, n, out) => { out.c = navyDark(x, y, z); }, tris: 500 }),
        patch(jacket.f, badge, 0.0095, { name: 'badge', bounds: [[0.05, 1.38, 0.03], [0.115, 1.45, 0.17]], color: flat('#c0a75c', 0.26, 1), h: 0.0018, tris: 500, density: 2 }),
        patch(jacket.f, beltAt, 0.008, { name: 'belt', bounds: [[-0.22, 0.95, -0.19], [0.22, 1.02, 0.2]], color: (x, y, z, n, out) => { const bk = z > 0 && Math.abs(x) < 0.026; out.c = bk ? [0.6, 0.55, 0.4, 0.28, 1] : [0.05, 0.047, 0.045, 0.4 + 0.2 * fbm(x * 40, y * 40, z * 40), 0]; }, tris: 1500, bump: (x, y, z) => (z > 0 && Math.abs(x) < 0.026 ? 0.003 * smooth(0.012, 0.015, Math.max(Math.abs(x) - 0.004, Math.abs(y - 0.985) + 0.002)) : 0) }),
        solid('radio', union(radio, holder), [[-0.21, 0.9, -0.2], [0.01, 1.12, 0.1]], black, { skin: bone('Hips'), h: 0.0026, tris: 900 }),
        solid('torch', torch, [[0.14, 0.84, 0.03], [0.21, 1.02, 0.085]], flat('#22242a', 0.3, 0.6), { skin: bone('Hips'), h: 0.0026, tris: 400 }),
        solid('mic', mic, [[-0.2, 1.04, 0.07], [-0.09, 1.47, 0.15]], black, { h: 0.002, tris: 900 }),
        makePants({ base: cloth('#171e2b', { dirt: 0.14 }), paint: seams(0.4), loose: 0.014, ankle: 0.062, hem: 0.1, fold: 0.008 }),
        makeShoes({ tone: '#121215', style: 'boot', shaft: 0.17, rough: 0.35 }),
      ],
      ribbons: hair.ribbons,
    };
  }),

  N03: npc('npc_03_newspaper_reader', 'NPC_03_Newspaper_Reader', ['SitRead', 'Sit'], ({ THREE, poseAt }) => {
    const tone = '#d8ab8a', wool = cloth('#5d4630', { melange: 0.2, dirt: 0.1, rough: 0.95 }), woolDark = cloth('#463421', { melange: 0.15 });
    const head = makeHead({ width: 1.0, jaw: 1.0, noseW: 1.25, noseL: 0.003, cheek: 1.15, age: 1, lips: 0.8, eyeOpen: 0.86, eyeTilt: -0.07, iris: '#5b6d74', brow: '#8b8984', browThick: 1.35, lip: '#a56b5c', neck: 0.052 }, tone);
    const hair = makeHair(head, { color: '#8d8b87', grey: 0.6, front: 1.74, side: 1.638, nape: 1.588, thick: (x, y) => (y > 1.725 ? 0.004 : 0.011), flow: shortBack, length: 0.03, lift: 0.004, strands: 520, keep: (x, y) => y < 1.712 });
    const tweed = (x, y, z) => { const c = cloth('#4b4a46', { melange: 0.2 })(x, y, z), k = Math.max(smooth(0.8, 1, Math.sin(x * 420)), smooth(0.8, 1, Math.sin((z + y) * 420))); put(c, [0.36, 0.3, 0.22], k * 0.45); return c; };
    const dome = (x, y, z) => { const d = smin(head.bare(x, y, z) - 0.014, placed(ellipsoid(0, 0, 0, 0.1, 0.034, 0.122), [0, 1.773, 0.018], 0.2)(x, y, z), 0.02); return smax(d - 0.0025 * (ridge(x * 16, y * 16, z * 16) - 0.4), 1.728 - 0.17 * z - y, 0.004); };
    const peak = (x, y, z) => Math.max(placed(ellipsoid(0, 0, 0, 0.074, 0.0072, 0.05), [0, 1.737 - 5 * x * x, 0.108], 0.32)(x, y, z), 0.06 - z);
    const coat = makeTop({
      name: 'coat', loose: 0.024, hem: 0.7, skirt: [0.205, 0.165], cuff: 0.24, arm: [0.071, 0.06, 0.049], fold: 0.0065, belly: 0.02, cut: [[[0, 1.27], [0.055, 1.46], [0.05, 1.6], [-0.05, 1.6], [-0.055, 1.46]]], base: wool, gather: 1.1, tris: 10000,
      relief: (x, y, z) => (z > 0.03 ? 0.003 * smooth(0.02, 0.025, x) : 0) + 0.002 * smooth(0.2, 0.203, alongFore(x, y)) * onSleeve(x, y),
      paint: (x, y, z, n, c) => { if (z > 0.03 && y < 1.3) stitch(Math.abs(x - 0.021), c, 0.75); if (z < -0.03) stitch(Math.abs(x), c, 0.5); if (onSleeve(x, y) > 0.5) stitch(Math.abs(alongFore(x, y) - 0.201), c, 0.6); },
    });
    const inCoat = (x, y, z) => coat.f(x, y, z) < -0.014;
    const shirt = makeTop({ name: 'shirt', loose: 0.003, hem: 1.2, cuff: 0.02, band: 0.0585, fold: 0.001, arm: [0.05, 0.043, 0.036], neck: 1.54, base: cloth('#cfd3d2', { dirt: 0.05 }), tris: 800 }); shirt.hidden = inCoat;
    const jumper = makeTop({ name: 'jumper', loose: 0.012, hem: 1.15, cuff: 0.02, fold: 0.002, arm: [0.054, 0.046, 0.04], neck: 1.53, cut: [[[0, 1.36], [0.042, 1.6], [-0.042, 1.6]]], base: cloth('#6c2f2b', { melange: 0.15 }), tris: 1000, extraBump: (x, y) => 0.0009 * Math.sin(x * 900) }); jumper.hidden = inCoat;
    const lapel = polygon([[0.052, 1.53], [0.054, 1.46], [0.0, 1.265], [0.03, 1.275], [0.118, 1.405], [0.09, 1.42], [0.118, 1.455], [0.085, 1.53]]);
    const specs = specsShape();
    const paper = newspaper(THREE, poseAt);
    return {
      layers: [
        ...head.layers, hair.layer, makeHands(tone, { gripL: 0.5, gripR: 0.5, size: 1 }), coat, shirt, jumper,
        patch(head.f, (x, y, z) => Math.hypot(Math.max(Math.abs(x) - 0.02, 0) * 0.75, (y - 1.6285 + 8 * x * x) * 1.35) - 0.0115 + (z < 0.06 ? 1 : 0), 0.0062, { name: 'moustache', bounds: [[-0.05, 1.6, 0.06], [0.05, 1.65, 0.13]], skin: bone('Head'), h: 0.0016, tris: 900, density: 2.4, bump: (x, y) => 0.00035 * noise((x + y * 0.4 * Math.sign(x)) * 900, y * 120, 2), color: (x, y, z, n, out) => { out.c = [...scale([0.66, 0.645, 0.62], 1 + 0.18 * noise((x + y * 0.4 * Math.sign(x)) * 900, y * 120, 2)), 0.7, 0]; } }),
        solid('flatcap', (x, y, z) => smin(dome(x, y, z), peak(x, y, z), 0.008), [[-0.13, 1.68, -0.15], [0.13, 1.84, 0.18]], (x, y, z, n, out) => { out.c = tweed(x, y, z); stitch(Math.abs(x) + (z > 0.1 ? 1 : 0), out.c, 0.4); }, { skin: bone('Head'), h: 0.0028, tris: 2400 }),
        solid('glasses', specs, [[-0.095, 1.645, -0.02], [0.095, 1.7, 0.125]], flat('#33241a', 0.25), { skin: bone('Head'), h: 0.00115, tris: 2000, density: 1.2 }),
        makeCollar({ color: flat('#cfd3d2', 0.85, 0, 0.05), r: 0.0585 }),
        patch(coat.f, (x, y, z) => lapel(Math.abs(x), y) + (z < -0.02 ? 1 : 0), 0.0068, { name: 'lapels', bounds: [[-0.14, 1.23, -0.03], [0.14, 1.56, 0.2]], color: (x, y, z, n, out) => { out.c = woolDark(x, y, z); }, tris: 1500 }),
        patch(coat.f, (x, y, z) => Math.max(Math.abs(Math.abs(x) - 0.118) - 0.042, Math.abs(y - 0.945) - 0.019) + (z < 0 ? 1 : 0), 0.0055, { name: 'pockets', bounds: [[-0.17, 0.91, 0.02], [0.17, 0.98, 0.22]], color: (x, y, z, n, out) => { out.c = wool(x, y, z); }, tris: 600 }),
        makeButtons(coat.f, [[0.032, 1.225], [0.032, 1.115], [0.032, 1.005], [0.032, 0.895]], '#2a1c12', { r: 0.0115 }),
        makePants({ base: cloth('#38383c', { melange: 0.12 }), paint: seams(0.4), loose: 0.01 }),
        makeShoes({ tone: '#35251a', rough: 0.4 }),
        paper,
      ],
      morphClips: ['SitRead'], ribbons: hair.ribbons,
    };
  }),

  N04: npc('npc_04_station_cleaner', 'NPC_04_Station_Cleaner', ['Mop'], () => {
    const tone = '#b17d5b', suit = cloth('#b9621f', { melange: 0.05, dirt: 0.34 });
    const head = makeHead({ width: 1.02, jaw: 0.95, cheek: 1.2, noseW: 1.2, age: 0.65, iris: '#22140b', brow: '#1b1411', eyeOpen: 0.92, stubble: 0.22, lip: '#8f5545' }, tone);
    const hair = makeHair(head, { color: '#1c1512', grey: 0.12, front: 1.73, side: 1.645, nape: 1.585, thick: (x, y) => (y > 1.715 ? 0.004 : 0.009), flow: shortBack, length: 0.03, strands: 420, keep: (x, y) => y < 1.705 });
    const cap = (x, y, z) => smin(smax(smin(head.bare(x, y, z) - 0.013, ellipsoid(0, 1.755, 0.0, 0.092, 0.06, 0.106)(x, y, z), 0.02), 1.722 - 0.03 * z - y, 0.004), Math.max(placed(ellipsoid(0, 0, 0, 0.076, 0.0062, 0.07), [0, 1.734 - 5.5 * x * x, 0.125], 0.16)(x, y, z), 0.07 - z), 0.006);
    const band = (d) => smooth(0.0215, 0.0205, Math.abs(d)), core = (d) => smooth(0.0105, 0.0095, Math.abs(d));
    const reflect = (d, c, k = 1) => { put(c, [0.78, 0.76, 0.14], band(d) * 0.95 * k); put(c, [0.7, 0.72, 0.74], core(d) * k); c[3] = lerp(c[3], 0.4, core(d) * k); };
    const top = makeTop({
      name: 'coverall', loose: 0.022, hem: 0.955, cuff: 0.225, arm: [0.07, 0.06, 0.049], fold: 0.0078, belly: 0.014, gather: 1.02, base: suit, cut: [[[0, 1.44], [0.03, 1.6], [-0.03, 1.6]]],
      relief: (x, y, z) => (z > 0.03 ? 0.0025 * smooth(0.021, 0.017, Math.abs(x)) : 0) - 0.007 * bump(y, 1.045, 0.014) * (1 - onSleeve(x, y)),
      paint: (x, y, z, n, c) => { const s = onSleeve(x, y) > 0.5; reflect(s ? alongFore(x, y) - 0.05 : y - 1.2, c); if (z > 0.03) stitch(Math.abs(Math.abs(x) - 0.021), c, 0.55); stitch(Math.abs(y - 1.4) + (z > -0.02 ? 1 : 0), c, 0.5); },
    });
    const pants = makePants({ base: suit, loose: 0.021, knee: 0.074, ankle: 0.066, fold: 0.009, hem: 0.085, paint: (x, y, z, n, c) => { reflect(y - 0.33, c); seams(0.45)(x, y, z, n, c); put(c, [0.2, 0.17, 0.14], 0.35 * smooth(0.25, 0.09, y) * smooth(-0.2, 0.4, fbm(x * 20, y * 20, z * 20))); } });
    pants.hidden = (x, y, z) => y > 0.98 && top.f(x, y, z) < -0.012;
    const tee = makeTop({ name: 'tee', loose: 0.004, hem: 1.3, cuff: 0.02, arm: [0.05, 0.043, 0.036], fold: 0.001, band: 0.058, neck: 1.5, base: cloth('#3a3f45'), tris: 600 }); tee.hidden = (x, y, z) => top.f(x, y, z) < -0.012;
    const pocket = (x, y, z) => Math.max(Math.abs(x - 0.088) - 0.036, Math.abs(y - 1.315) - 0.045) + (z < 0 ? 1 : 0);
    const gl = '#c9b22f', cuffShape = (sx, y, z) => { const x = Math.abs(sx), t = alongFore(x, y); return Math.max(cone([0.41, 1.07, 0], [0.468, 0.97, 0], 0.052, 0.036)(x, y, z) - 0.0018 * bump(t, 0.175, 0.004), 0.172 - t); };
    return {
      layers: [
        ...head.layers, hair.layer, makeHands(tone, { glove: gl, rubber: true, fat: 0.0022, gripL: 0.6, gripR: 0.6 }), top, tee, pants,
        solid('gloveCuffs', cuffShape, [[-0.5, 0.92, -0.065], [0.5, 1.09, 0.065]], flat(gl, 0.4), { h: 0.0032, tris: 1200, density: 1, skin: topSkin() }),
        makeCollar({ top: 1.55, r: 0.066, flare: 0.5, gap: 0.012, thick: 0.0045, color: (x, y, z, n, out) => { out.c = cloth('#95501b', { dirt: 0.25 })(x, y, z); } }),
        patch(top.f, pocket, 0.0038, { name: 'pocket', bounds: [[0.04, 1.25, 0.03], [0.14, 1.38, 0.19]], color: (x, y, z, n, out) => { out.c = suit(x, y, z); stitch(Math.abs(pocket(x, y, z) + 0.004), out.c, 0.5); }, tris: 350 }),
        patch(top.f, (x, y, z) => Math.max(Math.abs(x + 0.086) - 0.032, Math.abs(y - 1.36) - 0.02) + (z < 0 ? 1 : 0), 0.004, { name: 'nametag', bounds: [[-0.13, 1.32, 0.03], [-0.04, 1.4, 0.19]], color: (x, y, z, n, out) => { out.c = [0.82, 0.81, 0.77, 0.4, 0]; put(out.c, [0.12, 0.2, 0.34], Math.max(smooth(1.37, 1.371, y), smooth(0.0025, 0.0015, Math.abs(y - 1.358)) * smooth(0.02, 0.019, Math.abs(x + 0.086)))); }, tris: 250, density: 2 }),
        solid('cap', cap, [[-0.12, 1.68, -0.14], [0.12, 1.84, 0.21]], (x, y, z, n, out) => { out.c = cloth('#2a3642', { dirt: 0.25 })(x, y, z); const a = Math.atan2(x, z + 0.004); if (y > 1.74) stitch(Math.abs(((a / (Math.PI / 3)) % 1 + 1.5) % 1 - 0.5) * 0.09, out.c, 0.45); }, { skin: bone('Head'), h: 0.0028, tris: 2400 }),
        makeShoes({ tone: '#26262a', style: 'boot', shaft: 0.16, rough: 0.55 }),
      ],
      ribbons: hair.ribbons,
    };
  }),

  N05: npc('npc_05_ticket_buyer', 'NPC_05_Ticket_Buyer', ['UseMachine', 'LookAtMap', 'LookAround'], () => {
    const tone = '#cc9b7a', mustard = cloth('#a87a26', { melange: 0.12, dirt: 0.08, rough: 0.93 }), edge = cloth('#7f5b1b', { melange: 0.1 });
    const head = makeHead({ female: true, width: 0.925, jaw: 0.72, chin: 0.003, noseW: 0.82, noseL: -0.003, cheek: 1.1, lips: 1.22, eyeOpen: 1.2, eyeTilt: 0.05, browThick: 0.75, browY: 0.0012, iris: '#3f2715', brow: '#2b1b13', lip: '#a94f4c', neck: 0.041 }, tone);
    const back = (x, y, z) => (z < -0.09 && y < 1.76 ? [0, y < 1.7 ? -1 : 0.1, y < 1.7 ? 0.05 : -0.6] : [-0.45 * Math.sign(x) * smooth(0.0, -0.08, z), y < 1.66 ? 0.55 : 0.05, -1]);
    const tail = blend(0.03, cone([0, 1.722, -0.1], [0, 1.715, -0.15], 0.017, 0.026), cone([0, 1.71, -0.152], [0.004, 1.6, -0.172], 0.027, 0.031), cone([0.004, 1.6, -0.172], [0.0, 1.43, -0.15], 0.031, 0.007));
    const hair = makeHair(head, { color: '#2a1a12', front: 1.742, side: 1.66, nape: 1.6, thick: (x, y) => 0.008 + 0.008 * smooth(1.72, 1.8, y), flow: back, length: 0.06, strands: 800, lift: 0.0022, extra: (x, y, z) => tail(x, y, z) + 0.003 * noise(x * 190, y * 14, z * 190) });
    const coat = makeTop({
      name: 'coat', loose: 0.012, hem: 0.715, skirt: [0.215, 0.18], cuff: 0.238, arm: [0.057, 0.049, 0.043], broad: -0.014, bust: 0.012, waist: 0.026, fold: 0.0052, base: mustard, gather: 1.08, tris: 10000, band: 0.05, neck: 1.565,
      relief: (x, y, z) => (z > 0.02 ? 0.0028 * smooth(-0.052, -0.049, -x - 0.1) : 0) + 0.0022 * smooth(0.19, 0.193, alongFore(x, y)) * onSleeve(x, y),
      paint: (x, y, z, n, c) => { if (z > 0.02) stitch(Math.abs(x + 0.049), c, 0.7); if (z < -0.03 && y < 1.36) stitch(Math.abs(Math.abs(x) - 0.055 - 0.2 * Math.abs(y - 1.1)), c, 0.35); if (onSleeve(x, y) > 0.5) { stitch(Math.abs(alongFore(x, y) - 0.191), c, 0.6); put(c, edge(x, y, z), smooth(0.191, 0.193, alongFore(x, y)) * 0.6); } },
    });
    const wrapR = (a, y) => 0.074 + 0.012 * Math.sin(a * 2 + y * 60) + 0.006 * noise(a * 2, y * 40, 1);
    const scarf = (x, y, z) => {
      const a = Math.atan2(z + 0.008, x), r = Math.hypot(x, z + 0.008), dy = y - 1.505 + 0.012 * Math.sin(a);
      let d = Math.hypot(r - wrapR(a, y), dy * 0.72) - 0.027;
      d = Math.min(d, Math.hypot(r - wrapR(a, y) * 0.9, (dy - 0.03) * 0.8) - 0.017);
      const t = coat.f(x, y, z) - 0.013, strip = Math.max(Math.abs(x - 0.045 - 0.08 * (1.5 - y)) - 0.034, 1.2 - y, y - 1.52) + (z < 0 ? 1 : 0);
      d = smin(d, smax(t, strip, 0.008), 0.014);
      return d + 0.004 * noise(a * 3 + x * 30, y * 55, z * 20);
    };
    const wool = cloth('#8d3233', { melange: 0.18, rough: 0.97 });
    const strapLine = line2([[0.1, 1.53], [0.02, 1.3], [-0.12, 1.0], [-0.17, 0.92]]);
    const bag = (x, y, z) => placed(box(0, 0, 0, 0.034, 0.082, 0.108, 0.024), [-0.205, 0.875, -0.045], 0, 0.12, 0.05)(x, y, z);
    const bagF = (x, y, z) => bag(x, y, z) - 0.0035 * (z > -1 && y > 0.875 - 0.25 * Math.abs(z + 0.045) + 0.012 && x < -0.2 ? 1 : 0) - 0.0012 * (ridge(x * 25, y * 25, z * 25) - 0.4);
    const leather = (x, y, z, n, out) => { out.c = [...scale(hex('#53331f'), 1 + 0.25 * fbm(x * 40, y * 40, z * 40)), 0.42, 0]; };
    return {
      layers: [
        ...head.layers, hair.layer, makeHands(tone, { size: 0.88, gripL: 0.12, gripR: 0.2 }), coat,
        solid('scarf', scarf, [[-0.14, 1.17, -0.14], [0.14, 1.57, 0.2]], (x, y, z, n, out) => { out.c = wool(x, y, z); put(out.c, [0.8, 0.72, 0.6], 0.8 * smooth(0.004, 0.003, Math.abs(Math.abs(y - 1.245) - 0.012)) * (z > 0.04 ? 1 : 0)); }, { h: 0.0038, tris: 3000, density: 1.2, skin: topSkin(), bump: (x, y, z) => 0.0007 * Math.sin((x + z) * 1100) }),
        patch(coat.f, (x, y) => Math.abs(y - 1.105) - 0.0215, 0.006, { name: 'belt', bounds: [[-0.19, 1.07, -0.16], [0.19, 1.14, 0.17]], color: (x, y, z, n, out) => { out.c = edge(x, y, z); stitch(Math.abs(Math.abs(y - 1.105) - 0.017), out.c, 0.45); }, tris: 1200 }),
        patch(coat.f, (x, y) => Math.max(Math.abs(Math.hypot(Math.max(Math.abs(x) - 0.01, 0), Math.max(Math.abs(y - 1.105) - 0.012, 0)) - 0.014) - 0.0035, -1), 0.0095, { name: 'buckle', bounds: [[-0.04, 1.06, 0.05], [0.04, 1.15, 0.17]], color: flat('#3a2416', 0.3), h: 0.0018, tris: 500 }),
        makeButtons(coat.f, [[-0.034, 1.29], [0.062, 1.215], [-0.034, 1.215], [0.05, 1.0], [-0.034, 1.0], [0.055, 0.91], [-0.034, 0.91]], '#3b2517', { r: 0.0105 }),
        patch(coat.f, (x, y) => strapLine(x, y) - 0.0095, 0.006, { name: 'bagStrap', bounds: [[-0.21, 0.9, -0.18], [0.14, 1.56, 0.2]], color: leather, tris: 1300 }),
        solid('bag', bagF, [[-0.27, 0.77, -0.18], [-0.14, 0.98, 0.09]], leather, { skin: bone('Hips'), h: 0.0032, tris: 1200, bump: (x, y, z) => 0.0003 * noise(x * 350, y * 350, z * 350) }),
        makePants({ base: cloth('#2b2a32', { dirt: 0.06 }), loose: 0.0, knee: 0.054, ankle: 0.041, hem: 0.2, fold: 0.003, paint: seams(0.3) }),
        makeShoes({ tone: '#4a2d1f', style: 'boot', shaft: 0.25, slim: 0.9, rough: 0.42 }),
      ],
      ribbons: hair.ribbons,
    };
  }),

  // AN021. Almost a person: ordinary clothes, soaked through; no eyes in the hollows and no mouth.
  FIG: {
    name: 'Platform_Figure', clips: ['Stand'], pose: ['Stand', 0], out: ['public/assets/models/station/human_figure.glb'],
    make: () => {
      const tone = '#8f8d86';
      const wet = (tone2) => { const c = cloth(tone2, { dirt: 0.05 }); return (x, y, z) => { const o = c(x, y, z), w = smooth(-0.25, 0.35, fbm(x * 8, y * 3.5, z * 8, 4) + 0.35 * smooth(1.0, 0.3, y)); o[0] *= 1 - 0.55 * w; o[1] *= 1 - 0.52 * w; o[2] *= 1 - 0.48 * w; o[3] = lerp(0.88, 0.48, w); return o; }; };
      const head = makeHead({ blank: true, width: 0.95, jaw: 0.86, chin: -0.004, neck: 0.047, cheek: 0.9 }, tone);
      const hair = makeHair(head, { color: '#0c0b0c', front: 1.732, side: 1.632, nape: 1.55, thick: (x, y) => 0.006 + 0.006 * smooth(1.72, 1.79, y), flow: (x, y, z) => [0.25 * Math.sign(x), -1, y > 1.75 ? (z > 0 ? 0.8 : -0.8) : 0.05], length: 0.085, strands: 800, lift: 0.0015 });
      const coat = makeTop({ name: 'jacket', loose: 0.012, hem: 0.83, skirt: [0.172, 0.13], cuff: 0.24, arm: [0.059, 0.05, 0.041], broad: -0.004, fold: 0.0082, base: wet('#24292b'), gather: 1.05, relief: (x, y, z) => (z > 0.03 ? 0.0028 * smooth(0.004, 0.008, x) : 0), paint: (x, y, z, n, c) => { if (z > 0.03) stitch(Math.abs(x - 0.005), c, 0.7); } });
      return {
        layers: [
          ...head.layers, hair.layer, makeHands(tone, { gripL: 0.02, gripR: 0.02, size: 1.08 }), coat,
          makeCollar({ r: 0.058, thick: 0.0042, gap: 0.002, color: (x, y, z, n, out) => { out.c = wet('#1e2324')(x, y, z); } }),
          makeButtons(coat.f, [[0.017, 1.4], [0.017, 1.3], [0.017, 1.2], [0.017, 1.1], [0.017, 1.0]], '#101112'),
          makePants({ base: wet('#1b1d20'), loose: 0.008, ankle: 0.055, fold: 0.009, paint: seams(0.4) }),
          makeShoes({ tone: '#121213', rough: 0.2 }),
        ],
        ribbons: hair.ribbons,
      };
    },
  },
};

// ------------------------------------------------------------------ parts used above
export function smoothUnion(a, b, k) { return (x, y, z) => smin(a(x, y, z), b(x, y, z), k); }

/** Hand frame -> rest pose. v: [towards the back of the hand, towards the fingertips, thumb side]; s: +1 left, -1 right. */
function handSpace(s, [u, v, w]) { return [s * (0.465 + 0.866 * u + 0.5 * v), 0.975 + 0.5 * u - 0.866 * v, w]; }

export function specsShape() {
  const rim = (x, y, z) => { const u = Math.abs(x) - 0.0325, v = y - 1.669, r = Math.hypot(u / 1.12, v), zz = z - 0.0965 + 0.35 * Math.max(0, Math.abs(x) - 0.03); return Math.hypot((r - 0.0195), zz) - 0.0015; };
  return (sx, y, z) => {
    const x = Math.abs(sx);
    return Math.min(rim(x, y, z), cone([0.0, 1.6755, 0.1015], [0.0115, 1.674, 0.0975], 0.0015)(x, y, z), cone([0.054, 1.674, 0.0885], [0.08, 1.676, 0.07], 0.0017)(x, y, z), cone([0.08, 1.676, 0.07], [0.0815, 1.674, -0.008], 0.0015)(x, y, z));
  };
}

/** Flat-sided box with its own faces, for props that change shape. Local coordinates run -1..1 on every axis. */
function slab([a, b, c]) {
  const attr = [], normal = [], idx = [];
  for (const [ax, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, k = attr.length / 3;
    for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const o = [0, 0, 0]; o[ax] = s; o[u] = p; o[v] = q; attr.push(...o); const n = [0, 0, 0]; n[ax] = s; normal.push(...n); }
    idx.push(...(s > 0 ? [k, k + 1, k + 2, k, k + 2, k + 3] : [k, k + 2, k + 1, k, k + 3, k + 2]));
  }
  return {
    place: (f) => {
      const pos = [], nor = [], o = f(0, 0, 0);
      for (let i = 0; i < attr.length; i += 3) {
        pos.push(...f(attr[i] * a, attr[i + 1] * b, attr[i + 2] * c));
        const e = f(normal[i] * a, normal[i + 1] * a, normal[i + 2] * a), d = e.map((q, k) => q - o[k]), l = Math.hypot(...d);
        nor.push(...d.map((q) => q / l));
      }
      return { pos: new Float32Array(pos), nor: new Float32Array(nor) };
    },
    layer: (more, from, to) => propLayer('phone', new Float32Array(attr), idx, from, to, more),
  };
}

/** A layer that morphs from one shape to another. It is unwrapped in the open shape, where nothing is squeezed. */
function propLayer(name, attr, idx, from, to, more) {
  const ix = new Uint32Array(idx);
  const [p, n] = [to.pos, to.nor], tri = (k) => { const v = [0, 1, 2].map((e) => new Float64Array(p.subarray(ix[k + e] * 3, ix[k + e] * 3 + 3))); const e1 = v[1].map((q, a) => q - v[0][a]), e2 = v[2].map((q, a) => q - v[0][a]); return (e1[1] * e2[2] - e1[2] * e2[1]) * n[ix[k] * 3] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[ix[k] * 3 + 1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[ix[k] * 3 + 2]; };
  if (tri(0) < 0) for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
  return { name, mesh: { pos: to.pos, idx: ix }, normals: to.nor, attr, morph: { pos: from.pos, nor: from.nor }, density: 1.6, ...more };
}

/** Broadsheet: folded in the left hand while walking, opened between both hands while reading. */
function newspaper(THREE, poseAt) {
  const read = poseAt('SitRead', 1), idle = poseAt('Idle', 0);
  const grip = (pose, side) => new THREE.Vector3(...handSpace(side === 'Left' ? 1 : -1, [-0.035, 0.085, 0.012])).applyMatrix4(pose[`${side}Hand`]);
  const l = grip(read, 'Left'), r = grip(read, 'Right'), mid = l.clone().add(r).multiplyScalar(0.5);
  const X = l.clone().sub(r).normalize(), half = l.distanceTo(r) / 2 + 0.012;
  const up = new THREE.Vector3(0, 0.93, 0.37), Z = X.clone().cross(up).normalize(), Y = Z.clone().cross(X).normalize(); // Z points away from the reader
  const toRest = read.LeftHand.clone().invert(), toRestIdle = idle.LeftHand.clone().invert(), hang = grip(idle, 'Left');
  const H = Math.max(0.36, half * 1.45);
  const open = (s, t) => mid.clone().addScaledVector(X, s * half).addScaledVector(Y, (t - 0.42) * H).addScaledVector(Z, 0.05 * (1 - Math.abs(s) ** 1.4) + 0.012 * Math.sin(t * 5 + s * 3) - 0.03 * (t - 0.42) ** 2).applyMatrix4(toRest);
  const folded = (s, t, side) => {
    // right half over the left, then the top half down
    const a = Math.abs(s) * half, top = t > 0.5, h = (top ? 1 - t : t) * H, layer = (s > 0 ? 1 : 0) + (top ? 2 : 0);
    return hang.clone().add(new THREE.Vector3(0.012 + (layer - 1.5) * 0.0022 + side * 0.0006, 0.05 - h, a - half / 2)).applyMatrix4(toRestIdle);
  };
  const N = 16, M = 14, attr = [], a = [], b = [], idx = [];
  for (const side of [1, -1]) {
    const base = attr.length / 3;
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const s = (i / N) * 2 - 1, t = j / M;
      attr.push(s, t, side);
      const p = open(s, t), n = Z.clone().transformDirection(toRest);
      a.push(p.x + n.x * 0.0006 * side, p.y + n.y * 0.0006 * side, p.z + n.z * 0.0006 * side);
      const q = folded(s, t, side); b.push(q.x, q.y, q.z);
      if (i < N && j < M) { const k = base + j * (N + 1) + i; idx.push(...(side > 0 ? [k, k + 1, k + N + 2, k, k + N + 2, k + N + 1] : [k, k + N + 2, k + 1, k, k + N + 1, k + N + 2])); }
    }
  }
  const normalsOf = (pos) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return new Float32Array(g.attributes.normal.array); };
  let nOpen = normalsOf(a), nFold = normalsOf(b);
  const z = Z.clone().transformDirection(toRest);
  if (nOpen[0] * z.x + nOpen[1] * z.y + nOpen[2] * z.z < 0) { nOpen = nOpen.map((v) => -v); nFold = nFold.map((v) => -v); }
  const print = (s, t, side, n, out) => {
    // one page: u, v in 0..1 from its top left corner; headline, picture, columns of text
    const right = side > 0 ? s < 0 : s > 0, u0 = side > 0 ? (s < 0 ? -s : 1 - s) : s < 0 ? 1 + s : s, u = side > 0 ? (right ? -s : 1 - s) : u0, v = 1 - t, page = (right ? 1 : 0) + (side > 0 ? 2 : 0);
    let ink = 0;
    const mx = 0.07;
    if (u > mx && u < 1 - mx && v > 0.05 && v < 0.96) {
      const word = (row, freq) => smooth(-0.45, -0.3, noise(u * freq, row * 7.3 + page * 31, 1));
      if (v < 0.075) ink = 0.8 * smooth(0.002, 0.001, Math.abs(v - 0.07));
      else if (v < 0.2 && page !== 1) { const row = Math.floor((v - 0.085) / 0.058), f = ((v - 0.085) / 0.058) % 1; ink = f > 0.15 && f < 0.8 && u < (row ? 0.7 : 0.92) ? 0.92 * word(row, 26) * smooth(-0.75, -0.6, noise(u * 95, f * 4, row)) : 0; }
      else {
        const inPic = page % 2 === 0 ? u > 0.37 && v > 0.23 && v < 0.5 : u < 0.63 && v > 0.55 && v < 0.82;
        if (inPic) ink = 0.35 + 0.45 * fbm(u * 6, v * 6, page * 3, 4) + 0.12 * noise(u * 260, v * 260, 1);
        else { const col = ((u - mx) / (1 - 2 * mx)) * 3, c = col % 1, row = Math.floor(v / 0.0135), f = (v / 0.0135) % 1; ink = c > 0.05 && c < 0.95 && f < 0.55 ? 0.62 * word(row + Math.floor(col) * 57, 75) : 0; }
      }
    }
    const paper = scale([0.8, 0.77, 0.69], 1 + 0.05 * fbm(s * 5, t * 5, side) - 0.12 * Math.exp(-((s / 0.012) ** 2)) - 0.08 * Math.exp(-(((t - 0.5) / 0.006) ** 2)));
    out.c = [...mix(paper, [0.13, 0.13, 0.14], clamp(ink)), 0.92, 0];
  };
  return propLayer('newspaper', new Float32Array(attr), idx, { pos: new Float32Array(b), nor: nFold }, { pos: new Float32Array(a), nor: nOpen }, { skin: bone('LeftHand'), color: print, density: 1.5 });
}
