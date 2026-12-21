import { Group, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';
import { buildCorpse, clamp01, crossed, drawHand, ease, easeIn, easeOut, faceToward, lerp, worldZ } from './EventKit';
import type { EventKit } from './EventKit';
import type { EventObserver } from './EventTrigger';
import type { EventProp, EventSolid } from './EventTypes';
import type { HospitalEventDef } from './HospitalEventDefs';

/** Sounds a prop started and must stop when it is reset. */
export class SoundBag {
  private stops: Array<() => void> = [];
  add(stop: () => void): void {
    this.stops.push(stop);
  }
  stopAll(): void {
    for (const s of this.stops) s();
    this.stops = [];
  }
}

const DEG = Math.PI / 180;

// ---------------------------------------------------------------- HE01 Morgue drawer: knocking, then a corpse bursts out

export function morgueDrawer(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 65, 65.4, Math.PI); // the north bank of drawers, facing south
  const slider = new Group();
  slider.position.set(0.58, 1.0, 0);
  a.add(slider);
  const front = new Group();
  slider.add(front);
  kit.box(front, kit.m.steel, 1.05, 0.5, 0.04, 0, 0, -0.43);
  kit.box(front, kit.m.dark, 0.3, 0.04, 0.05, 0, 0.1, -0.47);
  const tray = kit.box(front, kit.m.steel, 0.95, 0.05, 1.8, 0, -0.18, 0.48);
  // Feet toward the room, so when it sits up it faces out of the drawer.
  const body = buildCorpse(kit);
  body.root.position.set(0, -0.15, 0.55);
  body.root.rotation.y = Math.PI;
  front.add(body.root);
  const sounds = new SoundBag();
  const OUT = 1.75;
  const solids: EventSolid[] = [{ node: tray, w: 0.95, h: 0.5, d: 1.8, lift: 0 }];

  const pose = (out: number, lunge: number, armHang: number): void => {
    front.position.z = -out;
    body.torso.rotation.x = lunge * 1.2;
    body.armL.rotation.x = -lunge * 1.5;
    body.armR.rotation.x = lerp(-lunge * 1.5, Math.PI / 2, armHang);
    body.armR.position.x = lerp(0.27, 0.52, armHang);
  };

  return {
    def,
    root,
    solids,
    reset() {
      sounds.stopAll();
      pose(0, 0, 0);
      body.neck.rotation.z = 0;
    },
    idle(t, dt, ctx) {
      // Three knocks every 2.6 s; the drawer front jolts with each.
      const cycle = 2.6;
      const prev = (t - dt) % cycle;
      const now = t % cycle;
      if (now < prev || (t - dt <= 0 && t > 0)) sounds.add(ctx.sound('HEV_KNOCK', def.x, def.y, 0.9, 3));
      let jolt = 0;
      for (const k of [0.05, 0.42, 0.78]) if (now >= k && now < k + 0.08) jolt = 0.012;
      front.position.z = -jolt;
    },
    play(prev, t, at, ctx) {
      if (crossed(prev, t, 0)) {
        sounds.stopAll();
        sounds.add(ctx.sound('HEV_SLIDE', def.x, def.y, 1, 4));
      }
      if (crossed(prev, t, 0.16)) {
        sounds.add(ctx.sound('HEV_STING', def.x, def.y, 1, 6));
        ctx.flash(0.85);
      }
      const out = easeOut(t / 0.25) * OUT;
      const up = easeOut((t - 0.12) / 0.25) * (1 - ease((t - 1.0) / 0.5));
      const hang = ease((t - 1.0) / 0.6);
      pose(out, up, hang);
      body.neck.rotation.z = faceToward(body.neck, at) * clamp01(t / 0.3);
      if (crossed(prev, t, 1.45)) sounds.add(ctx.sound('HEV_THUD', def.x, def.y, 0.7, 3));
      return t >= 1.7;
    },
  };
}

// ---------------------------------------------------------------- HE02 Morgue gurney: the sheet slides off, the face turns to you

export function morgueSheet(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 67.5, 57.5, 0);
  const body = buildCorpse(kit);
  body.root.position.set(0, 0.97, 0.05);
  a.add(body.root);
  const sheet = new Group();
  a.add(sheet);
  kit.box(sheet, kit.sheet, 0.64, 0.03, 1.96, 0, 1.24, 0);
  kit.box(sheet, kit.sheet, 0.02, 0.3, 1.96, -0.33, 1.1, 0);
  kit.box(sheet, kit.sheet, 0.02, 0.3, 1.96, 0.33, 1.1, 0);
  const sounds = new SoundBag();
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      sheet.position.set(0, 0, 0);
      sheet.rotation.set(0, 0, 0);
      sheet.scale.set(1, 1, 1);
      body.neck.rotation.z = 0;
      body.armR.rotation.set(0, 0, 0);
    },
    play(_prev, _t, at, ctx) {
      // It happens while nobody looks: straight to the final state, with a soft sound behind the player.
      sheet.position.set(0.72, -0.446, 0.1); // with the 0.4 height scale the cloth lies on the floor
      sheet.rotation.set(0, 0.25, 0.08);
      sheet.scale.set(1, 0.4, 0.75);
      body.neck.rotation.z = faceToward(body.neck, at);
      body.armR.rotation.set(Math.PI / 2, 0, 0);
      body.armR.position.x = 0.42;
      sounds.add(ctx.sound('HEV_THUD', def.x, def.y, 0.55, 3));
      return true;
    },
  };
}

// ---------------------------------------------------------------- HE03 Autopsy table: the corpse sits up

export function autopsySitUp(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 73.5, 60, 0);
  const body = buildCorpse(kit);
  body.root.position.set(0, 1.0, 0.12);
  a.add(body.root);
  kit.box(a, kit.sheet, 0.6, 0.06, 1.0, 0, 1.2, 0.58); // a sheet over the legs, always there
  const sounds = new SoundBag();
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      body.torso.rotation.x = 0;
      body.neck.rotation.z = 0;
    },
    play(_prev, _t, at, ctx) {
      body.torso.rotation.x = Math.PI / 2 - 0.08;
      body.neck.rotation.z = faceToward(body.neck, at);
      sounds.add(ctx.sound('HEV_CREAK', def.x, def.y, 0.6, 3));
      return true;
    },
  };
}

// ---------------------------------------------------------------- HE04 Cold storage: pounding on the freezer door, frost handprints

export function freezerDoor(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 81.7, 65.85, Math.PI);
  kit.box(a, kit.m.steel, 0.09, 2.25, 0.14, -0.6, 1.125, -0.02);
  kit.box(a, kit.m.steel, 0.09, 2.25, 0.14, 0.6, 1.125, -0.02);
  kit.box(a, kit.m.steel, 1.29, 0.09, 0.14, 0, 2.2, -0.02);
  kit.box(a, kit.black, 1.1, 2.15, 0.02, 0, 1.08, 0.0);
  const leaf = new Group();
  leaf.position.set(-0.55, 0, -0.06);
  a.add(leaf);
  kit.box(leaf, kit.m.steel, 1.1, 2.12, 0.08, 0.55, 1.08, 0);
  kit.box(leaf, kit.m.dark, 0.06, 0.5, 0.08, 0.98, 1.05, -0.06); // lever handle
  kit.box(leaf, kit.m.rust, 1.0, 0.05, 0.02, 0.55, 0.3, -0.045);
  const canvas = kit.canvas(256, 512);
  const frostMat = kit.own(new MeshBasicMaterial({ color: 0xe6f4f6, transparent: true, opacity: 0, depthWrite: false }));
  if (canvas) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 256, 512);
      drawHand(ctx, 70, 210, 70, -0.25, 'rgba(255,255,255,0.85)');
      drawHand(ctx, 175, 190, 66, 0.2, 'rgba(255,255,255,0.8)');
      drawHand(ctx, 110, 330, 72, 0.1, 'rgba(255,255,255,0.75)');
      drawHand(ctx, 190, 360, 60, 0.45, 'rgba(255,255,255,0.7)');
      // streaks dragged down from the prints
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (const x of [62, 82, 170, 185, 118]) ctx.fillRect(x, 250, 6, 120 + (x % 5) * 20);
    }
    frostMat.map = kit.texture(canvas);
  }
  const prints = kit.plane(leaf, frostMat, 1.0, 2.0, 0.55, 1.1, -0.046);
  prints.rotation.y = Math.PI;
  const fog = new Group();
  a.add(fog);
  const fogMat = kit.own(new MeshBasicMaterial({ color: 0xdfe9ea, transparent: true, opacity: 0, depthWrite: false }));
  for (let k = 0; k < 6; k++) kit.box(fog, fogMat, 0.5, 0.25, 0.5, -0.4 + k * 0.16, 0.15 + (k % 2) * 0.12, -0.3 - (k % 3) * 0.2);
  const sounds = new SoundBag();
  const bangs = [0, 0.45, 0.8, 1.55];
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      leaf.rotation.y = 0;
      frostMat.opacity = 0;
      fogMat.opacity = 0;
      fog.scale.set(1, 1, 1);
    },
    play(prev, t, _at, ctx) {
      let jolt = 0;
      for (const b of bangs) {
        if (crossed(prev, t, b)) sounds.add(ctx.sound('HEV_SLAM', def.x, def.y, 1, 5));
        if (t >= b && t < b + 0.25) jolt = Math.max(jolt, 0.14 * Math.sin((Math.PI * (t - b)) / 0.25));
      }
      const crack = ease((t - 1.95) / 0.5) * 0.26;
      leaf.rotation.y = Math.max(jolt, crack);
      if (crossed(prev, t, 1.95)) sounds.add(ctx.sound('HEV_HISS', def.x, def.y, 0.8, 4));
      const f = clamp01((t - 1.95) / 0.3) * (1 - clamp01((t - 2.6) / 1.4));
      fogMat.opacity = 0.45 * f;
      fog.scale.set(1 + (t - 1.95) * 0.6, 1, 1 + Math.max(0, t - 1.95) * 0.8);
      frostMat.opacity = ease((t - 2.1) / 1.0);
      return t >= 4.1;
    },
  };
}

// ---------------------------------------------------------------- HE05 Ward A: someone under the blanket of an empty bed

export function wardLump(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 1.2, 28.6, -Math.PI / 2);
  const lump = new Group();
  a.add(lump);
  // A body under a pale sheet: chest, raised knees, feet and a head on the pillow, all standing well above the mattress.
  const chest = new Group();
  chest.position.set(0, 0.62, 0.15);
  lump.add(chest);
  kit.box(chest, kit.sheet, 0.6, 0.3, 0.78, 0, 0.15, 0);
  kit.box(lump, kit.sheet, 0.84, 0.05, 1.85, 0, 0.63, -0.05);
  const knees = kit.box(lump, kit.sheet, 0.52, 0.34, 0.55, 0, 0.78, -0.45);
  knees.rotation.x = 0.25;
  kit.box(lump, kit.sheet, 0.42, 0.2, 0.3, 0, 0.72, -0.88);
  kit.sphere(lump, kit.sheet, 0.15, 0.03, 0.82, 0.7); // the head, under the sheet, on the pillow
  const sounds = new SoundBag();
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      lump.visible = false;
      chest.scale.y = 1;
    },
    play(_prev, _t, _at, ctx) {
      lump.visible = true;
      sounds.add(ctx.sound('HEV_CREAK', def.x, def.y, 0.45, 3));
      return true;
    },
    after(t) {
      chest.scale.y = 1 + 0.08 * Math.sin(t * 1.7); // it breathes
    },
  };
}

// ---------------------------------------------------------------- HE06 Ward B: a wheelchair rolls after the player

export function rollingWheelchair(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const chair = kit.prop('wheelchair', 1);
  root.add(chair);
  const from = { x: 43, y: 25, rot: 100 * DEG };
  const to = { x: 39.6, y: 24.6, rot: 90 * DEG };
  const sounds = new SoundBag();
  const set = (k: number): void => {
    chair.position.set(lerp(from.x, to.x, k), 0, worldZ(lerp(from.y, to.y, k)));
    chair.rotation.y = lerp(from.rot, to.rot, k);
  };
  return {
    def,
    root,
    models: [{ kind: 'wheelchair', variant: 1, group: chair }],
    solids: [{ node: chair, w: 0.65, h: 0.95, d: 0.95, lift: 0.475 }],
    reset() {
      sounds.stopAll();
      set(0);
    },
    play(prev, t, _at, ctx) {
      if (crossed(prev, t, 0)) sounds.add(ctx.sound('HEV_SQUEAK', def.x, def.y, 0.8, 4));
      set(ease(t / 3.2));
      return t >= 3.2;
    },
  };
}

// ---------------------------------------------------------------- HE07 Patient Room 02: the bed shakes and bangs on the floor

export function shakingBed(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const bed = kit.prop('bed', 0);
  root.add(bed);
  const home = { x: 68.8, y: 21, rot: Math.PI / 2 };
  const end = { x: 68.25, y: 21.45, rot: Math.PI / 2 + 12 * DEG };
  const sounds = new SoundBag();
  const set = (k: number, jx: number, jy: number, tilt: number): void => {
    bed.position.set(lerp(home.x, end.x, k) + jx, Math.max(0, tilt) * 0.5, worldZ(lerp(home.y, end.y, k) + jy));
    bed.rotation.set(tilt, lerp(home.rot, end.rot, k), 0, 'YXZ');
  };
  return {
    def,
    root,
    models: [{ kind: 'bed', variant: 0, group: bed }],
    solids: [{ node: bed, w: 0.95, h: 0.95, d: 2.0, lift: 0.475 }],
    reset() {
      sounds.stopAll();
      set(0, 0, 0, 0);
    },
    play(prev, t, _at, ctx) {
      if (crossed(prev, t, 0)) sounds.add(ctx.sound('HEV_RATTLE', def.x, def.y, 1, 5));
      const shaking = t < 2.4;
      const amp = shaking ? 0.05 * (1 - t / 3) : 0;
      const jx = amp * Math.sin(t * 61);
      const jy = amp * Math.sin(t * 47 + 1);
      const tilt = shaking ? 0.06 * Math.max(0, Math.sin(t * 22)) : 0;
      set(ease(t / 2.4), jx, jy, tilt);
      if (crossed(prev, t, 2.45)) sounds.add(ctx.sound('HEV_THUD', def.x, def.y, 0.9, 4));
      return t >= 2.5;
    },
  };
}

// ---------------------------------------------------------------- HE08 Isolation: the curtain snaps shut on a seated shadow

export function isolationCurtain(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 88.5, 23.45, 0); // south of the bed, facing the door
  kit.box(a, kit.m.steel, 2.5, 0.03, 0.03, 0, 2.22, 0);
  const cloth = new Group();
  cloth.position.y = 1.15;
  a.add(cloth);
  const panel = kit.box(cloth, kit.sheerCurtain, 1, 2.1, 0.04, 0, 0, 0);
  const pleats: Mesh[] = [];
  for (let k = 0; k < 5; k++) pleats.push(kit.box(cloth, kit.sheerCurtain, 0.05, 2.1, 0.09, 0, 0, 0));
  const silMat = kit.own(new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
  const canvas = kit.canvas(256, 256);
  if (canvas) {
    const g = canvas.getContext('2d');
    if (g) {
      g.fillStyle = 'rgba(255,255,255,1)';
      // a seated figure: head bent forward, narrow shoulders, body down to the mattress
      g.beginPath();
      g.ellipse(118, 62, 26, 32, -0.25, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(70, 256);
      g.quadraticCurveTo(64, 120, 110, 100);
      g.quadraticCurveTo(160, 96, 176, 140);
      g.lineTo(186, 256);
      g.closePath();
      g.fill();
      g.fillRect(52, 150, 24, 80); // an arm hanging
    }
    silMat.alphaMap = kit.texture(canvas);
  }
  const shadow = kit.plane(a, silMat, 1.2, 1.2, 0.15, 1.1, 0.035);
  const sounds = new SoundBag();
  const setOpen = (k: number): void => {
    // k = 0: bunched at the west end (open); k = 1: drawn across.
    const w = lerp(0.45, 2.4, k);
    const cx = lerp(-1.0, 0, k);
    panel.scale.x = w;
    panel.position.x = cx;
    pleats.forEach((p, i) => p.position.set(cx - w / 2 + ((i + 0.5) * w) / pleats.length, 0, 0));
  };
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      setOpen(0);
      silMat.opacity = 0;
      shadow.rotation.z = 0;
    },
    play(prev, t, _at, ctx) {
      if (crossed(prev, t, 0)) sounds.add(ctx.sound('HEV_SWISH', def.x, def.y, 1, 4));
      setOpen(easeOut(t / 0.3));
      silMat.opacity = 0.75 * ease((t - 0.25) / 0.4);
      return t >= 0.7;
    },
    after(t) {
      shadow.rotation.z = 0.03 * Math.sin(t * 0.9); // it rocks, very slowly
    },
  };
}

// ---------------------------------------------------------------- HE09 Isolation: bloody handprints appear on the window

export function bloodyWindow(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 95.84, 27.5, Math.PI / 2, 0); // on the east wall, facing west
  kit.box(a, kit.black, 1.5, 0.95, 0.02, 0, 1.6, 0.0);
  kit.box(a, kit.m.steel, 1.62, 0.07, 0.08, 0, 2.11, -0.02);
  kit.box(a, kit.m.steel, 1.62, 0.07, 0.08, 0, 1.09, -0.02);
  kit.box(a, kit.m.steel, 0.07, 1.0, 0.08, -0.78, 1.6, -0.02);
  kit.box(a, kit.m.steel, 0.07, 1.0, 0.08, 0.78, 1.6, -0.02);
  kit.box(a, kit.m.steel, 0.04, 0.95, 0.05, 0, 1.6, -0.02);
  const glass = kit.plane(a, kit.m.glass, 1.5, 0.95, 0, 1.6, -0.035);
  glass.rotation.y = Math.PI;
  const canvas = kit.canvas(128, 160);
  const hands: Array<{ mat: MeshBasicMaterial; at: number }> = [];
  if (canvas) {
    const g = canvas.getContext('2d');
    if (g) {
      drawHand(g, 64, 70, 70, 0, 'rgba(110,8,8,0.95)');
      g.fillStyle = 'rgba(90,5,5,0.85)';
      for (const x of [44, 60, 78]) g.fillRect(x, 110, 5, 30 + (x % 3) * 12);
    }
    const tex = kit.texture(canvas);
    const spots: Array<[number, number, number]> = [
      [-0.5, 1.75, -0.3],
      [-0.2, 1.45, 0.1],
      [0.15, 1.8, -0.1],
      [0.45, 1.5, 0.35],
      [0.6, 1.85, 0.05],
      [-0.55, 1.35, 0.25],
    ];
    spots.forEach(([u, h, r], k) => {
      const mat = kit.own(new MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
      const p = kit.plane(a, mat, 0.24, 0.3, u, h, -0.045);
      p.rotation.set(0, Math.PI, r);
      hands.push({ mat, at: 0.3 + k * 0.45 });
    });
  }
  const sounds = new SoundBag();
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      for (const h of hands) h.mat.opacity = 0;
    },
    play(prev, t, _at, ctx) {
      for (const h of hands) {
        if (crossed(prev, t, h.at)) sounds.add(ctx.sound('HEV_SPLAT', def.x, def.y, 0.9, 3));
        h.mat.opacity = t >= h.at ? 1 : 0;
      }
      return t >= 0.3 + hands.length * 0.45;
    },
  };
}

// ---------------------------------------------------------------- HE10 Nurse station: the phone rings, then its receiver drops

export function droppingPhone(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 21.8, 31.3, 0, 1.06);
  kit.box(a, kit.m.dark, 0.18, 0.08, 0.22, 0, 0.04, 0);
  const resting = kit.box(a, kit.m.dark, 0.06, 0.045, 0.22, 0.05, 0.1, 0);
  // Hanging receiver: a pendulum from the front edge of the counter (plan y 30.98, local z +0.32).
  const pivot = new Group();
  pivot.position.set(0.05, 0.0, 0.36);
  a.add(pivot);
  kit.box(pivot, kit.m.dark, 0.012, 0.42, 0.012, 0, -0.21, 0);
  const hanging = kit.box(pivot, kit.m.dark, 0.06, 0.22, 0.05, 0, -0.52, 0);
  const sounds = new SoundBag();
  const setHanging = (on: boolean): void => {
    resting.visible = !on;
    pivot.visible = on;
  };
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      setHanging(false);
      resting.position.y = 0.1;
      pivot.rotation.x = 0;
    },
    idle(t, dt, ctx) {
      const cycle = 4;
      const now = t % cycle;
      if (now < (t - dt) % cycle || (t - dt <= 0 && t > 0)) sounds.add(ctx.sound('HEV_RING', def.x, def.y, 0.8, 4));
      const ringing = now < 0.8 || (now > 1.1 && now < 1.9);
      resting.position.y = 0.1 + (ringing ? 0.006 * Math.sin(t * 125) : 0);
    },
    play(prev, t, _at, ctx) {
      if (crossed(prev, t, 0)) {
        sounds.stopAll();
        sounds.add(ctx.sound('HEV_THUD', def.x, def.y, 0.5, 3));
      }
      setHanging(true);
      hanging.visible = true;
      pivot.rotation.x = 1.1 * Math.cos(t * 5.2) * Math.exp(-t * 1.1);
      return t >= 3.5;
    },
    after(t) {
      pivot.rotation.x = 0.02 * Math.sin(t * 1.3);
    },
  };
}

// ---------------------------------------------------------------- HE11 Nurse station: files scattered, every drawer open

export function scatteredFiles(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 20.4, 18.5, 0); // filing cabinet against the south wall, facing north
  const body = new Group();
  a.add(body);
  kit.box(body, kit.m.steel, 0.5, 1.3, 0.6, 0, 0.65, 0);
  const drawers: Group[] = [];
  for (const h of [0.25, 0.62, 0.99]) {
    const d = new Group();
    d.position.set(0, h, 0);
    a.add(d);
    kit.box(d, kit.m.steel, 0.46, 0.32, 0.03, 0, 0, -0.31);
    kit.box(d, kit.m.dark, 0.16, 0.03, 0.03, 0, 0.08, -0.33);
    kit.box(d, kit.m.steel, 0.42, 0.26, 0.5, 0, -0.01, -0.05);
    kit.box(d, kit.m.paper, 0.36, 0.22, 0.42, 0, 0.02, -0.05);
    drawers.push(d);
  }
  const papers = new Group();
  a.add(papers);
  const pieces: Array<[number, number, number, boolean]> = [
    [-0.6, -0.8, 0.3, false], [-0.2, -1.0, 1.2, false], [0.3, -0.75, 2.2, true], [0.7, -1.2, 0.7, false],
    [-0.9, -1.4, 2.8, false], [0.1, -1.5, 1.9, true], [0.5, -1.8, 0.2, false], [-0.4, -1.9, 1.0, false],
    [1.0, -0.9, 2.5, false], [-1.1, -1.0, 1.6, true], [0.2, -2.3, 0.9, false], [-0.7, -2.4, 2.0, false],
    [0.9, -2.1, 1.4, false], [-0.1, -0.6, 0.5, false],
  ];
  for (const [x, z, r, folder] of pieces) {
    const p = kit.box(papers, folder ? kit.m.cardboard : kit.m.paper, folder ? 0.24 : 0.21, folder ? 0.012 : 0.004, folder ? 0.32 : 0.29, x, 0.006, z);
    p.rotation.y = r;
  }
  const sounds = new SoundBag();
  return {
    def,
    root,
    solids: [{ node: body, w: 0.5, h: 1.3, d: 0.6, lift: 0.65 }],
    reset() {
      sounds.stopAll();
      drawers.forEach((d) => (d.position.z = 0));
      papers.visible = false;
    },
    play(_prev, _t, _at, ctx) {
      drawers.forEach((d, i) => (d.position.z = -[0.42, 0.3, 0.38][i]!));
      papers.visible = true;
      sounds.add(ctx.sound('HEV_SLIDE', def.x, def.y, 0.6, 3));
      return true;
    },
  };
}

// ---------------------------------------------------------------- shared helpers for the second file

/** Point a pivot's -Y axis (an arm hanging down) at the player's chest. */
export function pointAt(pivot: Object3D, o: EventObserver): void {
  const parent = pivot.parent;
  if (!parent) return;
  parent.updateWorldMatrix(true, false);
  const target = new Vector3(o.x, 1.3, worldZ(o.y));
  parent.worldToLocal(target);
  const dir = target.sub(pivot.position).normalize();
  pivot.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), dir));
}

export { easeIn };
