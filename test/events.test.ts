import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dayVerdict } from '../src/engine/verdict.ts';
import type { HourForecast, SpotsFile } from '../src/types.ts';

// --- Mareggiate vere (dati Open-Meteo registrati con scripts/record-event.ts) ---

const file = JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile;

function load(name: string) {
  const fx = JSON.parse(readFileSync(`test/fixtures/${name}.json`, 'utf8')) as { date: string; spots: Record<string, HourForecast[]> };
  return dayVerdict(file.spots, new Map(Object.entries(fx.spots)), fx.date, 'calm');
}

// Corriere Salentino, 22 gennaio 2026 (fonte: Compartimento marittimo di Gallipoli): vento e onde da sud-est,
// danni a Leuca, Castro e Tricase; porti di Otranto, San Foca, San Cataldo, Gallipoli e Porto Cesareo non colpiti
// in modo rilevante. Ugento escluso: il porto di Torre San Giovanni ha dighe, la spiaggia no.
describe('scirocco del 21 gennaio 2026', () => {
  const v = load('2026-01-21-scirocco');
  const wave = (id: string) => {
    const d = v.ranking.find((x) => x.spot.id === id);
    if (!d) throw new Error(`manca ${id}`);
    return d.localWaveM;
  };

  it('Leuca, Castro e Tricase sono più mossi di ogni località non colpita', () => {
    const hit = ['leuca', 'castro', 'tricase-porto'].map(wave);
    const spared = ['otranto', 'san-foca', 'san-cataldo', 'purita', 'porto-cesareo'].map(wave);
    expect(Math.min(...hit)).toBeGreaterThan(Math.max(...spared));
  });

  it('niente bagno né mare calmo in generale: verdetto «nessuno dei due»', () => {
    expect(v.kind).toBe('nessuno');
  });
});
