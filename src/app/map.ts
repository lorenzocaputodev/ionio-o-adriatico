import { makeProjection } from '../geo/projection.ts';
import { COAST_LAND, COAST_VIEWBOX } from './coast.generated.ts';
import { PROJ_ORIGIN, VIEW } from './geo-view.ts';
import type { Level } from './view-model.ts';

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
const N = VIEW.north + M;
const S = VIEW.south - M;
const W = VIEW.west - M;
const E = VIEW.east + M;
const RECT = poly([[N, W], [N, E], [S, E], [S, W]]);
const IONIO_AREA = poly([[N, W], [N, 17.95], [40.17, 18.13], [39.8, 18.36], [S, 18.36], [S, W]]);

const WAVES = [
  '',
  '<pattern id="onde-1" width="6" height="3.2" patternUnits="userSpaceOnUse"><path d="M0 1.6q1.5-1 3 0t3 0" class="onda"/></pattern>',
  '<pattern id="onde-2" width="4" height="1.9" patternUnits="userSpaceOnUse"><path d="M0 1q1-.9 2 0t2 0" class="onda onda-forte"/></pattern>',
];

export interface MapDot {
  lat: number;
  lon: number;
  level: Level;
  rank: number | null;
  facingDeg: number;
}

export interface MapInput {
  label: string;
  ionio: { texture: 0 | 1 | 2; name: string; state: string };
  adriatico: { texture: 0 | 1 | 2; name: string; state: string };
  dots: MapDot[];
}

function seaLabel(lat: number, lon: number, name: string, state: string): string {
  const p = xy(lat, lon);
  return `<text class="mare-nome" x="${f(p.x)}" y="${f(p.y)}">${name}</text><text class="mare-stato" x="${f(p.x)}" y="${f(p.y + 3.4)}">${state}</text>`;
}

function dot(d: MapDot): string {
  const p = xy(d.lat, d.lon);
  if (d.rank === null) {
    const r = d.level === 'good' ? 1 : d.level === 'ok' ? 0.85 : 0.45;
    return `<circle class="punto punto-${d.level}" cx="${f(p.x)}" cy="${f(p.y)}" r="${r}"/>`;
  }
  const a = (d.facingDeg * Math.PI) / 180;
  const q = { x: p.x + 3.2 * Math.sin(a), y: p.y - 3.2 * Math.cos(a) };
  return `<line class="filo" x1="${f(p.x)}" y1="${f(p.y)}" x2="${f(q.x)}" y2="${f(q.y)}"/><circle class="punto punto-good" cx="${f(p.x)}" cy="${f(p.y)}" r="0.8"/><circle class="numero" cx="${f(q.x)}" cy="${f(q.y)}" r="1.9"/><text class="numero-testo" x="${f(q.x)}" y="${f(q.y + 0.85)}">${d.rank}</text>`;
}

export function mapSvg(input: MapInput): string {
  const textures = [input.ionio.texture, input.adriatico.texture];
  const defs = [...new Set(textures)].map((t) => WAVES[t]).join('');
  const overlay = (t: number, d: string, rule = '') => (t ? `<path d="${d}" fill="url(#onde-${t})" ${rule}/>` : '');
  const ranked = input.dots.filter((d) => d.rank !== null).sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0));
  return `<svg class="mappa" viewBox="${COAST_VIEWBOX}" role="img" aria-label="${input.label}" preserveAspectRatio="xMidYMid slice">
<defs>${defs}</defs>
<path class="mare mare-adriatico" d="${RECT}"/>
<path class="mare mare-ionio" d="${IONIO_AREA}"/>
${overlay(input.adriatico.texture, `${RECT}${IONIO_AREA}`, 'fill-rule="evenodd"')}
${overlay(input.ionio.texture, IONIO_AREA)}
<path class="terra" d="${COAST_LAND}"/>
${seaLabel(39.93, 17.86, input.ionio.name, input.ionio.state)}
${seaLabel(40.45, 18.45, input.adriatico.name, input.adriatico.state)}
${input.dots.filter((d) => d.rank === null).map(dot).join('')}
${ranked.map(dot).join('')}
</svg>`;
}
