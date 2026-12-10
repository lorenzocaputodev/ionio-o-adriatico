import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { OVERPASS_SERVERS } from '../src/data/overpass.ts';
import { PARAMS } from '../src/engine/params.ts';
import { resortsBySpot, uniqueResorts, type ResortPoint } from '../src/engine/resorts.ts';
import type { SpotsFile } from '../src/types.ts';

// --- Lidi attrezzati da OpenStreetMap (leisure=beach_resort) ---

const BBOX = [39.75, 17.75, 40.56, 18.56];
const RAW = 'data/raw/resorts.json';
const OUT = 'data/resorts.json';

interface Element {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: { name?: string };
}

async function download(): Promise<{ elements: Element[] }> {
  const query = `[out:json][timeout:120];nwr["leisure"="beach_resort"](${BBOX.join(',')});out center tags;`;
  const errors: string[] = [];
  for (const url of OVERPASS_SERVERS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': 'ionio-o-adriatico/0.0 (sviluppo)', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(180_000),
      });
      const text = await res.text();
      if (res.ok && text.trimStart().startsWith('{')) return JSON.parse(text) as { elements: Element[] };
      errors.push(`${url}: HTTP ${res.status}`);
    } catch (e) {
      errors.push(`${url}: ${(e as Error).message}`);
    }
  }
  throw new Error(`Overpass non risponde:\n${errors.join('\n')}`);
}

if (process.argv.includes('--refresh') || !existsSync(RAW)) {
  console.log('Scarico i lidi da OpenStreetMap...');
  mkdirSync('data/raw', { recursive: true });
  writeFileSync(RAW, JSON.stringify(await download()));
}

const raw = JSON.parse(readFileSync(RAW, 'utf8')) as { elements: Element[] };
const points: ResortPoint[] = raw.elements
  .map((e) => ({ name: e.tags?.name ?? null, lat: e.center?.lat ?? e.lat ?? NaN, lon: e.center?.lon ?? e.lon ?? NaN }))
  .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
const spots = (JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile).spots;
const bySpot = resortsBySpot(spots, points);
writeFileSync(OUT, `${JSON.stringify({ source: 'OpenStreetMap leisure=beach_resort', downloadedFrom: RAW, total: uniqueResorts(points).length, bySpot }, null, 1)}\n`);
console.log(`${points.length} lidi in OpenStreetMap (${uniqueResorts(points).length} senza doppioni), ${Object.keys(bySpot).length} spiagge su ${spots.length} con almeno un lido entro ${String(PARAMS.resortMaxKm).replace('.', ',')} km. Scritto ${OUT}.`);
