import { readFileSync } from 'node:fs';
import type { Spot, SpotsFile } from '../src/types.ts';

// --- Pezzi comuni agli script ---

export const SALENTO_BBOX: [number, number, number, number] = [39.75, 17.75, 40.56, 18.56];

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export function readSpots(): Spot[] {
  return (JSON.parse(readFileSync('data/spots.json', 'utf8')) as SpotsFile).spots;
}

export function romeToday(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}
