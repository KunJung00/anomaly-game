// Outfit definitions for the six ANOMALY GAME characters (concept sheet: docs/character_concepts.png).
// Every character uses the same skeleton and base body from generator.js; only skin, hair, clothes
// and accessories differ. Left side = +X, front = +Z.

export const SHOE_SOLE = '#1c1816';

/** Sleeves (upper arm + forearm) in one colour, optional cuff colour. */
export function sleeves(c, color, opts = {}) {
  const { r0 = 0.062, r1 = 0.056, r2 = 0.05, cuff = null, group = 'Top' } = opts;
  c.sides((s, side) => {
    c.add(group, c.limb([0.19 * s, 1.45, 0], [0.335 * s, 1.2, 0], r0, r1, 8), `${side}Arm`, color);
    c.add(group, c.limb([0.335 * s, 1.2, 0], [0.45 * s, 1.0, 0], r1, r2, 8), `${side}ForeArm`, color);
    if (cuff) c.add(group, c.limb([0.44 * s, 1.017, 0], [0.465 * s, 0.975, 0], r2 + 0.004, r2 + 0.004, 8), `${side}ForeArm`, cuff);
  });
}

/** Pants: pelvis, thighs and shins. */
export function pants(c, color, opts = {}) {
  const { thigh = 0.1, knee = 0.085, ankle = 0.075, hemY = 0.1, pocket = null } = opts;
  c.add('Bottom', c.box(0.34, 0.18, 0.22, 0, 0.95, 0), 'Hips', color);
  c.sides((s, side) => {
    c.add('Bottom', c.limb([0.09 * s, 0.93, 0], [0.095 * s, 0.5, 0], thigh, knee, 8), `${side}UpLeg`, color);
    c.add('Bottom', c.limb([0.095 * s, 0.5, 0], [0.1 * s, hemY, 0], knee, ankle, 8), `${side}Leg`, color);
    if (pocket) c.add('Bottom', c.box(0.05, 0.13, 0.11, 0.17 * s, 0.7, 0.02), `${side}UpLeg`, pocket);
  });
}

/** Boots: shaft + shoe body + sole. */
export function boots(c, color, opts = {}) {
  const { shaftTop = 0.24, sole = SHOE_SOLE } = opts;
  c.sides((s, side) => {
    c.add('Shoes', c.limb([0.1 * s, 0.1, 0], [0.098 * s, shaftTop, 0], 0.06, 0.063, 8), `${side}Leg`, color);
    c.add('Shoes', c.box(0.105, 0.09, 0.27, 0.1 * s, 0.055, 0.045), `${side}Foot`, color);
    c.add('Shoes', c.box(0.11, 0.025, 0.285, 0.1 * s, 0.0125, 0.045), `${side}Foot`, sole);
  });
}

/** Fingerless gloves: cover the palm, leave the fingertips in skin colour. */
export function gloves(c, color) {
  c.sides((s, side) => {
    c.add('Top', c.box(0.068, 0.058, 0.042, 0.482 * s, 0.958, 0, [0, 0, -0.5 * s]), `${side}Hand`, color);
  });
}

export const SPECS = {
  '01': {
    // Simplified pass: basic shapes, flat colours, minimal face, blocky hands and feet.
    file: '01_the_wanderer',
    name: 'The_Wanderer',
    underColor: '#34363c',
    skin: '#d8ae88',
    shoeColor: '#3a2f27',
    outfit(c) {
      const hood = '#34363c';
      const hoodDark = '#2a2c31';
      const pantsC = '#2a2522';
      const bootC = '#3a2f27';
      const glove = '#1b1b1d';
      const hair = '#1d1814';
      // hair: a cap block, a back block and a fringe
      c.add('Hair', c.box(0.27, 0.1, 0.27, 0, 1.76, -0.01), 'Head', hair);
      c.add('Hair', c.box(0.26, 0.2, 0.08, 0, 1.68, -0.115), 'Head', hair);
      c.add('Hair', c.box(0.26, 0.05, 0.06, 0, 1.735, 0.1), 'Head', hair);
      c.sides((s) => c.add('Hair', c.box(0.03, 0.1, 0.2, 0.13 * s, 1.7, -0.01), 'Head', hair));
      // hoodie: two torso blocks, hem band, hood block at the back, front pocket
      c.add('Top', c.box(0.43, 0.24, 0.27, 0, 1.35, 0), 'Spine2', hood);
      c.add('Top', c.box(0.41, 0.18, 0.26, 0, 1.15, 0), 'Spine1', hood);
      c.add('Top', c.box(0.4, 0.06, 0.255, 0, 1.01, 0), 'Hips', hoodDark);
      c.add('Top', c.box(0.18, 0.1, 0.16, 0, 1.49, 0), 'Neck', hood);
      c.add('Top', c.box(0.2, 0.1, 0.07, 0, 1.49, -0.13), 'Neck', hoodDark);
      c.add('Top', c.box(0.17, 0.07, 0.02, 0, 1.12, 0.12), 'Spine1', hoodDark);
      // sleeves: one angular segment per bone, glove block at the end
      c.sides((s, side) => {
        c.add('Top', c.limb([0.2 * s, 1.45, 0], [0.335 * s, 1.2, 0], 0.062, 0.056, 8), `${side}Arm`, hood);
        c.add('Top', c.limb([0.335 * s, 1.2, 0], [0.455 * s, 0.995, 0], 0.056, 0.05, 8), `${side}ForeArm`, hood);
        c.add('Top', c.box(0.075, 0.1, 0.055, 0.485 * s, 0.945, 0, [0, 0, -0.5 * s]), `${side}Hand`, glove);
      });
      // cargo pants: hip block + one block per leg segment + a single pocket block
      c.add('Bottom', c.box(0.36, 0.17, 0.22, 0, 0.95, 0), 'Hips', pantsC);
      c.sides((s, side) => {
        c.add('Bottom', c.limb([0.09 * s, 0.93, 0], [0.098 * s, 0.5, 0], 0.1, 0.085, 8), `${side}UpLeg`, pantsC);
        c.add('Bottom', c.limb([0.098 * s, 0.5, 0], [0.1 * s, 0.14, 0], 0.085, 0.075, 8), `${side}Leg`, pantsC);
        c.add('Bottom', c.box(0.05, 0.12, 0.11, 0.17 * s, 0.7, 0.02), `${side}UpLeg`, '#332e29');
        // boots: a shaft block and a foot block
        c.add('Shoes', c.box(0.12, 0.14, 0.13, 0.1 * s, 0.1, 0), `${side}Leg`, bootC);
        c.add('Shoes', c.box(0.11, 0.07, 0.27, 0.1 * s, 0.035, 0.045), `${side}Foot`, bootC);
      });
      // crossbody satchel: one strap line and one bag block
      const strap = '#372d24';
      c.add('Accessories', c.strap([-0.15, 1.49, 0.13], [0.19, 1.04, 0.13], 0.04, 0.02), 'Spine1', strap);
      c.add('Accessories', c.strap([-0.15, 1.49, -0.13], [0.19, 1.04, -0.13], 0.04, 0.02), 'Spine1', strap);
      c.add('Accessories', c.box(0.07, 0.15, 0.2, 0.225, 0.99, 0.02), 'Hips', '#4b3c2d');
    },
  },
  '02': {
    file: '02_the_commuter',
    name: 'The_Commuter',
    skin: '#e3bd9b',
    shoeColor: '#2a2420',
    outfit(c) {
      const hair = '#15110f';
      const coat = '#b79a72';
      const coatDark = '#9a7f5a';
      const shirt = '#2b2b30';
      // black bob
      c.add('Hair', c.dome(0.145, 0, 1.675, -0.01, 0.92, 1.0, 1.0, Math.PI * 0.44), 'Head', hair);
      c.add('Hair', c.box(0.27, 0.2, 0.09, 0, 1.64, -0.085), 'Head', hair);
      c.sides((s) => c.add('Hair', c.box(0.03, 0.2, 0.2, 0.125 * s, 1.63, -0.01), 'Head', hair));
      c.add('Hair', c.box(0.2, 0.025, 0.03, 0, 1.752, 0.115), 'Head', hair); // fringe
      // shirt + trench coat down to the knees
      c.add('Top', c.box(0.14, 0.2, 0.02, 0, 1.38, 0.125), 'Spine2', shirt);
      c.add('Top', c.box(0.41, 0.24, 0.26, 0, 1.35, 0), 'Spine2', coat);
      c.add('Top', c.box(0.35, 0.17, 0.23, 0, 1.15, 0), 'Spine1', coat);
      c.add('Top', c.box(0.37, 0.05, 0.235, 0, 1.03, 0), 'Hips', '#4a3b2a'); // belt
      c.add('Top', c.box(0.045, 0.05, 0.02, 0, 1.03, 0.125), 'Hips', '#c8b25a'); // buckle
      c.add('Top', c.box(0.38, 0.3, 0.25, 0, 0.84, 0), 'Hips', coat);
      c.sides((s, side) => {
        c.add('Top', c.limb([0.09 * s, 0.82, 0], [0.095 * s, 0.6, 0], 0.115, 0.1, 8), `${side}UpLeg`, coat);
        c.add('Top', c.box(0.1, 0.09, 0.05, 0.1 * s, 1.43, 0.13, [0.3, 0, 0.4 * s]), 'Spine2', coatDark); // lapel
      });
      c.add('Top', c.box(0.22, 0.06, 0.2, 0, 1.51, 0), 'Neck', coatDark);
      sleeves(c, coat, { cuff: '#8a704c' });
      gloves(c, '#1d1b1c');
      pants(c, '#26262c', { thigh: 0.08, knee: 0.075, ankle: 0.072 });
      boots(c, '#2a2420');
      // shoulder bag on the right
      c.add('Accessories', c.strap([-0.17, 1.49, 0.13], [-0.2, 1.0, 0.13], 0.04, 0.02), 'Spine1', '#3a2d22');
      c.add('Accessories', c.box(0.07, 0.17, 0.22, -0.25, 0.97, 0.02), 'Hips', '#4a3727');
    },
  },
  '03': {
    file: '03_the_technician',
    name: 'The_Technician',
    skin: '#c99a76',
    shoeColor: '#34302c',
    outfit(c) {
      const hair = '#1c1713';
      const navy = '#243247';
      const stripe = '#9aa0a8';
      c.add('Hair', c.dome(0.14, 0, 1.675, -0.01, 0.9, 1.0, 0.98, Math.PI * 0.44), 'Head', hair);
      c.add('Hair', c.box(0.24, 0.15, 0.08, 0, 1.69, -0.08), 'Head', hair);
      // glasses
      c.sides((s) => c.add('Accessories', c.box(0.05, 0.035, 0.012, 0.045 * s, 1.675, 0.128), 'Head', '#14181c'));
      c.add('Accessories', c.box(0.03, 0.01, 0.012, 0, 1.678, 0.128), 'Head', '#14181c');
      // jacket with grey reflective stripes
      c.add('Top', c.box(0.43, 0.24, 0.27, 0, 1.35, 0), 'Spine2', navy);
      c.add('Top', c.box(0.37, 0.17, 0.235, 0, 1.15, 0), 'Spine1', navy);
      c.add('Top', c.box(0.35, 0.06, 0.22, 0, 1.04, 0), 'Hips', navy);
      c.add('Top', c.box(0.2, 0.06, 0.17, 0, 1.5, 0), 'Neck', navy);
      c.add('Top', c.box(0.402, 0.03, 0.258, 0, 1.31, 0), 'Spine2', stripe);
      c.add('Top', c.box(0.372, 0.03, 0.238, 0, 1.17, 0), 'Spine1', stripe);
      c.add('Top', c.box(0.03, 0.3, 0.02, 0, 1.2, 0.121), 'Spine1', '#161c26'); // zip
      sleeves(c, navy, { cuff: stripe });
      c.sides((s, side) => c.add('Top', c.limb([0.27 * s, 1.33, 0], [0.31 * s, 1.26, 0], 0.056, 0.054, 8), `${side}Arm`, stripe));
      c.add('Accessories', c.box(0.035, 0.05, 0.01, 0.1, 1.3, 0.132), 'Spine2', '#e0a030'); // badge (amber)
      pants(c, '#3a3a36', { pocket: '#4a4a44' });
      boots(c, '#34302c');
      // tool belt + pouches + hanging tool
      c.add('Accessories', c.box(0.37, 0.045, 0.235, 0, 0.99, 0), 'Hips', '#4a3a28');
      c.add('Accessories', c.box(0.08, 0.1, 0.07, 0.17, 0.93, 0.05), 'Hips', '#5b4630');
      c.add('Accessories', c.box(0.08, 0.1, 0.07, -0.17, 0.93, 0.05), 'Hips', '#5b4630');
      c.add('Accessories', c.box(0.03, 0.16, 0.03, -0.2, 0.85, 0.12), 'Hips', '#e0a030');
    },
  },
  '04': {
    file: '04_the_student',
    name: 'The_Student',
    skin: '#e8c3a3',
    shoeColor: '#d9d9d9',
    outfit(c) {
      const hair = '#1b1412';
      const red = '#b0302c';
      const redDark = '#8a2420';
      const black = '#1c1c20';
      c.add('Hair', c.dome(0.145, 0, 1.675, -0.012, 0.92, 1.0, 1.0, Math.PI * 0.44), 'Head', hair);
      c.add('Hair', c.box(0.24, 0.12, 0.08, 0, 1.7, -0.085), 'Head', hair);
      c.add('Hair', c.box(0.2, 0.025, 0.03, 0, 1.752, 0.118), 'Head', hair);
      // ponytail
      c.add('Hair', c.limb([0, 1.72, -0.13], [0, 1.52, -0.19], 0.045, 0.03, 6), 'Head', hair);
      c.add('Hair', c.box(0.06, 0.04, 0.05, 0, 1.73, -0.13), 'Head', '#c8402f');
      // black top + red hooded jacket
      c.add('Top', c.box(0.13, 0.2, 0.02, 0, 1.37, 0.125), 'Spine2', black);
      c.add('Top', c.box(0.42, 0.24, 0.265, 0, 1.35, 0), 'Spine2', red);
      c.add('Top', c.box(0.35, 0.18, 0.23, 0, 1.15, 0), 'Spine1', red);
      c.add('Top', c.box(0.34, 0.05, 0.22, 0, 1.03, 0), 'Hips', redDark);
      c.add('Top', c.box(0.22, 0.08, 0.2, 0, 1.5, 0), 'Neck', red);
      c.add('Top', c.box(0.2, 0.12, 0.09, 0, 1.47, -0.14), 'Neck', redDark); // hood
      sleeves(c, red, { cuff: redDark, r0: 0.055, r1: 0.047, r2: 0.042 });
      // skirt + knee socks
      c.add('Bottom', c.box(0.34, 0.07, 0.22, 0, 0.93, 0), 'Hips', '#26262e');
      { const g = new c.THREE.CylinderGeometry(0.2, 0.27, 0.2, 8, 1, true); g.scale(1, 1, 0.8); g.translate(0, 0.83, 0); c.add('Bottom', g, 'Hips', '#26262e'); c.add('Bottom', c.box(0.34, 0.03, 0.2, 0, 0.74, 0), 'Hips', '#26262e'); }
      c.sides((s, side) => {
        c.add('Bottom', c.limb([0.09 * s, 0.7, 0], [0.095 * s, 0.5, 0], 0.079, 0.064, 8), `${side}UpLeg`, black);
        c.add('Bottom', c.limb([0.095 * s, 0.5, 0], [0.1 * s, 0.1, 0], 0.062, 0.05, 8), `${side}Leg`, black);
        c.add('Shoes', c.box(0.1, 0.07, 0.26, 0.1 * s, 0.05, 0.05), `${side}Foot`, '#d9d9d9');
        c.add('Shoes', c.box(0.105, 0.025, 0.275, 0.1 * s, 0.0125, 0.05), `${side}Foot`, '#f1f1f1');
      });
      // backpack
      c.add('Accessories', c.box(0.3, 0.38, 0.14, 0, 1.28, -0.2), 'Spine2', '#3b4350');
      c.add('Accessories', c.box(0.24, 0.12, 0.05, 0, 1.2, -0.285), 'Spine2', '#2e3540');
      c.sides((s) => c.add('Accessories', c.strap([0.11 * s, 1.47, 0.0], [0.12 * s, 1.15, 0.0], 0.04, 0.26), 'Spine2', '#2e3540'));
    },
  },
  '05': {
    file: '05_the_night_guard',
    name: 'The_Night_Guard',
    skin: '#c4916f',
    shoeColor: '#15161a',
    outfit(c) {
      const navy = '#1d2740';
      const shirt = '#8fb0cf';
      const hair = '#141110';
      c.add('Hair', c.box(0.25, 0.06, 0.18, 0, 1.64, -0.04), 'Head', hair);
      // cap with badge
      c.add('Hair', c.dome(0.15, 0, 1.7, 0, 0.9, 0.85, 1.0, Math.PI * 0.5), 'Head', navy);
      c.add('Hair', c.box(0.22, 0.015, 0.09, 0, 1.727, 0.15), 'Head', '#121a2c'); // visor
      c.add('Accessories', c.box(0.04, 0.04, 0.012, 0, 1.76, 0.135), 'Head', '#d0b44a');
      // uniform jacket, shirt and tie
      c.add('Top', c.box(0.12, 0.2, 0.02, 0, 1.38, 0.125), 'Spine2', shirt);
      c.add('Top', c.box(0.04, 0.17, 0.015, 0, 1.33, 0.137), 'Spine2', '#0e1220');
      c.add('Top', c.box(0.42, 0.24, 0.265, 0, 1.35, 0), 'Spine2', navy);
      c.add('Top', c.box(0.36, 0.17, 0.23, 0, 1.15, 0), 'Spine1', navy);
      c.add('Top', c.box(0.36, 0.05, 0.225, 0, 1.03, 0), 'Hips', navy);
      c.add('Top', c.box(0.2, 0.06, 0.17, 0, 1.51, 0), 'Neck', shirt);
      c.add('Top', c.box(0.37, 0.045, 0.235, 0, 1.0, 0), 'Hips', '#0e1015'); // belt
      c.add('Accessories', c.box(0.05, 0.05, 0.02, 0, 1.0, 0.125), 'Hips', '#a89a54'); // buckle
      c.add('Accessories', c.box(0.04, 0.05, 0.01, -0.1, 1.34, 0.128), 'Spine2', '#d0b44a'); // chest badge
      sleeves(c, navy, { cuff: '#10151f' });
      gloves(c, '#101114');
      pants(c, '#1a2236', { thigh: 0.08, knee: 0.068, ankle: 0.066 });
      boots(c, '#15161a');
      // flashlight in the right hand
      c.add('Accessories', c.box(0.045, 0.05, 0.2, -0.485, 0.935, 0.08), 'RightHand', '#2c2d31');
      c.add('Accessories', c.box(0.058, 0.058, 0.04, -0.485, 0.935, 0.2), 'RightHand', '#c9c9bd');
      // radio at the belt
      c.add('Accessories', c.box(0.04, 0.09, 0.05, 0.16, 1.0, 0.08), 'Hips', '#1c1d20');
    },
  },
  '06': {
    file: '06_the_stranger',
    name: 'The_Stranger',
    skin: '#d6ab88',
    shoeColor: '#2b2720',
    outfit(c) {
      const hair = '#120f0d';
      const olive = '#586036';
      const oliveDark = '#434a29';
      // long dark hair
      c.add('Hair', c.dome(0.145, 0, 1.675, -0.01, 0.92, 1.0, 1.0, Math.PI * 0.44), 'Head', hair);
      c.add('Hair', c.box(0.27, 0.34, 0.09, 0, 1.56, -0.095), 'Head', hair);
      c.sides((s) => c.add('Hair', c.box(0.035, 0.3, 0.12, 0.125 * s, 1.55, -0.03), 'Head', hair));
      c.add('Hair', c.box(0.2, 0.025, 0.03, 0, 1.752, 0.115), 'Head', hair);
      // olive hooded jacket over a black top
      c.add('Top', c.box(0.13, 0.2, 0.02, 0, 1.37, 0.125), 'Spine2', '#1b1b1e');
      c.add('Top', c.box(0.42, 0.24, 0.265, 0, 1.35, 0), 'Spine2', olive);
      c.add('Top', c.box(0.36, 0.17, 0.23, 0, 1.15, 0), 'Spine1', olive);
      c.add('Top', c.box(0.35, 0.06, 0.22, 0, 1.03, 0), 'Hips', oliveDark);
      c.add('Top', c.box(0.22, 0.08, 0.2, 0, 1.5, 0), 'Neck', olive);
      c.add('Top', c.box(0.2, 0.12, 0.09, 0, 1.47, -0.14), 'Neck', oliveDark); // hood
      sleeves(c, olive, { cuff: oliveDark });
      pants(c, '#3a3d28', { pocket: '#454930' });
      boots(c, '#2b2720');
      // crossbody bag
      c.add('Accessories', c.strap([-0.15, 1.49, 0.135], [0.2, 1.02, 0.135], 0.04, 0.02), 'Spine1', '#2a251d');
      c.add('Accessories', c.strap([-0.15, 1.49, -0.135], [0.2, 1.02, -0.135], 0.04, 0.02), 'Spine1', '#2a251d');
      c.add('Accessories', c.box(0.08, 0.17, 0.22, 0.235, 0.98, 0.02), 'Hips', '#3a3328');
    },
  },

  '07': {
    // From the 4-view turnaround reference (v1, restored at the user's request) (navy hoodie, visor goggles, baggy cargo pants).
    file: '07_hoodie_visor',
    name: 'Hoodie_Visor',
    skin: '#eab694',
    shoeColor: '#2a211c',
    outfit(c) {
      const hair = '#5a3a26';
      const navy = '#252c40';
      const navyDark = '#1b2132';
      const jeans = '#3f5f8f';
      const jeansDark = '#33507a';
      // short brown hair, swept up at the front
      c.add('Hair', c.dome(0.14, 0, 1.675, -0.01, 0.92, 1.0, 1.0, Math.PI * 0.44), 'Head', hair);
      c.add('Hair', c.box(0.25, 0.17, 0.1, 0, 1.69, -0.075), 'Head', hair);
      c.add('Hair', c.box(0.2, 0.05, 0.07, 0.01, 1.75, 0.09, [0.2, 0, 0]), 'Head', hair);
      c.sides((s) => c.add('Hair', c.box(0.03, 0.08, 0.1, 0.115 * s, 1.7, -0.01), 'Head', hair));
      // visor goggles: wide dark-grey band with a blue-grey lens, strap round the head
      c.add('Accessories', c.box(0.27, 0.06, 0.05, 0, 1.675, 0.115), 'Head', '#4b5668');
      c.add('Accessories', c.box(0.24, 0.045, 0.012, 0, 1.675, 0.142), 'Head', '#6f7f96');
      c.add('Accessories', c.box(0.275, 0.03, 0.26, 0, 1.675, 0.0), 'Head', '#2b313c');
      // hoodie (oversized), hood bunched at the back of the neck, drawstrings, pocket, hem band
      c.add('Top', c.box(0.43, 0.24, 0.27, 0, 1.35, 0), 'Spine2', navy);
      c.add('Top', c.box(0.41, 0.18, 0.26, 0, 1.15, 0), 'Spine1', navy);
      c.add('Top', c.box(0.4, 0.06, 0.255, 0, 1.025, 0), 'Hips', navyDark);
      c.add('Top', c.box(0.2, 0.07, 0.19, 0, 1.51, 0), 'Neck', navy);
      c.add('Top', c.box(0.24, 0.14, 0.11, 0, 1.49, -0.15), 'Neck', navy); // hood
      c.add('Top', c.box(0.2, 0.08, 0.04, 0, 1.12, 0.135), 'Spine1', navyDark); // kangaroo pocket
      c.sides((s) => c.add('Accessories', c.box(0.012, 0.13, 0.012, 0.035 * s, 1.43, 0.14), 'Spine2', '#e6e6ea')); // drawstrings
      sleeves(c, navy, { cuff: navyDark, r0: 0.062, r1: 0.056, r2: 0.05 });
      // belt under the hoodie
      c.add('Accessories', c.box(0.33, 0.035, 0.215, 0, 0.975, 0), 'Hips', '#2a2d33');
      c.add('Accessories', c.box(0.06, 0.03, 0.02, 0, 0.975, 0.112), 'Hips', '#9aa3ad');
      // baggy cargo pants with side pockets
      pants(c, jeans, { thigh: 0.115, knee: 0.1, ankle: 0.085, hemY: 0.1 });
      c.sides((s, side) => {
        c.add('Bottom', c.box(0.06, 0.16, 0.14, 0.2 * s, 0.7, 0.01), `${side}UpLeg`, jeansDark);
        c.add('Bottom', c.box(0.05, 0.03, 0.14, 0.2 * s, 0.775, 0.01), `${side}UpLeg`, jeans);
      });
      // sneakers: dark upper, white sole, grey laces
      c.sides((s, side) => {
        c.add('Shoes', c.box(0.1, 0.07, 0.27, 0.1 * s, 0.06, 0.045), `${side}Foot`, '#2a211c');
        c.add('Shoes', c.box(0.105, 0.03, 0.285, 0.1 * s, 0.015, 0.045), `${side}Foot`, '#d8d8dc');
        c.add('Shoes', c.box(0.07, 0.012, 0.08, 0.1 * s, 0.098, 0.05), `${side}Foot`, '#9a9aa2');
        c.add('Shoes', c.limb([0.1 * s, 0.08, 0], [0.1 * s, 0.14, 0], 0.062, 0.062, 8), `${side}Leg`, '#2a211c');
      });
    },
  },
};
