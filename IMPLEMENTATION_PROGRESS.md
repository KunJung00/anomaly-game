# IMPLEMENTATION PROGRESS

Legend: DONE = implemented and validated as stated; PARTIAL = placeholder or incomplete; TODO = not started.

## Phase 0 — Audit and Planning
- PROJECT_AUDIT.md — DONE.
- Other design documents (GDD, TDD, level design, anomaly DB, asset register, multiplayer spec, test report) — DONE; GDD and TDD status lines refreshed to the current phase.

## Phase 1 — Web Foundation

| Task | Description | Status |
|---|---|---|
| A01 | Vite + TS project, dependencies, folders, bootstrap, README | DONE |
| P1-01 | Three.js renderer, scene manager, game loop, time | DONE (see validation) |
| P1-02 | Rapier world + fixed timestep | DONE (see validation) |
| P1-03 | Input manager | DONE |
| P1-04 | Player placeholder + Rapier character controller | DONE (placeholder model) |
| P1-05 | Third-person camera with collision | DONE |
| P1-06 | Greybox test environment | DONE (test geometry, not Map 001) |
| P1-07 | Debug overlay (F3) | DONE |

## P1-01 details

**Files created:** `src/core/Time.ts`, `src/core/GameLoop.ts`, `src/engine/Renderer.ts`, `src/engine/SceneManager.ts`, `PROJECT_AUDIT.md`, `IMPLEMENTATION_PROGRESS.md`.
**Files modified:** `src/app/Application.ts` (now wires renderer, scene, loop and a temporary static PerspectiveCamera, FOV 65).

**Validation actually executed:**
- `npx tsc --noEmit` — exit 0.
- `npm run build` — exit 0 (warning: 527 kB chunk from Three.js).
- Headless Chrome (software GL) loading the production build via `vite preview`: canvas created at 1280×720, WebGL context obtained, no JavaScript errors.

**Not verified:** visible output (the scene is empty, dark background only), behaviour on real GPU hardware, resize behaviour, automated unit tests (no test runner installed yet).

**Known limitations:** the camera is a temporary static camera; no content in the scene; `Time`/`GameLoop` have no automated tests yet.

**Next task:** P1-02 Rapier physics world (async init, fixed timestep).

## P1-02 details

**Files created:** `src/physics/PhysicsWorld.ts` (async Rapier init, fixed-step accumulator, max 5 sub-steps, `alpha`, `dispose`).
**Files modified:** `src/app/Application.ts` (async `init()`, physics stepped in the update callback, disposed on `dispose()`), `src/main.ts` (awaits `init()` before `start()`).

**Validation actually executed:**
- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Browser test (headless Chrome, dev server, module imported directly): half a step -> 0 steps; one full step -> 1; a 10 s delta -> capped at 5; a dynamic ball dropped from y=3 onto a fixed floor rests at y=0.4999 (radius 0.5) after 300 steps. No page errors.
- Production build still creates a canvas with a WebGL context and no JS errors after the async init.

**Not verified:** no automated test files (no runner installed; the browser test was a one-off script, not committed); behaviour on real hardware.

**Known limitations:** production JS bundle is ~4.9 MB (1.8 MB gzip) because `rapier3d-compat` embeds the WASM as base64. Code-splitting or another loading strategy is a later optimisation. No physics bodies exist in the game yet.

**Next task:** P1-03 Input manager.

## P1-03 to P1-06 details

**Files created:** `src/input/InputManager.ts`, `src/player/{PlayerConfig,PlayerModel,PlayerMovement,PlayerController}.ts`, `src/engine/CameraController.ts`, `src/world/GreyboxEnvironment.ts`.
**Files modified:** `src/app/Application.ts` (full wiring, hint overlay), `src/physics/PhysicsWorld.ts` (`syncQueries()`, per-step callback), `src/engine/Renderer.ts` (shadow maps on), `src/styles/main.css` (hint overlay).

**Controls:** W/A/S/D (or arrows) move, Shift sprint, mouse look after clicking the canvas (pointer lock), Esc releases the pointer. F3 toggles the debug overlay; Esc is bound as an action but only releases the mouse (pause menu is Phase 7).

**Validation actually executed (headless Chrome, simulated key events, Rapier real physics):**
- walk speed 3.0 m/s, sprint 5.0 m/s, stops to 0 when keys released; diagonal (W+D) 3.0 m/s (normalised).
- South boundary wall: player stops at z = 19.64 (wall face 20, radius 0.35); never leaves the floor (y 0..0.01).
- Drop from y = 5 lands on the floor (y = 0.01, grounded).
- Stairs (five 0.2 m steps): player climbs to the 1.0 m platform (max y 1.011).
- 2 m doorway: passes through and stops at the inner far wall (z = 4.56); beside the doorway the solid wall stops the player (z = 10.56).
- Camera in open space: distance 4.0 m, height 1.995 m above feet; behind a wall the distance shrinks (1.08 m) and the camera stays inside the room; with minimum pitch it stays above the floor.
- Keys are cleared on window blur.
- `npx tsc --noEmit` exit 0; `npm run build` exit 0.
- Real screenshots of the production build taken with keyboard and mouse input (pointer lock worked in headless Chrome).

**Bug found and fixed during validation:** a downward push while grounded stopped the character from climbing steps (stuck at 0.11 m); it was removed (snap-to-ground keeps contact). Autostep min width must stay at 0.1 (0.01 fails).

**Not verified / limitations:**
- These checks were temporary scripts, not committed automated tests (no test runner yet; harness deleted).
- Real-GPU performance not measured (software rendering ran ~15 fps, which says nothing about real hardware).
- Camera collision is a single centre ray; thin geometry at the sides of the camera can still clip near the near plane.
- The player model is a placeholder capsule.
- Game-over / respawn when falling out of the world is not implemented (the greybox is enclosed).
- Gamepad, touch and key rebinding are not implemented.
- Not tested in Firefox or Edge.

**Next task:** P1-07 Debug overlay (F3).

## P1-07 details

**Files created:** `src/debug/DebugOverlay.ts`.
**Files modified:** `src/app/Application.ts` (creates the overlay, toggles on F3, feeds stats), `src/engine/Renderer.ts` (`info` accessor), `src/player/PlayerController.ts` (`horizontalSpeed`), `src/styles/main.css`.

**Shows:** FPS and frame time, player position, speed and grounded state, camera yaw/pitch/distance, draw calls, triangles, geometry and texture counts, pointer-lock state. Hidden by default; text refreshes 4 times per second.

**Validation actually executed:** `npx tsc --noEmit` exit 0; `npm run build` exit 0. Headless Chrome on the production build: overlay hidden at start, F3 shows it with live values (player z changed 12.00 -> 7.64 after walking), second F3 hides it, no page errors, screenshot taken. Greybox scene measured 47-49 draw calls, ~960-984 triangles (target < 150 draw calls).

**Not verified:** FPS numbers in the sandbox come from software rendering (14-20 fps) and are not representative of real hardware. Memory and physics-step counts are not shown.

## Phase 1 status

All seven Phase 1 items (A01, P1-01 to P1-07) are implemented and validated as described above. Open items before calling Phase 1 fully closed: real-GPU and Firefox/Edge checks, and the 4.9 MB bundle (embedded Rapier WASM). Automated tests are now done (Vitest, approved; `npm test` 190 tests pass).

**Next phase:** Phase 2 — Map Greybox (areas A–H, connectivity, spawn, exit, collision), which first needs LEVEL_DESIGN_MAP_001.md with the exact floor plan and coordinates.

## Phase 2 — Map Greybox (DONE, greybox only)

| Task | Description | Status |
|---|---|---|
| P2-01 | `StationLayout.ts`: areas, walls, openings, spawn, exit (single source of truth) | DONE |
| P2-02 | `StationBuilder.ts`, `AbandonedStation.ts`, `GameMap` interface, `GreyboxLighting.ts`; area name in debug overlay; `?map=greybox` loads the Phase 1 test room | DONE |
| P2-03 | Navigation tests, floor plan rendered from the real scene, `LEVEL_DESIGN_MAP_001.md` | DONE |

**Files created:** `src/world/GameMap.ts`, `src/world/GreyboxLighting.ts`, `src/world/maps/abandoned-station/{StationLayout,StationBuilder,AbandonedStation}.ts`, `LEVEL_DESIGN_MAP_001.md`, `docs/floorplan_MAP_001.png`.
**Files modified:** `src/app/Application.ts` (loads MAP_001 by default), `src/world/GreyboxEnvironment.ts` (implements `GameMap`, shared lights), `src/debug/DebugOverlay.ts` (area name).

**Validation actually executed:** `npx tsc --noEmit` exit 0; `npm run build` exit 0; headless Chrome with real Rapier physics (temporary scripts, deleted afterwards): door graph connects all 8 areas; the player physically walked to the centre of every area B-H through the intended doors; sealed main entrance, locked exit gate, glass service window and platform-edge barrier all stop the player; 32 push tests (4 directions from each area centre) found no escape and no fall. Page errors: none. In-game screenshots taken.

**Not verified / limitations:** greybox boxes only (no ceilings, door leaves, props, final materials or lighting); furniture, anomaly-target and lighting positions are not defined yet (see LEVEL_DESIGN_MAP_001.md section 6); the checks were temporary scripts, not committed automated tests; draw calls are already 89-105 for bare walls and floors (target < 150 for the finished map), so Phase 3 must use instancing/merging; performance on real hardware not measured; the reference image's 10-anomaly table differs from the specification's 24 anomalies (the specification is treated as authoritative until told otherwise).

**Next phase:** Phase 3 — Environment Art (materials, modular architecture, props, lighting).

## Phase 3 — Environment Art (IN PROGRESS: slice 1 of several)

| Task | Description | Status |
|---|---|---|
| P3-01 | Material library + procedural textures (concrete, tile, paint), ceilings, static geometry merged per material, UV scaling | DONE |
| P3-02 | Per-area lighting (11 point lights, flicker in Waiting Area, pulsing emergency light at Exit Gate), 17 instanced ceiling fixtures, fog and dark atmosphere | DONE (tuned by eye on software rendering only) |
| P3-03 | Props (benches, ticket machines, clocks, signs, posters, bins, cabinets, panels, pipes, tools, mirrors, sinks, stalls, screens) with stable Target IDs | DONE (procedural v1; mirror is a placeholder) |
| P3-04 | Remaining architecture modules (door leaves, turnstiles, pillars) | DONE as static modules: 7 open door leaves added; turnstiles and pillars were built in P3-03; nothing animates |

**Files created:** `StationTextures.ts`, `StationMaterials.ts`, `StationLighting.ts` (in `src/world/maps/abandoned-station/`), `ASSET_REGISTER.md`.
**Files modified:** `StationLayout.ts` (floor surfaces, wall styles, ceilings), `StationBuilder.ts` (rewritten: merged batches, ceilings, UV scaling), `AbandonedStation.ts`, `GameMap.ts` (atmosphere, update), `SceneManager.ts` (`setAtmosphere`), `Application.ts` (applies atmosphere, calls map update), `LEVEL_DESIGN_MAP_001.md`.

**Validation actually executed:** `npx tsc --noEmit` exit 0; `npm run build` exit 0; no console or page errors. Headless Chrome with real physics (temporary script, deleted): all 7 routes B-H walked through the doors again; sealed entrance/exit gate, glass window and platform edge still stop the player; 32 push tests, no escapes; camera at maximum pitch stays below the ceiling (y 3.57 < 3.8). Draw calls measured in game: 22-24 (was 89-105 before merging); 13 merged architecture meshes; 11 point lights. Screenshots taken.

**Not verified / limitations:** lighting levels were judged on software-rendered screenshots, not on a real display or GPU; shadows are off (no shadow-casting light) so the player has no shadow; textures are simple 256 px procedural ones; the entrance room (6 x 5 m) is tight for the third-person camera, which pulls in to ~1.6 m at the spawn; no props yet, so rooms are empty; draw-call budget will grow with props (instancing planned); no automated tests committed.

### P3-03 details

**Files created:** `src/world/props/FaceTextures.ts`, `PropTypes.ts`, `PropRegistry.ts`, `src/world/maps/abandoned-station/StationProps.ts`.
**Files modified:** `AbandonedStation.ts` (builds, adds and disposes props), `ASSET_REGISTER.md`, `LEVEL_DESIGN_MAP_001.md`.

**Validation actually executed (headless Chrome, real physics, temporary script, deleted):** `npx tsc --noEmit` 0; `npm run build` 0; no console/page errors. 79 placements = 79 registry entries; Target IDs unique and match `STATION_[A-Z0-9_]+`; every prop's centre lies in its declared area (one intentional exception: `STATION_TRACK_PLATFORM_01` in the track bed beyond area G); every face prop has its face content; `setActive` hides a prop and disables its collider and restores both; a duplicate ID throws. Routes from spawn to B, C, D, E, F, G, H all reached (waypoints changed because of the new hall pillars). Pushing the player straight into each of the 41 collidable props from its +Z side: no player ended inside a prop. Rendered shots of all 8 areas: 20-86 draw calls per view (budget 150), 3.4-5.1k triangles. Screenshots reviewed.

**Not verified / limitations:** the push test only approaches each prop from one side; draw calls were measured in a harness scene with a fixed camera, not during live play; props do not animate (turnstile arms, flicker of signs are static); mirror has no reflection; shadows still off; sign legibility judged on software-rendered 1280x720 images; no automated tests committed.

### P3-04 details

**Files modified:** `PropTypes.ts` (`doorLeaf` type, `PROP_DOOR_LEAF`), `StationProps.ts` (7 placements `STATION_DOOR_A_B`, `_B_C`, `_B_D`, `_B_F`, `_E_B`, `_D_G`, `_G_H`).
**Decision taken (change if you disagree):** leaves are shown open, swung 90 degrees against a side wall, with no collider, so walkable routes are unchanged. Closed doors would need an interaction system, which is not in scope yet.
**Validation executed (temporary headless script, deleted):** tsc 0; build 0; no console errors; 86 placements = 86 registry entries, IDs unique; all 7 routes B-H still reached; screenshots of 3 doors reviewed (draw calls 30-60).
**Limitations:** leaves have no collider, so the player visually passes through them if walking into one (the 2.9 m leaf of A-B is the largest); no door animation; turnstile arms do not move.

**Next:** Phase 4 (anomaly system) using Target IDs, unless you want Vitest/tests first.

## Test setup (approved by the user)

Vitest added as a dev dependency; run with `npm test`. Committed tests (`tests/unit/`): `layout.test.ts` (8 areas, door graph reaches all areas, 7 door links, spawn in A, exit in H, area centres) and `props.test.ts` (unique well-formed Target IDs, spec IDs present, props inside their declared areas, face content present, geometry builds for every prop type). **Executed: 2 files, 10 tests, all passed.** These cover data only; physics/walking and rendering checks are still done with temporary headless-Chrome scripts, not committed.

## Decisions recorded

- Phase 4 uses the **24 anomalies (AN001-AN024)** from the specification, not the 10 in the reference image.
- Door leaves stay open and collider-free for now; opening/closing comes later with an interaction system.

## Phase 4 — Anomaly System (IN PROGRESS)

| Task | Description | Status |
|---|---|---|
| P4-01 | Anomaly data layer: types, 24 definitions AN001-AN024, difficulty formula, static validator, `ANOMALY_DATABASE.md` | DONE (data only) |
| P4-02 | Normal-state management and behaviours (apply / restore / verify) | DONE for the 14 enabled anomalies (not yet wired into gameplay) |
| P4-03 | Spawner pipeline (select, validate, conflicts, rounds) | DONE (see P4-03 details) |
| P4-04 | Missing targets/systems for the 10 disabled anomalies | DONE (all 24 enabled, see P4-04 and audio) |

**P4-01 files created:** `src/anomalies/AnomalyTypes.ts`, `Difficulty.ts`, `AnomalyDatabase.ts`, `AnomalyValidator.ts`, `tests/unit/anomalies.test.ts`, `ANOMALY_DATABASE.md`.
**Files modified:** `PropTypes.ts` (counter, toilet stalls, pipes and rail track became targetable; counter got the `audio` tag), `StationProps.ts` (Emergency exit sign at Exit Gate now has an up arrow, needed as the baseline for AN024).
**Validation executed:** `npx tsc --noEmit` 0; `npm run build` 0; `npm test`: 3 files, 19 tests passed (24 IDs in order, 8 categories, category spot-checks, validator passes for all enabled anomalies, validator catches a missing target and an unsupported tag, difficulty formula 0/100/20 cases and range check). Rendered the Exit Gate sign: arrow visible, no console errors.
**Results:** 14 of 24 anomalies enabled in data. 10 disabled with reasons: AN006 (no floor target), AN008/AN015/AN018 (need audio, Phase 7), AN013 (needs water effect + audio), AN014 (mirror has no reflection), AN019 (no spare pillar), AN021 (no figure model), AN022 (no alternate track layout), AN023 (exit gate is sealed architecture, not a prop).
**Limitations:** nothing is applied in-game yet, so no anomaly has been seen by a player; scores/weights/min rounds are my estimates; difficulty label bands are an assumption; static validator only checks data against the placement table, not live scene objects.

### P4-02 details

**Files created:** `src/world/props/PropState.ts`, `src/anomalies/AnomalyBehavior.ts`, `src/anomalies/AnomalyManager.ts`, `tests/unit/anomalyManager.test.ts`.
**Files modified:** `PropTypes.ts` (body `variants`: turnstile "open", electrical cabinet "open"), `StationProps.ts` (`applyPatch`, `normalPatch`, `restoreNormal`, `mismatches`, `isNormal`, `nonNormalTargets`; face material creation split out).
**How it works:** the normal state of a prop is derived from its placement. An anomaly applies a patch (visible, yaw offset, body variant, face content). The manager verifies by reading the real scene objects (visibility, collider, rotation, geometry, face material), rolls back if verification fails, refuses conflicts (same conflict group or same target), and `reset()` restores all and checks that no target anywhere is left changed.
**Validation executed:** tsc 0; build 0; `npm test` 4 files, 26 tests passed (behaviour exists exactly for enabled anomalies; patches differ from normal and use only existing variants/faces; activate/restore for all 14; refusals; conflict; rollback on failed verification; reset). Headless Chrome on the real scene (temporary script, deleted): all 14 activated, changed the target, deactivated and returned to normal one by one; all 10 disabled anomalies refused; all 14 together then `reset()` left 0 non-normal targets; hidden bench also disabled its collider and got it back. Before/after screenshots reviewed for AN001, AN002, AN004, AN009, AN010, AN016, AN024; no console errors.
**Limitations:** nothing calls the manager during play yet (no spawner, no round, no player decision), so a player cannot see these anomalies in the game; AN001 (turnstile arms fold upright) and AN003 (camera yaw +90 degrees) were checked in state but AN001's visual change is subtle; AN005/AN011/AN012/AN017/AN020/AN003/AN007 were verified by scene state, not by looking at each; no animation (changes are instant); Vitest tests use an in-memory stand-in for the scene, the real scene was checked only in the browser script.

### P4-03 details (anomaly spawner)

**Files created:** `src/core/Random.ts` (seedable PRNG), `src/anomalies/AnomalySpawner.ts`, `tests/unit/anomalySpawner.test.ts`.
Pipeline: candidates (enabled, round window, multiplayer flag, activatable) -> weighted pick by `spawnWeight` (independent of difficulty) -> `AnomalyManager.activate` (conflict, apply, verify, register); if a candidate fails the next weighted pick is tried. **Executed:** 7 spawner tests passed (round/enabled filtering, reproducible with a seed, weights followed over 3000 draws, failing candidate skipped, total failure reported, nothing left active).

## Phase 5 — Core Gameplay (single player DONE; multiplayer rules not yet)

| Task | Description | Status |
|---|---|---|
| P5-01 | `GameRules`, `DecisionManager`, `RoundManager` (pure logic) | DONE |
| P5-02 | `GameController`, `GameHud`, wiring in `Application`, player teleport, input actions | DONE for single player |

**Defaults (my choice, configurable, not in the specification):** 8 rounds to complete, 60% of rounds contain an anomaly, 3 lives, wrong decision = lose a life, decisions only in the Exit Gate area. Other consequences supported: `resetProgress`, `endGame`. Anomaly difficulty stage = progress + 1 (so `minRound` means progress stage).
**Flow:** round starts -> environment reset and verified -> maybe spawn one anomaly -> player explores -> walks to area H -> presses 1/2 -> feedback (reveals the anomaly name only now) -> Enter -> player returns to spawn, next round; session ends on win/lose, Enter restarts.
**Files created:** `src/gameplay/GameRules.ts`, `DecisionManager.ts`, `RoundManager.ts`, `GameController.ts`, `src/ui/GameHud.ts`, `tests/unit/gameplay.test.ts`.
**Files modified:** `Application.ts` (builds the controller on MAP_001, QA URL overrides, test hook), `InputManager.ts` (actions 1, 2, Enter), `PlayerController.ts` / `PlayerMovement.ts` (`teleport`), `main.css`, `README.md`.
**Validation executed:** tsc 0; build 0; `npm test` 6 files, 46 tests passed (judge rule, rules validation, round start/reset, answer not in public state, correct/wrong decisions, lose at 0 lives, win, resetProgress, endGame, no-anomaly round, failed spawn, decision only while exploring, reproducible seed, restart). **Real browser (headless Chrome, production build, real keyboard input walking spawn -> A, B, D, G, H):** lose flow (1 life, wrong decision -> Game over screen with anomaly name) and win flow (2 rounds, 2 lives: correct, wrong -> life lost, continue -> player back at spawn and environment reset, correct on a no-anomaly round -> "won", progress 2/2). No console errors. Screenshots reviewed.
**Not verified / limitations:** only the happy/lose paths were walked in the browser, not every decision combination; HUD is plain text (no crosshair, interaction prompt, player list or pause menu yet, Phase 7); the player still sees no sign that a decision area exists except the on-screen prompt; difficulty/pacing numbers are untested guesses; only 14 of 24 anomalies can occur; multiplayer (Phase 6) is not started; `?test=1` hook exposes answers by design for QA.

### P4-04 and audio (all 24 anomalies)

**Done:** the 10 anomalies that were disabled are now implemented. New/changed props: transparent floor overlay (AN006), painted mirror reflection with a figure variant (AN014), hidden extra platform pillar (AN019), hidden human-like figure (AN021), warped track variant (AN022), exit gate panels with an open variant (AN023), running-water sink variant (AN013). Props can now start hidden (`startHidden`), faces can lie flat/transparent. Audio system (`src/audio/*`, `AnomalySounds.ts`) gives sound-only anomalies AN008, AN015, AN018 and sound to AN013, AN016, AN023; ambient loops and a round-start chime play in game. Sound-only anomalies are refused when no audio system exists.
**Decisions taken (change if you disagree):** SND009 (knock) and SND010 (water flow) were added to the library because the specified eight have no knocking or running water; AN015 reuses SND003; anomalies last until the round ends (`duration` is not used); AN023 only looks open (the exit stays sealed); AN014 uses a painted reflection since real reflections are not built; AN006 scores lowered after seeing it.
**Validation executed:** tsc 0; build 0; `npm test` 7 files, 64 tests passed (adds sound library: valid, audible, deterministic samples, loop ends, ids used exist; manager with sounds: start/stop, accompaniment, refusal without audio, rollback when a sound fails to start). Real scene in headless Chrome (temporary script, deleted): all 24 activated individually (changed target or started cue), deactivated back to normal and silent; all 24 together (21 targets non-normal, 3 sound-only), `reset()` left 0 non-normal; hidden figure and extra pillar hidden with colliders off in the normal state; AudioContext state "running" after a click; before/after screenshots reviewed for AN006, AN014, AN019, AN021, AN022, AN023, AN013; no console errors.
**Not verified / limitations:** nobody has listened to the sounds (headless test, and all are rough synthesised placeholders); positional audio and volume balance are untested by ear; SND008 is a chime, not an announcement; AN021 is a box figure; AN023 gate "opening" reveals a pale panel in front of the still-sealed wall; the ambient/anomaly sounds were not mixed or level-tuned; the 24 anomalies have not been played in full rounds, only through seeded rounds.

### UI phase (spec section 13)

**Done:** `src/ui/Settings.ts`, `src/ui/MenuSystem.ts`; main menu, Play menu, Multiplayer placeholder, Settings, Credits, Pause menu; crosshair and player list in the HUD; menu/play/pause modes in `Application`; settings wired to audio (master + new SFX bus), mouse sensitivity and render resolution; `AudioSystem.setSfxVolume/setPaused`, `InputManager.lockPointer/unlockPointer/onPointerLockLost`, `GameController.restart/setHudVisible`, `GameController.dispose` now resets anomalies; `tests/unit/settings.test.ts`.
**Decisions taken (change if you disagree):** audio now unlocks on the Start/Resume click only; the music slider is stored but has no effect (no music exists); graphics quality only caps the pixel ratio (1 / 1.5 / 2); render scale 50-100%; the decision prompt doubles as the interaction prompt; the multiplayer screen is layout only; ambient sound starts only when a game starts; Esc during play pauses (the round has no timer, so nothing else needs pausing).
**Validation executed:** tsc 0; build 0; `npm test` 8 files, 69 tests passed; headless-Chrome UI script and win/lose E2E through the menu (details in TEST_REPORT.md).
**Not verified / limitations:** see TEST_REPORT.md ("Not tested"); placeholder logo (text); no map selection beyond the one map; no key rebinding; visuals are plain DOM styling; the multiplayer lobby has no behaviour until Phase 6.

### Phase 6 — Multiplayer (started)

**Approved by the user:** decision rule A (everyone decides, majority of correct = team correct, ties wrong, shared lives/progress); server picks the anomaly from data + seed and clients verify/report failure; deployment is wanted (needs the user's Cloudflare account, see MULTIPLAYER_SPECIFICATION.md section 15). `wrangler` not installed yet.

**P6-01 done:** `src/multiplayer/messages/Messages.ts` (protocol v1 types, `parseClientMessage` validator, `sanitizeName`, room code generation/normalisation), `tests/unit/messages.test.ts`. Spec updated. Validation executed: tsc 0; `npm test` 9 files, 79 tests passed.
**Not done / limitations:** only message shape validation exists. Map bounds, speed and phase checks belong to the room logic (P6-02/03). Nothing runs over a network yet. Server message types are declared but not validated (the server produces them). Deployment not started.

**P6-02 done:** `src/multiplayer/Room.ts` (pure class, time and token generation injected: join, token authentication, disconnect/reconnect with 60 s grace, leave, ready, start rules, host handover, lobby expiry, empty-room expiry after 5 min, snapshot without tokens), `tests/unit/room.test.ts` (14 tests). A real bug was found by the tests (room expiry ignored the moment the last player disconnected) and fixed. Validation executed: tsc 0; `npm test` 10 files, 93 tests passed.
**Limitations:** nothing runs over a network; the game-phase logic for several players (rounds, majority decision, abandoned game) is not written yet; the 60 s / 5 min values are my defaults.

**P6-03 done:** `src/multiplayer/MultiplayerGame.ts` (rule A, server-side weighted anomaly pick from data + seed with no scene, decision validation, timeout 90 s, abandon 60 s, majority-to-continue, `anomalyFailed` respawn up to 3 times then a round without anomaly), `tests/unit/multiplayerGame.test.ts` (19 tests). `RoundManager` got two additive members (`respawn()`, `currentAnomalyId`); singleplayer behaviour unchanged (all earlier tests still pass). `Messages.ts`: `WorldChange` is now `{kind:'anomaly', anomalyId, targetId}` and `RoundStartMessage` has `revision`.
**Decision for you (information leak, see spec section 8):** `roundStart` contains the anomaly id of the round, because only the client has the prop layout needed to build the change. A modified client could therefore read the answer from the network before the decision. A normal player cannot. Making the server send ready patches would close this and needs the prop layout on the server; I did not do it without asking.
**Validation executed:** tsc 0; build 0; `npm test` 11 files, 113 tests passed.
**Limitations:** the server-side check that a player is at the Exit Gate (`inGate`) is an input here; computing it from validated positions is part of P6-04. The 90 s / 60 s values are my defaults. Not run over any network yet.

**P6-04 done:** `src/multiplayer/RoomServer.ts` (platform-independent: join, hello/reconnect, lobby, game, movement validation, rate limits, idle/abandon/expiry timers), `server/worker.ts` (HTTP API `POST /api/rooms`, `POST /api/rooms/:code/join`, WebSocket `/ws/:code` with Origin check, static game from `dist` through the `ASSETS` binding), `server/RoomDurableObject.ts`, `server/tsconfig.json`, `wrangler.toml` (SQLite-backed Durable Object, `run_worker_first` for `/api/*` and `/ws/*`), `tests/unit/roomServer.test.ts` (19 tests). Installed dev dependencies `wrangler`, `@cloudflare/workers-types`. Scripts: `npm run server` (local Worker on port 8787), `npm run typecheck:server`. Small refactor: type `FaceContent` moved to `src/world/props/FaceContent.ts` (re-exported from `FaceTextures.ts`) so the server code does not pull in browser types. `MultiplayerGame.setConnected(false)` now resolves a round when all remaining players had decided (found while writing the server).
**Validation executed:** tsc 0; `tsc -p server/tsconfig.json` 0; build 0; `npm test` 12 files, 132 tests passed; end-to-end against `wrangler dev --local` (see TEST_REPORT.md).
**Limitations:** state lives in the Durable Object's memory: while any WebSocket is open it stays loaded, but if every player is disconnected long enough for Cloudflare to unload it, the room is lost (persisting the state to DO storage would fix it; not done). Movement validation checks speed, height and station bounds, not walls. No rate limit on room creation/join HTTP calls. Names are not unique across rooms by design. Deployment not done (needs the user's Cloudflare account).

**P6-05 done:** `src/multiplayer/NetworkClient.ts` (WebSocket wrapper: hello, ping, reconnect), `src/multiplayer/RoomClient.ts` (HTTP create/join, state for the UI, session kept in sessionStorage for reloads), the Multiplayer screen in `MenuSystem` (name, Create Room, room code, Join Room, player list with host/you/disconnected tags, Ready, Start for the host, Leave, connection status, error messages), wiring in `Application` (reload returns to the room), `vite.config.ts` (dev proxy of `/api` and `/ws` to port 8787), `tests/unit/roomClient.test.ts` (16 tests), CSS.
**Validation executed:** tsc 0; build 0; `npm test` 13 files, 148 tests passed; two-browser lobby run (TEST_REPORT.md).
**Limitations:** after the game starts the screen only says it has started: the shared 3D game, remote players and multiplayer HUD are the next task (P6-06). The singleplayer path and its tests are unchanged. A player who is in a room can still start a singleplayer game from the Play menu; the room is kept.

**P6-06 done:** `src/multiplayer/MultiplayerSession.ts` (client side of a running game: applies server rounds/anomalies, reports `anomalyFailed`, sends movement at 15 Hz with keepalive, sends decisions/continue, builds the HUD view, handles corrections, finish), `src/multiplayer/RemotePlayers.ts` (placeholder capsule avatars with smoothing), wiring in `Application` (multiplayer takes over the singleplayer anomaly manager, own HUD, pause keeps the network running, quitting leaves the room and resets the world), "Enter Game" button in the lobby (needs a click for the mouse), protocol additions (`welcome` carries `totalRounds` and `startingLives`, `feedback` carries `correctVotes` and `voters`), HUD extras (note, players line, team vote, multiplayer hints), objective line moved down to avoid overlap, QA hook `window.__remote` with `?test=1`, `tests/unit/multiplayerSession.test.ts` (15 tests).
**Validation executed:** tsc 0; server tsc 0; build 0; `npm test` 14 files, 163 tests passed; two-browser game run (TEST_REPORT.md).
**Limitations:** avatars are plain capsules without names or animation; a player who is mid-singleplayer when a room starts is sent to the menu; sounds of anomalies depend on the player having unlocked audio (the Enter Game click does); the round timer of 90 s after the first decision exists on the server but the HUD does not show a countdown; reconnection in the middle of a game was only tested at the server level (not with a browser reload during a round).
**Next (P6-07):** reconnect/disconnect/cleanup tests in the browser (reload during a round, a player returning), more players (3-4 browsers), a round with a real anomaly across browsers, then update all docs; then deployment (P6-08).

- Characters: 6 procedural GLBs built (see ASSET_REGISTER.md); not wired into the game.

## Characters in the game
- 7 procedural GLB characters are loaded in the game (`public/characters/`, copied from `assets/characters/`). Menu: Play and Multiplayer screens have a Character picker (stored in settings, `character`).
- `PlayerModel.setCharacter` shows the GLB (placeholder capsule until loaded); `CharacterModel` plays Idle/Walk/Run by speed (the Turn clip is not used). Remote players: the chosen id is sent in the create/join HTTP body, validated by `Room.join`, and shared in `LobbyPlayer.character`; `RemotePlayers` shows the model per player.

## Languages (English / Thai) — approved by the user; scope: UI, HUD, anomaly names, in-scene signs
- **I18N-1 done:** `src/i18n/` (`I18n.ts` with `t()`, `setLanguage`, fallback to English then key, `{param}` placeholders; `en.ts` is the key list, `th.ts` must match), `language` added to `Settings` (default `en`, sanitized, saved in localStorage), a Language dropdown in the Settings screen (labels "English" / "ไทย"), `Application` applies it and sets `<html lang>`. Only 2 keys exist so far (Settings title and the Language label), so switching currently changes just those.
- **Validation executed:** tsc 0, server tsc 0, build 0, `npm test` 16 files / 174 tests passed (new `i18n.test.ts`: key parity en/th, translation and fallback, placeholders, change notification, settings storage).
- **Not verified:** the dropdown in a real browser (not run this task). Thai text is written by the assistant and not reviewed by a native speaker. Thai on canvas signs needs a Thai-capable font (I18N-4).
- **Next:** I18N-2 (menus, HUD, errors, character names), I18N-3 (24 anomalies), I18N-4 (in-scene signs, AN002/AN009 patches).

### I18N-2 to I18N-4 done (English / Thai, all scopes the user approved)
- **I18N-2 (UI/HUD):** every string of the menus (main, play, multiplayer lobby, credits, pause, settings), the in-game hint, the HUD (status, objective, prompt, result and end panels), the multiplayer HUD lines (waiting, players, team vote, hints), the multiplayer error texts (by server error code; the server's own English message stays only as fallback) and the character names now go through `t()`. `GameHud` also repaints the "Players" line in the current language (bug found in the browser check and fixed).
- **I18N-3 (anomalies):** 24 anomaly names in `en.ts`/`th.ts`, shown on the result panels by anomaly id (`anomalyName`), so multiplayer players with different languages each see their own language (the server's English `anomalyName` is only a fallback). The `description` field is not shown anywhere in the game, so it was not translated.
- **I18N-4 (3D text):** prop face content keeps its English text (anomaly patches and state checks unchanged); `src/i18n/sceneText.ts` maps each English text to Thai and `FaceTextures` paints the translated text with a Thai-capable font stack. `StationProps.refreshFaceTextures()` repaints all faces; `Application` calls it only when the language really changes. AN002 shows a misspelled Thai station name (missing "ร") as its wrong state; the AN009 price change needs no translation.
- **New/changed files:** `src/i18n/{I18n,en,th,sceneText,labels}.ts`; changed `MenuSystem`, `GameHud`, `MultiplayerSession`, `RoomClient`, `FaceTextures`, `StationProps`, `AbandonedStation`, `GameMap`, `Application`, `Settings`, README; tests `i18n.test.ts`, `i18nContent.test.ts`, one test added to `roomClient.test.ts`.
- **Not translated (decision):** F3 debug overlay, server-side English messages in logs/HTTP bodies, `ANOMALY_DATABASE.md` and other documents, the `title` of index.html.
- **Limitations:** Thai wording is by the assistant, not reviewed by a native speaker; Thai on 3D signs needs a Thai font on the player's device (Windows/macOS/Android/iOS have one; no font is bundled); an error text already shown in the multiplayer screen stays in the old language until the next message; the Thai multiplayer lobby and room screens were not run in a browser.

## Security-1 — roundStart no longer carries the anomaly id (done)
- **Decision (user):** server sends finished patches plus a decoy in rounds without an anomaly (MULTIPLAYER_SPECIFICATION.md section 8).
- **New:** `src/world/maps/abandoned-station/StationPlacements.ts` (placements moved out of `StationProps.ts`, no run-time Three.js import; `StationProps` re-exports them), `src/anomalies/AnomalyPatches.ts` (`normalPatchOf`, `anomalyChange`, `decoyChange`), `AnomalyManager.applyChange` (apply, verify, sound, restore on failure; `reset()` also restores changed targets), `MultiplayerGame.currentAnomalyId` (server only).
- **Changed:** `WorldChange` is `{kind:'change', targetId, patch (complete), cue}`; `roundStart.world` always has exactly one change; `MultiplayerGame.roundStart()` builds it from data (decoy from its own RNG stream, cached per round and revision); `MultiplayerSession` applies changes without knowing whether one is a decoy. Singleplayer is unchanged (`activate`).
- **Validation executed:** `npx tsc --noEmit` 0; `tsc -p server/tsconfig.json` 0; `npm run build` 0; `wrangler deploy --dry-run` bundles without Three.js; `npm test` 18 files / 189 tests passed (new `worldChanges.test.ts`). Real scene in headless Chrome (`?test=1`, temporary scripts outside the project): all 24 server changes applied and verified, 21 left the target changed and 3 (sound-only) did not, 24 decoys applied and left nothing changed, `reset()` ok.
- **Limits (see spec section 8):** a modified client still has the whole map, so it can diff a patch against the normal state, and it sees the `cue` of sound anomalies. Not run over a real network with two browsers after this change; the reconnect bug found in P6-07 is untouched.

## Fix — reconnect/reload during a round (done)
- **Cause (found by reading the server):** after a page reload the client numbers its `move` messages from 0 again, but `RoomServer.handleMove` ignores any `seq <= pose.seq` (the old, higher number) without a reply. The reloaded player stood still for the server, was never "in the gate", and every decision was refused or never counted, so the round could not resolve. This explains both P6-07 symptoms (player stuck at about (13.6, -7), no `correct` messages, no feedback). It was not specific to anomaly rounds; it depends on how many moves were sent before the reload.
- **Fix:** `RoomServer.resumePose` runs on every hello while a game exists: sets `pose.seq = -1`, `pose.at = now` and sends `correct` with the last accepted position, so the client resumes where it was.
- **Validation executed:** new unit test (reloaded client restarts at seq 0, resumes at the corrected position, decides at the gate, round resolves); `npm test` 18 files / 190 tests passed; tsc and server tsc 0. Real Worker (`wrangler dev --local`, Node WebSocket script, temporary): walked half way, closed the socket, reconnected with seq from 0: got welcome, roundStart, decisionProgress, correct at (10, -4), walked on and the decision at the gate was accepted.
- **Not verified:** the same flow with real browsers and a real GPU; a player who reloads while standing on the feedback screen (the existing unit test covers the server messages only).

## P6-07 status (scripted part done, browser part open)
- Scripted room checks passed (create/join/start, drop with seat kept, reconnect within 60 s with the same player id, host handover after 60 s, empty room removed by 4 min). Details in TEST_REPORT.md.
- Open: reload in an anomaly round in a real browser (the cause of the failed runs is fixed, see "Fix — reconnect/reload" above, but it was only checked with unit tests and a real Worker, not with browsers), 3-4 browser full rounds, Thai multiplayer screens in a browser.
- Still not started: P6-08 Cloudflare deployment (the user runs `wrangler login` and `wrangler deploy` on their own account).

## Rooms: leave button and no automatic join (done)
- **Problem:** opening the page re-entered the room kept in `sessionStorage`; "Leave Room" only existed deep inside the Multiplayer screen; leaving only closed the socket, so the seat stayed as a "disconnected" ghost for 60 s (it counted toward the 4 players); "Back" left the player silently in the room.
- **Design:** (1) the game never joins a room by itself; a room kept from before a reload is offered on the main and Multiplayer screens as "Rejoin room XXXX" / "Do not rejoin"; (2) while in a room the main menu shows "You are in room XXXX" and a Leave Room button; (3) the room screen has Leave Room with a note, and "Main Menu (stay in room)" instead of an ambiguous Back; (4) the pause menu says "Leave Room and Quit to Main Menu" while in a room; (5) new `leave` message: the server frees the seat at once in the lobby (host passes on), in a running game the seat stays as disconnected.
- **Files:** `Messages.ts`, `RoomServer.ts` (`leave`), `RoomClient.ts` (`leave` sends it, `storedRoomCode`, `forgetStoredSession`), `MenuSystem.ts`, `Application.ts` (no auto resume), `en.ts`/`th.ts`.
- **Validation executed:** tsc 0, server tsc 0, build 0, `npm test` 18 files / 195 tests passed. Real browser (headless Chrome, `wrangler dev --local`, temporary script): opening with a stored session showed the main menu with Rejoin and not the room; Rejoin entered the room; Main Menu (stay) showed "You are in room"; Leave Room returned to a clean main menu, cleared the stored session, and the old token was refused by the server.
- **Not verified / limits:** Thai text of the new lines was not looked at in a browser; "Do not rejoin" only forgets locally (that seat expires on the server after 60 s); a player who closes the tab (no Leave) still keeps the seat for 60 s; not deployed yet.

## Intro: story and how to play (done)
- **What:** before the first singleplayer game on a device, "Start Game" shows a 4-page intro (story, goal, controls, deciding) with Next / Previous / Skip; the last page starts the game. Seen/skipped is stored in localStorage (`anomaly-game.introSeen`). The main menu has "How to Play" to replay it (last button closes it). English and Thai.
- **Files:** `src/ui/Intro.ts`, `MenuSystem.ts` (`intro` screen), `en.ts`/`th.ts` (`intro.*`, `menu.howToPlay`), `main.css`, `Application.ts` (passes storage), `tests/unit/intro.test.ts`.
- **Validation executed:** tsc 0, build 0, `npm test` 19 files / 197 tests passed.
- **Limits:** the story text is a draft written by the assistant (the GDD has no story); the intro was not looked at in a browser; it is not shown before multiplayer games; it is plain text pages, not an animated 3D cutscene. Free exploration before round 1 (walk to a door to start) is not built yet.

## Intro every time, with hints (done)
- **What:** the intro now shows before every new singleplayer game and every time a player enters a multiplayer game (it replaces the "first time only" and "not before multiplayer" behaviour above). A new "What to Look For" page gives hints without revealing answers. Every new map must have a story, hints and how to play.
- **Files:** `Intro.ts`, `MenuSystem.ts`, `Application.ts`, `en.ts`/`th.ts`, `intro.test.ts`.
- **Limits:** rounds keep running on the server while a multiplayer player reads the intro (Skip is available).

## Ambient events (ghosts, NPCs, atmosphere)

Phase 0 (scheduler, database, arbiter), Phase 1 (atmosphere events AE-01..08 in singleplayer, Ambient Events setting) Phase 2 (12 ambient character models, loader, pool) Phase 3 (the 12 NPC events) Phase 4 (the 8 ghost events) and Phase 5 (multiplayer `worldEvent` sync, late join) are done. See `AMBIENT_EVENTS.md`. Phase 6 (QA, performance and reduce-flashing review) is done: see the QA report in `AMBIENT_EVENTS.md`.
