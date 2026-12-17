import { describe, expect, it } from 'vitest';
import { PROP_PLACEMENTS } from '../../src/world/maps/abandoned-station/StationProps';
import { areaAt } from '../../src/world/maps/abandoned-station/StationLayout';
import { PROP_TYPES } from '../../src/world/props/PropTypes';

describe('PROP_PLACEMENTS', () => {
  it('has unique, well-formed Target IDs', () => {
    const ids = PROP_PLACEMENTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^STATION_[A-Z0-9_]+$/);
    }
  });

  it('keeps the specification IDs', () => {
    const ids = new Set(PROP_PLACEMENTS.map((p) => p.id));
    expect(ids.has('STATION_CLOCK_MAIN')).toBe(true);
    expect(ids.has('STATION_BENCH_WAITING_01')).toBe(true);
  });

  it('places every prop inside its declared area (track bed excepted)', () => {
    for (const p of PROP_PLACEMENTS) {
      if (p.id === 'STATION_TRACK_PLATFORM_01') continue;
      expect(areaAt(p.x, p.z)?.id, p.id).toBe(p.area);
    }
  });

  it('supplies content for every face of every prop', () => {
    for (const p of PROP_PLACEMENTS) {
      expect(p.content?.length ?? 0, p.id).toBeGreaterThanOrEqual(PROP_TYPES[p.type].faces?.length ?? 0);
    }
  });

  it('builds geometry for every prop type', () => {
    for (const [name, type] of Object.entries(PROP_TYPES)) {
      const g = type.build();
      expect(g.attributes.position?.count, name).toBeGreaterThan(0);
      expect(g.attributes.color, name).toBeDefined();
      expect(g.index, name).not.toBeNull();
    }
  });
});
