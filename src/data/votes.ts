// --- Voti per le attività in arrivo: un conteggio per attività, niente su chi vota ---

export const FUTURE_ACTIVITIES = ['surf', 'kite', 'pesca'] as const;
export type FutureActivity = (typeof FUTURE_ACTIVITIES)[number];

export interface VoteDb {
  prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<unknown> } };
}

const ADD = 'INSERT INTO voti (attivita, n) VALUES (?1, 1) ON CONFLICT(attivita) DO UPDATE SET n = n + 1';

function reply(status: number, body: object | null = null): Response {
  return new Response(body ? JSON.stringify(body) : null, {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export function readVote(body: unknown): FutureActivity | null {
  if (typeof body !== 'object' || body === null) return null;
  const a = (body as Record<string, unknown>).attivita;
  return FUTURE_ACTIVITIES.find((x) => x === a) ?? null;
}

export async function handleVote(request: Request, db: VoteDb | undefined): Promise<Response> {
  if (request.method !== 'POST') return reply(405, { error: 'Solo POST' });
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return reply(415, { error: 'Serve application/json' });
  const text = await request.text();
  if (text.length > 200) return reply(413, { error: 'Richiesta troppo grande' });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { error: 'JSON non valido' });
  }
  const activity = readVote(body);
  if (!activity) return reply(400, { error: 'Attività sconosciuta' });
  if (!db) return reply(503, { error: 'Voti non disponibili' });
  try {
    await db.prepare(ADD).bind(activity).run();
  } catch (err) {
    console.error(err);
    return reply(503, { error: 'Voti non disponibili' });
  }
  return reply(204);
}
