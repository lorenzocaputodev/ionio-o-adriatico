import { PARAMS } from '../engine/params.ts';
import { pickSpots, type SpotDay, type Verdict } from '../engine/verdict.ts';
import type { Place, PlacesFile } from '../types.ts';
import type { Lang } from './i18n.ts';

// --- Punto di partenza: tempi in auto da una tabella pronta, posizione mai inviata ---

export const MAX_MINUTES = [15, 30, 45, 60];

export interface Reach {
  place: Place;
  maxMin: number | null;
  minutes: Map<string, number>;
}

export interface StartChoice {
  place: string | null;
  maxMin: number | null;
}

export function readStart(raw: string | null): StartChoice {
  try {
    const x: unknown = raw ? JSON.parse(raw) : null;
    if (typeof x !== 'object' || x === null) return { place: null, maxMin: null };
    const o = x as Record<string, unknown>;
    return {
      place: typeof o.place === 'string' ? o.place : null,
      maxMin: typeof o.maxMin === 'number' && MAX_MINUTES.includes(o.maxMin) ? o.maxMin : null,
    };
  } catch {
    return { place: null, maxMin: null };
  }
}

export function reachFrom(places: PlacesFile, choice: StartChoice): Reach | null {
  const place = places.places.find((p) => p.id === choice.place);
  if (!place) return null;
  const minutes = new Map<string, number>();
  places.spotIds.forEach((id, i) => {
    const m = place.minutes[i];
    if (typeof m === 'number') minutes.set(id, m);
  });
  return { place, maxMin: choice.maxMin, minutes };
}

export function nearestPlace(places: Place[], lat: number, lon: number): Place | null {
  const kmX = 111.32 * Math.cos((lat * Math.PI) / 180);
  let best: { p: Place; km: number } | null = null;
  for (const p of places) {
    const km = Math.hypot((p.lon - lon) * kmX, (p.lat - lat) * 110.574);
    if (!best || km < best.km) best = { p, km };
  }
  return best && best.km <= PARAMS.nearestPlaceMaxKm ? best.p : null;
}

// --- Spiagge consigliate entro il tempo scelto ---

function candidates(v: Verdict): SpotDay[] {
  return v.kind === 'ionio' || v.kind === 'adriatico' ? v.ranking.filter((d) => d.spot.side === v.kind) : v.ranking;
}

export function suggestedSpots(v: Verdict, reach: Reach | null = null): SpotDay[] {
  if (!reach || reach.maxMin === null) return v.kind === 'ionio' || v.kind === 'adriatico' ? v.sides[v.kind].best : pickSpots(v.ranking);
  const max = reach.maxMin;
  const near = candidates(v).filter((d) => (reach.minutes.get(d.spot.id) ?? Infinity) <= max);
  return near.length ? pickSpots(near) : [];
}

export function closestSpot(v: Verdict, reach: Reach): SpotDay | null {
  let best: SpotDay | null = null;
  for (const d of candidates(v)) {
    const m = reach.minutes.get(d.spot.id);
    if (m !== undefined && (!best || m < (reach.minutes.get(best.spot.id) ?? Infinity))) best = d;
  }
  return best;
}

// --- Testi ---

export function minutesText(m: number): string {
  if (m < 60) return `${m}\u00a0min`;
  const rest = m % 60;
  return rest ? `${Math.floor(m / 60)}\u00a0h ${rest}\u00a0min` : `${m / 60}\u00a0h`;
}

export function startLabel(reach: Reach | null, lang: Lang = 'it'): string {
  if (!reach) return lang === 'it' ? 'Da dove parti?' : 'Where are you starting from?';
  const from = lang === 'it' ? 'Da' : 'From';
  const within = lang === 'it' ? 'entro' : 'within';
  return reach.maxMin === null ? `${from} ${reach.place.name}` : `${from} ${reach.place.name}, ${within} ${minutesText(reach.maxMin)}`;
}

export function noneInReach(v: Verdict, reach: Reach, closest: SpotDay, lang: Lang = 'it'): string {
  const m = minutesText(reach.minutes.get(closest.spot.id) ?? 0);
  const max = minutesText(reach.maxMin ?? 0);
  if (lang === 'en') {
    const sea = v.kind === 'ionio' ? 'Ionian ' : v.kind === 'adriatico' ? 'Adriatic ' : '';
    return `No ${sea}beach within ${max} of ${reach.place.name}. The closest is ${closest.spot.name}, ${m} away.`;
  }
  const sea = v.kind === 'ionio' ? ' dello Ionio' : v.kind === 'adriatico' ? ' dell’Adriatico' : '';
  return `Nessuna spiaggia${sea} entro ${max} da ${reach.place.name}. La più vicina è ${closest.spot.name}, a ${m}.`;
}

export function geoErrorText(code: number, lang: Lang = 'it'): string {
  if (lang === 'en') {
    if (code === 1) return 'Location is blocked for this site: allow it from the icon next to the address and reload the page, or pick a place from the list.';
    if (code === 3) return 'Your location is taking too long: try again, or pick a place from the list.';
    return 'Your device cannot find its location (on a PC, check that location is on in the system settings): meanwhile pick a place from the list.';
  }
  if (code === 1) return 'Posizione bloccata per questo sito: permettila dal simbolo accanto all’indirizzo e ricarica la pagina, oppure scegli una località dall’elenco.';
  if (code === 3) return 'La posizione ci mette troppo ad arrivare: riprova, oppure scegli una località dall’elenco.';
  return 'Il dispositivo non trova la posizione (sul PC controlla che la posizione sia attiva nelle impostazioni del sistema): intanto scegli una località dall’elenco.';
}
