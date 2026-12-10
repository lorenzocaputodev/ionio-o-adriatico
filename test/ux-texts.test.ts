import { describe, expect, it } from 'vitest';
import { verdictSentence, waterLine, waterSummary } from '../src/app/view-model.ts';

// --- Giovedì 10 dicembre 2026 ---

const NOW = new Date('2026-12-10T10:00:00Z');
const DEC = '2026-12-10';
const JUL = '2026-07-20';

describe('verdetto chiaro', () => {
  it('mare calmo, i due mari vanno bene: lo dice, non «sono simili»', () => {
    expect(verdictSentence('entrambi', 'calm', 0, 'it', NOW)).toBe('Oggi vanno bene tutti e due i mari.');
    expect(verdictSentence('entrambi', 'calm', 0, 'en', NOW)).toBe('Today both seas are fine.');
  });
});

describe('acqua fuori stagione: una riga sola', () => {
  const old = { date: '2026-07-07', ok: true, place: 'X', km: 0.5 };
  const older = { date: '2026-06-10', ok: true, place: 'X', km: 0.5 };
  const bad = { date: '2026-07-07', ok: false, place: 'X', km: 0.5 };

  it('a dicembre le analisi vecchie e buone non vanno sotto ogni spiaggia', () => {
    expect(waterLine(old, DEC)).toBe(null);
    expect(waterSummary([old, older, undefined], DEC, 'it')).toBe('Acqua nella norma alle ultime analisi ARPA, di luglio. Riprendono in primavera.');
    expect(waterSummary([old], DEC, 'en')).toBe('Water within limits at the last ARPA tests, in July. Testing resumes in spring.');
  });

  it('un’analisi fuori norma resta sulla sua spiaggia, anche vecchia', () => {
    expect(waterLine(bad, DEC)).toEqual({ ok: false, text: 'Acqua fuori norma (ARPA, 7 luglio)' });
    expect(waterSummary([bad], DEC, 'it')).toBe(null);
  });

  it('in stagione l’analisi recente resta sulla spiaggia e non c’è riga riassuntiva', () => {
    const fresh = { date: '2026-07-15', ok: true, place: 'X', km: 0.5 };
    expect(waterLine(fresh, JUL)).toEqual({ ok: true, text: 'Acqua nella norma (ARPA, 15 luglio)' });
    expect(waterSummary([fresh], JUL, 'it')).toBe(null);
  });

  it('in stagione un’analisi vecchia finisce nella riga, senza «riprendono»', () => {
    expect(waterSummary([older], JUL, 'it')).toBe('Acqua nella norma alle ultime analisi ARPA, di giugno.');
  });
});
