# PROJECT AUDIT — Anomaly Game

Audit date: 2026-12-17 (state before task P1-01; see IMPLEMENTATION_PROGRESS.md for changes since).

## 1. Current project status

Phase 0: this audit. Phase 1 (Web Foundation): **just started**. Only the TASK A01 scaffold existed at audit time.

| Item | State at audit |
|---|---|
| Vite + TypeScript project | Done (Vite 8.4, TypeScript 7.0, strict mode) |
| Dependencies | three, @dimforge/rapier3d-compat, @types/three installed; none imported |
| Folder structure | Phase 1 folders exist; most contain only `.gitkeep` |
| Application bootstrap | Placeholder: writes text into `#app` |
| Renderer / scene / loop | Missing |
| Physics, input, player, camera | Missing |
| Map, anomalies, gameplay, multiplayer, UI, audio | Missing |
| Tests | No framework; `tests/unit/` empty |
| Git | Not initialised |
| Vite config | None (defaults) |
| Backend (Workers / DO / D1), deployment config | None |
| Documentation | README only |

Baseline validation at audit: `npx tsc --noEmit` exit 0, `npm run build` exit 0.

## 2. Existing architecture

`index.html` → `src/main.ts` → `app/Application` (placeholder). `tsconfig.json`: strict, bundler resolution, `erasableSyntaxOnly` (template default; it forbids constructor parameter properties, enums and namespaces).

## 3. Missing systems (against the master specification)

Everything beyond the bootstrap: renderer, scene manager, game loop, Rapier world, input manager, player controller, third-person camera with collision, debug overlay, Map 001 (areas A–H), materials, lighting, anomaly system (24 anomalies, 8 categories), GameRules/round/decision/progression, audio, UI, Cloudflare backend and multiplayer, tests, remaining design documents (GDD, TDD, level design, anomaly DB, asset register, multiplayer spec, test report).

## 4. Technical risks

1. **Test tooling absent.** The spec requires automated tests; a runner (likely Vitest, a Vite-native dev dependency) must be added. It is an extra dependency, so approval or a documented decision is needed.
2. **Rapier WASM loading** (`rapier3d-compat` embeds WASM as base64) adds bundle size and async init; the app startup must await it.
3. **Bundle size.** Three.js alone produces a ~527 kB chunk (warning at 500 kB). Import named symbols and consider code-splitting later.
4. **TypeScript 7 / Vite 8** are very new; third-party tooling (test runner, Wrangler plugins) may lag. Compatibility to be verified when added.
5. **`erasableSyntaxOnly`** restricts TS syntax (no parameter properties or enums). Code must follow it, or the setting must be relaxed with approval.
6. **Server authority + hidden anomaly answers** (spec section 12) constrains the client/server data split; the anomaly data model must be designed with this in mind before Phase 4.
7. **Camera collision and character-controller tuning** in third person in small rooms is a recurring source of instability.
8. **Procedural art vs. spec**: the spec requires no false claims about assets; everything will be labelled placeholder or procedural.
9. **No GPU in the dev sandbox**: performance targets (150 draw calls, frame rate) can only be measured on real hardware.
10. **Scope**: the spec describes a complete game; work will proceed in small verified tasks.

## 5. Recommended implementation order

Phase 1: renderer / scene / loop (P1-01) → Rapier world + fixed-step (P1-02) → input manager (P1-03) → player placeholder + character controller (P1-04) → third-person camera with collision (P1-05) → greybox test room (P1-06) → debug overlay (P1-07). Then Phases 2–8 as listed in the master specification.

## 6. Files that need modification

- `src/app/Application.ts` — extended to wire each new system (done for P1-01).
- `package.json` — test runner (decision pending) and later Cloudflare tooling.
- `README.md` — update as commands and structure change.
- `tsconfig.json` — only if new environments (Workers types) require a separate project config.

## 7. Files that should remain unchanged

`index.html` (aside from title), `.gitignore`, `src/styles/main.css` (extend only), and the approved folder structure.
