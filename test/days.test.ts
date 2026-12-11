import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { choiceQuery, confidenceText, chipMonth, dayChip, readChoice, verdictSentence } from '../src/app/view-model.ts';
import { payloadDays } from '../src/data/forecast-payload.ts';
import { ALT_MODEL, fetchForecasts, MAIN_MODEL } from '../src/data/openmeteo.ts';
import type { SpotsFile } from '../src/types.ts';

// --- Giovedì 10 dicembre 2026, ore 11 a Roma: domenica è il 13 ---

const NOW = new Date('2026-12-10T10:00:00Z');

describe('sette giorni', () => {
  it('i giorni scaricati vanno da oggi a mercoledì 16', () => {
    expect(payloadDays(NOW)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16']);
  });

  it('dal terzo giorno l’indirizzo porta la data', () => {
    expect(choiceQuery(3, 'bath', null, NOW)).toBe('?giorno=2026-12-13&attivita=bagno');
    expect(readChoice('?giorno=2026-12-13&attivita=bagno', NOW).day).toBe(3);
  });

  it('una data passata o troppo lontana torna al giorno di partenza', () => {
    expect(readChoice('?giorno=2026-12-09', NOW).day).toBe(0);
    expect(readChoice('?giorno=2026-12-17', NOW).day).toBe(0);
  });

  it('nomi dei giorni', () => {
    expect(dayChip(0, 'it', NOW)).toBe('Oggi');
    expect(dayChip(2, 'it', NOW)).toBe('Sab 12');
    expect(dayChip(2, 'en', NOW)).toBe('Sat 12');
    expect(chipMonth(2, 'it', NOW)).toBe('dicembre');
    expect(chipMonth(6, 'en', NOW)).toBe('December');
    expect(chipMonth(1, 'it', NOW)).toBe('');
    expect(verdictSentence('ionio', 'bath', 3, 'it', NOW)).toBe('Domenica vai sullo Ionio.');
    expect(verdictSentence('ionio', 'bath', 3, 'en', NOW)).toBe('On Sunday, go to the Ionian.');
  });

  it('dal quarto giorno la previsione è indicativa', () => {
    expect(confidenceText('alta', 'it', 2)).toBe('Previsione affidabile: due modelli meteo dicono la stessa cosa.');
    expect(confidenceText('alta', 'it', 3)).toBe('Previsione indicativa: a più di 3\u00a0giorni può cambiare. Ricontrolla il giorno prima.');
  });
});

// --- Oltre l'orizzonte di ICON-2I resta solo ECMWF: niente confronto tra modelli ---

describe('un solo modello', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('senza ICON-2I il vento viene da ECMWF e manca il secondo modello', async () => {
    const spot = (JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile).spots[0]!;
    const weather = {
      hourly: {
        time: ['2026-12-12T10:00', '2026-12-13T10:00'],
        [`wind_speed_10m_${MAIN_MODEL}`]: [10, null],
        [`wind_direction_10m_${MAIN_MODEL}`]: [0, null],
        [`wind_speed_10m_${ALT_MODEL}`]: [20, 30],
        [`wind_direction_10m_${ALT_MODEL}`]: [90, 180],
        [`temperature_2m_${ALT_MODEL}`]: [14, 15],
      },
    };
    const marine = { hourly: { time: ['2026-12-12T10:00', '2026-12-13T10:00'], wave_height: [0.5, 0.6] } };
    vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(url.includes('marine') ? marine : weather)));
    const hours = (await fetchForecasts([spot], { startDate: '2026-12-12', endDate: '2026-12-13' })).get(spot.id)!;
    expect(hours.map((h) => [h.windKmh, h.windFromDeg, h.altWindKmh, h.altWindFromDeg])).toEqual([
      [10, 0, 20, 90],
      [30, 180, null, null],
    ]);
  });

  it('un’ora senza temperatura in nessun modello viene scartata, non presa per 20 gradi', async () => {
    const spot = (JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile).spots[0]!;
    const weather = {
      hourly: {
        time: ['2026-12-12T10:00', '2026-12-12T11:00'],
        [`wind_speed_10m_${MAIN_MODEL}`]: [10, 10],
        [`wind_direction_10m_${MAIN_MODEL}`]: [0, 0],
        [`temperature_2m_${MAIN_MODEL}`]: [8, null],
        [`temperature_2m_${ALT_MODEL}`]: [9, null],
      },
    };
    const marine = { hourly: { time: ['2026-12-12T10:00', '2026-12-12T11:00'], wave_height: [0.5, 0.5] } };
    vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(url.includes('marine') ? marine : weather)));
    const hours = (await fetchForecasts([spot], { startDate: '2026-12-12', endDate: '2026-12-12' })).get(spot.id)!;
    expect(hours.map((h) => [h.time, h.tempC])).toEqual([['2026-12-12T10:00', 8]]);
  });

  it('le tre quote di nuvole vengono tutte dallo stesso modello', async () => {
    const spot = (JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile).spots[0]!;
    const weather = {
      hourly: {
        time: ['2026-12-12T10:00'],
        [`wind_speed_10m_${MAIN_MODEL}`]: [10],
        [`wind_direction_10m_${MAIN_MODEL}`]: [0],
        [`temperature_2m_${MAIN_MODEL}`]: [14],
        [`cloud_cover_low_${MAIN_MODEL}`]: [90],
        [`cloud_cover_mid_${MAIN_MODEL}`]: [null],
        [`cloud_cover_high_${MAIN_MODEL}`]: [80],
        [`cloud_cover_low_${ALT_MODEL}`]: [10],
        [`cloud_cover_mid_${ALT_MODEL}`]: [20],
        [`cloud_cover_high_${ALT_MODEL}`]: [30],
      },
    };
    const marine = { hourly: { time: ['2026-12-12T10:00'], wave_height: [0.5] } };
    vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(url.includes('marine') ? marine : weather)));
    const hours = (await fetchForecasts([spot], { startDate: '2026-12-12', endDate: '2026-12-12' })).get(spot.id)!;
    expect(hours[0]?.cloudPct).toEqual([10, 20, 30]);
  });
});
