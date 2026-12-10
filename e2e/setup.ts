import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

// --- Giovedì 10 dicembre 2026, ore 10 a Roma, con le previsioni salvate di quel giorno ---

const FORECAST = readFileSync('e2e/fixtures/forecast.json', 'utf8');

export async function openPage(page: Page, query = ''): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-10T09:00:00Z'));
  await page.route('**/api/forecast', (route) => route.fulfill({ contentType: 'application/json', body: FORECAST }));
  await page.goto(`/${query}`);
  await page.locator('.verdetto[data-kind], [data-retry]').first().waitFor();
}
