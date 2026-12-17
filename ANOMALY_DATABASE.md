# ANOMALY DATABASE — MAP_001 Abandoned Underground Station

Source of truth: `src/anomalies/AnomalyDatabase.ts` (this file is generated from it). Behaviours: `AnomalyBehavior.ts`, sounds: `AnomalySounds.ts`.
Static validation: `AnomalyValidator.ts`; tests in `tests/unit/`.

**Status:** all 24 anomalies are implemented and can occur in the game. Each was applied, verified and restored on the real scene (visual changes checked by screenshot, sounds only checked as "cue started/stopped" because audio cannot be heard in the test environment).

## Conventions

- Difficulty dimensions V (visibility), S (subtlety), T (detection time), M (memory load), A (ambiguity) are scored 0-5, **higher = harder to notice**. D = 20 × (0.25V + 0.20S + 0.15T + 0.20M + 0.20A).
- Difficulty label bands are an **assumption** (not in the specification): <20 Very Easy, <40 Easy, <60 Medium, <80 Hard, else Expert.
- Scores and spawn weights are **initial estimates**, not playtested (screenshots showed some are probably mis-rated: for example AN006 and AN023 are very visible). Spawn weight is independent of difficulty.
- `duration` is not used by the game: anomalies last until the round ends.

## Summary

| ID | Name | Type | Area | Target | V S T M A | D | Label | Weight | Min stage | Enabled |
|---|---|---|---|---|---|---|---|---|---|---|
| AN001 | Turnstile Opens Automatically | event | A | `STATION_TURNSTILE_ENTRANCE_01` | 1 1 1 1 1 | 20 | Easy | 10 | 1 | yes |
| AN002 | Incorrect Station Name | information | A | `STATION_SIGN_ENTRANCE_01` | 2 3 2 3 2 | 48 | Medium | 10 | 1 | yes |
| AN003 | Security Camera Changes Its Orientation | event | A | `STATION_CAMERA_ENTRANCE_01` | 3 3 3 4 3 | 64 | Hard | 8 | 2 | yes |
| AN004 | Incorrect Wall Clock Time | temporal | B | `STATION_CLOCK_MAIN` | 1 2 2 2 1 | 31 | Easy | 10 | 1 | yes |
| AN005 | Ticket Machine Displays an Incorrect Image | visual | B | `STATION_TICKET_MACHINE_01` | 2 2 2 3 2 | 44 | Medium | 10 | 1 | yes |
| AN006 | Floor Pattern Changes | spatial | B | `STATION_FLOOR_HALL_MAIN` | 1 1 1 2 1 | 24 | Easy | 5 | 3 | yes |
| AN007 | Ticket Printer Disappears | object | C | `STATION_TICKET_PRINTER_01` | 2 3 3 3 2 | 51 | Medium | 10 | 1 | yes |
| AN008 | Knocking Sound at Service Window | audio | C | `STATION_COUNTER_OFFICE_01` | 2 2 2 2 3 | 44 | Medium | 8 | 2 | yes |
| AN009 | Incorrect Ticket Price Information | information | C | `STATION_PRICE_BOARD_01` | 2 4 3 4 3 | 63 | Hard | 8 | 2 | yes |
| AN010 | Missing Bench | object | D | `STATION_BENCH_WAITING_03` | 1 2 2 3 1 | 35 | Easy | 10 | 1 | yes |
| AN011 | Poster Image Changes | visual | D | `STATION_POSTER_WAITING_02` | 2 3 3 4 2 | 55 | Medium | 10 | 1 | yes |
| AN012 | Display Screen Shows Incorrect Information | information | D | `STATION_SCREEN_WAITING_01` | 2 3 2 3 2 | 48 | Medium | 8 | 2 | yes |
| AN013 | Sink Starts Running Automatically | event | E | `STATION_SINK_RESTROOM_01` | 2 2 2 2 2 | 40 | Medium | 8 | 2 | yes |
| AN014 | Mirror Reflection Does Not Match | visual | E | `STATION_MIRROR_RESTROOM_01` | 3 4 4 5 4 | 79 | Hard | 4 | 4 | yes |
| AN015 | Unusual Sound from a Toilet Stall | audio | E | `STATION_STALL_RESTROOM_02` | 2 3 3 3 3 | 55 | Medium | 6 | 3 | yes |
| AN016 | Electrical Cabinet Changes State | event | F | `STATION_CABINET_ELECTRICAL_01` | 2 3 3 3 2 | 51 | Medium | 8 | 2 | yes |
| AN017 | Missing Tool | object | F | `STATION_TOOL_MAINTENANCE_01` | 3 4 4 5 3 | 75 | Hard | 6 | 3 | yes |
| AN018 | Unusual Pipe Sound | audio | F | `STATION_PIPE_MAINTENANCE_01` | 2 3 3 3 3 | 55 | Medium | 6 | 3 | yes |
| AN019 | Additional Platform Pillar | spatial | G | `STATION_PILLAR_PLATFORM_EXTRA_01` | 2 3 3 4 2 | 55 | Medium | 6 | 3 | yes |
| AN020 | Incorrect Platform Sign | information | G | `STATION_SIGN_PLATFORM_01` | 2 3 2 3 2 | 48 | Medium | 8 | 1 | yes |
| AN021 | Additional Human-like Figure | entity | G | `STATION_FIGURE_PLATFORM_01` | 3 2 2 2 1 | 41 | Medium | 5 | 4 | yes |
| AN022 | Abnormal Track Layout | spatial | G | `STATION_TRACK_PLATFORM_01` | 3 4 4 5 3 | 75 | Hard | 5 | 4 | yes |
| AN023 | Exit Gate Opens Automatically | event | H | `STATION_GATE_EXIT_01` | 1 1 1 1 1 | 20 | Easy | 6 | 3 | yes |
| AN024 | Emergency Sign Points in the Wrong Direction | visual | H | `STATION_SIGN_EXIT_GATE_01` | 2 3 3 3 2 | 51 | Medium | 8 | 2 | yes |

**Enabled: 24 of 24.** "Min stage" is progress + 1 (see GAME_DESIGN_DOCUMENT.md).

## Details

### AN001 — Turnstile Opens Automatically
- Category: event; tags: entrance
- Description: A turnstile arm swings open by itself while the player is nearby.
- Normal state: Arms horizontal and locked.
- Anomaly state: Arms rotate to the open position without input.
- Visibility: proximity; conflict group: entrance-event; multiplayer: yes; required tags: event

### AN002 — Incorrect Station Name
- Category: information; tags: text
- Description: The entrance sign shows a different station name.
- Normal state: Sign reads ASHFORD CENTRAL.
- Anomaly state: Sign reads a different name (for example ASHFORD CENTAL).
- Visibility: line-of-sight; conflict group: entrance-sign; multiplayer: yes; required tags: information

### AN003 — Security Camera Changes Its Orientation
- Category: event; tags: entity
- Description: The camera turns to track the player instead of staying on the spawn.
- Normal state: Camera aimed toward the spawn point.
- Anomaly state: Camera aimed at a different direction (turned away or toward the player).
- Visibility: line-of-sight; conflict group: entrance-camera; multiplayer: yes; required tags: event

### AN004 — Incorrect Wall Clock Time
- Category: temporal; tags: text
- Description: The main clock shows a different time.
- Normal state: Clock shows 12:00.
- Anomaly state: Clock shows another time (for example 12:35).
- Visibility: line-of-sight; conflict group: hall-clock; multiplayer: yes; required tags: temporal

### AN005 — Ticket Machine Displays an Incorrect Image
- Category: visual; tags: screen
- Description: A ticket machine screen shows a different picture.
- Normal state: Screen shows the TICKETS start page.
- Anomaly state: Screen shows a different image or colour tone.
- Visibility: proximity; conflict group: hall-machines; multiplayer: yes; required tags: visual

### AN006 — Floor Pattern Changes
- Category: spatial; tags: floor
- Description: The hall floor tile pattern changes.
- Normal state: Regular tile grid (overlay invisible).
- Anomaly state: A diagonal dark/light checker pattern covers the hall floor.
- Visibility: always; conflict group: hall-floor; multiplayer: yes; required tags: spatial

### AN007 — Ticket Printer Disappears
- Category: object; tags: office
- Description: The ticket printer is missing from the counter.
- Normal state: Printer on the counter.
- Anomaly state: Printer absent.
- Visibility: proximity; conflict group: office-objects; multiplayer: yes; required tags: object

### AN008 — Knocking Sound at Service Window
- Category: audio; tags: office
- Description: Knocking is heard from the service window area.
- Normal state: Silence from the counter.
- Anomaly state: Repeated knocking sound from the counter.
- Visibility: proximity; conflict group: office-audio; multiplayer: yes; required tags: audio
- **Note:** Sound-only anomaly. The sound is a generated placeholder (SND009 knock) played every 6 s from the counter until the round ends; `duration` is not used.

### AN009 — Incorrect Ticket Price Information
- Category: information; tags: text
- Description: A price on the price board is different.
- Normal state: SINGLE 2.50 / RETURN 4.50 / DAY PASS 6.00.
- Anomaly state: One price differs.
- Visibility: line-of-sight; conflict group: office-info; multiplayer: yes; required tags: information

### AN010 — Missing Bench
- Category: object; tags: furniture
- Description: One waiting bench is gone.
- Normal state: Five benches in the waiting area.
- Anomaly state: Bench 03 absent.
- Visibility: always; conflict group: waiting-objects; multiplayer: yes; required tags: object

### AN011 — Poster Image Changes
- Category: visual; tags: poster
- Description: A poster shows a different image.
- Normal state: Poster shows LOST & FOUND.
- Anomaly state: Poster shows another design.
- Visibility: line-of-sight; conflict group: waiting-posters; multiplayer: yes; required tags: visual

### AN012 — Display Screen Shows Incorrect Information
- Category: information; tags: screen
- Description: A display screen shows wrong service information.
- Normal state: Shows NEXT TRAIN, PLATFORM 1 04:12, CITY LINE.
- Anomaly state: Shows different platform, time or line.
- Visibility: line-of-sight; conflict group: waiting-screens; multiplayer: yes; required tags: information

### AN013 — Sink Starts Running Automatically
- Category: event; tags: water
- Description: A sink runs water by itself.
- Normal state: Tap off.
- Anomaly state: Water stream visible and audible from the tap.
- Visibility: proximity; conflict group: restroom-event; multiplayer: yes; required tags: event
- **Note:** Visual stream plus looping generated water sound (SND010); lasts until the round ends; `duration` is not used.

### AN014 — Mirror Reflection Does Not Match
- Category: visual; tags: mirror
- Description: The mirror shows a figure standing in the room that is not actually there.
- Normal state: Mirror shows a painted reflection of the room (placeholder, not a true reflection).
- Anomaly state: The reflection also shows a dark standing figure that is not in the room.
- Visibility: proximity; conflict group: restroom-mirror; multiplayer: yes; required tags: visual

### AN015 — Unusual Sound from a Toilet Stall
- Category: audio; tags: restroom
- Description: A sound comes from a stall that should be empty.
- Normal state: Silence.
- Anomaly state: Thump or scraping from the stall.
- Visibility: proximity; conflict group: restroom-audio; multiplayer: yes; required tags: audio
- **Note:** Sound-only anomaly. Uses SND003 (footsteps/shuffling placeholder) from the middle stall every 7 s until the round ends; `duration` is not used.

### AN016 — Electrical Cabinet Changes State
- Category: event; tags: electrical
- Description: A cabinet door opens or its light changes.
- Normal state: Doors closed.
- Anomaly state: Door ajar with light inside.
- Visibility: proximity; conflict group: maintenance-event; multiplayer: yes; required tags: event

### AN017 — Missing Tool
- Category: object; tags: tool
- Description: A tool is missing from the shelf.
- Normal state: Hammer on the shelf.
- Anomaly state: Hammer absent.
- Visibility: proximity; conflict group: maintenance-objects; multiplayer: yes; required tags: object

### AN018 — Unusual Pipe Sound
- Category: audio; tags: pipe
- Description: A knocking or hissing sound comes from the pipes.
- Normal state: Faint silence.
- Anomaly state: Knocking sound from the pipe.
- Visibility: proximity; conflict group: maintenance-audio; multiplayer: yes; required tags: audio
- **Note:** Sound-only anomaly. Uses SND009 knock at a lower pitch from the pipe every 8 s until the round ends; `duration` is not used.

### AN019 — Additional Platform Pillar
- Category: spatial; tags: pillar
- Description: A fourth pillar appears on the platform.
- Normal state: Three pillars at z=-9, -3, 3.
- Anomaly state: A fourth pillar stands at z=-6.
- Visibility: line-of-sight; conflict group: platform-spatial; multiplayer: yes; required tags: spatial

### AN020 — Incorrect Platform Sign
- Category: information; tags: text
- Description: A hanging platform sign shows a wrong platform number or name.
- Normal state: Reads PLATFORM 1 / ASHFORD CENTRAL.
- Anomaly state: Reads a different platform or name.
- Visibility: line-of-sight; conflict group: platform-sign; multiplayer: yes; required tags: information

### AN021 — Additional Human-like Figure
- Category: entity; tags: figure
- Description: A motionless figure stands on the platform.
- Normal state: No figure.
- Anomaly state: A motionless dark figure stands on the platform at (16.2, -9.5) facing south (placeholder model).
- Visibility: line-of-sight; conflict group: platform-entity; multiplayer: yes; required tags: entity

### AN022 — Abnormal Track Layout
- Category: spatial; tags: track
- Description: The rails or sleepers are arranged differently.
- Normal state: Two parallel rails with regular sleepers.
- Anomaly state: Wide, uneven gauge with rails stopping short and sleepers missing.
- Visibility: line-of-sight; conflict group: platform-track; multiplayer: yes; required tags: spatial
- **Note:** The track is still a single prop; the warped variant is a static replacement mesh.

### AN023 — Exit Gate Opens Automatically
- Category: event; tags: gate
- Description: The exit gate opens by itself.
- Normal state: Gate panels closed over the exit.
- Anomaly state: Panels slide apart and a pale panel shows behind them. The sealed wall behind stays solid.
- Visibility: line-of-sight; conflict group: exit-event; multiplayer: yes; required tags: event
- **Note:** The gate only looks open: the exit stays sealed, so the player cannot leave through it.

### AN024 — Emergency Sign Points in the Wrong Direction
- Category: visual; tags: sign
- Description: The emergency exit arrow points the wrong way.
- Normal state: Arrow points up toward the gate.
- Anomaly state: Arrow points down or sideways.
- Visibility: line-of-sight; conflict group: exit-sign; multiplayer: yes; required tags: visual
