import { angleDiff } from '../geo/projection.ts';
import { PARAMS } from './params.ts';
import type { SpotDay } from './verdict.ts';

// --- Avvisi di sicurezza ---

export type WarningKind = 'temporale' | 'mareggiata' | 'risacca' | 'vento-da-terra';

export interface Warning {
  kind: WarningKind;
  text: string;
}

type MainSide = 'adriatico' | 'ionio';

const hourOf = (time: string) => Number(time.slice(11, 13));
const m1 = (m: number) => `${m.toFixed(1).replace('.', ',')}\u00a0m`;

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] ?? 0) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
}

// --- Temporali: ore in cui almeno una spiaggia su cinque ne ha uno ---

export function stormHours(days: SpotDay[]): number[] {
  const out: number[] = [];
  for (let hour = PARAMS.dayWindow.fromHour; hour <= PARAMS.dayWindow.toHour; hour++) {
    const at = days.map((d) => d.hours.find((h) => hourOf(h.time) === hour)).filter((h) => h !== undefined);
    if (at.length && at.filter((h) => h.storm).length / at.length >= PARAMS.stormSpotShare) out.push(hour);
  }
  return out;
}

export function hoursText(hours: number[]): string {
  const first = hours[0];
  const last = hours[hours.length - 1];
  if (first === undefined || last === undefined) return '';
  return first === last ? `verso le ${first}` : `tra le ${first} e le ${last}`;
}

// --- Mareggiata: onda al largo da «agitato» in su (mediana delle spiagge del lato) ---

export function roughSides(days: SpotDay[]): { side: MainSide; waveM: number }[] {
  const out: { side: MainSide; waveM: number }[] = [];
  for (const side of ['ionio', 'adriatico'] as const) {
    const peaks = days
      .filter((d) => d.spot.side === side)
      .map((d) => Math.max(...d.hours.map((h) => h.seaWaveM ?? 0)))
      .filter((x) => Number.isFinite(x));
    const waveM = peaks.length ? median(peaks) : 0;
    if (waveM >= PARAMS.seaStateM.veryRough) out.push({ side, waveM });
  }
  return out;
}

// --- Correnti di risacca: onda a riva che arriva quasi dritta ---

export function ripWaveM(d: SpotDay): number | null {
  const risky = d.hours.filter(
    (h) => h.localWaveM >= PARAMS.ripWaveM && h.waveFromDeg !== null && angleDiff(h.waveFromDeg, d.spot.facingDeg) <= PARAMS.ripMaxAngleDeg,
  );
  return risky.length >= PARAMS.ripMinHours ? Math.max(...risky.map((h) => h.localWaveM)) : null;
}

// --- Testi, dal più grave ---

export function safetyWarnings(days: SpotDay[], top: SpotDay | undefined): Warning[] {
  const out: Warning[] = [];
  const storms = stormHours(days);
  if (storms.length) {
    out.push({ kind: 'temporale', text: `Temporali possibili ${hoursText(storms)}: al primo tuono esci dall’acqua e allontanati dalla spiaggia.` });
  }
  const rough = roughSides(days);
  if (rough.length) {
    const where = rough.length === 2 ? 'su tutti e due i mari' : rough[0]?.side === 'ionio' ? 'sullo Ionio' : 'sull’Adriatico';
    const waveM = Math.max(...rough.map((r) => r.waveM));
    out.push({ kind: 'mareggiata', text: `Mareggiata ${where}, onde al largo di ${m1(waveM)}: stai lontano da scogli e moli.` });
  }
  if (top) {
    const rip = ripWaveM(top);
    if (rip !== null) {
      out.push({
        kind: 'risacca',
        text: `A ${top.spot.name} onda di ${m1(rip)} dritta verso riva: sulla sabbia possono formarsi correnti che tirano al largo. Fai il bagno vicino al bagnino.`,
      });
    }
    if (top.hours.some((h) => h.wind === 'da terra' && h.windKmh > PARAMS.offshoreWarnKmh)) {
      out.push({ kind: 'vento-da-terra', text: `Vento da terra a ${top.spot.name}: occhio a materassini e SUP, il vento spinge al largo.` });
    }
  }
  return out;
}
