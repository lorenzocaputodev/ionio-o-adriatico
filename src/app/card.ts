// --- Card per le storie: immagine 1080×1920 disegnata nel telefono ---

export interface CardBox {
  name: string;
  value: string;
  unit: string;
  word: string;
  color: string;
  win: boolean;
}

export interface CardData {
  title: string;
  dateLine: string;
  boxes: [CardBox, CardBox];
  sentence: string;
  highlight: { word: string; color: string } | null;
  spot: string | null;
  site: string;
  credit: string;
}

const CARD = { w: 1080, h: 1920, side: 80 };
const FONT = '"Archivo Variable", system-ui, sans-serif';
const INK = '#0f2433';
const MUTE = '#526370';
const BG = '#f5f8fa';

// --- Testo a capo per parole ---

export function wrapWords(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export function splitHighlight(line: string, word: string | null): [string, boolean][] {
  const i = word ? line.indexOf(word) : -1;
  if (!word || i < 0) return [[line, false]];
  const out: [string, boolean][] = [];
  if (i > 0) out.push([line.slice(0, i), false]);
  out.push([word, true]);
  if (i + word.length < line.length) out.push([line.slice(i + word.length), false]);
  return out;
}

// --- Disegno ---

type Ctx = CanvasRenderingContext2D;

function font(ctx: Ctx, weight: number, px: number, stretch: 'condensed' | 'semi-condensed' | 'normal' = 'normal'): void {
  ctx.font = `${weight} ${px}px ${FONT}`;
  if ('fontStretch' in ctx) ctx.fontStretch = stretch;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  ctx.fill();
}

export function fitSize(ctx: Ctx, text: string, maxWidth: number, weight: number, px: number, stretch: 'condensed' | 'semi-condensed' | 'normal'): number {
  font(ctx, weight, px, stretch);
  const width = ctx.measureText(text).width;
  if (width <= maxWidth) return px;
  const smallest = px - 4 * Math.ceil((px - 20) / 4);
  let size = Math.max(smallest, px - 4 * Math.ceil((px - (px * maxWidth) / width) / 4));
  font(ctx, weight, size, stretch);
  while (size > 20 && ctx.measureText(text).width > maxWidth) {
    size -= 4;
    font(ctx, weight, size, stretch);
  }
  return size;
}

function drawBox(ctx: Ctx, b: CardBox, x: number, y: number, w: number, h: number, big: boolean): void {
  ctx.fillStyle = b.color;
  roundRect(ctx, x, y, w, h, 48);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  const pad = big ? 48 : 36;
  const inner = w - 2 * pad;
  fitSize(ctx, b.name, inner, 800, big ? 104 : 60, 'condensed');
  ctx.fillText(b.name, x + pad, y + pad + (big ? 88 : 52));
  const valueSize = fitSize(ctx, `${b.value}${b.unit}`, inner, 800, big ? 210 : 120, 'condensed');
  font(ctx, 800, valueSize, 'condensed');
  const valueY = y + h - pad - (big ? 74 : 62);
  ctx.fillText(b.value, x + pad, valueY);
  if (b.unit) {
    const vw = ctx.measureText(b.value).width;
    font(ctx, 800, Math.round(valueSize * 0.42), 'condensed');
    ctx.fillText(b.unit, x + pad + vw, valueY);
  }
  fitSize(ctx, b.word, inner, 600, big ? 46 : 36, 'normal');
  ctx.fillText(b.word, x + pad, y + h - pad);
}

export async function drawCard(d: CardData): Promise<Blob> {
  await Promise.all([800, 700, 600].map((w) => document.fonts.load(`${w} 40px ${FONT}`))).catch(() => undefined);
  const canvas = document.createElement('canvas');
  canvas.width = CARD.w;
  canvas.height = CARD.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas non disponibile');
  const left = CARD.side;
  const width = CARD.w - 2 * CARD.side;

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, CARD.w, CARD.h);

  ctx.fillStyle = INK;
  font(ctx, 800, 68, 'condensed');
  ctx.fillText(d.title, left, 300);
  ctx.fillStyle = MUTE;
  font(ctx, 500, 40);
  ctx.fillText(d.dateLine, left, 368);

  const gap = 18;
  const [a, b] = d.boxes;
  const weightA = a.win && !b.win ? 1.8 : 1;
  const weightB = b.win && !a.win ? 1.8 : 1;
  const wa = ((width - gap) * weightA) / (weightA + weightB);
  drawBox(ctx, a, left, 430, wa, 720, weightA >= weightB);
  drawBox(ctx, b, left + wa + gap, 430, width - gap - wa, 720, weightB >= weightA);

  font(ctx, 700, 86, 'semi-condensed');
  const lines = wrapWords(d.sentence, width, (t) => ctx.measureText(t).width).slice(0, 4);
  let y = 1280;
  for (const line of lines) {
    let x = left;
    for (const [part, hit] of splitHighlight(line, d.highlight?.word ?? null)) {
      font(ctx, hit ? 800 : 700, 86, 'semi-condensed');
      ctx.fillStyle = hit && d.highlight ? d.highlight.color : INK;
      ctx.fillText(part, x, y);
      x += ctx.measureText(part).width;
    }
    y += 98;
  }

  if (d.spot) {
    ctx.fillStyle = '#2a3d4a';
    fitSize(ctx, d.spot, width, 600, 46, 'normal');
    ctx.fillText(d.spot, left, y + 40);
  }

  ctx.fillStyle = '#2f6fdb';
  font(ctx, 700, 48);
  ctx.fillText(d.site, left, 1640);
  ctx.fillStyle = MUTE;
  font(ctx, 500, 30);
  ctx.fillText(d.credit, left, 1690);

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Immagine non creata'))), 'image/png'));
}
