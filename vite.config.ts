import { defineConfig } from 'vite';

// In development the game is served by Vite and the multiplayer server by `npm run server`
// (wrangler, port 8787). The proxy makes /api and /ws work from the Vite page, same origin.
export default defineConfig({
  server: {
    proxy: {
      '/api': 'http://localhost:8787',
      '/ws': { target: 'ws://localhost:8787', ws: true },
    },
  },
});
