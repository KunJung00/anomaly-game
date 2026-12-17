import { describe, expect, it } from 'vitest';
import { CHARACTERS, DEFAULT_CHARACTER_ID, characterFile, isCharacterId, sanitizeCharacterId } from '../../src/player/CharacterCatalog';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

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
