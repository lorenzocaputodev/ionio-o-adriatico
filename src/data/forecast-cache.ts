import { romeDate, type ForecastPayload } from './forecast-payload.ts';

// --- Cache delle previsioni sul server: una richiesta a Open-Meteo ogni 3 ore al massimo ---

export const FRESH_MS = 3 * 60 * 60 * 1000;

export interface CacheLike {
  match(key: Request): Promise<Response | undefined>;
  put(key: Request, res: Response): Promise<void>;
}

export interface ForecastDeps {
  cache: CacheLike;
  now: Date;
  load: (now: Date) => Promise<ForecastPayload>;
  waitUntil: (p: Promise<unknown>) => void;
}

function reply(body: string, status: 'fresh' | 'stale'): Response {
  return new Response(body, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'x-data-status': status,
      'x-content-type-options': 'nosniff',
    },
  });
}

const cacheKey = (request: Request, date: string) => new Request(new URL(`/__cache/forecast/v5/${date}`, request.url).toString());

export async function handleForecast(request: Request, deps: ForecastDeps): Promise<Response> {
  const key = cacheKey(request, romeDate(deps.now));
  const hit = await deps.cache.match(key);
  const age = hit ? deps.now.getTime() - Date.parse(hit.headers.get('x-fetched-at') ?? '') : Infinity;
  if (hit && age < FRESH_MS) return reply(await hit.text(), 'fresh');

  try {
    const payload = await deps.load(deps.now);
    const body = JSON.stringify(payload);
    const stored = new Response(body, {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=86400', 'x-fetched-at': payload.fetchedAt },
    });
    deps.waitUntil(deps.cache.put(key, stored));
    return reply(body, 'fresh');
  } catch (err) {
    const old = hit ?? (await deps.cache.match(cacheKey(request, romeDate(deps.now, -1))));
    if (old) return reply(await old.text(), 'stale');
    console.error(err);
    return new Response(JSON.stringify({ error: 'Previsioni non disponibili' }), {
      status: 502,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
    });
  }
}
