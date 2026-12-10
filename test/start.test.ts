import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bottomOk, closestSpot, geoErrorText, minutesText, nearestPlace, noneInReach, reachFrom, readStart, startLabel, suggestedSpots, type Reach } from '../src/app/start.ts';
import { dayVerdict } from '../src/engine/verdict.ts';
import type { HourForecast, Place, PlacesFile, SpotsFile } from '../src/types.ts';

// --- Scelta salvata nel telefono ---

describe('punto di partenza salvato', () => {
  it('legge solo valori validi', () => {
    expect(readStart('{"place":"lecce","maxMin":30}')).toEqual({ place: 'lecce', maxMin: 30 });
    expect(readStart('{"place":"lecce","maxMin":25}')).toEqual({ place: 'lecce', maxMin: null });
    expect(readStart('non è json')).toEqual({ place: null, maxMin: null });
    expect(readStart(null)).toEqual({ place: null, maxMin: null });
  });

  it('tabella dei tempi: una spiaggia senza percorso resta fuori', () => {
    const file: PlacesFile = { generatedAt: '', source: '', spotIds: ['a', 'b'], places: [{ id: 'x', name: 'X', lat: 40, lon: 18, minutes: [10, null] }] };
    const r = reachFrom(file, { place: 'x', maxMin: 30 });
    expect([...(r?.minutes ?? [])]).toEqual([['a', 10]]);
    expect(reachFrom(file, { place: 'y', maxMin: 30 })).toBeNull();
  });
});

// --- Posizione GPS → località più vicina (1 grado di longitudine a 40,35° ≈ 84,9 km) ---

describe('località più vicina', () => {
  const places: Place[] = [
    { id: 'lecce', name: 'Lecce', lat: 40.35, lon: 18.17, minutes: [] },
    { id: 'otranto', name: 'Otranto', lat: 40.146, lon: 18.49, minutes: [] },
  ];
  it('a 850 m da Lecce sceglie Lecce', () => {
    expect(nearestPlace(places, 40.35, 18.18)?.id).toBe('lecce');
  });
  it('a 28 km da tutto (in mare verso Brindisi): nessuna', () => {
    expect(nearestPlace(places, 40.6, 18.17)).toBeNull();
  });
});

// --- Testi ---

describe('testi della partenza', () => {
  it('posizione: un messaggio diverso per ogni causa (codici 1, 2, 3 della Geolocation API)', () => {
    expect(geoErrorText(1)).toMatch(/^Posizione bloccata per questo sito/);
    expect(geoErrorText(2)).toMatch(/^Il dispositivo non trova la posizione/);
    expect(geoErrorText(3)).toMatch(/^La posizione ci mette troppo/);
  });

  it('minuti e ore', () => {
    expect(minutesText(25)).toBe('25\u00a0min');
    expect(minutesText(60)).toBe('1\u00a0h');
    expect(minutesText(70)).toBe('1\u00a0h 10\u00a0min');
  });
});

// --- Spiagge entro il tempo scelto (tramontana: vince lo Ionio) ---

const file = JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile;
const DATE = '2026-07-15';
const forecasts = new Map<string, HourForecast[]>(
  file.spots.map((s) => [
    s.id,
    Array.from({ length: 8 }, (_, i) => ({
      time: `${DATE}T${String(10 + i).padStart(2, '0')}:00`,
      windKmh: 35,
      gustKmh: 45,
      windFromDeg: 0,
      precipMm: 0,
      weatherCode: 1,
      tempC: 28,
      waveM: 1.2,
      waveFromDeg: 0,
      wavePeriodS: 6,
      seaTempC: 25,
      altWindKmh: null,
      altWindFromDeg: null,
    })),
  ]),
);
const v = dayVerdict(file.spots, forecasts, DATE, 'bath');
const lecce: Place = { id: 'lecce', name: 'Lecce', lat: 40.35, lon: 18.17, minutes: [] };
const reachWith = (maxMin: number | null): Reach => ({
  place: lecce,
  maxMin,
  minutes: new Map(file.spots.map((s) => [s.id, s.id === 'porto-cesareo' ? 20 : 90])),
});

describe('spiagge entro il tempo scelto', () => {
  it('il verdetto resta lo Ionio', () => {
    expect(v.kind).toBe('ionio');
  });

  it('entro 30 minuti resta solo Porto Cesareo', () => {
    expect(suggestedSpots(v, reachWith(30)).map((d) => d.spot.id)).toEqual(['porto-cesareo']);
  });

  it('senza limite le spiagge sono quelle di sempre', () => {
    expect(suggestedSpots(v, reachWith(null))).toEqual(suggestedSpots(v));
  });

  it('entro 15 minuti nessuna: lo dice e indica la più vicina', () => {
    const r = reachWith(15);
    expect(suggestedSpots(v, r)).toEqual([]);
    const c = closestSpot(v, r);
    expect(c?.spot.id).toBe('porto-cesareo');
    expect(noneInReach(v, r, c!)).toBe(`Nessuna spiaggia dello Ionio entro 15\u00a0min da Lecce. La più vicina è ${c?.spot.name}, a 20\u00a0min.`);
    expect(startLabel(r)).toBe('Da Lecce, entro 15\u00a0min');
  });
});

// --- Tabella vera: tempi plausibili (Google Maps: Lecce-San Cataldo 15 min, Lecce-Leuca 1 h 10 min) ---

describe('tabella dei tempi in auto', () => {
  const places = JSON.parse(readFileSync('data/places.json', 'utf8')) as PlacesFile;
  const r = reachFrom(places, { place: 'lecce', maxMin: null });
  it('Lecce-San Cataldo tra 10 e 25 minuti, Lecce-Leuca tra 55 e 90', () => {
    expect(r?.minutes.get('san-cataldo')).toBeGreaterThanOrEqual(10);
    expect(r?.minutes.get('san-cataldo')).toBeLessThanOrEqual(25);
    expect(r?.minutes.get('leuca')).toBeGreaterThanOrEqual(55);
    expect(r?.minutes.get('leuca')).toBeLessThanOrEqual(90);
  });
  it('ogni località ha un tempo per ogni spiaggia', () => {
    expect(places.places.every((p) => p.minutes.length === places.spotIds.length && p.minutes.every((m) => m !== null))).toBe(true);
  });
});

// --- Tipo di spiaggia (tramontana: vince lo Ionio) ---

describe('sabbia o scogli', () => {
  it('le spiagge miste valgono per tutti e due i filtri', () => {
    expect([bottomOk('sabbia', 'scogli'), bottomOk('scoglio', 'scogli'), bottomOk('misto', 'scogli'), bottomOk('misto', 'sabbia'), bottomOk('scoglio', null)]).toEqual([false, true, true, true, true]);
  });

  it('filtro scogli: solo scogli o miste, sempre dello Ionio', () => {
    const spots = suggestedSpots(v, null, 'scogli');
    expect(spots.length).toBeGreaterThan(0);
    expect(spots.every((d) => d.spot.side === 'ionio' && d.spot.bottom !== 'sabbia')).toBe(true);
  });

  it('filtro sabbia: niente scogli', () => {
    expect(suggestedSpots(v, null, 'sabbia').every((d) => d.spot.bottom !== 'scoglio')).toBe(true);
  });

  it('filtro e tempo insieme: la più vicina tra quelle con gli scogli', () => {
    const r: Reach = { place: lecce, maxMin: 15, minutes: new Map(file.spots.map((s) => [s.id, s.id === 'porto-selvaggio' ? 20 : 90])) };
    expect(suggestedSpots(v, r, 'scogli')).toEqual([]);
    const c = closestSpot(v, r, 'scogli');
    expect(c?.spot.id).toBe('porto-selvaggio');
    expect(noneInReach(v, r, c!, 'it', 'scogli')).toBe(`Nessuna spiaggia con gli scogli dello Ionio entro 15\u00a0min da Lecce. La più vicina è Porto Selvaggio, a 20\u00a0min.`);
    expect(noneInReach(v, r, c!, 'en', 'scogli')).toBe(`No rocky Ionian beach within 15\u00a0min of Lecce. The closest is Porto Selvaggio, 20\u00a0min away.`);
  });
});
