# TEST REPORT

Updated after the UI phase. Only tests that were actually executed are listed.

## Automated (committed, `npm test`, Vitest)

Result of the last run: **14 files, 163 tests, all passed.**

| File | Covers |
|---|---|
| `layout.test.ts` | 8 areas, door graph reaches every area, 7 doors, spawn in A, exit in H, area centres |
| `props.test.ts` | unique Target IDs, spec IDs present, props inside their area, face content, geometry for every prop type |
| `anomalies.test.ts` | 24 anomalies in order, 8 categories, validator (missing target, unsupported tag), difficulty formula and range |
| `anomalyManager.test.ts` | behaviours exist exactly for enabled anomalies, activate/restore all 14, refusals, conflicts, rollback on failed verification, reset |
| `anomalySpawner.test.ts` | seeded RNG, round/enabled filtering, reproducibility, weights, skipping failing candidates |
| `messages.test.ts` | multiplayer messages: all 8 client types accepted, wrong version/type/non-object rejected, bad values, NaN/huge coordinates, oversize, extra fields dropped; names sanitised; room codes (alphabet, reproducible, normalisation) |
| `multiplayerSession.test.ts` | client game session: new round resets and applies the anomaly and returns to spawn, no-anomaly round, revision re-applies without teleport, `anomalyFailed` report, decision only at the gate and only once, failed send not counted, feedback/vote text, view has no answer before feedback, continue sent once, stale feedback ignored, finished/abandoned/exit, server correction teleports, movement send rate/keepalive/seq, remote avatars follow positions and are removed when offline |
| `roomClient.test.ts` | `NetworkClient` (hello on open, ping every 10 s, garbage ignored, reconnect delays, give-up after 9 attempts, no reconnect after 1008/4000, close stops timers) and `RoomClient` (create/join, code normalisation, error texts, server offline, start enabled only for host with 2+ ready, session kept for reload, corrupt session, unauthorized drops session, round start remembered) with fake sockets and timers |
| `roomServer.test.ts` | the whole room server with fake sockets: hello/lobby/host rules, identical roundStart for all, socket replacement, movement validation (teleport, outside station, bad height, old seq), rate limit closing, malformed/oversized input, decisions only at the gate, resolution, win flow, round reset of positions, stale round id, anomalyFailed majority, reconnect snapshot, disconnect resolving a round, abandon, idle close, room expiry |
| `multiplayerGame.test.ts` | multi-player round logic: seeded reproducible picks, no answer flag/name in `roundStart`, majority/tie rule, decision validation (sender, round, duplicate, gate), timeout counts missing as wrong, disconnected players, win/lose, continue by majority, abandon after 60 s, anomaly failure reports (majority, new anomaly, give-up after 3, ignored cases) |
| `room.test.ts` | room logic: host, unique names, 4-player cap, token auth, host handover (leave/disconnect), start rules, no join after start, reconnect grace (60 s), seats kept while playing, empty-room expiry (5 min), snapshot has no tokens |
| `settings.test.ts` | defaults for missing/corrupt/blocked storage, clamping of bad values, save/reload, listeners, reset |
| `audio.test.ts` | sound library: all 10 sounds render finite, audible, deterministic samples; loop ends; every referenced sound exists |
| `gameplay.test.ts` | decision rule, rules validation, round lifecycle, win/lose, all three failure consequences, no-anomaly round, restart |

These use in-memory stand-ins for the 3D scene.

## Manual / scripted (temporary scripts, not committed)

Headless Chrome with software rendering (`--use-gl=swiftshader`), so frame rate says nothing about real performance.

- Phase 1-3: movement speeds, walls, stairs, camera collision, debug overlay, routes to areas B-H, sealed openings, platform edge, push tests, draw calls (22-24 architecture only; 20-86 per view with props), screenshots of every area.
- Props: 86 placements, 41 colliders pushed into from one side without entering.
- Anomalies on the real scene: all 14 enabled anomalies applied, verified and restored one by one; 10 disabled ones refused; all 14 together then reset left nothing changed; before/after screenshots for 7 of them.
- Gameplay in the production build with real key presses: lose flow and win flow (see `IMPLEMENTATION_PROGRESS.md`, P5).

### UI (temporary Playwright script, headless Chrome, production build)
Executed: opens on the main menu with the world frozen (held W does not move the player); Play, Multiplayer (4 controls disabled), Credits, Settings screens open and Back works; changing 5 sliders and quality is stored and applied (canvas 1280x720 -> 640x360 at scale 0.5) and survives a reload; Start Game begins round 1 and movement works; Esc opens the pause menu and the player cannot move; Settings from pause returns to pause; Resume restores movement; Quit to Main Menu then Start Game gives round 1, full lives, player at spawn; no console errors. Win and lose E2E flows rerun through the menu (real key presses): same results as before (lost on a wrong decision with 1 life; won after correct, wrong, correct with 2 lives). Screenshots of main, settings, multiplayer, pause and in-game reviewed at 1280x720; a 800x600 screenshot was taken but not reviewed.

### Multiplayer server (temporary Node scripts against `wrangler dev --local`, Cloudflare workerd on this machine)
Executed: create room (200, code 4 letters), 3 joins OK, 5th player refused (409 roomFull), unknown room 404; 4 WebSockets (Node) connected, welcomed with p1-p4, host-only start enforced, all four got an identical `roundStart` (keys: revision, roundId, roundNumber, type, v, world; no answer flag); far-from-gate decision refused; a teleport was corrected to the spawn; 3 clients walked legally to the Exit Gate in real time (no corrections, others' positions received); 3 decisions then a disconnect of the 4th resolved the round (feedback revealed the anomaly only then); the 4th reconnected with its token and received the round and feedback; a 300-message flood closed the socket (1008 rate limited); a wrong token was closed (1008); an upgrade with a foreign Origin got 403, same origin 101. A 2-player game where one player left ended as `abandoned` after about 60-70 s through the Durable Object alarm.

### Multiplayer lobby in the browser (Playwright, two separate browser contexts, production build served by `wrangler dev --local`)
Executed: the Multiplayer screen shows the form; player A created a room (code shown, status "connected"); player B first entered a wrong code (message "No room with that code."), then the right code in lower case (joined); both lists showed both players; Start was disabled until both were ready, then enabled for the host only; B reloaded the page and returned to the same room automatically (same code, host still saw B as connected); after Start both pages showed "The game has started."; B left the room and got the form back. One console message appeared: the browser's own log of the 404 from the wrong-code attempt; no page errors. Screenshots of the form and lobby reviewed (640x600).

### Multiplayer game in the browser (Playwright, two browser contexts, production build through `wrangler dev --local`)
Executed: host and guest joined, readied, host started; both saw "Enter Game" and entered (mode playing, multiplayer HUD shown with "Players 2/2: Ann (you), Bo", round 1, 0/8, 3 lives); both browsers had the same active anomaly list (empty in this round, seed chosen by the server); both walked with real key presses to the Exit Gate (area H); decision prompt appeared there; the first decision showed "Decision sent. Waiting for the others (1/2)"; after the second the feedback panel appeared on the screens ("Correct", "There was no anomaly this round.", "Progress +1.", "Team vote: 2 of 2 correct"); one Enter did not start the next round, the second did: both were at round 2, progress 1/8, back at spawn; Esc opened the pause menu, "Quit to Main Menu" went to the main menu with the singleplayer game reset (round 1), and the other player's HUD showed "Ann [offline]". In a second run the avatar of player A on player B's page was at exactly A's real position (QA hook `__remote`), and its blue head was visible behind B's own character in the screenshot. No console or page errors. A round with an anomaly was not run in the browser (the seed gave none), so applying a real anomaly across two browsers is covered only by the unit tests and the earlier singleplayer checks.

## Not tested
- Multiplayer game: a round WITH an anomaly in two browsers, the `anomalyFailed` retry in a browser, a lost/won ending, three or four browsers, a disconnect and reload in the middle of a game, avatar facing direction, other players' avatars seen clearly from the side (only a partly hidden avatar was seen), the new objective position on very narrow windows, and sound in multiplayer.
- Multiplayer lobby: dev mode through the Vite proxy (`npm run dev` + `npm run server`) was not run, only the production build through the Worker; windows other than 640x600; many rooms at once; the page at a different host than the Worker.
- Multiplayer: anything on the real Cloudflare network (only local workerd was used; the sandbox cannot reach Cloudflare), Durable Object eviction (see limitation in IMPLEMENTATION_PROGRESS.md), more than one game in parallel, the browser client (not written yet), room-creation abuse (no rate limit on the HTTP endpoints), 5 minute room expiry and 60 s lobby grace on the real object (only unit tests).
- UI: real pointer lock (headless Chrome here had none; pause was triggered by the Esc key event), real audio output after Resume (suspend/resume of the AudioContext was not listened to), other browsers, window sizes below 800x600, keyboard-only menu navigation beyond default focus.

- Real GPU, Firefox, Edge, Safari, mobile.
- Playing all anomalies in the game (only those the seed picked in the two runs).
- Listening to any sound (everything audio was checked only as 'cue started/stopped' and valid samples).
- Multiplayer, pause, settings, menus (not built).
- Long sessions / memory growth, real frame rate.
- Accessibility, controls other than keyboard + mouse.


## Characters in the game (executed)
- `npx tsc --noEmit` exit 0, `npm run typecheck:server` exit 0, `npm run build` exit 0, `npm test` 15 files / 168 tests pass (new: characters.test, room character tests, settings character test).
- Browser (headless Chrome, `vite preview`): picker lists 7 characters; choosing Student is saved in settings; after Start Game the model loads, state is Idle, Walk while holding W (speed 3.0), Idle after release; only the needed GLBs were requested; no page errors; screenshot checked (student seen from behind, facing away from the camera).
- Browser (2 contexts, `wrangler dev --local`): player A (Technician) sees B as night_guard, B sees A as technician, both models shown instead of the placeholder; no page errors.
- Not tested: real GPU, 3-4 players with different characters, slow networks (placeholder shown while loading), Turn clip (unused), remote-avatar animation by eye.

## P6-07 multiplayer browser runs (executed, headless Chrome with software rendering, `wrangler dev --local`)
Passed:
- 4 browsers: 4 players join one room; a 5th is refused with "The room is full."; all 4 enter the game; each sees the other 3 avatars with the right characters and models shown.
- 2 browsers, rounds without anomaly and with an anomaly (AN001, AN005, AN009): the active anomaly list is identical in both browsers; both decide, the feedback shows "Team vote: 2 of 2 correct" (anomaly and non-anomaly rounds), no page errors.
- Reload of one browser in the middle of a round (no anomaly): the lobby view shows the room, "Enter Game" returns to the game, 3 avatars are visible again, the player decides and the round resolves.
- Reload in an anomaly round: the reloaded browser got the same active anomaly list as the other browser (AN009).

NOT resolved (not claimed as working):
- Reload during an ANOMALY round, then walking to the gate and deciding: in 2 of 3 attempts the round did not resolve within the test window. Attempt 1: both walked to the gate and pressed the key, no feedback within 1.5 s and the round did not advance in the next rounds. Attempt 2: the reloaded browser's player stopped at about (13.6, -7) for 60 s (no server corrections were recorded). A control run without reload in an anomaly round (AN005) resolved normally. **Cause found and fixed afterwards (see IMPLEMENTATION_PROGRESS.md, "Fix — reconnect/reload"): the server ignored the reloaded client's moves because its `seq` restarted at 0.**
- 3-4 browser full rounds (walking to the gate with 4 software-rendered browsers is too slow here), a player leaving mid-game with the rest continuing, room cleanup after everybody leaves (5-minute expiry).

## I18N-1 (executed)
`npx tsc --noEmit` 0, `npm run typecheck:server` 0, `npm run build` 0, `npm test` 16 files / 174 tests passed (`i18n.test.ts`: 6 tests). Not run: the language dropdown in a browser.

## Languages I18N-2..4 (executed)
- `npx tsc --noEmit` 0, `npm run typecheck:server` 0, `npm run build` 0, `npm test` 17 files / 181 tests passed (new: `i18nContent.test.ts` 6 tests: all 24 anomaly names match the database and have Thai, every text on every placed prop, every text produced by an anomaly change and every poster text has a Thai scene text, character names, AN002 typo stays different; `roomClient.test.ts`: errors in Thai).
- Browser (headless Chrome with software rendering, `vite preview`, temporary Playwright scripts kept outside the project): English -> Thai in Settings changes main/play/multiplayer-form/settings texts, `<html lang>` becomes `th`, the choice survives a reload; in game the HUD, hint and decision prompt are Thai; at the Exit Gate the Thai prompt, "correct" feedback on a no-anomaly round and the "game over" panel with the Thai anomaly name (AN004) were shown; the entrance sign is painted in Thai (screenshot checked), and switching to English from the pause menu repainted it in English; no console or page errors.
- Not tested: Thai in the multiplayer lobby/room and in-game multiplayer HUD in a browser (unit-tested only), the Thai text of every sign by eye (only the entrance sign was looked at), other browsers, Thai fonts on devices without one, a real GPU.

## Security-1 (roundStart without anomaly id)
- Executed: tsc 0, server tsc 0, build 0, wrangler dry-run bundle ok, `npm test` 18 files / 189 tests passed. Unit tests check that `roundStart` has one change in every round with the same keys, no `ANxxx`/name/flag text, a stable decoy per round/revision, anomalies per seed unaffected by decoys, and that `applyChange` gives the same target state as `activate` for all enabled anomalies.
- Real scene (headless Chrome, `?test=1`): 24/24 changes applied, 21 visual + 3 sound-only as expected, 24/24 decoys harmless, `reset()` ok.
- Not tested: two browsers over `wrangler dev` with the new messages, sound by ear, a modified client (the remaining limit is documented).

## P6-07 scripted room checks (executed, Node + `ws` client, `wrangler dev --local` on port 8787)
Scripts kept outside the project (temporary). Results:
- Create room, two players join, all ready, host starts: all three clients get `roundStart` with the same round id.
- A player's socket drops mid-game: the room keeps the seat, and the host still receives the dropped player's position updates from the others.
- The same player reconnects with its session token inside the 60 s grace: gets `welcome` with the same player id, and then the live game state.
- The host leaves and does not return for more than 60 s: the seat is removed and the remaining player becomes host.
- Empty room: after the last player left, the room answered `roomNotFound` at 4 min and 6.5 min. The removal time was not measured exactly, so the 5 min window is not confirmed; it was removed no later than 4 min.

Still NOT tested here: reload in an anomaly round in a real browser (Playwright is not installed in the project; installing it needs approval), 3-4 browser full rounds, Thai multiplayer screens in a browser.

## Phase 7 HUD smoke test (executed, headless Chrome, production build served by `wrangler dev --local`)
- Browser: Chrome for Testing from the existing local Playwright cache (no new install); script kept outside the project.
- Menu Play -> Start Game: crosshair shown, status "Round 1 Progress 0/8 Lives 3", objective line, decision prompt "Reach the Exit Gate to decide", player list "Players: You". Esc opens the pause menu. No page or console errors.
- Screenshot checked: all HUD elements visible. Limit seen: the objective line sits over the station sign and is harder to read there (not changed).

## Browser checks without install (executed, Chrome for Testing from the existing Playwright cache, `wrangler dev --local` on port 8787, production build)
- **Thai multiplayer lobby:** language set to Thai in Settings, then Multiplayer opened. Labels are Thai (เล่นหลายคน, ชื่อของคุณ, สร้างห้อง, รหัสห้อง, เข้าร่วมห้อง, กลับ). No page or console errors. Screenshot checked: layout fits, no overlap. Not checked: the connection line and room screen in Thai after a room is joined.
- **4 browsers in one room:** Ann creates a room, Ben, Cy and Dee join with the code; lobby shows 4/4; all four press Ready; the host starts; all four press Enter Game. HUD shows "Players 4/4: Ann (you), Ben, Cy, Dee". No page errors.
- **Reload mid-round:** Ben reloads during round 1 (no decisions made). After reload the Multiplayer screen shows the room, Enter Game returns him to the game (Round 1, Progress 0/8, Lives 3), and Ann still sees Ben. Not tested: a reload during an anomaly round (round 1 was not checked for an active anomaly).
- **Full round with 3-4 browsers: NOT done.** The Chrome is available, but the players would have to walk about 30 m through the station with turns and doors, and the browser build has no walking helper. Keyboard-only walking with pointer-lock turning is not automated here. Not claimed as working.
- **Bundle size (production build):** JS 5,117,317 bytes raw (includes the Rapier WASM), gzip about 1.8 MB for JS + CSS together. Vite warns that the chunk is over 500 kB; code splitting is not done.
