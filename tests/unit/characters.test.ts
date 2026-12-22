import { describe, expect, it } from 'vitest';
import { CHARACTERS, DEFAULT_CHARACTER_ID, characterFile, isCharacterId, sanitizeCharacterId } from '../../src/player/CharacterCatalog';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { imageSize, parseGlb } from './glbFile';

describe('character catalog', () => {
  it('has unique ids and files, and the default exists', () => {
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(CHARACTERS.length);
    expect(new Set(CHARACTERS.map((c) => c.file)).size).toBe(CHARACTERS.length);
    expect(isCharacterId(DEFAULT_CHARACTER_ID)).toBe(true);
  });

  it('every catalog file exists in public/characters', () => {
    for (const c of CHARACTERS) expect(existsSync(join(process.cwd(), 'public', 'characters', c.file)), c.file).toBe(true);
  });

  it('sanitizes unknown values and maps ids to files', () => {
    expect(sanitizeCharacterId('student')).toBe('student');
    expect(sanitizeCharacterId('x')).toBe(DEFAULT_CHARACTER_ID);
    expect(sanitizeCharacterId(undefined)).toBe(DEFAULT_CHARACTER_ID);
    expect(characterFile('student')).toBe('04_the_student.glb');
    expect(characterFile('nope')).toBe(CHARACTERS[0]?.file);
  });
});

describe('character files', () => {
  for (const c of CHARACTERS) {
    it(`${c.name}: skeleton, clips, size, height, triangles, textures`, () => {
      const path = `public/characters/${c.file}`;
      expect(readFileSync(path).equals(readFileSync(`assets/characters/${c.file}`))).toBe(true);
      const { json, bin, size } = parseGlb(path);

      for (const skin of json.skins) expect(skin.joints.length).toBe(22);
      const joints = json.skins[0]!.joints.map((j) => json.nodes[j]!.name);
      for (const b of ['Hips', 'Spine2', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot']) expect(joints).toContain(b);
      expect(json.animations.map((a) => a.name).sort()).toEqual(['Idle', 'Run', 'Turn', 'Walk']);

      expect(size).toBeLessThan(5_000_000);
      let minY = Infinity;
      let maxY = -Infinity;
      let tris = 0;
      for (const prim of json.meshes.flatMap((m) => m.primitives)) {
        const acc = json.accessors[prim.attributes.POSITION]!;
        minY = Math.min(minY, acc.min![1]!);
        maxY = Math.max(maxY, acc.max![1]!);
        tris += (prim.indices === undefined ? acc.count : json.accessors[prim.indices]!.count) / 3;
      }
      expect(Math.abs(minY)).toBeLessThan(0.02);
      expect(maxY).toBeGreaterThan(1.75);
      expect(maxY).toBeLessThan(1.9);
      expect(tris).toBeGreaterThan(30_000);
      expect(tris).toBeLessThan(80_000);

      // colour and normal at 2048 (a --draft build has 1024), roughness/metalness at 1024
      const sizes = json.images!.map((image) => {
        const view = json.bufferViews[image.bufferView]!;
        return imageSize(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)).w;
      });
      expect(sizes.sort()).toEqual([1024, 2048, 2048]);
    });
  }
});
