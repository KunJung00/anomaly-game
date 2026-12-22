// Procedural low-poly humanoid generator for ANOMALY GAME characters.
// Runs in a browser (needs canvas for the palette texture). Not part of the game bundle.
//
// Conventions of the produced model:
//  - 1.8 m tall, origin at the feet, facing +Z, A-pose, +X is the character's LEFT side.
//  - one shared humanoid skeleton (same bone names and rest pose for every character)
//  - rigid skinning: every part is bound 100% to one bone
//  - one palette texture (1024x1024, 8x8 swatches); UVs of each part point at one swatch
//  - separate meshes: Body, Hair, Top, Bottom, Shoes, Accessories

export const BONES = [
  // name, parent, world rest position [x, y, z]
  ['Hips', null, [0, 0.95, 0]],
  ['Spine', 'Hips', [0, 1.05, 0]],
  ['Spine1', 'Spine', [0, 1.2, 0]],
  ['Spine2', 'Spine1', [0, 1.35, 0]],
  ['Neck', 'Spine2', [0, 1.5, 0]],
  ['Head', 'Neck', [0, 1.57, 0]],
  ['LeftShoulder', 'Spine2', [0.05, 1.46, 0]],
  ['LeftArm', 'LeftShoulder', [0.19, 1.45, 0]],
  ['LeftForeArm', 'LeftArm', [0.335, 1.2, 0]],
  ['LeftHand', 'LeftForeArm', [0.465, 0.975, 0]],
  ['RightShoulder', 'Spine2', [-0.05, 1.46, 0]],
  ['RightArm', 'RightShoulder', [-0.19, 1.45, 0]],
  ['RightForeArm', 'RightArm', [-0.335, 1.2, 0]],
  ['RightHand', 'RightForeArm', [-0.465, 0.975, 0]],
  ['LeftUpLeg', 'Hips', [0.09, 0.92, 0]],
  ['LeftLeg', 'LeftUpLeg', [0.095, 0.5, 0]],
  ['LeftFoot', 'LeftLeg', [0.1, 0.08, 0]],
  ['LeftToeBase', 'LeftFoot', [0.1, 0.04, 0.14]],
  ['RightUpLeg', 'Hips', [-0.09, 0.92, 0]],
  ['RightLeg', 'RightUpLeg', [-0.095, 0.5, 0]],
  ['RightFoot', 'RightLeg', [-0.1, 0.08, 0]],
  ['RightToeBase', 'RightFoot', [-0.1, 0.04, 0.14]],
];

const GROUPS = ['Body', 'Hair', 'Top', 'Bottom', 'Shoes', 'Accessories'];
const ATLAS = 1024;
const CELLS = 8;

export function buildCharacter(THREE, BGU, spec) {
  const boneIndex = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
  const palette = []; // hex strings
  const parts = Object.fromEntries(GROUPS.map((g) => [g, []]));
  let shadeCounter = 0;

  const colorCell = (hex) => {
    let i = palette.indexOf(hex);
    if (i < 0) {
      palette.push(hex);
      i = palette.length - 1;
    }
    if (i >= CELLS * CELLS) throw new Error('palette overflow');
    return i;
  };

  // ---- geometry helpers (all in world rest coordinates) ----
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const place = (g, cx, cy, cz, rot) => {
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0] || 0, rot[1] || 0, rot[2] || 0)));
    g.translate(cx, cy, cz);
    return g;
  };
  const ctx = {
    THREE,
    V,
    /** Box centred at (cx,cy,cz), optional euler rotation [x,y,z] about its centre. */
    box: (w, h, d, cx, cy, cz, rot) => place(new THREE.BoxGeometry(w, h, d), cx, cy, cz, rot),
    /** Ellipsoid with low segment counts. */
    ball: (r, cx, cy, cz, sx = 1, sy = 1, sz = 1, ws = 8, hs = 6) => {
      const g = new THREE.SphereGeometry(r, ws, hs);
      g.scale(sx, sy, sz);
      return place(g, cx, cy, cz);
    },
    /** Upper part of an ellipsoid (a cap): thetaLen is the polar angle covered from the top (pi/2 = upper half). */
    dome: (r, cx, cy, cz, sx, sy, sz, thetaLen, ws = 10, hs = 5) => {
      const g = new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, thetaLen);
      g.scale(sx, sy, sz);
      return place(g, cx, cy, cz);
    },
    /** Tapered cylinder between two world points. */
    limb: (p0, p1, r0, r1, seg = 8) => {
      const a = V(...p0);
      const b = V(...p1);
      const len = a.distanceTo(b);
      const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1); // top radius = r1 (towards p1)
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q));
      const mid = a.clone().add(b).multiplyScalar(0.5);
      g.translate(mid.x, mid.y, mid.z);
      return g;
    },
    /** Flat strap/box between two world points with width w (across) and thickness t. */
    strap: (p0, p1, w, t) => {
      const a = V(...p0);
      const b = V(...p1);
      const dir = b.clone().sub(a);
      const len = dir.length();
      dir.normalize();
      const g = new THREE.BoxGeometry(w, len, t);
      // Orient the box's Y axis along dir, keep its thickness axis (Z) facing outward in +Z where possible.
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir);
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q));
      const mid = a.clone().add(b).multiplyScalar(0.5);
      g.translate(mid.x, mid.y, mid.z);
      return g;
    },
    /** Triangular prism-ish wedge: used for hair tips / hood. Box scaled and rotated. */
    wedge: (w, h, d, cx, cy, cz, rot) => {
      const g = new THREE.CylinderGeometry(0, 0.5, 1, 4, 1);
      g.rotateY(Math.PI / 4);
      g.scale(w, h, d);
      return place(g, cx, cy, cz, rot);
    },
  };

  /** Add geometry to a group, bound 100% to `bone`, coloured with `hex`. */
  const add = (group, geo, bone, hex) => {
    if (!(bone in boneIndex)) throw new Error(`unknown bone ${bone}`);
    if (bone === 'Head' && spec.headScale) {
      geo.translate(0, -1.57, 0);
      geo.scale(spec.headScale, spec.headScale, spec.headScale);
      geo.translate(0, 1.57, 0);
    }
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (spec.scale) g.scale(spec.scale, spec.scale, spec.scale); // e.g. a child: bake the size into the mesh and the bones
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    const n = g.attributes.position.count;
    const cell = colorCell(hex);
    const u = ((cell % CELLS) + 0.5) / CELLS;
    const v = 1 - (Math.floor(cell / CELLS) + 0.5) / CELLS;
    const uv = new Float32Array(n * 2);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      uv[i * 2] = u;
      uv[i * 2 + 1] = v;
      si[i * 4] = boneIndex[bone];
      sw[i * 4] = 1;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.computeVertexNormals(); // non-indexed -> flat shading
    if (spec.shade) {
      // Facet shading baked into vertex colours: per-face brightness variation, darker undersides.
      const nrm = g.attributes.normal;
      const col = new Float32Array(n * 3);
      for (let f = 0; f < n / 3; f++) {
        const ny = nrm.getY(f * 3);
        const seed = Math.sin((f + shadeCounter++) * 12.9898) * 43758.5453;
        const jitter = 0.9 + 0.2 * (seed - Math.floor(seed));
        const light = 0.8 + 0.2 * (ny * 0.5 + 0.5) + 0.06 * nrm.getZ(f * 3);
        const k = Math.min(1.12, Math.max(0.55, jitter * light));
        for (let v = 0; v < 3; v++) col.set([k, k, k], (f * 3 + v) * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    parts[group].push(g);
  };
  ctx.add = add;
  /** Run fn(+1) for the left side (+X) and fn(-1) for the right side. */
  ctx.sides = (fn) => {
    fn(1, 'Left');
    fn(-1, 'Right');
  };

  // ---- the shared base body (skin) ----
  const skin = spec.skin;
  const mx = (s, x) => x * s;
  // pelvis, abdomen, chest
  add('Body', ctx.box(0.32, 0.18, 0.2, 0, 0.95, 0), 'Hips', spec.underColor || skin);
  add('Body', ctx.box(0.3, 0.16, 0.19, 0, 1.12, 0), 'Spine1', spec.underColor || skin);
  add('Body', ctx.box(0.36, 0.22, 0.22, 0, 1.34, 0), 'Spine2', spec.underColor || skin);
  add('Body', ctx.limb([0, 1.47, 0], [0, 1.58, 0], 0.05, 0.045, 6), 'Neck', skin);
  // head: slightly egg shaped, with a small nose block and dark eyes on the +Z side
  add('Body', ctx.ball(0.13, 0, 1.665, 0, 0.88, 1.0, 0.95, 10, 8), 'Head', skin);
  add('Body', ctx.box(0.03, 0.04, 0.035, 0, 1.645, 0.122), 'Head', skin);
  ctx.sides((s) => add('Body', ctx.box(0.028, 0.02, 0.01, 0.045 * s, 1.675, 0.121), 'Head', spec.eye || '#1a1512'));
  // arms and hands (skin)
  ctx.sides((s, side) => {
    add('Body', ctx.limb([0.19 * s, 1.45, 0], [0.335 * s, 1.2, 0], 0.045, 0.04, 6), `${side}Arm`, skin);
    add('Body', ctx.limb([0.335 * s, 1.2, 0], [0.465 * s, 0.975, 0], 0.04, 0.032, 6), `${side}ForeArm`, skin);
    if (!spec.customHands) add('Body', ctx.box(0.06, 0.09, 0.035, 0.49 * s, 0.93, 0, [0, 0, -0.5 * s]), `${side}Hand`, skin);
    // legs
    add('Body', ctx.limb([0.09 * s, 0.92, 0], [0.095 * s, 0.5, 0], 0.075, 0.06, 6), `${side}UpLeg`, skin);
    add('Body', ctx.limb([0.095 * s, 0.5, 0], [0.1 * s, 0.1, 0], 0.055, 0.04, 6), `${side}Leg`, skin);
    add('Body', ctx.box(0.085, 0.07, 0.24, 0.1 * s, 0.035, 0.05), `${side}Foot`, spec.shoeColor || skin);
  });

  // ---- the character-specific outfit ----
  spec.outfit(ctx, mx);

  // ---- assemble the skeleton ----
  const K = spec.scale || 1;
  const bones = BONES.map(([name]) => {
    const b = new THREE.Bone();
    b.name = name;
    return b;
  });
  BONES.forEach(([name, parent, pos], i) => {
    const bone = bones[i];
    if (parent) {
      const p = BONES.find((b) => b[0] === parent);
      bone.position.set((pos[0] - p[2][0]) * K, (pos[1] - p[2][1]) * K, (pos[2] - p[2][2]) * K);
      bones[boneIndex[parent]].add(bone);
    } else {
      bone.position.set(pos[0] * K, pos[1] * K, pos[2] * K);
    }
  });
  const root = new THREE.Group();
  root.name = spec.name;
  root.add(bones[0]);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  // ---- palette texture ----
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS;
  canvas.height = ATLAS;
  const g2 = canvas.getContext('2d');
  g2.fillStyle = '#808080';
  g2.fillRect(0, 0, ATLAS, ATLAS);
  const cell = ATLAS / CELLS;
  palette.forEach((hex, i) => {
    g2.fillStyle = hex;
    g2.fillRect((i % CELLS) * cell, Math.floor(i / CELLS) * cell, cell, cell);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.name = `${spec.name}_palette`;
  // flipY=false means v=0 is the top row of the image, so convert our UVs accordingly
  const material = new THREE.MeshStandardMaterial({ map: texture, vertexColors: !!spec.shade, roughness: 0.85, metalness: 0, name: `${spec.name}_mat` });

  const meshes = [];
  for (const group of GROUPS) {
    if (parts[group].length === 0) continue;
    const merged = BGU.mergeGeometries(parts[group], false);
    const uv = merged.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); // we built v for flipY=true; texture uses flipY=false
    const mesh = new THREE.SkinnedMesh(merged, material);
    mesh.name = group;
    mesh.castShadow = true;
    root.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
    meshes.push(mesh);
  }

  const clips = buildClips(THREE, bones, spec.clips || null, K);
  return { root, skeleton, meshes, clips, palette, material };
}

// ---------------------------------------------------------------- animation

export function buildClips(THREE, bones, extraNames, K = 1) {
  const byName = Object.fromEntries(bones.map((b) => [b.name, b]));
  const rest = Object.fromEntries(bones.map((b) => [b.name, b.position.clone()]));
  const qx = (a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a);
  const qy = (a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);
  const qz = (a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
  const IN = 0.5; // arms come down from the A-pose while moving

  /** pose(phase) -> { boneName: Quaternion | undefined }, hipsY offset */
  function make(name, duration, frames, pose, loop = true) {
    const times = [];
    const data = {};
    for (let i = 0; i <= frames; i++) {
      const t = (i / frames) * duration;
      const phase = i / frames;
      times.push(t);
      const p = pose(phase);
      for (const [bn, q] of Object.entries(p.rot)) {
        (data[`${bn}.quaternion`] ||= []).push(q.x, q.y, q.z, q.w);
      }
      (data['Hips.position'] ||= []).push(rest.Hips.x + (p.hipsX || 0) * K, rest.Hips.y + (p.hipsY || 0) * K, rest.Hips.z);
    }
    const tracks = [];
    for (const [key, values] of Object.entries(data)) {
      if (key.endsWith('.position')) tracks.push(new THREE.VectorKeyframeTrack(key, times, values));
      else tracks.push(new THREE.QuaternionKeyframeTrack(key, times, values));
    }
    void loop;
    return new THREE.AnimationClip(name, duration, tracks);
  }

  const armPose = (rot, side, swingForward, bend) => {
    const s = side === 'Left' ? 1 : -1;
    rot[`${side}Arm`] = qx(-swingForward).multiply(qz(-IN * s));
    rot[`${side}ForeArm`] = qx(-bend);
  };
  const legPose = (rot, side, forward, knee, foot) => {
    rot[`${side}UpLeg`] = qx(-forward);
    rot[`${side}Leg`] = qx(knee);
    rot[`${side}Foot`] = qx(foot);
  };

  const idle = make('Idle', 3, 12, (ph) => {
    const a = Math.sin(ph * Math.PI * 2);
    const rot = {
      Spine1: qx(0.015 * a),
      Spine2: qx(0.02 * a),
      Head: qx(-0.015 * a),
    };
    armPose(rot, 'Left', 0.02 * a, 0.12);
    armPose(rot, 'Right', -0.02 * a, 0.12);
    return { rot, hipsY: 0.004 * a };
  });

  const walk = make('Walk', 1, 16, (ph) => {
    const w = ph * Math.PI * 2;
    const rot = {};
    for (const [side, off] of [['Left', 0], ['Right', Math.PI]]) {
      const swing = 0.45 * Math.sin(w + off);
      const knee = 0.12 + 0.7 * Math.max(0, Math.cos(w + off));
      legPose(rot, side, swing, knee, swing - knee * 0.8);
      armPose(rot, side, -0.35 * Math.sin(w + off), 0.2 + 0.15 * Math.max(0, -Math.sin(w + off)));
    }
    rot.Spine1 = qy(0.07 * Math.sin(w));
    rot.Spine2 = qy(0.07 * Math.sin(w));
    return { rot, hipsY: 0.018 * Math.cos(2 * w) };
  });

  const run = make('Run', 0.6, 12, (ph) => {
    const w = ph * Math.PI * 2;
    const rot = {};
    for (const [side, off] of [['Left', 0], ['Right', Math.PI]]) {
      const swing = 0.85 * Math.sin(w + off);
      const knee = 0.25 + 1.2 * Math.max(0, Math.cos(w + off));
      legPose(rot, side, swing, knee, swing - knee * 0.7);
      armPose(rot, side, -0.8 * Math.sin(w + off), 1.3);
    }
    rot.Spine = qx(0.12);
    rot.Spine1 = qx(0.05).multiply(qy(0.12 * Math.sin(w)));
    rot.Head = qx(-0.1);
    return { rot, hipsY: 0.045 * Math.cos(2 * w) - 0.03 };
  });

  // Turn: a 90 degree turn to the character's left in place (not a loop).
  const turn = make('Turn', 1, 10, (ph) => {
    const e = ph * ph * (3 - 2 * ph); // ease
    const rot = { Hips: qy((Math.PI / 2) * e) };
    const step = Math.sin(ph * Math.PI * 2);
    legPose(rot, 'Left', 0.25 * step, 0.15 + 0.3 * Math.max(0, step), -0.1);
    legPose(rot, 'Right', -0.25 * step, 0.15 + 0.3 * Math.max(0, -step), -0.1);
    armPose(rot, 'Left', -0.1 * step, 0.15);
    armPose(rot, 'Right', 0.1 * step, 0.15);
    rot.Spine1 = qy(-0.2 * e * (1 - ph)); // upper body leads slightly
    return { rot };
  }, false);
  void byName;
  if (!extraNames) return [idle, walk, run, turn];

  // ---- extra clips for ghosts and normal NPCs (only the ones named in spec.clips are exported) ----
  const sm = (x) => {
    const c = Math.min(Math.max(x, 0), 1);
    return c * c * (3 - 2 * c);
  };
  /** 0 -> 1 -> 0 over the phase, with flat top: rises until a, holds until b, falls until 1. */
  const pulse = (ph, a, b) => (ph < a ? sm(ph / a) : ph < b ? 1 : sm((1 - ph) / (1 - b)));
  const hang = (rot, fwd = 0.02, bend = 0.12) => {
    armPose(rot, 'Left', fwd, bend);
    armPose(rot, 'Right', fwd, bend);
  };
  const seat = (rot, k = 1) => {
    for (const side of ['Left', 'Right']) legPose(rot, side, 1.5 * k, 1.5 * k, -0.1 * k);
  };
  const SIT_Y = -0.43;
  const extras = {
    Disappear: () => make('Disappear', 1.2, 12, (ph) => {
      const e = sm(ph);
      const rot = { Spine: qx(0.3 * e), Spine1: qx(0.35 * e), Head: qx(0.4 * e) };
      legPose(rot, 'Left', 0.6 * e, 1.2 * e, 0);
      legPose(rot, 'Right', 0.5 * e, 1.1 * e, 0);
      hang(rot, 0.3 * e, 0.2);
      return { rot, hipsY: -0.45 * e };
    }, false),
    WalkSlow: () => make('WalkSlow', 1.8, 16, (ph) => {
      const w = ph * Math.PI * 2;
      const rot = {};
      for (const [side, off] of [['Left', 0], ['Right', Math.PI]]) {
        const swing = 0.28 * Math.sin(w + off);
        const knee = 0.1 + 0.4 * Math.max(0, Math.cos(w + off));
        legPose(rot, side, swing, knee, swing - knee * 0.8);
        armPose(rot, side, -0.08 * Math.sin(w + off), 0.1);
      }
      rot.Spine1 = qx(0.08);
      rot.Head = qx(0.18);
      return { rot, hipsY: 0.008 * Math.cos(2 * w) };
    }),
    Stand: () => make('Stand', 2, 8, (ph) => {
      const a = Math.sin(ph * Math.PI * 2);
      const rot = { Spine2: qx(0.004 * a) };
      hang(rot, 0, 0.05);
      return { rot };
    }),
    Stare: () => make('Stare', 4, 16, (ph) => {
      const e = 0.5 - 0.5 * Math.cos(ph * Math.PI * 2);
      const rot = { Head: qy(0.75 * e), Neck: qy(0.25 * e), Spine2: qy(0.12 * e) };
      hang(rot, 0, 0.05);
      return { rot };
    }),
    Sit: () => make('Sit', 3, 12, (ph) => {
      const a = Math.sin(ph * Math.PI * 2);
      const rot = { Spine1: qx(0.02 * a), Head: qx(-0.02 * a) };
      seat(rot);
      armPose(rot, 'Left', 0.55, 0.9);
      armPose(rot, 'Right', 0.55, 0.9);
      return { rot, hipsY: SIT_Y };
    }),
    SitRead: () => make('SitRead', 4, 16, (ph) => {
      const a = Math.sin(ph * Math.PI * 2);
      const rot = { Spine1: qx(0.05), Head: qx(0.28 + 0.02 * a) };
      seat(rot);
      armPose(rot, 'Left', 0.95, 1.75);
      armPose(rot, 'Right', 0.95 + 0.05 * Math.max(0, Math.sin(ph * Math.PI * 4)), 1.75);
      return { rot, hipsY: SIT_Y };
    }),
    PeekRight: () => make('PeekRight', 3, 12, (ph) => {
      const e = pulse(ph, 0.3, 0.7);
      const rot = { Spine1: qz(0.18 * e), Spine2: qz(0.1 * e), Neck: qz(0.1 * e), Head: qy(-0.35 * e) };
      hang(rot, 0.02, 0.12);
      return { rot };
    }, false),
    Crawl: () => make('Crawl', 1.4, 16, (ph) => {
      const w = ph * Math.PI * 2;
      const rot = { Hips: qx(1.25), Head: qx(-0.9) };
      for (const [side, off] of [['Left', 0], ['Right', Math.PI]]) {
        const s = Math.sin(w + off);
        // arms reach down to the floor in front, legs trail behind
        rot[side + 'Arm'] = qx(-1.25 - 0.5 * s).multiply(qz(side === 'Left' ? -0.1 : 0.1));
        rot[side + 'ForeArm'] = qx(-0.2 - 0.3 * Math.max(0, -s));
        legPose(rot, side, 0.15 * s, 0.5 + 0.4 * Math.max(0, Math.cos(w + off)), 0.2);
      }
      return { rot, hipsY: -0.52 + 0.02 * Math.cos(2 * w) };
    }),
    Fade: () => make('Fade', 4, 16, (ph) => {
      const e = 0.5 - 0.5 * Math.cos(ph * Math.PI * 2);
      const rot = { Head: qx(0.12 * e), Spine1: qx(0.03 * e) };
      hang(rot, 0.1 * e, 0.1 + 0.2 * e);
      return { rot, hipsY: -0.004 * e };
    }),
    CheckWatch: () => make('CheckWatch', 3, 12, (ph) => {
      const e = pulse(ph, 0.25, 0.7);
      const rot = { Head: qx(0.3 * e), Spine1: qx(0.03 * e) };
      armPose(rot, 'Left', 0.6 * e, 0.12 + 1.9 * e);
      armPose(rot, 'Right', 0.02, 0.12);
      return { rot };
    }),
    LookAround: () => make('LookAround', 5, 20, (ph) => {
      const w = Math.sin(ph * Math.PI * 2);
      const rot = { Head: qy(0.8 * w), Neck: qy(0.2 * w), Spine2: qy(0.15 * w), Spine1: qx(0.01) };
      hang(rot, 0.02, 0.12);
      return { rot };
    }),
    LookLeftRight: () => make('LookLeftRight', 3, 12, (ph) => {
      const w = Math.max(-1, Math.min(1, 2 * Math.sin(ph * Math.PI * 2)));
      const rot = { Head: qy(0.8 * w), Neck: qy(0.2 * w) };
      hang(rot, 0.02, 0.12);
      return { rot };
    }),
    Mop: () => make('Mop', 2, 16, (ph) => {
      const w = ph * Math.PI * 2;
      const rot = { Spine1: qx(0.3).multiply(qy(0.3 * Math.sin(w))), Spine2: qy(0.2 * Math.sin(w)), Head: qx(0.15) };
      armPose(rot, 'Left', 0.7 + 0.15 * Math.sin(2 * w), 0.5);
      armPose(rot, 'Right', 0.7 - 0.15 * Math.sin(2 * w), 0.5);
      legPose(rot, 'Left', 0.15 * Math.sin(w), 0.15, 0);
      legPose(rot, 'Right', -0.15 * Math.sin(w), 0.15, 0);
      return { rot };
    }),
    UseMachine: () => make('UseMachine', 3, 18, (ph) => {
      const w = ph * Math.PI * 2;
      const rot = { Head: qx(0.18), Spine1: qx(0.04) };
      armPose(rot, 'Left', 0.9, 1.1);
      armPose(rot, 'Right', 0.95 + 0.12 * Math.max(0, Math.sin(3 * w)), 1.0);
      return { rot };
    }),
    PhoneCall: () => make('PhoneCall', 4, 16, (ph) => {
      const a = Math.sin(ph * Math.PI * 2);
      const rot = { Head: qz(0.08).multiply(qy(0.06 * a)), Spine1: qx(0.015 * a) };
      // solved so that the palm lies against the right ear
      rot.RightArm = qx(-0.662).multiply(qy(1.343)).multiply(qz(-0.345));
      rot.RightForeArm = qx(-2.409).multiply(qy(1.4));
      armPose(rot, 'Left', 0.02, 0.12);
      return { rot };
    }),
    LookAtMap: () => make('LookAtMap', 5, 20, (ph) => {
      const w = Math.sin(ph * Math.PI * 2);
      const rot = { Head: qx(-0.12).multiply(qy(0.25 * w)), Spine1: qx(-0.02) };
      armPose(rot, 'Right', 0.5, 1.9);
      armPose(rot, 'Left', 0.02, 0.12);
      return { rot };
    }),
  };
  const out = [idle, walk, run, turn];
  for (const name of extraNames) {
    if (!extras[name]) throw new Error(`unknown clip ${name}`);
    out.push(extras[name]());
  }
  return out;
}

export function paletteColors(palette) {
  return palette.slice();
}
