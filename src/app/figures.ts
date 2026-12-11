// --- Scritte dei mari sulla mappa: sempre nel loro angolo, più piccole se coprono terra, puntine o Lecce ---

type Circle = { x: number; y: number; r: number };

const SCALES = [1, 0.9, 0.8, 0.7, 0.6];
const PARTS = '.mare-nome, .valore, small, .mare-stato';
const COLS = 12;
const ROWS = 4;

function obstacles(svg: SVGSVGElement): { circles: Circle[]; boxes: DOMRect[] } {
  const circles = [...svg.querySelectorAll<SVGCircleElement>('.pin circle, .citta')].map((c) => ({ x: c.cx.baseVal.value, y: c.cy.baseVal.value, r: (parseFloat(getComputedStyle(c).r) || c.r.baseVal.value) + 0.6 }));
  const boxes = [...svg.querySelectorAll<SVGTextElement>('.citta-nome')].map((t) => t.getBBox());
  return { circles, boxes };
}

function cost(fig: HTMLElement, svg: SVGSVGElement, land: SVGGeometryElement | null, obs: ReturnType<typeof obstacles>): number {
  const toSvg = svg.getScreenCTM()?.inverse();
  if (!toSvg) return 0;
  let n = 0;
  for (const part of fig.querySelectorAll(PARTS)) {
    const r = part.getBoundingClientRect();
    for (let i = 0; i <= COLS; i++) {
      for (let j = 1; j < ROWS; j++) {
        const p = new DOMPoint(r.left + 1 + ((r.width - 2) * i) / COLS, r.top + (r.height * j) / ROWS).matrixTransform(toSvg);
        if (land?.isPointInFill(p)) n += 1;
        if (obs.circles.some((c) => Math.hypot(c.x - p.x, c.y - p.y) <= c.r)) n += 3;
        if (obs.boxes.some((b) => p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height)) n += 3;
      }
    }
  }
  return n;
}

export function placeFigures(box: Element | null): void {
  const svg = box?.querySelector<SVGSVGElement>('svg.mappa');
  if (!box || !svg) return;
  const land = svg.querySelector<SVGGeometryElement>('.terra');
  const obs = obstacles(svg);
  for (const fig of box.querySelectorAll<HTMLElement>('.mare-dato[data-sea]')) {
    let best = { scale: 1, n: Infinity };
    for (const scale of SCALES) {
      fig.style.setProperty('--scala', String(scale));
      const n = cost(fig, svg, land, obs);
      if (n < best.n) best = { scale, n };
      if (n === 0) break;
    }
    fig.style.setProperty('--scala', String(best.scale));
  }
}
