import { addDays, arg, readSpots, romeToday } from './cli.ts';
import { explain, tempsLine, warningText } from '../src/app/view-model.ts';
import { fetchForecasts } from '../src/data/openmeteo.ts';
import { dayVerdict, type Verdict } from '../src/engine/verdict.ts';

// --- Date ---

const label = (iso: string) =>
  new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

const start = arg('--date') ?? romeToday();
const days = Number(arg('--days') ?? (arg('--date') ? 1 : 2));
const dates = Array.from({ length: days }, (_, k) => addDays(start, k));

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
  console.log(`    ${explain(v)}${v.note === 'freddo' ? ` ${tempsLine(v)}` : ''}`);
  for (const w of v.warnings) console.log(`    ! ${warningText(w)}`);
}

const spots = readSpots();
const forecasts = await fetchForecasts(spots, { startDate: dates[0] ?? start, endDate: dates[dates.length - 1] ?? start });

for (const date of dates) {
  console.log(`\n${label(date)} (${date}), ore 10-17`);
  const calm = dayVerdict(spots, forecasts, date, 'calm');
  const bath = dayVerdict(spots, forecasts, date, 'bath');
  print(calm, 'Mare più calmo');
  print(bath, 'Bagno');
  const top = calm.ranking
    .slice(0, 6)
    .map((d) => `${d.spot.name} ${d.score}`)
    .join(' · ');
  console.log(`    Mare più calmo a: ${top}`);
}
console.log('\nDati meteo: Open-Meteo.com (CC BY 4.0) · Costa © OpenStreetMap contributors');
