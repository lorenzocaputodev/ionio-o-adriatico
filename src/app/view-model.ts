import { PARAMS } from '../engine/params.ts';
import type { Warning } from '../engine/safety.ts';
import type { Activity, Confidence, HourVerdict, NoteKind, SpotDay, Verdict, VerdictKind } from '../engine/verdict.ts';
import { payloadDays, romeDate } from '../data/forecast-payload.ts';
import type { Spot } from '../types.ts';
import { cap, num1, SEA_NAME, seaWord, windName, windText, type Lang, type Sea } from './i18n.ts';

// --- Scelte iniziali ---

export const BATH_MONTHS = [6, 7, 8, 9];
export const EVENING_HOUR = 18;

function romeParts(now: Date): { month: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { month: get('month'), hour: get('hour'), minute: get('minute') };
}

export function defaultActivity(now: Date): Activity {
  return BATH_MONTHS.includes(romeParts(now).month) ? 'bath' : 'calm';
}

export function defaultDay(now: Date): 0 | 1 {
  return romeParts(now).hour >= EVENING_HOUR ? 1 : 0;
}

// --- Scelte nell'indirizzo (?giorno=domani&attivita=bagno&lingua=en; dal terzo giorno la data, 2026-12-13) ---

function dayOf(g: string | null, now: Date): number {
  if (g === 'oggi') return 0;
  if (g === 'domani') return 1;
  const i = g ? payloadDays(now).indexOf(g) : -1;
  return i >= 0 ? i : defaultDay(now);
}

export function readChoice(search: string, now: Date): { day: number; activity: Activity } {
  const p = new URLSearchParams(search);
  const a = p.get('attivita');
  return {
    day: dayOf(p.get('giorno'), now),
    activity: a === 'bagno' ? 'bath' : a === 'mare-calmo' ? 'calm' : defaultActivity(now),
  };
}

export function choiceQuery(day: number, activity: Activity, lang: Lang | null = null, now: Date = new Date()): string {
  const g = day === 0 ? 'oggi' : day === 1 ? 'domani' : romeDate(now, day);
  return `?giorno=${g}&attivita=${activity === 'bath' ? 'bagno' : 'mare-calmo'}${lang ? `&lingua=${lang}` : ''}`;
}

// --- Date e link ---

export function timeLabel(iso: string): string {
  const { hour, minute } = romeParts(new Date(iso));
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function weekday(date: string, lang: Lang, style: 'long' | 'short'): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(lang === 'it' ? 'it-IT' : 'en-GB', { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function dayWord(day: number, lang: Lang = 'it', now: Date = new Date()): string {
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

export function dayLabel(date: string, lang: Lang = 'it'): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(lang === 'it' ? 'it-IT' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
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

export function duelWave(m: number, lang: Lang = 'it'): string {
  return m < 0.05 ? `<${num1(0.1, lang)}` : num1(m, lang);
}

export function waveText(m: number, lang: Lang = 'it'): string {
  if (m < 0.05) return lang === 'it' ? `sotto ${num1(0.1, lang)}\u00a0m` : `under ${num1(0.1, lang)}\u00a0m`;
  return `${num1(m, lang)}\u00a0m`;
}

export function spotLine(d: SpotDay, lang: Lang = 'it'): string {
  const word = seaWord(d.localWaveM, lang);
  if (lang === 'en') return d.localWaveM < 0.1 ? `${word} sea` : `${word} sea, ${num1(d.localWaveM, lang)}\u00a0m waves`;
  return d.localWaveM < 0.1 ? `mare ${word}` : `mare ${word}, onda ${num1(d.localWaveM, lang)}\u00a0m`;
}

export function tempsLine(v: Verdict, lang: Lang = 'it'): string {
  const air = `${lang === 'it' ? 'Aria' : 'Air'} ${Math.round(v.temps.airC)}°`;
  if (v.temps.seaC === null) return `${air}.`;
  return `${air}, ${lang === 'it' ? 'acqua' : 'water'} ${Math.round(v.temps.seaC)}°.`;
}

export function isRough(day: number): boolean {
  return day >= PARAMS.preciseDays;
}

export function confidenceText(c: Confidence, lang: Lang = 'it', day = 0): string {
  if (isRough(day)) {
    return lang === 'it'
      ? `Previsione indicativa: a più di ${PARAMS.preciseDays} giorni può cambiare. Ricontrolla il giorno prima.`
      : `Rough forecast: more than ${PARAMS.preciseDays} days ahead it can change. Check again the day before.`;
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

export function spotsHeading(kind: VerdictKind, activity: Activity, lang: Lang = 'it'): string {
  if (lang === 'en') {
    if (kind !== 'nessuno') return 'Where to go';
    return activity === 'bath' ? 'The calmest sea, for a walk' : 'The most sheltered beaches';
  }
  if (kind !== 'nessuno') return 'Dove andare';
  return activity === 'bath' ? 'Il mare più calmo, per una passeggiata' : 'Le spiagge più riparate';
}

// --- Frase del verdetto e motivo ---

const SEA_IN: Record<Sea, string> = { ionio: 'sullo Ionio', adriatico: 'sull’Adriatico' };
const SEA_THE: Record<Sea, string> = { ionio: 'lo Ionio', adriatico: 'l’Adriatico' };

export function verdictSentence(kind: VerdictKind, activity: Activity, day: number, lang: Lang = 'it', now: Date = new Date()): string {
  const d = dayWord(day, lang, now);
  if (lang === 'en') {
    if (kind === 'ionio' || kind === 'adriatico') {
      return activity === 'bath' ? `${d}, go to the ${SEA_NAME.en[kind]}.` : `${d} the calmest sea is the ${SEA_NAME.en[kind]}.`;
    }
    if (kind === 'entrambi') return activity === 'bath' ? `${d} both seas are fine.` : `${d} the two seas are much the same.`;
    return activity === 'bath' ? `${d}, no swimming.` : `${d} the sea is rough on both sides.`;
  }
  if (kind === 'ionio' || kind === 'adriatico') {
    return activity === 'bath' ? `${d} vai ${SEA_IN[kind]}.` : `${d} il mare più calmo è ${SEA_THE[kind]}.`;
  }
  if (kind === 'entrambi') return activity === 'bath' ? `${d} vanno bene tutti e due i mari.` : `${d} i due mari sono simili.`;
  return activity === 'bath' ? `${d} niente bagno.` : `${d} mare mosso su tutti e due i lati.`;
}

const NOTE: Record<Lang, Record<NoteKind, string>> = {
  it: { pioggia: 'Pioggia prevista.', freddo: 'Troppo freddo per il bagno.', temporali: 'Temporali previsti.' },
  en: { pioggia: 'Rain expected.', freddo: 'Too cold for a swim.', temporali: 'Thunderstorms expected.' },
};

export function explain(v: Verdict, lang: Lang = 'it'): string {
  const it = lang === 'it';
  const wind = windText(v.wind, lang);
  const later = v.windLater ? (it ? ` Nel pomeriggio gira a ${v.windLater.name}.` : ` In the afternoon it turns to ${windName(v.windLater.name, lang)}.`) : '';
  const note = v.note ? `${NOTE[lang][v.note]} ` : '';
  const io = seaWord(v.sides.ionio.typicalWaveM, lang);
  const ad = seaWord(v.sides.adriatico.typicalWaveM, lang);
  if (v.kind !== 'ionio' && v.kind !== 'adriatico') {
    return `${note}${wind}: ${SEA_NAME[lang].ionio} ${io}, ${SEA_NAME[lang].adriatico} ${ad}.${later}`;
  }
  const counts = new Map<string, number>();
  for (const d of v.sides[v.kind].best) for (const h of d.hours) counts.set(h.wind, (counts.get(h.wind) ?? 0) + 1);
  const rel = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const sea = seaWord(v.sides[v.kind].typicalWaveM, lang);
  const light = v.wind.kmh < PARAMS.lightWindKmh;
  if (it) {
    const how = rel === 'da terra' ? 'arriva da terra' : rel === 'di lato' ? 'soffia di lato' : 'arriva dal mare';
    return `${note}${wind}: ${SEA_IN[v.kind]} ${light ? '' : `${how}, `}mare ${sea}.${later}`;
  }
  const how = rel === 'da terra' ? 'it blows from the land' : rel === 'di lato' ? 'it blows along the coast' : 'it blows from the sea';
  return `${note}${wind}: on the ${SEA_NAME.en[v.kind]} ${light ? 'the sea is' : `${how} and the sea is`} ${sea}.${later}`;
}

// --- Ora per ora ---

const HOUR_PHRASE: Record<Lang, Record<VerdictKind, (a: Activity) => string>> = {
  it: {
    ionio: () => 'meglio lo Ionio',
    adriatico: () => 'meglio l’Adriatico',
    entrambi: () => 'vanno bene tutti e due',
    nessuno: (a) => (a === 'bath' ? 'niente bagno' : 'mosso ovunque'),
  },
  en: {
    ionio: () => 'Ionian is better',
    adriatico: () => 'Adriatic is better',
    entrambi: () => 'both are fine',
    nessuno: (a) => (a === 'bath' ? 'no swimming' : 'rough everywhere'),
  },
};

export function hourPhrase(kind: VerdictKind, activity: Activity, lang: Lang = 'it'): string {
  return HOUR_PHRASE[lang][kind](activity);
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
        : `Thunderstorms possible ${hoursText(w.hours, lang)}: at the first thunder, get out of the water and leave the beach.`;
    case 'mareggiata': {
      const both = w.sides.length > 1;
      const side = w.sides[0] ?? 'adriatico';
      const waves = `${num1(w.waveM, lang)}\u00a0m`;
      if (it) {
        const where = both ? 'su tutti e due i mari' : SEA_IN[side];
        return `${w.tomorrow ? 'Domani mareggiata' : 'Mareggiata'} ${where}, onde al largo di ${waves}: stai lontano da scogli e moli.`;
      }
      const where = both ? 'on both seas' : `on the ${SEA_NAME.en[side]}`;
      return `${w.tomorrow ? 'Tomorrow heavy seas' : 'Heavy seas'} ${where}, offshore waves of ${waves}: keep away from rocks and piers.`;
    }
    case 'risacca':
      return it
        ? `A ${w.spot} onda di ${num1(w.waveM, lang)}\u00a0m dritta verso riva: sulla sabbia possono formarsi correnti che tirano al largo. Fai il bagno vicino al bagnino.`
        : `At ${w.spot}, ${num1(w.waveM, lang)}\u00a0m waves hit the shore head-on: on sandy beaches rip currents can pull you out to sea. Swim near a lifeguard.`;
    case 'vento-da-terra':
      return it
        ? `Vento da terra a ${w.spot}: occhio a materassini e SUP, il vento spinge al largo.`
        : `Offshore wind at ${w.spot}: keep inflatables and SUPs close to shore, because the wind pushes them out to sea.`;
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
