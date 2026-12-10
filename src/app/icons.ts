import type { Activity } from '../engine/verdict.ts';

// --- Icone delle attività (24×24, solo contorno) ---

const PATHS: Record<Activity, string> = {
  bath: '<circle cx="15" cy="6" r="2"/><path d="M6 12l4-4 3 2M3 16c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5M3 20c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5"/>',
  calm: '<path d="M3 13h18M5 17h14M8 13l1.5-5h5L16 13"/>',
  waves: '<path d="M3 17c3 0 4-8 9-8 3 0 4 2 3 4-1-1-3-1-3 1 0 3 4 3 9 3"/>',
  walk: '<circle cx="13" cy="4.5" r="2"/><path d="M10 21l2-6 3 3v3M12 15l1-6 3 3h3M13 9l-4 2-1 3"/>',
  caves: '<path d="M3 20h18M5 20c0-7 3-12 7-12s7 5 7 12M9 20c0-3 1.5-5 3-5s3 2 3 5"/>',
  sun: '<path d="M3 18h18M7 18a5 5 0 0110 0M12 7v3M5 11l2 2M19 11l-2 2"/>',
  surf: '<path d="M6 20C9 12 14 6 19 4c-1 5-6 11-13 16zM9 16l4-4"/>',
  kite: '<path d="M14 3l6 5-6 5-4-5zM14 13c-2 3-5 4-8 4M6 17l-2 3"/>',
};

export const activityIcon = (a: Activity) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PATHS[a]}</svg>`;
