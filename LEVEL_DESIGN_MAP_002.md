# LEVEL DESIGN — MAP_002 Abandoned Hospital

Status: **Phases 1 to 7 implemented, for one player and for 2 to 4 players (`?map=hospital`). The elevator sound (direction C) is not built yet. See section 12.**
This document consolidates the design decisions made so far. It is the reference for the next implementation phases.

Decisions are marked:
- **[Approved]** — confirmed by the project owner.
- **[Decided]** — chosen by the designer within the approved constraints; adjustable after playtest.
- **[Open]** — still needs a decision.

---

## 1. Scope

- Single floor, large, 30 rooms in 5 zones, network layout with hybrid connectivity.
- Third person, over-the-shoulder camera, 1–4 players.
- Round ends at the elevator decision (floor 1 / floor 2).

Source specification: master design document for MAP 02 (ABANDONED HOSPITAL).

---

## 2. Coordinate system

Metres. +X east, +Y north. Origin at the south-west corner of the map. Map footprint 96 × 66 m.

> When implemented, convert to the project coordinate system used in `StationLayout.ts` (+X east, +Z south). Do not mix the two conventions in code.

Wall height 3.8 m, wall thickness 0.3 m, door height 2.5 m, corridor width 4 m (unless stated).

---

## 3. Floor plan

### 3.1 Zone bands

| Band (y) | Zone | Rooms (x min–max) |
|---|---|---|
| 0–14 | A Entrance | Visitor Waiting Room (0–16), Reception (16–34), Main Lobby (34–70), Security Room (70–84). x 84–96 is blocked wall. |
| 18–32 | B Patient | Patient Ward A (0–18), Nurse Station (18–30), Patient Ward B (30–48), Patient Room 01 (48–59), Patient Room 02 (59–70), Patient Room 03 (70–81), Isolation Room (81–96) |
| 36–50 | C Medical | Emergency Room (0–12), Operating Room (12–24), Examination Room (24–36), X-Ray Room (36–48), Pharmacy (48–60), Medical Storage (60–72) |
| 36–50 | E Restricted (middle) | Equipment Storage (72–80), Abandoned Treatment Room (80–88), Restricted Ward (88–96) |
| 54–66 | D Staff | Doctor Office (0–12), Staff Room (12–24), Staff Locker Room (24–36), Medical Records (36–48), Laundry Room (48–60) |
| 54–66 | E Restricted (north) | Morgue (60–70), Autopsy Room (70–80), Cold Storage (80–88), Maintenance Room (88–96) |

Room count: A 5 (including Main Entrance), B 7, C 6, D 5, E 7 = 30 rooms **[Approved, O-1]**.

Main Entrance is a real playable room, a small vestibule carved from the south side of Main Lobby at x 46–58, y 0–6, with the exterior door on its south wall. Main Lobby keeps the rest of its footprint (x 34–70, y 0–14, excluding the entrance).

### 3.2 Corridors

| ID | Band (y) | Extent (x) | Connects |
|---|---|---|---|
| MC1 (main) | 14–18 | 0–96 | Zone A ↔ Zone B |
| SC1 (secondary) | 32–36 | 0–96 | Zone B ↔ Zone C and E-middle |
| SC2 (secondary) | 50–54 | 0–96 | Zone C ↔ Zone D, and Zone E-middle ↔ Zone E-north |

**[Approved]** Zone E north is reachable through open corridor SC2. No restricted-access door exists on the map.

### 3.3 Doors and direct connections

- Each room has at least one door onto its adjacent corridor.
- Direct room-to-room doors:
  - Nurse Station ↔ Patient Ward A
  - Nurse Station ↔ Patient Ward B
  - Medical Storage ↔ Equipment Storage **[Approved: open, no restriction]**

Doctor Office ↔ Examination Room and Maintenance Room ↔ Equipment Storage are **not** direct doors: SC2 lies between those rooms. They are reached through SC2 **[Approved]**.

### 3.4 Entrance

- Main Entrance room (x 46–58, y 0–6) is a playable room. Its exterior door is on the south wall.

### 3.5 Blocked areas

- x 84–96, y 0–14: outer wall, not playable.
- Outside the building footprint: exterior ground, trees, and parked objects are background only and must not be walkable.

---

## 4. Spawn points

### 4.1 Elevator spawns (one active per round)

| ID | Location | Approx. position (x, y) |
|---|---|---|
| ELEV-A | Reception | 25, 7 |
| ELEV-B | Patient Ward A **[Approved]** | 9, 25 |
| ELEV-C | Examination Room | 30, 43 |
| ELEV-D | Morgue | 65, 60 |

Random selection each round. Never more than one active.

### 4.2 Player spawns **[Decided]**

Four points on the east side of Main Lobby, at least 20 m from every elevator spawn.

| ID | Position (x, y) |
|---|---|
| P1 | 59.5, 5 (moved from 58: the Main Entrance's east wall stands on x = 58) |
| P2 | 62, 5 |
| P3 | 58, 9 |
| P4 | 62, 9 |

Keep clear of furniture collision when props are placed.

---

## 5. Elevator decision system

### 5.1 Input and meaning **[Approved]**

- Two numbered buttons: Floor 1 and Floor 2. No UP / DOWN.
- **Floor 1 = anomaly found. Floor 2 = no anomaly.**

### 5.2 Team voting **[Approved]**

- Majority vote decides the answer.
- Players may change their vote until the timer ends.
- Vote timer: **15 seconds**.

### 5.3 Ties and no votes **[Approved]**

- A tie, or no votes at all, records **answer 1 (anomaly found)**.
- Players whose vote contradicts the true map state are haunted. Only those players see the haunting.
- Haunting chance on a tie: **10%**.

### 5.4 Result and round transition **[Approved]**

- Result is shown as on-screen text.
- Elevator doors close on screen.
- Countdown: **10 seconds**, then a new round starts.

### 5.5 Elevator interaction feedback **[Decided]**

| Element | Value |
|---|---|
| Door open | Horizontal slide, 2 s, triggered when the player approaches and presses use |
| Door close | Slide closed after the vote ends or the result is recorded |
| Button press | Amber glow for 0.2 s; the selected button stays lit |
| Vote display | Player names appear under the chosen button; changes are shown immediately |
| Timer | Thin bar on screen, shrinks continuously; flashes during the last 3 s |
| Result | Winning button stays lit, the other dims, result text appears |

All values are starting points and are tuned after playtest.

### 5.6 Elevator sound **[Approved: Direction C — Uncanny]**

- Button and door sounds are slightly detuned or off-timing from normal.
- Elevator hum is a low motor tone with occasional faint whispers.
- Hum changes only slightly during the vote (no rising tension).
- Result uses a short sound from the existing SoundCue system.
- **Whispers are an individual detail:** each client plays its own whispers. Button, door, and hum sounds are shared and identical for all players.

---

## 6. Ghost and horror events

### 6.1 Roster **[Approved]**

The ten concepts are kept as the roster:

1. The Faceless
2. The Nurse
3. The Patient
4. The Lost Child
5. The Doctor
6. The Reflection
7. The Forgotten
8. The Crawler
9. The Surgeon
10. The Silent Patient

Each ghost needs its own silhouette, visibility condition, movement profile, and interaction identity.

### 6.1a Behaviour profiles **[Approved]**

| Ghost | Home location | Visibility | Movement | Interaction |
|---|---|---|---|---|
| The Faceless | Dark corners in all zones | Only inside the flashlight beam | Static; teleports when unobserved | Turns to face the light; disappears when approached within ~2 m |
| The Nurse | Nurse Station | Walks the corridors slowly | Walking | Stops when observed |
| The Patient | Patient Ward B | Seated in a wheelchair, far away | Static | Turns head to follow passing players |
| The Lost Child | Ends of MC1 and SC1 | Appears at corridor ends | Runs away when approached | Child's voice from other rooms |
| The Doctor | Doctor Office, Examination Room | Seen through door gaps | Static | Vanishes when the door closes |
| The Reflection | Staff Locker Room, Doctor Office, Patient Room 01 (mirrors) **[Approved, O-8]** | Only in mirrors | Mirrors the player's movement | Appears and disappears instantly |
| The Forgotten | Cold Storage, Autopsy Room (not the Morgue: it belongs to anomaly events HE01 and HE02) | Appears near the door | Slowly walks toward the player | Vanishes when observed |
| The Crawler | Under beds and tables | Seen as a low shadow | Fast crawl when unobserved | Stops when observed |
| The Surgeon | Operating Room | Appears when its door opens | Walks into the room | Operating-room lamp flickers |
| The Silent Patient | Isolation Room | Seated and still | Slow head turn | Appears far from a partly open door |

Long-distance sightings (The Patient, The Silent Patient, The Lost Child) are visible through light leaking under or around doors **[Approved, O-6]**.

### 6.2 Frequency **[Approved: Medium]**

- Gap between ghost events: random 45–75 s.
- Cooldown per ghost: 30 s.
- Roughly 1–2 ghost events per round.

### 6.3 Rules that always apply **[Approved]**

- Ghost events never register as anomalies.
- Ghost events never change anomaly answers or RoundManager validation.
- **Ghost or anomaly? [Approved 2026-12-21]** A ghost is a figure that appears and leaves **nothing** behind. An anomaly is an **object** that does something and leaves a **trace that stays** until the round ends. Ghosts therefore never move or wake up objects.
- Shared events (main appearances, shared environment changes) are server-authoritative.
- Individual details (whispers, perspective visuals, personal impressions) are handled per client.

### 6.4 Environmental effects **[Approved: Environmental Effects]**

Allowed for ghosts: flickering lights, blackouts, sounds from nearby rooms, shadows on walls, flashlight trouble, changes in ambience.

Removed from ghosts on 2026-12-21 (they leave a trace or make an object act, so they are anomaly events now): doors swinging, medical equipment activating.

### 6.5 Anomaly events **[Approved 2026-12-21]**

The 20 starter anomalies (objects missing, turned or added) were too hard to notice in 30 rooms. They are replaced by 22 events in which an object visibly does something. Each has a trigger, a short action and a final state that stays, so a player who missed the moment can still find it. Data: `src/world/maps/abandoned-hospital/events/HospitalEventDefs.ts`; props: `EventPropsA.ts`, `EventPropsB.ts`.

Triggers (checked on each player's own screen): **look away** (it changes after the player has looked at it and turned away), **near** (within a radius in the same room), **enter** (walks into the room), **behind** (in the room, object behind the player), **ahead** (looks at it from 3.5 to 11 m). Lure events play a sound while they wait.

| Id | Room | Trigger | What happens | What stays |
|---|---|---|---|---|
| HE01 | Morgue | knocking (lure), near 2.6 m | A drawer shoots out, the corpse lunges up (jump scare: sting and flash), falls back | Drawer open, an arm hanging over the side |
| HE02 | Morgue | look away | The sheet slides to the floor, the face turns toward the player | Uncovered corpse facing the player, sheet on the floor |
| HE03 | Autopsy Room | look away | The corpse on the table is sitting up | Sitting, head turned to the player |
| HE04 | Cold Storage | near 3.2 m | The freezer door is pounded from inside, cracks open, cold air | Door ajar, frost handprints |
| HE05 | Patient Ward A | look away | An empty bed has someone under the blanket | The shape stays and breathes |
| HE06 | Patient Ward B | behind, 8 m | A wheelchair rolls after the player | Stopped in the middle of the ward |
| HE07 | Patient Room 02 | enter | The bed shakes and bangs on the floor | Bed shifted and askew |
| HE08 | Isolation Room | near 4 m | A curtain snaps shut, a seated shadow behind it | Curtain closed, the shadow rocks |
| HE09 | Isolation Room | enter | Six bloody handprints appear one by one on the window | Handprints |
| HE10 | Nurse Station | ringing (lure), near 2.8 m | The phone stops, the receiver drops and swings | Receiver hanging |
| HE11 | Nurse Station | look away | Files all over the floor, every drawer open | Same |
| HE12 | Emergency Room | enter | A heart monitor beeps, then flatlines | Flat line, 0 |
| HE13 | Operating Room | enter | The lamp flickers on and swings, instruments fall off the tray | Lamp on, instruments on the floor |
| HE14 | X-Ray Room | near 3.5 m | The viewer lights up: a hand with seven fingers | Viewer lit |
| HE15 | Pharmacy | enter | Eight bottles fall one by one and break | Shards and puddles |
| HE16 | Examination Room | look away | The anatomy skeleton points at the player | Pointing, skull turned |
| HE17 | Laundry Room | enter | A washing machine starts, a hand presses on its glass | Machine keeps running |
| HE18 | Staff Locker Room | banging (lure), near 3 m | The door stops banging and creaks open | Door ajar |
| HE19 | Staff Room | enter | The TV shows static, then a live view of the room from the ceiling | Live view |
| HE20 | Security Room | near 2.6 m | The monitor's live camera shows a figure right behind the player (only on the screen) | Live view with the figure |
| HE21 | Reception | enter | The counter bell rings three times, the queue display goes from 017 to 444 | 444 |
| HE22 | Main Corridor | ahead | A gurney shoots out of Ward B across the corridor and crashes | Gurney left across the corridor |

How it works: every event is an anomaly target. The anomaly system arms it (`variant: 'event'`) and restores it (`'default'`) like any other target, so single player, the server and multiplayer need no new messages. In multiplayer each player sees an event start when they trigger it.

---

## 7. Flashlight

| Item | Value | Status |
|---|---|---|
| Control | Always on, no toggle | [Approved] |
| Battery | Unlimited | [Approved] |
| Malfunction frequency | Rare | [Approved] |
| Malfunction triggers | Random event and ghost proximity (hybrid) | [Approved] |
| Malfunction types | Random and scripted | [Approved] |
| Recovery | Single press, quick tap animation, no time limit | [Approved] |
| Beam | Hybrid: bright centre, softer periphery, cold tone | [Approved] |
| Range | 8–12 m initial target | [Approved], test in engine |
| Shadows | Full dynamic shadows | [Approved]; see O-5 |

Flashlight range (8–12 m) is shorter than the longest corridor sightlines. Long-distance ghost sightings use **light leaking through doors** instead of the flashlight beam **[Approved, O-6]**: a ghost behind a partly open door is visible only through the gap of light. No extra light source is added.

---

## 8. Visual direction

### 8.1 Identity and style **[Approved]**

- Stylized low-poly horror, medium detail, slightly realistic proportions.
- Clean but aged geometry. Strong silhouettes. Consistent scale across all assets.
- Avoid cartoon, cute, photorealistic, and primitive-looking assets.

### 8.2 Palette **[Approved]**

Primary:

- Desaturated charcoal gray
- Dirty concrete gray
- Muted hospital green
- Faded medical blue
- Dark steel gray
- Aged off-white

Accent:

- Faded emergency red (used sparingly, see 8.4)
- Weak fluorescent white
- Pale cyan
- Subtle sickly green

Avoid bright saturated colours, neon, and warm lighting.

### 8.3 Zone identity **[Decided — pending owner review of tone]**

| Zone | Identity | Dominant palette (hex, approximate) | Lighting and atmosphere | Materials and props |
|---|---|---|---|---|
| A Entrance | First impression, still partly working | Light gray, off-white (#B8C2C4) | Weak fluorescent, occasional flicker, faint dust | Grey tile floor, peeling cream walls, reception desk, waiting chairs, dark monitors |
| B Patient | Quiet, beds empty | Green-gray, grey-blue (#6E7F78) | Light leaking under doors, curtain shadows on walls | Metal beds, curtains, IV stands, wheelchairs |
| C Medical | Clinical, sterile once, dirty now | Blue-grey, stainless (#7D96A8) | Operating lamp in OR, pale green monitor glow | Steel tables, X-ray unit, medicine cabinets, stained white tiles |
| D Staff | Everyday life abandoned | Muted green, brown-grey (#6A6F62) | Very low light, window light in some rooms | Lockers, cardboard boxes, laundry carts, break table with cups and paper |
| E Restricted | Darkest and coldest | Dark blue, cold grey (#3F4E5C) | Densest darkness, faint cold mist in Morgue and Cold Storage | Metal pipes, steel autopsy tables, cold storage doors, dripping water |

Darkness and decay increase from zone A toward zone E.

### 8.4 Accent placement **[Decided]**

- Zone A: exit signs in faded emergency red.
- Zone C: red indicator on the operating lamp housing.
- No red elsewhere unless a scripted scene requires it.

### 8.5 Architecture and props **[Approved]**

- Long corridors, old concrete walls, peeling paint, water stains, cracked floor tiles, rusted frames, broken ceiling panels, damaged doors, dirty glass, exposed pipes, conduits, old ventilation.
- Every prop should have clean, aged, dusty, and damaged variants.
- Full prop list is in the art direction brief (furniture, medical equipment, office items, signs, containers).

### 8.6 UI **[Approved]**

- Minimal horror UI, dark translucent panels, muted gray and pale green, emergency-red accents only for warnings.
- UI must never reveal anomaly locations or answers.
- Screens: main menu, multiplayer lobby, player list, interaction prompts, flashlight status, elevator decision, floor buttons 1 and 2, round feedback, settings, pause.

### 8.7 Consistency rules **[Approved]**

- One visual universe. All assets share style, scale, and palette.
- Assets must remain readable under flashlight lighting.
- Ghosts must not look like recolours of each other.

---

## 9. Environmental storytelling **[Approved]**

Let players discover the story through objects:

- Patient belongings, old medical records, unfinished paperwork
- Forgotten wheelchairs, unused beds
- Old warning signs, locked medical storage
- Stains and marks
- Signs of sudden evacuation

Never explain the story directly.

---

## 10. Open items

| ID | Question | Owner |
|---|---|---|
| O-1 | ~~Main Entrance: room or vestibule.~~ **Resolved: a real playable room (section 3.1).** | Done |
| O-2 | ~~Zone E feels forbidden through lighting and sound only.~~ **Resolved, confirmed by owner:** E rooms get the lowest ambient light on the map (one flickering ceiling light per room at most); Morgue and Cold Storage emit a faint cold hum audible from SC2; frost or mist is visible in those two rooms only. | Owner (tone), draft ready |
| O-3 | ~~Ghost personalities, visibility rules, and movement profiles per ghost.~~ **Resolved: profiles approved (section 6.1a).** | Done |
| O-8 | ~~The Reflection needs mirrors.~~ **Resolved: three mirror rooms, Staff Locker Room, Doctor Office, Patient Room 01 (section 6.1a).** Exact mirror placement inside each room is part of Phase 2 props. | Done |
| O-4 | ~~Strength of environmental effects per zone.~~ **Resolved, confirmed by owner:** Zone A light effects, such as a single flicker. Zones B to D medium: flicker, door movement, and equipment activation, at most one event per zone at a time. Zone E strongest: shadows on walls, sounds from nearby rooms, and equipment activation. Total ghost-related environmental events are capped by section 6.2. | Owner (tone), draft ready |
| O-5 | Dynamic shadow fallback, if performance is insufficient for 4 players. Requires approval before any visual change. Options: limit casters by distance, lower shadow-map resolution far from players, drop small props as casters. | Owner (approval) |
| O-6 | ~~Long-distance ghost sightings beyond the 8–12 m flashlight range.~~ **Resolved: light leaking through doors (section 7).** | Done |
| O-7 | Elevator and ghost audio: final sound files and loudness, to be tuned by ear in-game. | Team |

---

## 11. Next steps

1. Owner reviews sections 8.3 and 6.1 (tone) and answers O-2, O-3, O-4.
2. Phase 2 environment: build zone blockout from section 3, then add materials per section 8.3.
3. Phase 3 flashlight: implement per section 7, test range against O-6.
4. Phase 4 ghosts: finalise models and behaviours after O-3.
5. Phase 5–6: ghost event system and elevator, following sections 5 and 6.
6. Phase 7: test lighting and shadow performance with 4 players (O-5).

---

## 12. Implementation status (Phases 2 to 7)

Run it with `npm run dev` and choose MAP_002 on the Play or Multiplayer screen (or open `?map=hospital`). The menu, HUD, intro, room names and anomaly names are in English and Thai. Useful extras: `&markers=1` (draw the elevator and spawn markers),
`&seed=N` (rules seed), `&ghostSeed=N` (ghost events), `&test=1` (exposes `window.__hospital` for scripted checks).
Keys: WASD move, mouse look, F tap the flashlight, E open the elevator, 1 / 2 vote, Enter restart after a finished session.

### 12.1 What exists

| Phase | Built | Where |
|---|---|---|
| 2 Environment | Floors, walls with door openings and lintels, ceilings, 30 rooms of props, zone materials, ceiling tubes, a pool of 6 point lights, light leaking out of lit rooms, ajar door leaves | `src/world/maps/abandoned-hospital/` |
| 3 Flashlight | Hybrid beam (narrow shadow-casting spot plus a wide soft spot), cold light, 12 m range, malfunction logic (random, ghost proximity, scripted), single-press recovery with a quick-tap hand animation | `src/player/Flashlight*.ts` |
| 4 Ghosts | Ten low-poly models with distinct silhouettes | `src/hospital/ghosts/GhostModels.ts` |
| 5 Events | Scheduler (45 to 75 s gap, 30 s cooldown per ghost), the behaviours of section 6.1a, atmosphere effects, haunt queue | `src/hospital/ghosts/` |
| 6 Elevator | One elevator at one of four places per round, sliding door, Floor 1 / Floor 2 panel, majority vote, tie rules, result text, 10 s countdown, rounds through the existing RoundManager | `src/hospital/elevator/`, `src/hospital/HospitalGame.ts`, `HospitalElevator.ts` |
| 7 Testing | About 100 new unit tests for the layout, props, anomalies, vote, ghosts and flashlight, plus scripted browser runs | `tests/unit/` |

### 12.2 Choices made while building (adjust any of them)

- **Elevator shape:** a freestanding 2.4 x 2.4 m cab inside the room at the approved spot, door facing the room's entrance.
- **Vote timer:** the 15 s starts at the first vote. When every player has voted, at most 3 s remain (so a solo player is not kept waiting). Votes can change until it ends.
- **Haunt after a tie:** the haunted player sees a close ghost 4 s into the next round (not on the result screen). Only that player sees it; it never changes the result.
- **Doors:** every room-to-corridor doorway has two ajar leaves with no collider. They never block anyone (ghosts no longer swing them, section 6.4).
- **Spawn P1** moved from (58, 5) to (59.5, 5): the Main Entrance's east wall stands on x = 58.
- **Anomalies:** 22 events (section 6.5) replaced the 20 starter object anomalies on 2026-12-21.
- **Reflection:** a flat figure on the three mirrors (no real reflection rendering).
- **Sounds:** ghost sounds reuse the procedural ambient sounds (AMB03 to AMB13). The elevator's direction-C sound (detuned button and door, hum with whispers) is **not** built yet.

### 12.3 Not done

- **Elevator sound (direction C)** and final ghost audio (O-7).
- **Dynamic shadow fallback (O-5):** no fallback was needed or applied. Full dynamic shadows are on.
- **Real-hardware performance.** The numbers below come from a software-rendered headless browser, so the frame rate was not measured.

### 12.4 Performance notes (scene statistics, `?map=hospital`)

About 544 meshes (merged per material and per 24 m chunk), about 27,600 triangles, 8 lights of which at most 6 point lights plus the flashlight are live,
one shadow-casting light (the flashlight spot). Ghost models are pooled. If a real GPU struggles, the options in O-5 are ready
(limit shadow casters by distance, lower the shadow-map size, drop small props as casters). Any of them changes the approved look, so ask first.

### 12.5 Multiplayer (2 to 4 players)

A room plays one map, chosen when it is created: a page opened with `?map=hospital` creates MAP_002 rooms, a page without it creates
MAP_001 rooms. A page that joins a room of the other map leaves at once with a message (`error.wrongMap`), so nobody sits in a room
they cannot play. `welcome.mapId` already carried the map; the protocol gained `vote`, `elevatorDoor`, `voteState`, `ghostEvent`
and optional fields on `roundStart` (`elevator`) and `feedback` (`tie`, `nextInMs`). Details are in `MULTIPLAYER_SPECIFICATION.md`.

| Part | Server decides | Each client does |
|---|---|---|
| Round | The anomaly (or a decoy), the elevator place, the seed | Applies the one change, moves its elevator, puts the player at their own lobby spawn (by place in the room) |
| Elevator door | Opens or closes it for everybody after checking the player is at the elevator | Asks with E, animates what the server says |
| Vote | Accepts a vote only from a player inside the cab (position checked on the server), counts, ends the vote (15 s from the first vote, 3 s after everyone voted), judges it with the true state of the map | Sends the vote, shows the counts and the timer, never learns what others chose |
| Result | Majority wins; a tie or no votes records floor 1; shared lives and progress; next round 10 s later by itself | Shows the result and the countdown |
| Haunt | Decides which wrong voters are haunted (10 % each) and sends that ghost to that player only | Plays it |
| Ghost events | Schedules them (45 to 75 s gap, 30 s cooldown per ghost) from all players' positions; sends the same event to everyone, with the time since it started for late joiners | Plays the event; ghost reactions (head turn, stopping when looked at, vanishing) and flashlight failures stay local, as individual details |

Reconnecting restores the round, the door, the vote counts and the ghosts that are running. A player who leaves takes their vote
with them; with fewer than two players connected for a minute the game ends as abandoned.

Tested with fake sockets (`tests/unit/hospitalRoomServer.test.ts`) and by two real browsers against the local Worker.
Not tested: the Cloudflare deployment itself, and more than two players at once in a real browser.
