import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { confidenceLine } from '../src/app/view-model.ts';
import { ALT_MODEL, fetchPastRuns, MAIN_MODEL } from '../src/data/openmeteo.ts';
import { agreement, agreementTable, levelOf, type VerdictPair } from '../src/engine/accuracy.ts';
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
    expect(t.byActivityConfidence.bath?.alta).toEqual({ '1': { n: 1, samePct: 100, oppositePct: 0 }, '2': { n: 2, samePct: 50, oppositePct: 50 } });
    expect(t.byActivityConfidence.calm?.alta).toEqual({ '1': { n: 1, samePct: 100, oppositePct: 0 } });
  });
});

// --- Etichetta di affidabilità dai numeri misurati ---

const A = (n: number, samePct: number) => ({ n, samePct, oppositePct: 0 });
const REPORT = {
  to: '2026-12-08',
  days: 60,
  byActivity: { bath: { '1': A(60, 95), '2': A(60, 84.3), '3': A(60, 70), '4': A(19, 99) } },
  byActivityConfidence: { bath: { alta: { '1': A(30, 96) }, bassa: { '1': A(5, 40) } } },
};

describe('soglie', () => {
  it('90 è alta, 89,9 media, 75 media, 74,9 bassa', () => {
    expect([90, 89.9, 75, 74.9].map(levelOf)).toEqual(['alta', 'media', 'media', 'bassa']);
  });
});

describe('affidabilità misurata', () => {
  it('domani, modelli d\u2019accordo: usa i 30 casi con modelli d\u2019accordo (96%)', () => {
    expect(confidenceLine('alta', REPORT, 'bath', 1)).toEqual({
      level: 'alta',
      short: 'Previsione affidabile: giusta 96 volte su 100',
      text: 'Previsione affidabile: nei 60 giorni fino all\u20198 dicembre, previsioni come questa sono state confermate il giorno stesso 96 volte su 100.',
    });
  });

  it('domani, modelli in disaccordo ma solo 5 casi: vale il dato dell\u2019attività (95%), alta', () => {
    expect(confidenceLine('bassa', REPORT, 'bath', 1).level).toBe('alta');
    expect(confidenceLine('bassa', REPORT, 'bath', 1).text).toContain('95 volte su 100');
  });

  it('a 2 giorni 84%: abbastanza affidabile', () => {
    expect(confidenceLine('media', REPORT, 'bath', 2).text).toBe('Previsione abbastanza affidabile: nei 60 giorni fino all\u20198 dicembre, previsioni come questa sono state confermate il giorno stesso 84 volte su 100.');
  });

  it('a 3 giorni 70%: incerta, ricontrolla il giorno prima', () => {
    expect(confidenceLine('media', REPORT, 'bath', 3)).toEqual({
      level: 'bassa',
      short: 'Previsione incerta: giusta 70 volte su 100',
      text: 'Previsione incerta: nei 60 giorni fino all\u20198 dicembre, previsioni come questa sono state confermate il giorno stesso 70 volte su 100. Ricontrolla il giorno prima.',
    });
  });

  it('in inglese', () => {
    expect(confidenceLine('alta', REPORT, 'bath', 1, 'en').short).toBe('Reliable forecast: right 96 times out of 100');
    expect(confidenceLine('alta', REPORT, 'bath', 1, 'en').text).toBe('Reliable forecast: in the 60 days to 8 December, forecasts like this one matched the same-day forecast 96 times out of 100.');
  });

  it('fino al 9 dicembre: «al», non «all\u2019»', () => {
    expect(confidenceLine('alta', { ...REPORT, to: '2026-12-09' }, 'bath', 1).text).toContain('fino al 9 dicembre,');
  });

  it('senza numeri resta l\u2019etichetta dei modelli: oggi, 19 casi soli, alba e tramonto, nessun rapporto', () => {
    expect(confidenceLine('alta', REPORT, 'bath', 0)).toEqual({ level: 'alta', short: 'Previsione affidabile', text: 'Previsione affidabile: due modelli meteo dicono la stessa cosa.' });
    expect(confidenceLine('media', REPORT, 'bath', 4)).toEqual({ level: 'indicativa', short: 'Previsione indicativa', text: 'Previsione indicativa: a più di 3\u00a0giorni può cambiare. Ricontrolla il giorno prima.' });
    expect(confidenceLine('alta', REPORT, 'sun', 1).text).toBe('Le nuvole sono difficili da prevedere: ricontrolla il giorno stesso.');
    expect(confidenceLine('alta', REPORT, 'sun', 1).short).toBe('Nuvole difficili da prevedere');
    expect(confidenceLine('alta', null, 'bath', 1).level).toBe('alta');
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
        [`temperature_2m_${MAIN_MODEL}`]: [28],
        [`temperature_2m_previous_day1_${MAIN_MODEL}`]: [27],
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
    expect([truth.windKmh, truth.windFromDeg, truth.waveM, truth.weatherCode, truth.cloudPct]).toEqual([12, 0, 0.4, null, undefined]);
    expect([before.windKmh, before.windFromDeg, before.altWindKmh, before.waveM, before.seaTempC, before.gustKmh]).toEqual([30, 180, 25, 1.5, 26, 30]);
    expect(urls[0]).toContain('previous-runs-api.open-meteo.com');
    expect(decodeURIComponent(urls[1]!)).toContain('wave_height,wave_height_previous_day1');
  });

  it('se il secondo tentativo sul mare fallisce, la spiaggia resta senza onde ma il resto va avanti', async () => {
    const spot = (JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile).spots[0]!;
    const time = ['2026-07-15T12:00'];
    const weather = { hourly: { time, [`wind_speed_10m_${MAIN_MODEL}`]: [12], [`wind_direction_10m_${MAIN_MODEL}`]: [0], [`temperature_2m_${MAIN_MODEL}`]: [28] } };
    let marineCalls = 0;
    vi.stubGlobal('fetch', async (url: string) => {
      if (!url.includes('marine')) return new Response(JSON.stringify(weather));
      marineCalls++;
      return marineCalls === 1 ? new Response(JSON.stringify({ hourly: { time, wave_height: [null] } })) : new Response('errore', { status: 500 });
    });
    const runs = await fetchPastRuns([spot], { startDate: '2026-07-15', endDate: '2026-07-15' }, [1]);
    expect(marineCalls).toBe(2);
    expect(runs.get(0)!.get(spot.id)![0]!.waveM).toBeNull();
  });
});
