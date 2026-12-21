import { CylinderGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, WebGLRenderTarget } from 'three';
import type { CanvasTexture, Material } from 'three';
import { crossed, drawHand, ease, easeIn, easeOut, lerp, worldZ } from './EventKit';
import type { EventKit } from './EventKit';
import { pointAt, SoundBag } from './EventPropsA';
import type { EventObserver } from './EventTrigger';
import type { EventContext, EventProp } from './EventTypes';
import type { HospitalEventDef } from './HospitalEventDefs';

/** A screen surface drawn on a canvas (null outside a browser). */
interface CanvasScreen {
  readonly g: CanvasRenderingContext2D;
  readonly texture: CanvasTexture;
  readonly w: number;
  readonly h: number;
}

function canvasScreen(kit: EventKit, w: number, h: number): CanvasScreen | null {
  const c = kit.canvas(w, h);
  const g = c?.getContext('2d') ?? null;
  if (!c || !g) return null;
  return { g, texture: kit.texture(c), w, h };
}

/** The stand of a hospital monitor without its screen part; returns the anchor so a screen can be added. */
function monitorStand(kit: EventKit, root: Group, x: number, y: number, rot: number): Group {
  const a = kit.anchor(root, x, y, rot);
  kit.box(a, kit.m.steel, 0.5, 0.04, 0.5, 0, 0.02, 0);
  kit.box(a, kit.m.steel, 0.04, 1.3, 0.04, 0, 0.65, 0);
  kit.box(a, kit.m.dark, 0.5, 0.4, 0.08, 0, 1.35, 0);
  return a;
}

/** TV static on a canvas. */
function drawStatic(s: CanvasScreen, t: number): void {
  const img = s.g.createImageData(s.w, s.h);
  let seed = Math.floor(t * 997) * 7919 + 17;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const v = (seed >> 16) & 0xff;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  s.g.putImageData(img, 0, 0);
  s.texture.needsUpdate = true;
}

// ---------------------------------------------------------------- HE12 Emergency room: a heart monitor beeps, then flatlines

export function heartMonitor(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = monitorStand(kit, root, 10.3, 41, Math.PI / 2);
  const screen = canvasScreen(kit, 256, 160);
  const mat = kit.own(new MeshBasicMaterial({ color: 0xffffff, map: screen?.texture ?? null }));
  const plane = kit.plane(a, mat, 0.44, 0.32, 0, 1.35, -0.045);
  plane.rotation.y = Math.PI;
  const sounds = new SoundBag();
  const BEATS = 6;
  const PERIOD = 0.85;
  const FLAT_AT = BEATS * PERIOD;

  const draw = (t: number | null): void => {
    if (!screen) return;
    const { g, w, h } = screen;
    g.fillStyle = '#020604';
    g.fillRect(0, 0, w, h);
    if (t !== null) {
      g.strokeStyle = 'rgba(60,140,90,0.35)';
      g.lineWidth = 1;
      for (let x = 0; x < w; x += 32) g.strokeRect(x, 0, 32, h);
      g.strokeStyle = '#59f08a';
      g.lineWidth = 3;
      g.beginPath();
      const base = h * 0.58;
      for (let px = 0; px < w; px++) {
        const time = t - (w - px) / 90; // the trace scrolls left
        let y = base;
        if (time > 0 && time < FLAT_AT) {
          const p = (time % PERIOD) / PERIOD;
          if (p > 0.1 && p < 0.14) y = base + 10;
          else if (p >= 0.14 && p < 0.18) y = base - 48;
          else if (p >= 0.18 && p < 0.22) y = base + 22;
          else if (p > 0.4 && p < 0.52) y = base - 9 * Math.sin(((p - 0.4) / 0.12) * Math.PI);
        }
        if (px === 0) g.moveTo(px, y);
        else g.lineTo(px, y);
      }
      g.stroke();
      g.fillStyle = t < FLAT_AT ? '#59f08a' : '#f04a3a';
      g.font = 'bold 34px monospace';
      g.fillText(t < FLAT_AT ? String(Math.max(38, 72 - Math.floor(t * 5))) : '0', 12, 40);
      g.font = '16px monospace';
      g.fillText('HR', 12, 60);
    }
    screen.texture.needsUpdate = true;
  };
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      draw(null);
    },
    play(prev, t, _at, ctx) {
      for (let k = 0; k < BEATS; k++) if (crossed(prev, t, 0.1 + k * PERIOD + 0.14 * PERIOD)) sounds.add(ctx.sound('HEV_BEEP', def.x, def.y, 0.7, 4));
      if (crossed(prev, t, FLAT_AT + 0.3)) sounds.add(ctx.sound('HEV_FLAT', def.x, def.y, 0.75, 4));
      draw(Math.min(t, FLAT_AT + 3.2));
      return t >= FLAT_AT + 3.4;
    },
  };
}

// ---------------------------------------------------------------- HE13 Operating room: the lamp swings on, the instruments fall

export function operatingLamp(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 18, 42.6, 0);
  kit.box(a, kit.m.steel, 0.15, 0.15, 0.15, 0, 3.7, 0);
  kit.box(a, kit.m.steel, 0.05, 0.05, 1.0, 0, 3.55, -0.5);
  const pivot = new Group();
  pivot.position.set(0, 3.55, -1.0);
  a.add(pivot);
  kit.box(pivot, kit.m.steel, 0.04, 0.3, 0.04, 0, -0.15, 0);
  kit.box(pivot, kit.m.white, 0.8, 0.08, 0.8, 0, -0.35, 0);
  const face = kit.box(pivot, kit.m.dark, 0.62, 0.02, 0.62, 0, -0.4, 0);
  const coneGeo = new CylinderGeometry(0.32, 1.05, 2.25, 20, 1, true);
  const cone = new Mesh(coneGeo, kit.lampCone);
  cone.position.y = -0.4 - 1.125;
  pivot.add(cone);
  // A mayo stand with instruments, beside the table.
  const stand = kit.anchor(root, 19.7, 44.6, 0.3);
  kit.box(stand, kit.m.steel, 0.4, 0.03, 0.4, 0, 0.015, 0);
  kit.box(stand, kit.m.steel, 0.03, 0.95, 0.03, 0, 0.47, 0);
  const tray = new Group();
  tray.position.set(0, 0.96, 0);
  stand.add(tray);
  kit.box(tray, kit.m.steel, 0.5, 0.02, 0.36, 0, 0, 0);
  const tools: Array<{ mesh: Mesh; home: [number, number, number]; land: [number, number, number]; spin: number; delay: number }> = [];
  const toolSpec: Array<[number, number, number, number, number]> = [
    [-0.18, -0.1, 0.45, -0.5, 0.2], [-0.08, 0.05, 0.3, 0.25, 1.1], [0.02, -0.08, 0.6, -0.15, 2.0],
    [0.12, 0.08, 0.75, 0.4, 0.6], [0.2, -0.05, 0.55, 0.55, 2.6], [-0.15, 0.1, 0.2, 0.6, 1.6],
  ];
  toolSpec.forEach(([x, z, lx, lz, r], k) => {
    const mesh = kit.box(stand, kit.m.mirror, 0.02, 0.012, 0.17, x, 0.985, z);
    tools.push({ mesh, home: [x, 0.985, z], land: [lx, 0.01, lz], spin: r, delay: k * 0.06 });
  });
  const sounds = new SoundBag();
  let lampLit = false;
  const setLit = (on: boolean): void => {
    lampLit = on;
    face.material = on ? kit.lampOn : (kit.m.dark as Material);
    cone.visible = on;
  };
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      setLit(false);
      pivot.rotation.set(0, 0, 0);
      tray.rotation.set(0, 0, 0);
      for (const tl of tools) {
        tl.mesh.position.set(...tl.home);
        tl.mesh.rotation.set(0, 0, 0);
      }
    },
    play(prev, t, _at, ctx) {
      if (crossed(prev, t, 0.1)) sounds.add(ctx.sound('HEV_HUM', def.x, def.y, 0.6, 4));
      const flicker = t < 0.7 ? Math.sin(t * 60) > 0.2 : true;
      if (flicker !== lampLit) setLit(flicker);
      const decay = Math.exp(-0.35 * t);
      pivot.rotation.x = 0.38 * Math.sin(t * 2.4) * decay;
      pivot.rotation.z = 0.22 * Math.sin(t * 1.9 + 1) * decay;
      if (crossed(prev, t, 0.6)) sounds.add(ctx.sound('HEV_CLATTER', 19.7, 44.6, 1, 4));
      tray.rotation.z = 0.45 * easeOut((t - 0.55) / 0.15);
      for (const tl of tools) {
        const k = (t - 0.6 - tl.delay) / 0.4;
        const f = easeIn(k);
        tl.mesh.position.set(lerp(tl.home[0], tl.land[0], Math.min(1, Math.max(0, k))), lerp(tl.home[1], tl.land[1], f), lerp(tl.home[2], tl.land[2], Math.min(1, Math.max(0, k))));
        tl.mesh.rotation.y = tl.spin * Math.min(1, Math.max(0, k));
      }
      return t >= 4;
    },
    after(t) {
      pivot.rotation.x = 0.04 * Math.sin(t * 2.4);
    },
    dispose() {
      coneGeo.dispose();
    },
  };
}

// ---------------------------------------------------------------- HE14 X-ray room: the viewer lights up a seven-fingered hand

export function xrayViewer(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 45.5, 49.85, Math.PI, 1.55);
  kit.box(a, kit.m.steel, 0.95, 0.65, 0.07, 0, 0, 0);
  const off = canvasScreen(kit, 192, 128);
  const on = canvasScreen(kit, 192, 128);
  const filmBones = (g: CanvasRenderingContext2D, light: boolean, fingers: number): void => {
    g.fillStyle = light ? '#d8ecf5' : '#1b2024';
    g.fillRect(0, 0, 192, 128);
    g.fillStyle = light ? '#101518' : '#14181b';
    g.fillRect(8, 6, 176, 116);
    xrayHand(g, 96, 112, light ? 'rgba(232,242,246,0.97)' : 'rgba(70,76,80,0.75)', fingers);
    g.fillStyle = light ? 'rgba(255,255,255,0.9)' : 'rgba(80,86,90,0.8)';
    g.font = '10px monospace';
    g.fillText('L', 16, 20);
  };
  if (off) filmBones(off.g, false, 5);
  if (on) filmBones(on.g, true, 7);
  const mat = kit.own(new MeshBasicMaterial({ map: off?.texture ?? null, color: 0x8a9095 }));
  const plane = kit.plane(a, mat, 0.84, 0.56, 0, 0, -0.036);
  plane.rotation.y = Math.PI;
  const sounds = new SoundBag();
  const setOn = (lit: boolean): void => {
    mat.map = (lit ? on?.texture : off?.texture) ?? null;
    mat.color.setHex(lit ? 0xffffff : 0x8a9095);
    mat.needsUpdate = true;
  };
  let lit = false;
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      lit = false;
      setOn(false);
    },
    play(prev, t, _at, ctx) {
      if (crossed(prev, t, 0)) sounds.add(ctx.sound('HEV_HUM', def.x, def.y, 0.7, 3));
      const want = t < 0.8 ? Math.sin(t * 40) > 0 : true;
      if (want !== lit) {
        lit = want;
        setOn(want);
      }
      return t >= 0.9;
    },
  };
}

/** Hand bones as an X-ray shows them: wrist, a fan of metacarpals and three phalanges per finger, with gaps. */
function xrayHand(g: CanvasRenderingContext2D, wx: number, wy: number, color: string, fingers: number): void {
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineCap = 'round';
  // forearm bones and the wrist
  g.lineWidth = 6;
  for (const dx of [-7, 7]) {
    g.beginPath();
    g.moveTo(wx + dx, wy + 10);
    g.lineTo(wx + dx * 0.8, wy - 8);
    g.stroke();
  }
  for (let k = 0; k < 4; k++) {
    g.beginPath();
    g.arc(wx - 12 + k * 8, wy - 16, 4, 0, Math.PI * 2);
    g.fill();
  }
  const spread = 1.5;
  for (let k = 0; k < fingers; k++) {
    const a = -spread / 2 + (spread * k) / (fingers - 1) - 0.1; // radians from straight up
    const thumb = k === 0;
    const lengths = thumb ? [16, 11, 9] : [22, 13, 9, 7];
    let x = wx + Math.sin(a) * 8;
    let y = wy - 20 - Math.cos(a) * 2;
    const ang = thumb ? a - 0.5 : a;
    g.lineWidth = thumb ? 4.5 : 4;
    for (const len of lengths) {
      const x2 = x + Math.sin(ang) * len;
      const y2 = y - Math.cos(ang) * len;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x2, y2);
      g.stroke();
      x = x2 + Math.sin(ang) * 3;
      y = y2 - Math.cos(ang) * 3;
      g.lineWidth *= 0.85;
    }
  }
}

// ---------------------------------------------------------------- HE15 Pharmacy: bottles fall off a shelf one by one

export function fallingBottles(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 48.4, 42, -Math.PI / 2); // the shelf on the west wall, facing east
  const spots: Array<[number, number]> = [
    [-0.5, 0.715], [-0.38, 0.715], [-0.26, 0.715], [-0.14, 0.715], [-0.02, 0.715],
    [0.02, 1.615], [0.16, 1.615], [0.3, 1.615],
  ];
  const bottles = spots.map(([u, h], k) => {
    const g = new Group();
    a.add(g);
    kit.cylinder(g, kit.amber, 0.05, 0.2, 0, 0.1, 0, 10);
    kit.cylinder(g, kit.m.white, 0.052, 0.07, 0, 0.09, 0, 10); // label
    kit.cylinder(g, kit.m.white, 0.028, 0.04, 0, 0.22, 0, 8);
    const debris = new Group();
    a.add(debris);
    const landU = u + ((k * 37) % 7) * 0.03 - 0.09;
    const landZ = -(0.55 + ((k * 13) % 5) * 0.09);
    const puddle = kit.cylinder(debris, kit.liquid, 0.18 + (k % 3) * 0.05, 0.004, landU, 0.003, landZ, 14);
    puddle.scale.z = 0.7;
    for (let s = 0; s < 3; s++) {
      const shard = kit.box(debris, kit.amber, 0.05, 0.012, 0.04, landU + (s - 1) * 0.07, 0.006, landZ + ((s * 5) % 3 - 1) * 0.05);
      shard.rotation.y = s * 1.3 + k;
    }
    return { g, u, h, landU, landZ, debris, at: 0.3 + k * 0.55 };
  });
  const sounds = new SoundBag();
  const place = (b: (typeof bottles)[number], t: number): void => {
    // slide to the edge, tip over, fall and break
    const slide = easeOut((t - b.at) / 0.15);
    const fallT = Math.max(0, t - b.at - 0.15);
    const fallTime = Math.sqrt((2 * b.h) / 9.8);
    const k = Math.min(1, fallT / fallTime);
    const broken = fallT >= fallTime;
    b.g.visible = !broken;
    b.debris.visible = broken;
    b.g.position.set(lerp(b.u, b.landU, k), b.h - 0.5 * 9.8 * Math.min(fallT, fallTime) ** 2, lerp(-0.05 - 0.13 * slide, b.landZ, k));
    b.g.rotation.x = -k * 2.2;
  };
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      for (const b of bottles) {
        b.g.visible = true;
        b.debris.visible = false;
        b.g.position.set(b.u, b.h, -0.05);
        b.g.rotation.set(0, 0, 0);
      }
    },
    play(prev, t, _at, ctx) {
      for (const b of bottles) {
        if (t < b.at) continue;
        const land = b.at + 0.15 + Math.sqrt((2 * b.h) / 9.8);
        if (crossed(prev, t, land)) sounds.add(ctx.sound('HEV_GLASS', def.x + 0.5, def.y + b.u * -1, 0.85, 4));
        place(b, t);
      }
      const last = bottles[bottles.length - 1]!;
      return t >= last.at + 1;
    },
  };
}

// ---------------------------------------------------------------- HE16 Examination room: the anatomy skeleton points at the player

export function pointingSkeleton(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 34.6, 48.6, 2.45); // the corner, facing the room
  const b = kit.bone;
  kit.box(a, kit.m.steel, 0.42, 0.03, 0.42, 0, 0.015, 0);
  kit.box(a, kit.m.steel, 0.025, 1.0, 0.025, 0, 0.5, 0.12);
  kit.box(a, b, 0.3, 0.12, 0.14, 0, 0.95, 0);
  kit.box(a, b, 0.035, 0.52, 0.035, 0, 1.25, 0.04);
  for (let k = 0; k < 5; k++) kit.box(a, b, 0.3 - k * 0.012, 0.022, 0.17, 0, 1.18 + k * 0.065, -0.01);
  kit.box(a, b, 0.42, 0.04, 0.06, 0, 1.5, 0.02);
  for (const side of [-1, 1]) {
    kit.box(a, b, 0.045, 0.45, 0.045, side * 0.1, 0.68, 0);
    kit.box(a, b, 0.04, 0.42, 0.04, side * 0.1, 0.24, 0);
    kit.box(a, b, 0.07, 0.03, 0.12, side * 0.1, 0.02, -0.03);
  }
  const neck = new Group();
  neck.position.set(0, 1.55, 0.02);
  a.add(neck);
  kit.sphere(neck, b, 0.1, 0, 0.12, 0);
  kit.box(neck, b, 0.11, 0.05, 0.09, 0, 0.03, -0.04);
  kit.box(neck, kit.black, 0.035, 0.035, 0.02, -0.035, 0.13, -0.095);
  kit.box(neck, kit.black, 0.035, 0.035, 0.02, 0.035, 0.13, -0.095);
  const arm = (side: number): { shoulder: Group; elbow: Group } => {
    const shoulder = new Group();
    shoulder.position.set(side * 0.21, 1.48, 0.02);
    a.add(shoulder);
    kit.box(shoulder, b, 0.035, 0.3, 0.035, 0, -0.15, 0);
    const elbow = new Group();
    elbow.position.y = -0.3;
    shoulder.add(elbow);
    kit.box(elbow, b, 0.03, 0.26, 0.03, 0, -0.13, 0);
    kit.box(elbow, b, 0.06, 0.1, 0.02, 0, -0.31, 0);
    return { shoulder, elbow };
  };
  const left = arm(-1);
  const right = arm(1);
  left.shoulder.rotation.z = -0.08;
  const sounds = new SoundBag();
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      right.shoulder.quaternion.identity();
      right.shoulder.rotation.z = 0.08;
      neck.rotation.set(0, 0, 0);
    },
    play(_prev, _t, at: EventObserver, ctx: EventContext) {
      pointAt(right.shoulder, at);
      // the skull turns toward the player too (yaw only, within reach of a neck)
      a.updateWorldMatrix(true, false);
      const local = a.worldToLocal(neck.position.clone().set(at.x, 1.6, worldZ(at.y)));
      neck.rotation.y = Math.max(-1.1, Math.min(1.1, Math.atan2(-(local.x - neck.position.x), -(local.z - neck.position.z))));
      sounds.add(ctx.sound('HEV_CREAK', def.x, def.y, 0.5, 3));
      return true;
    },
  };
}

// ---------------------------------------------------------------- HE17 Laundry: a machine starts by itself, a hand on its glass

export function laundryMachine(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 51.3, 65.4, Math.PI);
  const body = new Group();
  a.add(body);
  kit.box(body, kit.m.white, 0.8, 1.0, 0.8, 0, 0.5, 0);
  kit.box(body, kit.m.steel, 0.8, 0.1, 0.2, 0, 1.05, 0.3);
  kit.box(body, kit.m.dark, 0.5, 0.5, 0.02, 0, 0.5, -0.405);
  const drum = new Group();
  drum.position.set(0, 0.5, -0.41);
  body.add(drum);
  const clothes: Array<[number, number, Material]> = [
    [0.1, 0.05, kit.m.fabricStained], [-0.09, 0.08, kit.sheet], [0.02, -0.11, kit.m.fabric], [-0.1, -0.06, kit.m.curtain],
  ];
  for (const [x, y, m] of clothes) kit.box(drum, m, 0.13, 0.11, 0.01, x, y, -0.006);
  const glass = kit.plane(body, kit.m.glass, 0.46, 0.46, 0, 0.5, -0.42);
  glass.rotation.y = Math.PI;
  const handMat = kit.own(new MeshBasicMaterial({ color: 0xc9cfc4, transparent: true, opacity: 0, depthWrite: false }));
  const canvas = kit.canvas(128, 128);
  if (canvas) {
    const g = canvas.getContext('2d');
    if (g) drawHand(g, 64, 70, 70, 0.15, 'rgba(255,255,255,1)');
    handMat.alphaMap = kit.texture(canvas);
  }
  const hand = kit.plane(body, handMat, 0.3, 0.3, 0.02, 0.52, -0.415);
  hand.rotation.y = Math.PI;
  const sounds = new SoundBag();
  let spin = 0;
  let nextRumble = 0;
  const run = (t: number, dt: number, ctx: EventContext, speed: number): void => {
    spin += dt * speed;
    drum.rotation.z = spin;
    body.position.set(0.008 * Math.sin(t * 53) * Math.min(1, speed / 9), 0, 0.006 * Math.sin(t * 41));
    if (t >= nextRumble) {
      sounds.add(ctx.sound('HEV_RUMBLE', def.x, def.y, 0.55, 4));
      nextRumble = t + 2.9;
    }
  };
  return {
    def,
    root,
    solids: [{ node: body, w: 0.8, h: 1.0, d: 0.8, lift: 0.5 }],
    reset() {
      sounds.stopAll();
      spin = 0;
      nextRumble = 0;
      drum.rotation.z = 0;
      body.position.set(0, 0, 0);
      handMat.opacity = 0;
    },
    play(prev, t, _at, ctx) {
      run(t, Math.max(0, t - prev), ctx, 9 * ease(t / 1.2));
      if (crossed(prev, t, 1.6)) sounds.add(ctx.sound('HEV_SPLAT', def.x, def.y, 1, 3));
      handMat.opacity = t >= 1.6 ? 0.92 : 0;
      if (t >= 2) nextRumble = 0;
      return t >= 2;
    },
    after(t, dt, ctx) {
      if (nextRumble === 0) nextRumble = t;
      run(t, dt, ctx, 9);
    },
  };
}

// ---------------------------------------------------------------- HE18 Staff lockers: a door bangs until the player comes close

export function bangingLocker(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 30.3, 65.55, Math.PI);
  kit.box(a, kit.black, 0.56, 1.8, 0.02, 0, 0.95, -0.252);
  const door = new Group();
  door.position.set(-0.29, 0, -0.27);
  a.add(door);
  kit.box(door, kit.m.locker, 0.58, 1.86, 0.03, 0.29, 0.95, 0);
  kit.box(door, kit.m.dark, 0.36, 0.1, 0.02, 0.29, 1.65, -0.02);
  kit.box(door, kit.m.steel, 0.03, 0.14, 0.04, 0.52, 1.0, -0.03);
  const sounds = new SoundBag();
  const CYCLE = 3.0;
  const BANGS = [0, 0.38, 0.74];
  const SWING = 0.3;
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      door.rotation.y = 0;
    },
    idle(t, dt, ctx) {
      const now = t % CYCLE;
      const prev = (t - dt) % CYCLE;
      let angle = 0;
      for (const b of BANGS) {
        if ((prev < b + SWING && now >= b + SWING) || (now < prev && b + SWING <= now)) sounds.add(ctx.sound('HEV_BANG', def.x, def.y, 0.95, 4));
        if (now >= b && now < b + SWING) angle = 0.95 * Math.sin((Math.PI * (now - b)) / SWING);
      }
      door.rotation.y = angle;
    },
    play(prev, t, _at, ctx) {
      if (crossed(prev, t, 0)) sounds.add(ctx.sound('HEV_CREAK', def.x, def.y, 0.6, 3));
      door.rotation.y = lerp(door.rotation.y, 0.85, Math.min(1, t / 1.2));
      return t >= 1.2;
    },
    after() {
      door.rotation.y = 0.85;
    },
  };
}

// ---------------------------------------------------------------- HE19 / HE20: screens that show a live camera

interface LiveScreen {
  readonly mat: MeshBasicMaterial;
  readonly target: WebGLRenderTarget;
  readonly camera: PerspectiveCamera;
  readonly noise: CanvasScreen | null;
}

function liveScreen(kit: EventKit, cam: { x: number; y: number; z: number; lookX: number; lookY: number; lookZ: number; fov: number }): LiveScreen {
  const target = new WebGLRenderTarget(256, 160);
  const camera = new PerspectiveCamera(cam.fov, 256 / 160, 0.1, 40);
  camera.position.set(cam.x, cam.y, cam.z);
  camera.lookAt(cam.lookX, cam.lookY, cam.lookZ);
  camera.updateMatrixWorld(true);
  const mat = kit.own(new MeshBasicMaterial({ color: 0x050505 }));
  return { mat, target, camera, noise: canvasScreen(kit, 96, 60) };
}

function showOff(s: LiveScreen): void {
  s.mat.map = null;
  s.mat.color.setHex(0x050505);
  s.mat.needsUpdate = true;
}

function showNoise(s: LiveScreen, t: number): void {
  if (!s.noise) return;
  drawStatic(s.noise, t);
  if (s.mat.map !== s.noise.texture) {
    s.mat.map = s.noise.texture;
    s.mat.color.setHex(0xbfc8c2);
    s.mat.needsUpdate = true;
  }
}

function showFeed(s: LiveScreen, ctx: EventContext): void {
  if (!ctx.renderView(s.camera, s.target)) return;
  if (s.mat.map !== s.target.texture) {
    s.mat.map = s.target.texture;
    s.mat.color.setRGB(2.4, 3.0, 2.5); // night-vision CCTV: the dark rooms are lifted and tinted green
    s.mat.needsUpdate = true;
  }
}

/** A screen overlay with camera text ("CAM 04  REC"). */
function camLabel(kit: EventKit, text: string): MeshBasicMaterial {
  const s = canvasScreen(kit, 256, 160);
  if (s) {
    s.g.clearRect(0, 0, 256, 160);
    s.g.fillStyle = 'rgba(230,240,230,0.9)';
    s.g.font = 'bold 15px monospace';
    s.g.fillText(text, 10, 22);
    s.g.fillStyle = 'rgba(220,40,30,0.95)';
    s.g.beginPath();
    s.g.arc(200, 16, 6, 0, Math.PI * 2);
    s.g.fill();
    s.g.fillText('REC', 210, 22);
    s.g.fillStyle = 'rgba(230,240,230,0.8)';
    s.g.font = '13px monospace';
    s.g.fillText('03:17:44', 10, 150);
  }
  return kit.own(new MeshBasicMaterial({ map: s?.texture ?? null, transparent: true, opacity: 0, depthWrite: false }));
}

const FEED_INTERVAL = 0.12;
const FEED_RANGE = 13;

export function staffTv(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = kit.anchor(root, 12.2, 60, -Math.PI / 2, 1.75); // on the west wall, facing east
  kit.box(a, kit.m.dark, 0.2, 0.2, 0.1, 0, 0, 0.05);
  kit.box(a, kit.m.dark, 0.92, 0.56, 0.1, 0, 0, -0.05);
  // the camera in the south-east corner of the room, near the ceiling, looking at the west wall
  const screen = liveScreen(kit, { x: 23.6, y: 3.5, z: worldZ(54.4), lookX: 15, lookY: 0.8, lookZ: worldZ(61), fov: 70 });
  const plane = kit.plane(a, screen.mat, 0.82, 0.48, 0, 0, -0.101);
  plane.rotation.y = Math.PI;
  const label = camLabel(kit, 'CAM 04  STAFF');
  const lab = kit.plane(a, label, 0.82, 0.48, 0, 0, -0.103);
  lab.rotation.y = Math.PI;
  const sounds = new SoundBag();
  let nextFrame = 0;
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      showOff(screen);
      label.opacity = 0;
      nextFrame = 0;
    },
    play(prev, t, _at, ctx) {
      if (crossed(prev, t, 0)) sounds.add(ctx.sound('HEV_STATIC', def.x, def.y, 0.6, 3));
      if (t < 1.2) showNoise(screen, t);
      else showFeed(screen, ctx);
      label.opacity = t >= 1.2 ? 1 : 0;
      return t >= 1.3;
    },
    after(t, _dt, ctx) {
      const o = ctx.observer();
      if (t < nextFrame || Math.hypot(o.x - def.x, o.y - def.y) > FEED_RANGE) return;
      nextFrame = t + FEED_INTERVAL;
      showFeed(screen, ctx);
    },
    dispose() {
      screen.target.dispose();
    },
  };
}

/** The figure that only the security camera sees (render layer 3). */
export const CCTV_LAYER = 3;

export function securityMonitor(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const a = monitorStand(kit, root, 73, 12.8, Math.PI);
  const screen = liveScreen(kit, { x: 70.5, y: 3.4, z: worldZ(13.5), lookX: 74, lookY: 0.9, lookZ: worldZ(9.5), fov: 72 });
  screen.camera.layers.enable(CCTV_LAYER);
  const plane = kit.plane(a, screen.mat, 0.44, 0.32, 0, 1.35, -0.045);
  plane.rotation.y = Math.PI;
  const label = camLabel(kit, 'CAM 01  SEC');
  const lab = kit.plane(a, label, 0.44, 0.32, 0, 1.35, -0.047);
  lab.rotation.y = Math.PI;
  // A tall, thin figure; it exists only for the camera.
  const figure = new Group();
  root.add(figure);
  const dark = kit.own(new MeshBasicMaterial({ color: 0x060707 }));
  kit.box(figure, dark, 0.38, 0.95, 0.2, 0, 1.35, 0);
  kit.box(figure, dark, 0.2, 0.26, 0.22, 0, 1.98, 0);
  for (const side of [-1, 1]) {
    kit.box(figure, dark, 0.11, 0.98, 0.11, side * 0.12, 0.49, 0);
    kit.box(figure, dark, 0.08, 0.95, 0.08, side * 0.25, 1.2, 0);
  }
  figure.traverse((o) => {
    o.layers.set(CCTV_LAYER);
    o.castShadow = false;
  });
  const sounds = new SoundBag();
  let nextFrame = 0;
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      showOff(screen);
      label.opacity = 0;
      figure.visible = false;
      nextFrame = 0;
    },
    play(prev, t, at, ctx) {
      if (crossed(prev, t, 0)) {
        sounds.add(ctx.sound('HEV_STATIC', def.x, def.y, 0.5, 3));
        // it stands just behind the player, facing their back
        const bx = Math.min(83.4, Math.max(70.6, at.x - Math.sin(at.bearing) * 1.0));
        const by = Math.min(13.4, Math.max(0.6, at.y - Math.cos(at.bearing) * 1.0));
        figure.position.set(bx, 0, worldZ(by));
        figure.rotation.y = -at.bearing;
        figure.visible = true;
      }
      if (t < 0.8) showNoise(screen, t);
      else showFeed(screen, ctx);
      label.opacity = t >= 0.8 ? 1 : 0;
      return t >= 0.9;
    },
    after(t, _dt, ctx) {
      const o = ctx.observer();
      if (t < nextFrame || Math.hypot(o.x - def.x, o.y - def.y) > FEED_RANGE) return;
      nextFrame = t + FEED_INTERVAL;
      showFeed(screen, ctx);
    },
    dispose() {
      screen.target.dispose();
    },
  };
}

// ---------------------------------------------------------------- HE21 Reception: the bell rings by itself, the queue shows 444

export function receptionBell(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const bell = kit.anchor(root, 21.9, 3.2, 0, 1.06);
  kit.cylinder(bell, kit.m.dark, 0.06, 0.02, 0, 0.01, 0, 12);
  kit.sphere(bell, kit.m.mirror, 0.05, 0, 0.03, 0).scale.y = 0.75;
  const button = kit.cylinder(bell, kit.m.steel, 0.008, 0.03, 0, 0.085, 0, 6);
  const board = kit.anchor(root, 21.5, 13.82, Math.PI, 2.25); // north wall, facing south
  kit.box(board, kit.m.dark, 0.74, 0.32, 0.06, 0, 0, 0);
  const s = canvasScreen(kit, 256, 112);
  const mat = kit.own(new MeshBasicMaterial({ map: s?.texture ?? null, color: 0xffffff }));
  const plane = kit.plane(board, mat, 0.66, 0.26, 0, 0, -0.032);
  plane.rotation.y = Math.PI;
  const draw = (num: string | null): void => {
    if (!s) return;
    const g = s.g;
    g.fillStyle = '#080202';
    g.fillRect(0, 0, 256, 112);
    g.fillStyle = 'rgba(200,40,30,0.85)';
    g.font = 'bold 16px monospace';
    g.fillText('NOW SERVING', 10, 20);
    if (num !== null) {
      g.fillStyle = '#ff3b26';
      g.font = 'bold 70px monospace';
      g.fillText(num, 52, 96);
    }
    s.texture.needsUpdate = true;
  };
  const sounds = new SoundBag();
  const DINGS = [0, 0.45, 0.9];
  let shown = '';
  const show = (num: string | null): void => {
    const key = num ?? '';
    if (key === shown) return;
    shown = key;
    draw(num);
  };
  return {
    def,
    root,
    solids: [],
    reset() {
      sounds.stopAll();
      shown = '-';
      show('017');
      button.position.y = 0.085;
    },
    play(prev, t, _at, ctx) {
      let press = 0;
      for (const d of DINGS) {
        if (crossed(prev, t, d)) sounds.add(ctx.sound('HEV_DING', def.x, def.y, 0.9, 4));
        if (t >= d && t < d + 0.12) press = 0.012;
      }
      button.position.y = 0.085 - press;
      if (t < 1.2) show('017');
      else if (t < 1.9) show(Math.sin(t * 30) > 0 ? '888' : null);
      else show('444');
      if (crossed(prev, t, 1.9)) sounds.add(ctx.sound('HEV_BEEP', 21.5, 13.6, 0.6, 4));
      return t >= 2.0;
    },
  };
}

// ---------------------------------------------------------------- HE22 Main corridor: a gurney shoots across in front of the player

export function corridorGurney(def: HospitalEventDef, kit: EventKit): EventProp {
  const root = new Group();
  const gurney = kit.prop('gurney', 1);
  root.add(gurney);
  const from = { x: 39, y: 21.6, rot: 0 };
  const hit = { x: 39.15, y: 15.25, rot: 0 };
  const end = { x: 39.35, y: 15.45, rot: 0.4 };
  const sounds = new SoundBag();
  const set = (x: number, y: number, rot: number): void => {
    gurney.position.set(x, 0, worldZ(y));
    gurney.rotation.y = rot;
  };
  const TRAVEL = 0.75;
  return {
    def,
    root,
    solids: [{ node: gurney, w: 0.75, h: 1.0, d: 2.0, lift: 0.5 }],
    reset() {
      sounds.stopAll();
      gurney.visible = false;
      set(from.x, from.y, from.rot);
    },
    play(prev, t, _at, ctx) {
      gurney.visible = true;
      if (crossed(prev, t, 0)) sounds.add(ctx.sound('HEV_RATTLE', 39, 18, 0.8, 5));
      if (t < TRAVEL) {
        const k = easeIn(t / TRAVEL);
        set(lerp(from.x, hit.x, k), lerp(from.y, hit.y, k), 0);
      } else {
        if (crossed(prev, t, TRAVEL)) sounds.add(ctx.sound('HEV_CRASH', hit.x, hit.y, 1, 6));
        const k = easeOut((t - TRAVEL) / 0.35);
        const bounce = Math.sin(Math.min(1, (t - TRAVEL) / 0.35) * Math.PI) * 0.12;
        set(lerp(hit.x, end.x, k), lerp(hit.y, end.y, k) + bounce, lerp(hit.rot, end.rot, k));
      }
      return t >= TRAVEL + 0.4;
    },
  };
}
