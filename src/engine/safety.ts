import { angleDiff } from '../geo/projection.ts';
import { PARAMS } from './params.ts';
import type { SpotDay } from './verdict.ts';

// --- Avvisi di sicurezza ---

type MainSide = 'adriatico' | 'ionio';

export type Warning =
  | { kind: 'temporale'; hours: number[] }
  | { kind: 'mareggiata'; sides: MainSide[]; waveM: number; tomorrow: boolean }
  | { kind: 'risacca'; spot: string; waveM: number }
  | { kind: 'vento-da-terra'; spot: string }
  | { kind: 'da-lontano' };

export type WarningKind = Warning['kind'];

const hourOf = (time: string) => Number(time.slice(11, 13));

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

// --- Avvisi del giorno, dal più grave ---

export function safetyWarnings(days: SpotDay[], top: SpotDay | undefined): Warning[] {
  const out: Warning[] = [];
  const storms = stormHours(days);
  if (storms.length) out.push({ kind: 'temporale', hours: storms });
  const rough = roughSides(days);
  if (rough.length) out.push({ kind: 'mareggiata', sides: rough.map((r) => r.side), waveM: Math.max(...rough.map((r) => r.waveM)), tomorrow: false });
  if (top) {
    const rip = ripWaveM(top);
    if (rip !== null && top.spot.bottom !== 'scoglio') out.push({ kind: 'risacca', spot: top.spot.name, waveM: rip });
    if (top.hours.some((h) => h.wind === 'da terra' && h.windKmh > PARAMS.offshoreWarnKmh)) out.push({ kind: 'vento-da-terra', spot: top.spot.name });
  }
  return out;
}
