# Ambient Events (ghosts, normal NPCs, atmosphere)

Status: **Phases 0-3 done** (scheduler, event database, atmosphere events, the 12 characters and their loader, the 12 NPC events) in singleplayer. Ghost events and multiplayer sync are not built yet.

Ambient events are decoration only. They are never anomalies (`isAnomaly` is always `false`), and nothing in `src/ambient` imports the anomaly, round or scoring modules (a test checks this). They never change props, anomaly state, scores, the player or the camera.

## What exists

| Part | File | Notes |
|---|---|---|
| Types, config, 28 events | `src/ambient/AmbientTypes.ts`, `AmbientConfig.ts`, `EventDatabase.ts` | 8 ghost (GE), 12 NPC (NE), 8 atmosphere (AE) |
| Scheduler | `EventScheduler.ts` | pure logic; pacing about one event per 60-120 s at Normal; cooldowns, per-round caps, no-repeat, look-alike guards, snapshot/restore |
| Overlap rules | `EventArbiter.ts` | one ghost at a time, max 2 characters, no ghost in an outage or within 20 s of a jump scare |
| Atmosphere (AE-01..08) | `AtmosphereManager.ts`, `AtmospherePlan.ts`, `AmbientSounds.ts` | sound and light only |
| Singleplayer driver | `AmbientDirector.ts` | one local scheduler, ticked once per second |
| Characters (Phase 2) | `AmbientCharacters.ts`, `AmbientCharacterModel.ts`, `public/characters/ambient/*.glb` | 6 ghosts + 6 NPCs, loader with per-instance fade and a pool; see `ASSET_REGISTER.md` |
| NPC events (Phase 3) | `NpcChoreography.ts`, `NpcManager.ts` | NE-01..12 as timelines (walk / stay and play a clip); the pose at any time is a pure function of (event, area, seed, time) so multiplayer can sync with one start time |
| Setting | `Settings.ambientEvents` (Off/Low/Normal/High, default Normal) | uses the existing Reduce Flashing setting |

Changes to existing files (all additive): `StationLighting` (separate ambient light layer that multiplies with the scare layer), `AudioSystem.effectsBus()`, `Settings`, `MenuSystem`, `i18n` (en/th), `Application` (wiring).

## Rules that matter

- Nothing happens in the first 30 s of a round, while anyone is at the Exit Gate (area H), or after a decision.
- A scheduled event is skipped if it would imitate an active anomaly: mirror (GE-06), figure on the platform (GE-04, GE-07), bench missing (NE-03, NE-10), electrical (AE-04 everywhere, AE-03 in that area). The scheduler only gets yes/no facts, never which anomaly.
- Reduce Flashing (`reduced` profile): light faults are slow and shallow (no flicker; outage dims to about 55 %, never black). Full profile: outage dims to about 12 % (emergency lighting).
- Atmosphere sounds `AMB01..AMB08` are separate from the anomaly sounds `SND...`. AE-07 Door Movement is **sound only** for now (creak and rattle); a visual door shake is left out because doors belong to the anomaly-managed props.
- AE-08 Train Departure only happens within 60 s after AE-01 Train Arrival ended.

## NPC rules (Phase 3)

- NPCs have no physics body or collider and are not anomaly targets. They walk through doors only, keep 0.3 m away from furniture (a test checks every route against the station layout, walls and props), and are animated only within 35 m of the player.
- Nobody stands still on the platform: NE-02 pauses there for at most 4 s (a look left and right), and NE-12 only walks to the platform edge and fades (the train is not drawn).
- Sitting NPCs (NE-03, NE-10) use benches 01, 02, 04 and 05, never bench 03 (the target of the missing-bench anomaly); the scheduler also skips them while that anomaly is active.
- The cleaner (NE-04) brings a bucket, a wet-floor sign and a mop (plain meshes, removed at the end).
- When the player reaches the Exit Gate or the round changes, active NPCs fade out. A scheduled NPC is never started during a decision.
- Area changes from the first design: NE-06, NE-07 and NE-11 happen in the hall only (the entrance has turnstiles), NE-09 in the waiting area only. There is no map prop in the station, so NE-08 "looking at the map" looks at the information board.

## Measured pacing (simulation, one player, random walk)

Events per round, Normal: 1.12 (60 s round), 1.74 (120 s), 2.66 (240 s). Ghosts per round, Normal: 0.17 / 0.29 / 0.43. Tuning knobs are in `AmbientConfig.ts`.

## Next phases

4 ghost events, 5 multiplayer (server scheduler, `worldEvent` message), 6 polish and QA.
