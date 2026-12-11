import { fetchAt } from '../geo/coast.ts';
import { PARAMS } from '../engine/params.ts';
import type { UvHour } from '../engine/uv.ts';
import type { HourForecast, Spot } from '../types.ts';

// --- Indirizzi e modelli ---

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const HISTORICAL_URL = 'https://historical-forecast-api.open-meteo.com/v1/forecast';
export const MARINE_URL = 'https://marine-api.open-meteo.com/v1/marine';
export const MAIN_MODEL = 'italia_meteo_arpae_icon_2i';
export const ALT_MODEL = 'ecmwf_ifs025';
const WEATHER_VARS = ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'precipitation', 'weather_code', 'temperature_2m', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high'];
const MARINE_VARS = ['wave_height', 'wave_direction', 'wave_period', 'swell_wave_height', 'swell_wave_period', 'sea_surface_temperature'];

export interface Range {
  startDate: string;
  endDate: string;
}

type Hourly = Record<string, (number | null)[]> & { time: string[] };
interface Located {
  hourly: Hourly;
}

// --- Punto in mare aperto per le onde ---

function marinePoint(spot: Spot, km: number = PARAMS.marineOffshoreKm): { lat: number; lon: number } {
  const ahead = fetchAt(spot.fetchKm, 10, spot.facingDeg);
  const d = Math.max(PARAMS.marineMinKm, Math.min(km, ahead * PARAMS.marineFetchShare));
  const r = (spot.facingDeg * Math.PI) / 180;
  return {
    lat: Math.round((spot.seaLat + (d * Math.cos(r)) / 110.574) * 1e4) / 1e4,
    lon: Math.round((spot.seaLon + (d * Math.sin(r)) / (111.32 * Math.cos((spot.seaLat * Math.PI) / 180))) * 1e4) / 1e4,
  };
}

// --- Richieste ---

async function getJson(url: string): Promise<Located[]> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}: ${text.slice(0, 200)}`);
  const data = JSON.parse(text) as Located | Located[];
  return Array.isArray(data) ? data : [data];
}

function query(points: { lat: number; lon: number }[], range: Range, extra: Record<string, string>): string {
  const p = new URLSearchParams({
    latitude: points.map((x) => x.lat).join(','),
    longitude: points.map((x) => x.lon).join(','),
    timezone: 'Europe/Rome',
    start_date: range.startDate,
    end_date: range.endDate,
    ...extra,
  });
  return p.toString();
}

const num = (v: number | null | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// --- Previsioni per tutte le spiagge ---

export async function fetchForecasts(spots: Spot[], range: Range, opt: { historical?: boolean } = {}): Promise<Map<string, HourForecast[]>> {
  const weather = await getJson(
    `${opt.historical ? HISTORICAL_URL : FORECAST_URL}?${query(
      spots.map((s) => ({ lat: s.lat, lon: s.lon })),
      range,
      { hourly: WEATHER_VARS.join(','), models: `${MAIN_MODEL},${ALT_MODEL}` },
    )}`,
  );

  const marine: (Located | undefined)[] = await getJson(
    `${MARINE_URL}?${query(spots.map((s) => marinePoint(s)), range, { hourly: MARINE_VARS.join(',') })}`,
  );
  const missing = spots.map((_, i) => i).filter((i) => !marine[i]?.hourly.wave_height?.some((v) => v !== null));
  if (missing.length) {
    const retry = await getJson(
      `${MARINE_URL}?${query(
        missing.map((i) => marinePoint(spots[i] as Spot, PARAMS.marineOffshoreKm * 2)),
        range,
        { hourly: MARINE_VARS.join(',') },
      )}`,
    ).catch(() => []);
    missing.forEach((i, k) => {
      if (retry[k]) marine[i] = retry[k];
    });
  }

  return mergeHours(spots, weather, marine);
}

// --- Indice UV: un punto al centro del Salento, modello predefinito (ICON-2I ed ECMWF non lo danno) ---

const UV_POINT = { lat: 40.15, lon: 18.2 };

export async function fetchUv(range: Range): Promise<UvHour[]> {
  const [p] = await getJson(`${FORECAST_URL}?${query([UV_POINT], range, { hourly: 'uv_index' })}`);
  const h = p?.hourly;
  if (!h) return [];
  return h.time.flatMap((time, k) => {
    const uv = num(h.uv_index?.[k]);
    return uv === null ? [] : [{ time, uv: Math.round(uv * 10) / 10 }];
  });
}

// --- Ore di ogni spiaggia da meteo e mare ---

function mergeHours(spots: Spot[], weather: (Located | undefined)[], marine: (Located | undefined)[], key: (name: string) => string = (n) => n): Map<string, HourForecast[]> {
  const out = new Map<string, HourForecast[]>();
  spots.forEach((spot, i) => {
    const w = weather[i]?.hourly;
    const m = marine[i]?.hourly;
    if (!w) return;
    const mIndex = new Map((m?.time ?? []).map((t, k) => [t, k]));
    const pick = (name: string, k: number) => num(w[`${key(name)}_${MAIN_MODEL}`]?.[k]) ?? num(w[`${key(name)}_${ALT_MODEL}`]?.[k]);
    const alt = (name: string, k: number) => (num(w[`${key('wind_speed_10m')}_${MAIN_MODEL}`]?.[k]) === null ? null : num(w[`${key(name)}_${ALT_MODEL}`]?.[k]));
    const hours: HourForecast[] = [];
    w.time.forEach((time, k) => {
      const windKmh = pick('wind_speed_10m', k);
      const windFromDeg = pick('wind_direction_10m', k);
      const tempC = pick('temperature_2m', k);
      if (windKmh === null || windFromDeg === null || tempC === null) return;
      const mk = mIndex.get(time);
      const mv = (name: string) => (m && mk !== undefined ? num(m[key(name)]?.[mk]) : null);
      const cloudsOf = (model: string) => ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high'].map((n) => num(w[`${key(n)}_${model}`]?.[k]));
      const main = cloudsOf(MAIN_MODEL);
      const clouds = main.every((c) => c !== null) ? main : cloudsOf(ALT_MODEL);
      hours.push({
        time,
        windKmh,
        gustKmh: pick('wind_gusts_10m', k) ?? windKmh,
        windFromDeg,
        precipMm: pick('precipitation', k) ?? 0,
        weatherCode: pick('weather_code', k) ?? 0,
        tempC,
        waveM: mv('wave_height'),
        waveFromDeg: mv('wave_direction'),
        wavePeriodS: mv('wave_period'),
        swellM: mv('swell_wave_height'),
        swellPeriodS: mv('swell_wave_period'),
        seaTempC: mv('sea_surface_temperature'),
        altWindKmh: alt('wind_speed_10m', k),
        altWindFromDeg: alt('wind_direction_10m', k),
        ...(clouds.every((c) => c !== null) ? { cloudPct: clouds as [number, number, number] } : {}),
      });
    });
    out.set(spot.id, hours);
  });
  return out;
}

// --- Previsioni archiviate: come le vedeva l'app 1-6 giorni prima ---

const PREVIOUS_RUNS_URL = 'https://previous-runs-api.open-meteo.com/v1/forecast';
const PAST_WEATHER_VARS = ['wind_speed_10m', 'wind_direction_10m', 'precipitation', 'temperature_2m'];
const PAST_MARINE_VARS = ['wave_height', 'wave_direction', 'wave_period'];

const runKey = (lead: number) => (name: string) => (lead ? `${name}_previous_day${lead}` : name);
const allLeads = (vars: string[], leads: number[]) => vars.flatMap((v) => leads.map((l) => runKey(l)(v))).join(',');

export async function fetchPastRuns(spots: Spot[], range: Range, leads: number[]): Promise<Map<number, Map<string, HourForecast[]>>> {
  const runs = [0, ...leads.filter((l) => l > 0)];
  const weather = await getJson(
    `${PREVIOUS_RUNS_URL}?${query(
      spots.map((s) => ({ lat: s.lat, lon: s.lon })),
      range,
      { hourly: allLeads(PAST_WEATHER_VARS, runs), models: `${MAIN_MODEL},${ALT_MODEL}` },
    )}`,
  );
  const hourly = `${allLeads(PAST_MARINE_VARS, runs)},sea_surface_temperature`;
  const marine: (Located | undefined)[] = await getJson(`${MARINE_URL}?${query(spots.map((s) => marinePoint(s)), range, { hourly })}`);
  const missing = spots.map((_, i) => i).filter((i) => !marine[i]?.hourly.wave_height?.some((v) => v !== null));
  if (missing.length) {
    const retry = await getJson(
      `${MARINE_URL}?${query(
        missing.map((i) => marinePoint(spots[i] as Spot, PARAMS.marineOffshoreKm * 2)),
        range,
        { hourly },
      )}`,
    ).catch(() => []);
    missing.forEach((i, k) => {
      if (retry[k]) marine[i] = retry[k];
    });
  }
  const truth = mergeHours(spots, weather, marine);
  const out = new Map<number, Map<string, HourForecast[]>>();
  for (const lead of runs) {
    const hours = lead ? mergeHours(spots, weather, marine, runKey(lead)) : truth;
    const same = new Map<string, HourForecast[]>();
    for (const [id, list] of hours) {
      const sea = new Map((truth.get(id) ?? []).map((h) => [h.time, h.seaTempC]));
      same.set(id, list.map(({ cloudPct: _clouds, ...h }) => ({ ...h, gustKmh: h.windKmh, weatherCode: 0, seaTempC: sea.get(h.time) ?? null })));
    }
    out.set(lead, same);
  }
  return out;
}
