import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fetchPastRuns } from '../src/data/openmeteo.ts';
import { agreement, agreementTable, errorStats, type ErrorStats, type Pair, type VerdictPair } from '../src/engine/accuracy.ts';
import { PARAMS } from '../src/engine/params.ts';
import { seaWaveM } from '../src/engine/score.ts';
import { activitySide, dayVerdict, type Activity } from '../src/engine/verdict.ts';
import type { HourForecast, SpotsFile } from '../src/types.ts';

// --- Verdetti fatti 1-6 giorni prima contro il verdetto del giorno stesso ---

const ACTIVITIES: Activity[] = ['bath', 'calm', 'waves', 'walk', 'caves'];
const LEADS = [1, 2, 3, 4, 5, 6];
const CHUNK_DAYS = 14;

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const day = (iso: string, add: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + add * 86_400_000).toISOString().slice(0, 10);
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
const TO = arg('--to') ?? day(today, -1);
const FROM = arg('--from') ?? day(TO, -(Number(arg('--days') ?? 60) - 1));
const OUT = arg('--out') ?? 'data/precisione.json';

const spots = (JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile).spots;
const { fromHour, toHour } = PARAMS.dayWindow;
const inDay = (h: HourForecast, date: string) => h.time.startsWith(date) && Number(h.time.slice(11, 13)) >= fromHour && Number(h.time.slice(11, 13)) <= toHour;
const complete = (runs: Map<string, HourForecast[]>, date: string) =>
  spots.every((s) => (runs.get(s.id) ?? []).filter((h) => inDay(h, date) && h.waveM !== null).length === toHour - fromHour + 1);

async function politely<T>(load: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await load();
    } catch (e) {
      if (i >= tries || !/HTTP 429/.test((e as Error).message)) throw e;
      process.stdout.write('limite al minuto, attendo 65 s… ');
      await new Promise((r) => setTimeout(r, 65_000));
    }
  }
}

const old = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, 'utf8')) as { from: string; to: string }) : null;
if (!process.argv.includes('--force') && !process.argv.includes('--pairs') && old?.from === FROM && old.to === TO) {
  console.log(`Precisione già aggiornata: ${FROM} → ${TO} (${OUT}).`);
  process.exit(0);
}

// --- Confronto, due settimane per volta ---

const pairs: VerdictPair[] = [];
const waves: Record<string, Record<string, Pair[]>> = {};
const days = new Set<string>();
let skipped = 0;

for (let start = FROM; start <= TO; start = day(start, CHUNK_DAYS)) {
  const end = [day(start, CHUNK_DAYS - 1), TO].sort()[0] as string;
  process.stdout.write(`${start} → ${end}… `);
  let runs: Map<number, Map<string, HourForecast[]>>;
  try {
    runs = await politely(() => fetchPastRuns(spots, { startDate: start, endDate: end }, LEADS));
  } catch (e) {
    if (!old) throw e;
    console.warn(`\nOpen-Meteo non risponde (${(e as Error).message}): resta ${OUT} fino al ${old.to}.`);
    process.exit(0);
  }
  const truthRuns = runs.get(0) as Map<string, HourForecast[]>;
  for (let date = start; date <= end; date = day(date, 1)) {
    if (!complete(truthRuns, date)) {
      skipped += LEADS.length;
      continue;
    }
    const truth = new Map(ACTIVITIES.map((a) => [a, dayVerdict(spots, truthRuns, date, a)]));
    for (const lead of LEADS) {
      const leadRuns = runs.get(lead) as Map<string, HourForecast[]>;
      if (!complete(leadRuns, date)) {
        skipped++;
        continue;
      }
      days.add(date);
      for (const a of ACTIVITIES) {
        const v = dayVerdict(spots, leadRuns, date, a);
        pairs.push({ date, activity: a, lead, confidence: v.confidence, forecast: v.kind, truth: (truth.get(a) as { kind: typeof v.kind }).kind });
      }
      for (const s of spots) {
        const side = activitySide(s, 'calm');
        waves[side] ??= {};
        const real = new Map((truthRuns.get(s.id) ?? []).filter((h) => inDay(h, date)).map((h) => [h.time, seaWaveM(s, h)]));
        for (const h of (leadRuns.get(s.id) ?? []).filter((x) => inDay(x, date))) {
          const m = real.get(h.time);
          const f = seaWaveM(s, h);
          if (m === undefined || m === null || f === null) continue;
          const list = (waves[side] as Record<string, Pair[]>)[String(lead)] ?? [];
          list.push({ time: h.time, measured: m, forecast: f });
          (waves[side] as Record<string, Pair[]>)[String(lead)] = list;
        }
      }
    }
  }
  console.log('ok');
}

// --- Rapporto ---

const waveStats: Record<string, Record<string, ErrorStats>> = {};
for (const [side, byLead] of Object.entries(waves)) waveStats[side] = Object.fromEntries(Object.entries(byLead).map(([l, p]) => [l, errorStats(p)]));
const table = agreementTable(pairs);
const byLead = Object.fromEntries(LEADS.map((l) => [String(l), agreement(pairs.filter((p) => p.lead === l))]));
const report = { from: FROM, to: TO, days: days.size, skipped, generatedAt: new Date().toISOString(), byLead, ...table, waves: waveStats };
writeFileSync(OUT, `${JSON.stringify(report, null, 1)}\n`);
const PAIRS = arg('--pairs');
if (PAIRS) writeFileSync(PAIRS, JSON.stringify(pairs));

const NAMES: Record<Activity, string> = { bath: 'Bagno', calm: 'Mare calmo', waves: 'Mareggiata', walk: 'Passeggiata', caves: 'Grotte', sun: 'Alba e tramonto' };
const cell = (a: { n: number; samePct: number; oppositePct: number } | undefined) => (a && a.n ? `${String(a.samePct).padStart(5)}% (${a.oppositePct}%)` : '      -       ');
console.log(`\n${FROM} → ${TO}: ${days.size} giorni confrontati, ${skipped} confronti saltati per dati mancanti`);
console.log('Verdetto confermato il giorno stesso (tra parentesi: mare opposto)');
console.log(`${''.padEnd(16)}${LEADS.map((l) => `a ${l} giorni`.padEnd(18)).join('')}`);
console.log(`${'Tutte'.padEnd(16)}${LEADS.map((l) => cell(byLead[String(l)]).padEnd(18)).join('')}`);
for (const a of ACTIVITIES) console.log(`${NAMES[a].padEnd(16)}${LEADS.map((l) => cell(table.byActivity[a]?.[String(l)]).padEnd(18)).join('')}`);
for (const c of ['alta', 'media', 'bassa'] as const) console.log(`${`Affid. ${c}`.padEnd(16)}${LEADS.map((l) => cell(table.byConfidence[c]?.[String(l)]).padEnd(18)).join('')}`);
console.log('Errore medio sull’onda al largo (m)');
for (const side of ['adriatico', 'ionio']) console.log(`${side.padEnd(16)}${LEADS.map((l) => String(waveStats[side]?.[String(l)]?.maeM ?? '-').padEnd(18)).join('')}`);
console.log(`\nScritto ${OUT}. Dati meteo: Open-Meteo.com (CC BY 4.0)`);
