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
  setTheme: async id => { core.setSetting('theme', id); await loadTheme(); render(); },
  // 'auto' | 'en' | 'fr'. Texts are picked at start-up, so a change reloads the page.
  setLang: id => { core.setSetting('lang', id); location.reload(); }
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
async function loadTheme() {
  const t = themeById(core.S.settings.theme);
  if (theme && theme.id === t.id) return;
  const mod = await import(`../themes/${t.id}/views.js`);
  theme = mod.default;
  document.getElementById('theme-css').href = `themes/${t.id}/theme.css`;
  document.getElementById('theme-fonts').href = theme.fonts || '';
  document.documentElement.dataset.theme = t.id;
  document.querySelector('meta[name=theme-color]').content = t.theme;
}

function render(navigated = false) {
  if (!theme) return;
  const page = theme.pages[route.page] ? route.page : 'today';
  view?.destroy?.();
  app.dataset.page = page;
  view = theme.pages[page](app, ctx, route.arg) || null;
  if (navigated) { window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
}

core.onChange(() => { if (LIVE.has(app.dataset.page)) render(); });
push.onStatus(() => { if (['settings', 'welcome'].includes(app.dataset.page)) render(); });

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (LIVE.has(app.dataset.page)) render(); });
window.addEventListener('appinstalled', () => { installEvt = null; toast(core.L('Pillbell is on your home screen', 'Pillbell est sur ton écran d’accueil')); });

// ---------- start ----------
(async function start() {
  await loadTheme();
  if ('serviceWorker' in navigator) {
    // A module worker: sw.js imports core.js to work out what a push should show.
    // Notifications from older versions (no dose key) are cleared; dose notifications stay.
    navigator.serviceWorker.register('sw.js', { type: 'module' })
      .then(reg => reg.getNotifications?.()).then(ns => (ns || []).forEach(n => { if (!n.data?.key) n.close(); })).catch(() => {});
    push.start();
  }
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);   // old notification links
  // First launch: show the setup page before anything else.
  if (!core.S.meds.length && !core.S.settings.onboarded && route.page === 'today') {
    history.replaceState(null, '', location.pathname + location.search + '#/welcome');
    route = parseRoute();
  }
  render();
  setInterval(() => { if (app.dataset.page === 'today') view?.tick?.(); }, 10e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
})();
