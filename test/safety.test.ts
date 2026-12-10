import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { explain, needsOfficialLink, shownWarnings, warningText } from '../src/app/view-model.ts';
import { ripWaveM, safetyWarnings } from '../src/engine/safety.ts';
import { scoreHour } from '../src/engine/score.ts';
import { dayVerdict, type SpotDay, type Verdict } from '../src/engine/verdict.ts';
import type { HourForecast, Spot, SpotsFile } from '../src/types.ts';

// --- Giornata estiva calma su tutte le spiagge vere, con modifiche per ogni prova ---

const file = JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile;
const DATE = '2026-07-15';

const calmHour = (h: number): HourForecast => ({
  time: `${DATE}T${String(h).padStart(2, '0')}:00`,
  windKmh: 10,
  gustKmh: 15,
  windFromDeg: 0,
  precipMm: 0,
  weatherCode: 1,
  tempC: 29,
  waveM: 0.2,
  waveFromDeg: 0,
  wavePeriodS: 4,
  seaTempC: 26,
  altWindKmh: null,
  altWindFromDeg: null,
});

function summer(change: (spot: Spot, h: HourForecast) => void = () => {}): Map<string, HourForecast[]> {
  const m = new Map<string, HourForecast[]>();
  for (const s of file.spots) {
    const hours: HourForecast[] = [];
    for (let h = 10; h <= 17; h++) {
      const x = calmHour(h);
      change(s, x);
      hours.push(x);
    }
    m.set(s.id, hours);
  }
  return m;
}

const hourOf = (h: HourForecast) => Number(h.time.slice(11, 13));
const bath = (m: Map<string, HourForecast[]>) => dayVerdict(file.spots, m, DATE, 'bath');
const kinds = (v: Verdict) => v.warnings.map((w) => w.kind);
const text = (v: Verdict, i = 0) => (v.warnings[i] ? warningText(v.warnings[i]) : '');

// --- Temporali ---

describe('temporali', () => {
  it('temporale dalle 14 alle 16 ovunque: avviso con le ore e niente bagno', () => {
    const v = bath(summer((_, h) => {
      if (hourOf(h) >= 14 && hourOf(h) <= 16) h.weatherCode = 95;
    }));
    expect(text(v)).toBe('Temporali possibili tra le 14 e le 16: al primo tuono esci dall’acqua e allontanati dalla spiaggia.');
    expect(v.kind).toBe('nessuno');
    expect(explain(v).startsWith('Temporali previsti. ')).toBe(true);
    expect(v.hourly.filter((h) => h.kind === 'nessuno').map((h) => h.hour)).toEqual([14, 15, 16]);
    expect(needsOfficialLink(v.warnings)).toBe(true);
  });

  it('un solo temporale alle 15: avviso, ma il bagno resta consigliato', () => {
    const v = bath(summer((_, h) => {
      if (hourOf(h) === 15) h.weatherCode = 95;
    }));
    expect(text(v).startsWith('Temporali possibili verso le 15:')).toBe(true);
    expect(v.kind).not.toBe('nessuno');
  });

  it('temporale su una sola spiaggia (meno di una su cinque): nessun avviso', () => {
    const one = file.spots[0]?.id;
    const v = bath(summer((s, h) => {
      if (s.id === one) h.weatherCode = 95;
    }));
    expect(kinds(v)).not.toContain('temporale');
  });
});

// --- Mareggiata: scala Douglas, «agitato» da 2,5 m ---

describe('mareggiata', () => {
  it('3 m previsti al largo sull’Adriatico (3,7 m con la correzione delle boe), Ionio calmo', () => {
    const v = bath(summer((s, h) => {
      if (s.side === 'adriatico') Object.assign(h, { waveM: 3, waveFromDeg: 45 });
    }));
    const w = v.warnings.find((x) => x.kind === 'mareggiata');
    expect(w && warningText(w)).toBe('Mareggiata sull’Adriatico, onde al largo di 3,7\u00a0m: stai lontano da scogli e moli.');
  });

  it('2 m al largo è «molto mosso», non mareggiata', () => {
    const v = bath(summer((s, h) => {
      if (s.side === 'adriatico') Object.assign(h, { waveM: 2, waveFromDeg: 45 });
    }));
    expect(kinds(v)).not.toContain('mareggiata');
  });

  it('oggi calmo, domani mareggiata: l’avviso compare già oggi', () => {
    const today = bath(summer());
    const tomorrow = bath(summer((s, h) => {
      if (s.side === 'ionio') Object.assign(h, { waveM: 3.2, waveFromDeg: 200 });
    }));
    const shown = shownWarnings(today, tomorrow);
    expect(shown.map((w) => warningText(w))).toContain('Domani mareggiata sullo Ionio, onde al largo di 3,2\u00a0m: stai lontano da scogli e moli.');
  });
});

// --- Correnti di risacca: onde di 0,5-1,3 m quasi dritte verso riva (studi su spiagge di Liguria e golfo di Salerno) ---

describe('correnti di risacca', () => {
  const fetchKm = Array.from({ length: 36 }, (_, i) => (i * 10 >= 90 && i * 10 <= 270 ? 30 : 0.1));
  const spot = { id: 'x', name: 'Spiaggia di prova', zone: 'z', side: 'ionio', facingDeg: 180, fetchKm } as Spot;
  const day = (waveM: number, waveFromDeg: number, hours = 3): SpotDay => ({
    spot,
    side: 'ionio',
    score: 50,
    localWaveM: waveM,
    windKmh: 10,
    periodS: null,
    hours: Array.from({ length: hours }, (_, i) => scoreHour(spot, { ...calmHour(10 + i), waveM, waveFromDeg, windFromDeg: waveFromDeg })),
  });

  it('onda di 0,6 m dritta verso riva per 3 ore: rischio', () => {
    expect(ripWaveM(day(0.6, 180))).toBeCloseTo(0.6, 9);
  });

  it('onda di 0,4 m: niente avviso', () => {
    expect(ripWaveM(day(0.4, 180))).toBeNull();
  });

  it('onda di 1 m che arriva di sbieco (60°): a riva 0,75 m, ma niente avviso', () => {
    const d = day(1, 120);
    expect(d.hours[0]?.localWaveM).toBeCloseTo(0.75, 2);
    expect(ripWaveM(d)).toBeNull();
  });

  it('una sola ora: niente avviso', () => {
    expect(ripWaveM(day(0.6, 180, 1))).toBeNull();
  });

  it('su uno scoglio niente avviso di risacca, sulla sabbia sì', () => {
    const rip = (bottom: Spot['bottom']) => {
      const d = day(0.6, 180);
      const withBottom = { ...d, spot: { ...d.spot, bottom } };
      return safetyWarnings([withBottom], withBottom).map((w) => w.kind);
    };
    expect(rip('scoglio')).not.toContain('risacca');
    expect(rip('sabbia')).toContain('risacca');
    expect(rip('misto')).toContain('risacca');
  });
});
