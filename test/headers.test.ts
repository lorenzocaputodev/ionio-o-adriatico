import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// --- Intestazioni di sicurezza del sito (public/_headers) ---

const rules = readFileSync('public/_headers', 'utf8');
const all = rules.slice(rules.indexOf('/*'));
const csp = /Content-Security-Policy: (.+)/.exec(all)?.[1] ?? '';

describe('intestazioni di sicurezza', () => {
  it('nessun altro sito può mostrare la pagina in una cornice', () => {
    expect(csp).toContain("frame-ancestors 'none'");
    expect(all).toContain('X-Frame-Options: DENY');
  });

  it('script e stili solo dal sito stesso, niente codice scritto nella pagina', () => {
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' https://static.cloudflareinsights.com;");
    expect(csp).toContain("connect-src 'self' https://cloudflareinsights.com;");
    expect(csp).toContain("style-src 'self';");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
  });

  it('le pagine non hanno script né stili scritti dentro', () => {
    for (const page of ['index.html', 'privacy.html', '404.html']) {
      const html = readFileSync(page, 'utf8');
      expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
      expect(html).not.toMatch(/<style\b|\sstyle="/);
    }
  });

  it('un indirizzo che non esiste risponde con la pagina 404', () => {
    expect(existsSync('404.html')).toBe(true);
    expect(readFileSync('vite.config.ts', 'utf8')).toContain("'404.html'");
  });
});

// --- Anteprima del link nei messaggi (Open Graph) ---

describe('anteprima del link', () => {
  it('titolo, frase e immagine 1200×630 con indirizzo completo', () => {
    const html = readFileSync('index.html', 'utf8');
    const meta = (p: string) => html.match(new RegExp(`property="${p}" content="([^"]+)"`))?.[1];
    expect(meta('og:title')).toBe('Ionio o Adriatico?');
    expect(meta('og:description')).toMatch(/Salento/);
    expect(meta('og:image')).toBe('https://ionioadriatico.pages.dev/og.png');
    const png = readFileSync('public/og.png');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });
});
