# Anomaly Game

## Purpose

Anomaly Game is a web-based 3D horror game. This repository currently contains
the Phase 1 (Web Foundation) project skeleton only: build tooling, TypeScript
configuration, folder structure and an initial application bootstrap. No
gameplay is implemented yet.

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

On MAP_001 the game opens on the main menu: **Play -> Start Game** starts a singleplayer run and captures the mouse. W/A/S/D move, Shift sprints, mouse rotates the camera. **Esc** opens the pause menu (Resume, Settings, Quit to Main Menu). Settings (volumes, mouse sensitivity, graphics quality, render scale, **language: English / ไทย**) are saved in the browser. The Multiplayer screen is a placeholder: nothing connects yet. On `?map=greybox` there is no menu; click the canvas to capture the mouse and Esc releases it.

The default map is MAP_001 (Abandoned Underground Station). Open `/?map=greybox` to load the Phase 1 test room. F3 toggles the debug overlay.

**Playing (single player, MAP_001):** explore, look for anything out of place, walk to the Exit Gate (area H) and press **1** (something is wrong) or **2** (everything is normal). Enter continues after the result. Rules (rounds, lives, anomaly chance, failure consequence) are in `src/gameplay/GameRules.ts`.

**Multiplayer (local):** build with `npm run build`, run `npm run server` (Cloudflare Worker + Durable Object on port 8787, serves the game and the API), open `http://localhost:8787`. For Vite development run `npm run dev` and `npm run server` together (Vite proxies `/api` and `/ws`). Create a room in one browser tab, join with the code in another, everyone presses Ready, the host presses Start, then everybody presses Enter Game. Decisions are made by all players at the Exit Gate; the team is right when more than half are right.

QA URL options: `?seed=N`, `?rounds=N`, `?lives=N`, `?chance=0..1`; `?test=1` exposes `window.__anomalyGame` for automated checks (it reveals the answer, do not use it for normal play).

See `LEVEL_DESIGN_MAP_001.md` for the floor plan and `IMPLEMENTATION_PROGRESS.md` for status.

## Project Structure

```
src/
  app/      Application bootstrap
  core/
  engine/
  player/
  input/
  physics/
  world/
  debug/
  styles/
  types/
public/assets/
  models/
  textures/
  audio/
tests/unit/
```
