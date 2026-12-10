// --- Scritte dei mari sulla mappa: nel posto dove non coprono terra, puntine o Lecce ---

type Spot = 'alto' | 'centro' | 'basso';
type Circle = { x: number; y: number; r: number };

const ORDER: Record<string, Spot[]> = { adriatico: ['alto', 'centro', 'basso'], ionio: ['basso', 'centro', 'alto'] };
const SCALES = [1, 0.85, 0.72];
const PARTS = '.mare-nome, .valore, small, .mare-stato';

function obstacles(svg: SVGSVGElement): { circles: Circle[]; boxes: DOMRect[] } {
  const circles = [...svg.querySelectorAll<SVGCircleElement>('.pin circle, .citta')].map((c) => ({ x: c.cx.baseVal.value, y: c.cy.baseVal.value, r: c.r.baseVal.value + 0.6 }));
  const boxes = [...svg.querySelectorAll<SVGTextElement>('.citta-nome')].map((t) => t.getBBox());
  return { circles, boxes };
}

function cost(fig: HTMLElement, svg: SVGSVGElement, land: SVGGeometryElement | null, obs: ReturnType<typeof obstacles>, taken: DOMRect[]): number {
  const toSvg = svg.getScreenCTM()?.inverse();
  if (!toSvg) return 0;
  let n = 0;
  for (const part of fig.querySelectorAll(PARTS)) {
    const r = part.getBoundingClientRect();
    for (let i = 1; i < 8; i++) {
      for (let j = 1; j < 4; j++) {
        const sx = r.left + (r.width * i) / 8;
        const sy = r.top + (r.height * j) / 4;
        if (taken.some((t) => sx >= t.left && sx <= t.right && sy >= t.top && sy <= t.bottom)) n += 3;
        const p = new DOMPoint(sx, sy).matrixTransform(toSvg);
        if (land?.isPointInFill(p)) n += 1;
        if (obs.circles.some((c) => Math.hypot(c.x - p.x, c.y - p.y) <= c.r)) n += 3;
        if (obs.boxes.some((b) => p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height)) n += 3;
      }
    }
  }
  return n;
}

function put(fig: HTMLElement, spot: Spot, scale: number): void {
  fig.dataset.pos = spot;
  fig.style.setProperty('--scala', String(scale));
}

export function placeFigures(box: Element | null): void {
  const svg = box?.querySelector<SVGSVGElement>('svg.mappa');
  if (!box || !svg) return;
  const land = svg.querySelector<SVGGeometryElement>('.terra');
  const obs = obstacles(svg);
  const taken: DOMRect[] = [];
  for (const fig of box.querySelectorAll<HTMLElement>('.mare-dato[data-sea]')) {
    const order = ORDER[fig.dataset.sea ?? ''] ?? ['alto'];
    let best = { spot: order[0]!, scale: 1, n: Infinity };
    search: for (const scale of SCALES) {
      for (const spot of order) {
        put(fig, spot, scale);
        const n = cost(fig, svg, land, obs, taken);
        if (n < best.n) best = { spot, scale, n };
        if (n === 0) break search;
      }
    }
    put(fig, best.spot, best.scale);
    taken.push(fig.getBoundingClientRect());
  }
}
