# Anomaly Game

## Purpose

Anomaly Game is a web-based 3D horror observation game: explore a place, look for
anything out of place and decide whether something is wrong. Two maps are playable,
alone or with 2 to 4 players: MAP_001 (Abandoned Underground Station) and MAP_002
(Abandoned Hospital).

## Technology Stack

- HTML5
- CSS3
- TypeScript (strict mode)
- Three.js
- Vite
- @dimforge/rapier3d-compat
- npm
- Git

## Installation

```bash
npm install
```

## Development Command

```bash
npm run dev
```

## Production Build Command

```bash
npm run build
```

The output is written to `dist/`. To preview it locally: `npm run preview`.

## TypeScript Check Command

```bash
npx tsc --noEmit
```

## Tests

```bash
npm test
```

## Controls

The game opens on the main menu: **Play -> Start Game** starts a singleplayer run and captures the mouse. W/A/S/D move, Shift sprints, mouse rotates the camera. **Esc** opens the pause menu (Resume, Settings, Quit to Main Menu). Settings (volumes, mouse sensitivity, graphics quality, render scale, extra brightness, scares, ambient events, **language: English / ไทย**) are saved in the browser. The map and the character are chosen on the Play and Multiplayer screens. On `?map=greybox` there is no menu; click the canvas to capture the mouse and Esc releases it.

The default map is MAP_001 (Abandoned Underground Station). Open `/?map=hospital` for MAP_002 (Abandoned Hospital). Open `/?map=greybox` to load the Phase 1 test room. F3 toggles the debug overlay.

**Playing (single player, MAP_001):** explore, look for anything out of place, walk to the Exit Gate (area H) and press **1** (something is wrong) or **2** (everything is normal). Enter continues after the result. Rules (rounds, lives, anomaly chance, failure consequence) are in `src/gameplay/GameRules.ts`.

**Playing (single player, MAP_002):** explore the open rooms with the flashlight (F taps it when it fails; boarded-up rooms are not part of the round), find the round's elevator, press **E** to open it, step inside and press **1** (anomaly found) or **2** (no anomaly). The next round starts by itself after the result.

**Multiplayer (local):** build with `npm run build`, run `npm run server` (Cloudflare Worker + Durable Object on port 8787, serves the game and the API), open `http://localhost:8787`. For Vite development run `npm run dev` and `npm run server` together (Vite proxies `/api` and `/ws`). Create a room in one browser tab, join with the code in another, everyone presses Ready, the host presses Start, then everybody presses Enter Game. On MAP_001 decisions are made by all players at the Exit Gate; the team is right when more than half are right. On MAP_002 the team votes in the elevator; the majority decides, and a tie or no votes counts as **1**.

QA URL options: `?seed=N`, `?rounds=N`, `?lives=N`, `?chance=0..1`, `?rooms=N` (MAP_002, one player); `?test=1` exposes `window.__anomalyGame` (MAP_001) or `window.__hospital` (MAP_002) for automated checks (it reveals the answer, do not use it for normal play).

See `LEVEL_DESIGN_MAP_001.md` and `LEVEL_DESIGN_MAP_002.md` for the floor plans and `IMPLEMENTATION_PROGRESS.md` for status.

## Project Structure

```
src/
  app/         Application bootstrap
  ambient/
  anomalies/
  audio/
  core/
  debug/
  engine/
  gameplay/
  hospital/    MAP_002 rounds, elevator and ghosts
  i18n/
  input/
  jumpscare/
  multiplayer/
  physics/
  player/
  styles/
  types/
  ui/
  world/       Maps and props
server/          Cloudflare Worker and Durable Object
public/assets/
  models/
  textures/
  audio/
public/characters/
tools/characters/
tests/unit/
```
