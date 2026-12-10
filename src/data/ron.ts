// --- ISPRA, Rete Ondametrica Nazionale: archivio delle boe (Linked Open Data, CC BY 4.0) ---

export const RON_SPARQL = 'https://dati.isprambiente.it/sparql';

export interface BuoyMonth {
  month: string;
  url: string;
}

export interface Buoy {
  name: string;
  lat: number;
  lon: number;
  months: BuoyMonth[];
}

const PREFIX = `PREFIX ispra-top: <https://w3id.org/italia/env/onto/top/>
PREFIX ispra-emf: <https://w3id.org/italia/env/onto/inspire-mf/>
PREFIX geo: <http://www.w3.org/2003/01/geo/wgs84_pos#>`;

function monthsQuery(name: string, from: string): string {
  return `${PREFIX}
SELECT DISTINCT (str(?ym) AS ?month) ?url ?lat ?lon WHERE {
?obs a ispra-emf:ObservationSeries; ispra-emf:isObservationMadeBySensor ?sen; ispra-emf:hasObservationParameter ?obp; ispra-top:atTime ?tim; ispra-top:isPartOf ?c1; ispra-top:hasMedia ?med.
?c1 ispra-top:isPartOf ?c2. ?c2 ispra-top:isPartOf ?dts. ?dts rdfs:label "RON Dataset".
?med ispra-top:hasDownloadURL ?url. ?sen ispra-emf:isHostedBy ?plt. ?obp rdfs:label "Wave". ?tim ispra-top:time ?ym.
?plt ispra-top:name ${JSON.stringify(name)}; geo:lat ?lat; geo:long ?lon.
FILTER (?ym >= ${JSON.stringify(from)}^^xsd:gYearMonth)
} ORDER BY ?ym`;
}

export function parseSparqlJson(body: unknown): Record<string, string>[] {
  const rows = (body as { results?: { bindings?: Record<string, { value: string }>[] } }).results?.bindings ?? [];
  return rows.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
}

export async function findBuoy(name: string, from: string): Promise<Buoy | null> {
  const url = `${RON_SPARQL}?query=${encodeURIComponent(monthsQuery(name, from))}&format=${encodeURIComponent('application/sparql-results+json')}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`SPARQL ${res.status}`);
  const rows = parseSparqlJson(await res.json());
  if (!rows.length) return null;
  const months = new Map<string, string>();
  for (const r of rows) if (r.month && r.url && !months.has(r.month)) months.set(r.month, r.url);
  return { name, lat: Number(rows[0]?.lat), lon: Number(rows[0]?.lon), months: [...months].map(([month, u]) => ({ month, url: u })) };
}

export function parseRonCsv(text: string): { time: string; hs: number }[] {
  const out: { time: string; hs: number }[] = [];
  for (const line of text.split(/\r?\n/).slice(1)) {
    const [utc, hm0] = line.split(';');
    const hs = Number(hm0);
    if (!utc || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(utc) || !hm0 || !Number.isFinite(hs) || hs < 0 || hs > 15) continue;
    out.push({ time: `${utc.slice(0, 10)}T${utc.slice(11, 16)}`, hs });
  }
  return out;
}

export async function fetchBuoyMonth(url: string): Promise<{ time: string; hs: number }[] | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`RON ${res.status} ${url}`);
  return parseRonCsv(await res.text());
}
