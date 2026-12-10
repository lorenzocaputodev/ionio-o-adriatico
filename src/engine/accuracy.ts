import { seaState } from './verdict.ts';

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
