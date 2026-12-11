// --- Preferenze di movimento ---

const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
export const reducedMotion = () => reduceQuery.matches;
export const onMotionChange = (fn: () => void) => reduceQuery.addEventListener('change', fn);

const EASE = 'cubic-bezier(.2,.8,.2,1)';

// --- Foto dello stato prima di ridisegnare ---

export interface Snapshot {
  waiting: boolean;
  values: Map<string, string>;
  fills: Map<string, string>;
  texts: string;
  hours: string;
  spots: string;
}

const text = (root: ParentNode, sel: string) => [...root.querySelectorAll(sel)].map((e) => e.textContent ?? '').join('|');

export function snapshot(main: HTMLElement, map: ParentNode = main): Snapshot {
  const values = new Map<string, string>();
  for (const el of map.querySelectorAll<HTMLElement>('.mare-dato[data-sea]')) values.set(el.dataset.sea ?? '', el.querySelector('.valore')?.textContent ?? '');
  const fills = new Map<string, string>();
  for (const sea of ['ionio', 'adriatico']) {
    const el = map.querySelector(`.mare-${sea}`);
    if (el) fills.set(sea, getComputedStyle(el).fill);
  }
  return {
    waiting: !main.querySelector('.verdetto[data-kind]'),
    values,
    fills,
    texts: text(main, '.verdetto, .motivo'),
    hours: [...main.querySelectorAll('.ora')].map((e) => e.className).join('|'),
    spots: text(main, '.spiaggia-nome'),
  };
}

// --- Numeri che scorrono ---

const toNumber = (s: string) => (/^\d+[.,]\d$/.test(s) ? Number(s.replace(',', '.')) : null);

function countTo(el: Element, from: string, to: string, ms: number): void {
  const a = toNumber(from);
  const b = toNumber(to);
  if (a === null || b === null || a === b) return;
  const comma = to.includes(',');
  const start = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - start) / ms);
    const e = 1 - (1 - k) ** 3;
    const v = (a + (b - a) * e).toFixed(1);
    el.textContent = comma ? v.replace('.', ',') : v;
    if (k < 1) requestAnimationFrame(step);
    else el.textContent = to;
  };
  el.textContent = from;
  requestAnimationFrame(step);
}

// --- Animazioni dopo il ridisegno ---

function rise(els: Element[], gap: number, ms = 380, dy = 10): void {
  els.forEach((el, i) =>
    el.animate([{ opacity: 0, transform: `translateY(${dy}px)` }, { opacity: 1, transform: 'none' }], {
      duration: ms,
      delay: i * gap,
      easing: EASE,
      fill: 'backwards',
    }),
  );
}

function fillBars(main: HTMLElement): void {
  [...main.querySelectorAll('.ora i')].forEach((el, i) =>
    el.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 320, delay: 120 + i * 40, easing: EASE, fill: 'backwards' }),
  );
}

export function dropPins(map: HTMLElement): void {
  if (reducedMotion()) return;
  [...map.querySelectorAll('.pin')].reverse().forEach((el, i) =>
    el.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], {
      duration: 420,
      delay: 200 + i * 90,
      easing: EASE,
      fill: 'backwards',
    }),
  );
}

export function countSeas(map: HTMLElement, prev: Snapshot): void {
  if (reducedMotion()) return;
  for (const el of map.querySelectorAll<HTMLElement>('.mare-dato[data-sea]')) {
    const value = el.querySelector('.valore');
    const old = prev.values.get(el.dataset.sea ?? '');
    if (value && old) countTo(value, old, value.textContent ?? '', 480);
  }
}

export function fadeSeas(map: HTMLElement, prev: Snapshot): void {
  if (reducedMotion()) return;
  for (const [sea, from] of prev.fills) {
    const el = map.querySelector(`.mare-${sea}`);
    const to = el ? getComputedStyle(el).fill : '';
    if (el && to && to !== from) el.animate([{ fill: from }, { fill: to }], { duration: 420, easing: EASE });
  }
}

// --- Pannello che si apre e si chiude ---

const BOX = ['paddingTop', 'paddingBottom', 'marginTop', 'marginBottom'] as const;

function panelFrames(el: HTMLElement): Keyframe[] {
  const cs = getComputedStyle(el);
  const open: Keyframe = { height: `${el.getBoundingClientRect().height}px`, opacity: 1 };
  const shut: Keyframe = { height: '0px', opacity: 0 };
  for (const k of BOX) {
    open[k] = cs[k];
    shut[k] = '0px';
  }
  return [shut, open];
}

export function openPanel(el: HTMLElement | null): void {
  if (!el || reducedMotion()) return;
  el.animate(panelFrames(el), { duration: 240, easing: EASE });
}

export function closePanel(el: HTMLElement | null, done: () => void): void {
  if (!el || reducedMotion()) return done();
  let called = false;
  const once = () => {
    if (called) return;
    called = true;
    done();
  };
  el.animate(panelFrames(el).reverse(), { duration: 200, easing: EASE, fill: 'forwards' }).finished.then(once, once);
  setTimeout(once, 320);
}

export function playAfterRender(main: HTMLElement, prev: Snapshot): { pins: boolean } {
  if (reducedMotion()) return { pins: false };
  const now = snapshot(main);
  if (now.waiting) return { pins: false };
  if (prev.waiting) {
    rise([...main.children], 60);
    fillBars(main);
    return { pins: true };
  }
  if (now.texts !== prev.texts) rise([...main.querySelectorAll('.verdetto, .motivo, .avvisi > *, .temperature, .uv, .fiducia')], 40, 260, 4);
  if (now.hours !== prev.hours) {
    fillBars(main);
    rise([...main.querySelectorAll('.legenda, .ore-sintesi')], 40, 260, 4);
  }
  if (now.spots !== prev.spots) {
    rise([...main.querySelectorAll('.spiagge li')], 50, 300, 6);
    return { pins: true };
  }
  return { pins: false };
}
