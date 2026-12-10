import spotsFile from '../../data/spots.json' with { type: 'json' };
import { isPayload, romeDate, type ForecastPayload } from '../data/forecast-payload.ts';
import { FUTURE_ACTIVITIES, type FutureActivity } from '../data/votes.ts';
import { closedForBath } from '../engine/water.ts';
import { dayVerdict, type Activity, type Verdict } from '../engine/verdict.ts';
import type { PlacesFile, SpotsFile } from '../types.ts';
import { UI, type Lang, type Sea } from './i18n.ts';
import { readLang } from './lang.ts';
import { reachFrom, readBottom, readStart, type BottomFilter, type Reach, type StartChoice } from './start.ts';
import { readChoice } from './view-model.ts';

// --- Stato ---

export const file = spotsFile as SpotsFile;
export let places: PlacesFile = { generatedAt: '', source: '', spotIds: [], places: [] };
export const placesReady = import('../../data/places.json').then(
  (m) => {
    places = m.default as PlacesFile;
  },
  () => undefined,
);
export const zoneName = new Map(file.zones.map((z) => [z.id, z.name]));
export const STORE_KEY = 'previsioni-v1';
export const START_KEY = 'partenza-v1';
export const LANG_KEY = 'lingua-v1';
export const BOTTOM_KEY = 'fondo-v1';
export const VOTES_KEY = 'voti-v1';
export const FUTURE = FUTURE_ACTIVITIES;
export const SEAS: Sea[] = ['ionio', 'adriatico'];

export interface State {
  payload: ForecastPayload | null;
  status: 'loading' | 'ready' | 'stale' | 'error';
  day: number;
  activity: Activity;
  lang: Lang;
  langExplicit: boolean;
  start: StartChoice;
  bottom: BottomFilter;
  startOpen: boolean;
  startMsg: string;
  voted: FutureActivity[];
  voteMsg: 'voteThanks' | 'voteError' | null;
  shareMsg: 'shareError' | 'shareReady' | null;
  voting: FutureActivity | null;
  installHelp: boolean;
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function readVotes(): FutureActivity[] {
  try {
    const x: unknown = JSON.parse(safeGet(VOTES_KEY) ?? '[]');
    return Array.isArray(x) ? FUTURE.filter((a) => x.includes(a)) : [];
  } catch {
    return [];
  }
}

function readStored(): ForecastPayload | null {
  try {
    const raw = safeGet(STORE_KEY);
    const data: unknown = raw ? JSON.parse(raw) : null;
    return isPayload(data) ? data : null;
  } catch {
    return null;
  }
}

const langChoice = readLang(location.search, safeGet(LANG_KEY), navigator.languages ?? [navigator.language]);
export const state: State = {
  payload: readStored(),
  status: 'loading',
  ...readChoice(location.search, new Date()),
  lang: langChoice.lang,
  langExplicit: langChoice.explicit,
  start: readStart(safeGet(START_KEY)),
  bottom: readBottom(safeGet(BOTTOM_KEY)),
  startOpen: false,
  startMsg: '',
  voted: readVotes(),
  voteMsg: null,
  shareMsg: null,
  voting: null,
  installHelp: false,
};

export const t = () => UI[state.lang];
export const reach = (): Reach | null => reachFrom(places, state.start);

// --- Testo sicuro ---

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// --- Calcolo ---

export function currentVerdict(day: number = state.day): Verdict | null {
  const p = state.payload;
  if (!p) return null;
  const date = romeDate(new Date(), day);
  if (!p.days.includes(date)) return null;
  try {
    const open = state.activity === 'bath' ? file.spots.filter((s) => !closedForBath(p.water?.[s.id], date)) : file.spots;
    return dayVerdict(open, new Map(Object.entries(p.spots)), date, state.activity, p.sky ? new Map(Object.entries(p.sky)) : null, day === 0 ? Date.now() : null);
  } catch {
    return null;
  }
}
