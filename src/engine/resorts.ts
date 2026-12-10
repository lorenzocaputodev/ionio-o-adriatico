import { PARAMS } from './params.ts';
import { kmBetween } from './water.ts';
import type { Spot } from '../types.ts';

// --- Lidi attrezzati vicino alle spiagge ---

export interface ResortPoint {
  name: string | null;
  lat: number;
  lon: number;
}

export function uniqueResorts(points: ResortPoint[], sameKm: number = PARAMS.resortSameKm): ResortPoint[] {
  const out: ResortPoint[] = [];
  const key = (n: string | null) => n?.toLowerCase().replace(/^lido\s+/, '').replace(/\s+/g, ' ').trim() ?? null;
  for (const p of points) {
    const twin = out.some((q) => key(q.name) !== null && key(q.name) === key(p.name) && kmBetween(p.lat, p.lon, q.lat, q.lon) <= sameKm);
    if (!twin) out.push(p);
  }
  return out;
}

export function resortsBySpot(spots: Pick<Spot, 'id' | 'lat' | 'lon'>[], points: ResortPoint[], maxKm: number = PARAMS.resortMaxKm): Record<string, number> {
  const unique = uniqueResorts(points);
  const out: Record<string, number> = {};
  for (const s of spots) {
    const n = unique.filter((p) => kmBetween(s.lat, s.lon, p.lat, p.lon) <= maxKm).length;
    if (n) out[s.id] = n;
  }
  return out;
}
