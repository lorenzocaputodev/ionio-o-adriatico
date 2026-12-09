import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dayVerdict } from '../src/engine/verdict.ts';
import type { HourForecast, SpotsFile } from '../src/types.ts';

// --- Regole salentine documentate (fonti in docs/data-sources.md) ---
// Spiagge vere, mare uniforme: vento a 35 km/h e onda di 1,2 m dalla stessa direzione ovunque.
// Così si verifica solo la geometria della costa, non il modello meteo-marino.

const file = JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile;
const DATE = '2026-07-15';

function uniformSea(fromDeg: number): Map<string, HourForecast[]> {
  const m = new Map<string, HourForecast[]>();
  for (const s of file.spots) {
    const hours: HourForecast[] = [];
    for (let h = 10; h <= 17; h++) {
      hours.push({
        time: `${DATE}T${String(h).padStart(2, '0')}:00`,
        windKmh: 35,
        gustKmh: 45,
        windFromDeg: fromDeg,
        precipMm: 0,
        weatherCode: 0,
        tempC: 28,
        waveM: 1.2,
        waveFromDeg: fromDeg,
        wavePeriodS: 6,
        seaTempC: 25,
        altWindKmh: null,
        altWindFromDeg: null,
      });
    }
    m.set(s.id, hours);
  }
  return m;
}

const verdict = (fromDeg: number) => dayVerdict(file.spots, uniformSea(fromDeg), DATE, 'calm');

describe('regole salentine', () => {
  it.each([
    ['tramontana', 0],
    ['grecale', 45],
    ['levante', 90],
  ])('%s → Ionio', (_, deg) => {
    expect(verdict(deg).kind).toBe('ionio');
  });

  it.each([
    ['libeccio', 225],
    ['ponente', 270],
    ['maestrale', 315],
  ])('%s → Adriatico', (_, deg) => {
    expect(verdict(deg).kind).toBe('adriatico');
  });

  // Scirocco: SalentoCab e Ozanews dicono «Adriatico calmo, Ionio mosso», italymagazine dice «Ionio calmo».
  // Il conflitto si risolve per tratto: Adriatico nord calmo, Ionio sud mosso, Gallipoli (rivolta a ovest) riparata.
  it('scirocco: ogni fonte ha ragione nel suo tratto di costa', () => {
    const v = verdict(135);
    const zoneScore = (zone: string) => {
      const own = v.ranking.filter((d) => d.spot.zone === zone).map((d) => d.score);
      return own.reduce((a, b) => a + b, 0) / own.length;
    };
    expect(zoneScore('adriatico-nord') - zoneScore('ionio-sud')).toBeGreaterThan(20);
    expect(zoneScore('gallipoli') - zoneScore('ionio-sud')).toBeGreaterThan(20);
  });
});
