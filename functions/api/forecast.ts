import spotsFile from '../../data/spots.json' with { type: 'json' };
import { handleForecast, type CacheLike } from '../../src/data/forecast-cache.ts';
import { buildPayload } from '../../src/data/forecast-payload.ts';
import type { SpotsFile } from '../../src/types.ts';

// --- Funzione Cloudflare Pages: GET /api/forecast ---

const spots = (spotsFile as SpotsFile).spots;

export const onRequestGet = (ctx: { request: Request; waitUntil: (p: Promise<unknown>) => void }) =>
  handleForecast(ctx.request, {
    cache: (caches as unknown as { default: CacheLike }).default,
    now: new Date(),
    load: (now) => buildPayload(spots, now),
    waitUntil: (p) => ctx.waitUntil(p),
  });
