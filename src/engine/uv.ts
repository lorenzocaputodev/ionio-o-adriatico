import { PARAMS } from './params.ts';

// --- Indice UV: un punto solo vale per tutto il Salento ---

export interface UvHour {
  time: string;
  uv: number;
}

export interface UvPeak {
  max: number;
  fromHour: number;
  toHour: number;
}

export function uvPeak(hours: UvHour[], date: string, fromHour = 0): UvPeak | null {
  const high = hours.filter((h) => h.time.startsWith(date) && Number(h.time.slice(11, 13)) >= fromHour && Math.round(h.uv) >= PARAMS.uvHigh);
  if (!high.length) return null;
  const at = high.map((h) => Number(h.time.slice(11, 13)));
  return { max: Math.max(...high.map((h) => Math.round(h.uv))), fromHour: Math.min(...at), toHour: Math.max(...at) };
}
