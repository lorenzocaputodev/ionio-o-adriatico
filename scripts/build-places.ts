import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { drivingMinutes } from '../src/data/osrm.ts';
import { overpassQuery, type OverpassResponse } from '../src/data/overpass.ts';
import { nearestOnCoast, segmentsFromLines } from '../src/geo/coast.ts';
import { makeProjection } from '../src/geo/projection.ts';
import type { Place, PlacesFile, SpotsFile } from '../src/types.ts';
import { PROJ_ORIGIN } from '../src/app/geo-view.ts';

// --- Parametri ---

const BBOX = [39.75, 17.75, 40.56, 18.56];
const RAW = 'data/raw/places.json';
const HAMLET_MAX_COAST_KM = 2;
const NOT_A_PLACE = /^(masseria|contrada|zona|villaggio|residence|villa|super|idrovore)\b/i;

interface PlaceNode {
  id: number;
  lat: number;
  lon: number;
  tags: { name?: string; place?: string };
}

// --- Località da OpenStreetMap ---

if (process.argv.includes('--refresh') || !existsSync(RAW)) {
  console.log('Scarico le località da OpenStreetMap...');
  const data = await overpassQuery(`[out:json][timeout:120];node["place"~"^(city|town|village|hamlet)$"](${BBOX.join(',')});out;`);
  mkdirSync('data/raw', { recursive: true });
  writeFileSync(RAW, JSON.stringify(data));
}
const nodes = (JSON.parse(readFileSync(RAW, 'utf8')) as { elements: PlaceNode[] }).elements;

const proj = makeProjection(PROJ_ORIGIN.lat, PROJ_ORIGIN.lon);
const coast = JSON.parse(readFileSync('data/raw/coastline.json', 'utf8')) as OverpassResponse;
const segs = segmentsFromLines(coast.elements.filter((e) => e.geometry).map((w) => w.geometry.map((g) => proj.toXY(g.lat, g.lon))));
const coastKm = (n: PlaceNode) => nearestOnCoast(segs, proj.toXY(n.lat, n.lon))?.distKm ?? Infinity;

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const kept = nodes
  .filter((n) => n.tags.name && !NOT_A_PLACE.test(n.tags.name))
  .filter((n) => n.tags.place !== 'hamlet' || coastKm(n) <= HAMLET_MAX_COAST_KM)
  .sort((a, b) => (a.tags.place === 'hamlet' ? 1 : 0) - (b.tags.place === 'hamlet' ? 1 : 0));
const seen = new Set<string>();
const unique = kept.filter((n) => {
  const id = slug(n.tags.name ?? '');
  if (seen.has(id)) return false;
  seen.add(id);
  return true;
});
console.log(`Località: ${nodes.length} scaricate, ${unique.length} tenute.`);

// --- Tempi in auto verso ogni spiaggia ---

const spots = (JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile).spots;
const minutes = await drivingMinutes(
  unique.map((n) => ({ lat: n.lat, lon: n.lon })),
  spots.map((s) => ({ lat: s.lat, lon: s.lon })),
);

const places: Place[] = unique
  .map((n, i) => ({
    id: slug(n.tags.name ?? ''),
    name: n.tags.name ?? '',
    lat: Math.round(n.lat * 1e4) / 1e4,
    lon: Math.round(n.lon * 1e4) / 1e4,
    minutes: minutes[i] ?? [],
  }))
  .sort((a, b) => a.name.localeCompare(b.name, 'it'));

const file: PlacesFile = {
  generatedAt: new Date().toISOString(),
  source: 'Località © OpenStreetMap contributors (ODbL); tempi in auto: OSRM (project-osrm.org)',
  spotIds: spots.map((s) => s.id),
  places,
};
const json = JSON.stringify(file, null, 1).replace(/\[\s*([-\d.,\snul]+?)\s*\]/g, (_, nums: string) => `[${nums.replace(/\s+/g, '')}]`);
writeFileSync('data/places.json', `${json}\n`);

const lecce = places.find((p) => p.id === 'lecce');
const show = (id: string) => `${id} ${lecce?.minutes[spots.findIndex((s) => s.id === id)] ?? '?'} min`;
console.log(`Da Lecce: ${['san-cataldo', 'gallipoli', 'leuca', 'otranto', 'porto-cesareo'].map(show).join(' · ')}`);
console.log(`Senza percorso: ${places.filter((p) => p.minutes.some((m) => m === null)).map((p) => p.name).join(', ') || 'nessuna'}`);
console.log('Scritto data/places.json');
