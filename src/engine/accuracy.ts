import { PARAMS } from './params.ts';
import { seaState, type Activity, type Confidence, type VerdictKind } from './verdict.ts';

// --- Confronto tra onde misurate e previste ---

export interface Pair {
  time: string;
  measured: number;
  forecast: number;
}

export interface ErrorStats {
  n: number;
  biasM: number;
  maeM: number;
  rmseM: number;
}

export interface Accuracy extends ErrorStats {
  sameClassPct: number;
  byClass: Record<string, ErrorStats>;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function errorStats(pairs: Pair[]): ErrorStats {
  const n = pairs.length;
  if (!n) return { n: 0, biasM: 0, maeM: 0, rmseM: 0 };
  let sum = 0;
  let abs = 0;
  let sq = 0;
  for (const p of pairs) {
    const e = p.forecast - p.measured;
    sum += e;
    abs += Math.abs(e);
    sq += e * e;
  }
  return { n, biasM: r3(sum / n), maeM: r3(abs / n), rmseM: r3(Math.sqrt(sq / n)) };
}

export function accuracy(pairs: Pair[]): Accuracy {
  const groups = new Map<string, Pair[]>();
  let same = 0;
  for (const p of pairs) {
    const c = seaState(p.measured);
    groups.set(c, [...(groups.get(c) ?? []), p]);
    if (c === seaState(p.forecast)) same++;
  }
  const byClass: Record<string, ErrorStats> = {};
  for (const [c, g] of groups) byClass[c] = errorStats(g);
  return { ...errorStats(pairs), sameClassPct: pairs.length ? Math.round((same / pairs.length) * 1000) / 10 : 0, byClass };
}

// --- Misure ogni mezz'ora → media di ogni ora ---

export function hourlyMeans(rows: { time: string; hs: number }[]): Map<string, number> {
  const acc = new Map<string, { sum: number; n: number }>();
  for (const r of rows) {
    const h = r.time.slice(0, 13);
    const a = acc.get(h) ?? { sum: 0, n: 0 };
    a.sum += r.hs;
    a.n++;
    acc.set(h, a);
  }
  return new Map([...acc].map(([h, a]) => [h, Math.round((a.sum / a.n) * 1000) / 1000]));
}

export function pairUp(measured: Map<string, number>, forecast: Map<string, number>): Pair[] {
  const out: Pair[] = [];
  for (const [time, m] of measured) {
    const f = forecast.get(time);
    if (f !== undefined) out.push({ time, measured: m, forecast: f });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

// --- Correzione: misurato ≈ k × previsto (minimi quadrati, retta per l'origine) ---

export function scaleFit(pairs: Pair[]): number {
  let mf = 0;
  let ff = 0;
  for (const p of pairs) {
    mf += p.measured * p.forecast;
    ff += p.forecast * p.forecast;
  }
  return ff ? Math.round((mf / ff) * 1000) / 1000 : 1;
}

export function scaled(pairs: Pair[], k: number): Pair[] {
  return pairs.map((p) => ({ ...p, forecast: p.forecast * k }));
}

// --- Verdetto previsto giorni prima contro verdetto del giorno stesso ---

export interface VerdictPair {
  date?: string;
  activity: Activity;
  lead: number;
  confidence: Confidence;
  forecast: VerdictKind;
  truth: VerdictKind;
}

export interface Agreement {
  n: number;
  samePct: number;
  oppositePct: number;
}

export interface AgreementTable {
  byActivity: Partial<Record<Activity, Record<string, Agreement>>>;
  byConfidence: Partial<Record<Confidence, Record<string, Agreement>>>;
  byActivityConfidence: Partial<Record<Activity, Partial<Record<Confidence, Record<string, Agreement>>>>>;
}

const pct = (k: number, n: number) => (n ? Math.round((k / n) * 1000) / 10 : 0);
const opposite = (a: VerdictKind, b: VerdictKind) => (a === 'adriatico' && b === 'ionio') || (a === 'ionio' && b === 'adriatico');

export function agreement(pairs: VerdictPair[]): Agreement {
  const same = pairs.filter((p) => p.forecast === p.truth).length;
  const wrongSea = pairs.filter((p) => opposite(p.forecast, p.truth)).length;
  return { n: pairs.length, samePct: pct(same, pairs.length), oppositePct: pct(wrongSea, pairs.length) };
}

function grouped<K extends string>(pairs: VerdictPair[], key: (p: VerdictPair) => K): Partial<Record<K, Record<string, Agreement>>> {
  const groups = new Map<K, Map<number, VerdictPair[]>>();
  for (const p of pairs) {
    const byLead = groups.get(key(p)) ?? new Map<number, VerdictPair[]>();
    byLead.set(p.lead, [...(byLead.get(p.lead) ?? []), p]);
    groups.set(key(p), byLead);
  }
  const out: Partial<Record<K, Record<string, Agreement>>> = {};
  for (const [k, byLead] of groups) {
    const leads = [...byLead.keys()].sort((a, b) => a - b);
    out[k] = Object.fromEntries(leads.map((l) => [String(l), agreement(byLead.get(l) ?? [])]));
  }
  return out;
}

export interface AccuracyReport extends AgreementTable {
  from: string;
  to: string;
  days: number;
  skipped: number;
  generatedAt: string;
  byLead: Record<string, Agreement>;
  waves: Record<string, Record<string, ErrorStats>>;
}

export function agreementTable(pairs: VerdictPair[]): AgreementTable {
  const byActivityConfidence: AgreementTable['byActivityConfidence'] = {};
  for (const a of new Set(pairs.map((p) => p.activity))) byActivityConfidence[a] = grouped(pairs.filter((p) => p.activity === a), (p) => p.confidence);
  return { byActivity: grouped(pairs, (p) => p.activity), byConfidence: grouped(pairs, (p) => p.confidence), byActivityConfidence };
}

// --- Affidabilità dai numeri: quante volte previsioni come questa sono state confermate ---

export interface MeasuredConfidence {
  level: Confidence;
  pct: number;
  n: number;
  sameModels: boolean;
}

export function levelOf(pct: number): Confidence {
  const { high, medium } = PARAMS.measuredLevels;
  return pct >= high ? 'alta' : pct >= medium ? 'media' : 'bassa';
}

export function measuredConfidence(
  report: Pick<AgreementTable, 'byActivity' | 'byActivityConfidence'> | null,
  activity: Activity,
  lead: number,
  models: Confidence,
): MeasuredConfidence | null {
  if (!report || lead < 1) return null;
  const fine = report.byActivityConfidence?.[activity]?.[models]?.[String(lead)];
  const coarse = report.byActivity[activity]?.[String(lead)];
  const pick = fine && fine.n >= PARAMS.measuredMinDays ? { a: fine, sameModels: true } : coarse && coarse.n >= PARAMS.measuredMinDays ? { a: coarse, sameModels: false } : null;
  if (!pick) return null;
  return { level: levelOf(pick.a.samePct), pct: Math.round(pick.a.samePct), n: pick.a.n, sameModels: pick.sameModels };
}
