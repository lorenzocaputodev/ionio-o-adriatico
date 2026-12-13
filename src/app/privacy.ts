import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import { readLang } from './lang.ts';

// --- Pagine di testo (privacy, come decidiamo): mostra la lingua scelta nell'app ---

function stored(): string | null {
  try {
    return localStorage.getItem('lingua-v1');
  } catch {
    return null;
  }
}

const { lang } = readLang(location.search, stored(), navigator.languages ?? [navigator.language]);
document.documentElement.lang = lang;
for (const el of document.querySelectorAll<HTMLElement>('[data-l]')) el.hidden = el.dataset.l !== lang;
for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-home]')) a.href = `/?lingua=${lang}`;
