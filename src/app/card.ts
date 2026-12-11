import { mapShapes, type MapPin, type MapShapes } from './map.ts';

// --- Card per le storie: immagine 1080×1920 disegnata nel telefono, con la mappa dell'app ---

export interface CardSea {
  name: string;
  value: string;
  unit: string;
  word: string;
  fill: string;
  big: boolean;
  past: boolean;
  texture: 0 | 1 | 2;
}

export interface CardData {
  title: string;
  dateLine: string;
  seas: { ionio: CardSea; adriatico: CardSea };
  pins: MapPin[];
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
const LAND = '#f1ede4';
const MAP = { x: 80, y: 430, w: 920, h: 720, r: 48 };
const LABEL_SCALES = [1, 0.9, 0.8, 0.7, 0.6];
const SENTENCE = [
  { px: 86, max: 2 },
  { px: 74, max: 3 },
  { px: 64, max: 4 },
];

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

function roundRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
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

// --- Mappa: mari, onde, terra, Lecce e puntine ---

type Pt = { x: number; y: number };

function wavePattern(ctx: Ctx, texture: 1 | 2): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = texture === 1 ? 46 : 30;
  tile.height = texture === 1 ? 24 : 14;
  const g = tile.getContext('2d');
  if (!g) return null;
  const mid = tile.height / 2;
  const q = tile.width / 4;
  g.strokeStyle = texture === 1 ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.7)';
  g.lineWidth = texture === 1 ? 2.3 : 3;
  g.beginPath();
  g.moveTo(0, mid);
  g.quadraticCurveTo(q, mid - (texture === 1 ? 7.5 : 6.5), 2 * q, mid);
  g.quadraticCurveTo(3 * q, mid + (texture === 1 ? 7.5 : 6.5), 4 * q, mid);
  g.stroke();
  return ctx.createPattern(tile, 'repeat');
}

function mapTransform(shapes: MapShapes): { s: number; tx: number; ty: number; at: (p: Pt) => Pt } {
  const [vx, vy, vw, vh] = shapes.viewBox;
  const s = Math.min(MAP.w / vw, MAP.h / vh);
  const tx = MAP.x + (MAP.w - vw * s) / 2 - vx * s;
  const ty = MAP.y + (MAP.h - vh * s) / 2 - vy * s;
  return { s, tx, ty, at: (p) => ({ x: tx + p.x * s, y: ty + p.y * s }) };
}

function drawSeasAndLand(ctx: Ctx, d: CardData, shapes: MapShapes, m: ReturnType<typeof mapTransform>, land: Path2D): void {
  const rect = new Path2D(shapes.rect);
  const ionio = new Path2D(shapes.ionio);
  const adriatico = new Path2D();
  adriatico.addPath(rect);
  adriatico.addPath(ionio);
  ctx.setTransform(m.s, 0, 0, m.s, m.tx, m.ty);
  ctx.fillStyle = d.seas.adriatico.fill;
  ctx.fill(rect);
  ctx.fillStyle = d.seas.ionio.fill;
  ctx.fill(ionio);
  for (const [area, rule, sea] of [[adriatico, 'evenodd', d.seas.adriatico], [ionio, 'nonzero', d.seas.ionio]] as const) {
    const pattern = sea.texture ? wavePattern(ctx, sea.texture) : null;
    if (!pattern) continue;
    ctx.save();
    ctx.setTransform(m.s, 0, 0, m.s, m.tx, m.ty);
    ctx.clip(area, rule);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = pattern;
    ctx.fillRect(MAP.x, MAP.y, MAP.w, MAP.h);
    ctx.restore();
  }
  ctx.setTransform(m.s, 0, 0, m.s, m.tx, m.ty);
  ctx.fillStyle = LAND;
  ctx.fill(land);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function dot(ctx: Ctx, p: Pt, r: number): void {
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
}

function drawMarks(ctx: Ctx, shapes: MapShapes, m: ReturnType<typeof mapTransform>): DOMRect {
  const lecce = m.at(shapes.lecce);
  ctx.fillStyle = INK;
  dot(ctx, lecce, m.s);
  ctx.fill();
  font(ctx, 500, Math.round(3.6 * m.s));
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('Lecce', lecce.x + 1.8 * m.s, lecce.y);
  const label = new DOMRect(lecce.x - m.s, lecce.y - 2.2 * m.s, ctx.measureText('Lecce').width + 3 * m.s, 4.4 * m.s);
  for (const pin of [...shapes.pins].reverse()) {
    const p = m.at(pin.p);
    const q = m.at(pin.q);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.3 * m.s;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
    dot(ctx, p, 0.7 * m.s);
    ctx.fill();
    dot(ctx, q, 3.2 * m.s);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = 0.45 * m.s;
    ctx.stroke();
    ctx.fillStyle = INK;
    font(ctx, 800, Math.round(3.9 * m.s));
    ctx.textAlign = 'center';
    ctx.fillText(String(pin.rank), q.x, q.y + 0.15 * m.s);
    ctx.textAlign = 'left';
  }
  return label;
}

// --- Scritte dei mari: nel loro angolo, più piccole se coprono terra, puntine o Lecce ---

type Line = { text: string; unit?: string; px: number; weight: number; stretch: 'condensed' | 'normal'; height: number };

function labelLines(sea: CardSea, k: number): Line[] {
  const value = Math.round((sea.big ? 190 : 120) * k);
  return [
    { text: sea.name, px: Math.round(46 * k), weight: 700, stretch: 'condensed', height: Math.round(52 * k) },
    { text: sea.value, unit: sea.unit, px: value, weight: 800, stretch: 'condensed', height: Math.round(value * 0.86) },
    ...(sea.word ? [{ text: sea.word, px: Math.round(38 * k), weight: 600, stretch: 'normal' as const, height: Math.round(44 * k) }] : []),
  ];
}

function lineWidth(ctx: Ctx, l: Line): number {
  font(ctx, l.weight, l.px, l.stretch);
  let w = ctx.measureText(l.text).width;
  if (l.unit) {
    font(ctx, 800, Math.round(l.px * 0.42), 'condensed');
    w += ctx.measureText(l.unit).width;
  }
  return w;
}

function labelBoxes(ctx: Ctx, lines: Line[], corner: 'top-right' | 'bottom-left'): DOMRect[] {
  const pad = 40;
  const total = lines.reduce((n, l) => n + l.height, 0);
  let y = corner === 'top-right' ? MAP.y + 36 : MAP.y + MAP.h - 36 - total;
  return lines.map((l) => {
    const w = lineWidth(ctx, l);
    const x = corner === 'top-right' ? MAP.x + MAP.w - pad - w : MAP.x + pad;
    const box = new DOMRect(x, y, w, l.height);
    y += l.height;
    return box;
  });
}

function labelCost(ctx: Ctx, boxes: DOMRect[], land: Path2D, m: ReturnType<typeof mapTransform>, shapes: MapShapes, lecce: DOMRect): number {
  const pins = shapes.pins.map((p) => m.at(p.q));
  let n = 0;
  ctx.setTransform(m.s, 0, 0, m.s, m.tx, m.ty);
  for (const b of boxes) {
    for (let i = 0; i <= 12; i++) {
      for (let j = 1; j < 4; j++) {
        const x = b.x + (b.width * i) / 12;
        const y = b.y + (b.height * j) / 4;
        if (ctx.isPointInPath(land, x, y)) n += 1;
        if (pins.some((q) => Math.hypot(q.x - x, q.y - y) <= 3.8 * m.s)) n += 3;
        if (x >= lecce.x && x <= lecce.right && y >= lecce.y && y <= lecce.bottom) n += 3;
      }
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return n;
}

function drawLabel(ctx: Ctx, sea: CardSea, corner: 'top-right' | 'bottom-left', land: Path2D, m: ReturnType<typeof mapTransform>, shapes: MapShapes, lecce: DOMRect): void {
  let best = { k: 1, n: Infinity };
  for (const k of LABEL_SCALES) {
    const n = labelCost(ctx, labelBoxes(ctx, labelLines(sea, k), corner), land, m, shapes, lecce);
    if (n < best.n) best = { k, n };
    if (n === 0) break;
  }
  const lines = labelLines(sea, best.k);
  const boxes = labelBoxes(ctx, lines, corner);
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(15, 36, 51, 0.3)';
  ctx.shadowOffsetY = 2;
  ctx.shadowBlur = 4;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  lines.forEach((l, i) => {
    const b = boxes[i]!;
    const base = b.y + l.height * (i === 1 ? 0.92 : 0.8);
    font(ctx, l.weight, l.px, l.stretch);
    const past = i === 1 && sea.past;
    if (past) ctx.globalAlpha = 0.75;
    ctx.fillText(l.text, b.x, base);
    const tw = ctx.measureText(l.text).width;
    if (past) ctx.fillRect(b.x, base - l.px * 0.33, tw, Math.max(4, l.px * 0.06));
    ctx.globalAlpha = 1;
    if (l.unit) {
      font(ctx, 800, Math.round(l.px * 0.42), 'condensed');
      ctx.fillText(l.unit, b.x + tw, base);
    }
  });
  ctx.restore();
}

function drawMap(ctx: Ctx, d: CardData): void {
  const shapes = mapShapes(d.pins);
  const m = mapTransform(shapes);
  const land = new Path2D(shapes.land);
  ctx.save();
  roundRectPath(ctx, MAP.x, MAP.y, MAP.w, MAP.h, MAP.r);
  ctx.clip();
  drawSeasAndLand(ctx, d, shapes, m, land);
  const lecce = drawMarks(ctx, shapes, m);
  drawLabel(ctx, d.seas.adriatico, 'top-right', land, m, shapes, lecce);
  drawLabel(ctx, d.seas.ionio, 'bottom-left', land, m, shapes, lecce);
  ctx.restore();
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

  drawMap(ctx, d);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  const fit = SENTENCE.map(({ px, max }) => {
    font(ctx, 700, px, 'semi-condensed');
    return { px, max, lines: wrapWords(d.sentence, width, (t) => ctx.measureText(t).width) };
  }).find((f) => f.lines.length <= f.max) ?? { px: 64, max: 4, lines: [] };
  const lines = fit.lines.length ? fit.lines : wrapWords(d.sentence, width, (t) => ctx.measureText(t).width).slice(0, 4);
  const lead = Math.round(fit.px * 1.14);
  let y = 1280;
  for (const line of lines) {
    let x = left;
    for (const [part, hit] of splitHighlight(line, d.highlight?.word ?? null)) {
      font(ctx, hit ? 800 : 700, fit.px, 'semi-condensed');
      ctx.fillStyle = hit && d.highlight ? d.highlight.color : INK;
      ctx.fillText(part, x, y);
      x += ctx.measureText(part).width;
    }
    y += lead;
  }
  y -= lead;

  if (d.spot) {
    ctx.fillStyle = '#2a3d4a';
    fitSize(ctx, d.spot, width, 600, 46, 'normal');
    ctx.fillText(d.spot, left, Math.min(y + 120, 1570));
  }

  ctx.fillStyle = '#2f6fdb';
  font(ctx, 700, 48);
  ctx.fillText(d.site, left, 1640);
  ctx.fillStyle = MUTE;
  font(ctx, 500, 30);
  ctx.fillText(d.credit, left, 1690);

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Immagine non creata'))), 'image/png'));
}
