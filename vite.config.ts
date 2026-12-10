import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { FRESH_MS } from './src/data/forecast-cache.ts';
import { buildPayload, type ForecastPayload } from './src/data/forecast-payload.ts';
import { handleVote, type VoteDb } from './src/data/votes.ts';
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

// --- In sviluppo /api/voto controlla il voto ma non lo conta ---

function devVote(): Plugin {
  return {
    name: 'dev-vote',
    configureServer(server) {
      server.middlewares.use('/api/voto', (req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          const request = new Request('http://localhost/api/voto', { method: req.method ?? 'GET', headers: { 'content-type': req.headers['content-type'] ?? '' }, body: req.method === 'POST' ? Buffer.concat(chunks) : null });
          const db: VoteDb = { prepare: () => ({ bind: () => ({ run: async () => null }) }) };
          void handleVote(request, db).then(async (r) => {
            res.statusCode = r.status;
            res.end(await r.text());
          });
        });
      });
    },
  };
}

// --- Nella build: carattere principale caricato subito, file dell'app salvati dal service worker, cache nuova a ogni versione ---

const MAIN_FONT = /^assets\/archivo-latin-wdth-/;

function appFiles(): Plugin {
  let files: string[] = [];
  let outDir = 'dist';
  return {
    name: 'app-files',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    generateBundle(_opts, bundle) {
      files = Object.keys(bundle)
        .filter((f) => f.startsWith('assets/') && !f.startsWith('assets/privacy-') && (!f.endsWith('.woff2') || MAIN_FONT.test(f)))
        .sort()
        .map((f) => `/${f}`);
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const font = Object.keys(ctx.bundle ?? {}).find((f) => MAIN_FONT.test(f));
        if (!font || !ctx.filename.endsWith('index.html')) return [];
        return [{ tag: 'link', attrs: { rel: 'preload', href: `/${font}`, as: 'font', type: 'font/woff2', crossorigin: true }, injectTo: 'head' }];
      },
    },
    closeBundle() {
      const sw = join(outDir, 'sw.js');
      const hash = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 10);
      const src = readFileSync(sw, 'utf8');
      const out = src.replace(`const CACHE = 'app-v3';`, `const CACHE = 'app-${hash}';`).replace('const ASSETS = [];', `const ASSETS = ${JSON.stringify(files)};`);
      if (out === src || !files.length) throw new Error('sw.js: segnaposti non trovati');
      writeFileSync(sw, out);
    },
  };
}

export default defineConfig({
  plugins: [devForecast(), devVote(), appFiles()],
  server: { host: true },
  build: { target: 'es2022', rolldownOptions: { input: { main: 'index.html', privacy: 'privacy.html' } } },
});
