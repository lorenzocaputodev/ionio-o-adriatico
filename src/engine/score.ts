import { fetchAt } from '../geo/coast.ts';
import { angleDiff } from '../geo/projection.ts';
import type { HourForecast, Spot } from '../types.ts';
import { curve, PARAMS } from './params.ts';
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

// --- Voti orari (0-100) ---

export interface HourScore {
  time: string;
  calm: number;
  bath: number;
  show: number;
  walk: number;
  localWaveM: number;
  wind: WindRelation;
  windKmh: number;
  windFromDeg: number;
  seaWaveM: number | null;
  waveFromDeg: number | null;
  storm: boolean;
}

export function scoreHour(spot: WaveSpot, h: HourForecast): HourScore {
  const wave = localWaveM(spot, h);
  const calm = Math.max(0, 100 - curve(PARAMS.wavePenalty, wave) - curve(PARAMS.windPenalty, h.windKmh));
  let bath = calm - curve(PARAMS.rainPenalty, h.precipMm) - curve(PARAMS.airTempPenalty, h.tempC);
  if (h.seaTempC !== null) bath -= curve(PARAMS.seaTempPenalty, h.seaTempC);
  bath = Math.max(0, bath);
  const storm = (PARAMS.thunderstormCodes as readonly number[]).includes(h.weatherCode);
  const rain = curve(PARAMS.rainPenalty, h.precipMm);
  let show = Math.max(0, curve(PARAMS.showWave, wave) - rain);
  let walk = Math.max(0, 100 - curve(PARAMS.walkWindPenalty, h.windKmh) - curve(PARAMS.walkRainPenalty, h.precipMm));
  if (storm) {
    bath = Math.min(bath, PARAMS.thunderstormCap);
    show = Math.min(show, PARAMS.thunderstormCap);
    walk = Math.min(walk, PARAMS.thunderstormCap);
  }
  return {
    time: h.time,
    calm: Math.round(calm),
    bath: Math.round(bath),
    show: Math.round(show),
    walk: Math.round(walk),
    localWaveM: Math.round(wave * 100) / 100,
    wind: windRelation(h.windFromDeg, spot.facingDeg),
    windKmh: h.windKmh,
    windFromDeg: h.windFromDeg,
    seaWaveM: seaWaveM(spot, h),
    waveFromDeg: h.waveFromDeg,
    storm,
  };
}
