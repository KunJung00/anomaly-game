# Ambient Events (ghosts, normal NPCs, atmosphere)

Status: **Phases 0-6 done** (scheduler, event database, atmosphere events, the 12 characters and their loader, the 12 NPC events, the 8 ghost events, multiplayer sync).

Ambient events are decoration only. They are never anomalies (`isAnomaly` is always `false`), and nothing in `src/ambient` imports the anomaly, round or scoring modules (a test checks this). They never change props, anomaly state, scores, the player or the camera.

## What exists

| Part | File | Notes |
|---|---|---|
| Types, config, 28 events | `src/ambient/AmbientTypes.ts`, `AmbientConfig.ts`, `EventDatabase.ts` | 8 ghost (GE), 12 NPC (NE), 8 atmosphere (AE) |
| Scheduler | `EventScheduler.ts` | pure logic; pacing about one event per 12-25 s at Normal; event cooldowns are scaled by 0.25 (rounds are only 30-60 s; raised after playtest); cooldowns, per-round caps, no-repeat, look-alike guards, snapshot/restore |
| Overlap rules | `EventArbiter.ts` | one ghost at a time, max 2 characters, no ghost in an outage or within 20 s of a jump scare |
| Atmosphere (AE-01..08) | `AtmosphereManager.ts`, `AtmospherePlan.ts`, `AmbientSounds.ts` | sound and light only |
| Singleplayer driver | `AmbientDirector.ts` | one local scheduler, ticked once per second |
| Characters (Phase 2) | `AmbientCharacters.ts`, `AmbientCharacterModel.ts`, `public/characters/ambient/*.glb` | 6 ghosts + 6 NPCs, loader with per-instance fade and a pool; see `ASSET_REGISTER.md` |
| NPC events (Phase 3) | `NpcChoreography.ts`, `NpcManager.ts` | NE-01..12 as timelines (walk / stay and play a clip); the pose at any time is a pure function of (event, area, seed, time) so multiplayer can sync with one start time |
| Ghost events (Phase 4) | `GhostChoreography.ts`, `GhostManager.ts` | GE-01..08 as timelines (same format as NPC plans); a soft sound `AMB09` where the ghost appears |
| Setting | `Settings.ambientEvents` (Off/Low/Normal/High, default Normal) | uses the existing Reduce Flashing setting |

Changes to existing files (all additive): `StationLighting` (separate ambient light layer that multiplies with the scare layer), `AudioSystem.effectsBus()`, `Settings`, `MenuSystem`, `i18n` (en/th), `Application` (wiring).

## Rules that matter

- Nothing happens in the first 5 s of a round, while anyone is at the Exit Gate (area H), or after a decision.
- A scheduled event is skipped if it would imitate an active anomaly: mirror (GE-06), figure on the platform (GE-04, GE-07), bench missing (NE-03, NE-10), electrical (AE-04 everywhere, AE-03 in that area). The scheduler only gets yes/no facts, never which anomaly.
- Reduce Flashing (`reduced` profile): light faults are slow and shallow (no flicker; outage dims to about 55 %, never black). Full profile: outage dims to about 12 % (emergency lighting).
- Atmosphere sounds `AMB01..AMB08` are separate from the anomaly sounds `SND...`. AE-07 Door Movement is **sound only** for now (creak and rattle); a visual door shake is left out because doors belong to the anomaly-managed props.
- AE-08 Train Departure only happens within 60 s after AE-01 Train Arrival ended.

## NPC rules (Phase 3)

- NPCs have no physics body or collider and are not anomaly targets. They walk through doors only, keep 0.3 m away from furniture (a test checks every route against the station layout, walls and props), and are animated only within 35 m of the player.
- Nobody stands still on the platform: NE-02 pauses there for at most 4 s (a look left and right), and NE-12 walks to the platform edge and back (no train is drawn).
- Sitting NPCs (NE-03, NE-10) use benches 01, 02, 04 and 05, never bench 03 (the target of the missing-bench anomaly); the scheduler also skips them while that anomaly is active.
- The cleaner (NE-04) brings a bucket, a wet-floor sign and a mop (plain meshes, removed at the end).
- When the player reaches the Exit Gate or the round changes, active NPCs fade out. A scheduled NPC is never started during a decision.
- Area changes from the first design: NE-06, NE-07 and NE-11 happen in the hall only (the entrance has turnstiles), NE-09 in the waiting area only. There is no map prop in the station, so NE-08 "looking at the map" looks at the information board.

## Ghost rules (Phase 4)

- Ghosts are solid dark or pale figures, never see-through. They fade in and out (full profile 0.7 s in, 0.9 s out; Reduce Flashing 1.2 s each, never a pop) and vanish for good when the player comes closer than 2.2 m.
- One ghost at a time, at most 2 per round at Normal (1 Low, 3 High), at least 3 minutes apart, never in an outage and never within 20 s of a jump scare (the jump scare system also waits while a ghost is near). Never in the Exit Gate area; active ghosts fade out when the player reaches it.
- A ghost on the platform always moves, fades or turns its head. Events that look like an anomaly are skipped while that anomaly is active: GE-06 (mirror anomaly), GE-04, GE-07 and GE-08 (platform figure anomaly).
- Where they appear: GE-01 in the doorway behind the entrance turnstiles; GE-02 steps out from behind a hall pillar and walks to a door; GE-03 stands where the ticket clerk should be; GE-04 a child on a waiting-area bench who gets up and walks to the platform door; GE-05 crawls along the foot of the tool shelves; GE-06 a 2-second glimpse at the far end of the restroom; GE-07 walks slowly to the platform edge during a train arrival; GE-08 stands in front of the sealed exit door (in the platform area, not behind the door).
- Known limits: the mirrors are painted pictures with no real reflection, so GE-06 is a glimpse at the far end of the room rather than a reflection. The exit door is solid, so GE-08 stands in front of it instead of behind it. In the third-person view a ghost directly in line behind the player's own character is hidden by it, like any other figure.

## Measured pacing (simulation, one player, random walk)

Events per round, Normal: 1.12 (60 s round), 1.74 (120 s), 2.66 (240 s). Ghosts per round, Normal: 0.17 / 0.29 / 0.43. Tuning knobs are in `AmbientConfig.ts`.

## Next phases

5 multiplayer (server scheduler, `worldEvent` message), 6 polish and QA.

## Multiplayer (Phase 5)

- The room server (`RoomServer.tickAmbient`) runs one `EventScheduler` at level `high` while the room is exploring, and broadcasts a `worldEvent` message for each event (same fields for everyone: `roundId`, `instanceId`, `eventId`, `areaId`, `seed`, `startInMs`, `elapsedMs`, `durationMs`, `roll`). It uses the existing Durable Object and WebSocket; there is no second server.
- Each client thins events with its own **Ambient Events** setting: it shows an event only if `roll < AMBIENT_MP_SHARE[level]` (off 0, low 1/3, normal 2/3, high all). Everyone who shows an event sees the same thing at the same time, because routes and sounds come from the shared `seed`.
- Late joiners and reconnects get the events that are still running, with `elapsedMs`, so the figure is already part-way along its route.
- No cancel message: clients cancel when the phase is not exploring, the round changes, the player is at the Exit Gate, or they have decided.
- Ghosts and jump scares keep 20 s apart on the server too (`ghostNear` / `noteScare`).
- Anomaly hints are read on the server only from `currentAnomalyId`; messages never contain an anomaly id or answer (tested).
- Clients validate every message with `parseWorldEventMessage` (strict).

## QA report (Phase 6)

- Full suite: 381 tests pass; game and server typecheck clean; production build OK.
- Real-browser check (built game, software rendering, one ghost + one NPC at once): average frame time 18.0 ms without events, 16.7 ms with events (no measurable cost); no console errors.
- First time a character model is shown there is a one-off hitch (about 0.28 s in software rendering) while the model loads and uploads. Later events have no hitch. A possible later improvement: call `AmbientCharacterPool.preload` while the player is in the tutorial.
- Reduce flashing: light plans in the `reduced` profile have no flicker or sharp drops (outage floor 55 %), ghosts fade slowly (>= 1.2 s) and never pop; covered by `ambientAtmosphere` and `ambientGhost` tests.
- Rules check (tests): no file in `src/ambient` imports anomaly, round, score or prop code; no event touches `submitDecision`; every event has `isAnomaly = false`; messages carry no anomaly data.
- Known limits (unchanged): mirrors are painted pictures (GE-06 is a glimpse), exit door is solid (GE-08 stands in front), a ghost directly behind the player's own model is hidden by it in third person, AE-07 door movement is sound only.

## People never pop in or out (fix after playtest)

A player reported NPCs appearing and vanishing for no reason, which looked like an anomaly. Now:
- Every NPC walks in through a door and leaves through one: its route starts and ends a few metres *behind* the wall (`OUTSIDE` in `NpcChoreography.ts`), so the fade happens out of sight.
- An NPC does not start if its entrance is within 8 m of the player, or in the same room within 15 m (the scheduler simply moves on). Ghosts are exempt: they are meant to appear.
- Events in the waiting area (NE-03, NE-09, NE-10) come in from the platform door; NE-02 patrols hall to platform door; NE-12 (renamed "Waiting for the Train") walks out and back.
- When the player reaches the Exit Gate, nearby people fade out over 1.5 s instead of 0.5 s.
- Multiplayer: a player who joins or reconnects more than 1.5 s into a person event does not see it (no figure appearing mid-route).
