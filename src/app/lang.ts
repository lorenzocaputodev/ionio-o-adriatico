// --- Lingua: dall'indirizzo, poi dalla scelta salvata, poi dalla lingua del telefono ---

export type Lang = 'it' | 'en';

export function readLang(search: string, stored: string | null, browser: readonly string[]): { lang: Lang; explicit: boolean } {
  const q = new URLSearchParams(search).get('lingua');
  if (q === 'it' || q === 'en') return { lang: q, explicit: true };
  if (stored === 'it' || stored === 'en') return { lang: stored, explicit: true };
  const first = browser[0]?.toLowerCase() ?? 'it';
  return { lang: first.startsWith('it') ? 'it' : 'en', explicit: false };
}
