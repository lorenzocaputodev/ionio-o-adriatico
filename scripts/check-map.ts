import type { Point, Projection } from '../src/geo/projection.ts';
import { bearingVector } from '../src/geo/projection.ts';
import { cardinalName } from '../src/engine/wind.ts';
import type { Side, SpotsFile } from '../src/types.ts';

// --- Mappa di controllo in SVG ---

const COLORS: Record<Side, string> = { adriatico: '#1f6fb2', ionio: '#c2571a', leuca: '#7a3fa0' };

function simplify(line: Point[], minKm: number): Point[] {
  const out: Point[] = [];
  for (const p of line) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= minKm) out.push(p);
  }
  const end = line[line.length - 1];
  if (end && out[out.length - 1] !== end) out.push(end);
  return out;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function renderCheckMap(file: SpotsFile, coast: Point[][], proj: Projection): string {
  const pts = file.spots.map((s) => proj.toXY(s.seaLat, s.seaLon));
  const minX = Math.min(...pts.map((p) => p.x)) - 12;
  const maxX = Math.max(...pts.map((p) => p.x)) + 12;
  const minY = Math.min(...pts.map((p) => p.y)) - 8;
  const maxY = Math.max(...pts.map((p) => p.y)) + 8;
  const inBox = (p: Point) => p.x >= minX - 5 && p.x <= maxX + 5 && p.y >= minY - 5 && p.y <= maxY + 5;

  const coastPaths = coast
    .map((line) => simplify(line.filter(inBox), 0.08))
    .filter((l) => l.length > 1)
    .map((l) => `<path d="M${l.map((p) => `${p.x.toFixed(2)},${(-p.y).toFixed(2)}`).join('L')}"/>`)
    .join('');

  const spotsSvg = file.spots
    .map((s, i) => {
      const o = pts[i];
      if (!o) return '';
      const color = COLORS[s.side];
      const rose = s.fetchKm
        .map((km, k) => {
          const v = bearingVector(k * file.stepDeg);
          const r = 2.2 * Math.sqrt(km / file.maxFetchKm);
          return `${(o.x + v.x * r).toFixed(2)},${(-(o.y + v.y * r)).toFixed(2)}`;
        })
        .join(' ');
      const f = bearingVector(s.facingDeg);
      const tip = { x: o.x + f.x * 3.2, y: o.y + f.y * 3.2 };
      const labelX = o.x + (s.side === 'ionio' ? -1.2 : 1.2);
      const anchor = s.side === 'ionio' ? 'end' : 'start';
      return `<g><polygon points="${rose}" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="0.06"/>
<line x1="${o.x.toFixed(2)}" y1="${(-o.y).toFixed(2)}" x2="${tip.x.toFixed(2)}" y2="${(-tip.y).toFixed(2)}" stroke="${color}" stroke-width="0.18" marker-end="url(#arrow)"/>
<circle cx="${o.x.toFixed(2)}" cy="${(-o.y).toFixed(2)}" r="0.25" fill="${color}"/>
<text x="${labelX.toFixed(2)}" y="${(-o.y + 0.35).toFixed(2)}" text-anchor="${anchor}" fill="${color}">${esc(s.name)}</text></g>`;
    })
    .join('\n');

  const rows = file.spots
    .map((s) => {
      const open = s.fetchKm.filter((km) => km >= 10).length * file.stepDeg;
      const warn = [
        s.coastDistM > 800 ? `coordinate a ${s.coastDistM} m dalla costa` : '',
        open < 40 ? 'quasi chiusa: controllare' : '',
      ]
        .filter(Boolean)
        .join('; ');
      return `<tr><td>${esc(s.name)}</td><td>${esc(s.zone)}</td><td>${s.facingDeg}° (${cardinalName(s.facingDeg)})</td><td>${open}°</td><td>${s.coastDistM} m</td><td>${esc(s.bottom)}</td><td class="w">${esc(warn)}</td></tr>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><title>Spiagge: mappa di controllo</title>
<style>
body{font:14px/1.4 system-ui,sans-serif;margin:16px;color:#1d1d1d;background:#faf8f4}
svg{width:100%;height:auto;max-height:90vh;background:#eef4f8;border:1px solid #ccd}
svg path{fill:none;stroke:#4a4a4a;stroke-width:0.07}
svg text{font-size:0.75px;font-weight:600}
table{border-collapse:collapse;margin-top:16px}td,th{border-bottom:1px solid #ddd;padding:3px 8px;text-align:left}
.w{color:#b00020}
</style></head><body>
<h1>Spiagge: mappa di controllo</h1>
<p>Generata ${esc(file.generatedAt)}. Per ogni spiaggia: punto in mare a 150 m dalla riva, freccia verso cui guarda, petalo = km di mare aperto in ogni direzione (fino a ${file.maxFetchKm} km). Blu Adriatico, arancio Ionio, viola Leuca. Costa © OpenStreetMap contributors (ODbL).</p>
<svg viewBox="${minX.toFixed(1)} ${(-maxY).toFixed(1)} ${(maxX - minX).toFixed(1)} ${(maxY - minY).toFixed(1)}" xmlns="http://www.w3.org/2000/svg">
<defs><marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0L10,5L0,10z" fill="#333" stroke="none"/></marker></defs>
${coastPaths}
${spotsSvg}
</svg>
<table><thead><tr><th>Spiaggia</th><th>Zona</th><th>Guarda verso</th><th>Settori aperti (≥10 km)</th><th>Distanza dalla costa</th><th>Fondo</th><th>Da controllare</th></tr></thead><tbody>
${rows}
</tbody></table>
</body></html>`;
}
