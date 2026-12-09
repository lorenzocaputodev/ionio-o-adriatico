// --- Proiezione locale in km ---

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LON_EQUATOR = 111.32;

export interface Point {
  x: number;
  y: number;
}

export interface Projection {
  toXY(lat: number, lon: number): Point;
  toLatLon(p: Point): { lat: number; lon: number };
}

export function makeProjection(lat0: number, lon0: number): Projection {
  const kx = KM_PER_DEG_LON_EQUATOR * Math.cos((lat0 * Math.PI) / 180);
  return {
    toXY: (lat, lon) => ({ x: (lon - lon0) * kx, y: (lat - lat0) * KM_PER_DEG_LAT }),
    toLatLon: (p) => ({ lat: lat0 + p.y / KM_PER_DEG_LAT, lon: lon0 + p.x / kx }),
  };
}

// --- Angoli (gradi bussola: 0 = nord, 90 = est) ---

export function normDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function angleDiff(a: number, b: number): number {
  const d = Math.abs(normDeg(a) - normDeg(b));
  return d > 180 ? 360 - d : d;
}

export function bearingVector(deg: number): Point {
  const r = (deg * Math.PI) / 180;
  return { x: Math.sin(r), y: Math.cos(r) };
}

export function vectorBearing(p: Point): number {
  return normDeg((Math.atan2(p.x, p.y) * 180) / Math.PI);
}
