import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { imageSize, parseGlb } from './glbFile';
import { AMBIENT_CHARACTERS, BASE_CLIPS, ambientCharacter, ambientCharacterUrl } from '../../src/ambient/AmbientCharacters';
import { AMBIENT_EVENTS } from '../../src/ambient/EventDatabase';

const BASE = 'public/characters/ambient';

/** Ghosts are low-poly with a palette texture; NPCs are sculpted (tools/characters/sculpt) with 3 baked maps. */
const LIMITS = {
  ghost: { bytes: 400_000, tris: [700, 1600], images: 1, texture: 1024 },
  npc: { bytes: 4_000_000, tris: [30_000, 70_000], images: 3, texture: 2048 },
} as const;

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
      const limit = LIMITS[def.kind];

      // the shared 22-bone humanoid skeleton
      expect(json.skins.length).toBeGreaterThan(0);
      for (const skin of json.skins) expect(skin.joints.length).toBe(22); // one skin per mesh, all the same bones
      const joints = json.skins[0]!.joints.map((j) => json.nodes[j]!.name);
      expect(joints.length).toBe(22);
      for (const b of ['Hips', 'Spine2', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot']) expect(joints).toContain(b);

      // clips: the four base clips plus the ones in the catalog, nothing else
      const clips = json.animations.map((a) => a.name).sort();
      expect(clips).toEqual([...BASE_CLIPS, ...def.clips].sort());

      expect(size).toBeLessThan(limit.bytes);

      // height and feet on the floor (rest pose, positions are in metres)
      let minY = Infinity;
      let maxY = -Infinity;
      let tris = 0;
      for (const mesh of json.meshes) {
        for (const prim of mesh.primitives) {
          const acc = json.accessors[prim.attributes.POSITION]!;
          minY = Math.min(minY, acc.min![1]!);
          maxY = Math.max(maxY, acc.max![1]!);
          tris += (prim.indices === undefined ? acc.count : json.accessors[prim.indices]!.count) / 3;
        }
      }
      expect(minY).toBeGreaterThan(-0.02);
      expect(minY).toBeLessThan(0.02);
      expect(Math.abs(maxY - def.heightM)).toBeLessThan(0.1);
      expect(tris).toBeGreaterThan(limit.tris[0]);
      expect(tris).toBeLessThan(limit.tris[1]);

      expect(json.images?.length).toBe(limit.images);
      for (const image of json.images!) {
        const view = json.bufferViews[image.bufferView]!;
        const { w, h } = imageSize(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
        expect(Math.max(w, h)).toBeLessThanOrEqual(limit.texture);
      }
    });
  }
});
