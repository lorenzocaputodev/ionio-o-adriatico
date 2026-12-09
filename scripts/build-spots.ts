import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { coastlineQuery, overpassQuery, type OverpassResponse } from '../src/data/overpass.ts';
import { segmentsFromLines } from '../src/geo/coast.ts';
import { makeProjection } from '../src/geo/projection.ts';
import { computeSpot } from '../src/geo/spots.ts';
import { cardinalName } from '../src/engine/wind.ts';
import type { SeedSpot, SpotsFile, Zone } from '../src/types.ts';
import { renderCheckMap } from './check-map.ts';

// --- Parametri ---

const BBOX: [number, number, number, number] = [39.55, 17.3, 40.8, 18.8];
const RAW = 'data/raw/coastline.json';
const OPT = { stepDeg: 10, maxFetchKm: 30, seaOffsetKm: 0.15 };
export const PROJ_ORIGIN = { lat: 40.1, lon: 18.15 };

// --- Linea di costa ---

const refresh = process.argv.includes('--refresh');
if (refresh || !existsSync(RAW)) {
  console.log('Scarico la linea di costa da OpenStreetMap...');
  const data = await overpassQuery(coastlineQuery(BBOX));
  mkdirSync('data/raw', { recursive: true });
  writeFileSync(RAW, JSON.stringify(data));
}
const coast = JSON.parse(readFileSync(RAW, 'utf8')) as OverpassResponse;
const proj = makeProjection(PROJ_ORIGIN.lat, PROJ_ORIGIN.lon);
const lines = coast.elements
  .filter((e) => e.type === 'way' && e.geometry)
  .map((w) => w.geometry.map((g) => proj.toXY(g.lat, g.lon)));
const segs = segmentsFromLines(lines);
console.log(`Costa: ${coast.elements.length} tratti, ${segs.length} segmenti.`);

// --- Spiagge ---

const seed = JSON.parse(readFileSync('data/spots.seed.json', 'utf8')) as { zones: Zone[]; spots: SeedSpot[] };
const spots = seed.spots.map((s) => computeSpot(s, seed.zones, segs, proj, OPT));
const file: SpotsFile = {
  generatedAt: new Date().toISOString(),
  source: 'Costa © OpenStreetMap contributors (ODbL), natural=coastline',
  stepDeg: OPT.stepDeg,
  maxFetchKm: OPT.maxFetchKm,
  zones: seed.zones,
  spots,
};

const json = JSON.stringify(file, null, 2).replace(/\[\s*([-\d.,\s]+?)\s*\]/g, (_, nums: string) => `[${nums.replace(/\s+/g, ' ')}]`);
writeFileSync('data/spots.json', `${json}\n`);
mkdirSync('out', { recursive: true });
writeFileSync('out/spots-check.html', renderCheckMap(file, lines, proj));

for (const s of spots) {
  const open = s.fetchKm.filter((km) => km >= 10).length * OPT.stepDeg;
  console.log(
    `${s.name.padEnd(28)} ${s.side.padEnd(9)} guarda ${String(s.facingDeg).padStart(3)}° ${cardinalName(s.facingDeg).padEnd(10)} aperto ${String(open).padStart(3)}°  costa a ${s.coastDistM} m`,
  );
}
console.log('Scritti data/spots.json e out/spots-check.html');
