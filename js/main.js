// App shell: picks the theme, routes between pages, keeps the Today page's clock fresh. Also sets the
// page language, registers the service worker, starts notifications (push.js) and sends a first launch
// to the welcome page.
import * as core from './core.js';
import { THEMES, themeById } from './themes.js';

document.documentElement.lang = core.lang;
import * as push from './push.js';

const $ = s => document.querySelector(s);
const app = $('#app'), toastEl = $('#toast');
let theme = null, view = null, route = parseRoute();

// ---------- helpers given to every theme ----------
let toastT;
function toast(msg) {
  toastEl.textContent = msg; toastEl.hidden = false;
  toastEl.classList.remove('show'); void toastEl.offsetWidth; toastEl.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 3200);
}
const go = hash => { if (location.hash === hash) render(); else location.hash = hash; };
let installEvt = null;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || !!navigator.standalone;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ctx = {
  core, push, THEMES, toast, go,
  // Calendar state for nudges (Today slip, "your calendar needs the new file" toasts): 'push' while
  // notifications are on, so nothing asks for the calendar file. Settings shows core.calendarState() as is.
  calState: () => (push.isOn() ? 'push' : core.calendarState()), isIOS, standalone, reduceMotion,
  get route() { return route; },
  canInstall: () => !!installEvt,
  install: async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; render(); },
  setTheme: id => switchTheme(id),
  // 'auto' | 'en' | 'fr'. Texts are picked at start-up, so a change reloads the page. The page is hidden
  // first, so the old language never flashes half-redrawn while the reload starts.
  setLang: id => {
    if (id === (core.S.settings.lang || 'auto')) return;
    core.setSetting('lang', id);
    app.style.visibility = 'hidden';
    location.reload();
  }
};

// ---------- routing ----------
function parseRoute() {
  const [, page = 'today', arg = ''] = (location.hash || '#/today').split('/');
  return { page, arg: decodeURIComponent(arg) };
}
const LIVE = new Set(['today', 'meds', 'stats', 'settings', 'themes']);   // re-render when data changes
// The theme may play a short leave animation (theme.leave) before the next page is drawn.
let navTok = 0;
window.addEventListener('hashchange', async () => {
  const tok = ++navTok, from = app.dataset.page, next = parseRoute();
  if (theme?.leave && from && from !== next.page) {
    try { await Promise.race([theme.leave(app, from, next.page), new Promise(r => setTimeout(r, 450))]); } catch (e) { /* draw anyway */ }
  }
  if (tok !== navTok) return;
  route = parseRoute(); render(true);
});

// ---------- theme loading ----------
// A design is three files: views.js (the pages), theme.css and its Google Fonts stylesheet. All of them are
// fetched BEFORE anything on screen changes; then, with the page hidden for a moment, the styles are
// swapped, the page is drawn by the new design and shown once its fonts are in (or after 0.7 s at most).
// Without this, a slow connection showed the new page without its styles, or the old page in the new
// colours, and a failed download left a half-switched app.
const cssEl = document.getElementById('theme-css'), fontsEl = document.getElementById('theme-fonts');
function useSheet(el, href) {
  return new Promise(res => {
    if (!href) { el.removeAttribute('href'); return res(); }
    if (el.getAttribute('href') === href && el.sheet) return res();
    const done = () => { el.removeEventListener('load', done); el.removeEventListener('error', done); res(); };
    el.addEventListener('load', done); el.addEventListener('error', done);
    el.href = href;
  });
}
const warm = href => (href ? fetch(href, { mode: href.startsWith('http') ? 'no-cors' : 'same-origin' }).catch(() => {}) : Promise.resolve());
const fontsIn = () => Promise.race([document.fonts?.ready || Promise.resolve(), new Promise(r => setTimeout(r, 700))]);

// Loads a design and puts it on screen. Throws if its files can't be fetched (nothing changes then).
async function applyTheme(t) {
  const mod = await import(`../themes/${t.id}/views.js`);
  const css = `themes/${t.id}/theme.css`, fonts = mod.default.fonts || '';
  const r = await fetch(css);
  if (!r.ok) throw new Error(`theme.css ${r.status}`);
  await warm(fonts);
  app.style.visibility = 'hidden';
  try {
    view?.destroy?.(); view = null;
    await Promise.all([useSheet(cssEl, css), useSheet(fontsEl, fonts)]);
    theme = mod.default;
    core.S.settings.theme = t.id;   // so the new design's pages show it as the one in use
    document.documentElement.dataset.theme = t.id;
    document.querySelector('meta[name=theme-color]').content = t.theme;
    render();
    window.scrollTo(0, 0);
    await fontsIn();
  } finally { app.style.visibility = ''; }
}
async function loadTheme() {
  const t = themeById(core.S.settings.theme);
  if (theme && theme.id === t.id) return;
  try { await applyTheme(t); }
  catch (e) {   // the saved design can't load (offline and not cached): fall back to the first one
    if (t.id === THEMES[0].id) throw e;
    await applyTheme(THEMES[0]);
  }
}
let switching = 0;
async function switchTheme(id) {
  const t = themeById(id);
  if (theme?.id === t.id) return;
  const tok = ++switching;
  try {
    await import(`../themes/${t.id}/views.js`);   // fails fast when offline, before anything changes
  } catch (e) {
    toast(core.L("Couldn't load that design. Check your connection and try again.", 'Impossible de charger ce thème. Vérifie ta connexion et réessaie.'));
    return;
  }
  if (tok !== switching) return;   // another design was picked meanwhile
  try { await applyTheme(t); }
  catch (e) {
    core.S.settings.theme = theme.id;
    toast(core.L("Couldn't load that design. Check your connection and try again.", 'Impossible de charger ce thème. Vérifie ta connexion et réessaie.'));
  }
  // Saved once the design is on screen (a failed switch keeps the old one), without a redraw:
  // the new design has just drawn the page, and drawing it again would replay its entrance.
  quiet = true; core.setSetting('theme', theme.id); quiet = false;
}

function render(navigated = false) {
  if (!theme) return;
  const page = theme.pages[route.page] ? route.page : 'today';
  view?.destroy?.();
  app.dataset.page = page;
  view = theme.pages[page](app, ctx, route.arg) || null;
  if (navigated) { window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
}

let quiet = false;
core.onChange(() => { if (!quiet && LIVE.has(app.dataset.page)) render(); });
push.onStatus(() => { if (['settings', 'welcome'].includes(app.dataset.page)) render(); });

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (LIVE.has(app.dataset.page)) render(); });
window.addEventListener('appinstalled', () => { installEvt = null; toast(core.L('Pillbell is on your home screen', 'Pillbell est sur ton écran d’accueil')); });

// ---------- start ----------
(async function start() {
  // First launch: show the setup page before anything else.
  if (!core.S.meds.length && !core.S.settings.onboarded && route.page === 'today') {
    history.replaceState(null, '', location.pathname + location.search + '#/welcome');
    route = parseRoute();
  }
  await loadTheme();   // draws the first page
  if ('serviceWorker' in navigator) {
    // A module worker: sw.js imports core.js to work out what a push should show.
    // Notifications from older versions (no dose key) are cleared; dose notifications stay.
    navigator.serviceWorker.register('sw.js', { type: 'module' })
      .then(reg => reg.getNotifications?.()).then(ns => (ns || []).forEach(n => { if (!n.data?.key) n.close(); })).catch(() => {});
    push.start();
  }
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);   // old notification links
  setInterval(() => { if (app.dataset.page === 'today') view?.tick?.(); }, 10e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
})();
