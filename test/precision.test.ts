import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { measuredText } from '../src/app/view-model.ts';
import { ALT_MODEL, fetchPastRuns, MAIN_MODEL } from '../src/data/openmeteo.ts';
import { agreement, agreementTable, type VerdictPair } from '../src/engine/accuracy.ts';
import type { SpotsFile } from '../src/types.ts';

// --- Verdetto di giorni prima contro verdetto del giorno stesso ---

const pair = (forecast: VerdictPair['forecast'], truth: VerdictPair['truth'], lead = 1, activity: VerdictPair['activity'] = 'bath'): VerdictPair => ({
  activity,
  lead,
  confidence: 'alta',
  forecast,
  truth,
});

describe('quante volte il verdetto è confermato', () => {
  it('4 verdetti: 2 uguali, 1 col mare opposto, 1 «tutti e due» al posto di Adriatico', () => {
    const a = agreement([pair('adriatico', 'adriatico'), pair('ionio', 'adriatico'), pair('entrambi', 'adriatico'), pair('ionio', 'ionio')]);
    expect(a).toEqual({ n: 4, samePct: 50, oppositePct: 25 });
  });

  it('nessun verdetto: zero, non un errore', () => {
    expect(agreement([])).toEqual({ n: 0, samePct: 0, oppositePct: 0 });
  });

  it('diviso per attività e per giorni di anticipo', () => {
    const t = agreementTable([pair('ionio', 'ionio', 1), pair('ionio', 'adriatico', 2), pair('ionio', 'ionio', 2), pair('nessuno', 'nessuno', 1, 'calm')]);
    expect(t.byActivity.bath).toEqual({ '1': { n: 1, samePct: 100, oppositePct: 0 }, '2': { n: 2, samePct: 50, oppositePct: 50 } });
    expect(t.byActivity.calm).toEqual({ '1': { n: 1, samePct: 100, oppositePct: 0 } });
    expect(t.byConfidence.alta?.['2']).toEqual({ n: 2, samePct: 50, oppositePct: 50 });
  });
});

// --- Frase nell'app ---

const REPORT = { to: '2026-12-08', days: 60, byActivity: { bath: { '1': { n: 60, samePct: 95, oppositePct: 0 }, '2': { n: 60, samePct: 84.3, oppositePct: 0 }, '3': { n: 19, samePct: 70, oppositePct: 0 } } } };

describe('affidabilità misurata', () => {
  it('bagno a 2 giorni, rapporto fino all’8 dicembre', () => {
    expect(measuredText(REPORT, 'bath', 2)).toBe('Nei 60 giorni fino all’8 dicembre, il verdetto dato 2\u00a0giorni prima è stato confermato il giorno stesso 84 volte su 100.');
  });

  it('domani, in inglese', () => {
    expect(measuredText(REPORT, 'bath', 1, 'en')).toBe('In the 60 days to 8 December, the verdict given a day ahead matched the one given on the day 95 times out of 100.');
  });

  it('fino al 9 dicembre: «al», non «all’»', () => {
    expect(measuredText({ ...REPORT, to: '2026-12-09' }, 'bath', 1)).toMatch(/^Nei 60 giorni fino al 9 dicembre,/);
  });

  it('niente frase oggi, con meno di 20 giorni, per un’attività non misurata o senza rapporto', () => {
    expect(measuredText(REPORT, 'bath', 0)).toBeNull();
    expect(measuredText(REPORT, 'bath', 3)).toBeNull();
    expect(measuredText(REPORT, 'sun', 1)).toBeNull();
    expect(measuredText(null, 'bath', 1)).toBeNull();
  });
});

// --- Previsioni archiviate di Open-Meteo ---

describe('previsioni fatte giorni prima', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('il giorno prima legge le colonne «_previous_day1»; temporali, nuvole e raffiche esclusi; mare alla temperatura vera', async () => {
    const spot = (JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile).spots[0]!;
    const time = ['2026-07-15T12:00'];
    const weather = {
      hourly: {
        time,
        [`wind_speed_10m_${MAIN_MODEL}`]: [12],
        [`wind_direction_10m_${MAIN_MODEL}`]: [0],
        [`wind_speed_10m_previous_day1_${MAIN_MODEL}`]: [30],
        [`wind_direction_10m_previous_day1_${MAIN_MODEL}`]: [180],
        [`wind_speed_10m_previous_day1_${ALT_MODEL}`]: [25],
        [`wind_direction_10m_previous_day1_${ALT_MODEL}`]: [170],
        [`weather_code_${MAIN_MODEL}`]: [95],
        [`cloud_cover_low_${MAIN_MODEL}`]: [80],
        [`cloud_cover_mid_${MAIN_MODEL}`]: [80],
        [`cloud_cover_high_${MAIN_MODEL}`]: [80],
      },
    };
    const marine = { hourly: { time, wave_height: [0.4], wave_height_previous_day1: [1.5], sea_surface_temperature: [26] } };
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify(url.includes('marine') ? marine : weather));
    });
    const runs = await fetchPastRuns([spot], { startDate: '2026-07-15', endDate: '2026-07-15' }, [1]);
    const truth = runs.get(0)!.get(spot.id)![0]!;
    const before = runs.get(1)!.get(spot.id)![0]!;
    expect([truth.windKmh, truth.windFromDeg, truth.waveM, truth.weatherCode, truth.cloudPct]).toEqual([12, 0, 0.4, 0, undefined]);
    expect([before.windKmh, before.windFromDeg, before.altWindKmh, before.waveM, before.seaTempC, before.gustKmh]).toEqual([30, 180, 25, 1.5, 26, 30]);
    expect(urls[0]).toContain('previous-runs-api.open-meteo.com');
    expect(decodeURIComponent(urls[1]!)).toContain('wave_height,wave_height_previous_day1');
  });
});
