import { describe, expect, it } from 'vitest';
import { FRESH_MS, handleForecast, type CacheLike } from '../src/data/forecast-cache.ts';
import { compactHours, isPayload, romeDate, type ForecastPayload } from '../src/data/forecast-payload.ts';
import { pickSpots, type SpotDay } from '../src/engine/verdict.ts';
import { cardSpotLine, choiceQuery, duelWave, hourSummary, romeHour, verdictSentence, dayLabel, defaultActivity, defaultDay, readChoice, spotLine, timeLabel, updatedLabel } from '../src/app/view-model.ts';
import type { HourForecast, Spot } from '../src/types.ts';

// --- Spiagge da consigliare ---

const day = (id: string, zone: string, score: number, localWaveM = 0.2): SpotDay =>
  ({ spot: { id, zone, name: id } as Spot, side: 'ionio', score, localWaveM, windKmh: 10, periodS: null, hours: [] }) as SpotDay;

describe('spiagge da consigliare', () => {
  it('prima la migliore di ogni zona, poi le altre buone; le spiagge con voto 0 (niente da fare) restano fuori', () => {
    const picked = pickSpots([day('a1', 'A', 90), day('a2', 'A', 85), day('b1', 'B', 70), day('c1', 'C', 0)]);
    expect(picked.map((d) => d.spot.id)).toEqual(['a1', 'b1', 'a2']);
  });

  it('se nessuna è buona dà comunque le meno peggio', () => {
    const picked = pickSpots([day('a1', 'A', 10), day('b1', 'B', 35), day('c1', 'C', 20), day('d1', 'D', 5)]);
    expect(picked.map((d) => d.spot.id)).toEqual(['b1', 'c1', 'a1']);
  });

  it('metri al decimo senza superare il limite della classe: 0,48 m resta «calmo, 0,4 m»', () => {
    expect(spotLine(day('x', 'A', 90, 0.48))).toBe('mare calmo, onda 0,4\u00a0m');
    expect(spotLine(day('x', 'A', 90, 0.52))).toBe('mare mosso, onda 0,5\u00a0m');
    expect(spotLine(day('x', 'A', 90, 0.44))).toBe('mare calmo, onda 0,4\u00a0m');
    expect(spotLine(day('x', 'A', 90, 1.24))).toBe('mare mosso, onda 1,2\u00a0m');
  });
  it('onda sotto 10 cm: solo «mare calmo» (sotto 0,5 m, ADR 0046), senza «0,0 m»', () => {
    expect(spotLine(day('x', 'A', 90, 0.04))).toBe('mare calmo');
    expect(spotLine(day('x', 'A', 90, 0.32))).toBe('mare calmo, onda 0,3\u00a0m');
  });
});

// --- Date e scelte iniziali (ora di Roma: UTC+1 d'inverno, UTC+2 d'estate) ---

describe('date', () => {
  it('a mezzanotte e mezza di Roma è già il giorno dopo', () => {
    expect(romeDate(new Date('2026-12-10T23:30:00Z'))).toBe('2026-12-11');
    expect(romeDate(new Date('2026-12-10T22:30:00Z'))).toBe('2026-12-10');
    expect(romeDate(new Date('2026-12-31T12:00:00Z'), 1)).toBe('2027-01-01');
  });

  it('dall’ultima ora di luce si apre su domani', () => {
    expect(defaultDay(new Date('2026-07-15T16:30:00Z'))).toBe(0);
    expect(defaultDay(new Date('2026-07-15T16:59:00Z'))).toBe(0);
    expect(defaultDay(new Date('2026-07-15T17:00:00Z'))).toBe(1);
    expect(defaultDay(new Date('2026-12-10T14:59:00Z'))).toBe(0);
    expect(defaultDay(new Date('2026-12-10T15:00:00Z'))).toBe(1);
  });

  it("d'estate si apre sul bagno, d'inverno sul mare calmo", () => {
    expect(defaultActivity(new Date('2026-07-15T10:00:00Z'))).toBe('bath');
    expect(defaultActivity(new Date('2026-12-10T10:00:00Z'))).toBe('calm');
  });

  it('etichette in italiano', () => {
    expect(dayLabel('2026-12-10')).toBe('giovedì 10 dicembre');
    expect(timeLabel('2026-12-10T23:53:00Z')).toBe('00:53');
    const morning = new Date('2026-12-11T08:00:00Z');
    expect(updatedLabel('2026-12-11T07:30:00Z', morning)).toBe('Aggiornato alle 08:30.');
    expect(updatedLabel('2026-12-10T22:00:00Z', morning)).toBe('Aggiornato ieri alle 23:00.');
    expect(updatedLabel('2026-12-08T09:00:00Z', morning)).toBe('Aggiornato martedì 8 dicembre alle 10:00.');
    expect(verdictSentence('nessuno', 'bath', 0)).toBe('Oggi niente bagno.');
    expect(verdictSentence('adriatico', 'bath', 1)).toBe('Domani vai sull’Adriatico.');
    expect(verdictSentence('ionio', 'calm', 0)).toBe('Oggi il mare più calmo è lo Ionio.');
  });
});

// --- Dati inviati al telefono ---

describe('dati compatti', () => {
  it('riconosce i dati salvati rovinati o di un formato vecchio', () => {
    expect(isPayload({ fetchedAt: '2026-12-10T08:00:00Z', days: ['2026-12-10'], spots: {} })).toBe(true);
    expect(isPayload({})).toBe(false);
    expect(isPayload(null)).toBe(false);
    expect(isPayload({ fetchedAt: '2026-12-10T08:00:00Z', days: '2026-12-10', spots: {} })).toBe(false);
    expect(isPayload({ fetchedAt: '2026-12-10T08:00:00Z', days: ['2026-12-10'], spots: {}, uv: {} })).toBe(false);
    expect(isPayload({ fetchedAt: '2026-12-10T08:00:00Z', days: ['2026-12-10'], spots: {}, uv: [] })).toBe(true);
  });

  it('tiene solo le ore 9-19 (il massimo della finestra) e arrotonda', () => {
    const h = (time: string): HourForecast => ({
      time,
      windKmh: 12.345,
      gustKmh: 20,
      windFromDeg: 181.6,
      precipMm: 0,
      weatherCode: 1,
      tempC: 21.04,
      waveM: 0.4567,
      waveFromDeg: 170.2,
      wavePeriodS: 4.55,
      seaTempC: null,
      altWindKmh: null,
      altWindFromDeg: null,
    });
    const out = compactHours(['2026-12-10T08:00', '2026-12-10T09:00', '2026-12-10T19:00', '2026-12-10T20:00'].map(h));
    expect(out.map((x) => x.time)).toEqual(['2026-12-10T09:00', '2026-12-10T19:00']);
    expect(out[0]).toMatchObject({ windKmh: 12.3, windFromDeg: 182, tempC: 21, waveM: 0.46, waveFromDeg: 170, wavePeriodS: 4.6 });
  });
});

// --- Cache sul server ---

class MemoryCache implements CacheLike {
  store = new Map<string, Response>();
  async match(key: Request) {
    return this.store.get(key.url)?.clone();
  }
  async put(key: Request, res: Response) {
    this.store.set(key.url, res);
  }
}

const payloadAt = (iso: string): ForecastPayload => ({ fetchedAt: iso, days: ['2026-12-10', '2026-12-11'], spots: {} });

async function call(cache: MemoryCache, nowIso: string, load: () => Promise<ForecastPayload>) {
  const pending: Promise<unknown>[] = [];
  const res = await handleForecast(new Request('https://esempio.pages.dev/api/forecast'), {
    cache,
    now: new Date(nowIso),
    load,
    waitUntil: (p) => pending.push(p),
  });
  await Promise.all(pending);
  return res;
}

describe('cache delle previsioni', () => {
  it('entro 3 ore non richiama Open-Meteo', async () => {
    const cache = new MemoryCache();
    let calls = 0;
    const load = async () => (calls++, payloadAt('2026-12-10T08:00:00.000Z'));
    await call(cache, '2026-12-10T08:00:00Z', load);
    const res = await call(cache, '2026-12-10T10:59:00Z', load);
    expect(calls).toBe(1);
    expect(res.headers.get('x-data-status')).toBe('fresh');
    expect(FRESH_MS).toBe(3 * 3600 * 1000);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('dopo 3 ore riscarica', async () => {
    const cache = new MemoryCache();
    let calls = 0;
    const load = async () => (calls++, payloadAt('2026-12-10T08:00:00.000Z'));
    await call(cache, '2026-12-10T08:00:00Z', load);
    await call(cache, '2026-12-10T11:01:00Z', load);
    expect(calls).toBe(2);
  });

  it('se Open-Meteo non risponde usa i dati vecchi e lo dice', async () => {
    const cache = new MemoryCache();
    await call(cache, '2026-12-10T08:00:00Z', async () => payloadAt('2026-12-10T08:00:00.000Z'));
    const res = await call(cache, '2026-12-10T12:00:00Z', async () => {
      throw new Error('HTTP 429');
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-data-status')).toBe('stale');
    expect(((await res.json()) as ForecastPayload).fetchedAt).toBe('2026-12-10T08:00:00.000Z');
  });

  it('dopo mezzanotte, se Open-Meteo non risponde, usa la copia di ieri', async () => {
    const cache = new MemoryCache();
    await call(cache, '2026-12-10T21:00:00Z', async () => payloadAt('2026-12-10T21:00:00.000Z'));
    const res = await call(cache, '2026-12-10T23:10:00Z', async () => {
      throw new Error('HTTP 500');
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-data-status')).toBe('stale');
    expect(((await res.json()) as ForecastPayload).fetchedAt).toBe('2026-12-10T21:00:00.000Z');
  });

  it('senza dati vecchi risponde 502', async () => {
    const res = await call(new MemoryCache(), '2026-12-10T08:00:00Z', async () => {
      throw new Error('HTTP 429');
    });
    expect(res.status).toBe(502);
  });
});

// --- Scelte nell'indirizzo ---

describe('indirizzo condivisibile', () => {
  it("legge giorno e attività dall'indirizzo, altrimenti usa le scelte iniziali", () => {
    const winter = new Date('2026-12-10T10:00:00Z');
    expect(readChoice('?giorno=domani&attivita=bagno', winter)).toEqual({ day: 1, activity: 'bath' });
    expect(readChoice('', winter)).toEqual({ day: 0, activity: 'calm' });
    expect(choiceQuery(1, 'calm')).toBe('?giorno=domani&attivita=mare-calmo');
  });
});

// --- Ore e onda nel confronto ---

describe('andamento orario', () => {
  const h = (kinds: string[]) => kinds.map((k, i) => ({ hour: 10 + i, kind: k as 'ionio' | 'adriatico' | 'entrambi' | 'nessuno' }));
  it('un cambio che dura almeno 2 ore viene detto', () => {
    expect(hourSummary(h(['ionio', 'ionio', 'ionio', 'ionio', 'ionio', 'ionio', 'adriatico', 'adriatico']), 'bath')).toBe('Meglio lo Ionio fino alle 16, poi meglio l’Adriatico.');
  });
  it('un’ora isolata diversa non conta', () => {
    expect(hourSummary(h(['nessuno', 'nessuno', 'nessuno', 'nessuno', 'nessuno', 'nessuno', 'ionio', 'ionio']), 'surf')).toBe('Onde troppo piccole fino alle 16, poi onde più grandi sullo Ionio.');
    expect(hourSummary(h(['nessuno', 'nessuno', 'nessuno', 'nessuno', 'nessuno', 'nessuno', 'ionio', 'ionio']), 'kite', 'en')).toBe('No good wind until 16:00, then Ionian is better.');
    expect(hourSummary(h(['ionio', 'ionio', 'entrambi', 'ionio', 'ionio', 'ionio', 'ionio', 'ionio']), 'bath')).toBeNull();
  });
  it('onda sotto 5 cm: «<0,1»', () => {
    expect(duelWave(0.03)).toBe('<0,1');
    expect(duelWave(0.86)).toBe('0,9');
  });
});

describe('ora di Roma per il segno «adesso»', () => {
  it('in inverno Roma è un’ora avanti rispetto a UTC, in estate due', () => {
    expect(romeHour(new Date('2026-12-10T09:00:00Z'))).toBe(10);
    expect(romeHour(new Date('2026-07-10T09:00:00Z'))).toBe(11);
    expect(romeHour(new Date('2026-12-10T23:30:00Z'))).toBe(0);
  });
});

describe('riga della spiaggia sulla card', () => {
  it('con un verdetto dice semplicemente dove', () => {
    expect(cardSpotLine('ionio', 'bath', 'Punta Pizzo')).toBe('Dove: Punta Pizzo');
    expect(cardSpotLine('adriatico', 'calm', 'Otranto', 'en')).toBe('Where: Otranto');
  });
  it('quando nessun mare va bene dice a cosa serve la spiaggia', () => {
    expect(cardSpotLine('nessuno', 'bath', 'Punta Pizzo')).toBe('Il mare più calmo, per una passeggiata: Punta Pizzo');
    expect(cardSpotLine('nessuno', 'bath', 'Punta Pizzo', 'en')).toBe('The calmest sea, for a walk: Punta Pizzo');
  });
});
