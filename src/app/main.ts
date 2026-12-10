import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import accuracyFile from '../../data/precisione.json' with { type: 'json' };
import resortsFile from '../../data/resorts.json' with { type: 'json' };
import spotsFile from '../../data/spots.json' with { type: 'json' };
import type { AccuracyReport } from '../engine/accuracy.ts';
import { isPayload, romeDate, type ForecastPayload } from '../data/forecast-payload.ts';
import { FUTURE_ACTIVITIES, type FutureActivity } from '../data/votes.ts';
import { PARAMS } from '../engine/params.ts';
import { algaeAlert, closedForBath } from '../engine/water.ts';
import { ACTIVITIES, dayVerdict, type Activity, type SpotDay, type Verdict, type VerdictKind } from '../engine/verdict.ts';
import type { AlgaeSample, PlacesFile, SpotsFile, WaterSample } from '../types.ts';
import { drawCard, type CardBox, type CardData } from './card.ts';
import { cap, SEA_NAME, seaWord, UI, zoneLabel, type Lang, type Sea } from './i18n.ts';
import { inAppBrowser, installMode, isIos, type InstallPromptEvent } from './install.ts';
import { readLang } from './lang.ts';
import { mapSvg, type SeaRole } from './map.ts';
import { dropPins, onMotionChange, playAfterRender, reducedMotion, snapshot } from './motion.ts';
import {
  bottomText,
  closestSpot,
  geoErrorText,
  MAX_MINUTES,
  minutesText,
  nearestPlace,
  noneInReach,
  noneOfBottom,
  reachFrom,
  readBottom,
  readStart,
  startLabel,
  suggestedSpots,
  type BottomFilter,
  type Reach,
  type StartChoice,
} from './start.ts';
import {
  choiceQuery,
  chipMonth,
  algaeText,
  closedNote,
  confidenceLine,
  dayChip,
  dayLabel,
  directionsUrl,
  duelWave,
  explain,
  hourPhrase,
  hourSummary,
  needsOfficialLink,
  OFFICIAL_ALERTS_URL,
  readChoice,
  shownWarnings,
  SKY,
  spotLine,
  resortsText,
  spotsHeading,
  tempsLine,
  timeLabel,
  updatedLabel,
  verdictSentence,
  warningText,
  waveText,
  waterText,
  waveTexture,
  windWord,
} from './view-model.ts';

// --- Stato ---

const file = spotsFile as SpotsFile;
let places: PlacesFile = { generatedAt: '', source: '', spotIds: [], places: [] };
const placesReady = import('../../data/places.json').then(
  (m) => {
    places = m.default as PlacesFile;
    if (state.start.place || state.startOpen) render();
  },
  () => undefined,
);
const zoneName = new Map(file.zones.map((z) => [z.id, z.name]));
const STORE_KEY = 'previsioni-v1';
const START_KEY = 'partenza-v1';
const LANG_KEY = 'lingua-v1';
const BOTTOM_KEY = 'fondo-v1';
const VOTES_KEY = 'voti-v1';
const FUTURE = FUTURE_ACTIVITIES;
const SEAS: Sea[] = ['ionio', 'adriatico'];

interface State {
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

function safeSet(key: string, value: string): void {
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
const state: State = {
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

const t = () => UI[state.lang];
const reach = (): Reach | null => reachFrom(places, state.start);

// --- Testo sicuro ---

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// --- Calcolo ---

function currentVerdict(day: number = state.day): Verdict | null {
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

function roleOf(sea: Sea, kind: VerdictKind): SeaRole {
  if (kind === 'entrambi') return 'pari';
  return kind === sea ? 'vince' : 'perde';
}

// --- Pezzi della schermata ---

function duelBox(v: Verdict, sea: Sea): { reader: string; value: string; unit: string; word: string; rough: boolean } {
  const l = state.lang;
  const u = t();
  if (v.activity === 'sun') {
    const m = sea === 'adriatico' ? v.sun?.rise : v.sun?.set;
    const what = sea === 'adriatico' ? u.sunrise : u.sunset;
    if (!m) return { reader: `${SEA_NAME[l][sea]}: ${what} –.`, value: '–', unit: '', word: what, rough: false };
    const time = timeLabel(new Date(m.ms).toISOString());
    if (m.past) {
      const over = sea === 'adriatico' ? u.sunrisePast : u.sunsetPast;
      return { reader: `${SEA_NAME[l][sea]}: ${over} (${time}).`, value: time, unit: '', word: over, rough: false };
    }
    return { reader: `${SEA_NAME[l][sea]}: ${what} ${time}, ${SKY[l][m.sky]}.`, value: time, unit: '', word: `${what} · ${SKY[l][m.sky]}`, rough: false };
  }
  if (v.activity === 'walk') {
    const kmh = Math.round(v.sides[sea].typicalWindKmh);
    const word = windWord(kmh, l);
    return { reader: `${SEA_NAME[l][sea]}: ${u.wind} ${kmh}\u00a0km/h, ${word}.`, value: String(kmh), unit: '\u00a0km/h', word, rough: false };
  }
  const m = v.sides[sea].typicalWaveM;
  const st = seaWord(m, l);
  return { reader: `${SEA_NAME[l][sea]}: ${u.wave} ${waveText(m, l)}, ${u.sea} ${st}.`, value: duelWave(m, l), unit: '\u00a0m', word: st, rough: waveTexture(m) > 0 };
}

function duel(v: Verdict): string {
  const l = state.lang;
  const boxes = SEAS.map((sea) => {
    const b = duelBox(v, sea);
    return `<div class="mare-box mare-${sea} ${roleOf(sea, v.kind)}${b.rough ? ' mosso' : ''}" data-sea="${sea}">
<p class="solo-lettori">${esc(b.reader)}</p>
<p class="mare-nome" aria-hidden="true">${SEA_NAME[l][sea]}</p>
<p class="mare-onda" aria-hidden="true"><span class="valore">${esc(b.value)}</span>${b.unit ? `<small>${b.unit}</small>` : ''}</p>
<p class="mare-stato" aria-hidden="true">${esc(b.word)}</p>
</div>`;
  }).join('');
  return `<section class="mari mari-${v.kind}" aria-label="${t().duelLabel}">${boxes}</section>`;
}

function duelWaiting(text: string): string {
  const boxes = SEAS.map((sea) => `<div class="mare-box mare-${sea} attesa" data-sea="${sea}" aria-hidden="true"><p class="mare-nome">${SEA_NAME[state.lang][sea]}</p><p class="mare-onda"><span class="valore">${text}</span></p></div>`).join('');
  return `<section class="mari mari-attesa">${boxes}</section>`;
}

function hours(v: Verdict): string {
  const l = state.lang;
  if (!v.hourly.length) return '';
  const kinds = [...new Set(v.hourly.map((h) => h.kind))];
  const label = v.hourly.map((h) => `${t().hourWord} ${h.hour}: ${hourPhrase(h.kind, v.activity, l)}`).join(', ');
  const summary = hourSummary(v.hourly, v.activity, l) ?? (kinds.length === 1 && kinds[0] ? `${cap(hourPhrase(kinds[0], v.activity, l))} ${t().allDay}` : '');
  const bars = v.hourly.map((h) => `<span class="ora ora-${h.kind}"><i></i><small>${h.hour}</small></span>`).join('');
  const legend = kinds.map((k) => `<li><i class="ora-${k}"></i>${esc(hourPhrase(k, v.activity, l))}</li>`).join('');
  return `<section class="ore" aria-labelledby="ore-titolo">
<h2 id="ore-titolo">${t().hoursTitle}</h2>
<div class="barre" role="img" aria-label="${esc(label)}">${bars}</div>
${kinds.length > 1 ? `<ul class="legenda">${legend}</ul>` : ''}
${summary ? `<p class="ore-sintesi">${esc(summary)}</p>` : ''}
</section>`;
}

function warningsBlock(v: Verdict): string {
  const shown = shownWarnings(v, state.day === 0 ? currentVerdict(1) : null);
  if (!shown.length) return '';
  const official = needsOfficialLink(shown) ? `<p class="avviso-link">${t().officialAlerts} <a href="${OFFICIAL_ALERTS_URL}" target="_blank" rel="noopener">Protezione Civile Puglia</a></p>` : '';
  const items = shown.map((w) => `<p class="avviso avviso-${w.kind}">${esc(warningText(w, state.lang))}</p>`).join('');
  return `<div class="avvisi" role="note" aria-label="${t().warningsLabel}">${items}${official}</div>`;
}

const usesBottom = (a: Activity) => a === 'bath' || a === 'calm';

function shownSpots(v: Verdict, r: Reach | null): { spots: SpotDay[]; note: string } {
  const bottom = usesBottom(v.activity) ? state.bottom : null;
  const spots = suggestedSpots(v, r, bottom);
  if (spots.length) return { spots, note: '' };
  const closest = r ? closestSpot(v, r, bottom) : null;
  if (r && closest) return { spots: [closest], note: noneInReach(v, r, closest, state.lang, bottom) };
  return { spots: [], note: noneOfBottom(v, bottom, state.lang) };
}

function startPanel(r: Reach | null): string {
  const options = places.places.map((p) => `<option value="${p.id}"${p.id === r?.place.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
  const times = r
    ? `<p class="partenza-campo">${t().maxDrive}</p><div class="partenza-tempo" role="group" aria-label="${t().maxDriveGroup}">${[...MAX_MINUTES, null]
        .map((m) => {
          const id = m === null ? 'tempo-tutto' : `tempo-${m}`;
          return `<button type="button" id="${id}" data-start-max="${m ?? ''}" aria-pressed="${state.start.maxMin === m}">${m === null ? t().noLimit : esc(minutesText(m))}</button>`;
        })
        .join('')}</div>`
    : '';
  return `<div class="partenza" id="partenza">
<label class="partenza-campo" for="partenza-luogo">${t().startFrom}</label>
<div class="partenza-riga"><select id="partenza-luogo" data-start-place><option value="">${t().choosePlace}</option>${options}</select>
<button type="button" class="partenza-gps" id="partenza-gps" data-start-gps>${t().useLocation}</button></div>
<p class="partenza-msg" role="status">${esc(state.startMsg)}</p>
${times}
<p class="partenza-nota">${t().startNote}</p>
</div>`;
}

function bottomRow(): string {
  const u = t();
  const options: [BottomFilter, string, string][] = [
    [null, 'fondo-tutte', u.allBeaches],
    ['sabbia', 'fondo-sabbia', u.sand],
    ['scogli', 'fondo-scogli', u.rocks],
  ];
  const buttons = options.map(([f, id, label]) => `<button type="button" id="${id}" data-bottom="${f ?? ''}" aria-pressed="${state.bottom === f}">${label}</button>`).join('');
  return `<div class="partenza-tempo fondo" role="group" aria-label="${u.bottomGroup}">${buttons}</div>`;
}

function waterLines(w: WaterSample | undefined, a: AlgaeSample | undefined, day: string): string {
  const l = state.lang;
  const quality = w ? `<p class="spiaggia-acqua${w.ok ? '' : ' fuori'}">${esc(waterText(w, l))}</p>` : '';
  const alga = a && algaeAlert(a, day) ? `<p class="spiaggia-acqua fuori">${esc(algaeText(a, l))}</p>` : '';
  return quality + alga;
}

function fiducia(v: Verdict): string {
  const c = confidenceLine(v.confidence, accuracyFile as AccuracyReport, v.activity, state.day, state.lang);
  return `<p class="fiducia fiducia-${c.level}">${esc(c.text)}</p>`;
}

function spotsList(v: Verdict): string {
  const l = state.lang;
  const r = reach();
  const { spots, note: reachNote } = shownSpots(v, r);
  const water = usesBottom(v.activity) ? (state.payload?.water ?? {}) : {};
  const algae = usesBottom(v.activity) ? (state.payload?.algae ?? {}) : {};
  const closed = v.activity === 'bath' ? file.spots.filter((s) => closedForBath(water[s.id], v.date)).map((s) => s.name) : [];
  const note = [reachNote, closedNote(closed, l)].filter(Boolean).join(' ');
  const items = spots
    .map((d, i) => {
      const minutes = r?.minutes.get(d.spot.id);
      const time = minutes !== undefined ? ` · <span class="spiaggia-tempo">${esc(minutesText(minutes))}</span>` : '';
      const bottom = usesBottom(v.activity) ? ` · ${esc(bottomText(d.spot.bottom, l))}` : '';
      const lidi = v.activity === 'bath' ? resortsText((resortsFile.bySpot as Record<string, number>)[d.spot.id], l) : null;
      return `<li data-rank="${i + 1}">
<span class="num" aria-hidden="true">${i + 1}</span>
<div class="spiaggia-testo"><p class="spiaggia-nome">${esc(d.spot.name)}</p><p class="spiaggia-info">${esc(zoneLabel(d.spot.zone, zoneName.get(d.spot.zone) ?? '', l))}${bottom} · ${esc(spotLine(d, l, v.activity))}${lidi ? ` · ${esc(lidi)}` : ''}${time}</p>${waterLines(water[d.spot.id], algae[d.spot.id], v.date)}</div>
<a class="spiaggia-link" href="${directionsUrl(d.spot)}" target="_blank" rel="noopener">${t().go}<span class="solo-lettori">: ${t().directionsTo} ${esc(d.spot.name)}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3l5 5-5 5"/></svg></a>
</li>`;
    })
    .join('');
  const toggle = `<button type="button" class="partenza-btn" id="partenza-btn" data-start-toggle aria-expanded="${state.startOpen}" aria-controls="partenza">${esc(startLabel(r, l))}</button>`;
  return `<section class="scheda spiagge" aria-labelledby="spiagge-titolo"><div class="spiagge-testa"><h2 id="spiagge-titolo">${esc(spotsHeading(v.kind, v.activity, l))}</h2>${toggle}</div>
${state.startOpen ? startPanel(r) : ''}
${usesBottom(v.activity) ? bottomRow() : ''}
${note ? `<p class="spiagge-nota">${esc(note)}</p>` : ''}<ol>${items}</ol></section>`;
}

// --- Attività in arrivo: voto anonimo, un conteggio per attività sul server ---

function votesCard(): string {
  const u = t();
  const names: Record<FutureActivity, string> = { surf: u.voteSurf, kite: u.voteKite, pesca: u.voteFish };
  const buttons = FUTURE.map((a) => {
    const done = state.voted.includes(a);
    return `<button type="button" id="voto-${a}" data-vote="${a}" aria-pressed="${done}"${done || state.voting === a ? ' disabled' : ''}>${esc(names[a])}</button>`;
  }).join('');
  return `<section class="scheda voti" aria-labelledby="voti-titolo"><h2 id="voti-titolo">${u.votesTitle}</h2>
<p class="voti-testo">${u.votesText}</p>
<div class="partenza-tempo" role="group" aria-label="${u.votesTitle}">${buttons}</div>
<p class="partenza-msg" role="status">${state.voteMsg ? u[state.voteMsg] : ''}</p></section>`;
}

function mapWaiting(): string {
  const svg = mapSvg({ label: t().map, ionio: { role: 'attesa', texture: 0 }, adriatico: { role: 'attesa', texture: 0 }, pins: [], moving: false });
  return `<figure class="scheda mappa-box">${svg}</figure>`;
}

function seaLabel(v: Verdict, sea: Sea): string {
  const l = state.lang;
  if (v.activity === 'sun') {
    const m = sea === 'adriatico' ? v.sun?.rise : v.sun?.set;
    return `${sea === 'adriatico' ? t().sunrise : t().sunset}${m ? ` ${timeLabel(new Date(m.ms).toISOString())}` : ''}`;
  }
  if (v.activity === 'walk') return windWord(v.sides[sea].typicalWindKmh, l);
  return seaWord(v.sides[sea].typicalWaveM, l);
}

function mapCard(v: Verdict): string {
  const l = state.lang;
  const top = shownSpots(v, reach()).spots;
  const io = seaLabel(v, 'ionio');
  const ad = seaLabel(v, 'adriatico');
  const texture = (sea: Sea) => (v.activity === 'sun' ? 0 : waveTexture(v.sides[sea].typicalWaveM));
  const names = top.map((d, i) => `${i + 1} ${d.spot.name}`).join(', ');
  const svg = mapSvg({
    label: `${t().map}. ${SEA_NAME[l].ionio} ${io}, ${SEA_NAME[l].adriatico} ${ad}. ${t().mapSpots} ${esc(names)}.`,
    ionio: { role: roleOf('ionio', v.kind), texture: texture('ionio') },
    adriatico: { role: roleOf('adriatico', v.kind), texture: texture('adriatico') },
    pins: top.map((d, i) => ({ lat: d.spot.lat, lon: d.spot.lon, facingDeg: d.spot.facingDeg, rank: i + 1 })),
    moving: !reducedMotion(),
  });
  return `<figure class="scheda mappa-box">${svg}
<span class="etichetta etichetta-ionio ${roleOf('ionio', v.kind)}" aria-hidden="true">${SEA_NAME[l].ionio} ${esc(io)}</span>
<span class="etichetta etichetta-adriatico ${roleOf('adriatico', v.kind)}" aria-hidden="true">${SEA_NAME[l].adriatico} ${esc(ad)}</span>
</figure>`;
}

function footer(): string {
  const p = state.payload;
  const u = t();
  const updated = p ? updatedLabel(p.fetchedAt, new Date(), state.lang) : '';
  const stale = state.status === 'stale' ? ` ${u.staleNote}` : '';
  const ext = 'target="_blank" rel="noopener"';
  const mode = installMode({ standalone: isStandalone(), hasPrompt: installPrompt !== null, ios: isIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints), inApp: inAppBrowser(navigator.userAgent) });
  const install = mode
    ? `<p class="installa"><button type="button" id="installa" data-install${mode === 'ios' ? ` aria-expanded="${state.installHelp}" aria-controls="installa-aiuto"` : ''}>${u.install}</button></p>${mode === 'ios' && state.installHelp ? `<p class="installa-aiuto" id="installa-aiuto">${u.installIos}</p>` : ''}`
    : '';
  return `${install}<p class="sicurezza">${u.safety} ${u.emergency} <a href="tel:1530">1530</a> (${u.coastGuard}) ${u.or} <a href="tel:112">112</a>.</p>
<p>${state.activity === 'sun' ? u.windowSun : u.window} ${updated}${stale}</p>
<p>${u.forecasts} <a href="https://open-meteo.com/" ${ext}>Open-Meteo.com</a> (CC BY 4.0), ${u.models} ${u.mapData} © <a href="https://www.openstreetmap.org/copyright" ${ext}>OpenStreetMap</a>; ${u.driveTimes} <a href="https://project-osrm.org/" ${ext}>OSRM</a>; ${u.waterData} <a href="https://www.arpa.puglia.it/" ${ext}>ARPA Puglia</a> (CC BY 4.0).</p>
<p><a href="/privacy.html?lingua=${state.lang}">${u.privacy}</a></p>`;
}

function dayRow(): void {
  const row = document.querySelector<HTMLElement>('.giorni');
  if (!row) return;
  const now = new Date();
  const key = `${state.lang}-${romeDate(now)}`;
  if (row.dataset.key === key) return;
  row.dataset.key = key;
  row.innerHTML = Array.from({ length: PARAMS.forecastDays }, (_, i) => {
    const month = chipMonth(i, state.lang, now);
    const hidden = month ? `<span class="solo-lettori"> ${esc(month)}</span>` : '';
    return `<button type="button" id="giorno-${i}" data-day="${i}" aria-pressed="false">${esc(dayChip(i, state.lang, now))}${hidden}</button>`;
  }).join('');
}

function activityRow(): void {
  const row = document.querySelector<HTMLElement>('.attivita');
  if (!row || row.dataset.key === state.lang) return;
  row.dataset.key = state.lang;
  row.innerHTML = ACTIVITIES.map((a) => `<button type="button" id="attivita-${a}" data-activity="${a}" aria-pressed="false">${esc(t()[a])}</button>`).join('');
}

function reveal(rowSel: string, btnId: string): void {
  const row = document.querySelector<HTMLElement>(rowSel);
  const btn = document.getElementById(btnId);
  if (!row || !btn) return;
  const r = row.getBoundingClientRect();
  const b = btn.getBoundingClientRect();
  if (b.right > r.right) row.scrollLeft += b.right - r.right + 32;
  else if (b.left < r.left) row.scrollLeft -= r.left - b.left + 32;
  fadeRows();
}

function fadeRows(): void {
  for (const row of document.querySelectorAll<HTMLElement>('.giorni, .attivita')) {
    row.classList.toggle('scorre', Math.ceil(row.scrollLeft) + row.clientWidth < row.scrollWidth - 4);
  }
}

let revealed = '';

function header(): void {
  const u = t();
  document.documentElement.lang = state.lang;
  const set = (sel: string, text: string) => {
    const el = document.querySelector(sel);
    if (el) el.textContent = text;
  };
  set('.salta', u.skip);
  dayRow();
  activityRow();
  set('[data-lang]', u.langButton);
  document.querySelector('[data-lang]')?.setAttribute('aria-label', u.langLabel);
  document.querySelector('[data-lang]')?.setAttribute('lang', state.lang === 'it' ? 'en' : 'it');
  document.querySelector('.giorni')?.setAttribute('aria-label', u.dayGroup);
  document.querySelector('.attivita')?.setAttribute('aria-label', u.activityGroup);
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-day]')) b.setAttribute('aria-pressed', String(Number(b.dataset.day) === state.day));
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-activity]')) b.setAttribute('aria-pressed', String(b.dataset.activity === state.activity));
  set('#data', dayLabel(romeDate(new Date(), state.day), state.lang));
  const choice = `${state.day}-${state.activity}-${state.lang}`;
  if (choice !== revealed) {
    revealed = choice;
    reveal('.giorni', `giorno-${state.day}`);
    reveal('.attivita', `attivita-${state.activity}`);
  } else fadeRows();
}

// --- Disegno ---

let shownKey = '';

function render(): void {
  const content = document.getElementById('contenuto');
  const mapArea = document.getElementById('mappa-area');
  const foot = document.getElementById('piede');
  if (!content || !mapArea || !foot) return;
  header();
  const u = t();
  const l = state.lang;

  const v = currentVerdict();
  const announce = document.getElementById('annuncio');
  if (announce) announce.textContent = v ? `${verdictSentence(v.kind, v.activity, state.day, l, new Date(), v.sun)} ${explain(v, l)}` : state.status === 'loading' ? '' : u.notDownloaded;

  if (!v) {
    const noSky = state.activity === 'sun' && !!state.payload && !state.payload.sky && state.payload.days.includes(romeDate(new Date(), state.day));
    const msg =
      state.status !== 'loading'
        ? `${duelWaiting('?')}<h2 class="verdetto">${noSky ? u.noSky : u.noData}</h2><p class="motivo">${noSky ? u.noSkyText : u.noDataText}</p><button class="riprova" type="button" data-retry>${u.retry}</button>`
        : `${duelWaiting('…')}<h2 class="verdetto">${u.waiting}</h2><p class="motivo">${u.waitingText}</p>`;
    const prev = snapshot(content);
    content.innerHTML = msg;
    playAfterRender(content, prev);
    const waitKey = `attesa-${l}`;
    if (shownKey !== waitKey) mapArea.innerHTML = mapWaiting();
    shownKey = waitKey;
    foot.innerHTML = footer();
    return;
  }

  const sentence = esc(verdictSentence(v.kind, v.activity, state.day, l, new Date(), v.sun)).replace(/(Ionio|Adriatico|Ionian|Adriatic)/, '<b>$1</b>');
  const temps = v.activity === 'bath' ? `<p class="temperature">${esc(tempsLine(v, l))}</p>` : '';
  const prev = snapshot(content);
  const focused = document.activeElement?.id;
  content.innerHTML = `${duel(v)}
<h2 class="verdetto verdetto-${v.kind}">${sentence}</h2>
<p class="motivo">${esc(explain(v, l))}</p>
${warningsBlock(v)}
${temps}
${fiducia(v)}
<p class="condividi-riga"><button type="button" class="condividi" id="condividi" data-share><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 10V2M4.5 5.5 8 2l3.5 3.5M3 9v4h10V9"/></svg>${u.share}</button>${state.shareMsg ? `<span class="condividi-msg" role="status">${u[state.shareMsg]}</span>` : ''}</p>
${hours(v)}
${spotsList(v)}
${votesCard()}`;
  if (focused) document.getElementById(focused)?.focus();
  const { pins } = playAfterRender(content, prev);
  const map = mapCard(v);
  if (map !== shownKey) {
    mapArea.innerHTML = map;
    if (pins || shownKey.startsWith('attesa') || shownKey === '') dropPins(mapArea);
    shownKey = map;
  }
  foot.innerHTML = footer();
  prepareCard();
}

// --- Dati ---

async function load(): Promise<void> {
  try {
    const res = await fetch('/api/forecast');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload: unknown = await res.json();
    if (!isPayload(payload)) throw new Error('Dati non validi');
    state.payload = payload;
    state.status = res.headers.get('x-data-status') === 'stale' ? 'stale' : 'ready';
    safeSet(STORE_KEY, JSON.stringify(payload));
  } catch {
    state.status = state.payload ? 'stale' : 'error';
  }
  render();
}

// --- Scelte: giorno, attività, lingua ---

const syncUrl = () => history.replaceState(null, '', choiceQuery(state.day, state.activity, state.langExplicit ? state.lang : null));

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-day],[data-activity],[data-retry],[data-lang]');
  if (!el) return;
  state.shareMsg = null;
  if (el.dataset.day) state.day = Math.min(PARAMS.forecastDays - 1, Math.max(0, Number(el.dataset.day) || 0));
  else if (el.dataset.activity) state.activity = ACTIVITIES.find((a) => a === el.dataset.activity) ?? 'calm';
  else if (el.hasAttribute('data-lang')) {
    state.lang = state.lang === 'it' ? 'en' : 'it';
    state.langExplicit = true;
    state.startMsg = '';
    safeSet(LANG_KEY, state.lang);
  } else if (el.hasAttribute('data-retry')) {
    state.status = 'loading';
    render();
    void load();
    return;
  }
  syncUrl();
  render();
});

// --- Punto di partenza ---

function setStart(place: string | null, maxMin: number | null = state.start.maxMin): void {
  state.start = { place, maxMin: place ? maxMin : null };
  safeSet(START_KEY, JSON.stringify(state.start));
  render();
}

function locate(): void {
  if (!('geolocation' in navigator)) {
    state.startMsg = t().noGeo;
    render();
    return;
  }
  state.startMsg = t().locating;
  render();
  navigator.geolocation.getCurrentPosition(
    (pos) =>
      void placesReady.then(() => {
        const p = nearestPlace(places.places, pos.coords.latitude, pos.coords.longitude);
        state.startMsg = p ? `${t().nearest} ${p.name}.` : t().outside;
        setStart(p ? p.id : state.start.place);
      }),
    (err) => {
      state.startMsg = geoErrorText(err.code, state.lang);
      render();
    },
    { enableHighAccuracy: false, timeout: 20_000, maximumAge: 10 * 60 * 1000 },
  );
}

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-start-toggle],[data-start-gps],[data-start-max]');
  if (!el) return;
  if (el.hasAttribute('data-start-toggle')) {
    state.startOpen = !state.startOpen;
    state.startMsg = '';
    render();
  } else if (el.hasAttribute('data-start-gps')) locate();
  else setStart(state.start.place, el.dataset.startMax ? Number(el.dataset.startMax) : null);
});

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-bottom]');
  if (!el) return;
  state.bottom = readBottom(el.dataset.bottom ?? null);
  safeSet(BOTTOM_KEY, state.bottom ?? '');
  render();
});

document.addEventListener('change', (e) => {
  const el = e.target as HTMLElement;
  if (el instanceof HTMLSelectElement && el.hasAttribute('data-start-place')) {
    state.startMsg = '';
    setStart(el.value || null);
  }
});

for (const row of document.querySelectorAll('.giorni, .attivita')) row.addEventListener('scroll', fadeRows, { passive: true });
addEventListener('resize', fadeRows);

// --- Card da condividere ---

const CARD_COLOR: Record<Sea | 'grigio', string> = { ionio: '#0b847b', adriatico: '#2f6fdb', grigio: '#5f7180' };

function cardData(v: Verdict): CardData {
  const l = state.lang;
  const u = t();
  const color = (sea: Sea) => (roleOf(sea, v.kind) === 'perde' ? CARD_COLOR.grigio : CARD_COLOR[sea]);
  const boxes = SEAS.map((sea): CardBox => {
    const b = duelBox(v, sea);
    return { name: SEA_NAME[l][sea], value: b.value, unit: b.unit, word: b.word, color: color(sea), win: roleOf(sea, v.kind) === 'vince' };
  }) as [CardBox, CardBox];
  const winner = v.kind === 'ionio' || v.kind === 'adriatico' ? v.kind : null;
  const first = shownSpots(v, reach()).spots[0];
  return {
    title: 'Ionio o Adriatico?',
    dateLine: `${cap(dayLabel(romeDate(new Date(), state.day), l))} · ${u[v.activity]}`,
    boxes,
    sentence: verdictSentence(v.kind, v.activity, state.day, l, new Date(), v.sun),
    highlight: winner ? { word: SEA_NAME[l][winner], color: color(winner) } : null,
    spot: first ? `${u.cardWhere} ${first.spot.name}` : null,
    site: location.host || 'ionio-o-adriatico.pages.dev',
    credit: u.cardCredit,
  };
}

function download(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

const whenIdle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 3000 }) : fn());

let cardReady: { key: string; blob: Blob } | null = null;
let cardTimer = 0;

function prepareCard(): void {
  clearTimeout(cardTimer);
  cardTimer = window.setTimeout(() => whenIdle(() => {
    const v = currentVerdict();
    if (!v) return;
    const data = cardData(v);
    const key = JSON.stringify(data);
    if (cardReady?.key === key) return;
    void drawCard(data).then((blob) => {
      cardReady = { key, blob };
    }, () => undefined);
  }), 800);
}

function setShareMsg(msg: State['shareMsg']): void {
  state.shareMsg = msg;
  render();
}

async function share(): Promise<void> {
  const v = currentVerdict();
  if (!v) return;
  if (state.shareMsg) setShareMsg(null);
  const url = `${location.origin}/${choiceQuery(state.day, state.activity, state.langExplicit ? state.lang : null)}`;
  const text = `${verdictSentence(v.kind, v.activity, state.day, state.lang, new Date(), v.sun)} ${url}`;
  const data = cardData(v);
  const key = JSON.stringify(data);
  let blob: Blob;
  try {
    blob = cardReady?.key === key ? cardReady.blob : await drawCard(data);
    cardReady = { key, blob };
  } catch {
    setShareMsg('shareError');
    return;
  }
  const file = new File([blob], 'ionio-o-adriatico.png', { type: 'image/png' });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text });
    else if (typeof navigator.share === 'function') await navigator.share({ text });
    else download(blob, file.name);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    setShareMsg(err instanceof DOMException && err.name === 'NotAllowedError' ? 'shareReady' : 'shareError');
  }
}

document.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('[data-share]')) void share();
});

// --- Aggiungi alla schermata Home ---

let installPrompt: InstallPromptEvent | null = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as InstallPromptEvent;
  render();
});
addEventListener('appinstalled', () => {
  installPrompt = null;
  render();
});

document.addEventListener('click', (e) => {
  if (!(e.target as HTMLElement).closest('[data-install]')) return;
  if (installPrompt) {
    const p = installPrompt;
    void p.prompt().then(() => p.userChoice).then(() => {
      installPrompt = null;
      render();
    });
  } else {
    state.installHelp = !state.installHelp;
    render();
  }
});

// --- Voti ---

async function vote(a: FutureActivity): Promise<void> {
  state.voting = a;
  render();
  try {
    const res = await fetch('/api/voto', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ attivita: a }) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.voted = [...state.voted, a];
    safeSet(VOTES_KEY, JSON.stringify(state.voted));
    state.voteMsg = 'voteThanks';
  } catch {
    state.voteMsg = 'voteError';
  }
  state.voting = null;
  render();
}

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-vote]');
  const a = FUTURE.find((x) => x === el?.dataset.vote);
  if (!a || state.voted.includes(a) || state.voting) return;
  void vote(a);
});

// --- Spiaggia evidenziata sulla mappa ---

function lightPin(e: Event, on: boolean): void {
  const li = (e.target as HTMLElement).closest<HTMLElement>('.spiagge li[data-rank]');
  if (!li) return;
  document.querySelector(`.pin[data-rank="${li.dataset.rank}"]`)?.classList.toggle('acceso', on);
}
for (const [type, on] of [['pointerover', true], ['pointerout', false], ['focusin', true], ['focusout', false]] as const) {
  document.addEventListener(type, (e) => lightPin(e, on));
}

// --- Avvio ---

onMotionChange(() => {
  shownKey = '';
  render();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  render();
  if (state.status !== 'loading' && (!state.payload || Date.now() - Date.parse(state.payload.fetchedAt) > 60 * 60 * 1000)) void load();
});

render();
void load();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register('/sw.js');
}
