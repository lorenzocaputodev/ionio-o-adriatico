import { readFileSync } from 'node:fs';
import { warningText } from '../src/app/view-model.ts';
import { fetchForecasts } from '../src/data/openmeteo.ts';
import { dayVerdict, type Verdict } from '../src/engine/verdict.ts';
import type { SpotsFile } from '../src/types.ts';

// --- Date ---

const romeDate = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(d);
const label = (iso: string) =>
  new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const today = romeDate(new Date());
const start = arg('--date') ?? today;
const days = Number(arg('--days') ?? (arg('--date') ? 1 : 2));
const dates = Array.from({ length: days }, (_, k) => romeDate(new Date(Date.parse(`${start}T12:00:00Z`) + k * 86_400_000)));

// --- Stampa ---

const KIND: Record<Verdict['kind'], string> = {
  adriatico: 'ADRIATICO',
  ionio: 'IONIO',
  entrambi: 'TUTTI E DUE',
  nessuno: 'NESSUNO DEI DUE',
};

function print(v: Verdict, title: string) {
  const kind = v.kind === 'nessuno' && v.activity === 'bath' ? 'NIENTE BAGNO' : KIND[v.kind];
  console.log(`  ${title}: ${kind}   (Adriatico ${v.sides.adriatico.score}, Ionio ${v.sides.ionio.score}; affidabilità ${v.confidence})`);
  console.log(`    ${v.reason}`);
  for (const w of v.warnings) console.log(`    ! ${warningText(w)}`);
}

const file = JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile;
const forecasts = await fetchForecasts(file.spots, { startDate: dates[0] ?? start, endDate: dates[dates.length - 1] ?? start });

for (const date of dates) {
  console.log(`\n${label(date)} (${date}), ore 10-17`);
  const calm = dayVerdict(file.spots, forecasts, date, 'calm');
  const bath = dayVerdict(file.spots, forecasts, date, 'bath');
  print(calm, 'Mare più calmo');
  print(bath, 'Bagno');
  const top = calm.ranking
    .slice(0, 6)
    .map((d) => `${d.spot.name} ${d.score}`)
    .join(' · ');
  console.log(`    Mare più calmo a: ${top}`);
}
console.log('\nDati meteo: Open-Meteo.com (CC BY 4.0) · Costa © OpenStreetMap contributors');
