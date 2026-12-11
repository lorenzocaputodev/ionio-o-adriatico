import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import { isPayload, romeDate } from '../data/forecast-payload.ts';
import { PARAMS } from '../engine/params.ts';
import { ACTIVITIES, type Verdict } from '../engine/verdict.ts';
import { drawCard, type CardData, type CardSea } from './card.ts';
import { cap, SEA_NAME, type Sea } from './i18n.ts';
import { inAppBrowser, installMode, isIos, type InstallPromptEvent } from './install.ts';
import { placeFigures } from './figures.ts';
import { closePanel, countSeas, dropPins, fadeSeas, onMotionChange, openPanel, playAfterRender, snapshot } from './motion.ts';
import { geoErrorText, nearestPlace, readBottom } from './start.ts';
import { activityIcon } from './icons.ts';
import { activityHint, cardSpotLine, choiceQuery, chipMonth, dayChip, dayLabel, explain, tempsLine, verdictSentence, waveTexture } from './view-model.ts';
import { places, placesReady, STORE_KEY, START_KEY, LANG_KEY, BOTTOM_KEY, state, t, reach, esc, safeSet, currentVerdict, type State } from './state.ts';
import { roleOf, duelBox, shownSpots, hours, warningsBlock, spotsList, mapWaiting, mapCard, footer, fiducia } from './sections.ts';

// --- Testata ---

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
  }).join('') + '<span class="giorni-segno" aria-hidden="true"></span>';
}

function activityRow(): void {
  const row = document.querySelector<HTMLElement>('.attivita');
  if (!row || row.dataset.key === state.lang) return;
  row.dataset.key = state.lang;
  row.innerHTML = ACTIVITIES.map((a) => `<button type="button" id="attivita-${a}" data-activity="${a}" aria-pressed="false">${activityIcon(a)}${esc(t()[a])}</button>`).join('');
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

function moveDayMark(): void {
  const row = document.querySelector<HTMLElement>('.giorni');
  const mark = row?.querySelector<HTMLElement>('.giorni-segno');
  const btn = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (!row || !mark || !btn) return;
  mark.style.setProperty('--x', `${btn.offsetLeft}px`);
  mark.style.setProperty('--w', `${btn.offsetWidth}px`);
  if (!row.classList.contains('pronto')) requestAnimationFrame(() => row.classList.add('pronto'));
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
  const langBtn = document.querySelector('[data-lang]');
  if (langBtn) langBtn.innerHTML = `<span class="lingua-lunga">${u.langButton}</span><span class="lingua-corta">${state.lang === 'it' ? 'EN' : 'IT'}</span>`;
  document.querySelector('[data-lang]')?.setAttribute('aria-label', u.langLabel);
  document.querySelector('[data-lang]')?.setAttribute('lang', state.lang === 'it' ? 'en' : 'it');
  document.querySelector('.giorni')?.setAttribute('aria-label', u.dayGroup);
  set('#attivita-titolo', u.activityGroup);
  set('#attivita-spiega', activityHint(state.activity, state.lang));
  document.getElementById('mappa-area')?.setAttribute('aria-label', u.map);
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-day]')) b.setAttribute('aria-pressed', String(Number(b.dataset.day) === state.day));
  moveDayMark();
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-activity]')) b.setAttribute('aria-pressed', String(b.dataset.activity === state.activity));
  set('#data', dayLabel(romeDate(new Date(), state.day), state.lang));
  document.getElementById('data')?.toggleAttribute('hidden', state.day > 1);
  const choice = `${state.day}-${state.activity}-${state.lang}`;
  if (choice !== revealed) {
    revealed = choice;
    reveal('.giorni', `giorno-${state.day}`);
    reveal('.attivita', `attivita-${state.activity}`);
  } else fadeRows();
}

// --- Disegno ---

let shownKey = '';
let mapIdle = false;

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
    const loading = state.status === 'loading';
    const msg = !loading
      ? `<h2 class="verdetto">${noSky ? u.noSky : u.noData}</h2><p class="motivo">${noSky ? u.noSkyText : u.noDataText}</p><button class="azione riprova" type="button" data-retry>${u.retry}</button>`
      : `<h2 class="verdetto">${u.waiting}</h2><p class="motivo">${u.waitingText}</p>`;
    const prev = snapshot(content, mapArea);
    content.innerHTML = msg;
    playAfterRender(content, prev);
    const map = mapWaiting(loading ? '…' : '?');
    if (shownKey !== map) mapArea.innerHTML = map;
    shownKey = map;
    mapIdle = true;
    foot.innerHTML = loading ? '' : footer(installNow());
    return;
  }

  const sentence = esc(verdictSentence(v.kind, v.activity, state.day, l, new Date(), v.sun)).replace(/(Ionio|Adriatico|Ionian|Adriatic)/, '<b>$1</b>');
  const temps = v.activity === 'bath' ? `<p class="temperature">${esc(tempsLine(v, l))}</p>` : '';
  const prev = snapshot(content, mapArea);
  const focused = document.activeElement?.id;
  content.innerHTML = `<h2 class="verdetto verdetto-${v.kind}" data-kind="${v.kind}">${sentence}</h2>
<p class="motivo">${esc(explain(v, l))}</p>
${warningsBlock(v)}
${temps}
${fiducia(v)}
${hours(v)}
${spotsList(v)}`;
  const { pins } = playAfterRender(content, prev);
  const map = mapCard(v);
  if (map !== shownKey) {
    mapArea.innerHTML = map;
    placeFigures(mapArea.querySelector('.mappa-box'));
    if (pins || mapIdle || shownKey === '') dropPins(mapArea);
    countSeas(mapArea, prev);
    fadeSeas(mapArea, prev);
    shownKey = map;
    mapIdle = false;
  }
  foot.innerHTML = footer(installNow());
  if (focused && document.activeElement?.id !== focused) document.getElementById(focused)?.focus();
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
    state.startMsg = '';
    if (state.startOpen) {
      closePanel(document.getElementById('partenza'), () => {
        state.startOpen = false;
        render();
      });
    } else {
      state.startOpen = true;
      render();
      openPanel(document.getElementById('partenza'));
    }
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
addEventListener('resize', () => {
  fadeRows();
  moveDayMark();
});
void document.fonts?.ready.then(moveDayMark);

// --- Card da condividere ---

const CARD_TEXT: Record<Sea, string> = { ionio: '#0b847b', adriatico: '#2f6fdb' };
const CARD_FILL: Record<Sea | 'grigio', string> = { ionio: '#16a99f', adriatico: '#3b7be0', grigio: '#8ea0ae' };

function cardData(v: Verdict): CardData {
  const l = state.lang;
  const u = t();
  const top = shownSpots(v, reach()).spots;
  const sea = (s: Sea): CardSea => {
    const b = duelBox(v, s);
    const role = roleOf(s, v.kind);
    return { name: SEA_NAME[l][s], value: b.value, unit: b.unit, word: b.tag, fill: role === 'perde' ? CARD_FILL.grigio : CARD_FILL[s], big: role === 'vince', past: !!b.past, texture: v.activity === 'sun' ? 0 : waveTexture(v.sides[s].typicalWaveM) };
  };
  const winner = v.kind === 'ionio' || v.kind === 'adriatico' ? v.kind : null;
  const first = top[0];
  return {
    title: 'Ionio o Adriatico?',
    dateLine: `${cap(dayLabel(romeDate(new Date(), state.day), l))} · ${u[v.activity]}`,
    seas: { ionio: sea('ionio'), adriatico: sea('adriatico') },
    pins: top.map((d, i) => ({ lat: d.spot.lat, lon: d.spot.lon, facingDeg: d.spot.facingDeg, rank: i + 1 })),
    sentence: verdictSentence(v.kind, v.activity, state.day, l, new Date(), v.sun),
    highlight: winner ? { word: SEA_NAME[l][winner], color: CARD_TEXT[winner] } : null,
    spot: first ? cardSpotLine(v.kind, v.activity, first.spot.name, l) : null,
    site: location.host || 'ionioadriatico.pages.dev',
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
const installNow = () => installMode({ standalone: isStandalone(), hasPrompt: installPrompt !== null, ios: isIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints), inApp: inAppBrowser(navigator.userAgent) });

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

void placesReady.then(() => {
  if (state.start.place || state.startOpen) render();
});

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
const replace = () => placeFigures(document.querySelector('#mappa-area .mappa-box'));
const mapHost = document.getElementById('mappa-area');
if (mapHost) new ResizeObserver(replace).observe(mapHost);
void document.fonts.ready.then(replace);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register('/sw.js');
}
