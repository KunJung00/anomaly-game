# TECHNICAL DESIGN DOCUMENT — ANOMALY GAME

Status: end of Phase 6 (single player and multiplayer rooms, local tests only). Stack: Vite, TypeScript (strict), Three.js, Rapier (WASM), Vitest, Cloudflare Workers with Durable Objects (in use for rooms; D1 not used).

## Loop and physics
`GameLoop` (rAF) -> `Application.update`: environment update, camera look, `PhysicsWorld.step` (fixed 1/60, max 5 substeps) running the player's fixed update, render interpolation, camera collision (ray cast), game controller, HUD.

## Map data
`StationLayout.ts` is the single source of truth for areas, walls, openings, floors and spawn/exit. `StationBuilder` merges static geometry per material and creates fixed colliders. `StationLighting` has 11 point lights, instanced fixtures and fog.

## Props and Target IDs
`PropTypes.ts` defines each prop type (asset ID, size, collision, anomaly tags, optional face textures and body variants). `StationProps.ts` holds the placement table (86 props) with stable IDs such as `STATION_CLOCK_MAIN`. Targetable props get their own mesh; the rest are merged. `PropRegistry` finds props by ID. State changes go through `applyPatch / restoreNormal / mismatches / isNormal`; normal state is derived from the placement, so restoring never depends on remembered changes.

## Anomalies
`AnomalyDatabase` (data) -> `AnomalyValidator` (static checks) -> `AnomalyBehavior` (patch per anomaly) -> `AnomalyManager` (activate + verify against the real scene, rollback, conflicts, reset) -> `AnomalySpawner` (seeded weighted selection, tries next candidate on failure).

## Audio
`SoundLibrary` renders procedural placeholder samples; `AudioSystem` plays them with Web Audio (locked until the first click/key, cues are tracked meanwhile). `AnomalySounds` assigns sounds to anomalies; `AnomalyManager` starts/stops them with the anomaly. Only cue information needs to cross the network in multiplayer, never audio.

## Gameplay
`GameRules` (config) -> `RoundManager` (state machine: idle, exploring, feedback, finished; the public state never contains the answer) -> `DecisionManager.judge` -> `GameController` (input, HUD, teleport back to spawn) -> `GameHud` (DOM).

## UI
`MenuSystem` (DOM screens, calls `MenuActions` only) and `Settings.ts` (`SettingsStore`: validated values, localStorage, change listeners). `Application` has three modes (menu, playing, paused): outside `playing` it skips input, physics, round logic and audio updates, hides the HUD, suspends the AudioContext and releases the pointer. Settings apply to `AudioSystem` (master, SFX bus), `CameraController.sensitivityScale` and `Renderer.setResolution` (pixel-ratio cap per quality x render scale). Audio is unlocked by the Start/Resume click, not by any click, so anomaly sounds cannot play in the menu. Losing pointer lock (Esc) opens the pause menu.

## Determinism
`createRng(seed)` (mulberry32). The round manager and the spawner use separate streams derived from `GameRules.seed`. Intended for the future server-authoritative design: clients must not choose anomalies.

## Not built
Recorded audio (all sounds are synthesised), music, a real-network multiplayer test, and the live Cloudflare deployment (P6-08, run by the owner).
