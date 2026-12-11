import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchUv } from '../src/data/openmeteo.ts';
import { uvPeak } from '../src/engine/uv.ts';
import { dayVerdict } from '../src/engine/verdict.ts';
import { tempsLine, uvLine } from '../src/app/view-model.ts';
import type { HourForecast, SpotsFile } from '../src/types.ts';

const file = JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile;
const DATE = '2026-07-15';

const summer = (code: (hour: number) => number) =>
  new Map<string, HourForecast[]>(
    file.spots.map((s) => [
      s.id,
      Array.from({ length: 8 }, (_, i) => ({
        time: `${DATE}T${String(10 + i).padStart(2, '0')}:00`,
        windKmh: 6,
        gustKmh: 9,
        windFromDeg: 0,
        precipMm: 0,
        weatherCode: code(10 + i),
        tempC: 28,
        waveM: 0.1,
        waveFromDeg: 0,
        wavePeriodS: 3,
        seaTempC: 25,
        altWindKmh: null,
        altWindFromDeg: null,
      })),
    ]),
  );

// --- Sole o nuvole: dal codice meteo che arriva già con le previsioni ---

describe('cielo nella riga delle temperature', () => {
  it('giornata serena', () => {
    const v = dayVerdict(file.spots, summer(() => 0), DATE, 'bath');
    expect(tempsLine(v, 'it')).toBe('Aria 28°, acqua 25°, sereno.');
    expect(tempsLine(v, 'en')).toBe('Air 28°, water 25°, clear sky.');
  });
  it('conta il cielo della maggior parte delle ore', () => {
    const v = dayVerdict(file.spots, summer((h) => (h >= 15 ? 3 : 1)), DATE, 'bath');
    expect(tempsLine(v, 'it')).toBe('Aria 28°, acqua 25°, quasi sereno.');
  });
  it('nebbia e pioggia valgono come cielo coperto', () => {
    expect(tempsLine(dayVerdict(file.spots, summer(() => 45), DATE, 'bath'), 'it')).toBe('Aria 28°, acqua 25°, coperto.');
    expect(tempsLine(dayVerdict(file.spots, summer(() => 61), DATE, 'bath'), 'en')).toBe('Air 28°, water 25°, overcast.');
  });
});

// --- UV: un punto solo per tutto il Salento ---

const uv = [
  [9, 4],
  [10, 6.2],
  [11, 7.8],
  [12, 8.6],
  [13, 8.4],
  [14, 6.1],
  [15, 5.4],
  [16, 3],
].map(([h, v]) => ({ time: `${DATE}T${String(h).padStart(2, '0')}:00`, uv: v as number }));

describe('UV per il bagno', () => {
  it('picco e ore con UV alto', () => {
    expect(uvPeak(uv, DATE)).toEqual({ max: 9, fromHour: 10, toHour: 14 });
  });
  it('oggi conta solo le ore che restano', () => {
    expect(uvPeak(uv, DATE, 13)).toEqual({ max: 8, fromHour: 13, toHour: 14 });
    expect(uvPeak(uv, DATE, 15)).toBeNull();
  });
  it('frase con il livello dell’OMS e cosa fare', () => {
    const peak = uvPeak(uv, DATE);
    expect(uvLine(peak, 'it')).toBe('UV molto alto (9) tra le 10 e le 14: crema solare, cappello e ombra.');
    expect(uvLine(peak, 'en')).toBe('Very high UV (9) between 10:00 and 14:00: sunscreen, hat and shade.');
    expect(uvLine({ max: 6, fromHour: 12, toHour: 12 }, 'it')).toBe('UV alto (6) verso le 12: crema solare, cappello e ombra.');
    expect(uvLine({ max: 11, fromHour: 11, toHour: 15 }, 'en')).toBe('Extreme UV (11) between 11:00 and 15:00: sunscreen, hat and shade.');
  });
  it('d’inverno o in un altro giorno niente frase', () => {
    expect(uvPeak(uv.map((h) => ({ ...h, uv: h.uv / 3 })), DATE)).toBeNull();
    expect(uvPeak(uv, '2026-07-16')).toBeNull();
    expect(uvLine(null, 'it')).toBe('');
  });
});

describe('UV da Open-Meteo', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('una richiesta sola, col modello predefinito, ore senza valore scartate', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ hourly: { time: [`${DATE}T11:00`, `${DATE}T12:00`, `${DATE}T13:00`], uv_index: [7.24, null, 8.4] } }));
    });
    expect(await fetchUv({ startDate: DATE, endDate: DATE })).toEqual([
      { time: `${DATE}T11:00`, uv: 7.2 },
      { time: `${DATE}T13:00`, uv: 8.4 },
    ]);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('hourly=uv_index');
    expect(urls[0]).not.toContain('models=');
  });
});
