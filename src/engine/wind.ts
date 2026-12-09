import { angleDiff, normDeg } from '../geo/projection.ts';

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

// --- Vento rispetto alla spiaggia ---
// 1 = soffia dritto dal mare verso la riva, -1 = dalla terra verso il mare, 0 = parallelo alla costa.

export function onshoreComponent(windFromDeg: number, facingDeg: number): number {
  return Math.cos((angleDiff(windFromDeg, facingDeg) * Math.PI) / 180);
}

export type WindRelation = 'dal mare' | 'da terra' | 'di lato';

export function windRelation(windFromDeg: number, facingDeg: number): WindRelation {
  const c = onshoreComponent(windFromDeg, facingDeg);
  if (c > 0.38) return 'dal mare';
  if (c < -0.38) return 'da terra';
  return 'di lato';
}
