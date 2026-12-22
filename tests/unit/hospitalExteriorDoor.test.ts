import { describe, expect, it } from 'vitest';
import { isExteriorDoor } from '../../src/world/maps/abandoned-hospital/HospitalBlockout';
import { DOORS } from '../../src/world/maps/abandoned-hospital/HospitalLayout';

describe('MAP_002 exterior doors', () => {
  it('only the Main Entrance south door leads outside, and it is built closed', () => {
    const exterior = DOORS.filter(isExteriorDoor);
    // Main Entrance (x 40–52) south door at x 46 on the y = 0 shell: outside has no floor, so it must be solid.
    expect(exterior).toEqual([{ orient: 'h', line: 0, center: 46, width: 3 }]);
  });

  it('room-to-room and room-to-corridor doors stay open', () => {
    expect(DOORS.filter((d) => !isExteriorDoor(d)).length).toBe(DOORS.length - 1);
  });
});
