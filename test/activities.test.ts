import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { choiceQuery, explain, headline, readChoice, tempsLine, spotLine, verdictSentence } from '../src/app/view-model.ts';
import { beaufort, scoreHour } from '../src/engine/score.ts';
import { oktas, romeHour, seesSun, skyHours, skyWord, sunEvents } from '../src/engine/sun.ts';
import { activitySide, dayVerdict, seaState } from '../src/engine/verdict.ts';
import type { HourForecast, SkyHour, SpotsFile } from '../src/types.ts';

// --- Alba e tramonto: orari attesi da Open-Meteo (API daily sunrise/sunset, stessi punti) ---

const MIN = 60_000;

describe('alba e tramonto', () => {
  it('21 giugno 2026 vicino a Lecce: alba 05:17, tramonto 20:21 (ora legale)', () => {
    const e = sunEvents('2026-06-21', 40.386642, 18.12676);
    expect(Math.abs((e?.rise.ms ?? 0) - Date.parse('2026-06-21T03:17:00Z'))).toBeLessThan(2 * MIN);
    expect(Math.abs((e?.set.ms ?? 0) - Date.parse('2026-06-21T18:21:00Z'))).toBeLessThan(2 * MIN);
  });
  it('14 dicembre 2026 vicino a Lecce: alba 07:02, tramonto 16:21', () => {
    const e = sunEvents('2026-12-14', 40.33695, 18.13623);
    expect(Math.abs((e?.rise.ms ?? 0) - Date.parse('2026-12-14T06:02:00Z'))).toBeLessThan(2 * MIN);
    expect(Math.abs((e?.set.ms ?? 0) - Date.parse('2026-12-14T15:21:00Z'))).toBeLessThan(2 * MIN);
  });
  it('al solstizio d’estate a 40° nord il sole sorge circa 30° a nord dell’est', () => {
    const e = sunEvents('2026-06-21', 40.35, 18.17);
    expect(e?.rise.azDeg).toBeGreaterThan(57);
    expect(e?.rise.azDeg).toBeLessThan(61);
    expect(e?.set.azDeg).toBeGreaterThan(299);
    expect(e?.set.azDeg).toBeLessThan(303);
  });
  it('ora intera più vicina nel fuso di Roma, con ora legale e solare', () => {
    expect(romeHour(Date.parse('2026-12-14T15:21:00Z'))).toBe('2026-12-14T16:00');
    expect(romeHour(Date.parse('2026-06-21T18:21:00Z'))).toBe('2026-06-21T20:00');
    expect(romeHour(Date.parse('2026-06-21T03:31:00Z'))).toBe('2026-06-21T06:00');
  });
});

// --- Dove si vede il sole sul mare ---

const file = JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile;
const spot = (id: string) => file.spots.find((s) => s.id === id) ?? file.spots[0]!;

describe('sole sul mare', () => {
  it('a dicembre l’alba si vede da Castro, il tramonto da Porto Selvaggio', () => {
    const c = spot('castro');
    const p = spot('porto-selvaggio');
    expect(seesSun(c, sunEvents('2026-12-14', c.lat, c.lon)!.rise.azDeg)).toBe(true);
    expect(seesSun(p, sunEvents('2026-12-14', p.lat, p.lon)!.set.azDeg)).toBe(true);
  });
  it('d’estate a Pescoluse, costa rivolta a sud, il sole tramonta dietro la terra', () => {
    const s = spot('pescoluse');
    expect(seesSun(s, sunEvents('2026-06-21', s.lat, s.lon)!.set.azDeg)).toBe(false);
  });
});

// --- Cielo ---

const sky = (low: number, mid: number, high = 0, precipMm = 0): SkyHour => ({ time: 'x', cloudPct: [low, mid, high], precipMm });

describe('cielo: classi NWS in ottavi', () => {
  it('ottavi come nel codice WMO 2700: 0 solo senza nuvole, 8 solo a cielo pieno', () => {
    expect([0, 1, 12.5, 50, 99, 100].map(oktas)).toEqual([0, 1, 1, 4, 7, 8]);
  });
  it('0/8 sereno, 1-2/8 quasi sereno, 3-5/8 parzialmente, 6-7/8 molto nuvoloso, 8/8 coperto', () => {
    expect(skyWord(sky(0, 0, 100))).toBe('sereno');
    expect(skyWord(sky(25, 10))).toBe('quasi-sereno');
    expect(skyWord(sky(35, 10))).toBe('parz-nuvoloso');
    expect(skyWord(sky(10, 70))).toBe('molto-nuvoloso');
    expect(skyWord(sky(100, 0))).toBe('coperto');
  });
  it('pioggia da 0,25 mm (0,01 pollici, pioggia misurabile NWS)', () => {
    expect(skyWord(sky(0, 0, 0, 0.2))).toBe('sereno');
    expect(skyWord(sky(0, 0, 0, 0.3))).toBe('pioggia');
  });
});

// --- Giornata di prova: dicembre, vento debole, per tutte le spiagge ---

const DATE = '2026-12-14';
const hours = (patch: (id: string) => Partial<HourForecast> = () => ({})) =>
  new Map<string, HourForecast[]>(
    file.spots.map((s) => [
      s.id,
      Array.from({ length: 8 }, (_, i) => ({
        time: `${DATE}T${String(10 + i).padStart(2, '0')}:00`,
        windKmh: 8,
        gustKmh: 12,
        windFromDeg: 0,
        precipMm: 0,
        weatherCode: 1,
        tempC: 14,
        waveM: 0.2,
        waveFromDeg: 0,
        wavePeriodS: 4,
        seaTempC: 17,
        altWindKmh: null,
        altWindFromDeg: null,
        ...patch(s.id),
      })),
    ]),
  );
const side = (id: string) => spot(id).side;
const firstIonian = file.spots.find((s) => s.side === 'ionio')!.id;

describe('alba e tramonto: verdetto', () => {
  const allDay = (low: (id: string) => number) =>
    new Map<string, HourForecast[]>(
      file.spots.map((s) => [
        s.id,
        Array.from({ length: 24 }, (_, h) => ({ ...hours().get(s.id)![0]!, time: `${DATE}T${String(h).padStart(2, '0')}:00`, cloudPct: [low(s.id), 0, 0] as [number, number, number] })),
      ]),
    );
  const clearAdriatic = skyHours(file.spots, allDay((id) => (activitySide(spot(id), 'sun') === 'ionio' ? 100 : 0)), [DATE]);

  it('tiene solo le ore di alba e tramonto: 07 e 16 il 14 dicembre', () => {
    expect(clearAdriatic.castro?.map((h) => h.time)).toEqual([`${DATE}T07:00`, `${DATE}T16:00`]);
  });

  it('cielo sereno all’alba e coperto al tramonto: vince l’alba sull’Adriatico', () => {
    const v = dayVerdict(file.spots, hours(), DATE, 'sun', new Map(Object.entries(clearAdriatic)));
    expect(v.kind).toBe('adriatico');
    expect(v.sun?.rise?.sky).toBe('sereno');
    expect(v.sun?.set?.sky).toBe('coperto');
    expect(v.hourly).toEqual([]);
    expect(verdictSentence(v.kind, v.activity, 0, 'it', new Date(`${DATE}T09:00:00Z`), v.sun)).toMatch(/^Oggi meglio l’alba sull’Adriatico, alle 0[67]:\d\d\.$/);
    expect(explain(v, 'en')).toBe('Sunrise over the Adriatic: clear sky. Sunset over the Ionian: overcast.');
    expect(v.ranking.every((d) => d.side === 'adriatico' || d.side === 'ionio')).toBe(true);
    expect(spotLine(v.sides.adriatico.best[0]!, 'it', 'sun')).toBe('alba, cielo sereno');
  });

  it('stessa classe: tutti e due; tutti e due coperti: il sole non si vede; molto nuvoloso batte coperto', () => {
    const at = (adr: number, ion: number) =>
      dayVerdict(file.spots, hours(), DATE, 'sun', new Map(Object.entries(skyHours(file.spots, allDay((id) => (activitySide(spot(id), 'sun') === 'ionio' ? ion : adr)), [DATE]))));
    const same = at(40, 60);
    expect(same.kind).toBe('entrambi');
    expect(verdictSentence(same.kind, same.activity, 0, 'it', new Date(`${DATE}T05:00:00Z`), same.sun)).toBe('Oggi stesso cielo all’alba e al tramonto.');
    expect(explain(same, 'it')).toBe('Alba sull’Adriatico: parzialmente nuvoloso. Tramonto sullo Ionio: parzialmente nuvoloso.');
    expect(at(100, 100).kind).toBe('nessuno');
    expect(at(100, 90).kind).toBe('ionio');
  });

  it('oggi alle 10 l’alba è passata: conta solo il tramonto', () => {
    const at10 = Date.parse(`${DATE}T09:00:00Z`);
    const v = dayVerdict(file.spots, hours(), DATE, 'sun', new Map(Object.entries(clearAdriatic)), at10);
    expect(v.sun?.rise?.past).toBe(true);
    expect(v.sun?.set?.past).toBe(false);
    expect(v.kind).toBe('nessuno');
    expect(spotLine(v.sides.adriatico.best[0]!, 'it', 'sun')).toBe('alba già passata');
    expect(verdictSentence(v.kind, v.activity, 0, 'it', new Date(at10), v.sun)).toBe('Oggi nuvole al tramonto.');
    expect(explain(v, 'it')).toBe('Alba già passata. Tramonto sullo Ionio: cielo coperto.');
    const clearIonian = skyHours(file.spots, allDay((id) => (activitySide(spot(id), 'sun') === 'ionio' ? 0 : 100)), [DATE]);
    expect(dayVerdict(file.spots, hours(), DATE, 'sun', new Map(Object.entries(clearIonian)), at10).kind).toBe('ionio');
  });

  it('dopo il tramonto rimanda a domani', () => {
    const at18 = Date.parse(`${DATE}T17:00:00Z`);
    const v = dayVerdict(file.spots, hours(), DATE, 'sun', new Map(Object.entries(clearAdriatic)), at18);
    expect(verdictSentence(v.kind, v.activity, 0, 'it', new Date(at18), v.sun)).toBe('Oggi alba e tramonto sono già passati: guarda domani.');
    expect(verdictSentence(v.kind, v.activity, 0, 'en', new Date(at18), v.sun)).toBe('Today sunrise and sunset are over: look at tomorrow.');
  });

  it('senza dati sul cielo non dà un verdetto', () => {
    expect(() => dayVerdict(file.spots, hours(), DATE, 'sun', null)).toThrow();
  });
});

// --- Mareggiata, passeggiata, grotte ---

describe('mareggiata da guardare', () => {
  it('onde grandi da nord-est sull’Adriatico: si guardano lì, sempre da lontano', () => {
    const v = dayVerdict(file.spots, hours((id) => (side(id) === 'ionio' ? {} : { waveM: 2.5, waveFromDeg: 60 })), DATE, 'waves');
    expect(v.kind).toBe('adriatico');
    expect(v.warnings[0]).toEqual({ kind: 'da-lontano' });
    expect(verdictSentence(v.kind, v.activity, 0, 'it', new Date(`${DATE}T09:00:00Z`))).toBe('Oggi le onde più grandi sono sull’Adriatico.');
  });
  it('mare calmo ovunque: niente mareggiata, e in cima il mare più mosso', () => {
    const v = dayVerdict(file.spots, hours(), DATE, 'waves');
    expect(v.kind).toBe('nessuno');
    expect(v.warnings.some((w) => w.kind === 'da-lontano')).toBe(false);
    const waves = v.ranking.map((d) => d.localWaveM);
    expect(waves).toEqual([...waves].sort((a, b) => b - a));
  });
  it('sotto 0,5 m (WMO 3700 «smooth, wavelets», Douglas poco mosso): niente onde da vedere', () => {
    const v = dayVerdict(file.spots, hours(() => ({ waveM: 0.35, waveFromDeg: 90 })), DATE, 'waves');
    expect(Math.max(v.sides.adriatico.typicalWaveM, v.sides.ionio.typicalWaveM)).toBeLessThan(0.5);
    expect(v.kind).toBe('nessuno');
  });
  it('da 0,5 m (WMO «slight», Douglas mosso) le onde ci sono: lato più mosso', () => {
    const v = dayVerdict(file.spots, hours((id) => (side(id) === 'ionio' ? {} : { waveM: 0.8, waveFromDeg: 60 })), DATE, 'waves');
    expect(seaState(v.sides.adriatico.typicalWaveM)).toBe('mosso');
    expect(v.kind).toBe('adriatico');
  });
  it('stessa classe sui due mari: onde simili', () => {
    expect(verdictSentence('entrambi', 'waves', 0, 'it', new Date(`${DATE}T09:00:00Z`))).toBe('Oggi onde simili su tutti e due i mari.');
    expect(verdictSentence('entrambi', 'waves', 0, 'en', new Date(`${DATE}T09:00:00Z`))).toBe('Today the waves are similar on both seas.');
  });
});

describe('passeggiata', () => {
  it('vento forte sullo Ionio e debole sull’Adriatico: meglio l’Adriatico', () => {
    const v = dayVerdict(file.spots, hours((id) => (side(id) === 'ionio' ? { windKmh: 45, gustKmh: 60 } : {})), DATE, 'walk');
    expect(v.kind).toBe('adriatico');
    expect(spotLine(v.sides.adriatico.best[0]!, 'it', 'walk')).toBe('vento 8\u00a0km/h');
    expect(spotLine(v.sides.adriatico.best[0]!, 'en', 'walk')).toBe('wind 8\u00a0km/h');
  });
  it('a parità di voto prima i posti con meno vento', () => {
    const v = dayVerdict(file.spots, hours((id) => ({ windKmh: 3 + (id.length % 9) })), DATE, 'walk');
    const winds = v.ranking.map((d) => d.windKmh);
    expect(winds).toEqual([...winds].sort((a, b) => a - b));
  });
  it('un po’ di pioggia in una giornata buona non porta l’avviso «pioggia»', () => {
    const v = dayVerdict(file.spots, hours(() => ({ precipMm: 0.6 })), DATE, 'walk');
    expect(v.kind).not.toBe('nessuno');
    expect(v.note).toBeNull();
  });
  it('pioggia ovunque: si passeggia, con la nota', () => {
    const v = dayVerdict(file.spots, hours(() => ({ precipMm: 3 })), DATE, 'walk');
    expect(v.kind).toBe('entrambi');
    expect(explain(v)).toMatch(/^Pioggia prevista\./);
  });
});

// --- Passeggiata: scala Beaufort a terra (Royal Meteorological Society) e pioggia (AMS) ---

describe('passeggiata: forza Beaufort', () => {
  it('limiti delle forze in km/h', () => {
    expect([0.9, 1, 19.9, 20, 38.9, 39, 49.9, 50, 62, 118].map(beaufort)).toEqual([0, 1, 3, 4, 5, 6, 6, 7, 8, 12]);
  });
  const walk = (windKmh: number) => dayVerdict(file.spots, hours(() => ({ windKmh, gustKmh: windKmh })), DATE, 'walk').kind;
  it('forza 6 (ombrelli difficili) su tutti e due: si passeggia', () => expect(walk(49)).toBe('entrambi'));
  it('forza 7, «inconvenience felt when walking against the wind»: brutta giornata', () => expect(walk(50)).toBe('nessuno'));
  it('fino a forza 5 il vento non ha effetti sulle persone: 15 e 30 km/h valgono uguale', () => {
    const v = dayVerdict(file.spots, hours((id) => ({ windKmh: side(id) === 'ionio' ? 30 : 15, gustKmh: 30 })), DATE, 'walk');
    expect(v.kind).toBe('entrambi');
  });
  it('forza 6 contro forza 3: vince il mare con meno vento', () => {
    const v = dayVerdict(file.spots, hours((id) => ({ windKmh: side(id) === 'ionio' ? 42 : 15, gustKmh: 42 })), DATE, 'walk');
    expect(v.kind).toBe('adriatico');
  });
});

// --- Pioggia comune: classi AMS (debole fino a 2,5 mm/h, forte da 7,6) ---

describe('pioggia: classi di intensità', () => {
  const summer = (precipMm: number, windKmh = 8) => ({ ...hours().get('castro')![0]!, tempC: 28, seaTempC: 26, windKmh, gustKmh: windKmh, precipMm });
  it('bagno: la pioggia non cambia il mare consigliato, dà solo la nota da 2,5 mm/h', () => {
    const day = (precipMm: number) => dayVerdict(file.spots, hours(() => ({ tempC: 28, seaTempC: 26, precipMm })), DATE, 'bath');
    expect(day(0).kind).not.toBe('nessuno');
    expect(day(8).kind).toBe(day(0).kind);
    expect(day(1).note).toBeNull();
    expect(day(3).note).toBe('pioggia');
  });
  it('kite: le fonti non dicono nulla sulla pioggia, conta solo il vento', () => {
    expect(scoreHour(spot('alimini'), { ...summer(3, 37), windFromDeg: 178 }).kite).toBe(2);
  });
  it('«Pioggia prevista.» solo da pioggia moderata (2,5 mm/h) in su', () => {
    const windy = (precipMm: number) => dayVerdict(file.spots, hours(() => ({ windKmh: 55, gustKmh: 55, precipMm })), DATE, 'walk');
    expect(windy(1).kind).toBe('nessuno');
    expect(windy(1).note).toBeNull();
    expect(windy(3).note).toBe('pioggia');
  });
});

// --- Bagno: aria (Rutty 2009) e acqua (Morgan et al. 2000; Leatherman 1997) come soglie nette ---

describe('bagno: aria e acqua', () => {
  const bath = (tempC: number, seaTempC: number) => dayVerdict(file.spots, hours(() => ({ waveM: 0, tempC, seaTempC })), DATE, 'bath');
  it('aria da 22 °C e acqua da 18 °C: si fa il bagno', () => expect(bath(22, 18).kind).toBe('entrambi'));
  it('aria sotto 22 °C, «unacceptably cool»: niente bagno, troppo freddo', () => {
    expect(bath(21.5, 25).kind).toBe('nessuno');
    expect(bath(21.5, 25).note).toBe('freddo');
  });
  it('acqua sotto 18 °C, «too cold»: niente bagno', () => expect(bath(28, 17.5).kind).toBe('nessuno'));
  it('il caldo non ferma il bagno', () => expect(bath(38, 27).kind).toBe('entrambi'));
});

// --- Mare piatto, bagno e grotte: classi Douglas dell'onda a riva; mare piatto fino a Beaufort 3 ---

describe('mare calmo: classi Douglas e vento', () => {
  const day = (activity: 'calm' | 'bath' | 'caves', patch: (id: string) => Partial<HourForecast>) =>
    dayVerdict(file.spots, hours((id) => ({ tempC: 28, seaTempC: 26, ...patch(id) })), DATE, activity);
  it('stessa classe sui due mari: tutti e due, anche se le onde differiscono di poco', () => {
    const v = day('calm', (id) => ({ waveM: side(id) === 'adriatico' ? 0.05 : 0 }));
    expect(v.kind).toBe('entrambi');
    expect(v.hourly.every((h) => h.kind === 'entrambi')).toBe(true);
  });
  it('piatto e poco mosso valgono uguale (le boe: il modello non vede 0,1 m) → tutti e due', () => {
    const v = day('bath', (id) => ({ waveM: side(id) === 'ionio' ? 0.5 : 0, waveFromDeg: 250 }));
    expect([seaState(v.sides.adriatico.typicalWaveM), seaState(v.sides.ionio.typicalWaveM)]).toEqual(['piatto', 'poco mosso']);
    expect(v.kind).toBe('entrambi');
    expect(v.ranking[0]!.localWaveM).toBeLessThanOrEqual(v.ranking[v.ranking.length - 1]!.localWaveM);
  });
  it('vento forte e mare calmo: il motivo dice che il vento esclude solo SUP e canoa', () => {
    const v = day('calm', () => ({ waveM: 0, windKmh: 25, gustKmh: 25 }));
    expect(v.kind).toBe('nessuno');
    expect(explain(v, 'it')).toMatch(/ Vento da 20\u00a0km\/h in su: niente SUP e canoa; per snorkeling e bambini il mare è calmo\.$/);
    expect(explain(v, 'en')).toMatch(/ no SUP or canoeing; for snorkelling and children, the sea is calm\.$/);
  });
  it('mare piatto senza mare buono: il titolo dice la causa su ogni mare', () => {
    const now = new Date(`${DATE}T08:00:00Z`);
    const wind = day('calm', () => ({ waveM: 0, windKmh: 25, gustKmh: 25 }));
    expect(headline(wind, 0, 'it', now)).toBe('Oggi vento forte su tutti e due i mari.');
    const mixed = day('calm', (id) => ({ waveM: side(id) === 'adriatico' ? 3 : 0, windKmh: side(id) === 'ionio' ? 25 : 5, gustKmh: 25, windFromDeg: 270 }));
    expect([seaState(mixed.sides.adriatico.typicalWaveM) !== 'piatto', mixed.sides.ionio.typicalWindKmh >= 20]).toEqual([true, true]);
    expect(headline(mixed, 0, 'it', now)).toBe('Oggi vento forte sullo Ionio e mare mosso sull’Adriatico.');
    expect(headline(mixed, 0, 'en', now)).toBe('Today strong wind on the Ionian and rough sea on the Adriatic.');
  });
  it('vento forte solo da una parte: il mare piatto sceglie l’altra e non scrive «niente SUP»', () => {
    const v = day('calm', (id) => ({ waveM: 0, windKmh: side(id) === 'adriatico' ? 25 : 8, gustKmh: 25 }));
    expect(v.kind).toBe('ionio');
    expect(explain(v, 'it')).not.toContain('SUP');
  });
  it('codice meteo mancante: niente cielo inventato nella riga delle temperature', () => {
    const v = day('bath', () => ({ weatherCode: null, tempC: 28, seaTempC: 26 }));
    expect(v.temps.sky).toBeNull();
    expect(tempsLine(v, 'it')).toBe('Aria 28°, acqua 26°.');
  });
  it('onde mancanti su un mare: niente verdetto sul mare invece di «mare calmo» inventato', () => {
    expect(() => day('calm', (id) => ({ waveM: side(id) === 'ionio' ? null : 0.3 }))).toThrow('Onde mancanti');
    const v = day('calm', (id) => ({ waveM: id === firstIonian ? null : 0.3 }));
    expect(v.ranking.some((d) => d.spot.id === firstIonian)).toBe(false);
    expect(dayVerdict(file.spots, hours((id) => ({ waveM: side(id) === 'ionio' ? null : 0.3 })), DATE, 'walk').kind).toBeDefined();
  });
  it('classe diversa: vince il mare più calmo', () => {
    const v = day('bath', (id) => ({ waveM: side(id) === 'adriatico' ? 2 : 0, waveFromDeg: 90 }));
    expect(seaState(v.sides.adriatico.typicalWaveM)).not.toBe('piatto');
    expect(v.kind).toBe('ionio');
  });
  it('da «mosso» (0,5 m) su tutti e due i mari: nessuno', () => {
    const v = day('caves', () => ({ waveM: 30, waveFromDeg: 90 }));
    expect(seaState(Math.min(v.sides.adriatico.typicalWaveM, v.sides.ionio.typicalWaveM))).not.toMatch(/piatto|poco mosso/);
    expect(v.kind).toBe('nessuno');
  });
  it('vento da 20 km/h (Beaufort 4): niente SUP e canoa; il bagno non cambia', () => {
    const wind = (windKmh: number, a: 'calm' | 'bath') => day(a, () => ({ waveM: 0, windKmh, gustKmh: windKmh })).kind;
    expect(wind(19, 'calm')).toBe('entrambi');
    expect(wind(20, 'calm')).toBe('nessuno');
    expect(wind(20, 'bath')).toBe('entrambi');
  });
});

describe('surf: mare piatto', () => {
  it('onde ovunque: il motivo dice ogni quanto arrivano e di che classe sono', () => {
    const v = dayVerdict(file.spots, hours(() => ({ waveM: 1, wavePeriodS: 3 })), DATE, 'surf');
    expect(v.kind).not.toBe('nessuno');
    expect(explain(v)).toMatch(/ Un’onda ogni 3\u00a0secondi: onda corta, da vento vicino\.$/);
    expect(explain(v, 'en')).toMatch(/ One wave every 3\u00a0seconds: short wind swell\.$/);
  });
  it('mare piatto: niente misura dell’onda', () => {
    const v = dayVerdict(file.spots, hours(() => ({ waveM: 0 })), DATE, 'surf');
    expect(explain(v)).not.toMatch(/Onde di/);
  });
});

describe('grotte in barca', () => {
  it('solo i porti da cui partono le gite (offerte verificate il 2026-12-13); Leuca va col levante, Torre Vado col ponente', () => {
    const v = dayVerdict(file.spots, hours(), DATE, 'caves');
    expect(v.ranking.map((d) => d.spot.id).sort()).toEqual(['castro', 'leuca', 'marina-di-andrano', 'otranto', 'torre-vado']);
    expect(v.ranking.find((d) => d.spot.id === 'leuca')?.side).toBe('adriatico');
    expect(v.ranking.find((d) => d.spot.id === 'torre-vado')?.side).toBe('ionio');
    expect(explain(v)).toMatch(/Il percorso lo decide lo skipper in base al mare\.$/);
  });
  it('mare calmo ma temporale tutto il giorno (codice WMO 95): niente gita e nota sui temporali', () => {
    const v = dayVerdict(file.spots, hours(() => ({ weatherCode: 95 })), DATE, 'caves');
    expect(v.kind).toBe('nessuno');
    expect(v.note).toBe('temporali');
    expect(v.warnings.map((w) => w.kind)).toContain('temporale');
  });
});

// --- Indirizzo ---

describe('attività nell’indirizzo', () => {
  const now = new Date(`${DATE}T09:00:00Z`);
  it('legge e scrive le nuove attività', () => {
    expect(readChoice('?attivita=alba-tramonto', now).activity).toBe('sun');
    expect(readChoice('?attivita=grotte', now).activity).toBe('caves');
    expect(readChoice('?attivita=boh', now).activity).toBe('calm');
    expect(choiceQuery(0, 'walk')).toBe('?giorno=oggi&attivita=passeggiata');
    expect(choiceQuery(1, 'waves')).toBe('?giorno=domani&attivita=mareggiata');
  });
});
