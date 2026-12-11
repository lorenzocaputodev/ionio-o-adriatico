import { mkdirSync, writeFileSync } from 'node:fs';
import { arg, readSpots } from './cli.ts';
import { fetchForecasts } from '../src/data/openmeteo.ts';
import { PARAMS } from '../src/engine/params.ts';
import type { HourForecast } from '../src/types.ts';

// --- Registra una giornata passata come dato di prova fisso. Uso: node scripts/record-event.ts --date 2026-01-21 --name scirocco --source "URL dell'articolo" ---

const date = arg('--date');
const name = arg('--name');
if (!date || !name) throw new Error('Servono --date AAAA-MM-GG e --name');

const forecasts = await fetchForecasts(readSpots(), { startDate: date, endDate: date }, { historical: true });
const { fromHour, maxToHour: toHour } = PARAMS.dayWindow;
const spots: Record<string, HourForecast[]> = {};
for (const [id, hours] of forecasts) {
  spots[id] = hours.filter((h) => {
    const hour = Number(h.time.slice(11, 13));
    return hour >= fromHour && hour <= toHour;
  });
}
mkdirSync('test/fixtures', { recursive: true });
const out = `test/fixtures/${date}-${name}.json`;
writeFileSync(
  out,
  `${JSON.stringify({ date, source: arg('--source') ?? '', recordedAt: new Date().toISOString(), data: 'Open-Meteo.com (CC BY 4.0)', spots })}\n`,
);
console.log(`Scritto ${out}`);
