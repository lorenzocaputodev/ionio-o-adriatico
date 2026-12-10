import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { FRESH_MS } from './src/data/forecast-cache.ts';
import { buildPayload, type ForecastPayload } from './src/data/forecast-payload.ts';
import type { SpotsFile } from './src/types.ts';

// --- In sviluppo /api/forecast risponde da Node, con la stessa cache di 3 ore ---

function devForecast(): Plugin {
  let cached: ForecastPayload | null = null;
  return {
    name: 'dev-forecast',
    configureServer(server) {
      server.middlewares.use('/api/forecast', (_req, res) => {
        const now = new Date();
        const fresh = cached && now.getTime() - Date.parse(cached.fetchedAt) < FRESH_MS;
        const spots = (JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile).spots;
        (fresh ? Promise.resolve(cached as ForecastPayload) : buildPayload(spots, now))
          .then((payload) => {
            cached = payload;
            res.setHeader('content-type', 'application/json; charset=utf-8');
            res.setHeader('x-data-status', 'fresh');
            res.end(JSON.stringify(payload));
          })
          .catch((err: unknown) => {
            server.config.logger.error(String(err));
            res.statusCode = 502;
            res.end(JSON.stringify({ error: 'Previsioni non disponibili' }));
          });
      });
    },
  };
}

export default defineConfig({
  plugins: [devForecast()],
  server: { host: true },
  build: { target: 'es2022', rolldownOptions: { input: { main: 'index.html', privacy: 'privacy.html' } } },
});
