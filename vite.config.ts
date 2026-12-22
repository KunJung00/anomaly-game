import { defineConfig } from 'vitest/config';

// In development the game is served by Vite and the multiplayer server by `npm run server`
// (wrangler, port 8787). The proxy makes /api and /ws work from the Vite page, same origin.
export default defineConfig({
  // Some tests render every sound or walk every path: up to about 35 s each on a busy machine (the default limit is 5 s).
  test: { testTimeout: 120_000 },
  server: {
    proxy: {
      '/api': 'http://localhost:8787',
      '/ws': { target: 'ws://localhost:8787', ws: true },
    },
  },
});
