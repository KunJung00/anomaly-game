# DEPLOYMENT (Cloudflare Workers)

The game and the multiplayer server are ONE Worker named `anomaly-game`:
the built game (`dist/`) is served as static assets, `/api/*` and `/ws/*` run the Worker code,
and each room is one Durable Object (`RoomDurableObject`, SQLite-backed class, state kept in memory only).
Configuration: `wrangler.toml`. No secrets and no environment variables are needed.

## Requirements
- A Cloudflare account (the free plan is enough to start; Durable Objects with SQLite are available on it).
- Node.js and `npm install` already done in the project folder.
- You run the login and deploy commands yourself; the assistant never receives your credentials.

## Steps
1. Check the project before deploying:
   ```bash
   npx tsc --noEmit
   npm run typecheck:server
   npm test
   ```
2. Build the game (the Worker serves `dist/`, so build first, every time):
   ```bash
   npm run build
   ```
3. Log in (opens a browser window):
   ```bash
   npx wrangler login
   npx wrangler whoami
   ```
4. Deploy:
   ```bash
   npx wrangler deploy
   ```
   The first deploy creates the Worker, uploads `dist/` and applies migration `v1` (creates the Durable Object class).
   Wrangler prints the URL, normally `https://anomaly-game.<your-subdomain>.workers.dev`.
   If it asks you to register a workers.dev subdomain, choose a name (public, part of the URL).
5. Open the URL and test (see below).

## Updating later
`npm run build` then `npx wrangler deploy`. Deploying replaces the code; rooms currently in memory are lost
(players are sent back to the menu).

## Testing the deployed site (checklist, to be done by you with real players)
- [ ] Main menu loads, no red errors in the browser console (F12), characters load (Multiplayer screen shows the picker).
- [ ] Player A: Multiplayer -> Create Room, a 4-letter code appears, status "connected".
- [ ] Player B (other device or network): enter the code, Join Room.
- [ ] Both Ready, host Start, both Enter Game; both see each other's avatar.
- [ ] A round resolves with both decisions at the Exit Gate (press 1 or 2, then Enter).
- [ ] Try a round with an anomaly and check both players see the same change.
- [ ] Reload one browser during a round and see whether it returns to the game (this is also open Task 1).
- [ ] A 5th player is refused.
- Write what you saw in TEST_REPORT.md (what passed, what failed, device and browser).

## Logs and problems
- Live logs: `npx wrangler tail`
- `Origin` check: WebSocket connections are accepted only from the same host as the site. Open the game from the
  workers.dev URL (or your custom domain), not from another site.
- If a room disappears while everyone is disconnected for a long time, the Durable Object was unloaded
  (known limitation: state is not saved to storage).
- Rollback: `npx wrangler rollback` (previous Worker version).
- Remove everything: `npx wrangler delete` (also removes the Durable Object data).

## Known limits of this deployment
- Never run on real Cloudflare until you do the steps above; only local `wrangler dev --local` was tested.
- No rate limit on the room-creation HTTP endpoints.
- Bundle is about 5 MB (1.9 MB gzip) because Rapier's WASM is embedded; first load is slower on a weak connection.
- Cost: see Cloudflare's current pricing for Workers and Durable Objects; check your plan's limits in the dashboard.
