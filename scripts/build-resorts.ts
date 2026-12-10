import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readSpots, SALENTO_BBOX } from './cli.ts';
import { overpassQuery } from '../src/data/overpass.ts';
import { PARAMS } from '../src/engine/params.ts';
import { resortsBySpot, uniqueResorts, type ResortPoint } from '../src/engine/resorts.ts';

// --- Lidi attrezzati da OpenStreetMap (leisure=beach_resort) ---

const RAW = 'data/raw/resorts.json';
const OUT = 'data/resorts.json';

interface Element {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: { name?: string };
}

function download(): Promise<{ elements: Element[] }> {
  return overpassQuery(`[out:json][timeout:120];nwr["leisure"="beach_resort"](${SALENTO_BBOX.join(',')});out center tags;`);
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
const spots = readSpots();
const bySpot = resortsBySpot(spots, points);
writeFileSync(OUT, `${JSON.stringify({ source: 'OpenStreetMap leisure=beach_resort', downloadedFrom: RAW, total: uniqueResorts(points).length, bySpot }, null, 1)}\n`);
console.log(`${points.length} lidi in OpenStreetMap (${uniqueResorts(points).length} senza doppioni), ${Object.keys(bySpot).length} spiagge su ${spots.length} con almeno un lido entro ${String(PARAMS.resortMaxKm).replace('.', ',')} km. Scritto ${OUT}.`);
