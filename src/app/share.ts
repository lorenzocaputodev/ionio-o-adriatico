import { reducedMotion } from './motion.ts';
import { esc, t } from './state.ts';

// --- Foglio «Condividi»: anteprima della card e tre modi di mandarla ---

export interface SharePayload {
  card: Promise<Blob>;
  text: string;
  url: string;
  alt: string;
  fileName: string;
}

export const SHARE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 10V2M4.5 5.5 8 2l3.5 3.5M3 9v4h10V9"/></svg>';
const SAVE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13h10"/></svg>';
const LINK_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 9.5a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8M9 6.5a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
const EASE = 'cubic-bezier(.2,.8,.2,1)';

let sheet: HTMLDialogElement | null = null;
let open: { payload: SharePayload; blob: Blob | null; src: string } | null = null;
let closing = false;

const wide = () => matchMedia('(min-width: 600px)').matches;

export function canShareFiles(): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File([''], 'card.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}

function say(text: string): void {
  const msg = sheet?.querySelector('.foglio-msg');
  if (msg) msg.textContent = text;
}

function download(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

async function send(): Promise<void> {
  if (!open) return;
  const { payload } = open;
  try {
    if (canShareFiles()) {
      if (!open.blob) return;
      await navigator.share({ files: [new File([open.blob], payload.fileName, { type: 'image/png' })], text: payload.text });
    } else await navigator.share({ text: payload.text });
    closeShare();
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    say(t().shareError);
  }
}

async function save(): Promise<void> {
  if (!open) return;
  try {
    download(open.blob ?? (await open.payload.card), open.payload.fileName);
  } catch {
    say(t().shareError);
  }
}

async function copy(): Promise<void> {
  if (!open) return;
  const { url } = open.payload;
  try {
    await navigator.clipboard.writeText(url);
    say(t().linkCopied);
  } catch {
    say(`${t().copyFailed} ${url}`);
  }
}

function build(): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.className = 'foglio';
  d.setAttribute('aria-labelledby', 'foglio-titolo');
  d.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeShare();
  });
  d.addEventListener('click', (e) => {
    const el = e.target as HTMLElement;
    if (el === d) return closeShare();
    const btn = el.closest<HTMLElement>('[data-sheet]');
    const what = btn?.dataset.sheet;
    if (what === 'close') closeShare();
    else if (what === 'send') void send();
    else if (what === 'save') void save();
    else if (what === 'copy') void copy();
  });
  addEventListener('popstate', () => {
    if (d.open) closeShare(true);
  });
  document.body.append(d);
  return d;
}

export function openShare(payload: SharePayload): void {
  sheet ??= build();
  if (sheet.open) return;
  const u = t();
  const files = canShareFiles();
  const native = files || typeof navigator.share === 'function';
  const sendBtn = native ? `<button type="button" class="azione azione-piena" data-sheet="send"${files ? ' disabled' : ''}>${SHARE_ICON}${files ? u.share : u.shareLink}</button>` : '';
  sheet.innerHTML = `<div class="foglio-dentro">
<div class="foglio-testa"><h2 id="foglio-titolo">${u.shareTitle}</h2><button type="button" class="foglio-chiudi" data-sheet="close" aria-label="${u.close}">${CLOSE_ICON}</button></div>
<div class="foglio-card" aria-busy="true"><img alt="${esc(`${u.cardAlt} ${payload.alt}`)}" width="1080" height="1920" hidden></div>
<div class="foglio-azioni${native ? '' : ' senza-invio'}">${sendBtn}<button type="button" class="azione" data-sheet="save">${SAVE_ICON}${u.saveImage}</button><button type="button" class="azione" data-sheet="copy">${LINK_ICON}${u.copyLink}</button></div>
${native && !files ? `<p class="foglio-nota">${u.shareLinkOnly}</p>` : ''}<p class="foglio-msg" role="status"></p>
</div>`;
  open = { payload, blob: null, src: '' };
  const current = open;
  payload.card.then(
    (blob) => {
      if (open !== current || !sheet) return;
      current.blob = blob;
      current.src = URL.createObjectURL(blob);
      const img = sheet.querySelector('img');
      if (img) {
        img.src = current.src;
        img.hidden = false;
      }
      sheet.querySelector('.foglio-card')?.setAttribute('aria-busy', 'false');
      sheet.querySelector<HTMLButtonElement>('[data-sheet="send"]')?.removeAttribute('disabled');
    },
    () => say(t().shareError),
  );
  sheet.showModal();
  history.pushState({ ...(history.state as object | null), sheet: true }, '');
  if (!reducedMotion()) {
    const from = wide() ? { opacity: 0, transform: 'scale(0.96)' } : { transform: 'translateY(100%)' };
    sheet.animate([from, { opacity: 1, transform: 'none' }], { duration: 280, easing: EASE });
  }
}

export function closeShare(fromHistory = false): void {
  const d = sheet;
  if (!d?.open || closing) return;
  closing = true;
  let anim: Animation | null = null;
  const done = () => {
    if (!closing) return;
    closing = false;
    d.close();
    anim?.cancel();
    if (open?.src) URL.revokeObjectURL(open.src);
    open = null;
    document.getElementById('condividi')?.focus();
  };
  if (!fromHistory && (history.state as { sheet?: boolean } | null)?.sheet) history.back();
  if (reducedMotion()) return done();
  const to = wide() ? { opacity: 0, transform: 'scale(0.96)' } : { transform: 'translateY(100%)' };
  anim = d.animate([{ opacity: 1, transform: 'none' }, to], { duration: 200, easing: EASE, fill: 'forwards' });
  anim.finished.then(done, done);
  setTimeout(done, 320);
}
