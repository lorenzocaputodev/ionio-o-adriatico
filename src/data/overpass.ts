// --- Client Overpass con più server ---

export const OVERPASS_SERVERS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const USER_AGENT = 'ionio-o-adriatico/0.0 (sviluppo)';

export interface OverpassWay {
  type: 'way';
  id: number;
  geometry: { lat: number; lon: number }[];
}

export interface OverpassResponse {
  elements: OverpassWay[];
}

export async function overpassQuery(query: string, timeoutMs = 180_000): Promise<OverpassResponse> {
  const errors: string[] = [];
  for (const url of OVERPASS_SERVERS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await res.text();
      if (!res.ok || !text.trimStart().startsWith('{')) {
        errors.push(`${url}: HTTP ${res.status} ${text.slice(0, 80).replace(/\s+/g, ' ')}`);
        continue;
      }
      return JSON.parse(text) as OverpassResponse;
    } catch (e) {
      errors.push(`${url}: ${(e as Error).message}`);
    }
  }
  throw new Error(`Nessun server Overpass ha risposto:\n${errors.join('\n')}`);
}

export function coastlineQuery(bbox: [number, number, number, number]): string {
  return `[out:json][timeout:170];way["natural"="coastline"](${bbox.join(',')});out geom;`;
}
