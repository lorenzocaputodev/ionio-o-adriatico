import { PARAMS } from '../engine/params.ts';
import { formatM, pickSpots, seaState, type Activity, type Confidence, type SpotDay, type Verdict, type VerdictKind } from '../engine/verdict.ts';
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

export function answerWord(kind: VerdictKind, activity: Activity): string {
  if (kind === 'ionio') return 'Ionio.';
  if (kind === 'adriatico') return 'Adriatico.';
  if (kind === 'entrambi') return 'Tutti e due.';
  return activity === 'bath' ? 'Niente bagno.' : 'Mosso ovunque.';
}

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
  if (score >= PARAMS.minGoodScore + 20) return 'good';
  if (score >= PARAMS.minGoodScore) return 'ok';
  return 'bad';
}

export function waveTexture(m: number): 0 | 1 | 2 {
  if (m < 0.5) return 0;
  if (m < 1.25) return 1;
  return 2;
}

export function spotLine(d: SpotDay): string {
  if (d.localWaveM < 0.1) return `mare ${seaState(d.localWaveM)}`;
  return `mare ${seaState(d.localWaveM)}, onda ${formatM(d.localWaveM)} m`;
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
