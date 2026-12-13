import { PARAMS } from '../engine/params.ts';
import { measuredConfidence, type AccuracyReport } from '../engine/accuracy.ts';
import type { Warning } from '../engine/safety.ts';
import { dayWindow, type SkyWord } from '../engine/sun.ts';
import type { UvPeak } from '../engine/uv.ts';
import { ACTIVITIES, type Activity, type Confidence, type HourVerdict, type NoteKind, type SpotDay, type SunMoment, type Verdict, type VerdictKind } from '../engine/verdict.ts';
import { waterFresh } from '../engine/water.ts';
import type { WindRelation } from '../engine/wind.ts';
import { payloadDays, romeDate } from '../data/forecast-payload.ts';
import type { AlgaeSample, Spot, WaterSample } from '../types.ts';
import { cap, num1, SEA_NAME, seaWord, windName, windText, type Lang, type Sea } from './i18n.ts';

// --- Scelte iniziali ---

const BATH_MONTHS = [6, 7, 8, 9];

const dateFormats = new Map<string, Intl.DateTimeFormat>();

function dateFormat(locale: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = locale + JSON.stringify(opts);
  let f = dateFormats.get(key);
  if (!f) dateFormats.set(key, (f = new Intl.DateTimeFormat(locale, opts)));
  return f;
}

const localeOf = (lang: Lang) => (lang === 'it' ? 'it-IT' : 'en-GB');

function romeParts(now: Date): { month: number; hour: number; minute: number } {
  const parts = dateFormat('en-GB', { timeZone: 'Europe/Rome', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { month: get('month'), hour: get('hour'), minute: get('minute') };
}

export function defaultActivity(now: Date): Activity {
  return BATH_MONTHS.includes(romeParts(now).month) ? 'bath' : 'calm';
}

export function defaultDay(now: Date): 0 | 1 {
  return romeParts(now).hour >= dayWindow(romeDate(now)).toHour ? 1 : 0;
}

// --- Scelte nell'indirizzo (?giorno=domani&attivita=bagno&lingua=en; dal terzo giorno la data, 2026-12-13) ---

function dayOf(g: string | null, now: Date): number {
  if (g === 'oggi') return 0;
  if (g === 'domani') return 1;
  const i = g ? payloadDays(now).indexOf(g) : -1;
  return i >= 0 ? i : defaultDay(now);
}

const ACTIVITY_SLUG: Record<Activity, string> = {
  bath: 'bagno',
  calm: 'mare-calmo',
  waves: 'mareggiata',
  walk: 'passeggiata',
  caves: 'grotte',
  sun: 'alba-tramonto',
  surf: 'surf',
  kite: 'kite',
};

function readActivity(slug: string | null): Activity | null {
  return ACTIVITIES.find((a) => ACTIVITY_SLUG[a] === slug) ?? null;
}

export function readChoice(search: string, now: Date): { day: number; activity: Activity } {
  const p = new URLSearchParams(search);
  return {
    day: dayOf(p.get('giorno'), now),
    activity: readActivity(p.get('attivita')) ?? defaultActivity(now),
  };
}

export function choiceQuery(day: number, activity: Activity, lang: Lang | null = null, now: Date = new Date()): string {
  const g = day === 0 ? 'oggi' : day === 1 ? 'domani' : romeDate(now, day);
  return `?giorno=${g}&attivita=${ACTIVITY_SLUG[activity]}${lang ? `&lingua=${lang}` : ''}`;
}

// --- Date e link ---

export function timeLabel(iso: string): string {
  const { hour, minute } = romeParts(new Date(iso));
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function weekday(date: string, lang: Lang, style: 'long' | 'short'): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return dateFormat(localeOf(lang), { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

function dayWord(day: number, lang: Lang = 'it', now: Date = new Date()): string {
  if (day === 0) return lang === 'it' ? 'Oggi' : 'Today';
  if (day === 1) return lang === 'it' ? 'Domani' : 'Tomorrow';
  const w = cap(weekday(romeDate(now, day), lang, 'long'));
  return lang === 'it' ? w : `On ${w}`;
}

export function dayChip(day: number, lang: Lang = 'it', now: Date = new Date()): string {
  if (day < 2) return dayWord(day, lang, now);
  const date = romeDate(now, day);
  return `${cap(weekday(date, lang, 'short'))} ${Number(date.slice(8))}`;
}

export function chipMonth(day: number, lang: Lang = 'it', now: Date = new Date()): string {
  if (day < 2) return '';
  const [y, m, d] = romeDate(now, day).split('-').map(Number) as [number, number, number];
  return dateFormat(localeOf(lang), { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function dayLabel(date: string, lang: Lang = 'it'): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return dateFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

// --- Qualità dell'acqua (ARPA Puglia) ---

export function shortDate(date: string, lang: Lang = 'it'): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return dateFormat(localeOf(lang), { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function waterText(w: WaterSample, lang: Lang = 'it'): string {
  const when = shortDate(w.date, lang);
  if (lang === 'en') return w.ok ? `Water within limits (ARPA, ${when})` : `Water over limits (ARPA, ${when})`;
  return w.ok ? `Acqua nella norma (ARPA, ${when})` : `Acqua fuori norma (ARPA, ${when})`;
}

const SAMPLING_MONTHS = [4, 5, 6, 7, 8, 9];

export function waterLine(w: WaterSample | undefined, day: string, lang: Lang = 'it'): { ok: boolean; text: string } | null {
  if (!w || (w.ok && !waterFresh(w, day))) return null;
  return { ok: w.ok, text: waterText(w, lang) };
}

export function waterSummary(samples: (WaterSample | undefined)[], day: string, lang: Lang = 'it'): string | null {
  const old = samples.filter((w): w is WaterSample => !!w && w.ok && !waterFresh(w, day));
  const last = old.map((w) => w.date).sort().at(-1);
  if (!last) return null;
  const [y, m] = last.split('-').map(Number) as [number, number];
  const month = dateFormat(localeOf(lang), { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 15)));
  const off = !SAMPLING_MONTHS.includes(Number(day.slice(5, 7)));
  if (lang === 'en') return `Water within limits at the last ARPA tests, in ${month}.${off ? ' Testing resumes in spring.' : ''}`;
  return `Acqua nella norma alle ultime analisi ARPA, di ${month}.${off ? ' Riprendono in primavera.' : ''}`;
}

export function algaeText(a: AlgaeSample, lang: Lang = 'it'): string {
  const km = a.km < 1 ? (lang === 'it' ? 'qui vicino' : 'close by') : lang === 'it' ? `a ${num1(a.km, lang)}\u00a0km` : `${num1(a.km, lang)}\u00a0km away`;
  const when = shortDate(a.date, lang);
  return lang === 'it' ? `Alga tossica abbondante ${km} (ARPA, ${when}): evita di stare a lungo in acqua e sugli scogli bagnati.` : `Lots of toxic algae ${km} (ARPA, ${when}). Avoid long swims and wet rocks.`;
}

export function closedNote(names: string[], lang: Lang = 'it'): string {
  if (!names.length) return '';
  const and = lang === 'it' ? ' e ' : ' and ';
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')}${and}${names[names.length - 1]}`;
  return lang === 'it' ? `Bagno sconsigliato a ${list}: analisi ARPA recente fuori norma.` : `Swimming not advised at ${list}: a recent ARPA water test was over the limits.`;
}

export function updatedLabel(iso: string, now: Date, lang: Lang = 'it'): string {
  const fetched = romeDate(new Date(iso));
  const time = timeLabel(iso);
  const it = lang === 'it';
  if (fetched === romeDate(now)) return it ? `Aggiornato alle ${time}.` : `Updated at ${time}.`;
  if (fetched === romeDate(now, -1)) return it ? `Aggiornato ieri alle ${time}.` : `Updated yesterday at ${time}.`;
  return it ? `Aggiornato ${dayLabel(fetched, lang)} alle ${time}.` : `Updated ${dayLabel(fetched, lang)} at ${time}.`;
}

export function directionsUrl(spot: Spot): string {
  return `https://www.google.com/maps/search/?api=1&query=${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}`;
}

// --- Riquadri e spiagge ---

export function waveTexture(m: number): 0 | 1 | 2 {
  if (m < PARAMS.seaStateM.slight) return 0;
  if (m < PARAMS.seaStateM.rough) return 1;
  return 2;
}

// --- Metri al decimo senza superare il limite della classe mostrata accanto (0,48 m → 0,4, non 0,5) ---

const LIMITS = [PARAMS.seaStateM.slight, PARAMS.seaStateM.rough, PARAMS.seaStateM.veryRough];

export function waveNum(m: number, lang: Lang = 'it'): string {
  const r = Math.round(m * 10) / 10;
  const crosses = LIMITS.some((t) => m < t && r >= t);
  return num1(crosses ? Math.floor(m * 10) / 10 : r, lang);
}

export function duelWave(m: number, lang: Lang = 'it'): string {
  return m < 0.05 ? `<${num1(0.1, lang)}` : waveNum(m, lang);
}

export function waveText(m: number, lang: Lang = 'it'): string {
  if (m < 0.05) return lang === 'it' ? `sotto ${num1(0.1, lang)}\u00a0m` : `under ${num1(0.1, lang)}\u00a0m`;
  return `${waveNum(m, lang)}\u00a0m`;
}

export function resortsText(n: number | undefined, lang: Lang = 'it'): string | null {
  if (!n) return null;
  if (lang === 'en') return n === 1 ? '1\u00a0beach club nearby' : `${n}\u00a0beach clubs nearby`;
  return n === 1 ? '1\u00a0lido vicino' : `${n}\u00a0lidi vicini`;
}

const WIND_SIDE: Record<Lang, Record<WindRelation, string>> = {
  it: { 'dal mare': 'dal mare', 'da terra': 'da terra', 'di lato': 'di lato' },
  en: { 'dal mare': 'onshore', 'da terra': 'offshore', 'di lato': 'cross-shore' },
};

function inWindow(d: SpotDay): SpotDay['hours'] {
  const w = d.window;
  if (!w) return d.hours;
  return d.hours.filter((h) => Number(h.time.slice(11, 13)) >= w.from && Number(h.time.slice(11, 13)) < w.to);
}

function spanText(w: { from: number; to: number }, lang: Lang): string {
  return lang === 'it' ? `dalle ${w.from} alle ${w.to}` : `${w.from}:00–${w.to}:00`;
}

function mainRelation(d: SpotDay): WindRelation | null {
  const counts = new Map<WindRelation, number>();
  for (const h of inWindow(d)) counts.set(h.wind, (counts.get(h.wind) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function spotLine(d: SpotDay, lang: Lang = 'it', activity: Activity = 'calm'): string {
  const wind = `${lang === 'it' ? 'vento' : 'wind'} ${Math.round(d.windKmh)}\u00a0km/h`;
  if (activity === 'walk') return wind;
  if (activity === 'surf') {
    const rel = mainRelation(d);
    const sea = spotLine(d, lang);
    return rel ? `${sea}, ${lang === 'it' ? 'vento' : 'wind'} ${WIND_SIDE[lang][rel]}` : sea;
  }
  if (activity === 'kite') {
    const rel = mainRelation(d);
    const span = d.window ? `, ${spanText(d.window, lang)}` : '';
    return `${rel ? `${wind}, ${WIND_SIDE[lang][rel]}` : wind}${span}`;
  }
  if (activity === 'sun' && d.sun) {
    const what = d.side === 'adriatico' ? (lang === 'it' ? 'alba' : 'sunrise') : lang === 'it' ? 'tramonto' : 'sunset';
    if (d.sun.past) return lang === 'en' ? `${what} already over` : `${what} già ${d.side === 'adriatico' ? 'passata' : 'passato'}`;
    return `${what}, ${SKY[lang][d.sun.sky]}`;
  }
  const word = seaWord(d.localWaveM, lang);
  if (lang === 'en') return d.localWaveM < 0.1 ? `${word} sea` : `${word} sea, ${waveNum(d.localWaveM, lang)}\u00a0m waves`;
  return d.localWaveM < 0.1 ? `mare ${word}` : `mare ${word}, onda ${waveNum(d.localWaveM, lang)}\u00a0m`;
}

// --- Cielo e vento in parole ---

export const SKY: Record<Lang, Record<SkyWord, string>> = {
  it: { sereno: 'cielo sereno', 'quasi-sereno': 'quasi sereno', 'parz-nuvoloso': 'parzialmente nuvoloso', 'molto-nuvoloso': 'molto nuvoloso', coperto: 'cielo coperto', pioggia: 'pioggia' },
  en: { sereno: 'clear sky', 'quasi-sereno': 'mostly clear', 'parz-nuvoloso': 'partly cloudy', 'molto-nuvoloso': 'mostly cloudy', coperto: 'overcast', pioggia: 'rain' },
};

export function windWord(kmh: number, lang: Lang = 'it'): string {
  const w = PARAMS.windWordKmh;
  const it = lang === 'it';
  if (kmh < w.light) return it ? 'poco vento' : 'light wind';
  if (kmh < w.breezy) return it ? 'ventilato' : 'breezy';
  if (kmh < w.windy) return it ? 'ventoso' : 'windy';
  return it ? 'vento forte' : 'strong wind';
}

const SKY_WORD: Record<Lang, string[]> = {
  it: ['sereno', 'quasi sereno', 'nuvole sparse', 'coperto'],
  en: ['clear sky', 'mostly clear', 'partly cloudy', 'overcast'],
};

export function tempsLine(v: Verdict, lang: Lang = 'it'): string {
  const air = `${lang === 'it' ? 'Aria' : 'Air'} ${Math.round(v.temps.airC)}°`;
  const water = v.temps.seaC === null ? '' : `, ${lang === 'it' ? 'acqua' : 'water'} ${Math.round(v.temps.seaC)}°`;
  return `${air}${water}${v.temps.sky === null ? '' : `, ${SKY_WORD[lang][v.temps.sky]}`}.`;
}

export function uvLine(p: UvPeak | null, lang: Lang = 'it'): string {
  if (!p) return '';
  const level = p.max >= PARAMS.uvExtreme ? 2 : p.max >= PARAMS.uvVeryHigh ? 1 : 0;
  const when = hoursText(p.fromHour === p.toHour ? [p.fromHour] : [p.fromHour, p.toHour], lang);
  if (lang === 'it') return `UV ${['alto', 'molto alto', 'estremo'][level]} (${p.max}) ${when}: crema solare, cappello e ombra.`;
  return `${['High', 'Very high', 'Extreme'][level]} UV (${p.max}) ${when}: sunscreen, hat and shade.`;
}

function isRough(day: number): boolean {
  return day >= PARAMS.preciseDays;
}

export function confidenceText(c: Confidence, lang: Lang = 'it', day = 0, activity: Activity = 'calm'): string {
  if (isRough(day)) {
    return lang === 'it'
      ? `Previsione indicativa: a più di ${PARAMS.preciseDays}\u00a0giorni può cambiare. Ricontrolla il giorno prima.`
      : `Rough forecast: more than ${PARAMS.preciseDays}\u00a0days ahead it can still change, so check again the day before.`;
  }
  if (activity === 'sun') {
    return lang === 'it' ? 'Le nuvole sono difficili da prevedere: ricontrolla il giorno stesso.' : 'Clouds are hard to forecast, so check again on the day.';
  }
  if (lang === 'en') {
    if (c === 'alta') return 'Reliable forecast: two weather models agree.';
    if (c === 'media') return 'Fairly reliable forecast: the weather models differ a little.';
    return 'Uncertain forecast: the weather models disagree about the wind. Check again later.';
  }
  if (c === 'alta') return 'Previsione affidabile: due modelli meteo dicono la stessa cosa.';
  if (c === 'media') return 'Previsione abbastanza affidabile: i modelli meteo differiscono un po’.';
  return 'Previsione incerta: i modelli meteo non concordano sul vento. Ricontrolla più tardi.';
}

export function confidenceLine(
  models: Confidence,
  report: (Pick<AccuracyReport, 'to' | 'days' | 'byActivity'> & Partial<Pick<AccuracyReport, 'byActivityConfidence'>>) | null,
  activity: Activity,
  day: number,
  lang: Lang = 'it',
): { level: Confidence | 'indicativa'; short: string; text: string } {
  const m = activity === 'sun' ? null : measuredConfidence(report ? { byActivityConfidence: {}, ...report } : null, activity, day, models);
  const it = lang === 'it';
  if (!m || !report) {
    const level = isRough(day) ? 'indicativa' : models;
    const text = confidenceText(models, lang, day, activity);
    const short = activity === 'sun' && level !== 'indicativa' ? (it ? 'Nuvole difficili da prevedere' : 'Clouds are hard to forecast') : text.slice(0, text.indexOf(':'));
    return { level, short, text };
  }
  const to = shortDate(report.to, lang);
  if (!it) {
    const head = m.level === 'alta' ? 'Reliable forecast' : m.level === 'media' ? 'Fairly reliable forecast' : 'Uncertain forecast';
    const tail = m.level === 'bassa' ? (day === 1 ? ' Check again later.' : ' Check again the day before.') : '';
    return { level: m.level, short: `${head}: right ${m.pct} times out of 100`, text: `${head}: in the ${report.days} days to ${to}, forecasts like this one matched the same-day forecast ${m.pct} times out of 100.${tail}` };
  }
  const head = m.level === 'alta' ? 'Previsione affidabile' : m.level === 'media' ? 'Previsione abbastanza affidabile' : 'Previsione incerta';
  const tail = m.level === 'bassa' ? (day === 1 ? ' Ricontrolla più tardi.' : ' Ricontrolla il giorno prima.') : '';
  const al = /^(1|8|11)\s/.test(to) ? 'all’' : 'al ';
  return { level: m.level, short: `${head}: giusta ${m.pct} volte su 100`, text: `${head}: nei ${report.days} giorni fino ${al}${to}, previsioni come questa sono state confermate il giorno stesso ${m.pct} volte su 100.${tail}` };
}

const HEADING: Record<Lang, Record<Activity, [string, string]>> = {
  it: {
    bath: ['Dove andare', 'Il mare più calmo, per una passeggiata'],
    calm: ['Dove andare', 'Le spiagge più riparate'],
    waves: ['Dove guardarle, da lontano', 'Il mare più mosso'],
    walk: ['Dove passeggiare', 'I posti meno ventosi'],
    caves: ['Da dove partono le barche', 'Il mare meno mosso'],
    sun: ['Dove guardarlo', 'Dove guardarlo'],
    surf: ['Le onde più grandi', 'Le onde più grandi'],
    kite: ['Spiagge di sabbia per il kite', 'Le spiagge con più vento'],
  },
  en: {
    bath: ['Where to go', 'The calmest sea, for a walk'],
    calm: ['Where to go', 'The most sheltered beaches'],
    waves: ['Where to watch, from a distance', 'The roughest sea'],
    walk: ['Where to walk', 'The least windy places'],
    caves: ['Where the boats leave from', 'The calmest sea'],
    sun: ['Where to watch it', 'Where to watch it'],
    surf: ['The biggest waves', 'The biggest waves'],
    kite: ['Sandy beaches for kitesurfing', 'The windiest beaches'],
  },
};

export function spotsHeading(kind: VerdictKind, activity: Activity, lang: Lang = 'it'): string {
  return HEADING[lang][activity][kind === 'nessuno' ? 1 : 0];
}

export function cardSpotLine(kind: VerdictKind, activity: Activity, name: string, lang: Lang = 'it'): string {
  const label = kind === 'nessuno' ? spotsHeading(kind, activity, lang) : lang === 'it' ? 'Dove' : 'Where';
  return `${label}: ${name}`;
}

// --- Cosa fa ogni attività, in una riga ---

const HINT: Record<Lang, Record<Activity, string>> = {
  it: {
    bath: 'Mare calmo, aria e acqua non troppo fredde, niente temporali.',
    calm: 'Il mare più piatto: per SUP, canoa, snorkeling e bambini.',
    waves: 'Le onde più grandi, da guardare da lontano.',
    walk: 'La costa con meno vento, senza temporali.',
    caves: 'Il mare più calmo vicino ai porti delle gite in barca.',
    sun: 'Alba sull’Adriatico e tramonto sullo Ionio, dove il cielo è più libero.',
    surf: 'Dove sono le onde più grandi, ogni quanto arrivano e da dove soffia il vento.',
    kite: 'Spiagge di sabbia con vento forte e regolare, mai da terra.',
  },
  en: {
    bath: 'Calm sea, air and water that are not too cold, and no thunderstorms.',
    calm: 'The flattest sea, for SUP, canoeing, snorkeling and children.',
    waves: 'The biggest waves, to watch from a safe distance.',
    walk: 'The coast with the least wind and no thunderstorms.',
    caves: 'The calmest sea near the ports where boat trips leave.',
    sun: 'Sunrise over the Adriatic and sunset over the Ionian, where the sky is clearest.',
    surf: 'Where the biggest waves are, how often they come and where the wind blows from.',
    kite: 'Sandy beaches with strong, steady wind, never blowing offshore.',
  },
};

export function activityHint(activity: Activity, lang: Lang = 'it'): string {
  return HINT[lang][activity];
}

// --- Frase del verdetto e motivo ---

const SEA_IN: Record<Sea, string> = { ionio: 'sullo Ionio', adriatico: 'sull’Adriatico' };
const SEA_THE: Record<Sea, string> = { ionio: 'lo Ionio', adriatico: 'l’Adriatico' };

type Sentences = Record<VerdictKind, (d: string, sea: string, time: string) => string>;

const SENTENCE: Record<Lang, Record<Activity, Sentences>> = {
  it: {
    bath: { ionio: (d, s) => `${d} vai ${s}.`, adriatico: (d, s) => `${d} vai ${s}.`, entrambi: (d) => `${d} vanno bene tutti e due i mari.`, nessuno: (d) => `${d} niente bagno.` },
    calm: { ionio: (d, s) => `${d} il mare più calmo è ${s}.`, adriatico: (d, s) => `${d} il mare più calmo è ${s}.`, entrambi: (d) => `${d} vanno bene tutti e due i mari.`, nessuno: (d) => `${d} mare mosso o vento forte su tutti e due i lati.` },
    waves: { ionio: (d, s) => `${d} le onde più grandi sono ${s}.`, adriatico: (d, s) => `${d} le onde più grandi sono ${s}.`, entrambi: (d) => `${d} onde simili su tutti e due i mari.`, nessuno: (d) => `${d} niente mareggiata: il mare è tranquillo.` },
    walk: { ionio: (d, s) => `${d} per passeggiare meglio ${s}.`, adriatico: (d, s) => `${d} per passeggiare meglio ${s}.`, entrambi: (d) => `${d} si passeggia bene su tutte e due le coste.`, nessuno: (d) => `${d} vento forte o temporali: brutta giornata per passeggiare.` },
    caves: { ionio: (d, s) => `${d} per le grotte vai ${s}.`, adriatico: (d, s) => `${d} per le grotte vai ${s}.`, entrambi: (d) => `${d} mare buono per le grotte su tutti e due i lati.`, nessuno: (d) => `${d} mare mosso: le gite alle grotte potrebbero non partire.` },
    sun: { ionio: (d, _s, t) => `${d} meglio il tramonto sullo Ionio, alle ${t}.`, adriatico: (d, _s, t) => `${d} meglio l’alba sull’Adriatico, alle ${t}.`, entrambi: (d) => `${d} stesso cielo all’alba e al tramonto.`, nessuno: (d) => `${d} sole coperto all’alba e al tramonto.` },
    surf: { ionio: (d, s) => `${d} onde più grandi ${s}.`, adriatico: (d, s) => `${d} onde più grandi ${s}.`, entrambi: (d) => `${d} onde simili sui due mari.`, nessuno: (d) => `${d} onde troppo piccole su tutti e due i mari.` },
    kite: { ionio: (d, s) => `${d} per il kite vai ${s}.`, adriatico: (d, s) => `${d} per il kite vai ${s}.`, entrambi: (d) => `${d} vento buono per il kite su tutti e due i mari.`, nessuno: (d) => `${d} niente vento giusto per il kite.` },
  },
  en: {
    bath: { ionio: (d, s) => `${d}, go to the ${s}.`, adriatico: (d, s) => `${d}, go to the ${s}.`, entrambi: (d) => `${d} both seas are fine.`, nessuno: (d) => `${d}, no swimming.` },
    calm: { ionio: (d, s) => `${d} the calmest sea is the ${s}.`, adriatico: (d, s) => `${d} the calmest sea is the ${s}.`, entrambi: (d) => `${d} both seas are fine.`, nessuno: (d) => `${d} rough sea or strong wind on both sides.` },
    waves: { ionio: (d, s) => `${d} the biggest waves are on the ${s}.`, adriatico: (d, s) => `${d} the biggest waves are on the ${s}.`, entrambi: (d) => `${d} the waves are similar on both seas.`, nessuno: (d) => `${d} the sea is quiet, with no big waves.` },
    walk: { ionio: (d, s) => `${d} the ${s} coast is better for a walk.`, adriatico: (d, s) => `${d} the ${s} coast is better for a walk.`, entrambi: (d) => `${d} both coasts are good for a walk.`, nessuno: (d) => `${d}, strong wind or thunderstorms make it a bad day for a walk.` },
    caves: { ionio: (d, s) => `${d}, go to the ${s} side for the caves.`, adriatico: (d, s) => `${d}, go to the ${s} side for the caves.`, entrambi: (d) => `${d} the sea is fine for the caves on both sides.`, nessuno: (d) => `${d} the sea is rough, so cave boat trips may not run.` },
    sun: { ionio: (d, _s, t) => `${d} the sunset over the Ionian looks better, at ${t}.`, adriatico: (d, _s, t) => `${d} the sunrise over the Adriatic looks better, at ${t}.`, entrambi: (d) => `${d} the same sky at sunrise and sunset.`, nessuno: (d) => `${d} the sun is hidden at both sunrise and sunset.` },
    surf: { ionio: (d, s) => `${d} the biggest waves are on the ${s}.`, adriatico: (d, s) => `${d} the biggest waves are on the ${s}.`, entrambi: (d) => `${d} the waves are similar on both seas.`, nessuno: (d) => `${d} the waves are too small on both seas.` },
    kite: { ionio: (d, s) => `${d}, go to the ${s} for kitesurfing.`, adriatico: (d, s) => `${d}, go to the ${s} for kitesurfing.`, entrambi: (d) => `${d} both seas have good wind for kitesurfing.`, nessuno: (d) => `${d} there is no good wind for kitesurfing.` },
  },
};

const SEA_FOR: Record<Activity, Record<Sea, string>> = {
  bath: SEA_IN,
  calm: SEA_THE,
  waves: SEA_IN,
  walk: SEA_THE,
  caves: SEA_IN,
  sun: SEA_IN,
  surf: SEA_IN,
  kite: SEA_IN,
};

export function verdictSentence(kind: VerdictKind, activity: Activity, day: number, lang: Lang = 'it', now: Date = new Date(), sun: Verdict['sun'] = null): string {
  const d = dayWord(day, lang, now);
  if (activity === 'sun' && kind === 'nessuno' && sun?.rise?.past) {
    const it = lang === 'it';
    if (sun.set?.past) return it ? `${d} alba e tramonto sono già passati: guarda domani.` : `${d} sunrise and sunset are over: look at tomorrow.`;
    return it ? `${d} nuvole al tramonto.` : `${d} clouds at sunset.`;
  }
  const sea = kind === 'ionio' || kind === 'adriatico' ? (lang === 'it' ? SEA_FOR[activity][kind] : SEA_NAME.en[kind]) : '';
  const moment = kind === 'ionio' ? sun?.set : kind === 'adriatico' ? sun?.rise : null;
  const time = moment ? timeLabel(new Date(moment.ms).toISOString()) : '';
  return SENTENCE[lang][activity][kind](d, sea, time);
}

// --- Titolo: per il mare piatto senza mare buono dice la causa su ogni mare ---

export function headline(v: Verdict, day: number, lang: Lang = 'it', now: Date = new Date()): string {
  const plain = verdictSentence(v.kind, v.activity, day, lang, now, v.sun);
  if (v.activity !== 'calm' || v.kind !== 'nessuno' || v.note) return plain;
  const it = lang === 'it';
  const cause = (s: Sea) => (v.sides[s].typicalWaveM >= PARAMS.seaStateM.slight ? 'sea' : v.sides[s].typicalWindKmh >= PARAMS.paddleMaxWindKmh ? 'wind' : null);
  const a = cause('adriatico');
  const i = cause('ionio');
  if (!a || !i) return plain;
  const what = (c: 'sea' | 'wind') => (c === 'sea' ? (it ? 'mare mosso' : 'rough sea') : it ? 'vento forte' : 'strong wind');
  const d = dayWord(day, lang, now);
  if (a === i) return it ? `${d} ${what(a)} su tutti e due i mari.` : `${d} ${what(a)} on both seas.`;
  return it ? `${d} ${what(i)} ${SEA_IN.ionio} e ${what(a)} ${SEA_IN.adriatico}.` : `${d} ${what(i)} on the Ionian and ${what(a)} on the Adriatic.`;
}

const NOTE: Record<Lang, Record<NoteKind, string>> = {
  it: { pioggia: 'Pioggia prevista.', freddo: 'Troppo freddo per il bagno.', temporali: 'Temporali previsti.' },
  en: { pioggia: 'Rain expected.', freddo: 'Too cold for a swim.', temporali: 'Thunderstorms expected.' },
};

export function explain(v: Verdict, lang: Lang = 'it'): string {
  const it = lang === 'it';
  if (v.activity === 'sun') return sunText(v, lang);
  const wind = windText(v.wind, lang);
  const turns = v.windLater && windName(v.windLater.name, lang) !== windName(v.wind.name, lang) ? windName(v.windLater.name, lang) : null;
  const later = turns ? (it ? ` Nel pomeriggio gira a ${turns}.` : ` In the afternoon it turns to ${turns}.`) : '';
  const note = v.note ? `${NOTE[lang][v.note]} ` : '';
  if (v.activity === 'walk') return `${note}${wind}.${later}`;
  const surf = v.activity === 'surf';
  const bestSea: Sea | null = v.kind === 'entrambi' ? (surf ? (v.sides.adriatico.typicalWaveM >= v.sides.ionio.typicalWaveM ? 'adriatico' : 'ionio') : v.sides.adriatico.score >= v.sides.ionio.score ? 'adriatico' : 'ionio') : v.kind === 'nessuno' ? null : v.kind;
  const period = surf && bestSea ? v.sides[bestSea].typicalPeriodS : null;
  const every = period ? (it ? ` Un’onda ogni ${period}\u00a0secondi: ${periodWord(period, lang)}.` : ` One wave every ${period}\u00a0seconds: ${periodWord(period, lang)}.`) : '';
  const flat = surf && v.kind === 'nessuno' ? surfNote(v, lang) : '';
  const top = v.activity === 'kite' && bestSea ? v.sides[bestSea] : undefined;
  const span = top?.window ? (it ? ` Vento giusto ${spanText(top.window, lang)}.` : ` Good wind from ${top.window.from}:00 to ${top.window.to}:00.`) : '';
  const windy = v.activity === 'calm' && v.kind === 'nessuno' && Math.max(v.sides.adriatico.typicalWindKmh, v.sides.ionio.typicalWindKmh) >= PARAMS.paddleMaxWindKmh;
  const calmSeas = (['adriatico', 'ionio'] as const).filter((s) => v.sides[s].typicalWaveM < PARAMS.seaStateM.slight);
  const calmWhere = calmSeas.length === 2 ? (it ? 'il mare è calmo' : 'the sea is calm') : calmSeas[0] ? (it ? `mare calmo ${SEA_IN[calmSeas[0]]}` : `calm sea on the ${SEA_NAME.en[calmSeas[0]]}`) : '';
  const paddle = windy
    ? it
      ? ` Vento da ${PARAMS.paddleMaxWindKmh}\u00a0km/h in su: niente SUP e canoa${calmWhere ? `; per snorkeling e bambini ${calmWhere}` : ''}.`
      : ` Wind of ${PARAMS.paddleMaxWindKmh}\u00a0km/h or more: no SUP or canoeing${calmWhere ? `; for snorkelling and children, ${calmWhere}` : ''}.`
    : '';
  const skipper = v.activity === 'caves' ? (it ? ' Il percorso lo decide lo skipper in base al mare.' : ' The skipper picks the route to suit the sea.') : '';
  if ((v.kind !== 'ionio' && v.kind !== 'adriatico') || v.wind.kmh < PARAMS.lightWindKmh) return `${note}${wind}.${later}${paddle}${skipper}${every}${flat}${span}`;
  const counts = new Map<string, number>();
  for (const d of v.sides[v.kind].best) for (const h of inWindow(d)) counts.set(h.wind, (counts.get(h.wind) ?? 0) + 1);
  const rel = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (it) {
    const how = rel === 'da terra' ? 'arriva da terra' : rel === 'di lato' ? 'soffia di lato' : 'arriva dal mare';
    return `${note}${wind}: ${SEA_IN[v.kind]} ${how}.${later}${paddle}${skipper}${every}${span}`;
  }
  const how = rel === 'da terra' ? 'it blows from the land' : rel === 'di lato' ? 'it blows along the coast' : 'it blows from the sea';
  return `${note}${wind}: on the ${SEA_NAME.en[v.kind]} ${how}.${later}${paddle}${skipper}${every}${span}`;
}

// --- Ritmo dell'onda: sotto 9 s da vento vicino, 9-12 medio, da 13 lungo (Rapture Surfcamps, Surf-Forecast.com) ---

export function periodWord(s: number, lang: Lang = 'it'): string {
  if (lang === 'it') return s < 9 ? 'onda corta, da vento vicino' : s < 13 ? 'onda media' : 'onda lunga';
  return s < 9 ? 'short wind swell' : s < 13 ? 'medium-period swell' : 'groundswell';
}

function surfNote(v: Verdict, lang: Lang): string {
  const s: Sea = v.sides.adriatico.typicalWaveM > v.sides.ionio.typicalWaveM ? 'adriatico' : 'ionio';
  const { typicalWaveM: m, typicalPeriodS: p } = v.sides[s];
  if (m < 0.05) return '';
  if (lang === 'it') return ` Onde di ${waveText(m, lang)} ${SEA_IN[s]}${p ? `, una ogni ${p}\u00a0secondi` : ''}.`;
  return ` Waves of ${waveText(m, lang)} on the ${SEA_NAME.en[s]}${p ? `, one every ${p}\u00a0seconds` : ''}.`;
}

function sunText(v: Verdict, lang: Lang): string {
  const it = lang === 'it';
  const part = (m: SunMoment | null | undefined, rise: boolean) => {
    if (!m) return '';
    if (m.past) {
      if (it) return rise ? 'Alba già passata.' : 'Tramonto già passato.';
      return rise ? 'Sunrise already over.' : 'Sunset already over.';
    }
    const sky = SKY[lang][m.sky];
    if (it) return rise ? `Alba sull’Adriatico: ${sky}.` : `Tramonto sullo Ionio: ${sky}.`;
    return rise ? `Sunrise over the Adriatic: ${sky}.` : `Sunset over the Ionian: ${sky}.`;
  };
  return [part(v.sun?.rise, true), part(v.sun?.set, false)].filter(Boolean).join(' ');
}

// --- Ora per ora ---

const HOUR_PHRASE: Record<Lang, Record<VerdictKind, (a: Activity) => string>> = {
  it: {
    ionio: (a) => (a === 'waves' || a === 'surf' ? 'onde più grandi sullo Ionio' : 'meglio lo Ionio'),
    adriatico: (a) => (a === 'waves' || a === 'surf' ? 'onde più grandi sull’Adriatico' : 'meglio l’Adriatico'),
    entrambi: (a) => (a === 'waves' || a === 'surf' ? 'onde simili' : 'vanno bene tutti e due'),
    nessuno: (a) => (a === 'bath' ? 'niente bagno' : a === 'waves' ? 'mare tranquillo' : a === 'walk' ? 'vento forte o temporali' : a === 'surf' ? 'onde troppo piccole' : a === 'kite' ? 'niente vento giusto' : a === 'calm' ? 'mosso o ventoso ovunque' : 'mosso ovunque'),
  },
  en: {
    ionio: (a) => (a === 'waves' || a === 'surf' ? 'bigger waves on the Ionian' : 'Ionian is better'),
    adriatico: (a) => (a === 'waves' || a === 'surf' ? 'bigger waves on the Adriatic' : 'Adriatic is better'),
    entrambi: (a) => (a === 'waves' || a === 'surf' ? 'similar waves' : 'both are fine'),
    nessuno: (a) => (a === 'bath' ? 'no swimming' : a === 'waves' ? 'quiet sea' : a === 'walk' ? 'strong wind or storms' : a === 'surf' ? 'waves too small' : a === 'kite' ? 'no good wind' : a === 'calm' ? 'rough or windy everywhere' : 'rough everywhere'),
  },
};

export function hourPhrase(kind: VerdictKind, activity: Activity, lang: Lang = 'it'): string {
  return HOUR_PHRASE[lang][kind](activity);
}

let romeHourFormat: Intl.DateTimeFormat | null = null;

export function romeHour(now: Date): number {
  romeHourFormat ??= new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' });
  return Number(romeHourFormat.format(now));
}

export function hourSummary(hourly: HourVerdict[], activity: Activity, lang: Lang = 'it'): string | null {
  const first = hourly[0];
  if (!first) return null;
  const change = hourly.findIndex((h, i) => i > 0 && h.kind !== first.kind && hourly[i + 1] !== undefined && hourly[i + 1]?.kind !== first.kind);
  const at = hourly[change];
  if (change < 0 || !at) return null;
  const a = cap(hourPhrase(first.kind, activity, lang));
  const b = hourPhrase(at.kind, activity, lang);
  return lang === 'it' ? `${a} fino alle ${at.hour}, poi ${b}.` : `${a} until ${at.hour}:00, then ${b}.`;
}

// --- Avvisi ---

function hoursText(hours: number[], lang: Lang): string {
  const first = hours[0];
  const last = hours[hours.length - 1];
  if (first === undefined || last === undefined) return '';
  if (lang === 'en') return first === last ? `around ${first}:00` : `between ${first}:00 and ${last}:00`;
  return first === last ? `verso le ${first}` : `tra le ${first} e le ${last}`;
}

export function warningText(w: Warning, lang: Lang = 'it'): string {
  const it = lang === 'it';
  switch (w.kind) {
    case 'temporale':
      return it
        ? `Temporali possibili ${hoursText(w.hours, lang)}: al primo tuono esci dall’acqua e allontanati dalla spiaggia.`
        : `Thunderstorms possible ${hoursText(w.hours, lang)}. At the first thunder, get out of the water and leave the beach.`;
    case 'mareggiata': {
      const both = w.sides.length > 1;
      const side = w.sides[0] ?? 'adriatico';
      const waves = `${num1(w.waveM, lang)}\u00a0m`;
      if (it) {
        const where = both ? 'su tutti e due i mari' : SEA_IN[side];
        return `${w.tomorrow ? 'Domani mareggiata' : 'Mareggiata'} ${where}, onde al largo di ${waves}: stai lontano da scogli e moli.`;
      }
      const where = both ? 'on both seas' : `on the ${SEA_NAME.en[side]}`;
      return `${w.tomorrow ? 'Heavy seas tomorrow' : 'Heavy seas'} ${where}, with ${waves} waves offshore. Keep away from rocks and piers.`;
    }
    case 'risacca':
      return it
        ? `A ${w.spot} onda di ${num1(w.waveM, lang)}\u00a0m dritta verso riva: sulla sabbia possono formarsi correnti che tirano al largo. Fai il bagno vicino al bagnino.`
        : `At ${w.spot}, ${num1(w.waveM, lang)}\u00a0m waves hit the shore head-on, and on sand they can form rip currents that pull you out to sea. Swim near a lifeguard.`;
    case 'da-lontano':
      return it
        ? 'Guarda le onde da lontano, da una strada o da un belvedere: mai sugli scogli o sui moli, le onde grandi arrivano all’improvviso.'
        : 'Watch the waves from a road or a lookout, never from rocks or piers. Big waves arrive without warning.';
    case 'vento-da-terra':
      return it
        ? `Vento da terra a ${w.spot}: occhio a materassini e SUP, il vento spinge al largo.`
        : `Offshore wind at ${w.spot}. Keep inflatables and SUPs close to shore, or the wind will push them out to sea.`;
  }
}

export function shownWarnings(v: Verdict, tomorrow: Verdict | null): Warning[] {
  const out = [...v.warnings];
  const next = tomorrow?.warnings.find((w) => w.kind === 'mareggiata');
  if (next && !out.some((w) => w.kind === 'mareggiata')) out.push({ ...next, tomorrow: true });
  return out;
}

export const OFFICIAL_ALERTS_URL = 'https://protezionecivile.regione.puglia.it/messaggi-di-allerta';

export function needsOfficialLink(warnings: Warning[]): boolean {
  return warnings.some((w) => w.kind === 'temporale' || w.kind === 'mareggiata');
}
