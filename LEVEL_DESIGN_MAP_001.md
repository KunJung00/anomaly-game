# LEVEL DESIGN — MAP_001 Abandoned Underground Station

Status: **Phase 2 layout implemented; Phase 3 materials, ceilings and lighting applied (props not yet).** Source of truth in code:
`src/world/maps/abandoned-station/StationLayout.ts`. The floor plan image
`docs/floorplan_MAP_001.png` was rendered from the actual Three.js scene, with
labels drawn from the same data.

Topology follows the reference image supplied by the project owner (entrance at
the south, central main hall, ticket office to the north, waiting area to the
north-east, restroom and maintenance room to the west, long train platform on
the east, exit gate at the north end of the platform). Room sizes follow the
specification (section 5.3); deviations are listed below.

![Floor plan](docs/floorplan_MAP_001.png)

## 1. Coordinate system

Metres. +X east, +Z south (north is -Z and is the default camera direction).
Floor walking surface is y = 0 (track bed y = -1). Wall height 3.8 m, wall
thickness 0.3 m, door height 2.5 m. Walls are centred on the stated line.

## 2. Areas

| ID | Name | Bounds (x min..max, z min..max) | Size (m) | Notes |
|---|---|---|---|---|
| A | Entrance Area | -3..3, 5..10 | 6 x 5 | Spawn area |
| B | Main Hall | -6..6, -5..5 plus alcove -6..-3.5, -10..-5 | 12 x 10 (+2.5 x 5 alcove) | Central hub |
| C | Ticket Office | -3.5..3.5, -9..-5 | 7 x 4 | Service window faces the hall |
| D | Waiting Area | 6..14, -8..-2 | 8 x 6 | |
| E | Restroom | -12..-6, -10..-5 | 6 x 5 | Door opens into the hall alcove |
| F | Maintenance Room | -13..-6, -5..1 | 7 x 6 | |
| G | Train Platform | walkway 14..19.5, -12..4; tracks 19.5..23 | 5.5 x 16 walkway (9 x 16 with tracks) | Specification 9 x 16 includes the track bed |
| H | Exit Gate | 15..19, -16..-12 | 4 x 4 | |

## 3. Doors, windows and sealed openings

| ID | Wall | Position (x, z) | Width (m) | Type | Connects |
|---|---|---|---|---|---|
| D_A_B | B_south | (0, 5) | 3.0 | door | Entrance - Main Hall |
| D_B_C | B_north | (2, -5) | 1.5 | door | Main Hall - Ticket Office |
| D_B_D | B_east | (6, -3.5) | 2.0 | door | Main Hall - Waiting Area |
| D_B_F | B_west | (-6, -1) | 2.0 | door | Main Hall - Maintenance |
| D_E_B | B_west | (-6, -7.5) | 1.5 | door | Restroom - Main Hall (alcove) |
| D_D_G | G_west | (14, -5) | 2.0 | door | Waiting Area - Train Platform |
| D_G_H | G_north | (17, -12) | 2.0 | door | Train Platform - Exit Gate |
| C_service_window | B_north | (-1, -5) | 3.0 | glass window (sill 0.9, top 2.3, solid) | Hall / Ticket Office view only |
| MAIN_ENTRANCE | A_south | (0, 10) | 3.0 | sealed (closed) | Street, not usable |
| EXIT_GATE | H_north | (17, -16) | 2.5 | sealed (locked) | Level exit, not yet interactive |

Connectivity matches the specification: Entrance-Hall, Hall-Ticket Office,
Hall-Waiting, Hall-Restroom, Hall-Maintenance, Waiting-Platform, Platform-Exit.
Main corridor/opening width is 3 m (entrance) and secondary doors are 1.5-2 m.

## 4. Spawn, exit and boundaries

- Player spawn: (0, 0, 8), inside Entrance Area, facing north.
- Exit trigger position: (17, 0, -15), inside Exit Gate just before the locked gate. The exit has no interaction yet (Phase 5).
- Collision: every wall piece, floor slab, door lintel, glass pane and sealed door has a fixed Rapier cuboid collider matching its mesh. An extra invisible barrier (x = 19.5, 0.3 m thick, 3 m high) keeps players off the tracks; the yellow safety line is at x = 19.1.
- Doors are open frames (no door leaves yet).

## 5. Deviations from the specification

- Platform walkway is 5.5 m wide; with the 3.5 m track bed the platform room is 9 x 16 as specified.
- The main hall has a 2.5 m alcove so the restroom door can open into the hall space.
- Ceilings (3.8 m, 0.2 m slab) and per-area lighting were added in Phase 3.

## 6. Items still to be added

The specification (section 5.4) also requires furniture placement, anomaly target
positions and lighting positions.

- **Lighting positions:** defined in `src/world/maps/abandoned-station/StationLighting.ts` (11 point lights and 17 ceiling fixtures, with colour and flicker per area). A table here will follow once the lighting is tuned on real hardware.
- **Furniture placement:** defined in `src/world/maps/abandoned-station/StationProps.ts` (`PROP_PLACEMENTS`: 79 props with stable Target IDs such as `STATION_CLOCK_MAIN`, `STATION_BENCH_WAITING_01`). Four hall pillars at (+-3.2, -2.0) and (+-3.2, 2.5) now block the straight diagonal paths in the Main Hall; walk around them. A table of positions here will follow once the layout is approved.
- **Anomaly target positions:** not defined yet (Phase 4).

## 7. Verification (executed)

See TEST_REPORT.md-style summary in IMPLEMENTATION_PROGRESS.md (Phase 2).
Headless Chrome with the real Rapier physics:

- All 8 areas reachable from A through the door graph; every area centre maps to its own area; spawn is in A, exit position is in H.
- The player physically walked from the spawn to the centre of each of areas B-H through the doors listed above (visited-area sequences: B: AB, C: ABC, D: ABD, E: ABE, F: ABF, G: ABDG, H: ABDGH).
- Main entrance and exit gate stop the player (z 9.49 and -15.49); the service window blocks (z -4.49); the platform edge barrier stops the player at x 19.14 with no fall.
- 32 push tests (4 directions from the centre of each area for 6 s): no escape from the map and no fall below the floor.
