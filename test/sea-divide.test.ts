import { describe, expect, it } from 'vitest';
import { COAST_LAND } from '../src/app/coast.generated.ts';
import { divideBetween, PROJ_ORIGIN, SEA_DIVIDE, VIEW } from '../src/app/geo-view.ts';
import { makeProjection } from '../src/geo/projection.ts';

// --- Costa vera (OpenStreetMap, già proiettata in km) e punto dentro la terra ---

const proj = makeProjection(PROJ_ORIGIN.lat, PROJ_ORIGIN.lon);
const xy = ([lat, lon]: readonly [number, number]) => {
  const p = proj.toXY(lat, lon);
  return { x: p.x, y: -p.y };
};
const mainland = COAST_LAND.split('Z')[0]!
  .slice(1)
  .split('L')
  .map((s) => s.split(' ').map(Number) as [number, number]);
function onLand(p: { x: number; y: number }): boolean {
  let inside = false;
  for (let i = 0, j = mainland.length - 1; i < mainland.length; j = i++) {
    const [xi, yi] = mainland[i]!;
    const [xj, yj] = mainland[j]!;
    if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const along = (a: readonly [number, number], b: readonly [number, number], n: number) =>
  Array.from({ length: n + 1 }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] as const);

// --- Faro di Santa Maria di Leuca: confine IHO tra Ionio e Adriatico ---

const LIGHTHOUSE = [39.7969, 18.3589] as const;

describe('linea tra Ionio e Adriatico', () => {
  const pts = [...SEA_DIVIDE];
  const segs = pts.slice(1).map((b, i) => along(pts[i]!, b, 200));
  const samples = segs.flat();
  const firstSea = samples.findIndex((p) => !onLand(xy(p)));

  it('parte a nord della mappa, sulla terra', () => {
    expect(pts[0]![0]).toBeGreaterThan(VIEW.north + 0.2);
    expect(onLand(xy(pts[0]!))).toBe(true);
  });
  it('corre sulla terra ed entra in mare una volta sola', () => {
    expect(firstSea).toBeGreaterThan(0);
    expect(samples.slice(firstSea + 2).every((p) => !onLand(xy(p)))).toBe(true);
    expect(pts.at(-1)![0]).toBeLessThan(VIEW.south - 0.2);
  });
  it('entra in mare a Capo Santa Maria di Leuca', () => {
    const exit = xy(samples[firstSea]!);
    const light = xy(LIGHTHOUSE);
    expect(Math.hypot(exit.x - light.x, exit.y - light.y)).toBeLessThan(1.5);
  });
});

describe('linea ritagliata sull’inquadratura', () => {
  it('va dal bordo nord al bordo sud e a sud di Leuca resta sulla longitudine del capo', () => {
    const cut = divideBetween(40.63, 39.66);
    expect(cut[0]![0]).toBe(40.63);
    expect(cut.at(-1)).toEqual([39.66, 18.356]);
    expect(cut.every(([lat]) => lat <= 40.63 && lat >= 39.66)).toBe(true);
  });
});
