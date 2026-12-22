# LEVEL DESIGN — MAP_002 Abandoned Hospital

Status: **Phases 1 to 7 implemented, for one player and for 2 to 4 players (`?map=hospital`). See section 12.**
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

**[Approved 2026-12-22]** New plan, drawn around a dead courtyard. It replaces the three parallel 96 m corridors. The exact rectangles and doors live in `HospitalLayout.ts`.

### 3.1 Zones

| Zone | Where | Rooms (x min–max, y min–max) |
|---|---|---|
| A Entrance | South | Main Entrance (40–52, 0–6), Visitor Waiting Room (0–12, 4–16), Reception (12–28, 0–16), Main Lobby (28–62, 0–16), Security Room (62–71, 7–16) |
| B Patient | West | Patient Room 01 (0–8, 20–30), Patient Ward A (8–26, 20–31), Nurse Station (26–36, 20–31), Patient Room 02 (0–8, 30–38), Isolation Room (0–8, 38–48), Patient Room 03 (11–19, 34–42), Patient Ward B (19–36, 34–48) |
| C Medical | Centre north | Operating Room (40–52, 37–48), Examination Room (52–64, 37–48), X-Ray Room (47–55, 48–54), Pharmacy (55–64, 48–54), Emergency Room (44–62, 57–66), Medical Storage (62–72, 57–66) |
| D Staff | North-west | Staff Locker Room (11–19, 42–48), Doctor Office (0–8, 48–60), Staff Room (8–22, 51–62), Medical Records (22–30, 51–66), Laundry Room (30–44, 51–60) |
| E Restricted | East wing | Abandoned Treatment Room (59–72, 20–33), Equipment Storage (64–72, 38–54), Maintenance Room (72–77.5, 20–30), Restricted Ward (80–96, 16–30), Autopsy Room (74.5–88, 33–48), Morgue (78–96, 48–60), Cold Storage (90.5–96, 36–48) |

Room count: A 5 (including Main Entrance), B 7, C 6, D 5, E 7 = 30 rooms **[Approved, O-1]**. Main Entrance is a real playable room carved from the south side of Main Lobby.

### 3.2 Corridors

Straight pieces; pieces that touch are open to each other.

| ID | x | y | Note |
|---|---|---|---|
| MC1 (main) | 0–80 | 16–20 | The only long sightline |
| SC1 | 8–36 | 31–34 | Between the wards |
| SC2 | 8–47 | 48–51 | Zone D |
| SC3, SC4, SC5 | 36–40, 40–56, 56–59 | 20–48, 34–37, 20–37 | With MC1 they ring the courtyard |
| SC6, SC7 | 8–11, 44–47 | 34–48, 51–57 | Links |
| SC12 | 47–74.5 | 54–57 | Zone C north |
| SC8, SC9, SC10, SC11 | 72–74.5, 72–90.5, 77.5–80, 88–90.5 | 33–54, 30–33, 20–30, 33–48 | Zone E; all but SC9 are 2.5 m wide |

Zone E is entered in two places only: SC12 to SC8 (north) and MC1 to SC10 (south). No restricted-access door exists.

**Courtyard** (40–56, 20–34): dead ground and a bare tree under the open sky, behind solid window walls. Nobody can enter; players and ghosts can be seen across it.

### 3.3 Doors and direct connections

- Direct room-to-room doors: Nurse Station ↔ Patient Ward A, Operating Room ↔ X-Ray Room, Examination Room ↔ Pharmacy, Emergency Room ↔ Medical Storage, Autopsy Room ↔ Morgue, Morgue ↔ Cold Storage, and the lobby side rooms (Waiting ↔ Reception ↔ Lobby ↔ Security).
- Cold Storage is a dead end reached only through the Morgue.
- Removed with the old plan: Nurse Station ↔ Patient Ward B, Medical Storage ↔ Equipment Storage.

### 3.4 Entrance

- Main Entrance (x 40–52, y 0–6). Its exterior door is on the south wall.

### 3.5 Blocked areas

- The building is not a full rectangle: everything outside the rooms and corridors above, and the courtyard, is not playable.
- Outside the building footprint: exterior ground, trees, and parked objects are background only and must not be walkable.

### 3.6 Open rooms per round

**[Approved 2026-12-22]** Each round opens only some of the rooms, at random, and the number depends on how many players there are. It keeps a round without an anomaly from taking too long. **[Decided]** The numbers and rules below; logic in `HospitalAccess.ts`, doors in `HospitalLocks.ts`.

| Players | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| Open rooms (of 28, without the lobby and entrance) | 8 | 12 | 16 | 20 |

- The lobby and all corridors are always open. So are the elevator's room and, when Cold Storage is open, the Morgue in front of it.
- Closed rooms have shut doors with planks across them. They never hold the anomaly or a ghost. The HUD shows how many rooms are open.
- **The open rooms never hint at the answer.** The anomaly is picked first, with the same chances as before, and a room where it can be found is opened. A round without an anomaly does the same for one it only pretends to have.
- In multiplayer the server picks the rooms, from the players connected when the round starts.
- Estimated route through the middle of every open room to the elevator (straight steps on a 1 m grid, players splitting up): 1 player about 370 m instead of 680 m; 2 to 4 players about 250 to 300 m each. Not yet timed in real play.

---

## 4. Spawn points

### 4.1 Elevator spawns (one active per round)

| ID | Location | Approx. position (x, y) |
|---|---|---|
| ELEV-A | Reception | 20, 6 |
| ELEV-B | Patient Ward A **[Approved]** | 17, 25.5 |
| ELEV-C | Examination Room | 58, 42.5 |
| ELEV-D | Morgue | 85, 54 |

Random selection each round. Never more than one active.

### 4.2 Player spawns **[Decided]**

Four points on the east side of Main Lobby, at least 20 m from every elevator spawn.

| ID | Position (x, y) |
|---|---|
| P1 | 55.5, 5 |
| P2 | 59, 5 |
| P3 | 55.5, 9 |
| P4 | 59, 9 |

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
- The haunting happens on the result screen, not in the next round, where it would look like an anomaly **[Approved 2026-12-22]**.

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

Built (`src/audio/HospitalSoundscape.ts`): the button answers a moment late with two notes that should be one, and both buttons sound the same; the two door leaves start and stop apart; the motor hums at about 41 Hz and sags by 1.5 % once voting has begun; the result is the motor sinking. In multiplayer a press is heard from the server's vote counts, so everyone hears every press. The result sound is a cue of the new soundscape, not a `SoundCue` id of `SoundLibrary`: the only chime there (SND008) is too close to the counter bell of HE21.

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

### 6.2 Ghosts are anomalies **[Approved 2026-12-22]**

- Each of the ten ghosts is an anomaly (HG01 to HG10), next to the 22 events of section 6.5: 32 in all, with equal chances. A ghost is the anomaly in about one round of five (`GHOST_ANOMALY_WEIGHT` in `HospitalAnomalies.ts`).
- In such a round only that ghost appears, and it keeps coming back until the round ends: first after 15 to 25 s, then 15 to 25 s after it left.
- Whoever comes within 10 m of a place it haunts sees it within about 4 s; it always rests at least 10 s between appearances.
- **No ghost appears in any other round.** Seeing a ghost always means Floor 1.

### 6.3 Rules that always apply **[Approved, changed 2026-12-22]**

- **Ghost or event?** A ghost is a figure that appears and leaves **nothing** behind, but it comes back. An event is an **object** that does something and leaves a **trace that stays** until the round ends. Ghosts therefore never move or wake up objects.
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
| HE22 | Main Corridor | ahead | A gurney shoots out of the Nurse Station across the corridor and crashes | Gurney left across the corridor |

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
| O-2 | ~~Zone E feels forbidden through lighting and sound only.~~ **Resolved, confirmed by owner:** E rooms get the lowest ambient light on the map (one flickering ceiling light per room at most); Morgue and Cold Storage emit a faint cold hum audible from SC11; frost or mist is visible in those two rooms only. | Owner (tone), draft ready |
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
`&seed=N` (rules seed), `&rooms=N` (open rooms per round, one player only), `&ghostSeed=N` (ghost events), `&test=1` (exposes `window.__hospital` for scripted checks).
Keys: WASD move, mouse look, F tap the flashlight, E open the elevator, 1 / 2 vote, Enter restart after a finished session.

### 12.1 What exists

| Phase | Built | Where |
|---|---|---|
| 2 Environment | Floors, walls with door openings and lintels, ceilings, 30 rooms of props, zone materials, ceiling tubes, a pool of 6 point lights, light leaking out of lit rooms, ajar door leaves | `src/world/maps/abandoned-hospital/` |
| 3 Flashlight | Hybrid beam (narrow shadow-casting spot plus a wide soft spot), cold light, 12 m range, malfunction logic (random, ghost proximity, scripted), single-press recovery with a quick-tap hand animation | `src/player/Flashlight*.ts` |
| 4 Ghosts | Ten low-poly models with distinct silhouettes | `src/hospital/ghosts/GhostModels.ts` |
| 5 Events | Scheduler (only the ghost of the round, see 6.2), the behaviours of section 6.1a, atmosphere effects, haunt queue | `src/hospital/ghosts/` |
| 6 Elevator | One elevator at one of four places per round, sliding door, Floor 1 / Floor 2 panel, majority vote, tie rules, result text, 10 s countdown, rounds through the existing RoundManager | `src/hospital/elevator/`, `src/hospital/HospitalGame.ts`, `HospitalElevator.ts` |
| 7 Testing | About 100 new unit tests for the layout, props, anomalies, vote, ghosts and flashlight, plus scripted browser runs | `tests/unit/` |

### 12.2 Choices made while building (adjust any of them)

- **Elevator shape:** a freestanding 2.4 x 2.4 m cab inside the room at the approved spot, door facing the room's entrance.
- **Vote timer:** the 15 s starts at the first vote. When every player has voted, at most 3 s remain (so a solo player is not kept waiting). Votes can change until it ends.
- **Haunt after a tie:** a ghost stands in the elevator cab, just beside the player's line of sight, about 2.5 s into the result screen, for 6 s (near the player if they left the cab). Only that player sees it; it never changes the result.
- **Doors:** every room-to-corridor doorway of an open room has two ajar leaves with no collider. They never block anyone; only the boarded-up doors of closed rooms do, section 3.6 (ghosts no longer swing them, section 6.4).
- **Anomalies:** 22 events (section 6.5) replaced the 20 starter object anomalies on 2026-12-21; the ten ghosts were added on 2026-12-22 (section 6.2).
- **Reflection:** a flat figure on the three mirrors (no real reflection rendering).
- **Sounds:** silence is the frightening part, so everything except the anomaly events is quiet, far away and hard to place.
  - *Zone beds* over HSP01, one per zone, 3 s cross-fade; a corridor mixes the zones around it, except zone E, which is heard only from inside the restricted wing (its rooms and SC8 to SC11). HSP01 plays at 55 % of its old level, so bed and HSP01 together are no louder (A-weighted) than HSP01 was alone.
  - *Far sounds* every 20 to 60 s, and every 1 to 2.5 minutes (or a little later) the beds sink to almost nothing for 5 to 8 s. Both differ per player.
  - *Footsteps* follow the Walk and Run clips. Only the player's own steps are heard, not those of team mates.
  - *Echo* depends on where the player stands: long in corridors, short in rooms, long and bright in the Morgue, Autopsy Room and Cold Storage. Event sounds stay dry.
  - *Ghosts* each have their own sound (`HGH_`), and none uses or imitates an event sound (`HEV_`).
  - Sounds stop when the game is paused; a new round starts them afresh.

### 12.3 Not done

- **Final loudness of the elevator, ghosts and beds (O-7):** set by measurement, still to be tuned by ear in the game.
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
and optional fields on `roundStart` (`elevator`, `openRooms`) and `feedback` (`tie`, `nextInMs`). Details are in `MULTIPLAYER_SPECIFICATION.md`.

| Part | Server decides | Each client does |
|---|---|---|
| Round | The anomaly (or a decoy), the elevator place, the seed | Applies the one change, moves its elevator, puts the player at their own lobby spawn (by place in the room) |
| Elevator door | Opens or closes it for everybody after checking the player is at the elevator | Asks with E, animates what the server says |
| Vote | Accepts a vote only from a player inside the cab (position checked on the server), counts, ends the vote (15 s from the first vote, 3 s after everyone voted), judges it with the true state of the map | Sends the vote, shows the counts and the timer, never learns what others chose |
| Result | Majority wins; a tie or no votes records floor 1; shared lives and progress; next round 10 s later by itself | Shows the result and the countdown |
| Haunt | Decides which wrong voters are haunted (10 % each) and sends that ghost to that player only, while the result is shown | Plays it |
| Ghost events | Schedules the ghost of the round (section 6.2) from all players' positions; sends the same event to everyone, with the time since it started for late joiners | Plays the event; ghost reactions (head turn, stopping when looked at, vanishing) and flashlight failures stay local, as individual details |

Reconnecting restores the round, the door, the vote counts and the ghosts that are running. A player who leaves takes their vote
with them; with fewer than two players connected for a minute the game ends as abandoned.

Tested with fake sockets (`tests/unit/hospitalRoomServer.test.ts`) and by two real browsers against the local Worker.
Not tested: the Cloudflare deployment itself, and more than two players at once in a real browser.
