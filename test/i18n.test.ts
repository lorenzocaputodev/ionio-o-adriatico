import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { num1, UI, windName, windText } from '../src/app/i18n.ts';
import { readLang } from '../src/app/lang.ts';
import { geoErrorText, noneInReach, type Reach } from '../src/app/start.ts';
import { choiceQuery, explain, shownWarnings, spotLine, updatedLabel, verdictSentence, warningText } from '../src/app/view-model.ts';
import { dayVerdict } from '../src/engine/verdict.ts';
import type { HourForecast, SpotsFile } from '../src/types.ts';

// --- Scelta della lingua ---

describe('lingua', () => {
  it('l’indirizzo vince su tutto', () => {
    expect(readLang('?lingua=en', 'it', ['it-IT'])).toEqual({ lang: 'en', explicit: true });
  });
  it('poi la scelta salvata', () => {
    expect(readLang('', 'it', ['en-US'])).toEqual({ lang: 'it', explicit: true });
  });
  it('poi la lingua del telefono: italiano solo se è italiano', () => {
    expect(readLang('', null, ['it-IT', 'en'])).toEqual({ lang: 'it', explicit: false });
    expect(readLang('', null, ['de-DE'])).toEqual({ lang: 'en', explicit: false });
    expect(readLang('?lingua=fr', 'xx', [])).toEqual({ lang: 'it', explicit: false });
  });
  it('la scelta finisce nell’indirizzo solo se fatta a mano', () => {
    expect(choiceQuery(1, 'bath', 'en')).toBe('?giorno=domani&attivita=bagno&lingua=en');
    expect(choiceQuery(0, 'calm')).toBe('?giorno=oggi&attivita=mare-calmo');
  });
  it('i testi fissi hanno le stesse voci nelle due lingue', () => {
    expect(Object.keys(UI.en).sort()).toEqual(Object.keys(UI.it).sort());
  });
});

// --- Numeri e venti ---

describe('numeri e venti in inglese', () => {
  it('virgola in italiano, punto in inglese', () => {
    expect(num1(0.3, 'it')).toBe('0,3');
    expect(num1(0.3, 'en')).toBe('0.3');
  });
  it('nome locale del vento con la direzione', () => {
    expect(windName('tramontana', 'en')).toBe('tramontana (north wind)');
    expect(windName('scirocco', 'en')).toBe('scirocco (south-east wind)');
    expect(windName('scirocco', 'it')).toBe('scirocco');
  });
  it('il vento da sud si chiama scirocco, come lo chiamano in Salento', () => {
    expect(windName('ostro', 'it')).toBe('scirocco');
    expect(windName('ostro', 'en')).toBe('scirocco (south wind)');
    expect(windText({ name: 'ostro', fromDeg: 180, kmh: 19 }, 'it')).toBe('Scirocco a 19\u00a0km/h');
  });
});

// --- Frasi: tramontana a 35 km/h, vince lo Ionio (stesso caso di start.test.ts) ---

const file = JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile;
const DATE = '2026-07-15';
const day = (patch: Partial<HourForecast> = {}) =>
  new Map<string, HourForecast[]>(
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
        ...patch,
      })),
    ]),
  );
const v = dayVerdict(file.spots, day(), DATE, 'bath');

describe('frasi in inglese', () => {
  it('verdetto', () => {
    expect(v.kind).toBe('ionio');
    expect(verdictSentence(v.kind, 'bath', 0, 'en')).toBe('Today, go to the Ionian.');
    expect(verdictSentence('nessuno', 'bath', 1, 'en')).toBe('Tomorrow, no swimming.');
  });
  it('motivo: vento da terra sullo Ionio', () => {
    expect(explain(v, 'en')).toBe('Tramontana (north wind) at 35\u00a0km/h: on the Ionian it blows from the land.');
  });
  it('spiaggia', () => {
    const d = { ...v.ranking[0]!, localWaveM: 0.3 };
    expect(spotLine(d, 'en')).toBe('slightly choppy sea, 0.3\u00a0m waves');
  });
  it('aggiornamento', () => {
    expect(updatedLabel('2026-07-15T08:05:00Z', new Date('2026-07-15T12:00:00Z'), 'en')).toBe('Updated at 10:05.');
  });
  it('posizione bloccata', () => {
    expect(geoErrorText(1, 'en')).toMatch(/^Location is blocked for this site/);
  });
  it('nessuna spiaggia entro il tempo scelto', () => {
    const top = v.ranking.find((d) => d.spot.side === 'ionio')!;
    const r: Reach = { place: { id: 'lecce', name: 'Lecce', lat: 40.35, lon: 18.17, minutes: [] }, maxMin: 15, minutes: new Map([[top.spot.id, 40]]) };
    expect(noneInReach(v, r, top, 'en')).toBe(`No Ionian beach within 15\u00a0min of Lecce. The closest is ${top.spot.name}, 40\u00a0min away.`);
  });
});

// --- Avvisi in inglese ---

describe('avvisi in inglese', () => {
  it('mareggiata di domani sull’Adriatico', () => {
    const calm = dayVerdict(file.spots, day({ windKmh: 5, gustKmh: 8, waveM: 0.2 }), DATE, 'bath');
    const storm = dayVerdict(file.spots, new Map([...day({ windKmh: 5, gustKmh: 8, waveM: 0.2 })].map(([id, hs]) => [id, file.spots.find((s) => s.id === id)?.side === 'adriatico' ? hs.map((h) => ({ ...h, waveM: 3, waveFromDeg: 45 })) : hs])), DATE, 'bath');
    const w = shownWarnings(calm, storm).find((x) => x.kind === 'mareggiata');
    expect(w && warningText(w, 'en')).toBe('Heavy seas tomorrow on the Adriatic, with 3.7\u00a0m waves offshore. Keep away from rocks and piers.');
    expect(w && warningText(w, 'it')).toBe('Domani mareggiata sull’Adriatico, onde al largo di 3,7\u00a0m: stai lontano da scogli e moli.');
  });
  it('temporale', () => {
    expect(warningText({ kind: 'temporale', hours: [14, 15, 16] }, 'en')).toBe('Thunderstorms possible between 14:00 and 16:00. At the first thunder, get out of the water and leave the beach.');
  });
});
