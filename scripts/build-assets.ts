import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import type { OverpassResponse } from '../src/data/overpass.ts';
import { makeProjection, type Point } from '../src/geo/projection.ts';
import { simplifyLine } from '../src/geo/simplify.ts';
import { divideBetween, PROJ_ORIGIN, SEA_DIVIDE, VIEW } from '../src/app/geo-view.ts';

// --- Sagoma del Salento dai tratti di costa (terra a sinistra del verso OSM) ---

const coast = JSON.parse(readFileSync('data/raw/coastline.json', 'utf8')) as OverpassResponse;
const proj = makeProjection(PROJ_ORIGIN.lat, PROJ_ORIGIN.lon);
type LL = { lat: number; lon: number };
const key = (p: LL) => `${p.lat.toFixed(7)},${p.lon.toFixed(7)}`;
const ways = coast.elements.filter((w) => w.geometry?.length > 1);
const starts = new Map(ways.map((w) => [key(w.geometry[0] as LL), w]));

let mainland: LL[] = [];
for (const w of ways) {
  const chain: LL[] = [];
  const seen = new Set<number>();
  let cur: (typeof ways)[number] | undefined = w;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.push(...(chain.length ? cur.geometry.slice(1) : cur.geometry));
    cur = starts.get(key(cur.geometry[cur.geometry.length - 1] as LL));
  }
  if (chain.length > mainland.length) mainland = chain;
}

const inView = (p: LL, m = 0) =>
  p.lat >= VIEW.south - m && p.lat <= VIEW.north + m && p.lon >= VIEW.west - m && p.lon <= VIEW.east + m;
const islands = ways
  .filter((w) => key(w.geometry[0] as LL) === key(w.geometry[w.geometry.length - 1] as LL))
  .filter((w) => w.geometry.some((p) => inView(p)) && w.geometry.length >= 12)
  .map((w) => w.geometry as LL[]);

// --- Poligono della terra: costa + chiusura dal lato terra (nord-ovest, fuori vista) ---

const toXY = (p: LL) => proj.toXY(p.lat, p.lon);
const first = mainland[0] as LL;
const last = mainland[mainland.length - 1] as LL;
const corner = { lat: Math.max(first.lat, last.lat) + 1, lon: Math.min(first.lon, last.lon) - 1 };
const land: Point[] = [...mainland, { lat: corner.lat, lon: last.lon }, corner, { lat: first.lat, lon: corner.lon }].map(toXY);

const fmt = (n: number) => (Math.round(n * 100) / 100).toString();
const pathD = (pts: Point[]) => `M${pts.map((p) => `${fmt(p.x)} ${fmt(-p.y)}`).join('L')}Z`;

const sw = toXY({ lat: VIEW.south, lon: VIEW.west });
const ne = toXY({ lat: VIEW.north, lon: VIEW.east });
const viewBox = `${fmt(sw.x)} ${fmt(-ne.y)} ${fmt(ne.x - sw.x)} ${fmt(ne.y - sw.y)}`;

function landPath(tol: number, withIslands: boolean): string {
  const main = pathD(simplifyLine(land, tol));
  if (!withIslands) return main;
  return main + islands.map((isl) => pathD(simplifyLine(isl.map(toXY), tol))).join('');
}

const mapLand = landPath(0.1, true);
writeFileSync(
  'src/app/coast.generated.ts',
  `// --- Generato da scripts/build-assets.ts: costa © OpenStreetMap contributors (ODbL) ---\n\nexport const COAST_VIEWBOX = '${viewBox}';\nexport const COAST_LAND = '${mapLand}';\n`,
);

// --- Icone ---

const IONIO = '#0B7F77';
const ADRIATICO = '#2B63C9';
const PIETRA = '#F1EDE4';

function iconSvg(size: number, safe: number, tol: number): string {
  const iconView = { lat0: 39.72, lat1: 40.62, lon0: 17.62, lon1: 18.62 };
  const a = toXY({ lat: iconView.lat0, lon: iconView.lon0 });
  const b = toXY({ lat: iconView.lat1, lon: iconView.lon1 });
  const w = b.x - a.x;
  const h = b.y - a.y;
  const side = Math.max(w, h) / safe;
  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2;
  const vb = `${fmt(cx - side / 2)} ${fmt(-cy - side / 2)} ${fmt(side)} ${fmt(side)}`;
  const top = Math.min(SEA_DIVIDE[0]![0], proj.toLatLon({ x: cx, y: cy + side / 2 }).lat);
  const bottom = proj.toLatLon({ x: cx, y: cy - side / 2 }).lat;
  const west = proj.toLatLon({ x: cx - side / 2, y: cy }).lon - 0.5;
  const ionio = pathD([{ lat: top, lon: west }, ...divideBetween(top, bottom).map(([lat, lon]) => ({ lat, lon })), { lat: bottom, lon: west }].map(toXY));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${vb}">
<rect x="${fmt(cx - side / 2)}" y="${fmt(-cy - side / 2)}" width="${fmt(side)}" height="${fmt(side)}" fill="${ADRIATICO}"/>
<path d="${ionio}" fill="${IONIO}"/>
<path d="${landPath(tol, false)}" fill="${PIETRA}"/>
</svg>`;
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon.svg', iconSvg(512, 0.92, 0.3));
const jobs: [string, number, number, number][] = [
  ['public/icons/icon-192.png', 192, 0.92, 0.4],
  ['public/icons/icon-512.png', 512, 0.92, 0.15],
  ['public/icons/maskable-512.png', 512, 0.7, 0.2],
  ['public/icons/apple-touch-icon.png', 180, 0.85, 0.45],
];
for (const [file, size, safe, tol] of jobs) {
  await sharp(Buffer.from(iconSvg(size, safe, tol))).png().toFile(file);
}
console.log(`Costa: ${mainland.length} punti, ${islands.length} isole. Scritti src/app/coast.generated.ts e public/icons/*`);
