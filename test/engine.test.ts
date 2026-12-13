import { describe, expect, it } from 'vitest';
import { curve } from '../src/engine/params.ts';
import { scoreHour, shelterFactor } from '../src/engine/score.ts';
import { compareModels, dominantWind, seaState } from '../src/engine/verdict.ts';
import { cardinalName, windName, windRelation } from '../src/engine/wind.ts';
import type { HourForecast } from '../src/types.ts';

// --- Spiaggia finta: guarda a sud, terra a nord (fetch 0,1 km), mare aperto da est a ovest passando per sud ---

const fetchKm = Array.from({ length: 36 }, (_, i) => (i * 10 >= 90 && i * 10 <= 270 ? 30 : 0.1));
const south = { fetchKm, facingDeg: 180 };

const hour = (o: Partial<HourForecast>): HourForecast => ({
  time: '2026-07-15T12:00',
  windKmh: 10,
  gustKmh: 15,
  windFromDeg: 180,
  precipMm: 0,
  weatherCode: 0,
  tempC: 28,
  waveM: 0.1,
  waveFromDeg: 180,
  wavePeriodS: 4,
  seaTempC: 26,
  altWindKmh: null,
  altWindFromDeg: null,
  ...o,
});

// --- Curve ---

describe('curve', () => {
  it('interpola tra i punti e resta agli estremi', () => {
    const c: [number, number][] = [
      [0, 0],
      [10, 100],
    ];
    expect(curve(c, 2.5)).toBe(25);
    expect(curve(c, -5)).toBe(0);
    expect(curve(c, 50)).toBe(100);
  });
});

// --- Venti ---

describe('venti', () => {
  it('dà il nome salentino alla direzione da cui viene il vento', () => {
    expect(windName(0)).toBe('tramontana');
    expect(windName(350)).toBe('tramontana');
    expect(windName(135)).toBe('scirocco');
    expect(windName(225)).toBe('libeccio');
    expect(windName(315)).toBe('maestrale');
    expect(cardinalName(270)).toBe('ovest');
  });

  it('riconosce vento dal mare, da terra e di lato per una spiaggia rivolta a sud', () => {
    expect(windRelation(180, 180)).toBe('dal mare');
    expect(windRelation(0, 180)).toBe('da terra');
    expect(windRelation(90, 180)).toBe('di lato');
  });

  it('il vento dominante tra 350° e 10° è da nord', () => {
    const w = dominantWind([
      { kmh: 10, fromDeg: 350 },
      { kmh: 10, fromDeg: 10 },
    ]);
    expect(w.fromDeg % 360).toBe(0);
    expect(w.kmh).toBe(10);
    expect(w.name).toBe('tramontana');
  });
});

// --- Riparo dalle onde ---

describe('riparo', () => {
  it('l\'onda dal mare aperto arriva tutta, quella da terra quasi niente (0,21 per il fetch × 0,1 per l\'angolo)', () => {
    expect(shelterFactor(south, 180)).toBeCloseTo(1, 9);
    expect(shelterFactor(south, 90)).toBeCloseTo(0.5, 9);
    expect(shelterFactor(south, 0)).toBeCloseTo(0.021, 9);
  });
});

// --- Voti orari ---

describe('voti orari', () => {
  it('giornata estiva calma: onda 0,1 m → penalità 2 → 98', () => {
    const s = scoreHour(south, hour({}));
    expect(s.calm).toBe(98);
    expect(s.bath).toBe(98);
  });

  it('onda di 1,2 m dal largo → penalità 80 → 20', () => {
    expect(scoreHour(south, hour({ waveM: 1.2 })).calm).toBe(20);
  });

  it('la stessa onda da terra quasi non arriva: 1,2 × 0,021 = 0,025 m → penalità 0,5 → 99', () => {
    const s = scoreHour(south, hour({ waveM: 1.2, waveFromDeg: 0 }));
    expect(s.localWaveM).toBeCloseTo(0.03, 9);
    expect(s.calm).toBe(99);
  });

  it('inverno: mare calmo ma aria 13° (sotto 22, Rutty 2009) e acqua 16° (sotto 18, Leatherman 1997) → bagno 0', () => {
    const s = scoreHour(south, hour({ tempC: 13, seaTempC: 16 }));
    expect(s.calm).toBe(98);
    expect(s.bath).toBe(0);
  });

  it('temporale: bagno al massimo 5', () => {
    expect(scoreHour(south, hour({ weatherCode: 95 })).bath).toBeLessThanOrEqual(5);
  });
});

// --- Stato del mare e affidabilità ---

describe('stato del mare e affidabilità', () => {
  it('usa le parole della scala Douglas', () => {
    expect(seaState(0.05)).toBe('piatto');
    expect(seaState(0.1)).toBe('poco mosso');
    expect(seaState(0.3)).toBe('poco mosso');
    expect(seaState(0.9)).toBe('mosso');
    expect(seaState(1.5)).toBe('molto mosso');
  });

  it('due modelli in disaccordo abbassano l\'affidabilità', () => {
    const a = { name: 'tramontana', fromDeg: 0, kmh: 30 };
    expect(compareModels(a, { name: 'grecale', fromDeg: 60, kmh: 30 })).toBe('bassa');
    expect(compareModels(a, { name: 'tramontana', fromDeg: 30, kmh: 30 })).toBe('media');
    expect(compareModels(a, { name: 'tramontana', fromDeg: 5, kmh: 28 })).toBe('alta');
  });

  it('con vento debole su entrambi i modelli l\'affidabilità resta alta', () => {
    expect(compareModels({ name: 'maestrale', fromDeg: 315, kmh: 11 }, { name: 'ponente', fromDeg: 260, kmh: 5 })).toBe('alta');
  });
});
