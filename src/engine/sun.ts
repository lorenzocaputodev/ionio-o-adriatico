import { fetchAt } from '../geo/coast.ts';
import type { HourForecast, SkyHour, Spot } from '../types.ts';
import { PARAMS } from './params.ts';

// --- Alba e tramonto: equazione dell'alba (precisione di un paio di minuti) ---

export interface SunEvent {
  ms: number;
  azDeg: number;
}

const RAD = Math.PI / 180;
const J2000 = 2451545;
const UNIX_JD = 2440587.5;

export function sunEvents(date: string, lat: number, lon: number): { rise: SunEvent; set: SunEvent } | null {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const jd = Date.UTC(y, m - 1, d, 12) / 86_400_000 + UNIX_JD;
  const n = Math.round(jd - J2000);
  const jStar = n - lon / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const transit = J2000 + jStar + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const sinDec = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDec) / (Math.cos(lat * RAD) * cosDec);
  if (cosH < -1 || cosH > 1) return null;
  const h = Math.acos(cosH) / RAD;
  const toMs = (j: number) => Math.round((j - UNIX_JD) * 86_400_000);
  const az = Math.acos(Math.max(-1, Math.min(1, sinDec / Math.cos(lat * RAD)))) / RAD;
  return {
    rise: { ms: toMs(transit - h / 360), azDeg: az },
    set: { ms: toMs(transit + h / 360), azDeg: 360 - az },
  };
}

// --- Ora intera più vicina, nel fuso di Roma, come le ore delle previsioni ---

let romeHourFormat: Intl.DateTimeFormat | null = null;

export function romeHour(ms: number): string {
  romeHourFormat ??= new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  });
  const parts = romeHourFormat.formatToParts(new Date(ms + 30 * 60 * 1000));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:00`;
}

// --- Il sole si vede sul mare se in quella direzione c'è mare aperto ---

export function seesSun(spot: Pick<Spot, 'fetchKm'>, azDeg: number, stepDeg = 10): boolean {
  return fetchAt(spot.fetchKm, stepDeg, azDeg) >= PARAMS.sunSeaKm;
}

// --- Cielo: classi NWS in ottavi (okta, codice WMO 2700) delle nuvole basse e medie, che coprono il sole ---

export const SKY_WORDS = ['sereno', 'quasi-sereno', 'parz-nuvoloso', 'molto-nuvoloso', 'coperto', 'pioggia'] as const;
export type SkyWord = (typeof SKY_WORDS)[number];

export function oktas(pct: number): number {
  if (pct <= 0) return 0;
  if (pct >= 100) return 8;
  return Math.min(7, Math.max(1, Math.round((pct * 8) / 100)));
}

export function skyWord(h: SkyHour): SkyWord {
  if (h.precipMm >= PARAMS.skyRainMm) return 'pioggia';
  const o = oktas(Math.max(h.cloudPct[0], h.cloudPct[1]));
  const k = PARAMS.skyOktas;
  if (o === 0) return 'sereno';
  if (o <= k.mostlyClear) return 'quasi-sereno';
  if (o <= k.partly) return 'parz-nuvoloso';
  if (o <= k.mostlyCloudy) return 'molto-nuvoloso';
  return 'coperto';
}

export const skyRank = (w: SkyWord) => SKY_WORDS.indexOf(w);

// --- Dalle previsioni orarie solo le ore di alba e tramonto di ogni spiaggia ---

export function skyHours(spots: Spot[], forecasts: Map<string, HourForecast[]>, days: string[]): Record<string, SkyHour[]> {
  const out: Record<string, SkyHour[]> = {};
  for (const spot of spots) {
    const hours = forecasts.get(spot.id) ?? [];
    const wanted = new Set<string>();
    for (const date of days) {
      const ev = sunEvents(date, spot.lat, spot.lon);
      if (ev) wanted.add(romeHour(ev.rise.ms)).add(romeHour(ev.set.ms));
    }
    const sky: SkyHour[] = [];
    for (const h of hours) {
      if (!wanted.has(h.time) || !h.cloudPct) continue;
      sky.push({ time: h.time, cloudPct: h.cloudPct, precipMm: Math.round(h.precipMm * 10) / 10 });
    }
    out[spot.id] = sky;
  }
  return out;
}

// --- Ore del verdetto: dalle 9 all'ultima ora intera prima del tramonto di Lecce, al massimo le 19 ---

export function dayWindow(date: string): { fromHour: number; toHour: number } {
  const { fromHour, maxToHour, lat, lon } = PARAMS.dayWindow;
  const ev = sunEvents(date, lat, lon);
  const sunset = ev ? Number(romeHour(ev.set.ms - 30 * 60 * 1000).slice(11, 13)) : maxToHour;
  return { fromHour, toHour: Math.min(maxToHour, sunset) };
}
