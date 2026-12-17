// Outfits for the ambient characters: 6 ghosts (G01-G06 = GHOST-01..06) and 6 normal NPCs (N01-N06 = NPC-01..06).
// Same skeleton, base body and rules as specs.js (see generator.js). Ghosts are pale and dark; NPCs are ordinary
// people in everyday colours, so a ghost is easy to tell apart from an NPC at a glance.
// `clips` lists the extra animation clips exported with each character (Idle, Walk, Run, Turn are always there).

import { sleeves, pants, boots, gloves } from './specs.js';

const DARK_SOLE = '#121214';

export const AMBIENT_SPECS = {
  // ------------------------------------------------------------------ ghosts
  G01: {
    // GHOST-01 Faceless: long dark coat, grey skin, a blank plate where the face should be.
    file: 'ghost_01_faceless', name: 'Ghost_01_Faceless', skin: '#7f8188', underColor: '#16171b', shoeColor: '#0f0f11',
    clips: ['Stand', 'Stare', 'WalkSlow', 'Disappear'],
    outfit(c) {
      const coat = '#17181d';
      const coatDark = '#101114';
      c.add('Body', c.box(0.2, 0.22, 0.03, 0, 1.665, 0.125), 'Head', '#7f8188'); // hides the nose and eyes
      c.add('Top', c.box(0.42, 0.24, 0.27, 0, 1.35, 0), 'Spine2', coat);
      c.add('Top', c.box(0.37, 0.17, 0.24, 0, 1.15, 0), 'Spine1', coat);
      c.add('Top', c.box(0.39, 0.34, 0.26, 0, 0.84, 0), 'Hips', coat);
      c.add('Top', c.box(0.22, 0.08, 0.2, 0, 1.51, 0), 'Neck', coatDark);
      c.sides((s, side) => c.add('Top', c.limb([0.09 * s, 0.82, 0], [0.095 * s, 0.5, 0], 0.12, 0.11, 8), `${side}UpLeg`, coat));
      sleeves(c, coat, { r0: 0.066, r1: 0.06, r2: 0.054 });
      gloves(c, '#0e0e10');
      pants(c, '#0f1013');
      boots(c, '#0f0f11', { sole: DARK_SOLE });
    },
  },
  G02: {
    // GHOST-02 Passenger: a woman in a long dark-red coat, long hair, a bag.
    file: 'ghost_02_passenger', name: 'Ghost_02_Passenger', skin: '#b8a9a0', underColor: '#3a2a2c', shoeColor: '#1c1516',
    clips: ['Stand', 'WalkSlow', 'Disappear'],
    outfit(c) {
      const hair = '#15100f';
      const coat = '#5a3436';
      const coatDark = '#43272a';
      c.add('Hair', c.dome(0.145, 0, 1.675, -0.01, 0.92, 1.0, 1.0, Math.PI * 0.46), 'Head', hair);
      c.add('Hair', c.box(0.28, 0.5, 0.09, 0, 1.43, -0.1), 'Head', hair); // long back hair
      c.sides((s) => c.add('Hair', c.box(0.035, 0.34, 0.2, 0.128 * s, 1.55, -0.01), 'Head', hair));
      c.add('Top', c.box(0.4, 0.24, 0.26, 0, 1.35, 0), 'Spine2', coat);
      c.add('Top', c.box(0.34, 0.17, 0.23, 0, 1.15, 0), 'Spine1', coat);
      c.add('Top', c.box(0.37, 0.05, 0.235, 0, 1.03, 0), 'Hips', coatDark);
      c.add('Top', c.box(0.4, 0.4, 0.25, 0, 0.8, 0), 'Hips', coat);
      c.sides((s, side) => c.add('Top', c.limb([0.09 * s, 0.82, 0], [0.095 * s, 0.4, 0], 0.12, 0.1, 8), `${side}UpLeg`, coat));
      c.add('Top', c.box(0.22, 0.06, 0.2, 0, 1.51, 0), 'Neck', coatDark);
      sleeves(c, coat, { cuff: coatDark });
      pants(c, '#222024', { thigh: 0.08, knee: 0.07, ankle: 0.07 });
      boots(c, '#1c1516');
      c.add('Accessories', c.strap([-0.17, 1.49, 0.13], [-0.2, 1.0, 0.13], 0.04, 0.02), 'Spine1', '#2a1f1f');
      c.add('Accessories', c.box(0.07, 0.17, 0.22, -0.25, 0.97, 0.02), 'Hips', '#3a2a2a');
    },
  },
  G03: {
    // GHOST-03 Old Guard: an old uniform and a cap, grey hair, stiff.
    file: 'ghost_03_old_guard', name: 'Ghost_03_Old_Guard', skin: '#a99d8c', underColor: '#2c3a38', shoeColor: '#161616',
    clips: ['Stand', 'Stare', 'Disappear'],
    outfit(c) {
      const uni = '#2c3a38';
      const uniDark = '#1f2a29';
      c.add('Hair', c.box(0.03, 0.08, 0.2, 0.135, 1.68, -0.01), 'Head', '#8d8d8a');
      c.add('Hair', c.box(0.03, 0.08, 0.2, -0.135, 1.68, -0.01), 'Head', '#8d8d8a');
      c.add('Hair', c.dome(0.15, 0, 1.73, -0.005, 1.0, 0.7, 1.0, Math.PI * 0.5), 'Head', '#1a2220'); // cap
      c.add('Hair', c.box(0.2, 0.02, 0.1, 0, 1.745, 0.13), 'Head', '#141b1a'); // brim
      c.add('Top', c.box(0.43, 0.25, 0.27, 0, 1.35, 0), 'Spine2', uni);
      c.add('Top', c.box(0.41, 0.19, 0.26, 0, 1.15, 0), 'Spine1', uni);
      c.add('Top', c.box(0.42, 0.05, 0.27, 0, 1.02, 0), 'Hips', '#241a12'); // belt
      c.add('Top', c.box(0.045, 0.05, 0.02, 0, 1.02, 0.14), 'Hips', '#9a8d5a');
      c.add('Top', c.box(0.05, 0.05, 0.02, 0.1, 1.4, 0.14), 'Spine2', '#9a8d5a'); // badge
      c.add('Top', c.box(0.2, 0.07, 0.19, 0, 1.51, 0), 'Neck', uniDark);
      sleeves(c, uni, { cuff: uniDark });
      pants(c, '#222c2b');
      boots(c, '#161616', { sole: DARK_SOLE });
    },
  },
  G04: {
    // GHOST-04 Lost Child: a small figure in a faded hoodie (about 1.2 m).
    file: 'ghost_04_lost_child', name: 'Ghost_04_Lost_Child', skin: '#b9aca1', underColor: '#7a6e38', shoeColor: '#2a2a2e', scale: 0.68, headScale: 1.2,
    clips: ['Stand', 'Sit', 'PeekRight', 'WalkSlow', 'Disappear'],
    outfit(c) {
      const hood = '#7a6e38';
      const hoodDark = '#645a2d';
      const hair = '#1c1713';
      c.add('Hair', c.dome(0.15, 0, 1.675, -0.01, 0.95, 1.0, 1.0, Math.PI * 0.46), 'Head', hair);
      c.add('Hair', c.box(0.27, 0.18, 0.07, 0, 1.66, -0.11), 'Head', hair);
      c.add('Hair', c.box(0.24, 0.05, 0.05, 0, 1.745, 0.1), 'Head', hair);
      c.add('Top', c.box(0.42, 0.24, 0.27, 0, 1.35, 0), 'Spine2', hood);
      c.add('Top', c.box(0.4, 0.18, 0.26, 0, 1.15, 0), 'Spine1', hood);
      c.add('Top', c.box(0.39, 0.06, 0.255, 0, 1.01, 0), 'Hips', hoodDark);
      c.add('Top', c.box(0.2, 0.1, 0.07, 0, 1.49, -0.13), 'Neck', hoodDark);
      sleeves(c, hood);
      pants(c, '#32373f');
      boots(c, '#2a2a2e', { sole: DARK_SOLE });
    },
  },
  G05: {
    // GHOST-05 Crawler: ragged pale clothes and long hair hanging over the face.
    file: 'ghost_05_crawler', name: 'Ghost_05_Crawler', skin: '#9a9d97', underColor: '#6b6f68', shoeColor: '#4a4c47',
    clips: ['Stand', 'Crawl', 'Disappear'],
    outfit(c) {
      const hair = '#0f0e0e';
      const rag = '#6b6f68';
      const ragDark = '#555850';
      c.add('Hair', c.dome(0.155, 0, 1.675, -0.01, 0.95, 1.0, 1.05, Math.PI * 0.55), 'Head', hair);
      c.add('Hair', c.box(0.29, 0.26, 0.07, 0, 1.64, 0.125), 'Head', hair); // hair over the face
      c.add('Hair', c.box(0.3, 0.55, 0.09, 0, 1.38, -0.11), 'Head', hair);
      c.add('Top', c.box(0.42, 0.24, 0.27, 0, 1.35, 0), 'Spine2', rag);
      c.add('Top', c.box(0.36, 0.18, 0.24, 0, 1.15, 0), 'Spine1', ragDark);
      c.add('Top', c.box(0.33, 0.12, 0.22, 0, 0.99, 0), 'Hips', rag);
      sleeves(c, ragDark, { r0: 0.055, r1: 0.05, r2: 0.045 });
      pants(c, '#4d5048', { thigh: 0.085, knee: 0.07, ankle: 0.06 });
      boots(c, '#3a3c38', { sole: DARK_SOLE });
    },
  },
  G06: {
    // GHOST-06 Forgotten: very pale, worn blue-grey clothes, dark eyes.
    file: 'ghost_06_forgotten', name: 'Ghost_06_Forgotten', skin: '#cdc9c2', underColor: '#7d8794', shoeColor: '#4a4a4e', eye: '#0b0b0d',
    clips: ['Stand', 'Stare', 'Fade', 'WalkSlow', 'Disappear'],
    outfit(c) {
      const shirt = '#7d8794';
      const shirtDark = '#68717d';
      const hair = '#3a3a3c';
      c.add('Hair', c.dome(0.14, 0, 1.675, -0.01, 0.9, 1.0, 1.0, Math.PI * 0.44), 'Head', hair);
      c.add('Hair', c.box(0.26, 0.15, 0.08, 0, 1.66, -0.1), 'Head', hair);
      c.add('Top', c.box(0.41, 0.24, 0.26, 0, 1.35, 0), 'Spine2', shirt);
      c.add('Top', c.box(0.38, 0.18, 0.25, 0, 1.15, 0), 'Spine1', shirt);
      c.add('Top', c.box(0.37, 0.08, 0.24, 0, 1.0, 0), 'Hips', shirtDark);
      c.add('Top', c.box(0.2, 0.06, 0.19, 0, 1.5, 0), 'Neck', shirtDark);
      sleeves(c, shirt, { cuff: shirtDark });
      pants(c, '#5d6068');
      boots(c, '#4a4a4e', { sole: DARK_SOLE });
    },
  },

  // ------------------------------------------------------------------ normal NPCs
  N01: {
    // NPC-01 Waiting Passenger: teal jacket, jeans, a small backpack.
    file: 'npc_01_waiting_passenger', name: 'NPC_01_Waiting_Passenger', skin: '#d8ae88', underColor: '#e8e4dc', shoeColor: '#3a332d',
    clips: ['CheckWatch', 'LookAround', 'PhoneCall'],
    outfit(c) {
      const jacket = '#2f6b73';
      const hair = '#3a2a1c';
      c.add('Hair', c.dome(0.145, 0, 1.675, -0.01, 0.92, 1.0, 1.0, Math.PI * 0.46), 'Head', hair);
      c.add('Hair', c.box(0.27, 0.16, 0.08, 0, 1.66, -0.1), 'Head', hair);
      c.add('Top', c.box(0.42, 0.24, 0.27, 0, 1.35, 0), 'Spine2', jacket);
      c.add('Top', c.box(0.4, 0.18, 0.26, 0, 1.15, 0), 'Spine1', jacket);
      c.add('Top', c.box(0.39, 0.06, 0.255, 0, 1.01, 0), 'Hips', '#235259');
      c.add('Top', c.box(0.2, 0.06, 0.19, 0, 1.5, 0), 'Neck', '#235259');
      sleeves(c, jacket, { cuff: '#235259' });
      pants(c, '#2c3d5a');
      boots(c, '#e6e2da', { sole: '#b8b4ac', shaftTop: 0.16 });
      c.add('Accessories', c.box(0.3, 0.38, 0.14, 0, 1.3, -0.2), 'Spine2', '#b8562f'); // backpack
    },
  },
  N02: {
    // NPC-02 Security Patrol: navy uniform, cap, belt with a radio, hi-vis stripe.
    file: 'npc_02_security_patrol', name: 'NPC_02_Security_Patrol', skin: '#c99a76', underColor: '#1f2a3c', shoeColor: '#121214',
    clips: ['LookLeftRight'],
    outfit(c) {
      const uni = '#1f2a3c';
      c.add('Hair', c.dome(0.15, 0, 1.73, -0.005, 1.0, 0.7, 1.0, Math.PI * 0.5), 'Head', '#141c2a'); // cap
      c.add('Hair', c.box(0.2, 0.02, 0.1, 0, 1.745, 0.13), 'Head', '#0e131c');
      c.add('Hair', c.box(0.27, 0.07, 0.2, 0, 1.66, -0.02), 'Head', '#1a1410');
      c.add('Top', c.box(0.44, 0.25, 0.28, 0, 1.35, 0), 'Spine2', uni);
      c.add('Top', c.box(0.42, 0.19, 0.27, 0, 1.15, 0), 'Spine1', uni);
      c.add('Top', c.box(0.44, 0.03, 0.28, 0, 1.28, 0), 'Spine1', '#d6c23a'); // hi-vis stripe
      c.add('Top', c.box(0.43, 0.06, 0.28, 0, 1.02, 0), 'Hips', '#15161a'); // belt
      c.add('Top', c.box(0.06, 0.12, 0.05, -0.2, 1.1, 0.05), 'Hips', '#0e0e10'); // radio
      c.add('Top', c.box(0.2, 0.07, 0.19, 0, 1.51, 0), 'Neck', '#161f2e');
      sleeves(c, uni, { cuff: '#161f2e' });
      gloves(c, '#0e0e10');
      pants(c, '#19202e');
      boots(c, '#121214', { sole: DARK_SOLE });
    },
  },
  N03: {
    // NPC-03 Newspaper Reader: older man, brown coat, flat cap, a newspaper in the hands.
    file: 'npc_03_newspaper_reader', name: 'NPC_03_Newspaper_Reader', skin: '#e0b896', underColor: '#d9d4c8', shoeColor: '#2e241c',
    clips: ['SitRead', 'Sit'],
    outfit(c) {
      const coat = '#6b5238';
      c.add('Hair', c.box(0.03, 0.08, 0.2, 0.135, 1.68, -0.01), 'Head', '#9a9a98');
      c.add('Hair', c.box(0.03, 0.08, 0.2, -0.135, 1.68, -0.01), 'Head', '#9a9a98');
      c.add('Hair', c.dome(0.15, 0, 1.73, -0.005, 1.0, 0.65, 1.0, Math.PI * 0.5), 'Head', '#4a4a48'); // flat cap
      c.add('Hair', c.box(0.2, 0.02, 0.09, 0, 1.745, 0.125), 'Head', '#3c3c3a');
      c.add('Top', c.box(0.42, 0.24, 0.27, 0, 1.35, 0), 'Spine2', coat);
      c.add('Top', c.box(0.4, 0.18, 0.26, 0, 1.15, 0), 'Spine1', coat);
      c.add('Top', c.box(0.4, 0.3, 0.26, 0, 0.88, 0), 'Hips', coat);
      c.add('Top', c.box(0.2, 0.06, 0.19, 0, 1.5, 0), 'Neck', '#4f3b27');
      sleeves(c, coat, { cuff: '#4f3b27' });
      pants(c, '#3c3c40');
      boots(c, '#2e241c');
      // the newspaper: held between the hands (it follows the left hand)
      c.add('Accessories', c.box(0.3, 0.38, 0.012, 0.3, 0.98, 0.07, [0.15, 0, 0]), 'LeftHand', '#d8d3c2');
      c.add('Accessories', c.box(0.2, 0.02, 0.014, 0.3, 1.1, 0.075, [0.15, 0, 0]), 'LeftHand', '#7a7a76');
    },
  },
  N04: {
    // NPC-04 Station Cleaner: orange coverall, yellow gloves, a cap.
    file: 'npc_04_station_cleaner', name: 'NPC_04_Station_Cleaner', skin: '#c08c68', underColor: '#c9702a', shoeColor: '#2a2a2a',
    clips: ['Mop'],
    outfit(c) {
      const suit = '#c9702a';
      c.add('Hair', c.dome(0.15, 0, 1.725, -0.005, 1.0, 0.72, 1.0, Math.PI * 0.5), 'Head', '#2e3a46');
      c.add('Hair', c.box(0.2, 0.02, 0.1, 0, 1.74, 0.13), 'Head', '#222b34');
      c.add('Hair', c.box(0.27, 0.06, 0.2, 0, 1.66, -0.02), 'Head', '#1a1410');
      c.add('Top', c.box(0.43, 0.25, 0.28, 0, 1.35, 0), 'Spine2', suit);
      c.add('Top', c.box(0.41, 0.19, 0.27, 0, 1.15, 0), 'Spine1', suit);
      c.add('Top', c.box(0.43, 0.03, 0.28, 0, 1.22, 0), 'Spine1', '#d6c23a'); // hi-vis band
      c.add('Top', c.box(0.4, 0.2, 0.26, 0, 0.97, 0), 'Hips', suit);
      c.add('Top', c.box(0.2, 0.06, 0.19, 0, 1.5, 0), 'Neck', '#a85a20');
      sleeves(c, suit);
      c.sides((s, side) => c.add('Top', c.box(0.075, 0.1, 0.06, 0.485 * s, 0.945, 0, [0, 0, -0.5 * s]), `${side}Hand`, '#d6c23a')); // gloves
      pants(c, '#b4631f');
      boots(c, '#2a2a2a', { sole: DARK_SOLE });
    },
  },
  N05: {
    // NPC-05 Ticket Buyer: a young woman in a mustard coat and a scarf, hair in a ponytail.
    file: 'npc_05_ticket_buyer', name: 'NPC_05_Ticket_Buyer', skin: '#c99a76', underColor: '#e8e2d6', shoeColor: '#4a2f22',
    clips: ['UseMachine', 'LookAtMap', 'LookAround'],
    outfit(c) {
      const coat = '#b8892f';
      const hair = '#2a1a12';
      c.add('Hair', c.dome(0.145, 0, 1.675, -0.01, 0.92, 1.0, 1.0, Math.PI * 0.46), 'Head', hair);
      c.add('Hair', c.box(0.27, 0.16, 0.08, 0, 1.66, -0.1), 'Head', hair);
      c.add('Hair', c.box(0.07, 0.28, 0.07, 0, 1.52, -0.17), 'Head', hair); // ponytail
      c.add('Top', c.box(0.4, 0.24, 0.26, 0, 1.35, 0), 'Spine2', coat);
      c.add('Top', c.box(0.36, 0.18, 0.24, 0, 1.15, 0), 'Spine1', coat);
      c.add('Top', c.box(0.38, 0.28, 0.25, 0, 0.88, 0), 'Hips', coat);
      c.add('Top', c.box(0.24, 0.08, 0.22, 0, 1.51, 0), 'Neck', '#9a3b3b'); // scarf
      sleeves(c, coat, { cuff: '#8a6a22' });
      pants(c, '#33323a', { thigh: 0.08, knee: 0.07, ankle: 0.065 });
      boots(c, '#4a2f22', { shaftTop: 0.28 });
      c.add('Accessories', c.box(0.07, 0.16, 0.22, -0.25, 0.97, 0.02), 'Hips', '#5a3a28'); // shoulder bag
      c.add('Accessories', c.strap([-0.17, 1.49, 0.13], [-0.2, 1.0, 0.13], 0.04, 0.02), 'Spine1', '#3a2a20');
    },
  },
  N06: {
    // NPC-06 Passing Commuter: grey suit, white shirt, a tie and a briefcase.
    file: 'npc_06_passing_commuter', name: 'NPC_06_Passing_Commuter', skin: '#d8ae88', underColor: '#eceae4', shoeColor: '#1a1612',
    clips: [],
    outfit(c) {
      const suit = '#4b4f58';
      c.add('Hair', c.dome(0.14, 0, 1.675, -0.01, 0.9, 1.0, 0.98, Math.PI * 0.44), 'Head', '#16120f');
      c.add('Hair', c.box(0.26, 0.14, 0.07, 0, 1.66, -0.1), 'Head', '#16120f');
      c.add('Top', c.box(0.14, 0.2, 0.02, 0, 1.38, 0.13), 'Spine2', '#eceae4'); // shirt front
      c.add('Top', c.box(0.04, 0.2, 0.02, 0, 1.36, 0.14), 'Spine2', '#7a2f35'); // tie
      c.add('Top', c.box(0.41, 0.24, 0.26, 0, 1.35, 0), 'Spine2', suit);
      c.add('Top', c.box(0.38, 0.18, 0.25, 0, 1.15, 0), 'Spine1', suit);
      c.add('Top', c.box(0.36, 0.12, 0.24, 0, 0.99, 0), 'Hips', suit);
      c.add('Top', c.box(0.2, 0.06, 0.19, 0, 1.5, 0), 'Neck', '#eceae4');
      sleeves(c, suit, { cuff: '#eceae4' });
      pants(c, '#43464f');
      boots(c, '#1a1612', { sole: DARK_SOLE, shaftTop: 0.14 });
      c.add('Accessories', c.box(0.05, 0.28, 0.36, 0.5, 0.78, 0), 'LeftHand', '#3a2a1e'); // briefcase
    },
  },
};
