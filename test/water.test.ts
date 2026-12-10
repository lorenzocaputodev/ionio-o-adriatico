import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { algaeText, closedNote, shortDate, waterText } from '../src/app/view-model.ts';
import { fetchArpa, parseAlgae, parseBathing, parseCsv } from '../src/data/arpa.ts';
import { algaeAlert, algaeBySpot, closedForBath, daysBetween, kmBetween, waterBySpot } from '../src/engine/water.ts';
import type { SpotsFile } from '../src/types.ts';

// --- Righe vere dei CSV di ARPA Puglia (luglio e agosto 2026), più la non conforme di Barletta di aprile ---

const BATHING = `data,id_area,denominazione,comune,provincia,Longitude,Latitude,enterococchi_intestinali,limite_enterococchi,escherichia_coli,limite_escherichiacoli,unita_misura,conformita
2026-07-06,"IT016075035014","SAN CATALDO-VICINO AL FARO","Lecce","Lecce",18.305274,40.392788,0,200,0,500,"UFC/100ml","conforme"
2026-07-07,"IT016075057012","MADONNA D'ALTO MARE","Otranto","Lecce",18.488137,40.148909,0,200,0,500,"UFC/100ml","conforme"
2026-04-16,"IT016110002008","SPIAGGIA VERDE","Barletta","Barletta-Andria-Trani",16.337153,41.311519,348,200,89,500,"UFC/100ml","NON conforme"
riga rotta,senza,numeri`;

const ALGAE = `data,id_area,denominazione,comune,provincia,Longitude,Latitude,densita,unita_misura,classe_abbondanza
2026-08-17,"IT0000000016","San Cataldo - vicino al Faro ","Lecce","Lecce",18.3054,40.3934,0,"cellule/litro","assente"
2026-07-21,"IT0000000009","200 metri a sud del Lido Lucciola","Giovinazzo","Bari",16.7332,41.1704,15644,"cellule/litro","abbondante"`;

const spots = (JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile).spots;
const spot = (id: string) => spots.find((s) => s.id === id)!;

describe('CSV di ARPA', () => {
  it('legge virgolette, virgole e apostrofi', () => {
    expect(parseCsv('a,b\n"x, y","l\'acqua"\n')).toEqual([{ a: 'x, y', b: 'l\'acqua' }]);
  });
  it('balneazione: conforme o no, scarta le righe rotte', () => {
    const b = parseBathing(BATHING);
    expect(b.map((p) => [p.name, p.date, p.ok])).toEqual([
      ['SAN CATALDO-VICINO AL FARO', '2026-07-06', true],
      ['MADONNA D\'ALTO MARE', '2026-07-07', true],
      ['SPIAGGIA VERDE', '2026-04-16', false],
    ]);
    expect(b[0]).toMatchObject({ lat: 40.392788, lon: 18.305274 });
  });
  it('alga: abbondante solo dalle classi «abbondante» in su', () => {
    expect(parseAlgae(ALGAE).map((p) => p.abundant)).toEqual([false, true]);
  });
});

describe('analisi più vicina', () => {
  it('distanza: 0,01° di latitudine sono 1,1 km', () => {
    expect(kmBetween(40, 18, 40.01, 18)).toBeCloseTo(1.106, 2);
  });
  it('ogni spiaggia prende il punto entro 2 km, le altre niente', () => {
    const w = waterBySpot(spots, parseBathing(BATHING));
    expect(w['san-cataldo']).toMatchObject({ place: 'SAN CATALDO-VICINO AL FARO', ok: true, date: '2026-07-06' });
    expect(w.otranto?.place).toBe('MADONNA D\'ALTO MARE');
    expect(w.leuca).toBeUndefined();
    const far = { ...parseBathing(BATHING)[0]!, lat: spot('san-cataldo').lat + 0.03, lon: spot('san-cataldo').lon };
    expect(waterBySpot([spot('san-cataldo')], [far])).toEqual({});
  });
  it('alga entro 5 km', () => {
    const a = algaeBySpot(spots, parseAlgae(ALGAE));
    expect(a['san-cataldo']?.abundant).toBe(false);
    expect(a.otranto).toBeUndefined();
  });
});

describe('quando conta', () => {
  const bad = { date: '2026-07-06', ok: false, place: 'X', km: 0.3 };
  it('giorni tra due date', () => {
    expect(daysBetween('2026-07-06', '2026-08-05')).toBe(30);
  });
  it('analisi fuori norma: niente bagno per 30 giorni', () => {
    expect(closedForBath(bad, '2026-07-06')).toBe(true);
    expect(closedForBath(bad, '2026-08-05')).toBe(true);
    expect(closedForBath(bad, '2026-08-06')).toBe(false);
    expect(closedForBath(bad, '2026-07-05')).toBe(false);
    expect(closedForBath({ ...bad, ok: true }, '2026-07-10')).toBe(false);
    expect(closedForBath(undefined, '2026-07-10')).toBe(false);
  });
  it('alga abbondante: avviso per 30 giorni', () => {
    const a = { date: '2026-07-21', abundant: true, place: 'Y', km: 2.4 };
    expect(algaeAlert(a, '2026-08-01')).toBe(true);
    expect(algaeAlert(a, '2026-09-01')).toBe(false);
    expect(algaeAlert({ ...a, abundant: false }, '2026-08-01')).toBe(false);
  });
});

describe('testi', () => {
  it('data breve', () => {
    expect(shortDate('2026-07-06', 'it')).toBe('6 luglio');
    expect(shortDate('2026-07-06', 'en')).toBe('6 July');
  });
  it('acqua nella norma o fuori', () => {
    expect(waterText({ date: '2026-07-06', ok: true, place: 'X', km: 0.3 }, 'it')).toBe('Acqua nella norma (ARPA, 6 luglio)');
    expect(waterText({ date: '2026-07-06', ok: false, place: 'X', km: 0.3 }, 'en')).toBe('Water over limits (ARPA, 6 July)');
  });
  it('alga e spiagge sconsigliate', () => {
    expect(algaeText({ date: '2026-07-21', abundant: true, place: 'Y', km: 2.4 }, 'it')).toBe('Alga tossica abbondante a 2,4\u00a0km (ARPA, 21 luglio): evita di stare a lungo in acqua e sugli scogli bagnati.');
    expect(closedNote(['San Cataldo'], 'it')).toBe('Bagno sconsigliato a San Cataldo: analisi ARPA recente fuori norma.');
    expect(closedNote(['A', 'B', 'C'], 'en')).toBe('Swimming not advised at A, B and C: a recent ARPA water test was over the limits.');
    expect(closedNote([], 'it')).toBe('');
  });
});

describe('ARPA non risponde', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('niente dati, nessun errore', async () => {
    vi.stubGlobal('fetch', async () => new Response('errore', { status: 503 }));
    expect(await fetchArpa()).toBeNull();
  });
  it('risposta buona: punti letti', async () => {
    vi.stubGlobal('fetch', async (url: string) => new Response(url.includes('Alga') ? ALGAE : BATHING));
    expect((await fetchArpa())?.bathing.length).toBe(3);
  });
});
