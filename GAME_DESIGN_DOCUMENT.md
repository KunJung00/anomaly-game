# GAME DESIGN DOCUMENT — ANOMALY GAME

Status: reflects what is built at the end of Phase 6 (single player and 2-4 player shared rounds, not yet deployed). Items marked *planned* are not built.

## Concept
Browser-based 3D low-poly horror observation game. The player explores a normal environment, notices anomalies and decides whether something is wrong. Third-person camera. Singleplayer built; 2-4 player shared observation built in Phase 6 (see MULTIPLAYER_SPECIFICATION.md), deployment pending.

## Core loop
Explore -> Observe -> Detect -> Decide -> Feedback -> Progress.

## Rules (configurable in `src/gameplay/GameRules.ts`)
- Each round contains one anomaly with probability `anomalyChance` (default 0.6), otherwise the environment is normal.
- Anomaly present -> "Something is wrong" (key 1) is correct. None -> "Everything is normal" (key 2) is correct.
- Decisions are made inside the Exit Gate area (H) (`decisionLocation: 'exit'`), or anywhere if configured.
- Correct: progress +1. Complete the session after `totalRounds` (default 8) correct decisions.
- Wrong: configured consequence: lose a life (default, 3 lives), reset progress, or end the run.
- After feedback (which reveals the anomaly), the player returns to the spawn and the next round starts with the environment reset.
- Defaults are the developer's initial values and have not been playtested.

## Map 01 — Abandoned Underground Station
Eight areas A-H (Entrance, Main Hall, Ticket Office, Waiting Area, Restroom, Maintenance Room, Train Platform, Exit Gate). Layout and doors: `LEVEL_DESIGN_MAP_001.md`.

## Anomalies
24 defined (8 categories), all playable. Details and difficulty scores: `ANOMALY_DATABASE.md`. Difficulty uses D = 20 x (0.25V + 0.20S + 0.15T + 0.20M + 0.20A); spawn weight is separate.

## Feedback and UI (current)
DOM UI. **Menus:** main menu (logo placeholder, Play, Multiplayer, Settings, Credits), Play menu (Singleplayer, MAP_001 only, Start Game), Multiplayer lobby (layout only, all controls disabled and labelled *not available* until the server exists), Settings (master, music, sound effects volume, mouse sensitivity, graphics quality, render scale; saved in the browser), Credits, Pause menu (Esc). **In game:** round/progress/lives, objective, crosshair, player list (singleplayer: "You"), decision prompt (this also serves as the interaction prompt; there is no other interactable), result panel, game-over/complete panel. The world is frozen while any menu is open. Nothing in the UI reveals the anomaly before the decision.

## Audio
Ten generated placeholder sounds (SND001-SND008 from the specification plus SND009 knock and SND010 water flow): ambient loops, round-start chime, anomaly sounds. No recorded audio yet. Master and sound-effects volume are adjustable in Settings; the music volume slider is stored but controls nothing because there is no music.
