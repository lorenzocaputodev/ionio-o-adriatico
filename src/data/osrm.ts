// --- Tempi in auto con OSRM (server dimostrativo gratuito, dati OpenStreetMap): poche richieste, una al secondo ---

export const OSRM_URL = 'https://router.project-osrm.org/table/v1/driving';
const USER_AGENT = 'ionio-o-adriatico/0.0 (sviluppo)';

export interface LatLon {
  lat: number;
  lon: number;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function drivingMinutes(from: LatLon[], to: LatLon[], batch = 50): Promise<(number | null)[][]> {
  const out: (number | null)[][] = [];
  for (let i = 0; i < from.length; i += batch) {
    const part = from.slice(i, i + batch);
    const coords = [...part, ...to].map((p) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
    const sources = part.map((_, k) => k).join(';');
    const destinations = to.map((_, k) => part.length + k).join(';');
    const url = `${OSRM_URL}/${coords}?sources=${sources}&destinations=${destinations}&annotations=duration`;
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60_000) });
    const data = (await res.json()) as { code: string; message?: string; durations?: (number | null)[][] };
    if (!res.ok || data.code !== 'Ok' || !data.durations) throw new Error(`OSRM HTTP ${res.status}: ${data.code} ${data.message ?? ''}`);
    for (const row of data.durations) out.push(row.map((s) => (s === null ? null : Math.round(s / 60))));
    await wait(1100);
  }
  return out;
}
