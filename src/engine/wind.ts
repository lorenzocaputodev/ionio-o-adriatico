import { angleDiff, normDeg } from '../geo/projection.ts';
import { PARAMS } from './params.ts';

// --- Rosa dei venti ---

const WIND_NAMES = ['tramontana', 'grecale', 'levante', 'scirocco', 'ostro', 'libeccio', 'ponente', 'maestrale'];
const CARDINALS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ovest', 'ovest', 'nord-ovest'];

function sector(deg: number): number {
  return Math.round(normDeg(deg) / 45) % 8;
}

export function windName(fromDeg: number): string {
  return WIND_NAMES[sector(fromDeg)] ?? 'vento';
}

export function cardinalName(deg: number): string {
  return CARDINALS[sector(deg)] ?? '';
}

// --- Vento rispetto alla spiaggia: 1 dal mare verso riva, -1 da terra verso il largo, 0 parallelo ---

export function onshoreComponent(windFromDeg: number, facingDeg: number): number {
  return Math.cos((angleDiff(windFromDeg, facingDeg) * Math.PI) / 180);
}

export type WindRelation = 'dal mare' | 'da terra' | 'di lato';

export function windRelation(windFromDeg: number, facingDeg: number): WindRelation {
  const c = onshoreComponent(windFromDeg, facingDeg);
  if (c > PARAMS.sideWindCos) return 'dal mare';
  if (c < -PARAMS.sideWindCos) return 'da terra';
  return 'di lato';
}
