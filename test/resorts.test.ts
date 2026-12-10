import { describe, expect, it } from 'vitest';
import { resortsText } from '../src/app/view-model.ts';
import { resortsBySpot, uniqueResorts } from '../src/engine/resorts.ts';

// --- Lidi entro 1,5 km: 0,01° di latitudine sono circa 1,106 km ---

const SPOT = { id: 'prova', lat: 40, lon: 18 };

describe('lidi vicini', () => {
  it('1,1 km sì, 2,2 km no', () => {
    expect(resortsBySpot([SPOT], [{ name: 'Lido A', lat: 40.01, lon: 18 }, { name: 'Lido B', lat: 40.02, lon: 18 }])).toEqual({ prova: 1 });
  });

  it('lo stesso lido segnato due volte («Lido Azzurro» e «Azzurro» a 55 m) conta una volta', () => {
    expect(uniqueResorts([{ name: 'Lido Azzurro', lat: 40, lon: 18 }, { name: 'Azzurro', lat: 40.0005, lon: 18 }])).toHaveLength(1);
  });

  it('due lidi senza nome vicini restano due', () => {
    expect(uniqueResorts([{ name: null, lat: 40, lon: 18 }, { name: null, lat: 40.0005, lon: 18 }])).toHaveLength(2);
  });

  it('nessun lido: la spiaggia non compare', () => {
    expect(resortsBySpot([SPOT], [{ name: 'Lontano', lat: 40.5, lon: 18 }])).toEqual({});
  });
});

describe('frase dei lidi', () => {
  it('singolare, plurale, inglese, niente se zero', () => {
    expect(resortsText(1)).toBe('1\u00a0lido vicino');
    expect(resortsText(6)).toBe('6\u00a0lidi vicini');
    expect(resortsText(6, 'en')).toBe('6\u00a0beach clubs nearby');
    expect(resortsText(1, 'en')).toBe('1\u00a0beach club nearby');
    expect(resortsText(undefined)).toBeNull();
    expect(resortsText(0)).toBeNull();
  });
});
