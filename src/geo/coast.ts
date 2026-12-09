import { bearingVector, vectorBearing, type Point } from './projection.ts';

// --- Segmenti di costa ---
// Convenzione OpenStreetMap per natural=coastline: terra a sinistra, mare a destra del verso del tratto.

export interface Segment {
  a: Point;
  b: Point;
}

export function segmentsFromLines(lines: Point[][]): Segment[] {
  const segs: Segment[] = [];
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1];
      const b = line[i];
      if (a && b && (a.x !== b.x || a.y !== b.y)) segs.push({ a, b });
    }
  }
  return segs;
}

export function segmentsNear(segs: Segment[], p: Point, radiusKm: number): Segment[] {
  return segs.filter(
    (s) =>
      Math.min(s.a.x, s.b.x) <= p.x + radiusKm &&
      Math.max(s.a.x, s.b.x) >= p.x - radiusKm &&
      Math.min(s.a.y, s.b.y) <= p.y + radiusKm &&
      Math.max(s.a.y, s.b.y) >= p.y - radiusKm,
  );
}

// --- Punto più vicino e punto in mare ---

export interface Nearest {
  point: Point;
  segment: Segment;
  distKm: number;
}

export function nearestOnCoast(segs: Segment[], p: Point): Nearest | null {
  let best: Nearest | null = null;
  for (const s of segs) {
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const len2 = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / len2));
    const q = { x: s.a.x + t * dx, y: s.a.y + t * dy };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (!best || d < best.distKm) best = { point: q, segment: s, distKm: d };
  }
  return best;
}

export function seaPointFrom(nearest: Nearest, offsetKm: number): Point {
  const { a, b } = nearest.segment;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const right = { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
  return { x: nearest.point.x + right.x * offsetKm, y: nearest.point.y + right.y * offsetKm };
}

// --- Raggi: km di mare aperto in una direzione ---

export interface Hit {
  km: number;
  fromSea: boolean;
}

export function firstHit(segs: Segment[], origin: Point, bearingDeg: number, maxKm: number): Hit | null {
  const r = bearingVector(bearingDeg);
  let best: Hit | null = null;
  for (const s of segs) {
    const sx = s.b.x - s.a.x;
    const sy = s.b.y - s.a.y;
    const denom = r.x * sy - r.y * sx;
    if (Math.abs(denom) < 1e-12) continue;
    const qx = s.a.x - origin.x;
    const qy = s.a.y - origin.y;
    const t = (qx * sy - qy * sx) / denom;
    const u = (qx * r.y - qy * r.x) / denom;
    if (t > 1e-9 && u >= 0 && u <= 1 && t < (best?.km ?? maxKm)) best = { km: t, fromSea: denom < 0 };
  }
  return best;
}

export function rayDistance(segs: Segment[], origin: Point, bearingDeg: number, maxKm: number): number {
  return firstHit(segs, origin, bearingDeg, maxKm)?.km ?? maxKm;
}

// --- Mare o terra: chi parte dal mare incontra la costa dal lato del mare ---

export function isSeaPoint(segs: Segment[], p: Point, rays = 16, maxKm = 6): boolean {
  let sea = 0;
  let land = 0;
  for (let i = 0; i < rays; i++) {
    const hit = firstHit(segs, p, (i * 360) / rays, maxKm);
    if (hit) hit.fromSea ? sea++ : land++;
  }
  return sea > land;
}

export function fetchProfile(segs: Segment[], origin: Point, stepDeg: number, maxKm: number): number[] {
  const out: number[] = [];
  for (let deg = 0; deg < 360; deg += stepDeg) out.push(rayDistance(segs, origin, deg, maxKm));
  return out;
}

// --- Direzione verso cui guarda la spiaggia ---

export function facingFromFetch(fetchKm: number[], stepDeg: number): number {
  let x = 0;
  let y = 0;
  fetchKm.forEach((km, i) => {
    const v = bearingVector(i * stepDeg);
    x += v.x * km;
    y += v.y * km;
  });
  return vectorBearing({ x, y });
}

export function fetchAt(fetchKm: number[], stepDeg: number, bearingDeg: number): number {
  const n = fetchKm.length;
  const pos = (((bearingDeg % 360) + 360) % 360) / stepDeg;
  const i0 = Math.floor(pos) % n;
  const i1 = (i0 + 1) % n;
  const f = pos - Math.floor(pos);
  return (fetchKm[i0] ?? 0) * (1 - f) + (fetchKm[i1] ?? 0) * f;
}
