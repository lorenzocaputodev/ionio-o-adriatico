import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import placesData from '../../data/places.json' with { type: 'json' };
import spotsFile from '../../data/spots.json' with { type: 'json' };
import { isPayload, romeDate, type ForecastPayload } from '../data/forecast-payload.ts';
import { PARAMS } from '../engine/params.ts';
import { dayVerdict, type Activity, type SpotDay, type Verdict, type VerdictKind } from '../engine/verdict.ts';
import type { PlacesFile, SpotsFile } from '../types.ts';
import { cap, SEA_NAME, seaWord, UI, zoneLabel, type Lang, type Sea } from './i18n.ts';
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
  confidenceText,
  dayChip,
  dayLabel,
  directionsUrl,
  duelWave,
  explain,
  hourPhrase,
  hourSummary,
  isRough,
  needsOfficialLink,
  OFFICIAL_ALERTS_URL,
  readChoice,
  shownWarnings,
  spotLine,
  spotsHeading,
  tempsLine,
  updatedLabel,
  verdictSentence,
  warningText,
  waveText,
  waveTexture,
} from './view-model.ts';

// --- Stato ---

const file = spotsFile as SpotsFile;
const places = placesData as PlacesFile;
const zoneName = new Map(file.zones.map((z) => [z.id, z.name]));
const STORE_KEY = 'previsioni-v1';
const START_KEY = 'partenza-v1';
const LANG_KEY = 'lingua-v1';
const BOTTOM_KEY = 'fondo-v1';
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
    return dayVerdict(file.spots, new Map(Object.entries(p.spots)), date, state.activity);
  } catch {
    return null;
  }
}

function roleOf(sea: Sea, kind: VerdictKind): SeaRole {
  if (kind === 'entrambi') return 'pari';
  return kind === sea ? 'vince' : 'perde';
}

// --- Pezzi della schermata ---

function duel(v: Verdict): string {
  const l = state.lang;
  const boxes = SEAS.map((sea) => {
    const m = v.sides[sea].typicalWaveM;
    const st = seaWord(m, l);
    const rough = waveTexture(m) > 0 ? ' mosso' : '';
    return `<div class="mare-box mare-${sea} ${roleOf(sea, v.kind)}${rough}" data-sea="${sea}">
<p class="solo-lettori">${SEA_NAME[l][sea]}: ${t().wave} ${esc(waveText(m, l))}, ${t().sea} ${st}.</p>
<p class="mare-nome" aria-hidden="true">${SEA_NAME[l][sea]}</p>
<p class="mare-onda" aria-hidden="true"><span class="valore">${esc(duelWave(m, l))}</span><small>\u00a0m</small></p>
<p class="mare-stato" aria-hidden="true">${st}</p>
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

function shownSpots(v: Verdict, r: Reach | null): { spots: SpotDay[]; note: string } {
  const spots = suggestedSpots(v, r, state.bottom);
  if (spots.length) return { spots, note: '' };
  const closest = r ? closestSpot(v, r, state.bottom) : null;
  if (r && closest) return { spots: [closest], note: noneInReach(v, r, closest, state.lang, state.bottom) };
  return { spots: [], note: noneOfBottom(v, state.bottom, state.lang) };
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

function spotsList(v: Verdict): string {
  const l = state.lang;
  const r = reach();
  const { spots, note } = shownSpots(v, r);
  const items = spots
    .map((d, i) => {
      const minutes = r?.minutes.get(d.spot.id);
      const time = minutes !== undefined ? ` · <span class="spiaggia-tempo">${esc(minutesText(minutes))}</span>` : '';
      return `<li data-rank="${i + 1}">
<span class="num" aria-hidden="true">${i + 1}</span>
<div class="spiaggia-testo"><p class="spiaggia-nome">${esc(d.spot.name)}</p><p class="spiaggia-info">${esc(zoneLabel(d.spot.zone, zoneName.get(d.spot.zone) ?? '', l))} · ${esc(bottomText(d.spot.bottom, l))} · ${esc(spotLine(d, l))}${time}</p></div>
<a class="spiaggia-link" href="${directionsUrl(d.spot)}" target="_blank" rel="noopener" aria-label="${t().directionsTo} ${esc(d.spot.name)}">${t().go}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3l5 5-5 5"/></svg></a>
</li>`;
    })
    .join('');
  const toggle = `<button type="button" class="partenza-btn" id="partenza-btn" data-start-toggle aria-expanded="${state.startOpen}" aria-controls="partenza">${esc(startLabel(r, l))}</button>`;
  return `<section class="scheda spiagge" aria-labelledby="spiagge-titolo"><div class="spiagge-testa"><h2 id="spiagge-titolo">${esc(spotsHeading(v.kind, v.activity, l))}</h2>${toggle}</div>
${state.startOpen ? startPanel(r) : ''}
${bottomRow()}
${note ? `<p class="spiagge-nota">${esc(note)}</p>` : ''}<ol>${items}</ol></section>`;
}

function mapWaiting(): string {
  const svg = mapSvg({ label: t().map, ionio: { role: 'attesa', texture: 0 }, adriatico: { role: 'attesa', texture: 0 }, pins: [], moving: false });
  return `<figure class="scheda mappa-box">${svg}</figure>`;
}

function mapCard(v: Verdict): string {
  const l = state.lang;
  const top = shownSpots(v, reach()).spots;
  const io = seaWord(v.sides.ionio.typicalWaveM, l);
  const ad = seaWord(v.sides.adriatico.typicalWaveM, l);
  const names = top.map((d, i) => `${i + 1} ${d.spot.name}`).join(', ');
  const svg = mapSvg({
    label: `${t().map}. ${SEA_NAME[l].ionio} ${io}, ${SEA_NAME[l].adriatico} ${ad}. ${t().mapSpots} ${esc(names)}.`,
    ionio: { role: roleOf('ionio', v.kind), texture: waveTexture(v.sides.ionio.typicalWaveM) },
    adriatico: { role: roleOf('adriatico', v.kind), texture: waveTexture(v.sides.adriatico.typicalWaveM) },
    pins: top.map((d, i) => ({ lat: d.spot.lat, lon: d.spot.lon, facingDeg: d.spot.facingDeg, rank: i + 1 })),
    moving: !reducedMotion(),
  });
  return `<figure class="scheda mappa-box">${svg}
<span class="etichetta etichetta-ionio ${roleOf('ionio', v.kind)}" aria-hidden="true">${SEA_NAME[l].ionio} ${io}</span>
<span class="etichetta etichetta-adriatico ${roleOf('adriatico', v.kind)}" aria-hidden="true">${SEA_NAME[l].adriatico} ${ad}</span>
</figure>`;
}

function footer(): string {
  const p = state.payload;
  const u = t();
  const updated = p ? updatedLabel(p.fetchedAt, new Date(), state.lang) : '';
  const stale = state.status === 'stale' ? ` ${u.staleNote}` : '';
  const ext = 'target="_blank" rel="noopener"';
  return `<p class="sicurezza">${u.safety} ${u.emergency} <a href="tel:1530">1530</a> (${u.coastGuard}) ${u.or} <a href="tel:112">112</a>.</p>
<p>${u.window} ${updated}${stale}</p>
<p>${u.forecasts} <a href="https://open-meteo.com/" ${ext}>Open-Meteo.com</a> (CC BY 4.0), ${u.models} ${u.mapData} © <a href="https://www.openstreetmap.org/copyright" ${ext}>OpenStreetMap</a>; ${u.driveTimes} <a href="https://project-osrm.org/" ${ext}>OSRM</a>.</p>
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
    const label = i < 2 ? '' : ` aria-label="${esc(dayLabel(romeDate(now, i), state.lang))}"`;
    return `<button type="button" id="giorno-${i}" data-day="${i}" aria-pressed="false"${label}>${esc(dayChip(i, state.lang, now))}</button>`;
  }).join('');
}

function revealDay(): void {
  const row = document.querySelector<HTMLElement>('.giorni');
  const btn = document.getElementById(`giorno-${state.day}`);
  if (!row || !btn) return;
  const r = row.getBoundingClientRect();
  const b = btn.getBoundingClientRect();
  if (b.right > r.right) row.scrollLeft += b.right - r.right + 32;
  else if (b.left < r.left) row.scrollLeft -= r.left - b.left + 32;
  fadeRow();
}

function fadeRow(): void {
  const row = document.querySelector<HTMLElement>('.giorni');
  row?.classList.toggle('scorre', row.scrollLeft + row.clientWidth < row.scrollWidth - 2);
}

function header(): void {
  const u = t();
  document.documentElement.lang = state.lang;
  const set = (sel: string, text: string) => {
    const el = document.querySelector(sel);
    if (el) el.textContent = text;
  };
  set('.salta', u.skip);
  dayRow();
  set('[data-activity="bath"]', u.bath);
  set('[data-activity="calm"]', u.calm);
  set('[data-lang]', u.langButton);
  document.querySelector('[data-lang]')?.setAttribute('aria-label', u.langLabel);
  document.querySelector('[data-lang]')?.setAttribute('lang', state.lang === 'it' ? 'en' : 'it');
  document.querySelector('.giorni')?.setAttribute('aria-label', u.dayGroup);
  document.querySelector('.attivita')?.setAttribute('aria-label', u.activityGroup);
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-day]')) b.setAttribute('aria-pressed', String(Number(b.dataset.day) === state.day));
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-activity]')) b.setAttribute('aria-pressed', String(b.dataset.activity === state.activity));
  set('#data', dayLabel(romeDate(new Date(), state.day), state.lang));
  revealDay();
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
  if (announce) announce.textContent = v ? `${verdictSentence(v.kind, v.activity, state.day, l)} ${explain(v, l)}` : state.status === 'loading' ? '' : u.notDownloaded;

  if (!v) {
    const msg =
      state.status !== 'loading'
        ? `${duelWaiting('?')}<h2 class="verdetto">${u.noData}</h2><p class="motivo">${u.noDataText}</p><button class="riprova" type="button" data-retry>${u.retry}</button>`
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

  const sentence = esc(verdictSentence(v.kind, v.activity, state.day, l)).replace(/(Ionio|Adriatico|Ionian|Adriatic)/, '<b>$1</b>');
  const temps = v.activity === 'bath' ? `<p class="temperature">${esc(tempsLine(v, l))}</p>` : '';
  const prev = snapshot(content);
  const focused = document.activeElement?.id;
  content.innerHTML = `${duel(v)}
<h2 class="verdetto verdetto-${v.kind}">${sentence}</h2>
<p class="motivo">${esc(explain(v, l))}</p>
${warningsBlock(v)}
${temps}
<p class="fiducia fiducia-${isRough(state.day) ? 'indicativa' : v.confidence}">${esc(confidenceText(v.confidence, l, state.day))}</p>
${hours(v)}
${spotsList(v)}`;
  if (focused) document.getElementById(focused)?.focus();
  const { pins } = playAfterRender(content, prev);
  const map = mapCard(v);
  if (map !== shownKey) {
    mapArea.innerHTML = map;
    if (pins || shownKey.startsWith('attesa') || shownKey === '') dropPins(mapArea);
    shownKey = map;
  }
  foot.innerHTML = footer();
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
  if (el.dataset.day) state.day = Math.min(PARAMS.forecastDays - 1, Math.max(0, Number(el.dataset.day) || 0));
  else if (el.dataset.activity) state.activity = el.dataset.activity === 'bath' ? 'bath' : 'calm';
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
    (pos) => {
      const p = nearestPlace(places.places, pos.coords.latitude, pos.coords.longitude);
      state.startMsg = p ? `${t().nearest} ${p.name}.` : t().outside;
      setStart(p ? p.id : state.start.place);
    },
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

document.querySelector('.giorni')?.addEventListener('scroll', fadeRow, { passive: true });
addEventListener('resize', fadeRow);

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
