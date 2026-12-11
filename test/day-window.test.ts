import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dayWindow } from '../src/engine/sun.ts';
import { dayVerdict } from '../src/engine/verdict.ts';
import type { HourForecast, SpotsFile } from '../src/types.ts';

// --- Ore del verdetto: dalle 9 all'ultima ora intera prima del tramonto di Lecce, al massimo le 19 ---

describe('orario che segue la luce', () => {
  it('dicembre: tramonto alle 16:21, si conta fino alle 16', () => {
    expect(dayWindow('2026-12-14')).toEqual({ fromHour: 9, toHour: 16 });
  });
  it('giugno: tramonto alle 20:21, si conta fino alle 19', () => {
    expect(dayWindow('2026-06-21')).toEqual({ fromHour: 9, toHour: 19 });
  });
  it('fine ottobre, dopo il cambio dell’ora: fino alle 16', () => {
    expect(dayWindow('2026-10-26')).toEqual({ fromHour: 9, toHour: 16 });
  });
  it('il verdetto usa solo quelle ore', () => {
    const file = JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile;
    const day = (date: string) =>
      new Map<string, HourForecast[]>(
        file.spots.map((s) => [
          s.id,
          Array.from({ length: 13 }, (_, i) => ({
            time: `${date}T${String(8 + i).padStart(2, '0')}:00`,
            windKmh: 6,
            gustKmh: 9,
            windFromDeg: 0,
            precipMm: 0,
            weatherCode: 1,
            tempC: 20,
            waveM: 0.2,
            waveFromDeg: 0,
            wavePeriodS: 3,
            seaTempC: 20,
            altWindKmh: null,
            altWindFromDeg: null,
          })),
        ]),
      );
    expect(dayVerdict(file.spots, day('2026-12-14'), '2026-12-14', 'calm').hourly.map((h) => h.hour)).toEqual([9, 10, 11, 12, 13, 14, 15, 16]);
    expect(dayVerdict(file.spots, day('2026-07-15'), '2026-07-15', 'calm').hourly.map((h) => h.hour)).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  });
});
