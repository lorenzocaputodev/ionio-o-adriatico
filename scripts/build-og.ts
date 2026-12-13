import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

// --- Immagine di anteprima dei link (Open Graph, 1200×630): logo, titolo e frase ---

const icon = readFileSync('public/icons/icon.svg', 'utf8').replace(/width="\d+" height="\d+"/, 'width="470" height="470"');
const font = readFileSync('node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2').toString('base64');

const html = `<!doctype html><html><head><style>
@font-face { font-family: Archivo; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 100 900; font-stretch: 62% 125%; }
* { margin: 0; }
body { width: 1200px; height: 630px; display: flex; align-items: center; gap: 64px; padding: 0 80px; box-sizing: border-box; background: #f5f8fa; color: #0f2433; font-family: Archivo, sans-serif; }
.logo { flex: none; width: 470px; height: 470px; border-radius: 56px; overflow: hidden; box-shadow: 0 12px 40px rgba(15, 36, 51, 0.18); }
.logo svg { display: block; }
h1 { font-size: 88px; line-height: 1; font-weight: 800; font-stretch: 85%; letter-spacing: -0.02em; }
.io { color: #0b847b; }
.ad { color: #2f6fdb; }
p { margin-top: 28px; font-size: 38px; line-height: 1.25; color: #2a3d4a; text-wrap: balance; }
small { display: block; margin-top: 36px; font-size: 26px; font-weight: 700; color: #2563cf; }
</style></head><body>
<div class="logo">${icon}</div>
<div><h1><span class="io">Ionio</span> o<br><span class="ad">Adriatico</span>?</h1>
<p>Dove conviene andare nel Salento, in base a vento e mare.</p>
<small>ionioadriatico.pages.dev</small></div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: 'public/og.png' });
await browser.close();
console.log('Scritto public/og.png (1200×630)');
