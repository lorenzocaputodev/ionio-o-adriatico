import '@fontsource-variable/bodoni-moda/opsz.css';
import '@fontsource-variable/atkinson-hyperlegible-next/index.css';
import './style.css';
import spotsFile from '../../data/spots.json' with { type: 'json' };
import { romeDate, type ForecastPayload } from '../data/forecast-payload.ts';
import { dayVerdict, seaState, type Activity, type Verdict } from '../engine/verdict.ts';
import type { SpotsFile } from '../types.ts';
import { mapSvg, type MapDot } from './map.ts';
import {
  answerWord,
  choiceQuery,
  confidenceText,
  dayLabel,
  directionsUrl,
  readChoice,
  scoreLevel,
  spotLine,
  spotsHeading,
  suggestedSpots,
  tempsLine,
  timeLabel,
  waveTexture,
} from './view-model.ts';

// --- Stato ---

const file = spotsFile as SpotsFile;
const zoneName = new Map(file.zones.map((z) => [z.id, z.name]));
const STORE_KEY = 'previsioni-v1';
const SCENE_COLOR: Record<string, string> = {
  ionio: '#0A6560',
  adriatico: '#183E8C',
  entrambi: '#135670',
  nessuno: '#46525C',
  attesa: '#46525C',
};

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
    return raw ? (JSON.parse(raw) as ForecastPayload) : null;
  } catch {
    return null;
  }
}

// --- Testo sicuro ---

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// --- Calcolo ---

function currentVerdict(): Verdict | null {
  const p = state.payload;
  if (!p) return null;
  const date = romeDate(new Date(), state.day);
  if (!p.days.includes(date)) return null;
  try {
    return dayVerdict(file.spots, new Map(Object.entries(p.spots)), date, state.activity);
  } catch {
    return null;
  }
}

// --- Disegno ---

function setScene(scene: string): void {
  const app = document.querySelector<HTMLElement>('.app');
  if (app) app.dataset.scene = scene;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', SCENE_COLOR[scene] ?? '#46525C');
}

function mapFor(v: Verdict | null): string {
  if (!v) {
    return mapSvg({
      label: 'Mappa del Salento',
      ionio: { texture: 0, name: 'Ionio', state: '' },
      adriatico: { texture: 0, name: 'Adriatico', state: '' },
      dots: [],
    });
  }
  const top = suggestedSpots(v);
  const dots: MapDot[] = v.ranking.map((d) => {
    const i = top.indexOf(d);
    return { lat: d.spot.lat, lon: d.spot.lon, facingDeg: d.spot.facingDeg, level: scoreLevel(d.score), rank: i >= 0 ? i + 1 : null };
  });
  const io = seaState(v.sides.ionio.typicalWaveM);
  const ad = seaState(v.sides.adriatico.typicalWaveM);
  const names = top.map((d, i) => `${i + 1} ${d.spot.name}`).join(', ');
  return mapSvg({
    label: `Mappa del Salento. Ionio ${io}, Adriatico ${ad}. Spiagge indicate: ${names}.`,
    ionio: { texture: waveTexture(v.sides.ionio.typicalWaveM), name: 'Ionio', state: io },
    adriatico: { texture: waveTexture(v.sides.adriatico.typicalWaveM), name: 'Adriatico', state: ad },
    dots,
  });
}

function legend(): string {
  return `<ul class="legenda" aria-label="Legenda della mappa">
<li><svg viewBox="-1.2 -1.2 2.4 2.4" aria-hidden="true"><circle class="punto punto-good" r="1"/></svg>mare adatto</li>
<li><svg viewBox="-1.2 -1.2 2.4 2.4" aria-hidden="true"><circle class="punto punto-ok" r="0.85"/></svg>così così</li>
<li><svg viewBox="-1.2 -1.2 2.4 2.4" aria-hidden="true"><circle class="punto punto-bad" r="0.45"/></svg>sconsigliato</li>
</ul>`;
}

function spotsList(v: Verdict): string {
  const items = suggestedSpots(v)
    .map(
      (d) => `<li>
<p class="spiaggia-nome">${esc(d.spot.name)}</p>
<p class="spiaggia-info">${esc(zoneName.get(d.spot.zone) ?? '')}: ${esc(spotLine(d))}</p>
<a class="spiaggia-link" href="${directionsUrl(d.spot)}" target="_blank" rel="noopener">Indicazioni</a>
</li>`,
    )
    .join('');
  return `<section class="spiagge"><h2>${esc(spotsHeading(v.kind, v.activity))}</h2><ol>${items}</ol></section>`;
}

function footer(): string {
  const p = state.payload;
  const updated = p ? `Aggiornato alle ${timeLabel(p.fetchedAt)}.` : '';
  const stale = state.status === 'stale' ? ' Aggiornamento non riuscito: questi sono gli ultimi dati scaricati.' : '';
  return `<footer class="piede">
<p>Voti calcolati sulle ore 10-17. ${updated}${stale}</p>
<p>È una previsione: guarda sempre il mare prima di entrare in acqua.</p>
<p>Previsioni: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> (CC BY 4.0), modelli ICON-2I ed ECMWF. Costa: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>.</p>
</footer>`;
}

function render(): void {
  const content = document.getElementById('contenuto');
  if (!content) return;
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-day]')) b.setAttribute('aria-pressed', String(Number(b.dataset.day) === state.day));
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-activity]')) b.setAttribute('aria-pressed', String(b.dataset.activity === state.activity));
  const dateEl = document.getElementById('data');
  if (dateEl) dateEl.textContent = dayLabel(romeDate(new Date(), state.day));

  const v = currentVerdict();
  const announce = document.getElementById('annuncio');
  if (announce) announce.textContent = v ? `${answerWord(v.kind, v.activity)} ${v.reason}` : state.status === 'error' ? 'Previsioni non scaricate.' : '';
  if (!v) {
    setScene('attesa');
    const msg =
      state.status === 'error'
        ? `<p class="risposta risposta-piccola">Niente dati.</p><p class="motivo">Previsioni non scaricate. Controlla la connessione e riprova.</p><button class="riprova" type="button" data-retry>Riprova</button>`
        : `<p class="risposta risposta-piccola">Un momento…</p><p class="motivo">Previsioni di vento e mare in arrivo…</p>`;
    content.innerHTML = `<section class="verdetto">${msg}</section><figure class="mappa-box">${mapFor(null)}</figure>${footer()}`;
    return;
  }

  setScene(v.kind);
  const warnings = v.warnings.map((w) => `<p class="avviso">${esc(w)}</p>`).join('');
  const temps = v.activity === 'bath' ? `${esc(tempsLine(v))} ` : '';
  content.innerHTML = `<section class="verdetto">
<p class="risposta">${esc(answerWord(v.kind, v.activity))}</p>
<p class="motivo">${esc(v.reason)}</p>
<p class="dettaglio">${temps}${esc(confidenceText(v.confidence))}</p>
${warnings}
</section>
<figure class="mappa-box">${mapFor(v)}<figcaption>${legend()}</figcaption></figure>
${spotsList(v)}
${footer()}`;
}

// --- Dati ---

async function load(): Promise<void> {
  try {
    const res = await fetch('/api/forecast');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = (await res.json()) as ForecastPayload;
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

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !state.payload) return;
  if (Date.now() - Date.parse(state.payload.fetchedAt) > 60 * 60 * 1000) void load();
});

render();
void load();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register('/sw.js');
}
