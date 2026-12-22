// Minimal GLB writer: one mesh (textured body + optional extra parts), one skin, clips.
export function writeGlb({ name, nodes, skin, meshes, images, materials, clips }) {
  const views = [], accessors = [], chunks = [];
  let offset = 0;
  const view = (buf, target) => {
    const pad = (4 - (buf.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) });
    chunks.push(buf, Buffer.alloc(pad)); offset += buf.length + pad;
    return views.length - 1;
  };
  const TYPES = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4' };
  const add = (arr, size, { target, normalized, range } = {}) => {
    const ct = arr instanceof Float32Array ? 5126 : arr instanceof Uint16Array ? 5123 : arr instanceof Uint8Array ? 5121 : 5125;
    const a = { bufferView: view(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), target), componentType: ct, count: arr.length / size, type: TYPES[size] };
    if (normalized) a.normalized = true;
    if (range) {
      a.min = Array(size).fill(Infinity); a.max = Array(size).fill(-Infinity);
      for (let i = 0; i < arr.length; i++) { const k = i % size; a.min[k] = Math.min(a.min[k], arr[i]); a.max[k] = Math.max(a.max[k], arr[i]); }
    }
    accessors.push(a);
    return accessors.length - 1;
  };
  const json = { asset: { version: '2.0', generator: 'anomaly-game npc sculptor' }, scene: 0, extensionsUsed: ['EXT_texture_webp'], extensionsRequired: ['EXT_texture_webp'], materials };
  const all = nodes.map((n) => ({ ...n }));
  json.images = images.map((b) => ({ bufferView: view(b), mimeType: 'image/webp' }));
  json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
  json.textures = images.map((_, i) => ({ sampler: 0, extensions: { EXT_texture_webp: { source: i } } }));
  if (skin) json.skins = [{ joints: skin.joints, skeleton: skin.joints[0], inverseBindMatrices: add(new Float32Array(skin.inverse), 16) }];
  const meshNode = {};
  json.meshes = meshes.map((m) => {
    const primitives = m.primitives.map((p) => {
      const at = { POSITION: add(new Float32Array(p.pos), 3, { target: 34962, range: true }), NORMAL: add(new Float32Array(p.nor), 3, { target: 34962 }) };
      if (p.uv) at.TEXCOORD_0 = add(new Float32Array(p.uv), 2, { target: 34962 });
      if (p.color) at.COLOR_0 = add(new Uint8Array(p.color), 4, { target: 34962, normalized: true });
      if (p.joints) { at.JOINTS_0 = add(new Uint8Array(p.joints), 4, { target: 34962 }); at.WEIGHTS_0 = add(new Uint8Array(p.weights), 4, { target: 34962, normalized: true }); }
      const big = p.pos.length / 3 > 65535;
      const prim = { attributes: at, indices: add(big ? new Uint32Array(p.idx) : new Uint16Array(p.idx), 1, { target: 34963 }), material: p.material };
      if (p.morph) prim.targets = [{ POSITION: add(new Float32Array(p.morph.pos), 3, { target: 34962, range: true }), NORMAL: add(new Float32Array(p.morph.nor), 3, { target: 34962 }) }];
      return prim;
    });
    return { name: m.name, primitives, ...(m.morph ? { weights: [0] } : {}) };
  });
  meshes.forEach((m, i) => { meshNode[m.name] = all.length; all.push({ name: m.name, mesh: i, ...(skin ? { skin: 0 } : {}) }); });
  json.nodes = all;
  json.scenes = [{ name, nodes: [...(skin ? [skin.joints[0]] : []), ...Object.values(meshNode)] }];
  if (clips?.length) {
    const byName = Object.fromEntries(all.map((n, i) => [n.name, i]));
    const cache = new Map();
    const times = (t) => { const k = [...t].join(); if (!cache.has(k)) cache.set(k, add(new Float32Array(t), 1, { range: true })); return cache.get(k); };
    json.animations = clips.map((c) => {
      const channels = [], samplers = [];
      for (const t of c.tracks) {
        const [node, path] = t.name.split('.');
        const kind = { quaternion: 'rotation', position: 'translation', weights: 'weights' }[path];
        samplers.push({ input: times(t.times), output: add(new Float32Array(t.values), kind === 'rotation' ? 4 : kind === 'weights' ? 1 : 3), interpolation: 'LINEAR' });
        channels.push({ sampler: samplers.length - 1, target: { node: byName[node], path: kind } });
      }
      return { name: c.name, channels, samplers };
    });
  }
  json.bufferViews = views; json.accessors = accessors; json.buffers = [{ byteLength: offset }];
  let head = Buffer.from(JSON.stringify(json));
  head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks), h = Buffer.alloc(20), b = Buffer.alloc(8);
  h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + head.length + bin.length, 8); h.writeUInt32LE(head.length, 12); h.write('JSON', 16);
  b.writeUInt32LE(bin.length, 0); b.write('BIN\0', 4);
  return Buffer.concat([h, head, b, bin]);
}
