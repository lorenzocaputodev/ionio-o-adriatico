import { PARAMS } from './params.ts';
import type { AlgaeSample, Spot, WaterSample } from '../types.ts';

// --- Punti di prelievo ARPA ---

interface SamplePoint {
  name: string;
  lat: number;
  lon: number;
  date: string;
}

export interface BathingPoint extends SamplePoint {
  ok: boolean;
}

export interface AlgaePoint extends SamplePoint {
  abundant: boolean;
}

export function kmBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const kmX = 111.32 * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  return Math.hypot((lon2 - lon1) * kmX, (lat2 - lat1) * 110.574);
}

function nearestPoint<T extends SamplePoint>(spot: Spot, points: T[], maxKm: number): { point: T; km: number } | null {
  let best: { point: T; km: number } | null = null;
  for (const p of points) {
    const km = kmBetween(spot.lat, spot.lon, p.lat, p.lon);
    if (!best || km < best.km) best = { point: p, km };
  }
  return best && best.km <= maxKm ? best : null;
}

const round2 = (km: number) => Math.round(km * 100) / 100;

// --- Per ogni spiaggia: l'analisi più vicina e l'alga più vicina ---

export function waterBySpot(spots: Spot[], points: BathingPoint[]): Record<string, WaterSample> {
  const out: Record<string, WaterSample> = {};
  for (const s of spots) {
    const n = nearestPoint(s, points, PARAMS.waterMaxKm);
    if (n) out[s.id] = { date: n.point.date, ok: n.point.ok, place: n.point.name, km: round2(n.km) };
  }
  return out;
}

export function algaeBySpot(spots: Spot[], points: AlgaePoint[]): Record<string, AlgaeSample> {
  const out: Record<string, AlgaeSample> = {};
  for (const s of spots) {
    const n = nearestPoint(s, points, PARAMS.algaeMaxKm);
    if (n) out[s.id] = { date: n.point.date, abundant: n.point.abundant, place: n.point.name, km: round2(n.km) };
  }
  return out;
}

// --- Quando conta: analisi recenti rispetto al giorno scelto ---

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const recent = (sampled: string, day: string, maxDays: number) => {
  const d = daysBetween(sampled, day);
  return d >= 0 && d <= maxDays;
};

export function waterFresh(w: WaterSample, day: string): boolean {
  return recent(w.date, day, PARAMS.waterRecentDays);
}

export function closedForBath(w: WaterSample | undefined, day: string): boolean {
  return !!w && !w.ok && recent(w.date, day, PARAMS.waterRecentDays);
}

export function algaeAlert(a: AlgaeSample | undefined, day: string): boolean {
  return !!a && a.abundant && recent(a.date, day, PARAMS.algaeRecentDays);
}
