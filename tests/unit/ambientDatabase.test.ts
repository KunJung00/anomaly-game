import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { AMBIENT_EVENTS, getAmbientEvent } from '../../src/ambient/EventDatabase';

describe('ambient event database', () => {
  it('has 8 ghost, 12 NPC and 8 atmosphere events with unique ids', () => {
    expect(AMBIENT_EVENTS.length).toBe(28);
    expect(new Set(AMBIENT_EVENTS.map((e) => e.eventId)).size).toBe(28);
    const count = (t: string) => AMBIENT_EVENTS.filter((e) => e.eventType === t).length;
    expect(count('ghost')).toBe(8);
    expect(count('normal_npc')).toBe(12);
    expect(count('atmosphere')).toBe(8);
  });

  it('never marks an event as an anomaly and never uses area H', () => {
    for (const e of AMBIENT_EVENTS) {
      expect(e.isAnomaly).toBe(false);
      expect(e.areas).not.toContain('H');
      expect(e.areas).toMatch(/^[A-G]+$/);
    }
  });

  it('has sane numbers and matching id prefixes', () => {
    const prefix = { ghost: 'GE-', normal_npc: 'NE-', atmosphere: 'AE-' } as const;
    for (const e of AMBIENT_EVENTS) {
      expect(e.eventId.startsWith(prefix[e.eventType])).toBe(true);
      expect(e.durationMs).toBeGreaterThan(0);
      expect(e.cooldownMs).toBeGreaterThanOrEqual(e.durationMs);
      expect(e.spawnWeight).toBeGreaterThan(0);
      expect(e.maxPerRound).toBeGreaterThanOrEqual(1);
      expect(e.multiplayerSupported).toBe(true);
      expect(e.enabled).toBe(true);
      // Atmosphere has no character; ghosts and NPCs have the right kind.
      if (e.eventType === 'atmosphere') expect(e.characterId).toBeNull();
      if (e.eventType === 'ghost') expect(e.characterId).toMatch(/^GHOST-0[1-6]$/);
      if (e.eventType === 'normal_npc') expect(e.characterId).toMatch(/^NPC-0[1-6]$/);
      if (e.requires) expect(getAmbientEvent(e.requires.eventId)).toBeDefined();
    }
  });

  it('keeps ambient code away from anomaly, round and scoring modules', () => {
    const dir = 'src/ambient';
    for (const f of readdirSync(dir)) {
      const src = readFileSync(`${dir}/${f}`, 'utf8');
      const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
      for (const i of imports) {
        expect(i).not.toMatch(/anomal|RoundManager|GameController|PropRegistry|score/i);
      }
      expect(src).not.toMatch(/submitDecision/);
    }
  });
});
