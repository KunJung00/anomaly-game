// Build the detailed MAP_001 people. Usage: node build.js [id ...] [--draft]   (ids: see people.js and players.js; no id = all)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import sharp from 'sharp';
import * as THREE from 'three';
import { BONES, buildClips } from '../generator.js';
import { assemble, bake, bleed, unwrap } from './atlas.js';
import { writeGlb } from './glb.js';
import { cull, gradient, simplify, surfaceNets } from './mesher.js';
import { PEOPLE as NPCS } from './people.js';
import { PLAYERS } from './players.js';
import { clamp, smooth } from './sdf.js';

const PEOPLE = { ...NPCS, ...PLAYERS };
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const draft = process.argv.includes('--draft');
const ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));

const makeSkeleton = () => {
  const bones = BONES.map(([name]) => Object.assign(new THREE.Bone(), { name }));
  BONES.forEach(([, parent, p], i) => {
    if (!parent) { bones[i].position.set(...p); return; }
    const j = BONES.findIndex((b) => b[0] === parent), q = BONES[j][2];
    bones[i].position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    bones[j].add(bones[i]);
  });
  bones[0].updateMatrixWorld(true);
  return bones;
};
/** Bone matrices (rest -> posed) for a clip at a time. */
const poseAt = (clips, name, time) => {
  const bones = makeSkeleton(), inverse = bones.map((b) => b.matrixWorld.clone().invert());
  const mixer = new THREE.AnimationMixer(bones[0]);
  const clip = clips.find((c) => c.name === name).clone();
  clip.tracks.forEach((t) => { if (t.name.startsWith('Hips.')) t.name = t.name.replace('Hips.', '.'); });
  mixer.clipAction(clip).play(); mixer.setTime(time);
  bones[0].updateMatrixWorld(true);
  return Object.fromEntries(bones.map((b, i) => [b.name, b.matrixWorld.clone().multiply(inverse[i])]));
};

const normalize4 = (w) => {
  const top = w.filter(([, k]) => k > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = top.reduce((s, [, k]) => s + k, 0);
  const q = top.map(([, k]) => Math.round((k / sum) * 255));
  q[0] += 255 - q.reduce((a, b) => a + b, 0);
  const j = top.map(([n]) => BONES.findIndex((b) => b[0] === n));
  while (q.length < 4) { q.push(0); j.push(0); }
  return [j, q];
};

/** Everything about a person that is code: the same in every thread. */
function plan(id) {
  const clips = buildClips(THREE, makeSkeleton(), PEOPLE[id].clips);
  const P = { ...PEOPLE[id], ...PEOPLE[id].make({ THREE, poseAt: (n, t) => poseAt(clips, n, t) }) };
  return { P, clips, layers: P.layers };
}

async function meshLayer(id, L) {
  if (L.mesh) return { mesh: L.mesh, normals: L.normals };
  let m = surfaceNets(L.f, L.bounds, L.h * (draft ? 1.6 : 1));
  if (L.hidden) m = cull(m, L.hidden);
  m = await simplify(m, L.tris);
  const { pos, idx } = m;
  if (!pos.length) throw new Error(`${id}: layer ${L.name} is empty`);
  // consistent winding
  let s = 0;
  for (let i = 0; i < Math.min(idx.length, 3000); i += 3) {
    const v = [0, 1, 2].map((e) => new THREE.Vector3(...pos.subarray(idx[i + e] * 3, idx[i + e] * 3 + 3)));
    const c = v[0].clone().add(v[1]).add(v[2]).divideScalar(3);
    s += v[1].sub(v[0]).cross(v[2].sub(v[0])).dot(new THREE.Vector3(...gradient(L.f, c.x, c.y, c.z)));
  }
  if (s < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  const normals = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) normals.set(gradient(L.f, pos[i], pos[i + 1], pos[i + 2], 0.0015), i);
  return { mesh: m, normals };
}

/** Colour, detail normal and soft contact shadows of one point of the surface. */
function shader(layers) {
  const solids = layers.filter((l) => l.f);
  const scene = (x, y, z, r) => {
    let d = r;
    for (const { f, bounds: [a, b] } of solids) {
      if (x < a[0] - r || y < a[1] - r || z < a[2] - r || x > b[0] + r || y > b[1] + r || z > b[2] + r) continue;
      d = Math.min(d, f(x, y, z));
    }
    return d;
  };
  return (L, x, y, z, n, out, g) => {
    if (!L.f) { L.color(g(L.attr, 0), g(L.attr, 1), g(L.attr, 2), n, out); return; }
    const d = clamp(L.f(x, y, z), -0.004, 0.004);
    x -= n[0] * d; y -= n[1] * d; z -= n[2] * d;
    L.color(x, y, z, n, out);
    const m = L.bump ? gradient((a, b, c) => L.f(a, b, c) - L.bump(a, b, c), x, y, z, 0.0008) : gradient(L.f, x, y, z, 0.0008);
    out.n = m[0] * n[0] + m[1] * n[1] + m[2] * n[2] > 0.1 ? m : n;
    let ao = 1;
    for (const [r, k] of [[0.006, 0.4], [0.02, 0.35], [0.055, 0.3]]) ao -= k * (1 - clamp(scene(x + n[0] * r, y + n[1] * r, z + n[2] * r, r) / r));
    ao = 0.3 + 0.7 * smooth(-0.15, 1, ao);
    for (let a = 0; a < 3; a++) out.c[a] *= ao;
  };
}

// ---- threads: each one makes the same plan and works on a share of the layers and charts ----
const THREADS = Math.max(1, Math.min(8, cpus().length - 3));

async function work({ id, size, buffers, next }) {
  const { layers } = plan(id), counter = new Int32Array(next);
  for (let i; (i = Atomics.add(counter, 0, 1)) < layers.length;) parentPort.postMessage({ i, ...(await meshLayer(id, layers[i])) });
  parentPort.once('message', ({ meshes, charts }) => {
    const normals = new Map();
    layers.forEach((L, i) => { L.mesh = meshes[i].mesh; normals.set(L, meshes[i].normals); });
    const shade = shader(layers), maps = Object.fromEntries(Object.entries(buffers).map(([k, b]) => [k, new Uint8Array(b)]));
    for (let i; (i = Atomics.add(counter, 1, 1)) < charts.length;) bake({ size, charts: [{ ...charts[i], L: layers[charts[i].layer] }] }, normals, shade, maps);
    parentPort.postMessage('done');
  });
}

async function build(id) {
  const t0 = Date.now();
  const { P, clips: clips0, layers } = plan(id);
  const size = draft ? 1024 : 2048;
  const buffers = { color: 3, normal: 3, orm: 3, done: 1 };
  for (const k of Object.keys(buffers)) buffers[k] = new SharedArrayBuffer(size * size * buffers[k]);
  const next = new SharedArrayBuffer(8), results = [];
  const threads = Array.from({ length: THREADS }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { id, size, buffers, next }, argv: process.argv.slice(2) }));
  const failed = new Promise((_, no) => threads.forEach((t) => t.on('error', no)));
  await Promise.race([failed, new Promise((ok) => threads.forEach((t) => t.on('message', (m) => { if (m === 'done') return; results[m.i] = m; if (Object.keys(results).length === layers.length) ok(); })))]);
  const normals = new Map();
  layers.forEach((L, i) => { L.mesh = results[i].mesh; normals.set(L, results[i].normals); });
  const atlas = unwrap(layers, size);
  const charts = atlas.charts.map(({ L, ...c }) => ({ ...c, layer: layers.indexOf(L) }));
  // big charts first, so no thread is left with one at the end
  const order = [...charts].sort((a, b) => b.c.tris.length - a.c.tris.length);
  await Promise.race([failed, Promise.all(threads.map((t) => new Promise((ok) => { t.on('message', (m) => m === 'done' && ok()); t.postMessage({ meshes: results, charts: order }); })))]);
  await Promise.all(threads.map((t) => t.terminate()));
  const maps = Object.fromEntries(Object.entries(buffers).map(([k, b]) => [k, Buffer.from(new Uint8Array(b))]));
  bleed(maps, size);
  const image = (buf, q, s = size) => sharp(buf, { raw: { width: size, height: size, channels: 3 } }).resize(s, s).webp({ quality: q, smartSubsample: true }).toBuffer();
  const images = await Promise.all([image(maps.color, 86), image(maps.normal, 84), image(maps.orm, 75, size / 2)]);

  const skinOf = (from) => {
    const joints = [], weights = [];
    for (const [L, i] of from) { const [j, w] = normalize4(L.skin(L.mesh.pos[i * 3], L.mesh.pos[i * 3 + 1], L.mesh.pos[i * 3 + 2])); joints.push(...j); weights.push(...w); }
    return { joints, weights };
  };
  const meshes = [];
  const parts = (want) => { const a = assemble({ ...atlas, charts: atlas.charts.filter((c) => want(c.L)) }, normals); return { ...a, ...skinOf(a.from), material: 0 }; };
  const main = parts((l) => !l.morph);
  const primitives = [main];
  if (P.ribbons) {
    const pos = [], nor = [], color = [], idx = [], joints = [], weights = [];
    const project = (f, p, max = 0.05) => { const q = [...p]; for (let k = 0; k < 4; k++) { const d = clamp(f(...q), -max, max), n = gradient(f, ...q, 0.002); for (let a = 0; a < 3; a++) q[a] -= n[a] * d * 0.9; } return q; };
    project.normal = (f, p) => ({ n: gradient(f, ...p, 0.003) });
    const hairSkin = P.layers.find((l) => l.name === 'hair').skin;
    for (const { pts, w, c } of P.ribbons(project)) {
      const base = pos.length / 3;
      pts.forEach(({ p, n }, i) => {
        const q = pts[Math.min(i + 1, pts.length - 1)].p, o = pts[Math.max(i - 1, 0)].p;
        const side = new THREE.Vector3(q[0] - o[0], q[1] - o[1], q[2] - o[2]).cross(new THREE.Vector3(...n)).normalize().multiplyScalar(w * (1 - i / (pts.length - 1)) ** 0.6);
        for (const s of [1, -1]) {
          pos.push(p[0] + side.x * s, p[1] + side.y * s, p[2] + side.z * s); nor.push(...n);
          const k = (v) => Math.round(255 * clamp(v) ** 2.2);
          color.push(k(c[0]), k(c[1]), k(c[2]), 255); const [j, w4] = normalize4(hairSkin(...p)); joints.push(...j); weights.push(...w4);
        }
        if (i) { const a = base + i * 2; idx.push(a - 2, a, a - 1, a - 1, a, a + 1); }
      });
    }
    primitives.push({ pos, nor, color, idx, joints, weights, material: 1 });
  }
  const K = P.scale || 1;
  if (P.pose) { // a figure that never moves: bake the pose, drop the skeleton
    const m = poseAt(clips0, ...P.pose), v = new THREE.Vector3(), all = BONES.map((b) => m[b[0]]);
    for (const p of primitives) {
      const pos = [], nor = [];
      for (let i = 0; i < p.pos.length / 3; i++) for (const [src, dst, w] of [[p.pos, pos, 1], [p.nor, nor, 0]]) {
        const s = new THREE.Vector3();
        for (let k = 0; k < 4; k++) { v.fromArray(src, i * 3); const M = all[p.joints[i * 4 + k]]; s.addScaledVector(w ? v.applyMatrix4(M) : v.transformDirection(M), p.weights[i * 4 + k] / 255); }
        if (w) s.multiplyScalar(K); else s.normalize();
        dst.push(s.x, s.y, s.z);
      }
      p.pos = pos; p.nor = nor; delete p.joints; delete p.weights;
    }
  }
  meshes.push({ name: 'Body', primitives });
  if (layers.some((l) => l.morph)) {
    const p = parts((l) => l.morph), pos = [], nor = [];
    p.from.forEach(([L, i], k) => { for (let a = 0; a < 3; a++) { const q = L.morph.pos[i * 3 + a], m = L.morph.nor[i * 3 + a]; pos.push(p.pos[k * 3 + a] - q); nor.push(p.nor[k * 3 + a] - m); p.pos[k * 3 + a] = q; p.nor[k * 3 + a] = m; } });
    meshes.push({ name: 'Prop', primitives: [{ ...p, morph: { pos, nor } }], morph: true });
    for (const c of clips0) c.tracks.push({ name: 'Prop.weights', times: [0, c.duration], values: Array(2).fill(P.morphClips.includes(c.name) ? 1 : 0) });
  }
  const materials = [
    { name: 'person', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 } }, normalTexture: { index: 1 } },
    { name: 'hair', doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.74 } },
  ].slice(0, P.ribbons ? 2 : 1);
  const bones = makeSkeleton(), children = (i) => BONES.flatMap(([, p], k) => (p === BONES[i][0] ? [k] : []));
  const nodes = P.pose ? [] : bones.map((b, i) => ({ name: b.name, translation: b.position.toArray(), ...(children(i).length ? { children: children(i) } : {}) }));
  const skin = P.pose ? null : { joints: BONES.map((_, i) => i), inverse: bones.flatMap((b) => b.matrixWorld.clone().invert().toArray()) };
  const glb = writeGlb({ name: P.name, nodes, skin, meshes, images, materials, clips: P.pose ? null : clips0 });
  for (const out of P.out) { mkdirSync(dirname(join(ROOT, out)), { recursive: true }); writeFileSync(join(ROOT, out), glb); }
  const tri = meshes.flatMap((m) => m.primitives).reduce((s, p) => s + p.idx.length / 3, 0);
  console.log(`${id} ${P.name}: ${tri} triangles, ${(glb.length / 1024) | 0} KB, ${atlas.scale | 0} px/m, ${atlas.charts.length} charts, ${((Date.now() - t0) / 1000) | 0} s`);
  console.log('   ' + layers.map((l) => `${l.name} ${l.mesh.idx.length / 3}`).join(', '));
}
if (isMainThread) for (const id of ids.length ? ids : Object.keys(PEOPLE)) await build(id);
else await work(workerData);
