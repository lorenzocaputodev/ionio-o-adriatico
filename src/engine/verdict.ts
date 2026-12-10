import { angleDiff, bearingVector, vectorBearing } from '../geo/projection.ts';
import type { HourForecast, Side, SkyHour, Spot } from '../types.ts';
import { curve, PARAMS } from './params.ts';
import { median, safetyWarnings, stormHours, type Warning } from './safety.ts';
import { scoreHour, type HourScore } from './score.ts';
import { romeHour, seesSun, skyScore, skyWord, sunEvents, type SkyWord } from './sun.ts';
import { windName } from './wind.ts';

// --- Tipi ---

export type Activity = 'calm' | 'bath' | 'waves' | 'walk' | 'caves' | 'sun' | 'surf' | 'kite';
export const ACTIVITIES: Activity[] = ['bath', 'calm', 'waves', 'walk', 'caves', 'sun', 'surf', 'kite'];
export type VerdictKind = 'adriatico' | 'ionio' | 'entrambi' | 'nessuno';
export type Confidence = 'alta' | 'media' | 'bassa';
export type NoteKind = 'pioggia' | 'freddo' | 'temporali';
type MainSide = 'adriatico' | 'ionio';

export interface SpotDay {
  spot: Spot;
  side: Side;
  score: number;
  localWaveM: number;
  windKmh: number;
  periodS: number | null;
  hours: HourScore[];
  sun?: SunMoment;
}

export interface SunMoment {
  ms: number;
  sky: SkyWord;
  past: boolean;
}

interface SideSummary {
  score: number;
  typicalWaveM: number;
  typicalWindKmh: number;
  typicalPeriodS: number | null;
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
  note: NoteKind | null;
  warnings: Warning[];
  temps: { airC: number; seaC: number | null };
  hourly: HourVerdict[];
  sun: { rise: SunMoment | null; set: SunMoment | null } | null;
}

export interface HourVerdict {
  hour: number;
  kind: VerdictKind;
}

// --- Utilità ---

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function formatM(m: number): string {
  return m.toFixed(1).replace('.', ',');
}

function formatWave(m: number): string {
  return m < 0.05 ? 'sotto 0,1\u00a0m' : `${formatM(m)}\u00a0m`;
}

function decideKind(adriatico: number, ionio: number): VerdictKind {
  if (Math.max(adriatico, ionio) < PARAMS.minGoodScore) return 'nessuno';
  if (Math.abs(adriatico - ionio) < PARAMS.tieMargin) return 'entrambi';
  return adriatico > ionio ? 'adriatico' : 'ionio';
}

function sideScore(days: SpotDay[], value: (d: SpotDay) => number | undefined): number {
  const zones = [...new Set(days.map((d) => d.spot.zone))].map((z) => days.filter((d) => d.spot.zone === z));
  const medians = zones.map((z) => z.map(value).filter((x): x is number => x !== undefined)).filter((xs) => xs.length).map(median);
  return mean(medians);
}

function windLabel(w: WindSummary): string {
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

function periodOf(hours: HourForecast[]): number | null {
  const ps = hours.map((h) => h.wavePeriodS).filter((p): p is number => p !== null);
  return ps.length ? mean(ps) : null;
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

// --- Lato che conta per l'attività: per grotte e sole Leuca si divide tra levante e ponente ---

export function activitySide(spot: Spot, activity: Activity): Side {
  if (spot.side !== 'leuca' || (activity !== 'caves' && activity !== 'sun')) return spot.side;
  return spot.facingDeg < PARAMS.leucaSplitDeg ? 'adriatico' : 'ionio';
}

function hourValue(h: HourScore, activity: Activity): number {
  if (activity === 'bath') return h.bath;
  if (activity === 'waves') return h.show;
  if (activity === 'walk') return h.walk;
  if (activity === 'surf') return h.surf;
  if (activity === 'kite') return h.kite;
  return h.calm;
}

function tieBreak(a: SpotDay, b: SpotDay, activity: Activity): number {
  if (activity === 'waves' || activity === 'surf') return b.localWaveM - a.localWaveM;
  if (activity === 'walk') return a.windKmh - b.windKmh;
  return 0;
}

const SIDE_WARNINGS: Record<Activity, Warning['kind'][]> = {
  bath: ['temporale', 'mareggiata', 'risacca', 'vento-da-terra'],
  calm: ['temporale', 'mareggiata', 'risacca', 'vento-da-terra'],
  waves: ['da-lontano', 'temporale', 'mareggiata'],
  walk: ['temporale', 'mareggiata'],
  caves: ['temporale', 'mareggiata'],
  sun: ['mareggiata'],
  surf: ['temporale', 'mareggiata'],
  kite: ['temporale'],
};

// --- Verdetto del giorno ---

export function dayVerdict(
  spots: Spot[],
  forecasts: Map<string, HourForecast[]>,
  date: string,
  activity: Activity,
  sky: Map<string, SkyHour[]> | null = null,
  nowMs: number | null = null,
): Verdict {
  const { fromHour, toHour } = PARAMS.dayWindow;
  const days: SpotDay[] = [];
  const windNow: { kmh: number; fromDeg: number }[] = [];
  const windAlt: { kmh: number; fromDeg: number }[] = [];
  const windLate: { kmh: number; fromDeg: number }[] = [];
  const windEarly: { kmh: number; fromDeg: number }[] = [];
  const temps: { air: number[]; sea: number[]; rain: number[] } = { air: [], sea: [], rain: [] };
  const used = activity === 'caves' ? spots.filter((s) => s.caves) : activity === 'kite' ? spots.filter((s) => s.bottom === 'sabbia') : spots;

  for (const spot of used) {
    const hours = (forecasts.get(spot.id) ?? []).filter((h) => inWindow(h.time, date, fromHour, toHour));
    if (!hours.length) continue;
    const scored = hours.map((h) => scoreHour(spot, h));
    days.push({
      spot,
      side: activitySide(spot, activity),
      score: Math.round(mean(scored.map((s) => hourValue(s, activity)))),
      localWaveM: mean(scored.map((s) => s.localWaveM)),
      windKmh: mean(scored.map((s) => s.windKmh)),
      periodS: periodOf(hours),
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

  const sunDays = activity === 'sun' ? sunSpots(days, date, sky, nowMs) : null;
  const pool = sunDays ?? days;
  const ranking = [...pool].sort((a, b) => b.score - a.score || tieBreak(a, b, activity));
  const own = (s: MainSide) => ranking.filter((d) => d.side === s);
  const side = (s: MainSide): SideSummary => ({
    score: Math.round(sideScore(own(s), (d) => d.score)),
    typicalWaveM: sideScore(own(s), (d) => d.localWaveM),
    typicalWindKmh: sideScore(own(s), (d) => d.windKmh),
    typicalPeriodS: own(s).some((d) => d.periodS !== null) ? Math.round(sideScore(own(s), (d) => d.periodS ?? undefined)) : null,
    best: pickSpots(own(s)),
  });
  const sides = { adriatico: side('adriatico'), ionio: side('ionio') };
  const storms = stormHours(days);
  const stormDay = storms.length >= PARAMS.stormBathHours;
  const kind = activity === 'bath' && stormDay ? 'nessuno' : decideKind(sides.adriatico.score, sides.ionio.score);

  const hourly: HourVerdict[] = [];
  for (let hour = fromHour; hour <= toHour && !sunDays; hour++) {
    const at = (d: SpotDay) => {
      const h = d.hours.find((x) => Number(x.time.slice(11, 13)) === hour);
      return h ? hourValue(h, activity) : undefined;
    };
    if (!days.some((d) => at(d) !== undefined)) continue;
    hourly.push({ hour, kind: decideKind(sideScore(own('adriatico'), at), sideScore(own('ionio'), at)) });
  }

  const wind = dominantWind(windNow);
  const early = dominantWind(windEarly);
  const late = dominantWind(windLate);
  const windLater = late.kmh >= PARAMS.windShift.minKmh && angleDiff(early.fromDeg, late.fromDeg) > PARAMS.windShift.minDeg ? late : null;
  const confidence = compareModels(wind, windAlt.length ? dominantWind(windAlt) : null);

  const top = kind === 'adriatico' || kind === 'ionio' ? sides[kind].best[0] : ranking[0];
  const allowed = SIDE_WARNINGS[activity];
  const base = safetyWarnings(days, sunDays ? undefined : top);
  const warnings: Warning[] = [...(allowed.includes('da-lontano') && kind !== 'nessuno' ? [{ kind: 'da-lontano' } as const] : []), ...base].filter((w) => allowed.includes(w.kind));

  const airC = mean(temps.air);
  const seaC = temps.sea.length ? mean(temps.sea) : null;
  const { reason, note } = buildReason(activity, kind, sides, wind, windLater, {
    air: airC,
    sea: seaC,
    rain: Math.max(0, ...temps.rain),
    storm: stormDay,
    bestCalm: Math.max(...days.map((d) => mean(d.hours.map((h) => h.calm)))),
  });
  const sun = sunDays ? { rise: sides.adriatico.best[0]?.sun ?? null, set: sides.ionio.best[0]?.sun ?? null } : null;

  return { date, activity, kind, sides, ranking, wind, windLater, confidence, reason, note, warnings, temps: { airC, seaC }, hourly, sun };
}

// --- Alba sull'Adriatico, tramonto sullo Ionio: voto al cielo dell'ora giusta ---

function sunSpots(days: SpotDay[], date: string, sky: Map<string, SkyHour[]> | null, nowMs: number | null): SpotDay[] {
  if (!sky) throw new Error(`Nessun dato sul cielo per ${date}`);
  const out: SpotDay[] = [];
  for (const d of days) {
    if (d.side !== 'adriatico' && d.side !== 'ionio') continue;
    const ev = sunEvents(date, d.spot.lat, d.spot.lon);
    const moment = ev ? (d.side === 'adriatico' ? ev.rise : ev.set) : null;
    if (!moment || !seesSun(d.spot, moment.azDeg)) continue;
    const h = sky.get(d.spot.id)?.find((x) => x.time === romeHour(moment.ms));
    if (!h) continue;
    const past = nowMs !== null && moment.ms < nowMs;
    out.push({ ...d, score: past ? 0 : skyScore(h), sun: { ms: moment.ms, sky: skyWord(h), past } });
  }
  if (!out.length) throw new Error(`Nessun dato sul cielo per ${date}`);
  return out;
}

// --- Motivo in poche parole ---

function buildReason(
  activity: Activity,
  kind: VerdictKind,
  sides: Record<MainSide, SideSummary>,
  wind: WindSummary,
  windLater: WindSummary | null,
  t: { air: number; sea: number | null; rain: number; bestCalm: number; storm: boolean },
): { reason: string; note: NoteKind | null } {
  const parts: string[] = [];
  let note: NoteKind | null = null;
  const windText = windLabel(wind);
  const a = sides.adriatico.typicalWaveM;
  const i = sides.ionio.typicalWaveM;
  parts.push(`${windText}: Adriatico ${seaState(a)} (${formatWave(a)}), Ionio ${seaState(i)} (${formatWave(i)}).`);
  if (windLater) parts.push(`Nel pomeriggio gira a ${windLater.name}.`);
  if (t.storm && activity !== 'calm' && activity !== 'caves') {
    note = 'temporali';
    parts.push('Temporali previsti.');
  } else if ((activity === 'walk' || activity === 'waves') && kind === 'nessuno' && curve(PARAMS.rainPenalty, t.rain) >= PARAMS.rainNotePenalty) {
    note = 'pioggia';
    parts.push('Pioggia prevista.');
  } else if (activity === 'bath' && kind === 'nessuno' && t.bestCalm >= PARAMS.veryGoodScore) {
    if (curve(PARAMS.rainPenalty, t.rain) >= PARAMS.rainNotePenalty) {
      note = 'pioggia';
      parts.push('Pioggia prevista.');
    } else {
      const sea = t.sea !== null ? `, acqua ${Math.round(t.sea)}°` : '';
      note = 'freddo';
      parts.push(`Troppo freddo per il bagno (aria ${Math.round(t.air)}°${sea}).`);
    }
  }
  return { reason: parts.join(' '), note };
}
