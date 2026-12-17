# Ambient Events (ghosts, normal NPCs, atmosphere)

Status: **Phases 0, 1 and 2 done** (scheduler, event database, atmosphere events in singleplayer, the 12 characters and their loader). Ghost events, NPC events and multiplayer sync are not built yet.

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
| Setting | `Settings.ambientEvents` (Off/Low/Normal/High, default Normal) | uses the existing Reduce Flashing setting |

Changes to existing files (all additive): `StationLighting` (separate ambient light layer that multiplies with the scare layer), `AudioSystem.effectsBus()`, `Settings`, `MenuSystem`, `i18n` (en/th), `Application` (wiring).

## Rules that matter

- Nothing happens in the first 30 s of a round, while anyone is at the Exit Gate (area H), or after a decision.
- A scheduled event is skipped if it would imitate an active anomaly: mirror (GE-06), figure on the platform (GE-04, GE-07), bench missing (NE-03, NE-10), electrical (AE-04 everywhere, AE-03 in that area). The scheduler only gets yes/no facts, never which anomaly.
- Reduce Flashing (`reduced` profile): light faults are slow and shallow (no flicker; outage dims to about 55 %, never black). Full profile: outage dims to about 12 % (emergency lighting).
- Atmosphere sounds `AMB01..AMB08` are separate from the anomaly sounds `SND...`. AE-07 Door Movement is **sound only** for now (creak and rattle); a visual door shake is left out because doors belong to the anomaly-managed props.
- AE-08 Train Departure only happens within 60 s after AE-01 Train Arrival ended.

## Measured pacing (simulation, one player, random walk)

Events per round, Normal: 1.12 (60 s round), 1.74 (120 s), 2.66 (240 s). Ghosts per round, Normal: 0.17 / 0.29 / 0.43. Tuning knobs are in `AmbientConfig.ts`.

## Next phases

3 NPC events, 4 ghost events, 5 multiplayer (server scheduler, `worldEvent` message), 6 polish and QA.
