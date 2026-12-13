import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { choiceQuery, explain, periodWord, readChoice, spotLine, spotsHeading, verdictSentence } from '../src/app/view-model.ts';
import { scoreHour, surfPeriodS } from '../src/engine/score.ts';
import { ACTIVITIES, dayVerdict } from '../src/engine/verdict.ts';
import type { HourForecast, SpotsFile } from '../src/types.ts';

// --- Spiaggia di prova: Alimini, sabbia, guarda a est (88°), mare aperto ---

const file = JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile;
const alimini = file.spots.find((s) => s.id === 'alimini')!;
const NOW = new Date('2026-12-10T10:00:00Z');

const hour = (p: Partial<HourForecast> = {}): HourForecast => ({
  time: '2026-12-14T12:00',
  windKmh: 5,
  gustKmh: 8,
  windFromDeg: 0,
  precipMm: 0,
  weatherCode: 1,
  tempC: 14,
  waveM: 0.2,
  waveFromDeg: 88,
  wavePeriodS: 4,
  seaTempC: 17,
  altWindKmh: null,
  altWindFromDeg: null,
  ...p,
});

// --- Surf: solo fatti (ADR 0039). Ritmo: Rapture Surfcamps e Surf-Forecast.com; mare: scala Douglas ---

describe('surf: ritmo dell’onda', () => {
  it('onda lunga (swell) di 0,8 m ogni 10 s sotto il mare di vento: conta il suo ritmo', () => {
    expect(surfPeriodS(hour({ waveM: 1.5, wavePeriodS: 4, swellM: 0.8, swellPeriodS: 10 }))).toBe(10);
  });
  it('swell da mare piatto (sotto 0,1 m, Douglas «quasi calmo»): non conta', () => {
    expect(surfPeriodS(hour({ waveM: 1.5, wavePeriodS: 4, swellM: 0.05, swellPeriodS: 10 }))).toBe(4);
  });
  it('classi del ritmo: sotto 9 s corta, 9-12 media, da 13 lunga', () => {
    expect(periodWord(8, 'it')).toBe('onda corta, da vento vicino');
    expect(periodWord(9, 'it')).toBe('onda media');
    expect(periodWord(12, 'it')).toBe('onda media');
    expect(periodWord(13, 'it')).toBe('onda lunga');
    expect(periodWord(13, 'en')).toBe('groundswell');
  });
});

describe('kite', () => {
  it('35 km/h di lato, raffiche regolari: ottimo', () => {
    expect(scoreHour(alimini, hour({ windKmh: 35, gustKmh: 42, windFromDeg: 178 })).kite).toBeGreaterThanOrEqual(80);
  });
  it('vento da terra: mai, ti porta al largo', () => {
    expect(scoreHour(alimini, hour({ windKmh: 35, gustKmh: 42, windFromDeg: 268 })).kite).toBe(0);
  });
  it('sotto i 15 km/h il kite non vola', () => {
    expect(scoreHour(alimini, hour({ windKmh: 12, gustKmh: 15, windFromDeg: 178 })).kite).toBe(0);
  });
  it('raffiche molto più forti del vento: peggio', () => {
    const steady = scoreHour(alimini, hour({ windKmh: 35, gustKmh: 42, windFromDeg: 178 })).kite;
    const gusty = scoreHour(alimini, hour({ windKmh: 35, gustKmh: 70, windFromDeg: 178 })).kite;
    expect(steady - gusty).toBeGreaterThanOrEqual(30);
  });
  it('col temporale al massimo 5', () => {
    expect(scoreHour(alimini, hour({ windKmh: 35, gustKmh: 42, windFromDeg: 178, weatherCode: 95 })).kite).toBeLessThanOrEqual(5);
  });
});

// --- Soglie delle scuole (Northern Kites 2025, KiteWorldWide 2024; nodi × 1,852) ---

describe('kite: soglie delle scuole', () => {
  const kite = (windKmh: number, gustKmh = windKmh) => scoreHour(alimini, hour({ windKmh, gustKmh, windFromDeg: 178 })).kite;
  it('sotto 10 nodi (18,5 km/h) non si va', () => expect(kite(18)).toBe(0));
  it('12 nodi (22 km/h), il minimo per partire: proprio al limite del «si può» (40)', () => expect(kite(22)).toBe(40));
  it('15-25 nodi (28-46 km/h), il vento ideale: pieno', () => {
    expect(kite(28)).toBe(100);
    expect(kite(37)).toBe(100);
    expect(kite(46)).toBe(100);
  });
  it('30 nodi (56 km/h), oltre il limite dei principianti: al limite (40)', () => expect(kite(56)).toBe(40));
  it('40 nodi (74 km/h), quasi tutti escono dall’acqua: 0', () => expect(kite(74)).toBe(0));
  it('20 nodi con raffiche a 40 nodi: le raffiche contano come il vento forte', () => expect(kite(37, 74)).toBe(0));
  it('20 nodi con raffiche a 30 nodi: al limite (40)', () => expect(kite(37, 56)).toBe(40));
  it('vento dal mare: le fonti non danno un numero, nessuna penalità (la riga lo dice)', () => {
    expect(scoreHour(alimini, hour({ windKmh: 37, gustKmh: 37, windFromDeg: 88 })).kite).toBe(100);
  });
});

// --- Verdetto del giorno ---

const DATE = '2026-12-14';
const day = (patch: (s: (typeof file.spots)[number]) => Partial<HourForecast>) =>
  new Map<string, HourForecast[]>(file.spots.map((s) => [s.id, Array.from({ length: 8 }, (_, i) => hour({ time: `${DATE}T${String(10 + i).padStart(2, '0')}:00`, ...patch(s) }))]));

describe('verdetto di surf e kite', () => {
  it('sono attività come le altre, nell’indirizzo e nella riga', () => {
    expect(ACTIVITIES).toEqual(expect.arrayContaining(['surf', 'kite']));
    expect(readChoice('?attivita=surf', NOW).activity).toBe('surf');
    expect(readChoice('?attivita=kite', NOW).activity).toBe('kite');
    expect(choiceQuery(1, 'kite')).toBe('?giorno=domani&attivita=kite');
  });
  it('mareggiata di scirocco sull’Adriatico: onde più grandi lì, detto come fatto', () => {
    const v = dayVerdict(file.spots, day((s) => (s.side === 'adriatico' ? { waveM: 1.8, waveFromDeg: 120, wavePeriodS: 9 } : { waveM: 0.3, waveFromDeg: 120, wavePeriodS: 5 })), DATE, 'surf');
    expect(v.kind).toBe('adriatico');
    expect(verdictSentence(v.kind, 'surf', 0, 'it', NOW)).toBe('Oggi onde più grandi sull’Adriatico.');
    expect(verdictSentence(v.kind, 'surf', 0, 'en', NOW)).toBe('Today, the biggest waves are on the Adriatic.');
    expect(explain(v)).toMatch(/ Un’onda ogni 9\u00a0secondi: onda media\.$/);
    expect(spotLine(v.sides.adriatico.best[0]!, 'it', 'surf')).toMatch(/^mare (mosso|molto mosso), onda \d,\d\u00a0m, vento (da terra|dal mare|di lato)$/);
  });
  it('stessa classe Douglas sui due mari: onde simili; tutto piatto: mare piatto', () => {
    expect(verdictSentence('entrambi', 'surf', 0, 'it', NOW)).toBe('Oggi onde simili sui due mari.');
    const v = dayVerdict(file.spots, day(() => ({ waveM: 0 })), DATE, 'surf');
    expect(v.kind).toBe('nessuno');
    expect(verdictSentence(v.kind, 'surf', 0, 'it', NOW)).toBe('Oggi mare piatto su tutti e due i mari.');
    expect(spotsHeading('nessuno', 'surf')).toBe('Le onde più grandi');
  });
  it('kite: solo spiagge di sabbia', () => {
    const v = dayVerdict(file.spots, day(() => ({ windKmh: 35, gustKmh: 42, windFromDeg: 180 })), DATE, 'kite');
    expect(v.ranking.length).toBeGreaterThan(0);
    expect(v.ranking.every((d) => d.spot.bottom === 'sabbia')).toBe(true);
  });
  it('senza vento: niente kite', () => {
    const v = dayVerdict(file.spots, day(() => ({})), DATE, 'kite');
    expect(v.kind).toBe('nessuno');
    expect(verdictSentence(v.kind, 'kite', 1, 'it', NOW)).toBe('Domani niente vento giusto per il kite.');
    expect(verdictSentence(v.kind, 'kite', 1, 'en', NOW)).toBe('Tomorrow there is no good wind for kitesurfing.');
    expect(spotsHeading('nessuno', 'kite')).toBe('Le spiagge con più vento');
  });
});

describe('surf e kite nella pagina', () => {
  it('il motivo del surf dice ogni quanti secondi arriva un’onda', () => {
    const v = dayVerdict(file.spots, day((s) => (s.side === 'adriatico' ? { waveM: 1.8, waveFromDeg: 120, wavePeriodS: 9 } : { waveM: 0.3, waveFromDeg: 120, wavePeriodS: 5 })), DATE, 'surf');
    expect(v.sides.adriatico.typicalPeriodS).toBe(9);
    expect(explain(v, 'it')).toMatch(/ Un’onda ogni 9\u00a0secondi: onda media\.$/);
    expect(explain(v, 'en')).toMatch(/ One wave every 9\u00a0seconds: medium-period swell\.$/);
  });
});

describe('riga della spiaggia per il kite', () => {
  it('dice il vento e da dove arriva rispetto alla costa', () => {
    const v = dayVerdict(file.spots, day(() => ({ windKmh: 35, gustKmh: 42, windFromDeg: 180 })), DATE, 'kite');
    const a = v.ranking.find((d) => d.spot.id === 'alimini')!;
    expect(spotLine(a, 'it', 'kite')).toBe('vento 35 km/h, di lato');
    expect(spotLine(a, 'en', 'kite')).toBe('wind 35 km/h, cross-shore');
  });
  it('col vento da terra lo dice', () => {
    const v = dayVerdict(file.spots, day(() => ({ windKmh: 35, gustKmh: 42, windFromDeg: 268 })), DATE, 'kite');
    const a = v.ranking.find((d) => d.spot.id === 'alimini')!;
    expect(spotLine(a, 'it', 'kite')).toBe('vento 35 km/h, da terra');
    expect(spotLine(a, 'en', 'kite')).toBe('wind 35 km/h, offshore');
  });
});

// --- Kite sulle 3 ore di fila migliori (ADR 0036) ---

describe('kite: le ore buone contano, non la media', () => {
  const afternoon = () =>
    new Map<string, HourForecast[]>(
      file.spots.map((s) => [
        s.id,
        Array.from({ length: 8 }, (_, i) => {
          const h = 10 + i;
          const windy = h >= 13 && h <= 15;
          return hour({ time: `${DATE}T${String(h).padStart(2, '0')}:00`, windKmh: windy ? 37 : 10, gustKmh: windy ? 44 : 14, windFromDeg: 178 });
        }),
      ]),
    );
  it('calmo la mattina, 20 nodi di lato dalle 13 alle 16: si può, con voto pieno su Alimini', () => {
    const v = dayVerdict(file.spots, afternoon(), DATE, 'kite');
    const a = v.ranking.find((d) => d.spot.id === 'alimini')!;
    expect(v.kind).not.toBe('nessuno');
    expect(a.score).toBe(100);
    expect(a.window).toEqual({ from: 13, to: 16 });
    expect(a.windKmh).toBe(37);
  });
  it('la riga della spiaggia dice le ore buone', () => {
    const v = dayVerdict(file.spots, afternoon(), DATE, 'kite');
    const a = v.ranking.find((d) => d.spot.id === 'alimini')!;
    expect(spotLine(a, 'it', 'kite')).toBe('vento 37\u00a0km/h, di lato, dalle 13 alle 16');
    expect(spotLine(a, 'en', 'kite')).toBe('wind 37\u00a0km/h, cross-shore, 13:00–16:00');
  });
  it('il motivo dice da che ora a che ora', () => {
    const v = dayVerdict(file.spots, afternoon(), DATE, 'kite');
    expect(explain(v, 'it')).toMatch(/ Vento giusto dalle 13 alle 16\.$/);
    expect(explain(v, 'en')).toMatch(/ Good wind from 13:00 to 16:00\.$/);
  });
  it('vento solo ad Alimini: la spiaggia ha le sue ore, ma il mare intero no', () => {
    const v = dayVerdict(
      file.spots,
      new Map([...afternoon()].map(([id, hs]) => [id, id === 'alimini' ? hs : hs.map((h) => ({ ...h, windKmh: 10, gustKmh: 14 }))])),
      DATE,
      'kite',
    );
    expect(v.kind).toBe('nessuno');
    expect(v.ranking.find((d) => d.spot.id === 'alimini')!.window).toEqual({ from: 13, to: 16 });
    expect(explain(v, 'it')).not.toMatch(/Vento giusto dalle/);
  });
  it('vento buono tutto il giorno: niente orario', () => {
    const v = dayVerdict(file.spots, day(() => ({ windKmh: 35, gustKmh: 42, windFromDeg: 180 })), DATE, 'kite');
    expect(v.ranking.find((d) => d.spot.id === 'alimini')!.window).toBeUndefined();
    expect(explain(v, 'it')).not.toMatch(/Vento giusto dalle/);
  });
});
