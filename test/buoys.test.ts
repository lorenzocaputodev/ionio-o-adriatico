import { describe, expect, it } from 'vitest';
import { parseRonCsv, parseSparqlJson } from '../src/data/ron.ts';
import { accuracy, errorStats, hourlyMeans, pairUp, scaled, scaleFit } from '../src/engine/accuracy.ts';
import { localWaveM, seaWaveM, waveScale } from '../src/engine/score.ts';
import type { HourForecast } from '../src/types.ts';

// --- Righe vere della boa ISPRA di Monopoli, 4 maggio 2022 ---

const RON = `UTC;Hm0;Dm;Tm;Tp
2022-05-04 14:00:00;0.07;59.4;5.51;5.57
2022-05-04 14:30:00;0.26;66.7;2.61;2.39
2022-05-04 15:00:00;0.27;71.6;2.76;2.56
2022-05-04 15:30:00;0.26;79.5;2.62;2.44
riga rotta;;;;
2022-05-04 16:00:00;-999;89.8;2.68;2.67`;

describe('archivio delle boe', () => {
  it('legge le misure ogni mezz’ora e scarta i valori impossibili', () => {
    expect(parseRonCsv(RON)).toEqual([
      { time: '2022-05-04T14:00', hs: 0.07 },
      { time: '2022-05-04T14:30', hs: 0.26 },
      { time: '2022-05-04T15:00', hs: 0.27 },
      { time: '2022-05-04T15:30', hs: 0.26 },
    ]);
  });
  it('media di ogni ora', () => {
    expect([...hourlyMeans(parseRonCsv(RON))]).toEqual([
      ['2022-05-04T14', 0.165],
      ['2022-05-04T15', 0.265],
    ]);
  });
  it('risposta SPARQL in JSON', () => {
    expect(parseSparqlJson({ results: { bindings: [{ month: { value: '2022-05' }, lat: { value: '40.975' } }] } })).toEqual([{ month: '2022-05', lat: '40.975' }]);
  });
});

describe('errore della previsione', () => {
  const pairs = [
    { time: 'a', measured: 1, forecast: 0.8 },
    { time: 'b', measured: 2, forecast: 1.6 },
    { time: 'c', measured: 0.4, forecast: 0.4 },
  ];
  it('scarto, errore medio e RMSE calcolati a mano', () => {
    expect(errorStats(pairs)).toEqual({ n: 3, biasM: -0.2, maeM: 0.2, rmseM: 0.258 });
  });
  it('stessa classe di mare: mosso/mosso sì, molto mosso/mosso no', () => {
    const classes = [
      { time: 'a', measured: 1, forecast: 0.8 },
      { time: 'b', measured: 2, forecast: 1.2 },
      { time: 'c', measured: 0.4, forecast: 0.4 },
    ];
    expect(accuracy(classes).sameClassPct).toBe(66.7);
  });
  it('correzione per l’origine: con previsione sempre all’80% del vero, k = 1,25', () => {
    const k = scaleFit(pairs.slice(0, 2));
    expect(k).toBe(1.25);
    expect(errorStats(scaled(pairs.slice(0, 2), k)).maeM).toBe(0);
  });
  it('accoppia solo le ore presenti in tutte e due le serie', () => {
    expect(pairUp(new Map([['h1', 1], ['h2', 2]]), new Map([['h2', 1.5]]))).toEqual([{ time: 'h2', measured: 2, forecast: 1.5 }]);
  });
});

describe('correzione delle onde per mare', () => {
  const fetchKm = Array.from({ length: 36 }, () => 30);
  const h = { time: '2026-07-01T12:00', waveM: 1, waveFromDeg: 90 } as HourForecast;
  it('Adriatico × 1,22, Ionio invariato', () => {
    expect(seaWaveM({ fetchKm, facingDeg: 90, side: 'adriatico' }, h)).toBe(1.22);
    expect(seaWaveM({ fetchKm, facingDeg: 270, side: 'ionio' }, h)).toBe(1);
    expect(seaWaveM({ fetchKm, facingDeg: 90 }, h)).toBe(1);
  });
  it('Leuca segue il lato verso cui guarda', () => {
    expect(waveScale({ fetchKm, facingDeg: 120, side: 'leuca' })).toBe(1.22);
    expect(waveScale({ fetchKm, facingDeg: 200, side: 'leuca' })).toBe(1);
  });
  it('l’onda a riva parte da quella corretta', () => {
    expect(localWaveM({ fetchKm, facingDeg: 90, side: 'adriatico' }, h)).toBeCloseTo(1.22, 5);
  });
});
