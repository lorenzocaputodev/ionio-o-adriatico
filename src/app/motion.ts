// --- Preferenze di movimento ---

const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
export const reducedMotion = () => reduceQuery.matches;
export const onMotionChange = (fn: () => void) => reduceQuery.addEventListener('change', fn);

const EASE = 'cubic-bezier(.2,.8,.2,1)';

// --- Foto dello stato prima di ridisegnare ---

interface BoxShot {
  width: number;
  nameSize: string;
  waveSize: string;
  value: string;
}

export interface Snapshot {
  waiting: boolean;
  boxes: Map<string, BoxShot>;
  texts: string;
  hours: string;
  spots: string;
}

const text = (root: ParentNode, sel: string) => [...root.querySelectorAll(sel)].map((e) => e.textContent ?? '').join('|');
const fontSize = (el: Element | null) => (el ? getComputedStyle(el).fontSize : '');

export function snapshot(main: HTMLElement): Snapshot {
  const boxes = new Map<string, BoxShot>();
  for (const box of main.querySelectorAll<HTMLElement>('.mare-box[data-sea]')) {
    boxes.set(box.dataset.sea ?? '', {
      width: box.getBoundingClientRect().width,
      nameSize: fontSize(box.querySelector('.mare-nome')),
      waveSize: fontSize(box.querySelector('.mare-onda')),
      value: box.querySelector('.valore')?.textContent ?? '',
    });
  }
  return {
    waiting: !main.querySelector('.mari:not(.mari-attesa)'),
    boxes,
    texts: text(main, '.verdetto, .motivo'),
    hours: [...main.querySelectorAll('.ora')].map((e) => e.className).join('|'),
    spots: text(main, '.spiaggia-nome'),
  };
}

// --- Numeri che scorrono ---

const toNumber = (s: string) => (/^\d+,\d$/.test(s) ? Number(s.replace(',', '.')) : null);

function countTo(el: Element, from: string, to: string, ms: number): void {
  const a = toNumber(from);
  const b = toNumber(to);
  if (a === null || b === null || a === b) return;
  const start = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - start) / ms);
    const e = 1 - (1 - k) ** 3;
    el.textContent = (a + (b - a) * e).toFixed(1).replace('.', ',');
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

function resizeBoxes(main: HTMLElement, prev: Snapshot): void {
  for (const box of main.querySelectorAll<HTMLElement>('.mare-box[data-sea]')) {
    const old = prev.boxes.get(box.dataset.sea ?? '');
    if (!old) continue;
    const width = box.getBoundingClientRect().width;
    if (Math.abs(width - old.width) > 1) {
      box.animate([{ flex: `0 0 ${old.width}px` }, { flex: `0 0 ${width}px` }], { duration: 480, easing: EASE });
    }
    const name = box.querySelector('.mare-nome');
    const wave = box.querySelector('.mare-onda');
    if (name && old.nameSize && old.nameSize !== fontSize(name)) {
      name.animate([{ fontSize: old.nameSize }, { fontSize: fontSize(name) }], { duration: 480, easing: EASE });
    }
    if (wave && old.waveSize && old.waveSize !== fontSize(wave)) {
      wave.animate([{ fontSize: old.waveSize }, { fontSize: fontSize(wave) }], { duration: 480, easing: EASE });
    }
    const value = box.querySelector('.valore');
    if (value) countTo(value, old.value, value.textContent ?? '', 480);
  }
}

export function playAfterRender(main: HTMLElement, prev: Snapshot): { pins: boolean } {
  if (reducedMotion()) return { pins: false };
  const now = snapshot(main);
  if (now.waiting) return { pins: false };
  resizeBoxes(main, prev);
  if (prev.waiting) {
    rise([...main.children].filter((el) => !el.matches('.mari')), 60);
    fillBars(main);
    return { pins: true };
  }
  if (now.texts !== prev.texts) rise([...main.querySelectorAll('.verdetto, .motivo, .avvisi > *, .temperature, .fiducia')], 40, 260, 4);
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
