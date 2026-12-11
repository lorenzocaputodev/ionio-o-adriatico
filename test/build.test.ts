import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';

// --- Build: il service worker salva solo file che esistono ---

const out = mkdtempSync(join(tmpdir(), 'ionio-build-'));
afterAll(() => rmSync(out, { recursive: true, force: true }));

describe('build', () => {
  it('ogni file da salvare subito esiste, e c’è la pagina 404', async () => {
    await build({ logLevel: 'silent', build: { outDir: out, emptyOutDir: true } });
    const sw = readFileSync(join(out, 'sw.js'), 'utf8');
    const assets = JSON.parse(/const ASSETS = (\[.*?\]);/.exec(sw)?.[1] ?? '[]') as string[];
    expect(assets.length).toBeGreaterThan(3);
    expect(assets.filter((f) => !existsSync(join(out, f)))).toEqual([]);
    expect(existsSync(join(out, '404.html'))).toBe(true);
  }, 60_000);
});
