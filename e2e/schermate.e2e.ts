import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { openPage } from './setup.ts';

// --- Accessibilità: nessun errore axe nelle schermate principali ---

const PAGES = [
  '?giorno=oggi&attivita=bagno',
  '?giorno=domani&attivita=mare-calmo',
  '?giorno=oggi&attivita=mareggiata',
  '?giorno=oggi&attivita=alba-tramonto',
  '?giorno=oggi&attivita=mare-calmo&lingua=en',
  '?giorno=2026-12-14&attivita=mare-calmo',
  '?giorno=domani&attivita=surf',
  '?giorno=domani&attivita=kite',
];

for (const query of PAGES) {
  test(`axe senza errori: ${query}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPage(page, query);
    const result = await new AxeBuilder({ page }).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });
}

test('axe senza errori: foglio «Condividi» aperto', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPage(page, '?giorno=domani&attivita=mare-calmo');
  await page.locator('.mappa-azioni .condividi').click();
  await expect(page.locator('.foglio-card img')).toBeVisible();
  const result = await new AxeBuilder({ page }).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});

// --- Apertura: i due mari scritti sulla mappa ---

test('domani mare calmo: Adriatico 0,1 colorato, Ionio 0,9 in grigio', async ({ page }) => {
  await openPage(page, '?giorno=domani&attivita=mare-calmo');
  await expect(page.locator('h2.verdetto')).toHaveClass(/verdetto-adriatico/);
  await expect(page.locator('.mare-dato-adriatico.vince .valore')).toHaveText('0,1');
  await expect(page.locator('.mare-dato-ionio.perde .valore')).toHaveText('0,9');
  await expect(page.locator('.mappa-box figcaption')).toContainText('Adriatico: onda 0,1');
});

test('sul telefono la mappa viene prima del verdetto', async ({ page }) => {
  await openPage(page, '?giorno=oggi&attivita=mare-calmo');
  const map = await page.locator('.mappa-box').boundingBox();
  const verdict = await page.locator('h2.verdetto').boundingBox();
  expect(map && verdict && map.y + map.height <= verdict.y).toBe(true);
});

// --- Testi corti, dettagli al tocco ---

test('affidabilità in breve, frase intera al tocco', async ({ page }) => {
  await openPage(page, '?giorno=domani&attivita=mare-calmo');
  const box = page.locator('details.fiducia');
  const short = /^Previsione (affidabile|abbastanza affidabile|incerta): giusta (\d+) volte su 100$/;
  await expect(box.locator('summary')).toHaveText(short);
  const pct = short.exec((await box.locator('summary').textContent()) ?? '')?.[2];
  await expect(box.locator('p')).toBeHidden();
  await box.locator('summary').click();
  await expect(box.locator('p')).toContainText(`confermate il giorno stesso ${pct} volte su 100`);
});

test('a dicembre l’acqua è una riga sola in fondo alle spiagge', async ({ page }) => {
  await openPage(page, '?giorno=oggi&attivita=bagno');
  await expect(page.locator('.spiaggia-acqua')).toHaveCount(0);
  await expect(page.locator('.acqua-nota')).toHaveText('Acqua nella norma alle ultime analisi ARPA, di luglio. Riprendono in primavera.');
});

test('mareggiata senza onde: nessun avviso di guardarle da lontano', async ({ page }) => {
  await openPage(page, '?giorno=oggi&attivita=mareggiata');
  await expect(page.locator('h2.verdetto')).toHaveClass(/verdetto-nessuno/);
  await expect(page.locator('.avvisi')).toHaveCount(0);
});

// --- Attività: nome chiaro, icona e una riga che spiega ---

test('la riga delle attività spiega quella scelta', async ({ page }) => {
  await openPage(page, '?giorno=oggi&attivita=mare-calmo');
  await expect(page.locator('#attivita-titolo')).toHaveText('Cosa vuoi fare?');
  await expect(page.locator('[data-activity="calm"]')).toHaveText('Mare piatto');
  await expect(page.locator('#attivita-spiega')).toHaveText('Il mare più piatto: per SUP, canoa, snorkeling e bambini.');
  await page.locator('[data-activity="kite"]').click();
  await expect(page.locator('#attivita-spiega')).toHaveText('Spiagge di sabbia con vento forte e regolare, mai da terra.');
  await expect(page).toHaveURL(/attivita=kite/);
});

// --- Telefono con la barra del browser: risposta nella prima schermata, mappa larga quanto il testo ---

test('sul telefono risposta e motivo si vedono senza scorrere e la mappa è larga quanto il testo', async ({ page }) => {
  await page.setViewportSize({ width: 432, height: 836 });
  await openPage(page, '?giorno=domani&attivita=mare-calmo');
  const map = await page.locator('.mappa-box').boundingBox();
  const title = await page.locator('.verdetto').boundingBox();
  const reason = await page.locator('.motivo').boundingBox();
  expect(Math.abs((map?.width ?? 0) - (title?.width ?? 0))).toBeLessThan(2);
  expect((reason?.y ?? 0) + (reason?.height ?? 0)).toBeLessThanOrEqual(836);
});

// --- Scritte sulla mappa: mai sopra terra, puntine o Lecce ---

const SLUGS = ['bagno', 'mare-calmo', 'mareggiata', 'passeggiata', 'grotte', 'alba-tramonto', 'surf', 'kite'];

for (const [w, h] of [[432, 836], [375, 812], [360, 740]] as const) {
  test(`scritte sulla mappa libere a ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const hits: string[] = [];
    for (const day of ['oggi', 'domani']) {
      for (const slug of SLUGS) {
        await openPage(page, `?giorno=${day}&attivita=${slug}`);
        await page.waitForTimeout(150);
        const found = await page.evaluate(() => {
          const out: string[] = [];
          for (const part of document.querySelectorAll('.mare-dato .mare-nome, .mare-dato .valore, .mare-dato small, .mare-dato .mare-stato')) {
            const r = part.getBoundingClientRect();
            for (let i = 0; i <= 16; i++) {
              for (let j = 1; j < 4; j++) {
                const el = document.elementFromPoint(r.left + 1 + ((r.width - 2) * i) / 16, r.top + (r.height * j) / 4);
                const what = el?.closest('.pin') ? 'puntina' : el?.classList.contains('terra') ? 'terra' : el?.matches('.citta, .citta-nome') ? 'Lecce' : '';
                if (what) out.push(`«${part.textContent}» sopra ${what}`);
              }
            }
          }
          const box = document.querySelector('.mappa-box')!.getBoundingClientRect();
          const ad = document.querySelector('.mare-dato-adriatico')!.getBoundingClientRect();
          const io = document.querySelector('.mare-dato-ionio')!.getBoundingClientRect();
          if (ad.top - box.top > 20 || box.right - ad.right > 20) out.push('Adriatico fuori dall’angolo in alto a destra');
          if (box.bottom - io.bottom > 20 || io.left - box.left > 20) out.push('Ionio fuori dall’angolo in basso a sinistra');
          const share = document.querySelector('.mappa-azioni .condividi')!.getBoundingClientRect();
          const overlaps = (r: DOMRect) => r.left < share.right && r.right > share.left && r.top < share.bottom && r.bottom > share.top;
          for (const el of document.querySelectorAll('.pin, .mare-dato-adriatico, .mare-dato-ionio, .citta-nome')) {
            if (overlaps(el.getBoundingClientRect())) out.push(`«Condividi» sopra ${el.classList.contains('pin') ? 'una puntina' : el.textContent}`);
          }
          return [...new Set(out)];
        });
        hits.push(...found.map((f) => `${day} ${slug}: ${f}`));
      }
    }
    expect(hits).toEqual([]);
  });
}
