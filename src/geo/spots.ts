import type { SeedSpot, Spot, Zone } from '../types.ts';
import {
  fetchProfile,
  facingFromFetch,
  isSeaPoint,
  nearestOnCoast,
  rayDistance,
  seaPointFrom,
  segmentsNear,
  type Segment,
} from './coast.ts';
import { bearingVector, type Point, type Projection } from './projection.ts';

// --- Esposizione di una spiaggia ---

export interface ExposureOptions {
  stepDeg: number;
  maxFetchKm: number;
  seaOffsetKm: number;
}

const RING_KM = [0.15, 0.3, 0.5, 0.8, 1.2];
const RING_BEARINGS = 24;
const MIN_COAST_KM = 0.1;
const OPEN_FETCH_KM = 10;

export function choosePointInSea(segs: Segment[], seed: Point, opt: ExposureOptions): Point | null {
  const local = segmentsNear(segs, seed, 8);
  const nearest = nearestOnCoast(local, seed);
  if (!nearest) return null;
  const candidates: Point[] = [seaPointFrom(nearest, opt.seaOffsetKm)];
  for (const km of RING_KM) {
    for (let i = 0; i < RING_BEARINGS; i++) {
      const v = bearingVector((i * 360) / RING_BEARINGS);
      candidates.push({ x: seed.x + v.x * km, y: seed.y + v.y * km });
    }
  }
  const reachesOpenSea = (p: Point) => {
    for (let deg = 0; deg < 360; deg += opt.stepDeg) {
      if (rayDistance(segs, p, deg, OPEN_FETCH_KM + 0.01) > OPEN_FETCH_KM) return true;
    }
    return false;
  };
  const valid = candidates
    .map((p) => ({ p, d: Math.hypot(p.x - seed.x, p.y - seed.y) }))
    .sort((a, b) => a.d - b.d)
    .find(({ p }) => {
      const n = nearestOnCoast(local, p);
      return n !== null && n.distKm >= MIN_COAST_KM && isSeaPoint(local, p) && reachesOpenSea(segmentsNear(segs, p, OPEN_FETCH_KM + 1));
    });
  return valid?.p ?? null;
}

export function computeSpot(
  seed: SeedSpot,
  zones: Zone[],
  segs: Segment[],
  proj: Projection,
  opt: ExposureOptions,
): Spot {
  const zone = zones.find((z) => z.id === seed.zone);
  if (!zone) throw new Error(`Zona sconosciuta per ${seed.id}: ${seed.zone}`);
  const p = proj.toXY(seed.lat, seed.lon);
  const near = segmentsNear(segs, p, opt.maxFetchKm + 2);
  const sea = choosePointInSea(near, p, opt);
  if (!sea) throw new Error(`Nessun punto in mare valido vicino a ${seed.id}`);
  const coast = nearestOnCoast(near, p);
  const fetchKm = fetchProfile(near, sea, opt.stepDeg, opt.maxFetchKm).map((km) => Math.round(km * 100) / 100);
  const seaLL = proj.toLatLon(sea);
  return {
    ...seed,
    side: zone.side,
    seaLat: Math.round(seaLL.lat * 1e5) / 1e5,
    seaLon: Math.round(seaLL.lon * 1e5) / 1e5,
    facingDeg: Math.round(facingFromFetch(fetchKm, opt.stepDeg)),
    fetchKm,
    coastDistM: Math.round((coast?.distKm ?? 0) * 1000),
  };
}
