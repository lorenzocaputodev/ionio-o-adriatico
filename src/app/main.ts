import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import spotsFile from '../../data/spots.json' with { type: 'json' };
import { isPayload, romeDate, type ForecastPayload } from '../data/forecast-payload.ts';
import { dayVerdict, formatWave, seaState, type Activity, type Verdict, type VerdictKind } from '../engine/verdict.ts';
import type { SpotsFile } from '../types.ts';
import { mapSvg, type SeaRole } from './map.ts';
import { dropPins, onMotionChange, playAfterRender, reducedMotion, snapshot } from './motion.ts';
import {
  choiceQuery,
  confidenceText,
  dayLabel,
  directionsUrl,
  duelWave,
  explain,
  hourPhrase,
  hourSummary,
  needsOfficialLink,
  OFFICIAL_ALERTS_URL,
  shownWarnings,
  readChoice,
  spotLine,
  spotsHeading,
  suggestedSpots,
  tempsLine,
  updatedLabel,
  verdictSentence,
  waveTexture,
} from './view-model.ts';

// --- Stato ---

const file = spotsFile as SpotsFile;
const zoneName = new Map(file.zones.map((z) => [z.id, z.name]));
const STORE_KEY = 'previsioni-v1';
type Sea = 'ionio' | 'adriatico';
const SEAS: Sea[] = ['ionio', 'adriatico'];
const SEA_NAME: Record<Sea, string> = { ionio: 'Ionio', adriatico: 'Adriatico' };

interface State {
  payload: ForecastPayload | null;
  status: 'loading' | 'ready' | 'stale' | 'error';
  day: 0 | 1;
  activity: Activity;
}

const now = new Date();
const state: State = { payload: readStored(), status: 'loading', ...readChoice(location.search, now) };

function readStored(): ForecastPayload | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const data: unknown = raw ? JSON.parse(raw) : null;
    return isPayload(data) ? data : null;
  } catch {
    return null;
  }
}

// --- Testo sicuro ---

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// --- Calcolo ---

function currentVerdict(day: 0 | 1 = state.day): Verdict | null {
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
  const boxes = SEAS.map((sea) => {
    const m = v.sides[sea].typicalWaveM;
    const st = seaState(m);
    const rough = waveTexture(m) > 0 ? ' mosso' : '';
    return `<div class="mare-box mare-${sea} ${roleOf(sea, v.kind)}${rough}" data-sea="${sea}">
<p class="solo-lettori">${SEA_NAME[sea]}: onda ${esc(formatWave(m))}, mare ${st}.</p>
<p class="mare-nome" aria-hidden="true">${SEA_NAME[sea]}</p>
<p class="mare-onda" aria-hidden="true"><span class="valore">${esc(duelWave(m))}</span><small>\u00a0m</small></p>
<p class="mare-stato" aria-hidden="true">${st}</p>
</div>`;
  }).join('');
  return `<section class="mari mari-${v.kind}" aria-label="I due mari a confronto">${boxes}</section>`;
}

function duelWaiting(text: string): string {
  const boxes = SEAS.map((sea) => `<div class="mare-box mare-${sea} attesa" data-sea="${sea}" aria-hidden="true"><p class="mare-nome">${SEA_NAME[sea]}</p><p class="mare-onda"><span class="valore">${text}</span></p></div>`).join('');
  return `<section class="mari mari-attesa">${boxes}</section>`;
}

function hours(v: Verdict): string {
  if (!v.hourly.length) return '';
  const kinds = [...new Set(v.hourly.map((h) => h.kind))];
  const label = v.hourly.map((h) => `ore ${h.hour}: ${hourPhrase(h.kind, v.activity)}`).join(', ');
  const summary = hourSummary(v.hourly, v.activity) ?? (kinds.length === 1 && kinds[0] ? `${cap(hourPhrase(kinds[0], v.activity))} per tutta la giornata.` : '');
  const bars = v.hourly.map((h) => `<span class="ora ora-${h.kind}"><i></i><small>${h.hour}</small></span>`).join('');
  const legend = kinds.map((k) => `<li><i class="ora-${k}"></i>${esc(hourPhrase(k, v.activity))}</li>`).join('');
  return `<section class="ore" aria-labelledby="ore-titolo">
<h2 id="ore-titolo">Ora per ora</h2>
<div class="barre" role="img" aria-label="${esc(label)}">${bars}</div>
${kinds.length > 1 ? `<ul class="legenda">${legend}</ul>` : ''}
${summary ? `<p class="ore-sintesi">${esc(summary)}</p>` : ''}
</section>`;
}

const cap = (s: string) => `${s[0]?.toUpperCase() ?? ''}${s.slice(1)}`;

function spotsList(v: Verdict): string {
  const items = suggestedSpots(v)
    .map(
      (d, i) => `<li data-rank="${i + 1}">
<span class="num" aria-hidden="true">${i + 1}</span>
<div class="spiaggia-testo"><p class="spiaggia-nome">${esc(d.spot.name)}</p><p class="spiaggia-info">${esc(zoneName.get(d.spot.zone) ?? '')}, ${esc(spotLine(d))}</p></div>
<a class="spiaggia-link" href="${directionsUrl(d.spot)}" target="_blank" rel="noopener" aria-label="Indicazioni per ${esc(d.spot.name)}">Vai<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3l5 5-5 5"/></svg></a>
</li>`,
    )
    .join('');
  return `<section class="scheda spiagge" aria-labelledby="spiagge-titolo"><h2 id="spiagge-titolo">${esc(spotsHeading(v.kind, v.activity))}</h2><ol>${items}</ol></section>`;
}

function mapWaiting(): string {
  const svg = mapSvg({ label: 'Mappa del Salento', ionio: { role: 'attesa', texture: 0 }, adriatico: { role: 'attesa', texture: 0 }, pins: [], moving: false });
  return `<figure class="scheda mappa-box">${svg}</figure>`;
}

function mapCard(v: Verdict): string {
  const top = suggestedSpots(v);
  const io = seaState(v.sides.ionio.typicalWaveM);
  const ad = seaState(v.sides.adriatico.typicalWaveM);
  const names = top.map((d, i) => `${i + 1} ${d.spot.name}`).join(', ');
  const svg = mapSvg({
    label: `Mappa del Salento. Ionio ${io}, Adriatico ${ad}. Spiagge indicate: ${esc(names)}.`,
    ionio: { role: roleOf('ionio', v.kind), texture: waveTexture(v.sides.ionio.typicalWaveM) },
    adriatico: { role: roleOf('adriatico', v.kind), texture: waveTexture(v.sides.adriatico.typicalWaveM) },
    pins: top.map((d, i) => ({ lat: d.spot.lat, lon: d.spot.lon, facingDeg: d.spot.facingDeg, rank: i + 1 })),
    moving: !reducedMotion(),
  });
  return `<figure class="scheda mappa-box">${svg}
<span class="etichetta etichetta-ionio ${roleOf('ionio', v.kind)}" aria-hidden="true">Ionio ${io}</span>
<span class="etichetta etichetta-adriatico ${roleOf('adriatico', v.kind)}" aria-hidden="true">Adriatico ${ad}</span>
</figure>`;
}

function footer(): string {
  const p = state.payload;
  const updated = p ? updatedLabel(p.fetchedAt, new Date()) : '';
  const stale = state.status === 'stale' ? ' Aggiornamento non riuscito: questi sono gli ultimi dati scaricati.' : '';
  return `<p class="sicurezza">È una previsione: guarda sempre il mare prima di entrare in acqua e segui la bandiera del bagnino. Emergenze in mare: <a href="tel:1530">1530</a> (Guardia Costiera) o <a href="tel:112">112</a>.</p>
<p>Calcolato sulle ore 10-17. ${updated}${stale}</p>
<p>Previsioni: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> (CC BY 4.0), modelli ICON-2I ed ECMWF. Costa: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>.</p>`;
}

// --- Disegno ---

let shownKey = '';

function render(): void {
  const content = document.getElementById('contenuto');
  const mapArea = document.getElementById('mappa-area');
  const foot = document.getElementById('piede');
  if (!content || !mapArea || !foot) return;
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-day]')) b.setAttribute('aria-pressed', String(Number(b.dataset.day) === state.day));
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-activity]')) b.setAttribute('aria-pressed', String(b.dataset.activity === state.activity));
  const dateEl = document.getElementById('data');
  if (dateEl) dateEl.textContent = dayLabel(romeDate(new Date(), state.day));

  const v = currentVerdict();
  const announce = document.getElementById('annuncio');
  if (announce) announce.textContent = v ? `${verdictSentence(v.kind, v.activity, state.day)} ${explain(v)}` : state.status === 'loading' ? '' : 'Previsioni non scaricate.';

  if (!v) {
    const msg =
      state.status !== 'loading'
        ? `${duelWaiting('?')}<h2 class="verdetto">Niente dati.</h2><p class="motivo">Le previsioni per questo giorno non sono state scaricate. Controlla la connessione e riprova.</p><button class="riprova" type="button" data-retry>Riprova</button>`
        : `${duelWaiting('…')}<h2 class="verdetto">Un momento…</h2><p class="motivo">Previsioni di vento e mare in arrivo…</p>`;
    const prev = snapshot(content);
    content.innerHTML = msg;
    playAfterRender(content, prev);
    if (shownKey !== 'attesa') mapArea.innerHTML = mapWaiting();
    shownKey = 'attesa';
    foot.innerHTML = footer();
    return;
  }

  const sentence = esc(verdictSentence(v.kind, v.activity, state.day)).replace(/(Ionio|Adriatico)/, '<b>$1</b>');
  const temps = v.activity === 'bath' ? `<p class="temperature">${esc(tempsLine(v))}</p>` : '';
  const shown = shownWarnings(v, state.day === 0 ? currentVerdict(1) : null);
  const official = needsOfficialLink(shown) ? `<p class="avviso-link">Allerte ufficiali: <a href="${OFFICIAL_ALERTS_URL}" target="_blank" rel="noopener">Protezione Civile Puglia</a></p>` : '';
  const warnings = shown.length ? `<div class="avvisi" role="note" aria-label="Avvisi di sicurezza">${shown.map((w) => `<p class="avviso avviso-${w.kind}">${esc(w.text)}</p>`).join('')}${official}</div>` : '';
  const prev = snapshot(content);
  content.innerHTML = `${duel(v)}
<h2 class="verdetto verdetto-${v.kind}">${sentence}</h2>
<p class="motivo">${esc(explain(v))}</p>
${warnings}
${temps}
<p class="fiducia fiducia-${v.confidence}">${esc(confidenceText(v.confidence))}</p>
${hours(v)}
${spotsList(v)}`;
  const { pins } = playAfterRender(content, prev);
  const map = mapCard(v);
  if (map !== shownKey) {
    mapArea.innerHTML = map;
    if (pins || shownKey === 'attesa' || shownKey === '') dropPins(mapArea);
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
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(payload));
    } catch {}
  } catch {
    state.status = state.payload ? 'stale' : 'error';
  }
  render();
}

// --- Avvio ---

document.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-day],[data-activity],[data-retry]');
  if (!t) return;
  if (t.dataset.day) state.day = t.dataset.day === '1' ? 1 : 0;
  else if (t.dataset.activity) state.activity = t.dataset.activity === 'bath' ? 'bath' : 'calm';
  else if (t.hasAttribute('data-retry')) {
    state.status = 'loading';
    render();
    void load();
    return;
  }
  history.replaceState(null, '', choiceQuery(state.day, state.activity));
  render();
});

function lightPin(e: Event, on: boolean): void {
  const li = (e.target as HTMLElement).closest<HTMLElement>('.spiagge li[data-rank]');
  if (!li) return;
  document.querySelector(`.pin[data-rank="${li.dataset.rank}"]`)?.classList.toggle('acceso', on);
}
for (const [type, on] of [['pointerover', true], ['pointerout', false], ['focusin', true], ['focusout', false]] as const) {
  document.addEventListener(type, (e) => lightPin(e, on));
}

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
