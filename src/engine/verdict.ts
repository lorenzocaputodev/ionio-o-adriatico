import { angleDiff, bearingVector, vectorBearing } from '../geo/projection.ts';
import type { HourForecast, Side, SkyHour, Spot } from '../types.ts';
import { PARAMS } from './params.ts';
import { median, safetyWarnings, stormHours, type Warning } from './safety.ts';
import { beaufort, scoreHour, surfPeriodS, type HourScore } from './score.ts';
import { dayWindow, romeHour, seesSun, skyRank, skyWord, sunEvents, type SkyWord } from './sun.ts';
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
  window?: HourSpan;
  sun?: SunMoment;
}

export interface HourSpan {
  from: number;
  to: number;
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
  window?: HourSpan;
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
  note: NoteKind | null;
  warnings: Warning[];
  temps: { airC: number; seaC: number | null; sky: SkyClass | null };
  hourly: HourVerdict[];
  sun: { rise: SunMoment | null; set: SunMoment | null } | null;
}

export interface HourVerdict {
  hour: number;
  kind: VerdictKind;
}

// --- Utilità ---

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

// --- Surf e onde da vedere: classe Douglas dell'onda a riva, da «mosso» (WMO 3700: sotto 0,5 m solo increspature; il modello non distingue sotto 0,1 m) ---

const BY_SEA: Partial<Record<Activity, string>> = { surf: 'mosso', waves: 'mosso' };
const seaClass = (m: number) => SEA_STATES.indexOf(seaState(m));

function seaKind(activity: Activity, adriaticoM: number, ionioM: number): VerdictKind {
  const min = SEA_STATES.indexOf(BY_SEA[activity] ?? 'mosso');
  const a = Math.max(min - 1, seaClass(adriaticoM));
  const i = Math.max(min - 1, seaClass(ionioM));
  if (a < min && i < min) return 'nessuno';
  if (a === i) return 'entrambi';
  return a > i ? 'adriatico' : 'ionio';
}

// --- Mare piatto, bagno e grotte: classe Douglas dell'onda a riva, piatto e poco mosso insieme (le boe: il modello non vede 0,1 m), niente da «mosso» (WMO 3700; risacca, ADR 0012); mare piatto anche niente da Beaufort 4 ---
// --- Passeggiata: forza Beaufort con effetti a terra (RMetS): fino a 5 nessun effetto, niente da forza 7 (fatica a camminare contro vento) ---

const CALM: Partial<Record<Activity, true>> = { calm: true, bath: true, caves: true, walk: true };
const NO_GO = 99;
const limitOf = (activity: Activity) => (activity === 'walk' ? PARAMS.walkMaxBeaufort : SEA_STATES.indexOf('mosso'));

function calmRank(activity: Activity, waveM: number, windKmh: number, blocked: boolean): number {
  if (blocked || (activity === 'calm' && windKmh >= PARAMS.paddleMaxWindKmh)) return NO_GO;
  return activity === 'walk' ? Math.max(PARAMS.walkNoEffectBeaufort, beaufort(windKmh)) : Math.max(SEA_STATES.indexOf('poco mosso'), seaClass(waveM));
}

const calmScore = (activity: Activity, rank: number) => (rank < limitOf(activity) ? 100 - 5 * rank : 0);

function calmKind(activity: Activity, adriatico: number, ionio: number): VerdictKind {
  const limit = limitOf(activity);
  if (adriatico >= limit && ionio >= limit) return 'nessuno';
  if (adriatico === ionio) return 'entrambi';
  return adriatico < ionio ? 'adriatico' : 'ionio';
}

// --- Kite: fascia delle scuole (0 niente, 1 si parte o forte, 2 ideale) ---

function kiteKind(adriatico: number, ionio: number): VerdictKind {
  if (adriatico === 0 && ionio === 0) return 'nessuno';
  if (adriatico === ionio) return 'entrambi';
  return adriatico > ionio ? 'adriatico' : 'ionio';
}

const isCold = (airC: number, seaC: number | null) => airC < PARAMS.airColdC || (seaC !== null && seaC < PARAMS.seaColdC);

function sideScore(days: SpotDay[], value: (d: SpotDay) => number | undefined): number {
  const zones = [...new Set(days.map((d) => d.spot.zone))].map((z) => days.filter((d) => d.spot.zone === z));
  const medians = zones.map((z) => z.map(value).filter((x): x is number => x !== undefined)).filter((xs) => xs.length).map(median);
  return mean(medians);
}

const SEA_STATES = ['piatto', 'poco mosso', 'mosso', 'molto mosso', 'agitato'];

export function seaState(m: number): string {
  const t = PARAMS.seaStateM;
  if (m < t.flat) return 'piatto';
  if (m < t.slight) return 'poco mosso';
  if (m < t.rough) return 'mosso';
  if (m < t.veryRough) return 'molto mosso';
  return 'agitato';
}

export type SkyClass = 0 | 1 | 2 | 3;

function skyClass(code: number): SkyClass {
  return code === 0 || code === 1 || code === 2 ? code : 3;
}

function periodOf(hours: HourForecast[]): number | null {
  const ps = hours.map(surfPeriodS).filter((p): p is number => p !== null);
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
  const good = sorted.filter((d) => d.score > 0);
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

function tieBreak(a: SpotDay, b: SpotDay, activity: Activity): number {
  if (activity === 'waves' || activity === 'surf') return b.localWaveM - a.localWaveM;
  if (activity === 'walk') return a.windKmh - b.windKmh;
  if (CALM[activity]) return a.localWaveM - b.localWaveM;
  return 0;
}

// --- Kite: 3 ore di fila con la fascia più alta (la più bassa delle 3), ore da «si parte» intorno ---

interface BestRun {
  score: number;
  first: number;
  last: number;
  window?: HourSpan;
}

function bestRun(vals: number[], hours: number[]): BestRun {
  const n = Math.min(PARAMS.kiteBestHours, vals.length);
  let start = 0;
  let best = -1;
  let bestMean = -1;
  for (let i = 0; i + n <= vals.length; i++) {
    const w = vals.slice(i, i + n);
    const low = Math.min(...w);
    if (low > best || (low === best && mean(w) > bestMean)) [best, bestMean, start] = [low, mean(w), i];
  }
  if (best < 1) return { score: Math.max(0, best), first: 0, last: vals.length - 1 };
  let a = start;
  let b = start + n - 1;
  while (a > 0 && (vals[a - 1] ?? 0) >= 1) a--;
  while (b < vals.length - 1 && (vals[b + 1] ?? 0) >= 1) b++;
  const whole = a === 0 && b === vals.length - 1;
  return { score: best, first: a, last: b, ...(whole ? {} : { window: { from: hours[a] ?? 0, to: (hours[b] ?? 0) + 1 } }) };
}

function spotBest(scored: HourScore[]): { score: number; windKmh: number; window?: HourSpan } {
  const run = bestRun(scored.map((h) => h.kite), scored.map((h) => Number(h.time.slice(11, 13))));
  return { score: run.score * 50, windKmh: mean(scored.slice(run.first, run.last + 1).map((h) => h.windKmh)), ...(run.window ? { window: run.window } : {}) };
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
  const { fromHour, toHour } = dayWindow(date);
  const days: SpotDay[] = [];
  const windNow: { kmh: number; fromDeg: number }[] = [];
  const windAlt: { kmh: number; fromDeg: number }[] = [];
  const windLate: { kmh: number; fromDeg: number }[] = [];
  const windEarly: { kmh: number; fromDeg: number }[] = [];
  const temps: { air: number[]; sea: number[]; rain: number[]; sky: number[] } = { air: [], sea: [], rain: [], sky: [] };
  const needsWave = CALM[activity] && activity !== 'walk' ? true : !!BY_SEA[activity];
  const used = activity === 'caves' ? spots.filter((s) => s.caves) : activity === 'kite' ? spots.filter((s) => s.bottom === 'sabbia') : spots;

  for (const spot of used) {
    const hours = (forecasts.get(spot.id) ?? []).filter((h) => inWindow(h.time, date, fromHour, toHour));
    if (!hours.length) continue;
    const scored = hours.map((h) => scoreHour(spot, h));
    const known = scored.filter((s) => s.waveKnown);
    if (needsWave && !known.length) continue;
    const kite = activity === 'kite' ? spotBest(scored) : null;
    const waveM = mean(known.map((s) => s.localWaveM));
    const windKmh = mean(scored.map((s) => s.windKmh));
    const cold = activity === 'bath' && isCold(mean(hours.map((h) => h.tempC)), hours.some((h) => h.seaTempC !== null) ? mean(hours.flatMap((h) => (h.seaTempC === null ? [] : [h.seaTempC]))) : null);
    days.push({
      spot,
      side: activitySide(spot, activity),
      score: Math.round(kite ? kite.score : CALM[activity] ? calmScore(activity, calmRank(activity, waveM, windKmh, cold)) : seaClass(waveM) >= SEA_STATES.indexOf(BY_SEA[activity] ?? '') ? 100 : 0),
      localWaveM: waveM,
      windKmh: kite ? kite.windKmh : windKmh,
      periodS: periodOf(hours),
      hours: scored,
      ...(kite?.window ? { window: kite.window } : {}),
    });
    for (const h of hours) {
      const hour = Number(h.time.slice(11, 13));
      windNow.push({ kmh: h.windKmh, fromDeg: h.windFromDeg });
      if (hour <= fromHour + 2) windEarly.push({ kmh: h.windKmh, fromDeg: h.windFromDeg });
      if (hour >= toHour - 2) windLate.push({ kmh: h.windKmh, fromDeg: h.windFromDeg });
      if (h.altWindKmh !== null && h.altWindFromDeg !== null) windAlt.push({ kmh: h.altWindKmh, fromDeg: h.altWindFromDeg });
      temps.air.push(h.tempC);
      temps.rain.push(h.precipMm);
      if (h.weatherCode !== null) temps.sky.push(skyClass(h.weatherCode));
      if (h.seaTempC !== null) temps.sea.push(h.seaTempC);
    }
  }
  if (!days.length) throw new Error(`Nessuna previsione per ${date}`);
  if (needsWave && !(['adriatico', 'ionio'] as const).every((s) => days.some((d) => activitySide(d.spot, activity) === s))) throw new Error(`Onde mancanti per ${date}`);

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

  const hourly: HourVerdict[] = [];
  const bySide: { hour: number; adriatico: number; ionio: number }[] = [];
  for (let hour = fromHour; hour <= toHour && !sunDays && CALM[activity]; hour++) {
    const of = (d: SpotDay) => d.hours.find((x) => Number(x.time.slice(11, 13)) === hour);
    const wave = (d: SpotDay) => (of(d)?.waveKnown ? of(d)?.localWaveM : undefined);
    if (!days.some((d) => of(d))) continue;
    if (needsWave && !(['adriatico', 'ionio'] as const).every((s) => own(s).some((d) => wave(d) !== undefined))) continue;
    const rank = (s: MainSide) => {
      const hs = own(s).map(of).filter((h): h is HourScore => h !== undefined);
      const share = (f: (h: HourScore) => boolean) => (hs.length ? hs.filter(f).length / hs.length : 0);
      const blocked = (activity !== 'calm' && share((h) => h.storm) >= PARAMS.stormSpotShare) || (activity === 'bath' && share((h) => h.cold) > 0.5);
      return calmRank(activity, sideScore(own(s), wave), sideScore(own(s), (d) => of(d)?.windKmh), blocked);
    };
    hourly.push({ hour, kind: calmKind(activity, rank('adriatico'), rank('ionio')) });
  }
  for (let hour = fromHour; hour <= toHour && !sunDays && !CALM[activity]; hour++) {
    const at = (d: SpotDay) => {
      const h = d.hours.find((x) => Number(x.time.slice(11, 13)) === hour);
      if (!h) return undefined;
      if (!BY_SEA[activity]) return h.kite;
      return h.waveKnown ? h.localWaveM : undefined;
    };
    if (!(['adriatico', 'ionio'] as const).every((s) => own(s).some((d) => at(d) !== undefined))) continue;
    const value = (s: MainSide) => (BY_SEA[activity] ? sideScore(own(s), at) : Math.round(sideScore(own(s), at)));
    const both = { hour, adriatico: value('adriatico'), ionio: value('ionio') };
    bySide.push(both);
    hourly.push({ hour, kind: BY_SEA[activity] ? seaKind(activity, both.adriatico, both.ionio) : kiteKind(both.adriatico, both.ionio) });
  }
  if (activity === 'kite' && bySide.length) {
    for (const s of ['adriatico', 'ionio'] as const) {
      const run = bestRun(bySide.map((x) => x[s]), bySide.map((x) => x.hour));
      sides[s].score = run.score * 50;
      if (run.window) sides[s].window = run.window;
    }
  }

  const storms = stormHours(days);
  const stormDay = storms.length >= PARAMS.stormBathHours;
  const airC = mean(temps.air);
  const seaC = temps.sea.length ? mean(temps.sea) : null;
  const cold = activity === 'bath' && isCold(airC, seaC);
  const calmSide = (s: MainSide) => calmRank(activity, sides[s].typicalWaveM, sides[s].typicalWindKmh, false);
  const kind = (activity === 'bath' || activity === 'caves' || activity === 'walk') && stormDay ? 'nessuno' : cold ? 'nessuno' : CALM[activity] ? calmKind(activity, calmSide('adriatico'), calmSide('ionio')) : sunDays ? sunKind(sides.adriatico.best[0]?.score ?? 0, sides.ionio.best[0]?.score ?? 0) : BY_SEA[activity] ? seaKind(activity, sides.adriatico.typicalWaveM, sides.ionio.typicalWaveM) : kiteKind(sides.adriatico.score / 50, sides.ionio.score / 50);

  const wind = dominantWind(windNow);
  const early = dominantWind(windEarly);
  const late = dominantWind(windLate);
  const windLater = late.kmh >= PARAMS.windShift.minKmh && angleDiff(early.fromDeg, late.fromDeg) > PARAMS.windShift.minDeg ? late : null;
  const confidence = compareModels(wind, windAlt.length ? dominantWind(windAlt) : null);

  const top = kind === 'adriatico' || kind === 'ionio' ? sides[kind].best[0] : ranking[0];
  const allowed = SIDE_WARNINGS[activity];
  const base = safetyWarnings(days, sunDays ? undefined : top);
  const warnings: Warning[] = [...(allowed.includes('da-lontano') && kind !== 'nessuno' ? [{ kind: 'da-lontano' } as const] : []), ...base].filter((w) => allowed.includes(w.kind));

  const note = dayNote(activity, kind, { rain: Math.max(0, ...temps.rain), storm: stormDay, cold });
  const sun = sunDays ? { rise: sides.adriatico.best[0]?.sun ?? null, set: sides.ionio.best[0]?.sun ?? null } : null;

  return { date, activity, kind, sides, ranking, wind, windLater, confidence, note, warnings, temps: { airC, seaC, sky: temps.sky.length ? (Math.round(median(temps.sky)) as SkyClass) : null }, hourly, sun };
}

// --- Alba sull'Adriatico, tramonto sullo Ionio: classe del cielo nella spiaggia migliore di ogni mare; il sole si vede fino a «molto nuvoloso» ---

const SUN_STEP = 20;
const sunRank = (score: number) => skyRank('coperto') - Math.round(score / SUN_STEP);

function sunKind(adriatico: number, ionio: number): VerdictKind {
  const a = sunRank(adriatico);
  const i = sunRank(ionio);
  const hidden = skyRank('coperto');
  if (a >= hidden && i >= hidden) return 'nessuno';
  if (a === i) return 'entrambi';
  return a < i ? 'adriatico' : 'ionio';
}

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
    const word = skyWord(h);
    out.push({ ...d, score: past ? 0 : Math.max(0, SUN_STEP * (skyRank('coperto') - skyRank(word))), sun: { ms: moment.ms, sky: word, past } });
  }
  if (!out.length) throw new Error(`Nessun dato sul cielo per ${date}`);
  return out;
}

// --- Nota del giorno: temporali, pioggia o freddo ---

function dayNote(activity: Activity, kind: VerdictKind, t: { rain: number; storm: boolean; cold: boolean }): NoteKind | null {
  if (t.storm && activity !== 'calm') return 'temporali';
  const rainy = t.rain >= PARAMS.rainNoteMm;
  if (activity === 'waves' && kind === 'nessuno' && rainy) return 'pioggia';
  if (activity === 'bath' && t.cold) return 'freddo';
  if ((activity === 'walk' || activity === 'bath') && rainy) return 'pioggia';
  return null;
}
