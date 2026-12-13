import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { openPage } from './setup.ts';

// --- Impaginazione sul telefono ---

test('la pagina non è più larga dello schermo', async ({ page }) => {
  await openPage(page, '?giorno=oggi&attivita=bagno');
  const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: document.documentElement.clientWidth }));
  expect(widths.page).toBe(widths.screen);
});

test('il verdetto di oggi arriva dalle previsioni', async ({ page }) => {
  await openPage(page, '?giorno=oggi&attivita=mare-calmo');
  await expect(page.locator('h2.verdetto')).toHaveClass(/verdetto-entrambi/);
  await expect(page.locator('h2.verdetto')).toContainText('Oggi vanno bene tutti e due i mari.');
});

// --- Animazioni: il pannello di partenza si apre e si chiude ---

test('il pannello «Da dove parti?» si apre e si richiude', async ({ page }) => {
  await openPage(page, '?giorno=oggi&attivita=bagno');
  const toggle = page.locator('#partenza-btn');
  await toggle.click();
  await expect(page.locator('#partenza')).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(page.locator('#partenza')).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('il pannello non fa saltare la pagina né all\'inizio dell\'apertura né alla fine della chiusura', async ({ page }) => {
  await openPage(page, '?giorno=oggi&attivita=bagno');
  const below = () => page.evaluate(() => document.querySelector('.fondo')!.getBoundingClientRect().top - document.querySelector('.spiagge')!.getBoundingClientRect().top);
  const clickAt = (end: boolean) =>
    page.evaluate((end) => {
      document.getElementById('partenza-btn')!.click();
      const anim = document.getElementById('partenza')!.getAnimations()[0]!;
      anim.pause();
      anim.currentTime = end ? Number(anim.effect!.getComputedTiming().duration) - 1 : 0;
      const top = document.querySelector('.fondo')!.getBoundingClientRect().top - document.querySelector('.spiagge')!.getBoundingClientRect().top;
      anim.finish();
      return top;
    }, end);
  const closed = await below();
  expect(Math.abs((await clickAt(false)) - closed)).toBeLessThan(1);
  await expect(page.locator('#partenza')).toBeVisible();
  expect(Math.abs((await clickAt(true)) - closed)).toBeLessThan(1);
  await expect(page.locator('#partenza')).toHaveCount(0);
});

test('la lineetta sotto il giorno segue il giorno scelto', async ({ page }) => {
  await openPage(page, '?giorno=oggi&attivita=bagno');
  await page.locator('#giorno-2').click();
  await expect(async () => {
    const mark = await page.locator('.giorni-segno').boundingBox();
    const day = await page.locator('#giorno-2').boundingBox();
    expect(Math.abs((mark?.x ?? 0) - (day?.x ?? 99))).toBeLessThan(1);
    expect(Math.abs((mark?.width ?? 0) - (day?.width ?? 99))).toBeLessThan(1);
  }).toPass();
});

// --- Card da condividere: immagine per le storie ---

const mockShare = (files: boolean) =>
  `window.shared = [];
  Object.defineProperty(navigator, 'canShare', { value: () => ${files} });
  Object.defineProperty(navigator, 'share', { value: async (d) => { window.shared.push({ text: d.text, files: (d.files || []).map((f) => f.type + ' ' + f.size) }); } });`;

test('«Condividi» apre l’anteprima della card e «Salva immagine» la scarica 1080×1920', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  await openPage(page, '?giorno=domani&attivita=mare-calmo');
  await page.locator('.mappa-azioni .condividi').click();
  const sheet = page.getByRole('dialog', { name: 'Condividi la previsione' });
  await expect(sheet.locator('.foglio-card img')).toBeVisible();
  await expect(sheet.locator('[data-sheet="send"]')).toHaveCount(0);
  const [download] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Salva immagine' }).click()]);
  const png = readFileSync(await download.path());
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
});

test('dove il telefono condivide file, «Condividi» manda la card e il link e chiude il foglio', async ({ page }) => {
  await page.addInitScript(mockShare(true));
  await openPage(page, '?giorno=domani&attivita=mare-calmo');
  await page.locator('.mappa-azioni .condividi').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Condividi', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const shared = await page.evaluate(() => (window as unknown as { shared: { text: string; files: string[] }[] }).shared);
  expect(shared).toHaveLength(1);
  expect(shared[0]?.files[0]).toMatch(/^image\/png \d+$/);
  expect(shared[0]?.text).toMatch(/Domani il mare più calmo è l’Adriatico\. http:\/\/[^ ]+\/\?giorno=domani&attivita=mare-calmo$/);
});

test('dove il browser condivide solo testo (Firefox), il bottone lo dice e manda il link', async ({ page }) => {
  await page.addInitScript(mockShare(false));
  await openPage(page, '?giorno=domani&attivita=mare-calmo');
  await page.locator('.mappa-azioni .condividi').click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Questo browser condivide solo il link');
  await sheet.getByRole('button', { name: 'Condividi il link' }).click();
  const shared = await page.evaluate(() => (window as unknown as { shared: { files: string[] }[] }).shared);
  expect(shared).toEqual([{ text: expect.stringContaining('attivita=mare-calmo'), files: [] }]);
});

test('il foglio si chiude col tasto Indietro senza lasciare la pagina, e il fuoco torna su «Condividi»', async ({ page }) => {
  await openPage(page, '?giorno=domani&attivita=mare-calmo');
  const url = page.url();
  await page.locator('.mappa-azioni .condividi').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(page.url()).toBe(url);
  await page.locator('.mappa-azioni .condividi').click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.mappa-azioni .condividi')).toBeFocused();
  expect(page.url()).toBe(url);
});

// --- Bagno: cielo e UV sotto le temperature ---

test('col bagno la pagina dice il cielo e, se serve, l’UV alto', async ({ page }) => {
  const payload = JSON.parse(readFileSync('e2e/fixtures/forecast.json', 'utf8')) as { uv?: { time: string; uv: number }[] };
  payload.uv = [11, 12, 13].map((h) => ({ time: `2026-12-10T${h}:00`, uv: 7 }));
  await page.clock.setFixedTime(new Date('2026-12-10T09:00:00Z'));
  await page.route('**/api/forecast', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(payload) }));
  await page.goto('/?giorno=oggi&attivita=bagno');
  await expect(page.locator('.temperature')).toHaveText(/^Aria 14°, acqua 16°, (sereno|quasi sereno|nuvole sparse|coperto)\.$/);
  await expect(page.locator('.uv')).toHaveText('UV alto (7) tra le 11 e le 13: crema solare, cappello e ombra.');
  await page.goto('/?giorno=domani&attivita=bagno');
  await expect(page.locator('.verdetto[data-kind]')).toBeVisible();
  await expect(page.locator('.uv')).toHaveCount(0);
});

// --- Pagina privacy sul PC ---

test('sul PC la privacy si legge in una colonna larga', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/privacy.html');
  const box = await page.locator('article[data-l="it"]').boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(500);
});

// --- Pagina «Come decidiamo» ---

test('dal fondo pagina si apre «Come decidiamo» nella lingua scelta', async ({ page }) => {
  await openPage(page, '?giorno=oggi&attivita=bagno&lingua=en');
  await page.getByRole('link', { name: 'How we decide' }).click();
  await expect(page.locator('article[data-l="en"] h1')).toHaveText('How we decide');
  await expect(page.locator('article[data-l="it"]')).toBeHidden();
});
