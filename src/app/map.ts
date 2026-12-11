import { makeProjection } from '../geo/projection.ts';
import { COAST_LAND, COAST_VIEWBOX } from './coast.generated.ts';
import { divideBetween, PROJ_ORIGIN, VIEW } from './geo-view.ts';

// --- Mappa del Salento in SVG (unità: km) ---

const proj = makeProjection(PROJ_ORIGIN.lat, PROJ_ORIGIN.lon);
const f = (n: number) => n.toFixed(2);
const xy = (lat: number, lon: number) => {
  const p = proj.toXY(lat, lon);
  return { x: p.x, y: -p.y };
};
const poly = (pts: [number, number][]) =>
  `M${pts
    .map(([lat, lon]) => {
      const p = xy(lat, lon);
      return `${f(p.x)} ${f(p.y)}`;
    })
    .join('L')}Z`;

const M = 0.1;
const SIDE = 0.5;
const N = VIEW.north + M;
const S = VIEW.south - M;
const W = VIEW.west - SIDE;
const E = VIEW.east + SIDE;
const RECT = poly([[N, W], [N, E], [S, E], [S, W]]);
const IONIO_AREA = poly([[N, W], ...divideBetween(N, S), [S, W]]);
const LECCE = xy(40.352, 18.17);
const [vx, vy, vw, vh] = COAST_VIEWBOX.split(' ').map(Number) as [number, number, number, number];
const PAD = 5;
const VIEWBOX = `${f(vx - PAD)} ${f(vy - PAD)} ${f(vw + 2 * PAD)} ${f(vh + 2 * PAD)}`;

const drift = (w: number, s: number, on: boolean) =>
  on ? `<animateTransform attributeName="patternTransform" type="translate" from="0 0" to="${w} 0" dur="${s}s" repeatCount="indefinite"/>` : '';
const WAVES = [
  () => '',
  (on: boolean) => `<pattern id="onde-1" width="6" height="3.2" patternUnits="userSpaceOnUse">${drift(6, 7, on)}<path d="M0 1.6q1.5-1 3 0t3 0" class="onda"/></pattern>`,
  (on: boolean) => `<pattern id="onde-2" width="4" height="1.9" patternUnits="userSpaceOnUse">${drift(4, 3.5, on)}<path d="M0 1q1-.9 2 0t2 0" class="onda onda-forte"/></pattern>`,
];

export type SeaRole = 'vince' | 'perde' | 'pari' | 'attesa';

export interface MapPin {
  lat: number;
  lon: number;
  facingDeg: number;
  rank: number;
}

export interface MapInput {
  label: string;
  ionio: { role: SeaRole; texture: 0 | 1 | 2 };
  adriatico: { role: SeaRole; texture: 0 | 1 | 2 };
  pins: MapPin[];
  moving: boolean;
}

const PIN_TRIES = [
  { turn: 0, len: 4 },
  { turn: 0, len: 9 },
  { turn: 35, len: 7 },
  { turn: -35, len: 7 },
  { turn: 0, len: 14 },
];
const PIN_GAP = 6.8;

function placePins(pins: MapPin[]): { pin: MapPin; q: { x: number; y: number } }[] {
  const placed: { pin: MapPin; q: { x: number; y: number } }[] = [];
  for (const d of [...pins].sort((a, b) => a.rank - b.rank)) {
    const p = xy(d.lat, d.lon);
    const spots = PIN_TRIES.map(({ turn, len }) => {
      const a = ((d.facingDeg + turn) * Math.PI) / 180;
      return { x: p.x + len * Math.sin(a), y: p.y - len * Math.cos(a) };
    });
    const q = spots.find((c) => placed.every((o) => Math.hypot(o.q.x - c.x, o.q.y - c.y) >= PIN_GAP)) ?? spots[0]!;
    placed.push({ pin: d, q });
  }
  return placed;
}

function pin(d: MapPin, q: { x: number; y: number }): string {
  const p = xy(d.lat, d.lon);
  return `<g class="pin" data-rank="${d.rank}"><line class="filo" x1="${f(p.x)}" y1="${f(p.y)}" x2="${f(q.x)}" y2="${f(q.y)}"/><circle class="punto" cx="${f(p.x)}" cy="${f(p.y)}" r="0.7"/><circle class="numero" cx="${f(q.x)}" cy="${f(q.y)}" r="2.6"/><text class="numero-testo" x="${f(q.x)}" y="${f(q.y)}">${d.rank}</text></g>`;
}

// --- Forme della mappa per la card (stesse coordinate dell'SVG) ---

export interface MapShapes {
  viewBox: [number, number, number, number];
  rect: string;
  ionio: string;
  land: string;
  lecce: { x: number; y: number };
  pins: { rank: number; p: { x: number; y: number }; q: { x: number; y: number } }[];
}

export function mapShapes(pins: MapPin[]): MapShapes {
  return {
    viewBox: [vx - PAD, vy - PAD, vw + 2 * PAD, vh + 2 * PAD],
    rect: RECT,
    ionio: IONIO_AREA,
    land: COAST_LAND,
    lecce: LECCE,
    pins: placePins(pins).map(({ pin: d, q }) => ({ rank: d.rank, p: xy(d.lat, d.lon), q })),
  };
}

export function mapSvg(input: MapInput): string {
  const textures = [input.ionio.texture, input.adriatico.texture];
  const defs = [...new Set(textures)].map((t) => WAVES[t]?.(input.moving) ?? '').join('');
  const overlay = (t: number, d: string, rule = '') => (t ? `<path d="${d}" fill="url(#onde-${t})" ${rule}/>` : '');
  const pins = placePins(input.pins).reverse();
  return `<svg class="mappa" viewBox="${VIEWBOX}" role="img" aria-label="${input.label}" preserveAspectRatio="xMidYMid meet">
<defs>${defs}</defs>
<path class="mare mare-adriatico mare-${input.adriatico.role}" d="${RECT}"/>
<path class="mare mare-ionio mare-${input.ionio.role}" d="${IONIO_AREA}"/>
${overlay(input.adriatico.texture, `${RECT}${IONIO_AREA}`, 'fill-rule="evenodd"')}
${overlay(input.ionio.texture, IONIO_AREA)}
<path class="terra" d="${COAST_LAND}"/>
<circle class="citta" cx="${f(LECCE.x)}" cy="${f(LECCE.y)}" r="1"/><text class="citta-nome" x="${f(LECCE.x + 1.8)}" y="${f(LECCE.y)}">Lecce</text>
${pins.map((x) => pin(x.pin, x.q)).join('')}
</svg>`;
}
