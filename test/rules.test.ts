import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dayVerdict, seaState } from '../src/engine/verdict.ts';
import { explain } from '../src/app/view-model.ts';
import type { HourForecast, SpotsFile } from '../src/types.ts';

// --- Regole salentine (fonti in docs/data-sources.md): spiagge vere, stesso vento e stessa onda ovunque ---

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

const verdict = (fromDeg: number) => dayVerdict(file.spots, uniformSea(fromDeg), DATE, 'bath');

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
  ])('%s → Adriatico', (_, deg) => {
    expect(verdict(deg).kind).toBe('adriatico');
  });

  it('maestrale con 1,2 m al largo: Adriatico più basso ma tutti e due «poco mosso» → tutti e due', () => {
    const v = verdict(315);
    expect(v.sides.adriatico.typicalWaveM).toBeLessThan(v.sides.ionio.typicalWaveM);
    expect([seaState(v.sides.adriatico.typicalWaveM), seaState(v.sides.ionio.typicalWaveM)]).toEqual(['poco mosso', 'poco mosso']);
    expect(v.kind).toBe('entrambi');
  });

  it('scirocco: Adriatico nord calmo, Ionio sud mosso, Gallipoli (rivolta a ovest) riparata', () => {
    const v = verdict(135);
    const zoneScore = (zone: string) => {
      const own = v.ranking.filter((d) => d.spot.zone === zone).map((d) => d.score);
      return own.reduce((a, b) => a + b, 0) / own.length;
    };
    expect(zoneScore('adriatico-nord') - zoneScore('ionio-sud')).toBeGreaterThan(20);
    expect(zoneScore('gallipoli') - zoneScore('ionio-sud')).toBeGreaterThan(20);
  });
});

// --- Verdetto ora per ora ---

function turningSea(before: number, after: number, fromHour: number): Map<string, HourForecast[]> {
  const m = uniformSea(before);
  for (const hours of m.values()) {
    for (const h of hours) {
      if (Number(h.time.slice(11, 13)) >= fromHour) {
        h.windFromDeg = after;
        h.waveFromDeg = after;
      }
    }
  }
  return m;
}

describe('verdetto ora per ora', () => {
  it('tramontana tutto il giorno: Ionio in tutte le 8 ore', () => {
    const v = verdict(0);
    expect(v.hourly.map((h) => h.hour)).toEqual([10, 11, 12, 13, 14, 15, 16, 17]);
    expect(new Set(v.hourly.map((h) => h.kind))).toEqual(new Set(['ionio']));
  });

  it('tramontana fino alle 15, ponente dalle 16: Ionio poi Adriatico', () => {
    const v = dayVerdict(file.spots, turningSea(0, 270, 16), DATE, 'bath');
    expect(v.hourly.filter((h) => h.hour < 16).every((h) => h.kind === 'ionio')).toBe(true);
    expect(v.hourly.filter((h) => h.hour >= 16).every((h) => h.kind === 'adriatico')).toBe(true);
  });
});

// --- Motivo in parole semplici ---

describe('motivo', () => {
  it('levante: le spiagge ioniche hanno il vento alle spalle', () => {
    expect(explain(verdict(90))).toBe('Levante a 35\u00a0km/h: sullo Ionio arriva da terra.');
  });

  it('tramontana che dalle 14 gira a scirocco: il motivo lo dice', () => {
    expect(explain(dayVerdict(file.spots, turningSea(0, 135, 14), DATE, 'bath'))).toMatch(/ Nel pomeriggio gira a scirocco\.$/);
  });

  it('giornata fredda e calma: prima il freddo, poi i due mari, senza numeri ripetuti', () => {
    const m = uniformSea(0);
    for (const hours of m.values()) {
      for (const h of hours) Object.assign(h, { windKmh: 5, gustKmh: 8, waveM: 0.1, tempC: 12, seaTempC: 14 });
    }
    const v = dayVerdict(file.spots, m, DATE, 'bath');
    expect(v.kind).toBe('nessuno');
    expect(explain(v)).toBe('Troppo freddo per il bagno. Vento debole.');
    expect(v.note).toBe('freddo');
    expect([Math.round(v.temps.airC), Math.round(v.temps.seaC ?? 0)]).toEqual([12, 14]);
  });

  it('giornata calma a 38 °C: il caldo non ferma il bagno (l’acqua è il sollievo, Morgan et al. 2000)', () => {
    const m = uniformSea(0);
    for (const hours of m.values()) {
      for (const h of hours) Object.assign(h, { windKmh: 5, gustKmh: 8, waveM: 0.1, tempC: 38, seaTempC: 27 });
    }
    expect(dayVerdict(file.spots, m, DATE, 'bath').kind).not.toBe('nessuno');
  });
});
