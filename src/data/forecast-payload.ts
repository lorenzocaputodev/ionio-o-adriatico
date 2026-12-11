import { PARAMS } from '../engine/params.ts';
import { skyHours } from '../engine/sun.ts';
import type { UvHour } from '../engine/uv.ts';
import { algaeBySpot, waterBySpot } from '../engine/water.ts';
import type { AlgaeSample, HourForecast, SkyHour, Spot, WaterSample } from '../types.ts';
import { fetchArpa } from './arpa.ts';
import { fetchForecasts, fetchUv } from './openmeteo.ts';

// --- Dati inviati al telefono: i prossimi giorni, solo le ore che servono ---

export interface ForecastPayload {
  fetchedAt: string;
  days: string[];
  spots: Record<string, HourForecast[]>;
  sky?: Record<string, SkyHour[]>;
  water?: Record<string, WaterSample>;
  algae?: Record<string, AlgaeSample>;
  uv?: UvHour[];
}

export function isPayload(x: unknown): x is ForecastPayload {
  if (typeof x !== 'object' || x === null) return false;
  const p = x as Partial<ForecastPayload>;
  return typeof p.fetchedAt === 'string' && Array.isArray(p.days) && typeof p.spots === 'object' && p.spots !== null && (p.uv === undefined || Array.isArray(p.uv));
}

let romeDateFormat: Intl.DateTimeFormat | null = null;

export function romeDate(now: Date, addDays = 0): string {
  romeDateFormat ??= new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' });
  const today = romeDateFormat.format(now);
  if (!addDays) return today;
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + addDays)).toISOString().slice(0, 10);
}

const r = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;
const rn = (v: number | null, digits: number) => (v === null ? null : r(v, digits));

export function compactHours(hours: HourForecast[]): HourForecast[] {
  const { fromHour, maxToHour } = PARAMS.dayWindow;
  return hours
    .filter((h) => {
      const hour = Number(h.time.slice(11, 13));
      return hour >= fromHour && hour <= maxToHour;
    })
    .map((h) => ({
      time: h.time,
      windKmh: r(h.windKmh, 1),
      gustKmh: r(h.gustKmh, 1),
      windFromDeg: Math.round(h.windFromDeg),
      precipMm: r(h.precipMm, 1),
      weatherCode: h.weatherCode,
      tempC: r(h.tempC, 1),
      waveM: rn(h.waveM, 2),
      waveFromDeg: rn(h.waveFromDeg, 0),
      wavePeriodS: rn(h.wavePeriodS, 1),
      swellM: rn(h.swellM ?? null, 2),
      swellPeriodS: rn(h.swellPeriodS ?? null, 1),
      seaTempC: rn(h.seaTempC, 1),
      altWindKmh: rn(h.altWindKmh, 1),
      altWindFromDeg: rn(h.altWindFromDeg, 0),
    }));
}

export function payloadDays(now: Date): string[] {
  return Array.from({ length: PARAMS.forecastDays }, (_, i) => romeDate(now, i));
}

export async function buildPayload(spots: Spot[], now: Date): Promise<ForecastPayload> {
  const days = payloadDays(now);
  const range = { startDate: days[0] as string, endDate: days[days.length - 1] as string };
  const [forecasts, arpa, uv] = await Promise.all([fetchForecasts(spots, range), fetchArpa(), fetchUv(range).catch(() => [])]);
  const out: Record<string, HourForecast[]> = {};
  for (const [id, hours] of forecasts) out[id] = compactHours(hours);
  const water = arpa ? { water: waterBySpot(spots, arpa.bathing), algae: algaeBySpot(spots, arpa.algae) } : {};
  const strong = uv.filter((h) => h.uv >= 1);
  return { fetchedAt: now.toISOString(), days, spots: out, sky: skyHours(spots, forecasts, days), ...water, ...(strong.length ? { uv: strong } : {}) };
}
