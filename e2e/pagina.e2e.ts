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
  await expect(page.locator('h2.verdetto')).toContainText('Oggi');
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

test('«Condividi» senza condivisione del telefono scarica la card 1080×1920', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  await openPage(page, '?giorno=domani&attivita=mare-calmo');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.mappa-azioni .condividi').click()]);
  const path = await download.path();
  const png = readFileSync(path);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
});
