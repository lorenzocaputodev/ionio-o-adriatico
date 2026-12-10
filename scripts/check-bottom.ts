import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SALENTO_BBOX } from './cli.ts';
import { overpassQuery } from '../src/data/overpass.ts';
import type { SeedSpot } from '../src/types.ts';

// --- Parametri: npm run bottom (-- --refresh per riscaricare) ---

const RAW = 'data/raw/bottom.json';
const RADIUS_KM = 0.25;
const SAND = new Set(['sand', 'fine_gravel']);
const PEBBLES = new Set(['pebblestone', 'pebbles', 'gravel', 'shingle', 'stones']);

interface Point {
  lat: number;
  lon: number;
}
interface Element {
  type: 'node' | 'way' | 'relation';
  lat?: number;
  lon?: number;
  geometry?: Point[];
  members?: { geometry?: Point[] }[];
  tags?: Record<string, string>;
}

// --- Spiagge e roccia da OpenStreetMap ---

if (process.argv.includes('--refresh') || !existsSync(RAW)) {
  console.log('Scarico spiagge e scogliere da OpenStreetMap...');
  const b = SALENTO_BBOX.join(',');
  const data = await overpassQuery(`[out:json][timeout:170];(nwr["natural"="beach"](${b});way["natural"="cliff"](${b});nwr["natural"="bare_rock"](${b}););out tags geom;`);
  mkdirSync('data/raw', { recursive: true });
  writeFileSync(RAW, JSON.stringify(data));
}
const elements = (JSON.parse(readFileSync(RAW, 'utf8')) as { elements: Element[] }).elements;

const points = (e: Element): Point[] => {
  if (e.lat !== undefined && e.lon !== undefined) return [{ lat: e.lat, lon: e.lon }];
  return [...(e.geometry ?? []), ...(e.members ?? []).flatMap((m) => m.geometry ?? [])];
};

const km = (a: Point, b: Point) => Math.hypot((a.lon - b.lon) * 111.32 * Math.cos((a.lat * Math.PI) / 180), (a.lat - b.lat) * 110.574);
const near = (spot: Point, e: Element) => Math.min(...points(e).map((p) => km(spot, p)));

type Kind = 'sabbia' | 'ciottoli' | 'spiaggia senza tipo' | 'roccia';

function kindOf(e: Element): Kind | null {
  const t = e.tags ?? {};
  if (t.natural === 'cliff' || t.natural === 'bare_rock') return 'roccia';
  if (t.natural !== 'beach') return null;
  const s = t.surface ?? '';
  if (SAND.has(s)) return 'sabbia';
  if (PEBBLES.has(s)) return 'ciottoli';
  if (s === 'rock' || s === 'bare_rock') return 'roccia';
  return 'spiaggia senza tipo';
}

// --- Confronto con il fondo scritto a mano ---

const seed = (JSON.parse(readFileSync('data/spots.seed.json', 'utf8')) as { spots: SeedSpot[] }).spots;
const typed = elements.map((e) => ({ e, kind: kindOf(e) })).filter((x): x is { e: Element; kind: Kind } => x.kind !== null);

let differ = 0;
let unknown = 0;
for (const s of seed) {
  const found = new Map<Kind, number>();
  for (const { e, kind } of typed) {
    const d = near(s, e);
    if (d <= RADIUS_KM && d < (found.get(kind) ?? Infinity)) found.set(kind, d);
  }
  const soft = found.has('sabbia') || found.has('spiaggia senza tipo');
  const hard = found.has('roccia') || found.has('ciottoli');
  const osm = soft && hard ? 'misto' : soft ? 'sabbia' : hard ? 'scoglio' : '?';
  const detail = [...found].map(([k, d]) => `${k} ${Math.round(d * 1000)} m`).join(', ') || 'niente entro 250 m';
  const mark = osm === '?' ? '?' : osm === s.bottom ? ' ' : '≠';
  if (osm === '?') unknown++;
  else if (osm !== s.bottom) differ++;
  console.log(`${mark} ${s.name.padEnd(28)} scritto: ${s.bottom.padEnd(7)} OSM: ${osm.padEnd(7)} (${detail})`);
}
console.log(`\n${differ} spiagge su ${seed.length} non concordano, ${unknown} senza dati vicini su OpenStreetMap.`);
