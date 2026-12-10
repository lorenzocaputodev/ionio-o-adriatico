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
