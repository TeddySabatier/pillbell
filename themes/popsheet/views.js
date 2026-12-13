// Pop Sheet: every day is a fresh foil blister sheet. Press a bubble, the foil tears, the pill jumps out.
// Source of truth for look, copy and motion: popsheet/DESIGN-SPEC.md and artboards P01-P07.
// Behaviour mirrors themes/gumball/views.js (the reference implementation); only look, copy and motion differ.
// Every visible text is L('English', 'Français'). The language is fixed at start-up, so top-level constants are fine.
import { L as L0, lang, locale } from '../../js/i18n.js';

// French text gets a no-break space before ! ? ; : so the mark never wraps alone onto the next line.
const L = (en, fr) => lang !== 'fr' ? en : typeof fr === 'string' ? L0(en, fr).replace(/ ([!?;:])/g, '\u00A0$1') : L0(en, fr);
const FR = lang === 'fr';

let core, ctx;
const bind = c => { ctx = c; core = c.core; };
const E = s => core.esc(s);
const rm = () => ctx.reduceMotion();
const META = '#1C2541';
const MAIN = new Set(['today', 'meds', 'stats', 'settings', 'themes']);
const OPEN = new Set(['due', 'upcoming', 'missed']);
const COLOUR_NAMES = L(
  { '#FF9A52': 'Tangerine', '#FFD84A': 'Lemon', '#7CCBFF': 'Sky', '#B79CFF': 'Lilac', '#FF8FC7': 'Bubblegum', '#7FE0A8': 'Mint', '#FF6B6B': 'Cherry', '#FFFFFF': 'Chalk' },
  { '#FF9A52': 'Mandarine', '#FFD84A': 'Citron', '#7CCBFF': 'Ciel', '#B79CFF': 'Lilas', '#FF8FC7': 'Chewing-gum', '#7FE0A8': 'Menthe', '#FF6B6B': 'Cerise', '#FFFFFF': 'Craie' });
// 1 Jan 2023 was a Sunday: index 0..6 = Sunday..Saturday, in the current language.
const dayName = (d, weekday) => new Date(2023, 0, 1 + d).toLocaleDateString(locale(), { weekday });
const DAY_FULL = [0, 1, 2, 3, 4, 5, 6].map(d => { const s = dayName(d, 'long'); return s[0].toUpperCase() + s.slice(1); });
const DAY_LETTER = [0, 1, 2, 3, 4, 5, 6].map(d => dayName(d, 'narrow').toUpperCase());

// Small UI memory that is not app data (confetti shown today, home screen done...). Never leaves the phone.
const LS = 'pillbell.popsheet.ui';
let ui = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const saveUi = () => { try { localStorage.setItem(LS, JSON.stringify(ui)); } catch (e) { /* private mode */ } };

// ---------- helpers ----------
function replay(el, cls) { if (!el || rm()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(s + 'T00:00').toLocaleDateString(locale(), o);
// English counts: singular for 1. French counts: singular for 0 and 1.
const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
const pluralFr = (n, w, p = w + 's') => `${n} ${n <= 1 ? w : p}`;
const pl = (n, en, fr) => L(plural(n, ...en), pluralFr(n, ...fr));
const setMeta = c => { const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = c; };
function nextFrame(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); }
const sel = k => `[data-key="${CSS.escape(k)}"]`;
const wait = ms => new Promise(r => setTimeout(r, ms));
function dayWord(date, now = new Date()) {
  const a = core.ymd(date), t = core.ymd(now), tm = core.ymd(core.addDays(now, 1));
  if (a === t) return L('today', 'aujourd’hui');
  if (a === tm) return L('tomorrow', 'demain');
  return date.toLocaleDateString(locale(), { weekday: 'long' });
}
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
let live = null;
function say(msg) {
  if (!live || !live.isConnected) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); document.body.append(live); }
  live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30);
}
// The theme's own toast in #toast: a message, plus an Undo button when there is something to undo.
let toastT;
function toast(msg, undo, ms) {
  const t = document.getElementById('toast'); if (!t) return;
  t.innerHTML = `<span class="toast__msg">${E(msg)}</span>${undo ? `<button type="button" class="btn toast__undo sq">${L('Undo', 'Annuler')}</button>` : ''}`;
  t.hidden = false; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, ms || (undo ? 6000 : 3400));
  if (undo) t.querySelector('button').addEventListener('click', () => { clearTimeout(toastT); t.hidden = true; undo(); });
}

// ---------- pills, bubbles, holes ----------
const PILL = {
  Tablet: ['M29 31a13 13 0 1 0 26 0a13 13 0 1 0-26 0Z', 'M33 31h18', 'none'],
  Capsule: ['M29 22h26a9 9 0 0 1 0 18H29a9 9 0 0 1 0-18Z', 'M42 22h13a9 9 0 0 1 0 18H42Z', '#FFFFFF'],
  Liquid: ['M34 15h16v5l4 5v17a3 3 0 0 1-3 3H33a3 3 0 0 1-3-3V25l4-5Z', 'M34 30h16v8H34Z', '#FFFFFF'],
  Drops: ['M42 12c7 10 12 15 12 22a12 12 0 0 1-24 0c0-7 5-12 12-22Z', 'M37 35a5 5 0 0 0 4 5', 'none']
};
const pillOf = form => PILL[form] || PILL.Tablet;
const pillPaths = (color, form, w = 1.6) => { const p = pillOf(form); return `<path d="${p[0]}" fill="${E(color)}" stroke="#1C2541" stroke-width="${w}" stroke-linejoin="round"/><path d="${p[1]}" fill="${p[2]}" stroke="#1C2541" stroke-width="${w}" stroke-linecap="round"/>`; };
const domeSvg = (color, form) => `<svg class="dome" viewBox="0 0 84 62" aria-hidden="true"><ellipse cx="42" cy="31" rx="38" ry="27" fill="rgba(255,255,255,.55)" stroke="#8E96A6" stroke-width="1.5"/>${pillPaths(color, form)}<ellipse cx="30" cy="18" rx="11" ry="4.5" fill="#fff" opacity=".85"/></svg>`;
const HOLE_D = 'M10 30L18 12L28 18L38 6L48 15L60 7L66 19L77 22L70 34L76 46L62 48L54 58L42 50L30 57L24 46L9 44Z';
const holeSvg = () => `<svg class="hole" viewBox="0 0 84 62" aria-hidden="true"><path d="${HOLE_D}" fill="#1C2541"/><path d="M28 18L36 27L38 6Z" fill="#DDE1E7" stroke="#8E96A6"/><path d="M38 6L35 0M60 7L66 2M77 22L84 20M9 44L2 48M54 58L57 62" stroke="#8E96A6" stroke-width="2"/></svg>`;
const jumpSvg = (color, form) => `<svg class="jump" viewBox="0 0 84 62" aria-hidden="true">${pillPaths(color, form)}</svg>`;
const tileSvg = (color, form, cls = '', w = 56, h = 42) => `<svg class="${cls}" width="${w}" height="${h}" viewBox="0 0 84 62" aria-hidden="true"><ellipse cx="42" cy="31" rx="38" ry="27" fill="rgba(255,255,255,.6)" stroke="#8E96A6" stroke-width="2"/>${pillPaths(color, form, 2.2)}</svg>`;

// ---------- dose amounts, limits, the "Hold the pop." sheet ----------
// raw: for aria-value* attributes and maths. num: shown to people (decimal comma in French).
const raw = n => String(Math.round(n * 1000) / 1000);
const num = n => FR ? raw(n).replace('.', ',') : raw(n);
const unitWord = u => core.unitLabel(u, 2);
const UNIT_LONG = L({ mg: 'milligrams', mcg: 'micrograms', g: 'grams', ml: 'millilitres', IU: 'international units' },
  { mg: 'milligrammes', mcg: 'microgrammes', g: 'grammes', ml: 'millilitres', IU: 'unités internationales' });
const unitLong = u => UNIT_LONG[u] || unitWord(u);
const amt = (n, u) => core.amountText(n, u);
const limText = m => core.limitText(m).replace(L(' a day', ' par jour'), L('/day', '/jour'));
function durText(min) {
  min = Math.max(0, Math.round(min));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), r = min % 60;
  return r ? `${h} h ${core.pad(r)}` : `${h} h`;
}
function clockAt(t, now = Date.now()) {
  const d = new Date(t), day = core.ymd(d), today = core.ymd(new Date(now));
  return core.hm(d) + (day > today ? L(' tomorrow', ' demain') : '');
}
const isToday = t => core.ymd(new Date(t)) === core.ymd(new Date());
const hasMax = c => c.problems.some(p => p.type === 'max');
const nothingText = c => hasMax(c)
  ? L(`Nothing logged. Room again at ${clockAt(c.nextOk)}.`, `Rien de noté. De la place à nouveau à ${clockAt(c.nextOk)}.`)
  : L(`Nothing logged. Next one OK from ${clockAt(c.nextOk)}.`, `Rien de noté. La prochaine est OK dès ${clockAt(c.nextOk)}.`);
const medLine = m => [m.name, core.doseText(m)].filter(Boolean).join(' ');
// Own limits (max, gap) or a keep-apart rule from either side: worth a checkTake before logging.
const limited = m => !!m && (core.hasLimits(m) || (!!m.id && core.apartRules(m.id).length > 0));
const apartWord = r => L(`${core.gapText(r.gap)} from ${r.name}`, `${core.gapText(r.gap)} d’écart avec ${r.name}`);
const atWord = t => isToday(t) ? L('at', 'à') : L('yesterday at', 'hier à');

function whoaFacts(c) {
  return c.problems.map(p => p.type === 'max'
    ? `<li><span class="whoa__k">MAX</span><span>${L(`That would make <b>${E(amt(p.after, c.unit))}</b> in 24 h. Your max is <b>${E(amt(p.max, c.unit))}</b>.`,
      `Ça ferait <b>${E(amt(p.after, c.unit))}</b> sur 24 h. Ton max, c’est <b>${E(amt(p.max, c.unit))}</b>.`)}</span></li>`
    : p.type === 'gap'
    ? `<li><span class="whoa__k">${L('GAP', 'ÉCART')}</span><span>${L(`Last one was ${atWord(p.last)} <b>${core.hm(new Date(p.last))}</b>. Your gap is ${core.gapText(p.gap)}, so next from <b>${clockAt(p.next)}</b>.`,
      `La dernière, c’était ${atWord(p.last)} <b>${core.hm(new Date(p.last))}</b>. Ton écart est de ${core.gapText(p.gap)}, donc la prochaine dès <b>${clockAt(p.next)}</b>.`)}</span></li>`
    : p.type === 'apart'
    ? `<li><span class="whoa__k">${L('APART', 'ESPACER')}</span><span>${L(`You logged <b>${E(p.other)}</b> ${atWord(p.last)} <b>${core.hm(new Date(p.last))}</b>. Keep them <b>${nb(core.gapText(p.gap))}</b> apart, so next from <b>${clockAt(p.next)}</b>.`,
      `Tu as noté <b>${E(p.other)}</b> ${atWord(p.last)} <b>${core.hm(new Date(p.last))}</b>. Garde <b>${nb(core.gapText(p.gap))}</b> d’écart entre les deux, donc la prochaine dès <b>${clockAt(p.next)}</b>.`)}</span></li>`
    : '').join('');
}
const WHOA = { open: null };
// items: [{med, c}] (c = core.checkTake result). Resolves 'primary' | 'secondary' | 'dismiss'.
function whoa({ items, inertEl, opener, primary = L('Not now', 'Pas maintenant'), secondary = L('Log it anyway', 'Noter quand même') }) {
  WHOA.open?.cancel();
  return new Promise(done => {
    const first = items[0]?.med;
    const html = `<div class="whoa" role="alertdialog" aria-modal="true" aria-labelledby="whoa-t" aria-describedby="whoa-facts">
      <div class="whoa__scrim" data-act="dismiss"></div>
      <div class="whoa__sheet">
        <div class="whoa__hd">
          <svg class="whoa__art" width="84" height="70" viewBox="0 0 84 70" aria-hidden="true"><rect x="2" y="4" width="80" height="62" rx="14" fill="#D5DAE2" stroke="#1C2541" stroke-width="2.5"/>
            <ellipse cx="42" cy="35" rx="30" ry="22" fill="#fff" stroke="#8E96A6" stroke-width="1.5"/>
            <g transform="translate(42 35) scale(.85) translate(-42 -31)">${pillPaths(first?.color || '#FF8FC7', first?.form, 2.2)}</g>
            <rect x="6" y="28" width="72" height="14" rx="3" fill="#FFD25E" stroke="#1C2541" stroke-width="2" transform="rotate(-12 42 35)"/></svg>
          <div><p class="whoa__eb">${L('OVER YOUR LIMIT', 'AU-DESSUS DE TA LIMITE')}</p><h2 class="whoa__t" id="whoa-t">${L('Hold the pop.', 'Minute, papillon.')}</h2>
            <p class="whoa__sub">${items.length > 1 ? L('These bubbles stay sealed for now.', 'Ces bulles restent scellées pour l’instant.') : L('This bubble stays sealed for now.', 'Cette bulle reste scellée pour l’instant.')}</p></div>
        </div>
        <div class="whoa__body">
          <div id="whoa-facts">${items.map(({ med, c }) => `<div class="whoa__grp"><p class="whoa__med"><span class="whoa__dot" style="background:${E(med.color)}" aria-hidden="true"></span>${E(medLine(med))}</p>
            <ul class="whoa__facts">${whoaFacts(c)}</ul></div>`).join('')}</div>
          <p class="whoa__fine">${L('These are the limits you set from the leaflet or your doctor. If your doctor told you otherwise, you can still log it.',
            'Ce sont les limites que tu as notées d’après la notice ou ton médecin. Si ton médecin t’a dit autre chose, tu peux quand même la noter.')}</p>
          <div class="whoa__acts">
            <button type="button" class="btn btn--navy btn--block sq" data-act="primary">${E(primary)}</button>
            <button type="button" class="btn btn--line btn--block sq" data-act="secondary">${E(secondary)}</button>
          </div>
        </div>
      </div>
    </div>`;
    const w = document.createElement('div'); w.innerHTML = html; const root = w.firstElementChild;
    const fid = opener?.closest('[data-fid]')?.dataset.fid;
    document.body.append(root);
    if (inertEl) { inertEl.inert = true; inertEl.dataset.whoaInert = ''; }
    navigator.vibrate?.([30, 40, 30]);
    const no = root.querySelector('[data-act="primary"]'), ok = root.querySelector('[data-act="secondary"]');
    no.focus();
    let closed = false;
    const close = val => {
      if (closed) return; closed = true; WHOA.open = null;
      const end = () => {
        root.remove();
        document.querySelectorAll('[data-whoa-inert]').forEach(n => { n.inert = false; delete n.dataset.whoaInert; });
        const back = opener?.isConnected ? opener : fid ? document.querySelector(`[data-fid="${CSS.escape(fid)}"]`) : null;
        back?.focus({ preventScroll: true });
        done(val);
      };
      if (rm()) end(); else { root.classList.add('leaving'); setTimeout(end, 220); }
    };
    WHOA.open = { cancel: () => close('dismiss') };
    root.addEventListener('click', e => { const a = e.target.closest('[data-act]')?.dataset.act; if (a) close(a); });
    root.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close('dismiss'); }
      if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === no ? ok : no).focus(); }   // two-stop trap
    });
  });
}

// Meter state for a Loose ones card. used/max/amount in the med's unit.
function meterState(used, max, amount) {
  const r = used / max, slots = amount ? max / amount : 0;
  const over = r > 1 + 1e-9, full = !over && Math.abs(r - 1) < 1e-9, near = !over && !full && r >= .8;
  return {
    over, full, near, v: Math.min(1, Math.round(r * 1e4) / 1e4),
    cls: used <= 0 ? 'is-empty' : over ? 'is-max is-over' : full ? 'is-max' : near ? 'is-near' : '',
    slots: Number.isInteger(Math.round(slots * 1e6) / 1e6) && slots >= 2 && slots <= 12 ? Math.round(slots) : 0
  };
}

const I = {
  today: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="2"/><circle cx="15.5" cy="9.5" r="2"/><circle cx="8.5" cy="15" r="2"/><circle cx="15.5" cy="15" r="2"/></svg>',
  meds: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="8" width="19" height="8" rx="4" transform="rotate(-35 12 12)"/><path d="M9.2 7.6l5.6 8.8"/></svg>',
  add: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  stats: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V12M12 20V5M19 20v-9M3 21h18"/></svg>',
  settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle class="knob" cx="9" cy="7" r="2.6"/><circle class="knob" cx="15" cy="17" r="2.6"/></svg>',
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M12 3v2"/><circle class="dot" cx="12" cy="20.5" r="1.8"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle class="dot" cx="12" cy="15" r="2"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  xPop: '<svg viewBox="0 0 24 24" fill="none" stroke-width="4" stroke-linecap="round" aria-hidden="true"><path class="rmx" d="M6 6l12 12M18 6L6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/></svg>',
  seal: '<svg class="seal" viewBox="0 0 84 84" aria-hidden="true"><path d="M42 4l8 9 12-3 3 12 11 5-5 11 5 11-11 5-3 12-12-3-8 9-8-9-12 3-3-12-11-5 5-11-5-11 11-5 3-12 12 3z" fill="#E6E9EE" stroke="#8E96A6" stroke-width="1.5"/><path d="M29 43l9 9 18-20" fill="none" stroke="#1C2541" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};

// ---------- page wrapper: re-render detection, scroll + focus memory ----------
let lastGone = { page: '', t: 0 }, lastMain = 'today';
const memo = { scroll: [], fid: null };
function page(name, fn) {
  return (el, c, arg) => {
    bind(c);
    const re = lastGone.page === name && performance.now() - lastGone.t < 250;
    if (MAIN.has(name)) lastMain = name;
    if (name !== 'add' && name !== 'edit') setMeta(META);
    let v;
    try { v = fn(el, arg, re) || {}; } catch (e) { console.error(e); el.innerHTML = crashHtml(); v = {}; }
    if (re) restoreView(el);
    return {
      tick: v.tick,
      destroy() { try { v.destroy?.(); } catch (e) { console.error(e); } rememberView(el); lastGone = { page: name, t: performance.now() }; }
    };
  };
}
function rememberView(el) {
  memo.scroll = [...el.querySelectorAll('[data-scroll]')].map(s => s.scrollTop);
  const a = document.activeElement;
  memo.fid = a && el.contains(a) ? a.closest('[data-fid]')?.dataset.fid || null : null;
}
function restoreView(el) {
  [...el.querySelectorAll('[data-scroll]')].forEach((s, i) => { if (memo.scroll[i]) s.scrollTop = memo.scroll[i]; });
  if (memo.fid) el.querySelector(`[data-fid="${CSS.escape(memo.fid)}"]`)?.focus({ preventScroll: true });
}
const crashHtml = () => `<div class="app"><div class="pg"><h1 class="title">${L('Oops.', 'Oups.')}</h1><p class="sub">${L('This page tripped over. Your data is safe.', 'Cette page s’est pris les pieds dans le tapis. Tes données sont en sécurité.')}</p><p style="margin-top:16px"><a class="btn btn--pop" href="#/today">${L('Back to today', 'Retour à aujourd’hui')}</a></p></div></div>`;

const NAV = [['today', L('Today', 'Aujourd’hui'), '#/today'], ['meds', L('My meds', 'Mes médocs'), '#/meds'], ['add', L('Add', 'Ajouter'), '#/add'], ['stats', 'Stats', '#/stats'], ['settings', L('Settings', 'Réglages'), '#/settings']];
function nav(active) {
  return `<nav class="nv" aria-label="${L('Main', 'Principal')}">${NAV.map(([id, label, href]) => id === 'add'
    ? `<a class="ad" href="${href}" aria-label="${L('Add a medication', 'Ajouter un médicament')}"><span>${I.add}</span>${label}</a>`
    : `<a class="sq" href="${href}"${id === active ? ' aria-current="page"' : ''}>${I[id]}${label}</a>`).join('')}</nav>`;
}

// =====================================================================
// P01 TODAY
// =====================================================================
function todayModel(now = new Date()) {
  // A dose that was already over when the medication was added is not "missed": it predates it.
  const doses = core.dosesFor(now).map(d => {
    let st = core.stateOf(d, now);
    if (st === 'missed' && d.due < d.med.created) st = 'before';
    // pressing it now would break a limit: HOLD UP
    const c = (OPEN.has(st) || st === 'before') && limited(d.med) ? core.checkTake(d.med.id, { now: +now, skipKey: d.key }) : null;
    const hold = c && !c.ok ? c : null;
    return { ...d, st, hold, show: hold ? 'hold' : st };
  });
  // which bubble POP! presses: the first due, else held, else upcoming (never a missed one)
  const pick = k => doses.find(d => d.show === k && (k !== 'hold' || d.st === 'due' || d.st === 'upcoming'));
  const target = pick('due') || pick('hold') || pick('upcoming') || null;
  const prn = core.S.meds.filter(m => m.mode === 'asneeded' && core.isActive(m)).map(m => prnModel(m, now));
  const counted = doses.filter(d => d.st !== 'before');
  return { now, doses, prn, N: doses.length, C: counted.length, target, taken: doses.filter(d => d.st === 'taken'), missed: doses.filter(d => d.st === 'missed'),
    allDone: counted.length > 0 && counted.every(d => d.st === 'taken') };
}
function prnModel(m, now) {
  const c = core.checkTake(m.id, { now: +now });
  const list = core.intakes(m.id).filter(x => x.t <= now && now - x.t < 864e5).reverse();   // newest first, rolling 24 h
  const max = m.amount && m.maxDay ? m.maxDay : 0;
  let st = null;
  if (limited(m)) {
    if (c.ok) st = { k: 'go', text: L('Good to go', 'Feu vert') };
    else if (hasMax(c)) {
      const word = c.used > max + 1e-9 ? L('Over your max', 'Au-dessus de ton max') : c.used >= max - 1e-9 ? L('Max reached', 'Max atteint') : L('No room for one more', 'Plus de place pour une autre');
      st = { k: 'max', text: L(`${word}. Room again at ${clockAt(c.nextOk, +now)}`, `${word}. De la place à ${clockAt(c.nextOk, +now)}`) };
    } else st = { k: 'wait', text: L(`Next one OK from ${clockAt(c.nextOk, +now)}`, `Prochaine OK dès ${clockAt(c.nextOk, +now)}`) };
  }
  return { m, c, list, max, used: c.used, st, sig: [m.id, m.amount, m.unit, m.maxDay, m.minGap, m.name, m.color, list.map(x => x.t).join(','), st?.text].join('|') };
}
const sigOf = M => M.doses.map(d => d.key + d.show).join() + '/' + core.S.meds.length + '/' + M.prn.map(p => p.sig).join(';') + '/' + (M.target?.key || '') + '/' + ctx.calState();

// Module-level so animations survive main.js re-rendering the page after every save.
const T = { busy: false, popTail: null, resealed: null, prevV: null, sig: '', shine: true };

function layoutOf(n) {
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3;
  const size = n <= 2 ? 'L' : n <= 9 ? 'M' : 'S';
  return { cols, size, row: { L: 210, M: 150, S: 128 }[size], blanks: n ? (cols - n % cols) % cols : 0 };
}
const DAY_UP = d => d.toLocaleDateString(locale(), { weekday: 'short' }).replace('.', '').toUpperCase();
const inText = ms => L(`in ${core.until(ms)}`, `dans ${core.until(ms)}`);

function heroHtml(M) {
  const d = M.target;
  let eb, main, sub = '', right = '', skip = '';
  if (!core.S.meds.length) { eb = L('WELCOME', 'BIENVENUE'); main = L('A fresh, empty sheet', 'Une plaquette toute neuve'); sub = L('Add a med to print your first bubbles.', 'Ajoute un médicament pour imprimer tes premières bulles.'); }
  else if (M.allDone) {
    const nx = core.nextDose(M.now);
    eb = L('SHEET CLEARED', 'PLAQUETTE VIDÉE'); main = L('Every bubble popped.', 'Toutes les bulles ont fait pop.');
    sub = nx ? L(`Fresh sheet ${dayWord(nx.d.due, M.now)} at ${nx.d.time}.`, `Nouvelle plaquette ${dayWord(nx.d.due, M.now)} à ${nx.d.time}.`) : L('Nothing else on the way.', 'Rien d’autre en vue.');
    right = I.seal;
  } else if (d) {
    const note = d.med.note ? cap(d.med.note) : '';
    main = medLine(d.med);
    if (d.show === 'due') { eb = `${L('DUE NOW', 'À PRENDRE')} · ${d.time}`; sub = [note, L('One press. Very satisfying.', 'Une pression. Très satisfaisant.')].filter(Boolean).join(' · '); }
    else if (d.show === 'hold') { eb = `${L('HOLD UP', 'MINUTE')} · ${d.time}`; sub = note || L('Over your limit right now.', 'Au-dessus de ta limite pour l’instant.'); }
    else { eb = `${L('NEXT BUBBLE', 'PROCHAINE BULLE')} · ${d.time}`; sub = [note, inText(d.due - M.now)].filter(Boolean).join(' · '); }
    skip = `<button class="hero__skip" data-act="skip" data-fid="skip" aria-label="${E(L(`Skip ${d.time} ${medLine(d.med)}`, `Passer ${d.time} ${medLine(d.med)}`))}">${L('Skip this one', 'Passer celle-ci')}</button>`;
    right = `<button class="pop sq" data-act="pop" data-fid="pop" aria-label="${E(L(`Pop ${d.time} ${medLine(d.med)}${d.hold ? ', over your limit right now' : ''}`, `Faire pop ${d.time} ${medLine(d.med)}${d.hold ? ', au-dessus de ta limite pour l’instant' : ''}`))}">${L('POP!', 'POP !')}</button>`;
  } else if (M.N) {
    const nx = core.nextDose(M.now);
    eb = L("THAT'S TODAY", 'FINI POUR AUJOURD’HUI');
    main = M.missed.length ? L(`${M.missed.length} missed, nothing left to pop`, `${pluralFr(M.missed.length, 'manquée', 'manquées')}, plus rien à faire pop`) : L('Nothing left to pop', 'Plus rien à faire pop');
    sub = M.missed.length ? L('Popped one late? Tap its bubble.', 'Prise en retard ? Touche sa bulle.')
      : nx ? L(`Fresh sheet ${dayWord(nx.d.due, M.now)} at ${nx.d.time}.`, `Nouvelle plaquette ${dayWord(nx.d.due, M.now)} à ${nx.d.time}.`)
      : L('Skipped ones reseal with a tap.', 'Une prise passée se rescelle d’une touche.');
  } else if (M.prn.length) { eb = L('NOTHING SCHEDULED', 'RIEN DE PRÉVU'); main = L('Nothing on the sheet', 'Rien sur la plaquette'); sub = L('Your as-needed meds are in Loose ones, below.', 'Tes médicaments au besoin sont En vrac, plus bas.'); }
  else {
    const nx = core.nextDose(M.now);
    eb = L('DAY OFF', 'JOUR DE REPOS'); main = L('Nothing to pop today', 'Rien à faire pop aujourd’hui');
    sub = nx ? L(`Next: ${nx.d.med.name}, ${cap(dayWord(nx.d.due, M.now))} at ${nx.d.time}.`, `Prochaine : ${nx.d.med.name}, ${dayWord(nx.d.due, M.now)} à ${nx.d.time}.`)
      : L('Napping meds stay quiet until you wake them.', 'Les médicaments en pause restent muets jusqu’à ce que tu les réactives.');
  }
  return `<section class="hero" aria-label="${L('Next dose', 'Prochaine prise')}"><div class="hero__txt"><p class="eyebrow">${E(eb)}</p><p class="hero__main">${E(main)}</p>${sub ? `<p class="hero__sub" data-countdown>${E(sub)}</p>` : ''}${skip}</div>${right}</section>`;
}

const TAGS = L({
  taken: ['POPPED', 'tag--popped', 'popped'], skipped: ['SKIPPED', 'tag--white', 'skipped'], missed: ['MISSED', 'tag--miss', 'missed'],
  before: ['BEFORE START', 'tag--white', 'before you added it'], due: ['NOW', 'tag--pop', 'due now'], hold: ['HOLD UP', 'tag--lemon', 'over your limit right now'],
  upcoming: ['NEXT', 'tag--pop', 'later today']
}, {
  taken: ['PRISE', 'tag--popped', 'prise'], skipped: ['PASSÉE', 'tag--white', 'passée'], missed: ['MANQUÉE', 'tag--miss', 'manquée'],
  before: ['AVANT AJOUT', 'tag--white', 'avant que tu l’ajoutes'], due: ['À PRENDRE', 'tag--pop', 'à prendre'], hold: ['MINUTE', 'tag--lemon', 'au-dessus de ta limite pour l’instant'],
  upcoming: ['SUIVANTE', 'tag--pop', 'plus tard aujourd’hui']
});
function cellHtml(d, M, i, Lay) {
  const s = d.show, isT = M.target?.key === d.key;
  const tg = s === 'upcoming' && !isT ? null : TAGS[s];
  const base = [core.doseText(d.med), d.med.note].filter(Boolean).join(', ');
  const line = base + (s === 'hold' ? `${base ? ' - ' : ''}${L('over your limit right now', 'au-dessus de ta limite pour l’instant')}` : '');
  const word = s === 'upcoming' ? (isT ? L('next up', 'la prochaine') : L('later today', 'plus tard aujourd’hui')) : TAGS[s][2];
  const act = d.st === 'taken' || d.st === 'skipped' ? L('Tap to reseal', 'Touche pour resceller') : s === 'hold' ? L('Tap for details', 'Touche pour les détails') : L('Tap to pop', 'Touche pour faire pop');
  const label = `${d.time} ${d.med.name}${base ? ' ' + base : ''}, ${word}. ${act}`;
  const r = Math.floor(i / Lay.cols), rows = Math.ceil((M.N + Lay.blanks) / Lay.cols), c = i % Lay.cols;
  const perf = `border-right:${c === Lay.cols - 1 ? '0' : '1.5px dashed var(--perf)'};border-bottom:${r === rows - 1 ? '0' : '1.5px dashed var(--perf)'}`;
  const taken = d.st === 'taken';
  const cls = ['cell', isT && !taken ? 'is-next' : '', ['missed', 'before', 'skipped'].includes(d.st) ? 'is-dim' : '',
    taken && T.popTail === d.key ? 'pop-tail' : '', !taken && T.resealed === d.key ? 'just-resealed' : ''].filter(Boolean).join(' ');
  const bub = taken ? holeSvg() + jumpSvg(d.med.color, d.med.form) : domeSvg(d.med.color, d.med.form) + (d.st === 'skipped' ? '<span class="tape" aria-hidden="true"></span>' : '');
  return `<button class="${cls}" style="${perf}" data-act="cell" data-key="${E(d.key)}" data-fid="cell-${E(d.key)}" aria-label="${E(label)}">
    <span class="bub">${bub}</span><span class="cell__time">${d.time}</span><span class="cell__name">${E(d.med.name)}</span>${line ? `<span class="cell__dose">${E(line)}</span>` : ''}
    ${tg ? `<span class="tag ${tg[1]}${taken && T.popTail === d.key ? ' stamp' : ''}">${tg[0]}</span>` : ''}</button>`;
}
function blankHtml(k, M, Lay) {
  const rows = Math.ceil((M.N + Lay.blanks) / Lay.cols), i = M.N + k, r = Math.floor(i / Lay.cols), c = i % Lay.cols;
  return `<div class="cell cell--blank" aria-hidden="true" style="border-right:${c === Lay.cols - 1 ? '0' : '1.5px dashed var(--perf)'};border-bottom:${r === rows - 1 ? '0' : '1.5px dashed var(--perf)'}">POP<br>SHEET</div>`;
}

function sheetHtml(M, shine) {
  const day = DAY_UP(M.now);
  const aria = L("Today's blister sheet", 'Plaquette du jour');
  if (!M.N) {
    const meds = core.S.meds.length, nx = meds ? core.nextDose(M.now) : null;
    const big = meds ? L('Day off.', 'Jour de repos.') : L('Nothing to pop yet.', 'Rien à faire pop pour l’instant.');
    const txt = !meds ? L('Add a med and each dose lines up here as a bubble, ready to press.', 'Ajoute un médicament : chaque prise s’aligne ici en bulle, prête à presser.')
      : nx ? L(`No bubbles on today's sheet. Your next one is ${nx.d.med.name}, ${cap(dayWord(nx.d.due, M.now))} at ${nx.d.time}.`, `Aucune bulle sur la plaquette du jour. La prochaine : ${nx.d.med.name}, ${dayWord(nx.d.due, M.now)} à ${nx.d.time}.`)
      : M.prn.length ? L("No bubbles on today's sheet. Your as-needed meds sit in Loose ones, below.", 'Aucune bulle sur la plaquette du jour. Tes médicaments au besoin sont En vrac, plus bas.')
      : L("No bubbles on today's sheet. Napping meds stay quiet.", 'Aucune bulle sur la plaquette du jour. Les médicaments en pause restent muets.');
    return `<section class="sheet${shine ? ' shine' : ''}" aria-label="${aria}"><div class="sheet__head"><span>${day} · ${L('0 BUBBLES', '0 BULLE')}</span></div>
      <div class="ghost"><svg width="240" height="70" viewBox="0 0 240 70" aria-hidden="true"><g fill="rgba(255,255,255,.4)" stroke="#5E6780" stroke-width="2" stroke-dasharray="5 5"><ellipse cx="40" cy="35" rx="34" ry="25"/><ellipse cx="120" cy="35" rx="34" ry="25"/><ellipse cx="200" cy="35" rx="34" ry="25"/></g></svg>
        <p class="ghost__big">${big}</p><p class="ghost__txt">${E(txt)}</p>${meds ? '' : `<a class="btn btn--navy sq" href="#/add" data-fid="first">${L('Add your first med', 'Ajoute ton premier médicament')}</a>`}</div></section>`;
  }
  const Lay = layoutOf(M.N), v = M.C ? M.taken.length / M.C : 0;
  const ofText = L(`${M.taken.length} of ${M.C} popped`, `${M.taken.length} sur ${M.C} ${M.taken.length <= 1 ? 'prise' : 'prises'}`);
  return `<section class="sheet ${Lay.size}${shine ? ' shine' : ''}" aria-label="${aria}">
    <div class="sheet__head"><span>${day} · ${pl(M.N, ['BUBBLE', 'BUBBLES'], ['BULLE', 'BULLES'])}</span><span>${M.allDone ? L('ALL POPPED', 'TOUT EST PRIS') : L('PRESS TO POP', 'APPUIE ET POP')}</span></div>
    <div class="grid" style="--cols:${Lay.cols};--row:${Lay.row}px">${M.doses.map((d, i) => cellHtml(d, M, i, Lay)).join('')}${Array.from({ length: Lay.blanks }, (_, k) => blankHtml(k, M, Lay)).join('')}</div>
    <div class="sheet__foot"><div class="prog" role="progressbar" aria-label="${L('Doses popped today', 'Prises du jour')}" aria-valuemin="0" aria-valuemax="${M.C}" aria-valuenow="${M.taken.length}" aria-valuetext="${ofText}"><div class="prog__fill" data-prog style="--v:${Math.round(v * 1e4) / 1e4}"></div></div>
      <span class="sheet__count" aria-hidden="true">${ofText}</span></div>
  </section>`;
}

// ---------- Loose ones (as-needed meds) ----------
const PN = { open: new Set(), all: new Set(), fresh: null, prevPopped: new Map(), prevV: new Map() };
const last24 = L('in the last 24 h', 'ces dernières 24 h');
function looseMedHtml(p, i, intro) {
  const m = p.m, id = E(m.id), fr = !intro && PN.fresh === m.id;
  const hid = `lo-${i}`, mid = `${hid}-m`, sid = `${hid}-s`, lid = `${hid}-log`;
  const ms = p.max ? meterState(p.used, p.max, m.amount) : null;
  const nearly = L('. Nearly there.', '. Presque au bout.');
  let lbl, meter = '';
  if (ms) {
    lbl = `<b${fr ? ' class="numpop"' : ''}>${num(p.used)}</b> ${L('of', 'sur')} ${E(amt(p.max, m.unit))} ${last24}${ms.over ? L('. Over your max.', '. Au-dessus de ton max.') : ms.near ? nearly : ''}`;
    const vt = L(`${num(p.used)} of ${num(p.max)} ${unitLong(m.unit)} in the last 24 hours${ms.over ? ', over your max' : ''}`,
      `${num(p.used)} sur ${num(p.max)} ${unitLong(m.unit)} ces dernières 24 heures${ms.over ? ', au-dessus de ton max' : ''}`);
    const aria = `role="meter" aria-labelledby="${mid}" aria-valuemin="0" aria-valuemax="${raw(p.max)}" aria-valuenow="${raw(Math.min(p.used, p.max))}" aria-valuetext="${E(vt)}"`;
    // the strip only when the next dose would fit exactly into whole bubbles
    const fits = ms.slots && (ms.over || ms.full || p.c.ok || !hasMax(p.c));
    if (fits) {
      const popped = Math.min(ms.slots, Math.floor(p.used / m.amount + 1e-6)), was = PN.prevPopped.get(m.id) ?? popped;
      const overN = ms.over ? Math.max(1, Math.round((p.used - p.max) / m.amount)) : 0;
      meter = `<div class="lo__meter"><div class="strip" ${aria} style="--slots:${ms.slots}">${Array.from({ length: ms.slots }, (_, k) =>
        `<span class="sb${k < popped ? ' is-popped' : ''}${k < popped && k >= was && !intro ? ' is-new' : ''}"></span>`).join('')}</div>${overN ? `<span class="over-chip">${L(`+${overN} over`, `+${overN} de trop`)}</span>` : ''}</div>`;
      PN.prevPopped.set(m.id, popped);
    } else {
      if (!ms.over && !ms.full && !ms.near && !p.c.ok && hasMax(p.c)) lbl += nearly;
      meter = `<div class="lo__meter"><div class="bmeter" ${aria} data-meter="${id}" style="--v:${ms.v}"><span class="bmeter__fill"></span></div></div>`;
    }
  } else lbl = `<b${fr ? ' class="numpop"' : ''}>${p.list.length}</b> ${last24}`;
  const st = p.st, go = !st || st.k === 'go';
  const open = p.list.length > 0 && PN.open.has(m.id), all = PN.all.has(m.id);
  const rows = (all ? p.list : p.list.slice(0, 3)).map((x, j) => {
    const lab = (isToday(x.t) ? '' : L('Yest. ', 'Hier ')) + core.hm(new Date(x.t));
    return `<li class="log-row${fr && j === 0 ? ' print' : ''}"><span class="log-row__t">${lab}</span><span class="log-row__a">${x.a ? E(amt(x.a, m.unit)) : ''}</span>
      <button type="button" class="chip sq" data-act="prnundo" data-id="${id}" data-t="${x.t}"${x.key ? ` data-key="${E(x.key)}"` : ''} data-fid="undo-${id}-${x.t}" aria-label="${E(L(`Undo ${m.name} at ${lab}`, `Annuler ${m.name} de ${lab}`))}">${L('Undo', 'Annuler')}</button></li>`;
  }).join('');
  const more = !all && p.list.length > 3 ? `<li><button type="button" class="lo__all" data-act="prnall" data-id="${id}" data-fid="prnall-${id}">${L(`Show ${p.list.length - 3} earlier`, `Voir les ${p.list.length - 3} d’avant`)}</button></li>` : '';
  return `<article class="lo${ms?.cls ? ' ' + ms.cls : ''}" data-prn="${id}" aria-labelledby="${hid}">
    <div class="lo__top"><h3 class="lo__name" id="${hid}">${E(m.name)}</h3>${core.doseText(m) ? `<span class="lo__amt">${E(core.doseText(m))}</span>` : ''}</div>
    <p class="lo__lbl" id="${mid}">${lbl}</p>${meter}
    ${!limited(m) ? `<a class="lo__add" href="#/edit/${encodeURIComponent(m.id)}" data-fid="loadd-${id}">${L('No limits set. Add them from the leaflet.', 'Aucune limite. Ajoute-les d’après la notice.')}</a>` : ''}
    ${st ? `<p class="status status--${st.k}${fr ? ' stamp' : ''}" id="${sid}">${E(st.text)}</p>` : ''}
    <button type="button" class="btn ${go ? 'btn--pop' : 'btn--ghost'} btn--block sq lo__take" data-act="prn" data-id="${id}" data-fid="prn-${id}"${st ? ` aria-describedby="${sid}"` : ''}>${L('I took one', 'J’en ai pris un')}</button>
    ${p.list.length ? `<button type="button" class="lo__more" aria-expanded="${open}" aria-controls="${lid}" data-act="prnlog" data-id="${id}" data-fid="prnlog-${id}">${p.list.length} ${last24}${I.down}</button>
    <ul class="lo__log" id="${lid}"${open ? '' : ' hidden'}>${rows}${more}</ul>` : ''}
  </article>`;
}
function looseHtml(M, intro) {
  if (!M.prn.length) return '';
  return `<section class="loose" aria-labelledby="lo-h"><div class="loose__head eyebrow"><span id="lo-h">${L('LOOSE ONES', 'EN VRAC')}</span><span>${L('AS NEEDED', 'AU BESOIN')}</span></div>
    ${M.prn.map((p, i) => looseMedHtml(p, i, intro)).join('')}</section>`;
}

// Reminders live in the phone's calendar: a compact card only while it is missing or out of date.
// Notifications on ('push'): no card, the calendar is optional.
function calCardHtml(intro) {
  const st = ctx.calState();
  if (st !== 'none' && st !== 'stale') return '';
  const stale = st === 'stale';
  return `<section class="calc${stale ? ' calc--stale' : ''}${intro ? ' rise' : ''}" aria-labelledby="calc-t">
    <span class="calc__ic" aria-hidden="true">${I.cal}</span>
    <div class="calc__txt"><p class="calc__t" id="calc-t">${stale ? L('Your meds changed.', 'Tes médicaments ont changé.') : L('Reminders live in your calendar.', 'Tes rappels vivent dans ton calendrier.')}</p>
      <p class="calc__x">${stale ? L('Delete the Pillbell calendar and add the new file.', 'Supprime le calendrier Pillbell et ajoute le nouveau fichier.') : L('It rings even when your phone is locked.', 'Il sonne même quand ton téléphone est verrouillé.')}</p></div>
    <div class="calc__acts"><button type="button" class="btn btn--sm btn--pop sq" data-act="ics" data-fid="calics">${stale ? L('Get the new file', 'Récupérer le nouveau fichier') : L('Add to calendar', 'Ajouter au calendrier')}</button>
      <a class="calc__how" href="#/settings" data-act="calhow" data-fid="calhow">${L('See the steps', 'Voir les étapes')}</a></div>
  </section>`;
}

function todayHtml(M, intro) {
  const date = M.now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
  return `<div class="app">
    <header class="hd${intro ? ' enter' : ''}"><div><p class="eyebrow">${E(date)}</p><h1 class="title">Pop sheet</h1></div>
      ${(() => { const cs = ctx.calState(), due = cs === 'none' || cs === 'stale';
        if (cs === 'push') return `<a class="hdbtn sq" href="#/settings" data-act="calhow" data-fid="calhd" aria-label="${L('Notifications are on, in Settings', 'Notifications activées, dans Réglages')}">${I.bell}</a>`;
        return `<a class="hdbtn sq${due ? ' is-due' : ''}" href="#/settings" data-act="calhow" data-fid="calhd" aria-label="${due ? L('Calendar reminders need setting up, in Settings', 'Rappels du calendrier à configurer, dans Réglages') : L('Calendar reminders, in Settings', 'Rappels du calendrier, dans Réglages')}">${I.cal}</a>`; })()}</header>
    ${heroHtml(M)}
    <div class="today-scroll${intro ? ' enter' : ''}" data-scroll>
      ${calCardHtml(intro)}
      ${sheetHtml(M, intro && T.shine)}
      ${looseHtml(M, intro)}
      <p class="fine" style="margin:0">${ctx.push.isOn() ? L('Your sheet lives on this phone. Only dose times go out, for notifications.', 'Ta plaquette vit sur ce téléphone. Seules les heures des prises en sortent, pour les notifications.')
        : L('Your sheet lives on this phone only. No cloud, no account.', 'Ta plaquette vit sur ce téléphone, et nulle part ailleurs. Pas de cloud, pas de compte.')}</p>
    </div>
    ${nav('today')}
  </div>`;
}

function burstFlecks(host) {
  if (rm() || !host) return;
  [[-28, -22], [26, -26], [-20, 18], [30, 14]].forEach(([x, y], i) => {
    const f = document.createElement('span'); f.className = 'fleck'; f.setAttribute('aria-hidden', 'true');
    host.append(f);
    f.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${x}px,${y}px) rotate(${200 + i * 40}deg)`, opacity: 0 }],
      { duration: 450, easing: 'cubic-bezier(.2,.7,.4,1)' }).finished.then(() => f.remove(), () => f.remove());
  });
}
function confetti(anchor) {
  if (rm() || !anchor) return;
  const r = anchor.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.className = 'confetti-layer'; layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px' });
  const colors = ['#FF9A52', '#FFD84A', '#7CCBFF', '#B79CFF', '#FF8FC7', '#7FE0A8', '#FF6B6B', '#E6E9EE'];
  for (let i = 0; i < 14; i++) {
    const b = document.createElement('span'); b.className = 'flake';
    b.style.left = (14 + Math.random() * Math.max(40, r.width - 40)) + 'px'; b.style.background = colors[i % colors.length];
    b.style.setProperty('--x', (Math.random() * 100 - 50) + 'px'); b.style.animationDelay = (Math.random() * 450) + 'ms';
    layer.append(b);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 2700);
}

const pageToday = page('today', (el, arg, re) => {
  let alive = true, M = null;
  if (!re) { T.popTail = T.resealed = null; T.prevV = null; PN.prevPopped.clear(); PN.prevV.clear(); }
  const root = () => el.querySelector('.app');
  const resealMsg = label => L(`Resealed. ${label} is back on the sheet.`, `Rescellée. ${label} revient sur la plaquette.`);

  function draw(intro) {
    M = todayModel();
    const sc = [...el.querySelectorAll('[data-scroll]')].map(s => s.scrollTop);
    el.innerHTML = todayHtml(M, intro);
    if (intro) T.shine = false;   // the foil shine sweeps once per visit to Today
    const r = root();
    if (!intro) [...r.querySelectorAll('[data-scroll]')].forEach((s, i) => { if (sc[i]) s.scrollTop = sc[i]; });
    r.addEventListener('click', onClick);
    // progress bar: slide from its previous value
    const pf = r.querySelector('[data-prog]');
    if (pf) {
      const v = pf.style.getPropertyValue('--v');
      if (!intro && T.prevV !== null && T.prevV !== v && !rm()) {
        pf.style.transition = 'none'; pf.style.setProperty('--v', T.prevV); void pf.offsetWidth;
        pf.style.transition = ''; nextFrame(() => pf.style.setProperty('--v', v));
      }
      T.prevV = v;
    } else T.prevV = null;
    // Loose ones bar meters slide from their previous value
    r.querySelectorAll('[data-meter]').forEach(mt => {
      const id = mt.dataset.meter, v = mt.style.getPropertyValue('--v'), was = PN.prevV.get(id);
      if (!intro && was !== undefined && was !== v && !rm()) {
        const fill = mt.querySelector('.bmeter__fill');
        fill.style.transition = 'none'; mt.style.setProperty('--v', was); void fill.offsetWidth;
        fill.style.transition = ''; nextFrame(() => mt.style.setProperty('--v', v));
      }
    });
    PN.prevV = new Map([...r.querySelectorAll('[data-meter]')].map(mt => [mt.dataset.meter, mt.style.getPropertyValue('--v')]));
    PN.fresh = null; T.popTail = T.resealed = null;
    T.sig = sigOf(M);
    if (WHOA.open) { r.inert = true; r.dataset.whoaInert = ''; }
    // M11 foil confetti, once per day
    const today = core.ymd(M.now);
    if (M.allDone && ui.confetti !== today) {
      ui.confetti = today; saveUi();
      setTimeout(() => confetti(r.querySelector('.sheet')), intro ? 350 : 0);
      say(L(`All ${plural(M.C, 'dose')} popped. Sheet cleared!`, `Tout est pris : ${pluralFr(M.C, 'prise')}. Plaquette vidée !`));
    }
  }

  // Before logging any dose of a med with limits: 'go', 'anyway' (Log it anyway) or false (Not now).
  async function gate(med, opener, skipKey) {
    if (!limited(med)) return 'go';
    const c = core.checkTake(med.id, { skipKey });
    if (c.ok) return 'go';
    const v = await whoa({ items: [{ med, c }], inertEl: root(), opener });
    if (v === 'secondary') return 'anyway';
    toast(nothingText(c));
    return false;
  }
  const anywayToast = () => toast(L(`Logged at ${core.hm(new Date())}, over your limit.`, `Noté à ${core.hm(new Date())}, au-dessus de ta limite.`));

  // M5-M7: squash, tear, pill jump, then commit
  async function take(key, opener) {
    if (!root() || T.busy || WHOA.open) return;
    const d0 = M.doses.find(x => x.key === key); if (!d0) return;
    const g = await gate(d0.med, opener, key); if (!g) return;
    const d = d0, label = `${d.med.name} ${d.time}`;
    const done = () => {
      say(L(`${label} popped.`, `${label} : pop !`));
      core.answer(key, 'taken');
      if (g === 'anyway') anywayToast(); else toast(L(`Popped: ${label}.`, `Pop ! ${label}, c’est pris.`), () => reseal(key, label));
    };
    const r = alive ? root() : null, cell = r?.querySelector('.cell' + sel(key));
    if (rm() || !cell || T.busy) return done();
    T.busy = true;
    navigator.vibrate?.(14);
    const bub = cell.querySelector('.bub');
    bub.innerHTML = holeSvg() + jumpSvg(d.med.color, d.med.form);
    cell.classList.remove('is-next', 'is-dim'); cell.classList.add('just-popped');
    burstFlecks(bub);
    await wait(500);
    T.busy = false; T.popTail = key;
    done();
  }
  function reseal(key, label) {
    if (core.S.log[key]?.s !== 'taken' && core.S.log[key]?.s !== 'skipped') return;
    T.resealed = key;
    core.undo(key);
    say(resealMsg(label));
  }

  function skipDose(key) {
    if (T.busy || WHOA.open) return;
    const d = M.doses.find(x => x.key === key); if (!d) return;
    const label = `${d.med.name} ${d.time}`;
    core.answer(key, 'skipped');
    say(L(`${label} skipped.`, `${label} passée.`));
    toast(L(`Skipped: ${label}. No judgement here.`, `Passée : ${label}. Ici, on ne juge pas.`), () => reseal(key, label));
  }
  function addToCalendar() {
    if (core.exportIcs()) {
      const msg = L('Open the file and add it to a calendar named Pillbell. Steps in Settings.', 'Ouvre le fichier et ajoute-le à un calendrier nommé Pillbell. Les étapes sont dans Réglages.');
      toast(msg, null, 8000); say(msg);
    } else toast(L('Nothing to add yet. Add a med with set times first.', 'Rien à ajouter pour l’instant. Ajoute d’abord un médicament à heures fixes.'));
  }

  async function takePrn(id, btn) {
    if (T.busy || WHOA.open) return;
    const m = core.medById(id); if (!m) return;
    const g = await gate(m, btn); if (!g) return;
    PN.fresh = id; PN.open.add(id);
    core.takeExtra(id);   // saves, main.js re-renders Today
    const c = core.checkTake(id), t = core.hm(new Date());
    const n = core.intakes(id).filter(x => Date.now() - x.t < 864e5).length;
    const lim = m.amount && m.maxDay;
    const tally = lim ? `${num(c.used)} ${L('of', 'sur')} ${amt(m.maxDay, m.unit)}` : pl(n, ['dose'], ['prise']);
    if (g === 'anyway') anywayToast();
    else toast(L(`${m.name} logged at ${t}. ${tally} in the last 24 h.`, `${m.name} noté à ${t}. ${tally} ces dernières 24 h.`));
    const tallyLong = lim ? `${num(c.used)} ${L('of', 'sur')} ${num(m.maxDay)} ${unitLong(m.unit)}` : pl(n, ['dose'], ['prise']);
    say(L(`${m.name} logged at ${t}. ${tallyLong} in the last 24 hours.`, `${m.name} noté à ${t}. ${tallyLong} ces dernières 24 heures.`));
  }
  function undoPrn(t) {
    if (T.busy) return;
    const li = t.closest('li'), id = t.dataset.id, ts = Number(t.dataset.t), key = t.dataset.key;
    const lab = li?.querySelector('.log-row__t')?.textContent || core.hm(new Date(ts));
    const done = () => {
      T.busy = false;
      PN.prevPopped.delete(id);
      if (key) core.undo(key); else core.undoExtra(id, ts);
      toast(L(`Undone. ${lab} is off the tally.`, `Annulé. ${lab} ne compte plus.`));
      el.querySelector(`[data-fid="prn-${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    };
    if (rm() || !li) return done();
    T.busy = true;
    const h = li.offsetHeight;
    li.style.overflow = 'hidden';
    li.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', minHeight: '0px', opacity: 0, borderWidth: '0px', transform: 'scale(.92)' }],
      { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(done, done);
  }

  function onClick(e) {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'calhow') SET.calOpen = true;   // the link goes on to Settings, steps open
    else if (act === 'ics') addToCalendar();
    else if (act === 'skip') { if (M.target) skipDose(M.target.key); }
    else if (act === 'pop') {
      if (M.target) take(M.target.key, t);
      else replay(t, 'nope');
    } else if (act === 'cell') {
      const d = M.doses.find(x => x.key === t.dataset.key); if (!d || T.busy) return;
      if (d.st === 'taken' || d.st === 'skipped') {
        const label = `${d.med.name} ${d.time}`;
        reseal(d.key, label);
        toast(resealMsg(label));
      } else take(d.key, t);
    } else if (act === 'prn') takePrn(t.dataset.id, t);
    else if (act === 'prnundo') undoPrn(t);
    else if (act === 'prnlog') {
      const id = t.dataset.id, open = t.getAttribute('aria-expanded') !== 'true';
      if (open) PN.open.add(id); else PN.open.delete(id);
      t.setAttribute('aria-expanded', String(open));
      const list = document.getElementById(t.getAttribute('aria-controls')); if (list) list.hidden = !open;
    } else if (act === 'prnall') {
      const id = t.dataset.id; PN.all.add(id); draw(false);
      root()?.querySelector(`[data-prn="${CSS.escape(id)}"] .lo__log li:nth-child(4) .chip`)?.focus({ preventScroll: true });
    }
  }
  if (!re) T.shine = true;
  draw(!re);
  return {
    tick() {
      if (!alive || T.busy || WHOA.open) return;
      const m = todayModel();
      if (sigOf(m) !== T.sig) { draw(false); return; }
      M = m;
      const c = el.querySelector('[data-countdown]');
      if (c && M.target && M.target.show === 'upcoming') {
        const note = M.target.med.note ? cap(M.target.med.note) : '';
        c.textContent = [note, inText(M.target.due - M.now)].filter(Boolean).join(' · ');
      }
    },
    destroy() { alive = false; }
  };
});

// =====================================================================
// P02 ADD / EDIT
// =====================================================================
const FORM = { key: '', F: null, returnTo: '#/today', confirmDel: false, chkOk: null, undo: null, autoLims: false, apFresh: null };
const segHtml = (name, label, opts, cur) => {
  const i = Math.max(0, opts.findIndex(o => o[0] === cur));
  return `<div class="seg" role="group" aria-label="${label}" data-seg="${name}" style="--n:${opts.length};--i:${i}"><span class="seg__thumb" aria-hidden="true"></span>${
    opts.map(o => `<button type="button" data-v="${E(o[0])}" data-fid="seg-${name}-${E(o[0])}" aria-pressed="${o[0] === cur}">${E(o[1])}</button>`).join('')}</div>`;
};
function setSeg(segEl, v) {
  const bs = [...segEl.querySelectorAll('button')], i = bs.findIndex(b => b.dataset.v === String(v));
  segEl.style.setProperty('--i', Math.max(0, i));
  bs.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));
}
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const fromMin = m => `${core.pad(Math.floor(m / 60))}:${core.pad(m % 60)}`;
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const END_HELP = on => on ? L('After the last day its bubbles stop printing and it moves to Finished.', 'Après le dernier jour, ses bulles ne s’impriment plus et il passe dans Terminés.')
  : L('Keeps printing until you nap or remove it.', 'Il continue de s’imprimer jusqu’à ce que tu le mettes en pause ou le retires.');
const NONE_SET = L('None set', 'Aucune');
const everyUnitText = F => F.every.unit === 'h' ? (F.every.n === 1 ? L('hour', 'heure') : L('hours', 'heures')) : 'min';
const everyUnitAria = F => L(`Switch unit, now ${F.every.unit === 'h' ? 'hours' : 'minutes'}`, `Changer d’unité, actuellement en ${F.every.unit === 'h' ? 'heures' : 'minutes'}`);

function newForm(med) {
  if (med) {
    const F = { ...JSON.parse(JSON.stringify(med)), endOn: !!med.end };
    F.amt = med.amount ? num(med.amount) : '';
    F.unit = med.amount ? med.unit : '';
    F.max = med.maxDay ? num(med.maxDay) : '';
    // an old free-text dose core could not read: offer it once, pre-filled into Note
    F.legacy = !med.amount && med.dose ? med.dose : '';
    if (F.legacy && !F.note) F.note = F.legacy;
    F.limsOpen = core.hasLimits(med);
    F.apart = core.apartRules(med.id).map(r => ({ id: r.id, gap: r.gap }));
    F.apOpen = F.apart.length > 0; F.apPick = { id: '', gap: 0 };
    return F;
  }
  const used = new Set(core.S.meds.map(m => m.color));
  return { name: '', amt: '', unit: '', max: '', minGap: 0, legacy: '', limsOpen: false, apart: [], apOpen: false, apPick: { id: '', gap: 0 }, note: '', form: 'Tablet', color: core.COLORS.find(c => !used.has(c)) || core.COLORS[0], mode: 'times', times: ['08:00'],
    every: { n: 4, unit: 'h' }, from: '08:00', until: '22:00', days: [0, 1, 2, 3, 4, 5, 6], end: '', endOn: false };
}
// Amount / max fields: '' is "not set" (0); a positive number with at most 2 decimals; a comma reads as a point. NaN = bad.
function parseAmt(s) {
  s = String(s ?? '').trim().replace(',', '.');
  if (!s) return 0;
  return /^(\d+(\.\d{1,2})?|\.\d{1,2})$/.test(s) && Number(s) > 0 ? Number(s) : NaN;
}
const amtOk = F => parseAmt(F.amt) > 0 && !!F.unit;
function formData(F) {
  const a = parseAmt(F.amt), ok = amtOk(F), mx = parseAmt(F.max);
  const keepLegacy = F.legacy && !F.note.includes(F.legacy) ? F.legacy : '';
  return {
    name: F.name.trim(), note: F.note.trim(), form: F.form, color: F.color, mode: F.mode,
    amount: ok ? a : 0, unit: ok ? F.unit : '', dose: ok ? '' : keepLegacy,
    maxDay: ok && mx > 0 ? mx : 0, minGap: F.minGap,
    times: [...F.times], every: { n: F.every.n, unit: F.every.unit }, from: F.from, until: F.until, days: [...F.days],
    end: F.endOn ? F.end : '',
    apart: F.apart.map(r => ({ ...r }))
  };
}
function limSum(F) {
  const d = formData(F);
  return limText({ maxDay: d.maxDay, unit: d.unit, minGap: d.minGap }) || NONE_SET;
}
const intervalTimes = F => toMin(F.until) > toMin(F.from) ? core.timesOf({ mode: 'every', every: F.every, from: F.from, until: F.until }) : [];
const planTimes = F => F.mode === 'times' ? [...F.times].sort() : F.mode === 'every' ? intervalTimes(F) : [];
function summaryText(F) {
  const sl = intervalTimes(F);
  if (!sl.length) return L('Until has to be later than From.', 'L’heure de fin doit être après l’heure de début.');
  const list = sl.length > 6 ? sl.slice(0, 4).join(', ') + ' ... ' + sl[sl.length - 1] : sl.join(', ');
  return L(`${plural(sl.length, 'bubble')} a day: ${list}`, `${pluralFr(sl.length, 'bulle')} par jour : ${list}`);
}
function shortGaps(times, gap) {
  const t = times.map(toMin).sort((a, b) => a - b), out = [];
  if (t.length < 2 || !gap) return out;
  t.forEach((a, i) => {
    const wrap = i === t.length - 1, b = wrap ? t[0] + 1440 : t[i + 1];
    if (b - a < gap) out.push({ a: fromMin(a), b: fromMin(b % 1440), apart: b - a, wrap });
  });
  return out;
}
function asEvery(sug) {
  if (sug.length < 2) return null;
  const m = sug.map(toMin), d = m[1] - m[0];
  if (!m.every((x, i) => !i || x - m[i - 1] === d)) return null;
  const every = d % 60 === 0 && d / 60 >= 1 && d / 60 <= 12 ? { n: d / 60, unit: 'h' } : d % 5 === 0 && d >= 5 && d <= 240 ? { n: d, unit: 'm' } : null;
  if (!every) return null;
  const G = { every, from: sug[0], until: sug[sug.length - 1] };
  return intervalTimes(G).join() === sug.join() ? G : null;
}
const nb = s => s.replace(/ /g, '&#160;');
function chkModel(F) {
  if (F.mode === 'asneeded') return null;
  const data = formData(F);
  if (!data.maxDay && !data.minGap && !F.apart.length) return null;
  const probs = core.planCheck(data);
  if (!probs.length) return null;
  const u = data.unit, lines = [];
  const mx = probs.find(p => p.type === 'max');
  const oneOver = mx && mx.amount > mx.max + 1e-9;
  if (oneOver) lines.push(L(`One dose is <b>${nb(E(amt(mx.amount, u)))}</b>, more than your <b>${nb(E(amt(mx.max, u)))}</b> max. Check the amount or the max.`,
    `Une prise fait <b>${nb(E(amt(mx.amount, u)))}</b>, plus que ton max de <b>${nb(E(amt(mx.max, u)))}</b>. Vérifie la quantité ou le max.`));
  else if (mx) lines.push(L(`${mx.count} doses &times; ${E(amt(mx.amount, u))} = <b>${nb(E(amt(mx.total, u)))}</b>, over your <b>${nb(E(amt(mx.max, u)))}</b> max.`,
    `${mx.count} prises &times; ${E(amt(mx.amount, u))} = <b>${nb(E(amt(mx.total, u)))}</b>, au-dessus de ton max de <b>${nb(E(amt(mx.max, u)))}</b>.`));
  const gaps = probs.some(p => p.type === 'gap') ? shortGaps(planTimes(F), data.minGap) : [];
  const shownGaps = gaps.slice(0, 3 - lines.length);
  const yourGap = L(` Your gap is <b>${nb(core.gapText(data.minGap))}</b>.`, ` Ton écart minimum est de <b>${nb(core.gapText(data.minGap))}</b>.`);
  shownGaps.forEach(g => lines.push((g.wrap
    ? L(`<b>${g.a}</b> tonight and <b>${g.b}</b> tomorrow are only <b>${nb(durText(g.apart))}</b> apart.`, `<b>${g.a}</b> ce soir et <b>${g.b}</b> demain n’ont que <b>${nb(durText(g.apart))}</b> d’écart.`)
    : L(`<b>${g.a}</b> and <b>${g.b}</b> are only <b>${nb(durText(g.apart))}</b> apart.`, `<b>${g.a}</b> et <b>${g.b}</b> n’ont que <b>${nb(durText(g.apart))}</b> d’écart.`)) + yourGap));
  const rest = gaps.length - shownGaps.length;
  if (rest) lines.push(L(`+${rest} more ${rest === 1 ? 'gap' : 'gaps'} too short`, rest === 1 ? `+${rest} autre écart trop court` : `+${rest} autres écarts trop courts`));
  probs.filter(p => p.type === 'apart').forEach(p => lines.push(p.apart
    ? L(`<b>${p.a}</b> is only <b>${nb(durText(p.apart))}</b> from ${E(p.other)} at <b>${p.b}</b>. Keep them <b>${nb(core.gapText(p.gap))}</b> apart.`,
      `<b>${p.a}</b> n’est qu’à <b>${nb(durText(p.apart))}</b> de ${E(p.other)} à <b>${p.b}</b>. Garde <b>${nb(core.gapText(p.gap))}</b> d’écart entre les deux.`)
    : L(`<b>${p.a}</b> is at the same time as ${E(p.other)}. Keep them <b>${nb(core.gapText(p.gap))}</b> apart.`,
      `<b>${p.a}</b> tombe en même temps que ${E(p.other)}. Garde <b>${nb(core.gapText(p.gap))}</b> d’écart entre les deux.`)));
  let sug = null;
  if (!oneOver) {
    const s = F.mode === 'every' && toMin(F.until) > toMin(F.from) ? core.suggestTimes(data, F.from, F.until) : core.suggestTimes(data);
    if (s.length && !core.planCheck({ ...data, mode: 'times', times: s }).length) sug = s;
  }
  return { lines, sug };
}
const chipsHtml = (times, fresh, stagger) => times.map((t, i) => `<button type="button" class="chip sq${t === fresh || stagger ? ' is-new' : ''}" data-act="rmtime" data-t="${t}" data-fid="time-${t}" aria-label="${L(`Remove ${t}`, `Retirer ${t}`)}"${stagger ? ` style="animation-delay:${i * 60}ms"` : ''}>${t}${I.xPop}</button>`).join('');
const previewTile = F => `<svg class="ptile" data-ptile viewBox="0 0 84 62" aria-hidden="true"><rect x="0" y="0" width="84" height="62" rx="14" fill="#C3C9D2"/><ellipse cx="42" cy="31" rx="36" ry="25" fill="rgba(255,255,255,.6)" stroke="#8E96A6" stroke-width="1.5"/>${pillPaths(F.color, F.form)}<ellipse cx="30" cy="18" rx="10" ry="4" fill="#fff" opacity=".85"/></svg>`;
const NUM_ERR = L('Numbers only, like 400 or 2.5.', 'Des chiffres seulement, comme 400 ou 2,5.');

function limsHtml(F) {
  return `<section class="lims" data-lims>
    <button type="button" class="lims__hd sq" aria-expanded="${F.limsOpen}" aria-controls="lims-body" data-act="lims" data-fid="lims">${I.shield}
      <span class="lims__t">${L('Safety limits', 'Limites de sécurité')}<small data-limsum>${NONE_SET}</small><small data-limsum2 hidden>${L('As-needed meds are where limits earn their keep.', 'C’est sur les médicaments au besoin que les limites servent le plus.')}</small></span>
      <svg class="lims__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    </button>
    <div class="lims__body" id="lims-body"${F.limsOpen ? '' : ' hidden'}>
      <p class="help">${L('Copy these from the leaflet or from your doctor. Pillbell never suggests a number.', 'Recopie-les depuis la notice ou d’après ton médecin. Pillbell ne suggère jamais de chiffre.')}</p>
      <label class="label" for="f-max">${L('Max per day', 'Max par jour')}</label>
      <div class="lims__max">
        <input id="f-max" class="input" type="text" inputmode="decimal" autocomplete="off" value="${E(F.max)}" data-fid="f-max" aria-describedby="lims-unit h-max e-max e-maxlow">
        <span class="lims__unit" id="lims-unit" data-limunit></span>
      </div>
      <p class="help" id="h-max">${L('Counted over any 24 hours, not just since midnight.', 'Compté sur 24 heures glissantes, pas seulement depuis minuit.')}</p>
      <p class="err" id="e-max" hidden>${NUM_ERR}</p>
      <p class="err" id="e-maxlow" hidden>${L("That's less than one dose. Double-check the leaflet.", 'C’est moins qu’une prise. Vérifie bien la notice.')}</p>
      <fieldset class="lims__gap">
        <legend class="label">${L('Min time between doses', 'Écart minimum entre les prises')}</legend>
        <div class="chips gapchips">${core.GAPS.map(g => `<label class="chip"><input class="sr-only" type="radio" name="gap" value="${g}" data-fid="gap-${g}"${F.minGap === g ? ' checked' : ''}>${g ? core.gapText(g) : L('None', 'Aucun')}</label>`).join('')}</div>
      </fieldset>
    </div>
  </section>`;
}

// ---------- Keep apart from (rules work both ways; core mirrors them) ----------
const AP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="8.5" width="7.5" height="7" rx="3.5"/><rect x="15" y="8.5" width="7.5" height="7" rx="3.5"/><path d="M11 12h2" stroke-dasharray="1 1.6" stroke-linecap="round"/></svg>';
const apName = r => core.medById(r.id)?.name || L('another med', 'un autre médicament');
const apSum = F => F.apart.length ? F.apart.map(r => apartWord({ gap: r.gap, name: apName(r) })).join(', ') : NONE_SET;
function apInnerHtml(F, id) {
  const others = core.S.meds.filter(m => m.id !== id);
  const free = others.filter(m => !F.apart.some(r => r.id === m.id));
  const rules = F.apart.length ? `<ul class="ap__rules" aria-label="${L('Kept apart', 'À espacer')}">${F.apart.map(r => {
    const o = core.medById(r.id), nm = apName(r);
    return `<li class="ap__rule${FORM.apFresh === r.id ? ' is-new' : ''}"><span class="ap__dot" style="background:${E(o?.color || '#C9D0E3')}" aria-hidden="true"></span>
      <span class="ap__txt"><b>${E(nm)}</b><span aria-hidden="true"> · </span><span class="sr-only">, </span>${E(core.gapText(r.gap))}</span>
      <button type="button" class="ap__rm sq" data-act="aprm" data-id="${E(r.id)}" data-fid="aprm-${E(r.id)}" aria-label="${E(L(`Stop keeping ${nm} apart`, `Ne plus espacer de ${nm}`))}">${I.xPop}</button></li>`;
  }).join('')}</ul>` : '';
  let add;
  if (!others.length) add = `<p class="slip">${L('Add the other medication first, then come back.', 'Ajoute d’abord l’autre médicament, puis reviens ici.')}</p>`;
  else if (!free.length) add = `<p class="help">${L('Every other med already has a gap here.', 'Tous les autres médicaments ont déjà un écart ici.')}</p>`;
  else {
    if (F.apPick.id && !free.some(m => m.id === F.apPick.id)) F.apPick.id = '';
    add = `<div class="ap__add">
      <label class="label" for="ap-med">${L('Medication', 'Médicament')}</label>
      <span class="select"><select id="ap-med" class="input" data-fid="ap-med" aria-describedby="e-ap"><option value="">${L('Pick one', 'Choisis-en un')}</option>${free.map(m =>
        `<option value="${E(m.id)}"${F.apPick.id === m.id ? ' selected' : ''}>${E(m.name)}${m.paused ? L(' (napping)', ' (en pause)') : ''}</option>`).join('')}</select></span>
      <fieldset class="lims__gap"><legend class="label">${L('Keep them apart by', 'Les espacer de')}</legend>
        <div class="chips gapchips">${core.APART_GAPS.map(g => `<label class="chip"><input class="sr-only" type="radio" name="apgap" value="${g}" data-fid="apgap-${g}"${F.apPick.gap === g ? ' checked' : ''}>${core.gapText(g)}</label>`).join('')}</div></fieldset>
      <button type="button" class="btn btn--sm btn--pop sq ap__go" data-act="apadd" data-fid="apadd">${L('Keep them apart', 'Les espacer')}</button>
      <p class="err" id="e-ap" hidden>${L('Pick a medication and a gap first.', 'Choisis d’abord un médicament et un écart.')}</p></div>`;
  }
  return rules + add;
}
function apartHtml(F, id) {
  return `<section class="lims ap" data-ap>
    <button type="button" class="lims__hd sq" aria-expanded="${F.apOpen}" aria-controls="ap-body" data-act="aptoggle" data-fid="aptoggle">${AP_ICON}
      <span class="lims__t">${L('Keep apart from', 'Espacer de')}<small data-apsum>${E(apSum(F))}</small></span>
      <svg class="lims__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    </button>
    <div class="lims__body" id="ap-body"${F.apOpen ? '' : ' hidden'}>
      <p class="help">${L('Some pairs need space, like a probiotic and an antibiotic. Copy the gap from the leaflet or your doctor. It works both ways.',
        'Certains duos ont besoin d’air, comme un probiotique et un antibiotique. Recopie l’écart depuis la notice ou d’après ton médecin. Ça marche dans les deux sens.')}</p>
      <div data-apinner>${apInnerHtml(F, id)}</div>
    </div>
  </section>`;
}

function formPage(el, id, re) {
  const key = id ? 'edit:' + id : 'add';
  const med = id ? core.medById(id) : null;
  if (!re || FORM.key !== key) {
    FORM.key = key; FORM.confirmDel = false; FORM.chkOk = null; FORM.undo = null; FORM.autoLims = false;
    FORM.returnTo = id ? (lastMain === 'today' ? '#/today' : '#/meds') : (lastMain === 'meds' ? '#/meds' : '#/today');
    FORM.F = newForm(med);
  }
  const F = FORM.F;
  if (id && !med) {
    el.innerHTML = `<div class="app sheetpg${re ? '' : ' enter'}"><header class="fhd"><a class="iconbtn sq" href="#/meds" aria-label="${L('Close', 'Fermer')}">${I.x}</a><div><p class="eyebrow">${L('EDIT STRIP', 'MODIFIER LA PLAQUETTE')}</p><h1 class="title">${L('Edit med', 'Modifier')}</h1></div></header>
      <div class="pg fpg"><p class="sub" style="margin-top:12px">${L("That med isn't on your sheet any more.", 'Ce médicament n’est plus sur ta plaquette.')}</p><p style="margin-top:16px"><a class="btn btn--pop" href="#/meds">${L('Back to My meds', 'Retour à Mes médicaments')}</a></p></div></div>`;
    return;
  }
  const today = core.ymd(new Date());
  const prn = F.mode === 'asneeded';
  const saveLabel = () => id ? L('Save changes', 'Enregistrer') : L('Add to my sheet', 'Ajouter à ma plaquette');
  el.innerHTML = `<div class="app sheetpg${re ? '' : ' enter'}">
  <header class="fhd"><a class="iconbtn sq" href="${FORM.returnTo}" aria-label="${L('Close without saving', 'Fermer sans enregistrer')}" data-fid="close">${I.x}</a>
    <div><p class="eyebrow">${id ? L('EDIT STRIP', 'MODIFIER LA PLAQUETTE') : L('PRINT A NEW STRIP', 'NOUVELLE PLAQUETTE')}</p><h1 class="title">${id ? L('Edit med', 'Modifier') : L('Add a med', 'Ajouter un médoc')}</h1></div></header>
  <form class="pg fpg" id="medform" novalidate data-scroll>
    <div class="frow1">${previewTile(F)}
      <div class="grow"><label class="label" for="f-name">${L('Name', 'Nom')}</label>
        <input id="f-name" class="input" name="name" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="${L('e.g. Amoxicillin', 'ex. Amoxicilline')}" value="${E(F.name)}" data-fid="f-name" aria-describedby="e-name"></div></div>
    <p class="err" id="e-name" hidden>${L('Give it a name first. Even a nickname works.', 'Donne-lui d’abord un nom. Même un surnom fera l’affaire.')}</p>
    <div class="two">
      <div><label class="label" for="f-amt">${L('Amount', 'Quantité')}</label>
        <input id="f-amt" class="input" name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="400" value="${E(F.amt)}" data-fid="f-amt" aria-describedby="h-amt e-amt"></div>
      <div><label class="label" for="f-unit">${L('Unit', 'Unité')}</label>
        <span class="select"><select id="f-unit" class="input" name="unit" data-fid="f-unit" aria-describedby="h-amt e-unit">
          <option value="">${L('None', 'Aucune')}</option>${core.UNITS.map(u => `<option value="${u}"${F.unit === u ? ' selected' : ''}>${E(core.unitLabel(u))}</option>`).join('')}
        </select></span></div>
    </div>
    <p class="help" id="h-amt">${L('Optional. Fill both to use Safety limits.', 'Facultatif. Remplis les deux pour utiliser les Limites de sécurité.')}</p>
    <p class="err" id="e-amt" hidden>${NUM_ERR}</p>
    <p class="err" id="e-unit" hidden>${L('Pick a unit for that amount.', 'Choisis une unité pour cette quantité.')}</p>
    ${F.legacy ? `<p class="warn">${L(`Your old dose said "${E(F.legacy)}". Put it into Amount and Unit, or keep it in the Note.`, `Ton ancienne dose disait «\u00A0${E(F.legacy)}\u00A0». Mets-la dans Quantité et Unité, ou garde-la dans la Note.`)}</p>` : ''}
    <label class="label" for="f-note">Note</label>
    <input id="f-note" class="input" name="note" maxlength="120" autocomplete="off" placeholder="${L('With food', 'Pendant le repas')}" value="${E(F.note)}" data-fid="f-note">
    <span class="label">${L('Form', 'Forme')}</span>
    ${segHtml('form', L('Form', 'Forme'), core.FORMS.map(f => [f, core.formLabel(f)]), F.form)}
    <span class="label">${L('Pill colour', 'Couleur')}</span>
    <div class="colours" role="group" aria-label="${L('Pill colour', 'Couleur')}">${core.COLORS.map(c => `<button type="button" class="colour sq" data-act="colour" data-c="${c}" data-fid="col-${c}" aria-label="${COLOUR_NAMES[c] || c}" aria-pressed="${c === F.color}"><span style="background:${c}"></span></button>`).join('')}</div>
    <span class="label">${L('Schedule', 'Horaires')}</span>
    ${segHtml('mode', L('Schedule', 'Horaires'), [['times', L('Set times', 'Heures fixes')], ['every', L('Every X', 'Toutes les X')], ['asneeded', L('As needed', 'Au besoin')]], F.mode)}
    <div data-wrap="times"${F.mode === 'times' ? '' : ' hidden'}>
      <div class="chips" data-chips>${chipsHtml(F.times)}<span class="addtime"><button type="button" class="chip is-on sq" data-act="addtime" data-fid="addtime">${L('+ Add time', '+ Ajouter une heure')}</button><input type="time" class="addtime__in" tabindex="-1" aria-hidden="true" data-addtime></span></div>
      <div class="addrow" data-addrow hidden><label class="sr-only" for="f-addtime">${L('New time', 'Nouvelle heure')}</label><input id="f-addtime" type="time" class="input" value="12:00"><button type="button" class="btn btn--sm btn--pop" data-act="addconfirm">${L('Add', 'Ajouter')}</button></div>
      <p class="err" id="e-times" hidden>${L('Add at least one time, or pick As needed.', 'Ajoute au moins une heure, ou choisis Au besoin.')}</p>
    </div>
    <div data-wrap="every"${F.mode === 'every' ? '' : ' hidden'}>
      <div class="stepper"><span class="stepper__lbl">${L('Every', 'Toutes les')}</span>
        <button type="button" class="rb sq" data-act="dec" aria-label="${L('Less often', 'Moins souvent')}" data-fid="dec">-</button>
        <span class="stepper__v" aria-live="polite" data-ev>${F.every.n}</span>
        <button type="button" class="rb sq" data-act="inc" aria-label="${L('More often', 'Plus souvent')}" data-fid="inc">+</button>
        <button type="button" class="chip sq" data-act="unit" data-fid="unit" data-unit aria-label="${everyUnitAria(F)}">${everyUnitText(F)}</button></div>
      <div class="two"><div><label class="label" for="f-from">${L('From', 'De')}</label><input id="f-from" class="input" type="time" value="${F.from}" data-fid="f-from"></div>
        <div><label class="label" for="f-until">${L('Until', 'Jusqu’à')}</label><input id="f-until" class="input" type="time" value="${F.until}" data-fid="f-until"></div></div>
      <p class="slip" aria-live="polite" data-summary>${E(summaryText(F))}</p>
    </div>
    <div data-wrap="prn"${prn ? '' : ' hidden'}>
      <p class="slip">${L('Not on the sheet, not in your calendar. It sits in Loose ones on Today, next to an "I took one" button.',
        'Ni sur la plaquette, ni dans ton calendrier. Il attend En vrac sur Aujourd’hui, à côté d’un bouton «\u00A0J’en ai pris un\u00A0».')}</p>
    </div>
    <div data-chkbox role="status" aria-live="polite"></div>
    ${limsHtml(F)}
    ${apartHtml(F, id)}
    <div data-wrap="days"${prn ? ' hidden' : ''}>
      <span class="label">${L('Repeat on', 'Jours')}</span>
      <div class="days" role="group" aria-label="${L('Repeat days', 'Jours de prise')}" data-days>${DAY_ORDER.map(d => `<button type="button" class="day sq" data-act="day" data-d="${d}" data-fid="day-${d}" aria-label="${DAY_FULL[d]}" aria-pressed="${F.days.includes(d)}">${DAY_LETTER[d]}</button>`).join('')}</div>
      <p class="err" id="e-days" hidden>${L('Pick at least one day.', 'Choisis au moins un jour.')}</p>
    </div>
    <span class="label">${L('Course ends', 'Fin du traitement')}</span>
    ${segHtml('ends', L('Course ends', 'Fin du traitement'), [['ongoing', L('Ongoing', 'En continu')], ['date', L('On a date', 'À une date')]], F.endOn ? 'date' : 'ongoing')}
    <div data-wrap="end"${F.endOn ? '' : ' hidden'}><label class="label" for="f-end">${L('Last day', 'Dernier jour')}</label><input id="f-end" class="input" type="date" min="${today}" value="${E(F.end)}" data-fid="f-end"><p class="err" id="e-end" hidden>${L('Pick the last day.', 'Choisis le dernier jour.')}</p></div>
    <p class="help" data-endhelp>${END_HELP(F.endOn)}</p>
    <p class="help calnote" data-wrap="calnote"${prn ? ' hidden' : ''}>${I.cal}<span>${ctx.push.isOn()
      ? L('Notifications do the ringing. They pick up your changes by themselves when you save.', 'Ce sont les notifications qui sonnent. Elles prennent tes changements en compte toutes seules quand tu enregistres.')
      : L(`Your phone's calendar does the ringing. After you save, Today hands you ${id ? 'a fresh' : 'the'} calendar file.`, `C’est le calendrier de ton téléphone qui sonne. Après l’enregistrement, Aujourd’hui te tend ${id ? 'un nouveau' : 'le'} fichier calendrier.`)}</span></p>
    ${id ? `<div class="delzone" data-del>${delHtml(F)}</div>` : ''}
  </form>
  <footer class="ffoot"><button type="submit" form="medform" class="btn btn--pop btn--block sq" data-save data-fid="save">${saveLabel()}</button></footer>
</div>`;
  const r = el.querySelector('.app'), form = r.querySelector('form');
  let session = null;   // the chip added by the current time-picker session
  let failing = false;  // the schedule check currently says no

  const $ = s => r.querySelector(s);
  const show = (s, on) => { const n = $(s); if (n) n.hidden = !on; };
  const redrawTile = () => { const old = $('[data-ptile]'); old.insertAdjacentHTML('afterend', previewTile(F)); old.remove(); replay($('[data-ptile]'), 'squash'); };
  const refreshEvery = () => {
    $('[data-ev]').textContent = F.every.n;
    const u = $('[data-unit]'); u.textContent = everyUnitText(F);
    u.setAttribute('aria-label', everyUnitAria(F));
    const bad = F.mode === 'every' && !intervalTimes(F).length, sum = $('[data-summary]');
    sum.textContent = summaryText(F); sum.classList.toggle('is-bad', bad);
    $('[data-save]').disabled = bad;
  };
  const renderChips = (fresh, stagger) => {
    const box = $('[data-chips]'), add = box.querySelector('.addtime');
    box.querySelectorAll('.chip[data-act="rmtime"]').forEach(c => c.remove());
    add.insertAdjacentHTML('beforebegin', chipsHtml(F.times, fresh, stagger));
  };
  const showMode = () => {
    const v = F.mode;
    setSeg($('[data-seg="mode"]'), v);
    show('[data-wrap="times"]', v === 'times'); show('[data-wrap="every"]', v === 'every'); show('[data-wrap="prn"]', v === 'asneeded');
    show('[data-wrap="days"]', v !== 'asneeded'); show('[data-wrap="calnote"]', v !== 'asneeded');
  };
  const setLimsOpen = open => {
    F.limsOpen = open;
    $('[data-act="lims"]').setAttribute('aria-expanded', String(open));
    show('#lims-body', open);
  };
  const refreshLims = () => {
    const ok = amtOk(F), mx = parseAmt(F.max), a = parseAmt(F.amt), sum = limSum(F);
    $('[data-limsum]').textContent = sum;
    show('[data-limsum2]', F.mode === 'asneeded' && sum === NONE_SET);
    const maxIn = $('#f-max');
    maxIn.disabled = !ok;
    $('[data-limunit]').textContent = ok ? L(`${unitWord(F.unit)} in 24 h`, `${unitWord(F.unit)} sur 24 h`) : L('Pick an amount and unit first', 'Choisis d’abord une quantité et une unité');
    show('#h-max', ok);
    if (!ok) { maxIn.classList.remove('is-bad'); show('#e-max', false); }
    show('#e-maxlow', ok && mx > 0 && a > 0 && mx < a - 1e-9);
    r.querySelectorAll('.gapchips input').forEach(i => { i.checked = Number(i.value) === F.minGap; });
  };
  const refreshFoot = () => {
    const btn = $('[data-save]'), note = $('#save-note');
    if (failing && !note) {
      btn.insertAdjacentHTML('beforebegin', `<p class="ffoot__note" id="save-note">${L('These times break your limits. You can still save.', 'Ces heures dépassent tes limites. Tu peux quand même enregistrer.')}</p>`);
      btn.setAttribute('aria-describedby', 'save-note');
    } else if (!failing && note) { note.remove(); btn.removeAttribute('aria-describedby'); }
    btn.textContent = failing ? L('Save anyway', 'Enregistrer quand même') : saveLabel();
  };
  const refreshChk = () => {
    const box = $('[data-chkbox]'), model = chkModel(F);
    failing = !!model;
    let html = '';
    if (FORM.chkOk && !model) {
      html = `<div class="chk chk--ok" data-chk><span class="tag tag--ok stamp">${L('SORTED', 'RÉGLÉ')}</span><p class="chk__t">${E(FORM.chkOk)}</p>
        <button type="button" class="chip sq" data-act="unfix" data-fid="unfix">${L('Put my times back', 'Remettre mes heures')}</button></div>`;
    } else if (model) {
      FORM.chkOk = null;
      html = `<div class="chk" data-chk><p class="eyebrow">${L('Schedule check', 'Vérif des horaires')}</p><p class="chk__t">${L('These times break your limits.', 'Ces heures dépassent tes limites.')}</p>
        <ul class="chk__facts">${model.lines.map(l => `<li>${l}</li>`).join('')}</ul>
        ${model.sug ? `<div class="chk__fix"><button type="button" class="btn sq" data-act="fixit" data-fid="fixit" aria-describedby="chk-sug">${L('Fix it for me', 'Arrange-moi ça')}</button>
          <span class="chk__sug" id="chk-sug">${L(`Makes it ${model.sug.join(', ')}`, `Ça donne ${model.sug.join(', ')}`)}</span></div>` : ''}</div>`;
    }
    if (box.dataset.html !== html) {
      const was = box.dataset.html;
      box.innerHTML = html; box.dataset.html = html;
      if (html && !was) box.firstElementChild.classList.add('rise');
    }
    refreshFoot();
  };
  const refreshAp = focusSel => {
    $('[data-apsum]').textContent = apSum(F);
    $('[data-apinner]').innerHTML = apInnerHtml(F, id);
    FORM.apFresh = null;
    if (focusSel) ($(focusSel) || $('[data-act="aptoggle"]'))?.focus({ preventScroll: true });
  };
  const setApOpen = open => {
    F.apOpen = open;
    $('[data-act="aptoggle"]').setAttribute('aria-expanded', String(open));
    show('#ap-body', open);
  };
  const refresh = () => { refreshEvery(); refreshLims(); refreshChk(); };
  const edited = () => { FORM.chkOk = null; FORM.undo = null; refresh(); };
  const addTime = t => {
    if (!/^\d\d:\d\d$/.test(t)) return;
    if (session === t) return;
    if (session) F.times = F.times.filter(x => x !== session);
    if (F.times.includes(t)) { session = null; renderChips(); toast(L(`${t} is already on the list`, `${t} est déjà dans la liste`)); return; }
    F.times = [...F.times, t].sort(); session = t;
    renderChips(t); show('#e-times', false); edited();
  };
  const insideLimits = L('All inside your limits.', 'Tout rentre dans tes limites.');
  const fixIt = () => {
    const model = chkModel(F); if (!model?.sug) return;
    const sug = model.sug;
    FORM.undo = { mode: F.mode, times: [...F.times], every: { ...F.every }, from: F.from, until: F.until };
    const ev = F.mode === 'every' ? asEvery(sug) : null;
    if (ev) {
      F.every = ev.every; F.from = ev.from; F.until = ev.until;
      $('#f-from').value = F.from; $('#f-until').value = F.until;
      FORM.chkOk = `${sug.join(', ')}. ${insideLimits}`;
    } else {
      const switched = F.mode !== 'times';
      F.mode = 'times'; F.times = [...sug];
      FORM.chkOk = `${switched ? L(`Switched to set times: ${sug.join(', ')}`, `Passé en heures fixes : ${sug.join(', ')}`) : sug.join(', ')}. ${insideLimits}`;
      renderChips(null, !rm());
    }
    showMode(); show('#e-times', false); refresh();
    $('[data-act="unfix"]')?.focus({ preventScroll: true });
  };
  const unfix = () => {
    const u = FORM.undo; if (!u) return;
    Object.assign(F, { mode: u.mode, times: u.times, every: u.every, from: u.from, until: u.until });
    $('#f-from').value = F.from; $('#f-until').value = F.until;
    FORM.chkOk = null; FORM.undo = null;
    renderChips(); showMode(); refresh();
    ($('[data-act="fixit"]') || $('[data-act="lims"]'))?.focus({ preventScroll: true });
  };
  const checkNum = (inp, errSel) => {
    const bad = !inp.disabled && Number.isNaN(parseAmt(inp.value));
    inp.classList.toggle('is-bad', bad); inp.setAttribute('aria-invalid', String(bad)); show(errSel, bad);
    return bad;
  };
  refresh();

  r.addEventListener('click', e => {
    const segB = e.target.closest('[data-seg] button');
    if (segB) {
      const seg = segB.closest('[data-seg]'), v = segB.dataset.v, name = seg.dataset.seg;
      setSeg(seg, v);
      if (name === 'form' && F.form !== v) { F.form = v; redrawTile(); }
      if (name === 'mode') {
        F.mode = v; showMode();
        if (v === 'asneeded' && !FORM.autoLims) { FORM.autoLims = true; setLimsOpen(true); }
        edited();
      }
      if (name === 'ends') { F.endOn = v === 'date'; show('[data-wrap="end"]', F.endOn); $('[data-endhelp]').textContent = END_HELP(F.endOn); }
      return;
    }
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'colour') {
      F.color = t.dataset.c;
      r.querySelectorAll('.colour').forEach(b => b.setAttribute('aria-pressed', String(b === t)));
      redrawTile();
    } else if (act === 'rmtime') {
      const v = t.dataset.t; session = null;
      const done = () => { F.times = F.times.filter(x => x !== v); renderChips(); edited(); $('[data-act="addtime"]')?.focus({ preventScroll: true }); };
      if (rm()) done(); else { t.classList.add('leaving'); setTimeout(done, 220); }
    } else if (act === 'addtime') {
      session = null;
      const inp = $('[data-addtime]');
      inp.value = '';
      let ok = false;
      if (typeof inp.showPicker === 'function') { try { inp.showPicker(); ok = true; } catch (err) { ok = false; } }
      if (!ok) { show('[data-addrow]', true); $('#f-addtime').focus(); }
    } else if (act === 'addconfirm') {
      session = null; addTime($('#f-addtime').value); show('[data-addrow]', false); $('[data-act="addtime"]')?.focus();
    } else if (act === 'dec' || act === 'inc') {
      const [lo, hi, st] = F.every.unit === 'h' ? [1, 12, 1] : [5, 240, 5];
      const n = F.every.n + (act === 'inc' ? st : -st);
      F.every.n = Math.min(hi, Math.max(lo, F.every.unit === 'm' ? Math.round(n / 5) * 5 || 5 : n));
      edited();
    } else if (act === 'unit') {
      F.every = F.every.unit === 'h' ? { n: 30, unit: 'm' } : { n: 2, unit: 'h' }; edited();
    } else if (act === 'day') {
      const d = Number(t.dataset.d);
      F.days = F.days.includes(d) ? F.days.filter(x => x !== d) : [...F.days, d].sort();
      t.setAttribute('aria-pressed', String(F.days.includes(d)));
      if (F.days.length) show('#e-days', false);
    } else if (act === 'lims') setLimsOpen(!F.limsOpen);
    else if (act === 'aptoggle') setApOpen(!F.apOpen);
    else if (act === 'apadd') {
      const p = F.apPick;
      if (!p.id || !core.APART_GAPS.includes(p.gap)) { show('#e-ap', true); replay(t, 'nope'); $(p.id ? '[name="apgap"]' : '#ap-med')?.focus(); return; }
      const nm = core.medById(p.id)?.name || '';
      F.apart = [...F.apart, { id: p.id, gap: p.gap }];
      FORM.apFresh = rm() ? null : p.id;
      F.apPick = { id: '', gap: 0 };
      refreshAp('#ap-med'); edited();
      const g = core.gapText(F.apart[F.apart.length - 1].gap);
      say(L(`Keeping ${nm} ${g} apart.`, `${nm} : ${g} d’écart.`));
    } else if (act === 'aprm') {
      const rid = t.dataset.id, i = F.apart.findIndex(r => r.id === rid); if (i < 0) return;
      const nm = apName(F.apart[i]);
      const done = () => {
        F.apart = F.apart.filter(r => r.id !== rid);
        const next = F.apart[Math.min(i, F.apart.length - 1)];
        refreshAp(next ? `[data-act="aprm"][data-id="${CSS.escape(next.id)}"]` : '#ap-med'); edited();
        say(L(`${nm} is off the keep-apart list.`, `${nm} n’est plus à espacer.`));
      };
      const li = t.closest('li');
      if (rm() || !li) done(); else { li.classList.add('leaving'); setTimeout(done, 220); }
    }
    else if (act === 'fixit') fixIt();
    else if (act === 'unfix') unfix();
    else if (act === 'askdel') { FORM.confirmDel = true; $('[data-del]').innerHTML = delHtml(F); $('[data-act="keep"]').focus(); }
    else if (act === 'keep') { FORM.confirmDel = false; $('[data-del]').innerHTML = delHtml(F); $('[data-act="askdel"]').focus(); }
    else if (act === 'dodel') {
      const name = med.name; FORM.key = ''; FORM.confirmDel = false;
      core.removeMed(id); toast(offSheet(name)); ctx.go('#/meds');
    }
  });
  r.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'f-name') { F.name = t.value; if (t.value.trim()) { t.classList.remove('is-bad'); t.removeAttribute('aria-invalid'); show('#e-name', false); } }
    else if (t.id === 'f-note') F.note = t.value;
    else if (t.id === 'f-amt') {
      F.amt = t.value;
      if (!Number.isNaN(parseAmt(t.value))) { t.classList.remove('is-bad'); t.removeAttribute('aria-invalid'); show('#e-amt', false); }
      if (!parseAmt(t.value) || F.unit) { $('#f-unit').classList.remove('is-bad'); show('#e-unit', false); }
      edited();
    } else if (t.id === 'f-unit') {
      F.unit = t.value;
      if (F.unit) { t.classList.remove('is-bad'); show('#e-unit', false); }
      edited();
    } else if (t.id === 'f-max') {
      F.max = t.value;
      if (!Number.isNaN(parseAmt(t.value))) { t.classList.remove('is-bad'); t.removeAttribute('aria-invalid'); show('#e-max', false); }
      edited();
    } else if (t.name === 'gap') { F.minGap = Number(t.value); edited(); }
    else if (t.name === 'apgap') { F.apPick.gap = Number(t.value); if (F.apPick.id) show('#e-ap', false); }
    else if (t.id === 'ap-med') { F.apPick.id = t.value; if (F.apPick.gap) show('#e-ap', false); }
    else if (t.id === 'f-from') { F.from = t.value; edited(); }
    else if (t.id === 'f-until') { F.until = t.value; edited(); }
    else if (t.id === 'f-end') { F.end = t.value; t.classList.remove('is-bad'); show('#e-end', false); }
  });
  r.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'f-unit' && F.unit !== t.value) { F.unit = t.value; edited(); }
    else if (t.name === 'gap' && F.minGap !== Number(t.value)) { F.minGap = Number(t.value); edited(); }
    else if (t.name === 'apgap') F.apPick.gap = Number(t.value);
    else if (t.id === 'ap-med') F.apPick.id = t.value;
  });
  r.addEventListener('focusout', e => {
    if (e.target.id === 'f-amt') checkNum(e.target, '#e-amt');
    else if (e.target.id === 'f-max') checkNum(e.target, '#e-max');
  });
  $('[data-addtime]').addEventListener('change', e => addTime(e.target.value));
  $('#f-addtime').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-act="addconfirm"]').click(); } });

  form.addEventListener('submit', e => {
    e.preventDefault();
    const bad = [];
    const mark = (inputSel, errSel, on) => {
      if (inputSel) { const n = $(inputSel); if (n) { n.classList.toggle('is-bad', on); if (on) n.setAttribute('aria-invalid', 'true'); else n.removeAttribute('aria-invalid'); } }
      show(errSel, on); if (on) bad.push(inputSel || errSel);
    };
    mark('#f-name', '#e-name', !F.name.trim());
    mark('#f-amt', '#e-amt', Number.isNaN(parseAmt(F.amt)));
    mark('#f-unit', '#e-unit', parseAmt(F.amt) > 0 && !F.unit);
    if (amtOk(F)) mark('#f-max', '#e-max', Number.isNaN(parseAmt(F.max)));
    if (F.mode === 'times') mark(null, '#e-times', !F.times.length);
    else if (F.mode === 'every' && !intervalTimes(F).length) bad.push('[data-summary]');
    if (F.mode !== 'asneeded') mark(null, '#e-days', !F.days.length);
    mark('#f-end', '#e-end', F.endOn && !/^\d{4}-\d\d-\d\d$/.test(F.end));
    if (bad.length) {
      replay($('[data-save]'), 'nope');
      if (bad.includes('#f-max') && !F.limsOpen) setLimsOpen(true);
      const first = $(bad[0]); first?.scrollIntoView({ block: 'center', behavior: rm() ? 'auto' : 'smooth' });
      if (first?.matches('input, select')) first.focus({ preventScroll: true });
      else if (bad[0] === '#e-times') $('[data-act="addtime"]')?.focus({ preventScroll: true });
      return;
    }
    const data = formData(F), stillFailing = !!chkModel(F);
    core.upsertMed(data, id || undefined);
    FORM.key = '';
    toast(stillFailing ? L('Saved. Your limits still say no to these times.', 'Enregistré. Tes limites disent toujours non à ces heures.')
      : id ? L('Changes saved.', 'Modifications enregistrées.') : L(`${data.name} is on your sheet.`, `${data.name} est sur ta plaquette.`));
    ctx.go(FORM.returnTo);
  });
}
const offSheet = name => L(`${name} is off your sheet.`, `${name} a quitté ta plaquette.`);
const KEEP_IT = L('Keep it', 'Le garder');
function delHtml(F) {
  if (!FORM.confirmDel) return `<button type="button" class="btn btn--danger-outline btn--block sq" data-act="askdel" data-fid="askdel">${L('Delete this medication', 'Supprimer ce médicament')}</button>`;
  const nm = E(F.name || L('this medication', 'ce médicament'));
  return `<div class="confirm" role="alert"><p>${L(`Delete ${nm} and its schedule? Its past doses leave Stats too.`, `Supprimer ${nm} et ses horaires ? Ses prises passées quittent aussi les Stats.`)}</p>
    <div class="btn-row"><button type="button" class="btn btn--cream sq" data-act="keep" data-fid="keep">${KEEP_IT}</button><button type="button" class="btn btn--danger sq" data-act="dodel" data-fid="dodel">${L('Delete', 'Supprimer')}</button></div></div>`;
}

// =====================================================================
// P04 MY MEDS
// =====================================================================
const MEDS = { confirm: null };
const pageMeds = page('meds', (el, arg, re) => {
  if (!re) MEDS.confirm = null;
  const meds = core.S.meds, today = core.ymd(new Date());
  const act = meds.filter(m => !core.isGraduated(m, today)), grad = meds.filter(m => core.isGraduated(m, today));
  const nap = act.filter(m => m.paused).length;
  const card = (m, i) => {
    const conf = MEDS.confirm === m.id, id = E(m.id);
    const tag = m.paused ? [L('NAPPING', 'EN PAUSE'), 'tag--nap'] : m.mode === 'asneeded' ? [L('AS NEEDED', 'AU BESOIN'), 'tag--lemon'] : [L('ACTIVE', 'ACTIF'), 'tag--ok'];
    const extra = m.paused ? L('Napping: no bubbles print until you wake it.', 'En pause : plus aucune bulle ne s’imprime jusqu’à ce que tu le réactives.')
      : [m.note, m.end ? L(`Last day ${fmtDate(m.end)}`, `Dernier jour : ${fmtDate(m.end)}`) : ''].filter(Boolean).join(' · ');
    return `<article class="mc${m.paused ? ' is-nap' : ''}${re ? '' : ' rise'}" data-med="${id}" aria-labelledby="med-${id}"${re ? '' : ` style="animation-delay:${Math.min(i, 10) * 60}ms"`}>
      <div class="mc__top"><div class="mtile">${tileSvg(m.color, m.form)}</div>
        <div class="mc__body"><div class="mc__name"><h2 id="med-${id}">${E(m.name)}</h2><span class="tag ${tag[1]}">${tag[0]}</span></div>
          <p class="ln ln--strong">${E([core.doseText(m), m.form ? core.formLabel(m.form) : ''].filter(Boolean).join(' · '))}</p>
          <p class="ln">${E(m.mode === 'asneeded' ? L('As needed', 'Au besoin') : `${core.scheduleText(m)} · ${core.daysText(m.days)}`)}</p>
          ${limited(m) ? `<p class="ln ln--lim">${I.shield}${E(limText(m))}</p>` : ''}
          ${extra ? `<p class="ln">${E(extra)}</p>` : ''}</div></div>
      ${conf ? `<div class="confirm" role="alert"><p>${L(`Say goodbye to ${E(m.name)}? Its bubbles stop printing, and its past doses leave Stats.`, `Dire au revoir à ${E(m.name)} ? Ses bulles ne s’impriment plus et ses prises passées quittent les Stats.`)}</p>
          <div class="btn-row"><button class="btn btn--cream sq" data-act="keep" data-id="${id}" data-fid="keep-${id}">${KEEP_IT}</button><button class="btn btn--danger sq" data-act="remove" data-id="${id}" data-fid="rm-${id}">${L('Remove', 'Retirer')}</button></div></div>`
        : `<div class="mc__acts"><a class="chip sq" href="#/edit/${encodeURIComponent(m.id)}" aria-label="${L(`Edit ${E(m.name)}`, `Modifier ${E(m.name)}`)}" data-fid="edit-${id}">${L('Edit', 'Modifier')}</a>
          <button class="chip sq" data-act="nap" data-id="${id}" data-fid="nap-${id}" aria-label="${m.paused ? L(`Wake up ${E(m.name)}`, `Réactiver ${E(m.name)}`) : L(`Nap ${E(m.name)}`, `Mettre en pause ${E(m.name)}`)}">${m.paused ? L('Wake up', 'Réactiver') : L('Nap', 'Pause')}</button>
          <button class="chip chip--warn push sq" data-act="ask" data-id="${id}" data-fid="ask-${id}" aria-label="${L(`Remove ${E(m.name)}`, `Retirer ${E(m.name)}`)}">${L('Remove', 'Retirer')}</button></div>`}
    </article>`;
  };
  const finCard = m => {
    const id = E(m.id), conf = MEDS.confirm === m.id;
    return `<div class="fin__wrap" data-med="${id}"><div class="fin">
      <svg width="48" height="36" viewBox="0 0 84 62" aria-hidden="true"><rect width="84" height="62" rx="12" fill="#C3C9D2"/><path d="M14 30L20 16L30 20L38 10L48 17L58 11L63 21L71 24L66 33L70 44L59 45L52 53L42 47L32 52L27 43L15 42Z" fill="#1C2541"/></svg>
      <div style="flex:1;min-width:0"><p class="fin__name">${E(m.name)}</p><p class="ln" style="margin:0!important">${E([core.doseText(m), L(`Finished ${fmtDate(m.end)}`, `Terminé le ${fmtDate(m.end)}`)].filter(Boolean).join(' · '))}</p></div>
      ${conf ? '' : `<button class="chip sq" data-act="ask" data-id="${id}" data-fid="ask-${id}" aria-label="${L(`Clear ${E(m.name)} from this list`, `Effacer ${E(m.name)} de cette liste`)}">${L('Clear', 'Effacer')}</button>`}</div>
      ${conf ? `<div class="confirm" role="alert" style="background:var(--navy-2)"><p>${L(`Clear ${E(m.name)}? Its past doses leave Stats too.`, `Effacer ${E(m.name)} ? Ses prises passées quittent aussi les Stats.`)}</p><div class="btn-row"><button class="btn btn--cream sq" data-act="keep" data-id="${id}" data-fid="keep-${id}">${KEEP_IT}</button><button class="btn btn--danger sq" data-act="remove" data-id="${id}" data-fid="rm-${id}">${L('Clear', 'Effacer')}</button></div></div>` : ''}</div>`;
  };
  const summary = !meds.length ? L('NOTHING HERE YET', 'RIEN ICI POUR L’INSTANT') : `${pl(act.length, ['STRIP', 'STRIPS'], ['PLAQUETTE', 'PLAQUETTES'])}${nap ? ` · ${nap} ${L('NAPPING', 'EN PAUSE')}` : ''}`;
  el.innerHTML = `<div class="app">
    <header class="hd hd--plain${re ? '' : ' enter'}"><p class="eyebrow">${summary}</p><h1 class="title">${L('My meds', 'Mes médicaments')}</h1></header>
    <div class="pg${re ? '' : ' enter'}" data-scroll><div class="mlist">
      ${act.length ? act.map(card).join('') : `<div class="emptyst"><svg width="150" height="96" viewBox="0 0 150 96" aria-hidden="true"><rect x="4" y="4" width="142" height="88" rx="18" fill="none" stroke="#8B95B8" stroke-width="2" stroke-dasharray="6 6"/><ellipse cx="45" cy="48" rx="26" ry="20" fill="none" stroke="#8B95B8" stroke-width="2" stroke-dasharray="5 5"/><ellipse cx="105" cy="48" rx="26" ry="20" fill="none" stroke="#8B95B8" stroke-width="2" stroke-dasharray="5 5"/></svg>
        <p class="emptyst__big">${L('No strips yet.', 'Pas encore de plaquette.')}</p><p class="emptyst__txt">${L('Every med you add gets its own strip of bubbles.', 'Chaque médicament ajouté reçoit sa propre plaquette de bulles.')}</p></div>`}
      <a class="addcard sq" href="#/add">${I.plus}${act.length ? L('Add a med', 'Ajouter un médicament') : L('Add your first med', 'Ajouter ton premier médicament')}</a>
      ${grad.length ? `<h2 class="eyebrow" style="margin:14px 2px 0">${L('FINISHED STRIPS', 'PLAQUETTES TERMINÉES')}</h2>${grad.map(finCard).join('')}<p class="ln" style="margin:0 2px!important">${L('They still count in Stats until you clear them.', 'Elles comptent dans les Stats jusqu’à ce que tu les effaces.')}</p>` : ''}
    </div></div>${nav('meds')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, m = core.medById(id); if (!m) return;
    const redraw = focusSel => { ctx.go('#/meds'); if (focusSel) el.querySelector(focusSel)?.focus(); };
    if (t.dataset.act === 'nap') {
      core.setPaused(id, !m.paused);
      toast(m.paused ? L(`${m.name} is napping. No bubbles print until you wake it.`, `${m.name} est en pause. Plus aucune bulle ne s’imprime jusqu’à ce que tu le réactives.`)
        : L(`${m.name} is awake and back on the sheet.`, `${m.name} est réactivé et revient sur la plaquette.`));
    } else if (t.dataset.act === 'ask') { MEDS.confirm = id; redraw(`[data-fid="keep-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'keep') { MEDS.confirm = null; redraw(`[data-fid="ask-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'remove') {
      MEDS.confirm = null;
      const cardEl = t.closest('[data-med]');
      const done = () => { core.removeMed(id); toast(offSheet(m.name)); };
      if (rm() || !cardEl) return done();
      const h = cardEl.offsetHeight;
      cardEl.style.overflow = 'hidden';
      cardEl.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px', transform: 'scale(.92)' }],
        { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(done, done);
    }
  });
});

// =====================================================================
// P05 STATS
// =====================================================================
const STATS = { wk: true };
function bestStreak(now = new Date()) {
  let best = 0, run = 0;
  for (let i = 119; i >= 0; i--) {
    const r = core.dayStats(core.addDays(now, -i), now);
    if (!r.total) continue;
    if (r.taken === r.total) { run++; best = Math.max(best, run); } else if (i > 0) run = 0;
  }
  return Math.max(best, core.streak(now));
}
function countUp(el, to, ms = 700) {
  if (rm()) { el.textContent = to + '%'; return; }
  const t0 = performance.now();
  const step = t => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e) + '%'; if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step);
  setTimeout(() => { el.textContent = to + '%'; }, ms + 250);
}
const pageStats = page('stats', (el, arg, re) => {
  function draw(anim, fromI) {
    const now = new Date(), wk = STATS.wk;
    // calendar weeks, Monday first; later days are "still to come"
    const sinceMon = (now.getDay() + 6) % 7, monday = core.addDays(now, -sinceMon);
    const day = (d, i) => ({ ...core.dayStats(d, now), sched: core.dosesFor(d).length, future: i > sinceMon, isToday: i === sinceMon });
    let bars, span;
    if (wk) {
      span = sinceMon + 1;
      bars = Array.from({ length: 7 }, (_, i) => { const d = core.addDays(monday, i), r = day(d, i);
        return { ...r, label: d.toLocaleDateString(locale(), { weekday: 'narrow' }).toUpperCase(), full: cap(d.toLocaleDateString(locale(), { weekday: 'long' })) }; });
    } else {
      span = 21 + sinceMon + 1;
      bars = [3, 2, 1, 0].map(w => {
        const start = core.addDays(monday, -7 * w), isThis = w === 0;
        const days = Array.from({ length: isThis ? sinceMon + 1 : 7 }, (_, i) => core.dayStats(core.addDays(start, i), now));
        const taken = days.reduce((a, r) => a + r.taken, 0), total = days.reduce((a, r) => a + r.total, 0);
        const sched = isThis ? total + (core.dosesFor(now).length - days[days.length - 1].total) : total;
        const label = isThis ? L('This wk', 'Cette sem.') : start.toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
        return { taken, total, sched, isToday: isThis, future: false, label, full: isThis ? L('This week so far', 'Cette semaine jusqu’ici') : L(`Week of ${label}`, `Semaine du ${label}`) };
      });
    }
    const counted = bars.filter(b => !b.future), taken = counted.reduce((a, b) => a + b.taken, 0), total = counted.reduce((a, b) => a + b.total, 0);
    const rate = total ? Math.round(taken / total * 100) : null;
    const st = core.streak(now), best = bestStreak(now);
    const per = core.perMed(span, now);
    const i = wk ? 0 : 1;
    el.innerHTML = `<div class="app">
      <header class="hd hd--plain${anim === 'intro' ? ' enter' : ''}"><p class="eyebrow">${L('HOW THE SHEETS WENT', 'LE BILAN DES PLAQUETTES')}</p><h1 class="title">Stats</h1></header>
      <div class="pg${anim === 'intro' ? ' enter' : ''}" data-scroll>
      <div class="seg" role="group" aria-label="${L('Period', 'Période')}" data-seg="period" style="--n:2;--i:${fromI ?? i}"><span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" data-v="wk" data-fid="pwk" aria-pressed="${wk}">${L('This week', 'Cette semaine')}</button><button type="button" data-v="mo" data-fid="pmo" aria-pressed="${!wk}">${L('Last 4 weeks', '4 dernières semaines')}</button></div>
      <div class="stat-cards">
        <div class="foil${anim ? ' rise' : ''}"><p class="stat-k">${L('POP RATE', 'TAUX DE POP')}</p>
          <p class="bignum${anim ? ' numpop' : ''}" data-rate>${rate === null ? '--' : (anim && !rm() ? '0%' : rate + '%')}</p>
          <p class="stat-cap">${total ? L(`${taken} of ${total} due doses popped`, `${taken} sur ${total} ${total <= 1 ? 'prise prévue' : 'prises prévues'}`) : L('No doses due yet.', 'Aucune prise prévue pour l’instant.')}</p></div>
        <div class="card${anim ? ' rise' : ''}" style="animation-delay:60ms"><p class="eyebrow">${L('STREAK', 'SÉRIE')}</p>
          <p class="bignum${anim ? ' numpop' : ''}">${st}<small> ${FR ? (st <= 1 ? 'jour' : 'jours') : (st === 1 ? 'day' : 'days')}</small></p>
          <p class="stat-cap stat-cap--mist">${L(`Best so far: ${best}`, `Record : ${best}`)}</p></div>
      </div>
      <section class="panel${anim ? ' rise grow-in' : ''}" style="animation-delay:120ms" aria-labelledby="bh">
        <h2 id="bh" class="eyebrow">${wk ? L('THIS WEEK, DAY BY DAY', 'CETTE SEMAINE, JOUR PAR JOUR') : L('LAST 4 WEEKS', '4 DERNIÈRES SEMAINES')}</h2>
        <div class="bars">${bars.map((b, j) => {
          const future = b.future || (b.isToday && b.total === 0 && b.sched > 0), none = !b.sched && !b.total;
          const v = b.total ? b.taken / b.total : 0, full = b.total && b.taken === b.total;
          const tip = `${b.full}: ${none ? L('no doses', 'aucune prise') : future ? L('still to come', 'à venir')
            : L(`${b.taken} of ${b.total} popped${b.isToday && wk ? ', today so far' : ''}`, `${b.taken} sur ${b.total} ${b.taken <= 1 ? 'prise' : 'prises'}${b.isToday && wk ? ', aujourd’hui jusqu’ici' : ''}`)}`;
          return `<div class="bar" role="img" aria-label="${E(FR ? tip.replace(': ', '\u00A0: ') : tip)}"><div class="trk${wk ? '' : ' trk--wide'}${future ? ' trk--future' : ''}${none && !future ? ' trk--none' : ''}">${v > 0 ? `<div class="fil ${full ? 'fil--full' : 'fil--part'}" style="--v:${v};animation-delay:${j * 70}ms"></div>` : ''}</div>
            <span class="bar__lbl${b.isToday ? ' is-today' : ''}" aria-hidden="true">${E(b.label)}</span><span class="bar__frac" aria-hidden="true">${none || future ? '-' : `${b.taken}/${b.total}`}</span></div>`;
        }).join('')}</div>
        <div class="legend" aria-hidden="true"><span><i style="background:var(--pop-fill)"></i>${L('All popped', 'Tout pris')}</span><span><i style="background:var(--peach)"></i>${L('Some missed', 'Quelques oublis')}</span><span><i style="border-style:dashed;border-color:var(--dash)"></i>${L('Still to come', 'À venir')}</span></div>
      </section>
      <section class="panel${anim ? ' rise grow-in' : ''}" style="animation-delay:180ms" aria-labelledby="mh"><h2 id="mh" class="eyebrow" style="margin:0!important">${L('BY MED', 'PAR MÉDICAMENT')}</h2>
        ${per.length ? per.map((p, j) => { const v = p.total ? p.taken / p.total : 0; return `<div class="mrow" role="img" aria-label="${E(L(`${p.med.name}: ${p.taken} of ${p.total} popped`, `${p.med.name} : ${p.taken} sur ${p.total} ${p.taken <= 1 ? 'prise' : 'prises'}`))}">
          <div class="mrow__top" aria-hidden="true"><b>${E(p.med.name)}</b><span>${p.taken} ${L('of', 'sur')} ${p.total}</span></div>
          <div class="htr" aria-hidden="true">${v > 0 ? `<div class="hfl ${v < 1 ? 'hfl--part' : 'hfl--full'}" style="--v:${v};animation-delay:${300 + j * 70}ms"></div>` : ''}</div></div>`; }).join('')
          : `<p class="help">${L('Nothing counted yet. Doses show up here once they are due.', 'Rien de compté pour l’instant. Les prises apparaissent ici une fois leur heure venue.')}</p>`}
        ${core.S.meds.some(m => m.mode === 'asneeded') ? `<p class="panel__note">${L("As-needed meds aren't scored. They have no sheet to keep.", 'Les médicaments au besoin ne sont pas notés. Ils n’ont pas de plaquette à tenir.')}</p>` : ''}
      </section>
      <p class="fine" style="margin-top:16px">${L('Counted on this phone only. Nobody else sees your score.', 'Compté sur ce téléphone, et nulle part ailleurs. Personne d’autre ne voit ton score.')}</p>
    </div>${nav('stats')}</div>`;
    const r = el.querySelector('.app');
    if (fromI !== undefined && fromI !== i) nextFrame(() => r.querySelector('[data-seg]')?.style.setProperty('--i', i));
    if (anim && rate !== null) countUp(r.querySelector('[data-rate]'), rate);
    r.querySelector('[data-seg]').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const w = b.dataset.v === 'wk'; if (w === STATS.wk) return;
      const prev = STATS.wk ? 0 : 1;
      STATS.wk = w; draw('switch', prev);
      el.querySelector(`[data-fid="p${b.dataset.v}"]`)?.focus({ preventScroll: true });
    });
  }
  draw(re ? null : 'intro');
});

// =====================================================================
// P06 SETTINGS + first-run WELCOME + THEME
// =====================================================================
const SET = { howOpen: false, calOpen: false, confirm: null, file: null };
const CAL_STATE = L({
  none: ['NOT ADDED', 'tag--white', 'Not added yet. One file, one tap, and every scheduled dose is in.', 'Add to calendar'],
  stale: ['NEEDS UPDATING', 'tag--lemon', 'Your meds changed since the last file. Delete the Pillbell calendar and add the new one.', 'Get the new file'],
  ok: ['UP TO DATE', 'tag--ok', 'Up to date. Changed a med? This card will say so.', 'Get the file again'],
  empty: ['', '', 'Nothing scheduled yet. Add a med with set times and it can go in.', '']
}, {
  none: ['PAS AJOUTÉ', 'tag--white', 'Pas encore ajouté. Un fichier, une touche, et toutes les prises prévues y sont.', 'Ajouter au calendrier'],
  stale: ['À METTRE À JOUR', 'tag--lemon', 'Tes médicaments ont changé depuis le dernier fichier. Supprime le calendrier Pillbell et ajoute le nouveau.', 'Récupérer le nouveau fichier'],
  ok: ['À JOUR', 'tag--ok', 'À jour. Un médicament change ? Cette carte te le dira.', 'Récupérer le fichier à nouveau'],
  empty: ['', '', 'Rien de prévu pour l’instant. Ajoute un médicament à heures fixes et il pourra y aller.', '']
});
// Notifications: web push from the Pillbell server, shown even when the phone is locked.
const PUSH_TAG = { on: [L('ON', 'ACTIVÉ'), 'tag--ok'], error: [L('CHECK', 'À VÉRIFIER'), 'tag--lemon'], denied: [L('BLOCKED', 'BLOQUÉ'), 'tag--miss'] };
function pushHtml() {
  const p = ctx.push.status(), on = p.state === 'on' || p.state === 'error', can = ['off', 'on', 'error', 'busy'].includes(p.state);
  const [tg, cls] = PUSH_TAG[p.state] || [];
  return `<div class="cd pushcard">
      <div class="rw"><span class="rw__ic" aria-hidden="true">${I.bell}</span><div class="rw__body">
        <div class="pushrow"><h3 id="push-h">Notifications${tg ? `<span class="tag ${cls}">${tg}</span>` : ''}</h3>
          ${can ? `<button type="button" class="switch" role="switch" aria-checked="${on}" aria-labelledby="push-h" data-act="push" data-fid="push"${p.state === 'busy' ? ' disabled' : ''}><span></span></button>` : ''}</div>
        <p class="strong" role="status">${E(p.line)}</p>
        ${on ? `<button type="button" class="chip sq pushtest" data-act="pushtest" data-fid="pushtest">${L('Send a test', 'Envoyer un test')}</button>` : ''}</div></div>
    </div>`;
}
// Settings, first cards: notifications, then the phone's calendar.
function calendarHtml() {
  const st = core.calendarState(), [tg, cls, line, btn] = CAL_STATE[st] || CAL_STATE.none;
  const alt = ctx.push.isOn(), showTag = tg && (!alt || st === 'ok' || st === 'stale');
  return `<h2 class="eyebrow sec">${L('REMINDERS', 'RAPPELS')}</h2>
    ${pushHtml()}
    <div class="cd calset">
      <div class="rw rw--wrap"><div class="rw__body"><h3>${alt ? L("Or use your phone's calendar", 'Ou le calendrier de ton téléphone') : L("Your phone's calendar", 'Le calendrier de ton téléphone')}${showTag ? `<span class="tag ${cls}">${tg}</span>` : ''}</h3>
        <p>${L('Each scheduled dose becomes a calendar event. It rings even when your phone is locked. Pillbell keeps track of what you took.',
          'Chaque prise prévue devient un événement du calendrier. Il sonne même quand ton téléphone est verrouillé. Pillbell garde la trace de ce que tu as pris.')}</p>
        <p class="strong" role="status">${E(line)}</p></div>
        ${btn ? `<button class="btn btn--sm ${st === 'ok' || alt ? 'btn--ghost' : 'btn--pop'} sq calset__go" data-act="ics" data-fid="ics">${btn}</button>` : ''}</div>
      <div class="rw cal"><div class="rw__body"><button class="cal__hd sq" data-act="cal" data-fid="cal" aria-expanded="${SET.calOpen}" aria-controls="cal-help"><span>${L('Keep it in its own calendar', 'Le garder dans son propre calendrier')}</span>${I.down}</button>
        <div class="cal__body" id="cal-help"${SET.calOpen ? '' : ' hidden'}>
          <p>${L('Every event is labelled Pillbell, so one search finds them all.', 'Chaque événement s’appelle Pillbell : une seule recherche les retrouve tous.')}</p>
          <ol class="steps">
            <li>${L('<b>iPhone:</b> In Calendar, tap Calendars, Add Calendar, name it Pillbell. Open the file, tap Add All and choose Pillbell. To remove everything, delete that calendar.',
              '<b>iPhone :</b> dans Calendrier, touche Calendriers, puis Ajouter un calendrier, et nomme-le Pillbell. Ouvre le fichier, touche Tout ajouter et choisis Pillbell. Pour tout retirer, supprime ce calendrier.')}</li>
            <li>${L("<b>Android:</b> On calendar.google.com: Settings, Add calendar, Create new calendar named Pillbell. Then Import &amp; export, pick the file and choose Pillbell. Set that calendar's default notification to 0 minutes so each dose alerts you. To remove everything, delete that calendar.",
              '<b>Android :</b> dans Google Agenda sur calendar.google.com : Paramètres, Ajouter un agenda, Créer un agenda nommé Pillbell. Puis Importer et exporter, choisis le fichier et l’agenda Pillbell. Règle la notification par défaut de cet agenda sur 0 minute pour que chaque prise te prévienne. Pour tout retirer, supprime cet agenda.')}</li>
          </ol>
          <p>${L('Changed your meds? Delete the Pillbell calendar and import the new file.', 'Tes médicaments ont changé ? Supprime le calendrier Pillbell et importe le nouveau fichier.')}</p>
        </div></div></div>
      <div class="rw"><div class="rw__body"><p>${L('As-needed meds are not in the calendar. Log them in Pillbell, in Loose ones on Today.', 'Les médicaments au besoin ne vont pas dans le calendrier. Note-les dans Pillbell, En vrac sur Aujourd’hui.')}</p></div></div>
    </div>`;
}
function installHtml(n) {
  const installed = ctx.standalone() || !!ui.installed;
  let body;
  if (ctx.standalone()) body = `<p>${L('Pillbell is on your home screen. Nice.', 'Pillbell est sur ton écran d’accueil. Top.')}</p>`;
  else {
    const steps = ctx.isIOS
      ? L('<li>In Safari, tap the Share button.</li><li>Choose "Add to Home Screen", then Add.</li><li>Open Pillbell from the new icon.</li>',
        '<li>Dans Safari, touche le bouton Partager.</li><li>Choisis «\u00A0Sur l’écran d’accueil\u00A0», puis Ajouter.</li><li>Ouvre Pillbell depuis la nouvelle icône.</li>')
      : L('<li><b>iPhone, Safari:</b> tap Share, then "Add to Home Screen".</li><li><b>Android, Chrome:</b> tap the menu, then "Install app".</li><li>Open Pillbell from the new icon.</li>',
        '<li><b>iPhone, Safari :</b> touche Partager, puis «\u00A0Sur l’écran d’accueil\u00A0».</li><li><b>Android, Chrome :</b> touche le menu, puis «\u00A0Installer l’application\u00A0».</li><li>Ouvre Pillbell depuis la nouvelle icône.</li>');
    body = `<p>${L('It opens full screen like any app, so your sheet is one tap away when a dose is due.', 'Elle s’ouvre en plein écran comme une vraie appli : ta plaquette est à une touche quand une prise tombe.')}</p>
      <div class="btn-row" style="flex-wrap:wrap">${ctx.canInstall() ? `<button class="chip is-on sq" data-act="install" data-fid="install">${L('Install Pillbell', 'Installer Pillbell')}</button>` : ''}
      <button class="chip sq" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}" aria-controls="how-steps">${SET.howOpen ? L('Hide the steps', 'Masquer les étapes') : installed ? L('Show the steps again', 'Revoir les étapes') : L('Show me how', 'Montre-moi comment')}</button></div>
      <div id="how-steps"${SET.howOpen ? '' : ' hidden'}><ol class="steps">${steps}</ol>${installed ? '' : `<div class="btn-row" style="flex-wrap:wrap"><button class="chip is-on sq" data-act="didit" data-fid="didit">${L("I've done it", 'C’est fait')}</button></div>`}</div>`;
  }
  return `<div class="rw"><div class="rw__body"><h3>${n ? n + '. ' : ''}${L('Put Pillbell on your home screen', 'Mets Pillbell sur ton écran d’accueil')}${installed ? `<span class="tag tag--ok">${L('DONE', 'FAIT')}</span>` : ''}</h3>${body}</div></div>`;
}
// Shared by Settings and Welcome. Returns true when it handled the action.
async function setupAction(act, t, redraw) {
  if (act === 'install') { await ctx.install(); redraw(); }
  else if (act === 'how') { SET.howOpen = !SET.howOpen; redraw('how'); }
  else if (act === 'didit') { ui.installed = true; saveUi(); SET.howOpen = false; redraw('how'); }
  else return false;
  return true;
}
const privacyHtml = () => `<div class="privacy">${I.lock}<p>${ctx.push.isOn()
  ? L('Your meds stay on this phone. No account, no tracking. For notifications, only your dose times go to the Pillbell server.', 'Tes médicaments restent sur ce téléphone. Pas de compte, pas de pistage. Pour les notifications, seules les heures de tes prises vont au serveur Pillbell.')
  : L('Everything stays on this phone. No account, no cloud, no tracking.', 'Tout reste sur ce téléphone. Pas de compte, pas de cloud, pas de pistage.')}</p></div>`;
// Language picker: chips like the theme's other choices; picking one saves and reloads.
function langHtml() {
  const cur = core.S.settings.lang || 'auto';
  return `<div class="cd langcard"><div class="rw"><div class="rw__body"><h3 id="lang-h">${L('Language', 'Langue')}</h3>
    <div class="chips" role="radiogroup" aria-labelledby="lang-h">${core.LANGS.map(([id, label]) =>
      `<button type="button" class="chip sq" role="radio" aria-checked="${id === cur}" data-act="lang" data-id="${E(id)}" data-fid="lang-${E(id)}">${E(label())}</button>`).join('')}</div></div></div></div>`;
}

const pageSettings = page('settings', (el, arg, re) => {
  let alive = true;
  if (!re) { SET.confirm = null; SET.file = null; }
  function draw(intro, focusFid) {
    if (!alive) return;
    const S = core.S.settings, theme = ctx.THEMES.find(t => t.id === S.theme) || ctx.THEMES[0];
    const sw = theme.swatch || [];
    const conf = SET.confirm;
    const sc = [...el.querySelectorAll('[data-scroll]')].map(s => s.scrollTop);
    el.innerHTML = `<div class="app">
      <header class="hd hd--plain${intro ? ' enter' : ''}"><p class="eyebrow">${L('MAKE IT YOURS', 'À TA SAUCE')}</p><h1 class="title">${L('Settings', 'Réglages')}</h1></header>
      <div class="pg${intro ? ' enter' : ''}" data-scroll style="padding-top:0">
      ${calendarHtml()}
      <h2 class="eyebrow sec">${L('HOME SCREEN', 'ÉCRAN D’ACCUEIL')}</h2>
      <div class="cd">${installHtml()}</div>
      <h2 class="eyebrow sec">${L('YOUR DATA', 'TES DONNÉES')}</h2>
      <div class="cd">
        <div class="rw rw--wrap"><div class="rw__body" style="flex-basis:100%"><h3>${L('Backup', 'Sauvegarde')}</h3><p>${L("A small file with your meds and history. Restoring replaces what's here, after a check.", 'Un petit fichier avec tes médicaments et ton historique. Restaurer remplace ce qu’il y a ici, après vérification.')}</p>
          ${conf === 'import' && SET.file ? `<div class="confirm" role="alert"><p>${L(`Replace ${plural(core.S.meds.length, 'med')} and all history on this phone with "${E(SET.file.name)}"? This can't be undone.`,
            `Remplacer ${pluralFr(core.S.meds.length, 'médicament')} et tout l’historique de ce téléphone par «\u00A0${E(SET.file.name)}\u00A0» ? Pas de retour en arrière possible.`)}</p>
            <div class="btn-row"><button class="btn btn--cream sq" data-act="cancel" data-fid="keepmine">${L('Keep mine', 'Garder les miens')}</button><button class="btn btn--danger sq" data-act="doimport" data-fid="doimport">${L('Replace', 'Remplacer')}</button></div></div>`
            : `<div class="btn-row" style="flex-wrap:wrap"><button class="chip sq" data-act="export" data-fid="export">${L('Save a backup', 'Faire une sauvegarde')}</button><button class="chip sq" data-act="import" data-fid="import">${L('Restore a backup', 'Restaurer une sauvegarde')}</button></div>`}
          <input type="file" accept="application/json,.json" data-file hidden></div></div>
        <div class="rw" style="display:block">${conf === 'wipe' ? `<div class="confirm" role="alert" style="margin:0;padding:0;background:none"><p>${L("Erase every med, dose and setting? This can't be undone. Save a backup first if you might want them back.",
            'Effacer tous les médicaments, prises et réglages ? Pas de retour en arrière possible. Fais d’abord une sauvegarde si tu risques d’en avoir besoin.')}</p>
            <div class="btn-row"><button class="btn btn--cream sq" data-act="cancel" data-fid="keepall">${L('Keep it all', 'Tout garder')}</button><button class="btn btn--danger sq" data-act="dowipe" data-fid="dowipe">${L('Erase', 'Effacer')}</button></div></div>`
          : `<button class="chip chip--warn sq" style="width:100%" data-act="wipe" data-fid="wipe">${L('Erase everything', 'Tout effacer')}</button>`}</div>
      </div>
      <h2 class="eyebrow sec">${L('LOOK', 'APPARENCE')}</h2>
      <a class="lookrow sq" href="#/themes" data-fid="themes"><span class="lookrow__sw" aria-hidden="true">${sw.slice(0, 4).map(c => `<i style="background:${E(c)}"></i>`).join('')}</span>
        <span style="flex:1;min-width:0"><b>${L(`Theme: ${E(theme.name)}`, `Thème : ${E(theme.name)}`)}</b><span class="sm">${L(`${ctx.THEMES.length} looks to pick from`, `${ctx.THEMES.length} thèmes au choix`)}</span></span>${I.chev}</a>
      ${langHtml()}
      ${privacyHtml()}
      <p class="fine">${L("Pillbell keeps track. It isn't medical advice. Follow your prescriber's instructions.", 'Pillbell garde le fil, mais Pillbell n’est pas un avis médical. Suis les consignes de ton médecin.')}</p>
    </div>${nav('settings')}</div>`;
    const r = el.querySelector('.app');
    if (!intro) [...r.querySelectorAll('[data-scroll]')].forEach((s, i) => { if (sc[i]) s.scrollTop = sc[i]; });
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.querySelector('[data-file]').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      SET.file = f; SET.confirm = 'import'; draw(false, 'keepmine');
    });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, t, f => draw(false, f))) return;
      if (act === 'lang') { if (t.dataset.id !== (core.S.settings.lang || 'auto')) ctx.setLang(t.dataset.id); }
      else if (act === 'push') toast(await (ctx.push.isOn() ? ctx.push.disable() : ctx.push.enable()));
      else if (act === 'pushtest') toast(await ctx.push.test());
      else if (act === 'cal') { SET.calOpen = !SET.calOpen; draw(false, 'cal'); }
      else if (act === 'ics') {
        SET.calOpen = true;   // the steps are the next thing to read
        if (core.exportIcs()) { const msg = L('Open the file and add it to a calendar named Pillbell. Steps below.', 'Ouvre le fichier et ajoute-le à un calendrier nommé Pillbell. Les étapes sont juste en dessous.'); toast(msg, null, 8000); say(msg); }
        else toast(L('Nothing to add yet. Add a med with set times first.', 'Rien à ajouter pour l’instant. Ajoute d’abord un médicament à heures fixes.'));
        draw(false, 'ics');
      }
      else if (act === 'export') { core.exportBackup(); toast(L('Backup saved to your downloads.', 'Sauvegarde enregistrée dans tes téléchargements.')); }
      else if (act === 'import') { const f = r.querySelector('[data-file]'); f.value = ''; f.click(); }
      else if (act === 'cancel') { const was = SET.confirm; SET.confirm = null; SET.file = null; draw(false, was === 'wipe' ? 'wipe' : 'import'); }
      else if (act === 'doimport') {
        const f = SET.file; SET.confirm = null; SET.file = null;
        try {
          await core.importBackup(f);
          core.setSetting('onboarded', true);
          toast(L(`Backup restored: ${plural(core.S.meds.length, 'med')}.`, `Sauvegarde restaurée : ${pluralFr(core.S.meds.length, 'médicament')}.`));
          if (core.S.settings.theme !== 'popsheet') ctx.setTheme(core.S.settings.theme);
        } catch (err) { toast(L("That file isn't a Pillbell backup.", 'Ce fichier n’est pas une sauvegarde Pillbell.')); draw(false, 'import'); }
      } else if (act === 'wipe') { SET.confirm = 'wipe'; draw(false, 'keepall'); }
      else if (act === 'dowipe') {
        SET.confirm = null; ui = {}; saveUi();
        core.wipe(); core.setSetting('theme', 'popsheet');
        toast(L('Everything erased. A fresh, empty sheet.', 'Tout est effacé. Une plaquette toute neuve.')); ctx.go('#/welcome');
      }
    });
  }
  draw(!re);
  return { destroy() { alive = false; } };
});

// First run, step 1: notifications when this phone can have them, the calendar file when it can't.
function welcomeRemindHtml() {
  const p = ctx.push.status();
  if (p.state === 'unsupported') return `<div class="rw"><span class="rw__ic" aria-hidden="true">${I.cal}</span><div class="rw__body"><h3>${L('1. Your calendar rings', '1. Ton calendrier sonne')}</h3>
          <p>${L("A web app can't ring while your phone is locked. Your calendar can. Add a med, then tap Add to calendar on Today, and every scheduled dose lands there.",
            'Une appli web ne peut pas sonner quand ton téléphone est verrouillé. Ton calendrier, si. Ajoute un médicament, puis touche Ajouter au calendrier sur Aujourd’hui : toutes les prises prévues y atterrissent.')}</p>
          <p>${L('Pillbell keeps the sheet: what you took, your limits, which meds to keep apart. As-needed meds stay out of the calendar; log those here.',
            'Pillbell tient la plaquette : ce que tu as pris, tes limites, les médicaments à espacer. Les médicaments au besoin restent hors du calendrier ; note-les ici.')}</p></div></div>`;
  const on = p.state === 'on', pitch = p.state === 'off' || p.state === 'busy' || p.state === 'error';
  return `<div class="rw"><span class="rw__ic" aria-hidden="true">${I.bell}</span><div class="rw__body"><h3>${L('1. Your sheet pings you', '1. Ta plaquette te fait signe')}${on ? `<span class="tag tag--ok">${L('ON', 'ACTIVÉ')}</span>` : ''}</h3>
          <p>${on ? L('Each dose pops up when it is due, even when your phone is locked. Log it right from the notification.', 'Chaque prise s’affiche à son heure, même téléphone verrouillé. Note-la directement depuis la notification.')
            : pitch ? L('Each dose pops up when it is due, even when your phone is locked. Only the times go to the Pillbell server.', 'Chaque prise s’affiche à son heure, même téléphone verrouillé. Seules les heures vont au serveur Pillbell.')
            : E(p.line)}</p>
          ${pitch ? `<button type="button" class="btn btn--sm btn--pop sq wpush" data-act="wpush" data-fid="wpush"${p.state === 'busy' ? ' disabled' : ''}>${L('Turn on notifications', 'Activer les notifications')}</button>` : ''}
          ${on ? '' : `<p class="calnote">${I.cal}<span>${L("Rather not? Your phone's calendar can ring instead: Add to calendar on Today.", 'Pas envie ? Le calendrier de ton téléphone peut sonner à la place : Ajouter au calendrier, sur Aujourd’hui.')}</span></p>`}</div></div>`;
}
const pageWelcome = page('welcome', (el, arg, re) => {
  let alive = true;
  function draw(intro, focusFid) {
    if (!alive) return;
    el.innerHTML = `<div class="app">
      <header class="hd hd--plain${intro ? ' enter' : ''}"><p class="eyebrow">${L('WELCOME TO PILLBELL', 'BIENVENUE DANS PILLBELL')}</p><h1 class="title">${L('Quick setup', 'Réglage express')}</h1>
        <p class="sub">${L('Two quick reads and your sheet is ready to pop.', 'Deux petites lectures et ta plaquette est prête à faire pop.')}</p></header>
      <div class="pg${intro ? ' enter' : ''}" data-scroll style="padding-top:0">
      <h2 class="eyebrow sec">${L('HOW IT WORKS', 'COMMENT ÇA MARCHE')}</h2>
      <div class="cd">
        ${welcomeRemindHtml()}
        ${installHtml(2)}
      </div>
      ${privacyHtml()}
      <p class="fine">${L("Pillbell keeps track. It isn't medical advice.", 'Pillbell garde le fil. Pillbell n’est pas un avis médical.')}</p>
    </div>
    <footer class="wfoot"><button class="btn btn--pop btn--block sq" data-act="first" data-fid="first">${L('Add your first med', 'Ajouter ton premier médicament')}</button>
      <button class="skip" data-act="skip" data-fid="skip">${L('Skip for now', 'Plus tard')}</button></footer></div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, t, f => draw(false, f))) return;
      if (act === 'wpush') { toast(await ctx.push.enable()); return; }
      if (act === 'first' || act === 'skip') { core.setSetting('onboarded', true); ctx.go(act === 'first' ? '#/add' : '#/today'); }
    });
  }
  draw(!re);
  return { destroy() { alive = false; } };
});

const pageThemes = page('themes', (el, arg, re) => {
  const cur = core.S.settings.theme;
  el.innerHTML = `<div class="app">
    <header class="backhd${re ? '' : ' enter'}"><a class="iconbtn sq" href="#/settings" aria-label="${L('Back to Settings', 'Retour aux Réglages')}" data-fid="back">${I.back}</a><div><p class="eyebrow">${L('SETTINGS', 'RÉGLAGES')}</p><h1 class="title">${L('Theme', 'Thème')}</h1></div></header>
    <div class="pg${re ? '' : ' enter'}" data-scroll>
    <p class="sub" style="margin:0 2px 14px">${L('Same doses, same sheet, different outfit. Switch any time.', 'Mêmes prises, même plaquette, autre tenue. Change quand tu veux.')}</p>
    <div class="tlist">${ctx.THEMES.map((t, i) => {
      const s = t.swatch || [], on = t.id === cur;
      return `<article class="tcard${on ? ' is-cur' : ''}${re ? '' : ' rise'}" style="animation-delay:${i * 60}ms"${on ? ' aria-current="true"' : ''}>
        <svg width="54" height="84" viewBox="0 0 54 84" aria-hidden="true"><rect x="1" y="1" width="52" height="82" rx="10" fill="${E(s[0] || '#fff')}" stroke="#45507A" stroke-width="1.5"/><rect x="8" y="10" width="26" height="5" rx="2.5" fill="${E(s[1] || '#000')}"/>
          <rect x="8" y="22" width="38" height="30" rx="6" fill="${E(s[3] || '#ccc')}"/><circle cx="20" cy="37" r="7" fill="${E(s[2] || '#f00')}"/><circle cx="36" cy="37" r="7" fill="${E(s[4] || '#0af')}"/>
          <rect x="8" y="60" width="38" height="5" rx="2.5" fill="${E(s[1] || '#000')}" opacity=".5"/><circle cx="27" cy="74" r="5" fill="${E(s[2] || '#f00')}"/></svg>
        <div class="tcard__body"><h2>${E(t.name)}</h2><p>${E(t.tagline || '')}</p></div>
        ${on ? `<span class="tag tag--ok">${L('IN USE', 'ACTIF')}</span>` : t.ready
          ? `<button class="chip sq" data-act="wear" data-id="${E(t.id)}" data-fid="wear-${E(t.id)}" aria-label="${L(`Use the ${E(t.name)} theme`, `Utiliser le thème ${E(t.name)}`)}">${L('Use this', 'Choisir')}</button>`
          : `<span class="tcard__soon">${L('Coming soon', 'Bientôt')}</span>`}
      </article>`;
    }).join('')}</div>
  </div></div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act="wear"]'); if (!t) return;
    ctx.setTheme(t.dataset.id);
    ctx.toast(L('New look on.', 'Nouvelle tenue enfilée.'));
  });
});

// ---------- leave animation (main.js awaits it before drawing the next page) ----------
function leave(el, from) {
  if (rm()) return Promise.resolve();
  const sheet = (from === 'add' || from === 'edit') && el.querySelector('.app.sheetpg');
  if (sheet) return sheet.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 260, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).finished.catch(() => {});
  const parts = [...el.querySelectorAll('.app > .pg, .app > .today-scroll, .app > .hd, .app > .hero, .app > .backhd')];
  if (!parts.length) return Promise.resolve();
  return Promise.all(parts.map(p => p.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished)).catch(() => {});
}

export default {
  id: 'popsheet',
  fonts: 'https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800&display=swap',
  pages: {
    today: pageToday,
    add: page('add', (el, arg, re) => formPage(el, null, re)),
    edit: page('edit', (el, arg, re) => formPage(el, arg, re)),
    meds: pageMeds,
    stats: pageStats,
    settings: pageSettings,
    themes: pageThemes,
    welcome: pageWelcome
  },
  leave
};
