import { describe, expect, it } from 'vitest';
import { AREAS, areaAt, doorLinks, EXIT_POSITION, reachableAreas, SPAWN } from '../../src/world/maps/abandoned-station/StationLayout';

describe('StationLayout', () => {
  it('has the eight areas A-H', () => {
    expect(AREAS.map((a) => a.id)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  });

  it('connects every area to the entrance through walkable doors', () => {
    expect([...reachableAreas('A')].sort()).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  });

  it('has seven door links', () => {
    expect(doorLinks()).toHaveLength(7);
  });

  it('spawns in A and exits in H', () => {
    expect(areaAt(SPAWN.x, SPAWN.z)?.id).toBe('A');
    expect(areaAt(EXIT_POSITION.x, EXIT_POSITION.z)?.id).toBe('H');
  });

  it('maps each area centre back to its own area', () => {
    for (const area of AREAS) {
      const { x: cx, z: cz } = area.center;
      expect(areaAt(cx, cz)?.id).toBe(area.id);
    }
  });
});
