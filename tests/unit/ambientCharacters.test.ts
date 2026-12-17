import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { AMBIENT_CHARACTERS, BASE_CLIPS, ambientCharacter, ambientCharacterUrl } from '../../src/ambient/AmbientCharacters';
import { AMBIENT_EVENTS } from '../../src/ambient/EventDatabase';

interface Gltf {
  nodes: Array<{ name?: string; scale?: number[] }>;
  skins: Array<{ joints: number[] }>;
  animations: Array<{ name: string }>;
  meshes: Array<{ name?: string; primitives: Array<{ attributes: { POSITION: number } }> }>;
  accessors: Array<{ count: number; min?: number[]; max?: number[] }>;
  images?: Array<{ bufferView: number }>;
  bufferViews: Array<{ byteOffset?: number; byteLength: number }>;
}

/** Read the JSON chunk and the binary chunk of a GLB (binary glTF) file. */
function parseGlb(path: string): { json: Gltf; bin: Buffer; size: number } {
  const buf = readFileSync(path);
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen)) as Gltf;
  const binStart = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binStart);
  return { json, bin: buf.subarray(binStart + 8, binStart + 8 + binLen), size: buf.length };
}

const BASE = 'public/characters/ambient';

describe('ambient character catalog', () => {
  it('has 6 ghosts and 6 NPCs with unique ids and files', () => {
    expect(AMBIENT_CHARACTERS.filter((c) => c.kind === 'ghost').length).toBe(6);
    expect(AMBIENT_CHARACTERS.filter((c) => c.kind === 'npc').length).toBe(6);
    expect(new Set(AMBIENT_CHARACTERS.map((c) => c.id)).size).toBe(12);
    expect(new Set(AMBIENT_CHARACTERS.map((c) => c.file)).size).toBe(12);
    for (const c of AMBIENT_CHARACTERS) expect(c.id).toMatch(c.kind === 'ghost' ? /^GHOST-0[1-6]$/ : /^NPC-0[1-6]$/);
  });

  it('covers every character used by the event database', () => {
    for (const e of AMBIENT_EVENTS) if (e.characterId) expect(ambientCharacter(e.characterId)).toBeDefined();
    const used = new Set(AMBIENT_EVENTS.map((e) => e.characterId));
    for (const c of AMBIENT_CHARACTERS) expect(used.has(c.id)).toBe(true);
  });

  it('builds the file url and rejects unknown ids', () => {
    expect(ambientCharacterUrl('/', 'GHOST-01')).toBe('/characters/ambient/ghost_01_faceless.glb');
    expect(() => ambientCharacterUrl('/', 'GHOST-09')).toThrow();
  });

  it('ships exactly the catalog files (and the source copies match)', () => {
    expect(readdirSync(BASE).filter((f) => f.endsWith('.glb')).sort()).toEqual(AMBIENT_CHARACTERS.map((c) => `${c.file}.glb`).sort());
    for (const c of AMBIENT_CHARACTERS) {
      expect(readFileSync(`${BASE}/${c.file}.glb`).equals(readFileSync(`assets/characters/${c.file}.glb`))).toBe(true);
    }
  });
});

describe('ambient character files', () => {
  for (const def of AMBIENT_CHARACTERS) {
    it(`${def.id} ${def.name}: skeleton, clips, size, height, triangles, texture`, () => {
      const path = `${BASE}/${def.file}.glb`;
      expect(existsSync(path)).toBe(true);
      const { json, bin, size } = parseGlb(path);

      // the shared 22-bone humanoid skeleton
      expect(json.skins.length).toBeGreaterThan(0);
      for (const skin of json.skins) expect(skin.joints.length).toBe(22); // one skin per mesh, all the same bones
      const joints = json.skins[0]!.joints.map((j) => json.nodes[j]!.name);
      expect(joints.length).toBe(22);
      for (const b of ['Hips', 'Spine2', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot']) expect(joints).toContain(b);

      // clips: the four base clips plus the ones in the catalog, nothing else
      const clips = json.animations.map((a) => a.name).sort();
      expect(clips).toEqual([...BASE_CLIPS, ...def.clips].sort());

      // file size (design: about 100-300 KB)
      expect(size).toBeLessThan(400_000);

      // height and feet on the floor (rest pose, positions are in metres)
      let minY = Infinity;
      let maxY = -Infinity;
      let tris = 0;
      for (const mesh of json.meshes) {
        for (const prim of mesh.primitives) {
          const acc = json.accessors[prim.attributes.POSITION]!;
          minY = Math.min(minY, acc.min![1]!);
          maxY = Math.max(maxY, acc.max![1]!);
          tris += acc.count / 3;
        }
      }
      expect(minY).toBeGreaterThan(-0.02);
      expect(minY).toBeLessThan(0.02);
      expect(Math.abs(maxY - def.heightM)).toBeLessThan(0.1);
      expect(tris).toBeGreaterThan(700);
      expect(tris).toBeLessThan(1600);

      // one palette texture, 1K at most
      expect(json.images?.length).toBe(1);
      const view = json.bufferViews[json.images![0]!.bufferView]!;
      const png = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
      expect(png.readUInt32BE(16)).toBeLessThanOrEqual(1024);
      expect(png.readUInt32BE(20)).toBeLessThanOrEqual(1024);
    });
  }
});
