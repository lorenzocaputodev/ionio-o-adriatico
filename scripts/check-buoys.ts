import { writeFileSync } from 'node:fs';
import { MARINE_URL } from '../src/data/openmeteo.ts';
import { fetchBuoyMonth, findBuoy } from '../src/data/ron.ts';
import { accuracy, hourlyMeans, pairUp, scaled, scaleFit, type Accuracy } from '../src/engine/accuracy.ts';

// --- Onde previste da Open-Meteo contro onde misurate dalle boe ISPRA ---

const BUOYS = ['Monopoli', 'Crotone'];
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const FROM = arg('--from') ?? '2022-01';

async function forecastAt(lat: number, lon: number, start: string, end: string): Promise<Map<string, number>> {
  const url = `${MARINE_URL}?latitude=${lat}&longitude=${lon}&hourly=wave_height&start_date=${start}&end_date=${end}&timezone=GMT`;
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  const j = (await res.json()) as { hourly?: { time: string[]; wave_height: (number | null)[] } };
  const out = new Map<string, number>();
  j.hourly?.time.forEach((t, i) => {
    const v = j.hourly?.wave_height[i];
    if (typeof v === 'number') out.set(t.slice(0, 13), v);
  });
  return out;
}

const lastDay = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

const report: Record<string, Accuracy & { scale: { k: number; test2023: { before: Accuracy; after: Accuracy } }; lat: number; lon: number; months: string[]; missing: string[] }> = {};
for (const name of BUOYS) {
  const buoy = await findBuoy(name, FROM);
  if (!buoy || !buoy.months.length) {
    console.log(`${name}: nessun dato dal ${FROM}`);
    continue;
  }
  const rows: { time: string; hs: number }[] = [];
  const missing: string[] = [];
  for (const m of buoy.months) {
    const got = await fetchBuoyMonth(m.url);
    if (got?.length) rows.push(...got);
    else missing.push(m.month);
  }
  const first = buoy.months[0]?.month as string;
  const last = buoy.months[buoy.months.length - 1]?.month as string;
  const forecast = await forecastAt(buoy.lat, buoy.lon, `${first}-01`, lastDay(last));
  const pairs = pairUp(hourlyMeans(rows), forecast);
  const acc = accuracy(pairs);
  const train = pairs.filter((p) => p.time < '2023-01');
  const test = pairs.filter((p) => p.time >= '2023-01');
  const k = scaleFit(train);
  const before = accuracy(test);
  const after = accuracy(scaled(test, k));
  report[name] = { ...acc, scale: { k, test2023: { before, after } }, lat: buoy.lat, lon: buoy.lon, months: buoy.months.map((m) => m.month).filter((m) => !missing.includes(m)), missing };
  console.log(`\n${name} (${buoy.lat}, ${buoy.lon}): ${acc.n} ore confrontate, mesi mancanti: ${missing.join(' ') || 'nessuno'}`);
  console.log(`  scarto medio ${acc.biasM} m (positivo = previsione più alta), errore medio ${acc.maeM} m, RMSE ${acc.rmseM} m, stessa classe di mare ${acc.sameClassPct}%`);
  console.log(`  correzione k = ${k} (stimata sul 2022, provata sul 2023): errore ${before.maeM} → ${after.maeM} m, stessa classe ${before.sameClassPct}% → ${after.sameClassPct}%, scarto con mare agitato ${before.byClass.agitato?.biasM ?? '-'} → ${after.byClass.agitato?.biasM ?? '-'} m, molto mosso ${before.byClass['molto mosso']?.biasM ?? '-'} → ${after.byClass['molto mosso']?.biasM ?? '-'} m`);
  for (const [c, s] of Object.entries(acc.byClass)) console.log(`  misurato ${c.padEnd(11)} ${String(s.n).padStart(6)} ore  scarto ${s.biasM} m  errore ${s.maeM} m`);
}

writeFileSync('data/buoy-check.json', `${JSON.stringify({ generatedAt: new Date().toISOString(), from: FROM, source: 'ISPRA RON (CC BY 4.0) e Open-Meteo Marine (CC BY 4.0)', buoys: report }, null, 1)}\n`);
console.log('\nScritto data/buoy-check.json');
