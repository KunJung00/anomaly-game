# JUMP SCARE SYSTEM

Status: implemented (singleplayer and multiplayer). Code: `src/jumpscare/`. Tests: `tests/unit/scare*.test.ts`, `tests/unit/audioDuck.test.ts`.

## Rules that never change
- A scare is **transient and non-evidential**: it never touches a prop, an anomaly, the round, the player or the camera, and it leaves no state behind.
- Scares use their **own random stream** (counter-based, `ScareRandom.ts`). Anomaly sequences are identical with and without scares (test in `scareRoomServer.test.ts`).
- Scare sounds are new `SCR..` sounds. No anomaly or ambient sound is reused (audit test `scareCatalog.test.ts`).
- Nothing happens in area H, in the first 12 s of a round, in feedback/finished/menu/pause, after the player decided, or with sound not running.

## Tiers and catalog (`ScareCatalog.ts`)
T1 audio / light dip (SC101-SC106), T2 transient shadow, lights-out, close stinger, doorway pass (SC201-SC204), T3 silhouette lunge and blackout reveal (SC301, SC302).
No silhouette in G or E (anomalies AN021 / AN014). No light scare in F or H (AN016). T3 only in A-D, only from armed-area or lingering triggers.

## Scheduling (`ScareScheduler.ts`, pure, shared by client and server)
One funnel. Triggers only create requests; only `tick` (1 per second) fires, so scares cannot overlap or bypass cooldowns and caps.
- Random timer 45-110 s (divided by the level rate) after the grace period, redrawn after every scare.
- Armed areas: 0-2 areas per round (never A or H, never the same as last round), firing 2-10 s after entering, once per round.
- Early window (15 % of rounds), lingering (45 s in one area), isolation (multiplayer, far from the others for 30 s).
- Cooldown after T1/T2/T3: 30/60/120 s; after T3 no T2/T3 for 150 s. Caps per round: 2/3/4 (Low/Normal/High).
- T3: eligible rounds only (round 3 or later, not after a T3 round, chance 0.12/0.25/0.35), at most one per round, needs 30 s of round time, no decision key in the last 3 s. Never guaranteed. Option `t3ForceArm` (off) makes eligible rounds arm at least one of B, C, D.
- All numbers are in `ScareConfig.ts`.

## Multiplayer
The server (`RoomServer.tick`) schedules at the High rate and broadcasts a `scare` message (id, kind, variant, seed, roll, scope, target, delay). Each client decides locally: level (thinning by the shared `roll`: Low 0.40, Normal 0.72, High 1), `scareMaxIntensity`, per-round cap, scope (room/area/player), blocked contexts, tab hidden, late arrival. Skipping a scare changes no game state; the server caps and cooldowns stay authoritative. Old clients ignore the unknown message type.
Eviction: scheduler state lives in the `RoomServer` object, like every other game state (the room is lost on a Durable Object restart, see DEPLOYMENT.md). `snapshot()/restore()` exist and are tested; invalid or missing data falls back to `safeResume` (no scare this round, no T3 next round, 150 s cooldown).

## Settings (`Settings.ts`)
`jumpScares` off/low/normal(default)/high, `scareMaxIntensity` subtle/standard/full(default), `reduceFlashing` auto(default)/on/off, `scareVolume` 0.2-1 (default 0.7). Intro page 1 shows a flashing notice. Settings has a Preview button (sound and overlay only).
Reduced profile: no flash, darkening at most 55 %, every brightness ramp at least 250 ms, at most one dark-and-back cycle, no shake, silhouette fades at least 250 ms, whole scare at most 2.5 s (`ScareProfiles.ts`, tests `scareProfiles.test.ts`). The impact beat has the same time in both profiles.

## Audio
Scare bus: scares -> limiter -> master, gain = effects volume x scare volume, tier ceilings -18/-12/-6 dBFS. The T3 "held breath" uses `AudioSystem.duck()` on a separate unity-gain node between the effects bus and the master (derived level, deepest dip wins, self-expiring, cleared on pause/menu/dispose, failsafe timer for hidden tabs).

## Measured rates (the real scheduler, simple player model, 400 sessions of 8 rounds; round length is an assumption)
Scares per round, singleplayer / multiplayer client: ~60 s rounds Low 0.46/0.41, Normal 0.71/0.76, High 1.07; ~120 s rounds Low 0.80/0.81, Normal 1.50/1.51, High 2.13; ~240 s rounds Low 1.50/1.28, Normal 2.63/2.42, High 3.63.
T3 per session on Normal: 0.20 / 0.21 / 0.28 (about 75-80 % of sessions have none). Re-run: `SCARE_REPORT=/path/report.json npx vitest run tests/unit/scareSimulation`.

## Known limits
- In multiplayer the server does not know each client's `scareMaxIntensity`, so a Subtle client sees about a quarter fewer scares than in singleplayer.
- Light dips scale the area point lights and their fixtures; ambient fill is unchanged, so a dip is never fully black.
- Rooms are still in memory only (see DEPLOYMENT.md).
