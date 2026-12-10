import { angleDiff, bearingVector, vectorBearing } from '../geo/projection.ts';
import type { HourForecast, Spot } from '../types.ts';
import { curve, PARAMS } from './params.ts';
import { scoreHour, type HourScore } from './score.ts';
import { windName } from './wind.ts';

// --- Tipi ---

export type Activity = 'calm' | 'bath';
export type VerdictKind = 'adriatico' | 'ionio' | 'entrambi' | 'nessuno';
export type Confidence = 'alta' | 'media' | 'bassa';
type MainSide = 'adriatico' | 'ionio';

export interface SpotDay {
  spot: Spot;
  score: number;
  localWaveM: number;
  hours: HourScore[];
}

export interface SideSummary {
  score: number;
  typicalWaveM: number;
  best: SpotDay[];
}

export interface WindSummary {
  name: string;
  fromDeg: number;
  kmh: number;
}

export interface Verdict {
  date: string;
  activity: Activity;
  kind: VerdictKind;
  sides: Record<MainSide, SideSummary>;
  ranking: SpotDay[];
  wind: WindSummary;
  windLater: WindSummary | null;
  confidence: Confidence;
  reason: string;
  note: string | null;
  warnings: string[];
  temps: { airC: number; seaC: number | null };
  hourly: HourVerdict[];
}

export interface HourVerdict {
  hour: number;
  kind: VerdictKind;
}

// --- Utilità ---

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] ?? 0) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
}

export function formatM(m: number): string {
  return m.toFixed(1).replace('.', ',');
}

export function formatWave(m: number): string {
  return m < 0.05 ? 'sotto 0,1\u00a0m' : `${formatM(m)}\u00a0m`;
}

export function decideKind(adriatico: number, ionio: number): VerdictKind {
  if (Math.max(adriatico, ionio) < PARAMS.minGoodScore) return 'nessuno';
  if (Math.abs(adriatico - ionio) < PARAMS.tieMargin) return 'entrambi';
  return adriatico > ionio ? 'adriatico' : 'ionio';
}

function sideScore(days: SpotDay[], value: (d: SpotDay) => number | undefined): number {
  const zones = [...new Set(days.map((d) => d.spot.zone))].map((z) => days.filter((d) => d.spot.zone === z));
  const medians = zones.map((z) => z.map(value).filter((x): x is number => x !== undefined)).filter((xs) => xs.length).map(median);
  return mean(medians);
}

export function windLabel(w: WindSummary): string {
  return w.kmh < PARAMS.lightWindKmh ? 'Vento debole' : `${w.name[0]?.toUpperCase()}${w.name.slice(1)} a ${w.kmh}\u00a0km/h`;
}

export function seaState(m: number): string {
  const t = PARAMS.seaStateM;
  if (m < t.flat) return 'piatto';
  if (m < t.slight) return 'poco mosso';
  if (m < t.rough) return 'mosso';
  if (m < t.veryRough) return 'molto mosso';
  return 'agitato';
}

function inWindow(time: string, date: string, from: number, to: number): boolean {
  if (!time.startsWith(date)) return false;
  const hour = Number(time.slice(11, 13));
  return hour >= from && hour <= to;
}

export function dominantWind(samples: { kmh: number; fromDeg: number }[]): WindSummary {
  let x = 0;
  let y = 0;
  for (const s of samples) {
    const v = bearingVector(s.fromDeg);
    x += v.x * s.kmh;
    y += v.y * s.kmh;
  }
  const fromDeg = Math.round(vectorBearing({ x, y }));
  return { name: windName(fromDeg), fromDeg, kmh: Math.round(mean(samples.map((s) => s.kmh))) };
}

export function compareModels(a: WindSummary, b: WindSummary | null): Confidence {
  const c = PARAMS.confidence;
  if (!b) return 'media';
  if (a.kmh < c.minKmh && b.kmh < c.minKmh) return 'alta';
  const dir = angleDiff(a.fromDeg, b.fromDeg);
  const ratio = Math.max(a.kmh, b.kmh) / Math.max(1, Math.min(a.kmh, b.kmh));
  if (dir > c.lowDirDeg || ratio > c.lowSpeedRatio) return 'bassa';
  if (dir > c.midDirDeg || ratio > c.midSpeedRatio) return 'media';
  return 'alta';
}

// --- Spiagge da consigliare: prima la migliore di ogni zona, poi le altre buone ---

export function pickSpots(days: SpotDay[], n: number = PARAMS.topSpotsPerSide): SpotDay[] {
  const sorted = [...days].sort((a, b) => b.score - a.score);
  const good = sorted.filter((d) => d.score >= PARAMS.minGoodScore);
  if (!good.length) return sorted.slice(0, n);
  const seen = new Set<string>();
  const firsts = good.filter((d) => !seen.has(d.spot.zone) && seen.add(d.spot.zone));
  const rest = good.filter((d) => !firsts.includes(d));
  return [...firsts, ...rest].slice(0, n);
}

// --- Verdetto del giorno ---

export function dayVerdict(spots: Spot[], forecasts: Map<string, HourForecast[]>, date: string, activity: Activity): Verdict {
  const { fromHour, toHour } = PARAMS.dayWindow;
  const days: SpotDay[] = [];
  const windNow: { kmh: number; fromDeg: number }[] = [];
  const windAlt: { kmh: number; fromDeg: number }[] = [];
  const windLate: { kmh: number; fromDeg: number }[] = [];
  const windEarly: { kmh: number; fromDeg: number }[] = [];
  const temps: { air: number[]; sea: number[]; rain: number[] } = { air: [], sea: [], rain: [] };

  for (const spot of spots) {
    const hours = (forecasts.get(spot.id) ?? []).filter((h) => inWindow(h.time, date, fromHour, toHour));
    if (!hours.length) continue;
    const scored = hours.map((h) => scoreHour(spot, h));
    days.push({
      spot,
      score: Math.round(mean(scored.map((s) => (activity === 'bath' ? s.bath : s.calm)))),
      localWaveM: mean(scored.map((s) => s.localWaveM)),
      hours: scored,
    });
    for (const h of hours) {
      const hour = Number(h.time.slice(11, 13));
      windNow.push({ kmh: h.windKmh, fromDeg: h.windFromDeg });
      if (hour <= fromHour + 2) windEarly.push({ kmh: h.windKmh, fromDeg: h.windFromDeg });
      if (hour >= toHour - 2) windLate.push({ kmh: h.windKmh, fromDeg: h.windFromDeg });
      if (h.altWindKmh !== null && h.altWindFromDeg !== null) windAlt.push({ kmh: h.altWindKmh, fromDeg: h.altWindFromDeg });
      temps.air.push(h.tempC);
      temps.rain.push(h.precipMm);
      if (h.seaTempC !== null) temps.sea.push(h.seaTempC);
    }
  }
  if (!days.length) throw new Error(`Nessuna previsione per ${date}`);

  const ranking = [...days].sort((a, b) => b.score - a.score);
  const own = (s: MainSide) => ranking.filter((d) => d.spot.side === s);
  const side = (s: MainSide): SideSummary => ({
    score: Math.round(sideScore(own(s), (d) => d.score)),
    typicalWaveM: sideScore(own(s), (d) => d.localWaveM),
    best: pickSpots(own(s)),
  });
  const sides = { adriatico: side('adriatico'), ionio: side('ionio') };
  const kind = decideKind(sides.adriatico.score, sides.ionio.score);

  const hourly: HourVerdict[] = [];
  for (let hour = fromHour; hour <= toHour; hour++) {
    const at = (d: SpotDay) => {
      const h = d.hours.find((x) => Number(x.time.slice(11, 13)) === hour);
      return h ? (activity === 'bath' ? h.bath : h.calm) : undefined;
    };
    if (!days.some((d) => at(d) !== undefined)) continue;
    hourly.push({ hour, kind: decideKind(sideScore(own('adriatico'), at), sideScore(own('ionio'), at)) });
  }

  const wind = dominantWind(windNow);
  const early = dominantWind(windEarly);
  const late = dominantWind(windLate);
  const windLater = late.kmh >= PARAMS.windShift.minKmh && angleDiff(early.fromDeg, late.fromDeg) > PARAMS.windShift.minDeg ? late : null;
  const confidence = compareModels(wind, windAlt.length ? dominantWind(windAlt) : null);

  const warnings: string[] = [];
  const top = kind === 'adriatico' || kind === 'ionio' ? sides[kind].best[0] : ranking[0];
  if (top?.hours.some((h) => h.wind === 'da terra' && h.windKmh > PARAMS.offshoreWarnKmh)) {
    warnings.push(`Vento da terra a ${top.spot.name}: occhio a materassini e SUP, il vento spinge al largo.`);
  }

  const airC = mean(temps.air);
  const seaC = temps.sea.length ? mean(temps.sea) : null;
  const { reason, note } = buildReason(activity, kind, sides, wind, windLater, {
    air: airC,
    sea: seaC,
    rain: Math.max(0, ...temps.rain),
    bestCalm: Math.max(...days.map((d) => mean(d.hours.map((h) => h.calm)))),
  });

  return { date, activity, kind, sides, ranking, wind, windLater, confidence, reason, note, warnings, temps: { airC, seaC }, hourly };
}

// --- Motivo in poche parole ---

function buildReason(
  activity: Activity,
  kind: VerdictKind,
  sides: Record<MainSide, SideSummary>,
  wind: WindSummary,
  windLater: WindSummary | null,
  t: { air: number; sea: number | null; rain: number; bestCalm: number },
): { reason: string; note: string | null } {
  const parts: string[] = [];
  let note: string | null = null;
  const windText = windLabel(wind);
  const a = sides.adriatico.typicalWaveM;
  const i = sides.ionio.typicalWaveM;
  parts.push(`${windText}: Adriatico ${seaState(a)} (${formatWave(a)}), Ionio ${seaState(i)} (${formatWave(i)}).`);
  if (windLater) parts.push(`Nel pomeriggio gira a ${windLater.name}.`);
  if (activity === 'bath' && kind === 'nessuno' && t.bestCalm >= PARAMS.veryGoodScore) {
    if (curve(PARAMS.rainPenalty, t.rain) >= PARAMS.rainNotePenalty) {
      note = 'Pioggia prevista.';
      parts.push(note);
    } else {
      const sea = t.sea !== null ? `, acqua ${Math.round(t.sea)}°` : '';
      note = 'Troppo freddo per il bagno.';
      parts.push(`Troppo freddo per il bagno (aria ${Math.round(t.air)}°${sea}).`);
    }
  }
  return { reason: parts.join(' '), note };
}
