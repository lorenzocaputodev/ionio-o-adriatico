import accuracyFile from '../../data/precisione.json' with { type: 'json' };
import resortsFile from '../../data/resorts.json' with { type: 'json' };
import type { AccuracyReport } from '../engine/accuracy.ts';
import { algaeAlert, closedForBath } from '../engine/water.ts';
import type { Activity, SpotDay, Verdict, VerdictKind } from '../engine/verdict.ts';
import { romeDate } from '../data/forecast-payload.ts';
import { dayWindow } from '../engine/sun.ts';
import type { AlgaeSample, WaterSample } from '../types.ts';
import { cap, SEA_NAME, seaWord, zoneLabel, type Sea } from './i18n.ts';
import { mapSvg, type SeaRole } from './map.ts';
import { reducedMotion } from './motion.ts';
import { bottomText, closestSpot, MAX_MINUTES, minutesText, noneInReach, noneOfBottom, startLabel, suggestedSpots, type BottomFilter, type Reach } from './start.ts';
import { algaeText, closedNote, confidenceLine, directionsUrl, duelWave, hourPhrase, hourSummary, romeHour, needsOfficialLink, OFFICIAL_ALERTS_URL, shownWarnings, SKY, spotLine, resortsText, spotsHeading, timeLabel, updatedLabel, warningText, waveText, waterLine, waterSummary, waveTexture, windWord } from './view-model.ts';
import type { InstallMode } from './install.ts';
import { file, places, zoneName, SEAS, state, t, reach, esc, currentVerdict } from './state.ts';
import { SHARE_ICON } from './share.ts';

// --- Pezzi della schermata ---

const LOCATE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M14 2 2 6.8l5.2 2 2 5.2z"/></svg>';

export function roleOf(sea: Sea, kind: VerdictKind): SeaRole {
  if (kind === 'entrambi') return 'pari';
  return kind === sea ? 'vince' : 'perde';
}

// --- Riquadri dei due mari ---

export function duelBox(v: Verdict, sea: Sea): { reader: string; value: string; unit: string; word: string; tag: string; past?: boolean } {
  const l = state.lang;
  const u = t();
  if (v.activity === 'sun') {
    const m = sea === 'adriatico' ? v.sun?.rise : v.sun?.set;
    const what = sea === 'adriatico' ? u.sunrise : u.sunset;
    if (!m) return { reader: `${SEA_NAME[l][sea]}: ${what} –.`, value: '–', unit: '', word: what, tag: what };
    const time = timeLabel(new Date(m.ms).toISOString());
    if (m.past) {
      const over = sea === 'adriatico' ? u.sunrisePast : u.sunsetPast;
      return { reader: `${SEA_NAME[l][sea]}: ${over} (${time}).`, value: time, unit: '', word: over, tag: what, past: true };
    }
    return { reader: `${SEA_NAME[l][sea]}: ${what} ${time}, ${SKY[l][m.sky]}.`, value: time, unit: '', word: `${what} · ${SKY[l][m.sky]}`, tag: what };
  }
  if (v.activity === 'walk' || v.activity === 'kite') {
    const kmh = Math.round(v.sides[sea].typicalWindKmh);
    const word = windWord(kmh, l);
    return { reader: `${SEA_NAME[l][sea]}: ${u.wind} ${kmh}\u00a0km/h, ${word}.`, value: String(kmh), unit: '\u00a0km/h', word, tag: word };
  }
  const m = v.sides[sea].typicalWaveM;
  const st = seaWord(m, l);
  return { reader: `${SEA_NAME[l][sea]}: ${u.wave} ${waveText(m, l)}, ${u.sea} ${st}.`, value: duelWave(m, l), unit: '\u00a0m', word: st, tag: st };
}

function seaFigure(sea: Sea, role: SeaRole, value: string, unit = '', word = '', past = false): string {
  return `<div class="mare-dato mare-dato-${sea} ${role}${past ? ' passato' : ''}" data-sea="${sea}" aria-hidden="true">
<span class="mare-nome">${SEA_NAME[state.lang][sea]}</span>
<span class="mare-onda"><span class="valore">${esc(value)}</span>${unit ? `<small>${unit}</small>` : ''}</span>
${word ? `<span class="mare-stato">${esc(word)}</span>` : ''}
</div>`;
}

export function hours(v: Verdict): string {
  const l = state.lang;
  if (!v.hourly.length) return '';
  const kinds = [...new Set(v.hourly.map((h) => h.kind))];
  const label = v.hourly.map((h) => `${t().hourWord} ${h.hour}: ${hourPhrase(h.kind, v.activity, l)}`).join(', ');
  const summary = hourSummary(v.hourly, v.activity, l) ?? (kinds.length === 1 && kinds[0] ? `${cap(hourPhrase(kinds[0], v.activity, l))} ${t().allDay}` : '');
  const now = state.day === 0 ? romeHour(new Date()) : -1;
  const when = (hour: number) => (hour < now ? ' ora-passata' : hour === now ? ' ora-adesso' : '');
  const bars = v.hourly.map((h) => `<span class="ora ora-${h.kind}${when(h.hour)}"><i></i><small>${h.hour}</small></span>`).join('');
  const legend = kinds.map((k) => `<li><i class="ora-${k}"></i>${esc(hourPhrase(k, v.activity, l))}</li>`).join('');
  return `<section class="scheda ore" aria-labelledby="ore-titolo">
<h2 id="ore-titolo">${t().hoursTitle}</h2>
<div class="barre" role="img" aria-label="${esc(label)}">${bars}</div>
${kinds.length > 1 ? `<ul class="legenda">${legend}</ul>` : ''}
${summary ? `<p class="ore-sintesi">${esc(summary)}</p>` : ''}
</section>`;
}

export function warningsBlock(v: Verdict): string {
  const shown = shownWarnings(v, state.day === 0 ? currentVerdict(1) : null);
  if (!shown.length) return '';
  const official = needsOfficialLink(shown) ? `<p class="avviso-link">${t().officialAlerts} <a href="${OFFICIAL_ALERTS_URL}" target="_blank" rel="noopener">Protezione Civile Puglia</a></p>` : '';
  const items = shown.map((w) => `<p class="avviso avviso-${w.kind}">${esc(warningText(w, state.lang))}</p>`).join('');
  return `<div class="avvisi" role="note" aria-label="${t().warningsLabel}">${items}${official}</div>`;
}

const usesBottom = (a: Activity) => a === 'bath' || a === 'calm';

export function shownSpots(v: Verdict, r: Reach | null): { spots: SpotDay[]; note: string } {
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
<button type="button" class="azione partenza-gps" id="partenza-gps" data-start-gps>${LOCATE_ICON}${t().useLocation}</button></div>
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
  const line = waterLine(w, day, l);
  const quality = line ? `<p class="spiaggia-acqua${line.ok ? '' : ' fuori'}">${esc(line.text)}</p>` : '';
  const alga = a && algaeAlert(a, day) ? `<p class="spiaggia-acqua fuori">${esc(algaeText(a, l))}</p>` : '';
  return quality + alga;
}

export function fiducia(v: Verdict): string {
  const c = confidenceLine(v.confidence, accuracyFile as AccuracyReport, v.activity, state.day, state.lang);
  return `<details class="fiducia fiducia-${c.level}"><summary>${esc(c.short)}</summary><p>${esc(c.text)}</p></details>`;
}

export function spotsList(v: Verdict): string {
  const l = state.lang;
  const r = reach();
  const { spots, note: reachNote } = shownSpots(v, r);
  const water = usesBottom(v.activity) ? (state.payload?.water ?? {}) : {};
  const algae = usesBottom(v.activity) ? (state.payload?.algae ?? {}) : {};
  const closed = v.activity === 'bath' ? file.spots.filter((s) => closedForBath(water[s.id], v.date)).map((s) => s.name) : [];
  const note = [reachNote, closedNote(closed, l)].filter(Boolean).join(' ');
  const summary = usesBottom(v.activity) ? waterSummary(spots.map((d) => water[d.spot.id]), v.date, l) : null;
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
${note ? `<p class="spiagge-nota">${esc(note)}</p>` : ''}<ol>${items}</ol>${summary ? `<p class="acqua-nota">${esc(summary)}</p>` : ''}</section>`;
}

export function mapWaiting(text: string): string {
  const svg = mapSvg({ label: t().map, ionio: { role: 'attesa', texture: 0 }, adriatico: { role: 'attesa', texture: 0 }, pins: [], moving: false });
  return `<figure class="scheda mappa-box">${svg}${SEAS.map((sea) => seaFigure(sea, 'attesa', text)).join('')}</figure>`;
}

export function mapCard(v: Verdict): string {
  const top = shownSpots(v, reach()).spots;
  const texture = (sea: Sea) => (v.activity === 'sun' ? 0 : waveTexture(v.sides[sea].typicalWaveM));
  const names = top.map((d, i) => `${i + 1} ${d.spot.name}`).join(', ');
  const boxes = SEAS.map((sea) => ({ sea, box: duelBox(v, sea) }));
  const svg = mapSvg({
    label: `${t().map}. ${t().mapSpots} ${esc(names)}.`,
    ionio: { role: roleOf('ionio', v.kind), texture: texture('ionio') },
    adriatico: { role: roleOf('adriatico', v.kind), texture: texture('adriatico') },
    pins: top.map((d, i) => ({ lat: d.spot.lat, lon: d.spot.lon, facingDeg: d.spot.facingDeg, rank: i + 1 })),
    moving: !reducedMotion(),
  });
  return `<figure class="scheda mappa-box mappa-${v.kind}">${svg}
<figcaption class="solo-lettori">${boxes.map(({ box }) => esc(box.reader)).join(' ')}</figcaption>
${boxes.map(({ sea, box }) => seaFigure(sea, roleOf(sea, v.kind), box.value, box.unit, box.tag, box.past)).join('')}
<div class="mappa-azioni"><button type="button" class="azione condividi" id="condividi" data-share>${SHARE_ICON}${t().share}</button></div>
</figure>`;
}

function windowText(): string {
  const w = dayWindow(romeDate(new Date(), state.day));
  return t().window.replace('{from}', String(w.fromHour)).replace('{to}', String(w.toHour));
}

export function footer(mode: InstallMode): string {
  const p = state.payload;
  const u = t();
  const updated = p ? updatedLabel(p.fetchedAt, new Date(), state.lang) : '';
  const stale = state.status === 'stale' ? ` ${u.staleNote}` : '';
  const ext = 'target="_blank" rel="noopener"';
  const install = mode
    ? `<p class="installa"><button type="button" class="azione" id="installa" data-install${mode === 'ios' ? ` aria-expanded="${state.installHelp}" aria-controls="installa-aiuto"` : ''}>${u.install}</button></p>${mode === 'ios' && state.installHelp ? `<p class="installa-aiuto" id="installa-aiuto">${u.installIos}</p>` : ''}`
    : '';
  return `${install}<p class="sicurezza">${u.safety} ${u.emergency} <a href="tel:1530">1530</a> (${u.coastGuard}) ${u.or} <a href="tel:112">112</a>.</p>
<p>${state.activity === 'sun' ? u.windowSun : windowText()} ${updated}${stale}</p>
<p>${u.sources} <a href="https://open-meteo.com/" ${ext}>Open-Meteo</a> (CC BY 4.0), © <a href="https://www.openstreetmap.org/copyright" ${ext}>OpenStreetMap</a>, <a href="https://project-osrm.org/" ${ext}>OSRM</a>, <a href="https://www.arpa.puglia.it/" ${ext}>ARPA Puglia</a> (CC BY 4.0), <a href="https://www.isprambiente.gov.it/" ${ext}>ISPRA</a> - Rete Ondametrica Nazionale (CC BY 4.0). <a href="/metodo.html?lingua=${state.lang}">${u.method}</a> · <a href="/privacy.html?lingua=${state.lang}">${u.privacy}</a></p>`;
}
