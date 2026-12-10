import type { AlgaePoint, BathingPoint } from '../engine/water.ts';

// --- ARPA Puglia: ultime analisi di balneazione e alga tossica (CSV, CC BY 4.0) ---

export const ARPA_BATHING_URL = 'https://cloud.arpa.puglia.it/Balneazione';
export const ARPA_ALGAE_URL = 'https://cloud.arpa.puglia.it/AlgaTossica';
const ABUNDANT = new Set(['abbondante', 'molto_abbondante']);

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells: string[] = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (quoted && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = !quoted;
      } else if (c === ',' && !quoted) {
        cells.push(cur);
        cur = '';
      } else cur += c;
    }
    cells.push(cur);
    rows.push(cells);
  }
  const [head, ...body] = rows;
  if (!head) return [];
  return body.map((cells) => Object.fromEntries(head.map((h, i) => [h.trim(), (cells[i] ?? '').trim()])));
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function point(r: Record<string, string>): { name: string; lat: number; lon: number; date: string } | null {
  const lat = Number(r.Latitude);
  const lon = Number(r.Longitude);
  const date = r.data ?? '';
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !DATE.test(date)) return null;
  return { name: r.denominazione ?? '', lat, lon, date };
}

export function parseBathing(text: string): BathingPoint[] {
  return parseCsv(text).flatMap((r) => {
    const p = point(r);
    const verdict = (r.conformita ?? '').toLowerCase();
    if (!p || (verdict !== 'conforme' && verdict !== 'non conforme')) return [];
    return [{ ...p, ok: verdict === 'conforme' }];
  });
}

export function parseAlgae(text: string): AlgaePoint[] {
  return parseCsv(text).flatMap((r) => {
    const p = point(r);
    return p ? [{ ...p, abundant: ABUNDANT.has((r.classe_abbondanza ?? '').toLowerCase()) }] : [];
  });
}

async function getText(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`ARPA ${res.status}`);
  return res.text();
}

export async function fetchArpa(): Promise<{ bathing: BathingPoint[]; algae: AlgaePoint[] } | null> {
  try {
    const [b, a] = await Promise.all([getText(ARPA_BATHING_URL), getText(ARPA_ALGAE_URL)]);
    const bathing = parseBathing(b);
    return bathing.length ? { bathing, algae: parseAlgae(a) } : null;
  } catch {
    return null;
  }
}
