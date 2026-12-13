import { fetchAt } from '../geo/coast.ts';
import { angleDiff } from '../geo/projection.ts';
import type { HourForecast, Spot } from '../types.ts';
import { PARAMS } from './params.ts';
import { windRelation, type WindRelation } from './wind.ts';

// --- Onda che arriva a riva ---

export function shelterFactor(spot: Pick<Spot, 'fetchKm' | 'facingDeg'>, waveFromDeg: number, stepDeg = 10): number {
  const open = Math.min(1, fetchAt(spot.fetchKm, stepDeg, waveFromDeg) / PARAMS.shelterFullKm);
  const byFetch = PARAMS.shelterMinFactor + (1 - PARAMS.shelterMinFactor) * open;
  const ang = (angleDiff(waveFromDeg, spot.facingDeg) * Math.PI) / 180;
  const byAngle = Math.max(PARAMS.angleMinFactor, 0.5 + 0.5 * Math.cos(ang));
  return byFetch * byAngle;
}

type WaveSpot = Pick<Spot, 'fetchKm' | 'facingDeg'> & { side?: Spot['side'] };

export function waveScale(spot: WaveSpot): number {
  if (!spot.side) return 1;
  const sea = spot.side === 'leuca' ? (spot.facingDeg < PARAMS.leucaSplitDeg ? 'adriatico' : 'ionio') : spot.side;
  return PARAMS.waveScale[sea];
}

export function seaWaveM(spot: WaveSpot, h: HourForecast): number | null {
  return h.waveM === null ? null : Math.round(h.waveM * waveScale(spot) * 100) / 100;
}

export function localWaveM(spot: WaveSpot, h: HourForecast): number {
  const sea = seaWaveM(spot, h);
  if (sea === null || h.waveFromDeg === null) return 0;
  return sea * shelterFactor(spot, h.waveFromDeg);
}

// --- Surf: ritmo dell'onda lunga se il mare non è piatto (scala Douglas), altrimenti del mare intero ---

export function surfPeriodS(h: HourForecast): number | null {
  const swell = h.swellM != null && h.swellM >= PARAMS.seaStateM.flat && h.swellPeriodS != null ? h.swellPeriodS : null;
  if (swell === null) return h.wavePeriodS;
  return Math.max(swell, h.wavePeriodS ?? 0);
}

// --- Kite: fasce delle scuole (0 niente, 1 si parte o forte, 2 ideale); raffiche forti come il vento; mai da terra ---

function kiteBand(kmh: number): number {
  const k = PARAMS.kiteKmh;
  if (kmh < k.start || kmh >= k.tooStrong) return 0;
  return kmh >= k.ideal && kmh < k.strong ? 2 : 1;
}

function kiteClass(h: HourForecast, wind: WindRelation, storm: boolean): number {
  if (wind === 'da terra' || storm) return 0;
  const gust = h.gustKmh >= PARAMS.kiteKmh.tooStrong ? 0 : h.gustKmh >= PARAMS.kiteKmh.strong ? 1 : 2;
  return Math.min(kiteBand(h.windKmh), gust);
}

// --- Passeggiata: forza Beaufort del vento medio ---

export function beaufort(kmh: number): number {
  return PARAMS.beaufortKmh.filter((t) => kmh >= t).length;
}

// --- Dati orari ---

export interface HourScore {
  time: string;
  beaufort: number;
  kite: number;
  localWaveM: number;
  wind: WindRelation;
  windKmh: number;
  windFromDeg: number;
  seaWaveM: number | null;
  waveFromDeg: number | null;
  storm: boolean;
  cold: boolean;
  waveKnown: boolean;
}

export function scoreHour(spot: WaveSpot, h: HourForecast): HourScore {
  const wave = localWaveM(spot, h);
  const cold = h.tempC < PARAMS.airColdC || (h.seaTempC !== null && h.seaTempC < PARAMS.seaColdC);
  const storm = h.weatherCode !== null && (PARAMS.thunderstormCodes as readonly number[]).includes(h.weatherCode);
  const wind = windRelation(h.windFromDeg, spot.facingDeg);
  const kite = kiteClass(h, wind, storm);
  return {
    time: h.time,
    beaufort: beaufort(h.windKmh),
    kite,
    localWaveM: Math.round(wave * 100) / 100,
    wind,
    windKmh: h.windKmh,
    windFromDeg: h.windFromDeg,
    seaWaveM: seaWaveM(spot, h),
    waveFromDeg: h.waveFromDeg,
    storm,
    cold,
    waveKnown: h.waveM !== null && h.waveFromDeg !== null,
  };
}
