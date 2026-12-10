import { PARAMS } from '../engine/params.ts';
import { formatM, pickSpots, seaState, windLabel, type Activity, type Confidence, type HourVerdict, type SpotDay, type Verdict, type VerdictKind } from '../engine/verdict.ts';
import { romeDate } from '../data/forecast-payload.ts';
import type { Warning } from '../engine/safety.ts';
import type { Spot } from '../types.ts';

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

// --- Parole del verdetto ---

export function confidenceText(c: Confidence): string {
  if (c === 'alta') return 'Previsione affidabile: due modelli meteo dicono la stessa cosa.';
  if (c === 'media') return 'Previsione abbastanza affidabile: i modelli meteo differiscono un po’.';
  return 'Previsione incerta: i modelli meteo non concordano sul vento. Ricontrolla più tardi.';
}

export function spotsHeading(kind: VerdictKind, activity: Activity): string {
  if (kind !== 'nessuno') return 'Dove andare';
  return activity === 'bath' ? 'Il mare più calmo, per una passeggiata' : 'Le spiagge più riparate';
}

export function suggestedSpots(v: Verdict): SpotDay[] {
  if (v.kind === 'ionio' || v.kind === 'adriatico') return v.sides[v.kind].best;
  return pickSpots(v.ranking);
}

export type Level = 'good' | 'ok' | 'bad';

export function scoreLevel(score: number): Level {
  if (score >= PARAMS.veryGoodScore) return 'good';
  if (score >= PARAMS.minGoodScore) return 'ok';
  return 'bad';
}

export function waveTexture(m: number): 0 | 1 | 2 {
  if (m < PARAMS.seaStateM.slight) return 0;
  if (m < PARAMS.seaStateM.rough) return 1;
  return 2;
}

export function spotLine(d: SpotDay): string {
  if (d.localWaveM < 0.1) return `mare ${seaState(d.localWaveM)}`;
  return `mare ${seaState(d.localWaveM)}, onda ${formatM(d.localWaveM)}\u00a0m`;
}

export function tempsLine(v: Verdict): string {
  const air = `Aria ${Math.round(v.temps.airC)}°`;
  return v.temps.seaC === null ? `${air}.` : `${air}, acqua ${Math.round(v.temps.seaC)}°.`;
}

// --- Date e link ---

export function timeLabel(iso: string): string {
  const { hour, minute } = romeParts(new Date(iso));
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function updatedLabel(iso: string, now: Date): string {
  const fetched = romeDate(new Date(iso));
  const time = timeLabel(iso);
  if (fetched === romeDate(now)) return `Aggiornato alle ${time}.`;
  if (fetched === romeDate(now, -1)) return `Aggiornato ieri alle ${time}.`;
  return `Aggiornato ${dayLabel(fetched)} alle ${time}.`;
}

export function dayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function directionsUrl(spot: Spot): string {
  return `https://www.google.com/maps/search/?api=1&query=${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}`;
}

// --- Scelte nell'indirizzo (?giorno=domani&attivita=bagno) ---

export function readChoice(search: string, now: Date): { day: 0 | 1; activity: Activity } {
  const p = new URLSearchParams(search);
  const g = p.get('giorno');
  const a = p.get('attivita');
  return {
    day: g === 'domani' ? 1 : g === 'oggi' ? 0 : defaultDay(now),
    activity: a === 'bagno' ? 'bath' : a === 'mare-calmo' ? 'calm' : defaultActivity(now),
  };
}

export function choiceQuery(day: 0 | 1, activity: Activity): string {
  return `?giorno=${day ? 'domani' : 'oggi'}&attivita=${activity === 'bath' ? 'bagno' : 'mare-calmo'}`;
}

// --- Frasi della nuova schermata ---

const SEA_IN: Record<'ionio' | 'adriatico', string> = { ionio: 'sullo Ionio', adriatico: 'sull’Adriatico' };
const SEA_THE: Record<'ionio' | 'adriatico', string> = { ionio: 'lo Ionio', adriatico: 'l’Adriatico' };

export function verdictSentence(kind: VerdictKind, activity: Activity, day: 0 | 1): string {
  const d = day ? 'Domani' : 'Oggi';
  if (kind === 'ionio' || kind === 'adriatico') {
    return activity === 'bath' ? `${d} vai ${SEA_IN[kind]}.` : `${d} il mare più calmo è ${SEA_THE[kind]}.`;
  }
  if (kind === 'entrambi') return activity === 'bath' ? `${d} vanno bene tutti e due i mari.` : `${d} i due mari sono simili.`;
  return activity === 'bath' ? `${d} niente bagno.` : `${d} mare mosso su tutti e due i lati.`;
}

export function explain(v: Verdict): string {
  const windText = windLabel(v.wind);
  const later = v.windLater ? ` Nel pomeriggio gira a ${v.windLater.name}.` : '';
  const note = v.note ? `${v.note} ` : '';
  if (v.kind !== 'ionio' && v.kind !== 'adriatico') {
    return `${note}${windText}: Ionio ${seaState(v.sides.ionio.typicalWaveM)}, Adriatico ${seaState(v.sides.adriatico.typicalWaveM)}.${later}`;
  }
  const counts = new Map<string, number>();
  for (const d of v.sides[v.kind].best) for (const h of d.hours) counts.set(h.wind, (counts.get(h.wind) ?? 0) + 1);
  const rel = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const how = rel === 'da terra' ? 'arriva da terra' : rel === 'di lato' ? 'soffia di lato' : 'arriva dal mare';
  const sea = seaState(v.sides[v.kind].typicalWaveM);
  const first = v.wind.kmh < PARAMS.lightWindKmh ? `${windText}: ${SEA_IN[v.kind]} mare ${sea}.` : `${windText}: ${SEA_IN[v.kind]} ${how}, mare ${sea}.`;
  return `${note}${first}${later}`;
}

const HOUR_PHRASE: Record<VerdictKind, (a: Activity) => string> = {
  ionio: () => 'meglio lo Ionio',
  adriatico: () => 'meglio l’Adriatico',
  entrambi: () => 'vanno bene tutti e due',
  nessuno: (a) => (a === 'bath' ? 'niente bagno' : 'mosso ovunque'),
};

export function hourPhrase(kind: VerdictKind, activity: Activity): string {
  return HOUR_PHRASE[kind](activity);
}

export function hourSummary(hourly: HourVerdict[], activity: Activity): string | null {
  const first = hourly[0];
  if (!first) return null;
  const change = hourly.findIndex((h, i) => i > 0 && h.kind !== first.kind && hourly[i + 1] !== undefined && hourly[i + 1]?.kind !== first.kind);
  const at = hourly[change];
  if (change < 0 || !at) return null;
  const a = HOUR_PHRASE[first.kind](activity);
  return `${a[0]?.toUpperCase()}${a.slice(1)} fino alle ${at.hour}, poi ${HOUR_PHRASE[at.kind](activity)}.`;
}

// --- Avvisi da mostrare: quelli del giorno, più la mareggiata di domani se oggi non c'è ---

export function shownWarnings(v: Verdict, tomorrow: Verdict | null): Warning[] {
  const out = [...v.warnings];
  const next = tomorrow?.warnings.find((w) => w.kind === 'mareggiata');
  if (next && !out.some((w) => w.kind === 'mareggiata')) out.push({ kind: 'mareggiata', text: `Domani ${next.text[0]?.toLowerCase() ?? ''}${next.text.slice(1)}` });
  return out;
}

export const OFFICIAL_ALERTS_URL = 'https://protezionecivile.regione.puglia.it/messaggi-di-allerta';

export function needsOfficialLink(warnings: Warning[]): boolean {
  return warnings.some((w) => w.kind === 'temporale' || w.kind === 'mareggiata');
}

export function duelWave(m: number): string {
  return m < 0.05 ? '<0,1' : formatM(m);
}
