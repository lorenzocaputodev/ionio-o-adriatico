import { describe, expect, it } from 'vitest';
import { fitSize, splitHighlight, wrapWords } from '../src/app/card.ts';
import { inAppBrowser, installMode, isIos } from '../src/app/install.ts';

// --- Card: testo a capo e mare colorato ---

const chars = (s: string) => s.length;

describe('card', () => {
  it('va a capo tra le parole senza superare la larghezza', () => {
    expect(wrapWords('Oggi vai sullo Ionio.', 10, chars)).toEqual(['Oggi vai', 'sullo', 'Ionio.']);
    expect(wrapWords('  Oggi   niente bagno. ', 30, chars)).toEqual(['Oggi niente bagno.']);
  });
  it('una parola più lunga della riga resta intera', () => {
    expect(wrapWords('Mare precipitevolissimevolmente mosso', 10, chars)).toEqual(['Mare', 'precipitevolissimevolmente', 'mosso']);
  });
  it('colora il nome del mare anche attaccato all’articolo', () => {
    expect(splitHighlight('meglio l’alba sull’Adriatico, alle', 'Adriatico')).toEqual([
      ['meglio l’alba sull’', false],
      ['Adriatico', true],
      [', alle', false],
    ]);
    expect(splitHighlight('Ionio.', 'Ionio')).toEqual([
      ['Ionio', true],
      ['.', false],
    ]);
    expect(splitHighlight('i due mari sono simili.', null)).toEqual([['i due mari sono simili.', false]]);
  });
});

// --- Installazione ---

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

describe('installazione', () => {
  it('riconosce iPhone e iPad (che si presenta come Mac con il tocco)', () => {
    expect(isIos(IPHONE, 'iPhone', 5)).toBe(true);
    expect(isIos(IPAD, 'MacIntel', 5)).toBe(true);
    expect(isIos(IPAD, 'MacIntel', 0)).toBe(false);
    expect(isIos(ANDROID, 'Linux armv8l', 5)).toBe(false);
  });
  it('già installata: niente pulsante', () => {
    expect(installMode({ standalone: true, hasPrompt: true, ios: false })).toBeNull();
    expect(installMode({ standalone: true, hasPrompt: false, ios: true })).toBeNull();
  });
  it('Android con la richiesta del browser, iPhone con le istruzioni, gli altri niente', () => {
    expect(installMode({ standalone: false, hasPrompt: true, ios: false })).toBe('prompt');
    expect(installMode({ standalone: false, hasPrompt: false, ios: true })).toBe('ios');
    expect(installMode({ standalone: false, hasPrompt: false, ios: false })).toBeNull();
  });
  it('nel browser di Instagram su iPhone non si può installare: niente istruzioni', () => {
    const insta = `${IPHONE} Instagram 360.0.0.0 (iPhone15,2; iOS 18_1; it_IT)`;
    expect(inAppBrowser(insta)).toBe(true);
    expect(inAppBrowser(IPHONE)).toBe(false);
    expect(installMode({ standalone: false, hasPrompt: false, ios: true, inApp: true })).toBeNull();
  });
});

// --- Testo che entra nel riquadro: pochi cambi di carattere ---

function fakeCtx() {
  const ctx = { sets: 0, px: 0, set font(v: string) { this.sets++; this.px = Number(/(\d+)px/.exec(v)?.[1]); }, get font() { return ''; }, measureText(t: string) { return { width: t.length * this.px * 0.5 }; } };
  return ctx;
}

describe('misura del testo nella card', () => {
  it('sceglie la misura più grande (a passi di 4) che entra, cambiando carattere poche volte', () => {
    const ctx = fakeCtx();
    // 10 lettere larghe metà della misura: a 210 px sono 1050 px, entra solo fino a 400 px → 80 px
    expect(fitSize(ctx as unknown as CanvasRenderingContext2D, 'abcdefghij', 400, 800, 210, 'condensed')).toBe(78);
    expect(ctx.sets).toBeLessThanOrEqual(4);
  });

  it('se entra già, resta alla misura di partenza; mai sotto 20', () => {
    expect(fitSize(fakeCtx() as unknown as CanvasRenderingContext2D, 'ab', 400, 800, 104, 'condensed')).toBe(104);
    expect(fitSize(fakeCtx() as unknown as CanvasRenderingContext2D, 'a'.repeat(200), 100, 800, 104, 'condensed')).toBe(20);
  });
});
