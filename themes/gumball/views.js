// Gumball Rx: the first Pillbell theme. Every page draws into the element main.js hands over.
// Source of truth for look, copy and motion: the designer's DESIGN-SPEC.md and artboards G01-G06.

import { L as pickLang, locale, LANGS } from '../../js/i18n.js';

// L('English', 'Français'). French text gets no-break spaces where a line must not split:
// before : ; ! ? », after «, and between a number and what it counts ("6 h", "500 mg").
const nbsp = s => s.replace(/ ([:;!?»])/g, '\u00A0$1').replace(/« /g, '«\u00A0').replace(/(\d) (?=[^\s\d<])/g, '$1\u00A0');
const L = (en, fr) => { const v = pickLang(en, fr); return typeof v === 'string' && v === fr ? nbsp(v) : v; };

let core, ctx;
const bind = c => { ctx = c; core = c.core; };
const E = s => core.esc(s);
const rm = () => ctx.reduceMotion();
const MAIN = new Set(['today', 'meds', 'stats', 'settings', 'themes']);
const OPEN = new Set(['due', 'upcoming', 'missed']);
const COLOUR_NAMES = L({ '#FF9A52': 'Tangerine', '#FFD84A': 'Lemon', '#7CCBFF': 'Sky', '#B79CFF': 'Lilac', '#FF8FC7': 'Bubblegum', '#7FE0A8': 'Mint', '#FF6B6B': 'Cherry', '#FFFFFF': 'Vanilla' },
  { '#FF9A52': 'Mandarine', '#FFD84A': 'Citron', '#7CCBFF': 'Ciel', '#B79CFF': 'Lilas', '#FF8FC7': 'Barbe à papa', '#7FE0A8': 'Menthe', '#FF6B6B': 'Cerise', '#FFFFFF': 'Vanille' });
// Day names in the app's language (Sunday first), from Intl: 4 Jan 1970 was a Sunday.
const DAY_FULL = [0, 1, 2, 3, 4, 5, 6].map(i => new Intl.DateTimeFormat(locale(), { weekday: 'long' }).format(new Date(1970, 0, 4 + i)));
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const FR = pickLang(false, true);

// Small UI memory that is not app data (confetti shown today, home screen step done). Never leaves the phone.
const LS = 'pillbell.gumball.ui';
let ui = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const saveUi = () => { try { localStorage.setItem(LS, JSON.stringify(ui)); } catch (e) { /* private mode */ } };

// ---------- helpers ----------
function replay(el, cls) { if (!el || rm()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(s + 'T00:00').toLocaleDateString(locale(), o);
// French plural rule: singular for 0 and 1.
const plural = (n, w, p = w + 's') => `${n} ${n === 1 || (FR && n === 0) ? w : p}`;
// Run after the browser has painted the current frame (falls back to a timer when frames are throttled).
function nextFrame(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); }
const sel = k => `[data-key="${CSS.escape(k)}"]`;
function dayWord(date, now = new Date()) {
  const a = core.ymd(date), t = core.ymd(now), tm = core.ymd(core.addDays(now, 1));
  if (a === t) return L('today', 'aujourd’hui');
  if (a === tm) return L('tomorrow', 'demain');
  return date.toLocaleDateString(locale(), { weekday: 'long' });
}
let live = null;
function say(msg) {
  if (!live) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); document.body.append(live); }
  live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30);
}

// ---------- dose amounts, limits, the "Whoa there." sheet ----------
const COUNTABLE = ['tablet', 'capsule', 'drop', 'puff'];
const num = n => String(Math.round(n * 1000) / 1000);
const unitWord = u => FR ? core.unitLabel(u, 2) : COUNTABLE.includes(u) ? u + 's' : u;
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
// "14:10", "14:10 tomorrow" (for a time after now); "yesterday at 22:10" style handled by callers
function clockAt(t, now = Date.now()) {
  const d = new Date(t), day = core.ymd(d), today = core.ymd(new Date(now));
  return core.hm(d) + (day > today ? L(' tomorrow', ' demain') : '');
}
const isToday = t => core.ymd(new Date(t)) === core.ymd(new Date());
const hasMax = c => c.problems.some(p => p.type === 'max');
const nothingText = c => L(`Nothing logged. ${hasMax(c) ? 'Room again at' : 'Next one OK from'} ${clockAt(c.nextOk)}.`,
  `Rien d’enregistré. ${hasMax(c) ? 'De la place à nouveau à' : 'La prochaine possible dès'} ${clockAt(c.nextOk)}.`);
// Max per day, min gap, or a keep-apart rule with another medication (either side): checkTake has something to say.
const limited = m => core.hasLimits(m) || core.apartRules(m.id).length > 0;
const atText = t => `${isToday(t) ? L('at', 'à') : L('yesterday at', 'hier à')} <b>${core.hm(new Date(t))}</b>`;

function whoaFacts(c) {
  return c.problems.map(p => p.type === 'max'
    ? `<li><span class="whoa__k">MAX</span><span>${L(`That would make <b>${E(amt(p.after, c.unit))}</b> in 24 h. Your max is <b>${E(amt(p.max, c.unit))}</b>.`,
        `Ça ferait <b>${E(amt(p.after, c.unit))}</b> en 24 h. Ton max, c’est <b>${E(amt(p.max, c.unit))}</b>.`)}</span></li>`
    : p.type === 'gap'
    ? `<li><span class="whoa__k">${L('GAP', 'ÉCART')}</span><span>${L(`Last one was ${atText(p.last)}. Your gap is <b>${core.gapText(p.gap)}</b>, so next from <b>${clockAt(p.next)}</b>.`,
        `La dernière, c’était ${atText(p.last)}. Ton écart est de <b>${core.gapText(p.gap)}</b>, donc la prochaine dès <b>${clockAt(p.next)}</b>.`)}</span></li>`
    : p.type === 'apart'
    ? `<li><span class="whoa__k">${L('APART', 'ESPACER')}</span><span>${L(`You logged <b>${E(p.other)}</b> ${atText(p.last)}. Keep them <b>${core.gapText(p.gap)}</b> apart, so next from <b>${clockAt(p.next)}</b>.`,
        `Tu as pris <b>${E(p.other)}</b> ${atText(p.last)}. Garde <b>${core.gapText(p.gap)}</b> entre les deux, donc la prochaine dès <b>${clockAt(p.next)}</b>.`)}</span></li>`
    : '').join('');
}
const WHOA = { open: null };
// items: [{med, c}] (c = core.checkTake result). Resolves 'primary' | 'secondary' | 'dismiss'.
function whoa({ items, inertEl, opener, primary = L('Not now', 'Pas maintenant'), secondary = L('Log it anyway', 'L’enregistrer quand même') }) {
  WHOA.open?.cancel();
  return new Promise(done => {
    const html = `<div class="whoa" role="alertdialog" aria-modal="true" aria-labelledby="whoa-t" aria-describedby="whoa-facts">
      <div class="whoa__scrim" data-act="dismiss"></div>
      <div class="whoa__sheet">
        <div class="whoa__hd">
          <svg class="whoa__mc" width="76" height="88" viewBox="0 0 76 88" aria-hidden="true">
            <circle cx="38" cy="30" r="26" fill="#E9F6FF" stroke="#1D2340" stroke-width="3.5"/>
            <circle cx="29" cy="40" r="8" fill="#FF9EC4" stroke="#1D2340" stroke-width="2.5"/><circle cx="47" cy="40" r="8" fill="#7FDDB0" stroke="#1D2340" stroke-width="2.5"/>
            <path d="M14 58h48l-5 28H19z" fill="#E63B2E" stroke="#1D2340" stroke-width="3.5" stroke-linejoin="round"/>
            <rect x="10" y="54" width="56" height="8" rx="4" fill="#F2B84B" stroke="#1D2340" stroke-width="3"/>
            <rect x="29" y="70" width="18" height="13" rx="3" fill="#F2B84B" stroke="#1D2340" stroke-width="2.5"/>
            <path d="M32 70v-4a6 6 0 0 1 12 0v4" fill="none" stroke="#1D2340" stroke-width="2.5"/>
          </svg>
          <div><p class="whoa__eb">${L('Over your limit', 'Au-dessus de ta limite')}</p><h2 class="whoa__t" id="whoa-t">${L('Whoa there.', 'Holà, doucement.')}</h2>
            <p class="whoa__sub">${items.length > 1 ? L('The machine is holding these.', 'La machine les garde au chaud.') : L('The machine is holding this one.', 'La machine garde celle-ci au chaud.')}</p></div>
        </div>
        <div class="whoa__body">
          <div id="whoa-facts">${items.map(({ med, c }) => `<div class="whoa__grp"><p class="whoa__med"><span class="gumball gumball--dot" style="--c:${E(med.color)}" aria-hidden="true"></span>${E([med.name, core.doseText(med)].filter(Boolean).join(' '))}</p>
            <ul class="whoa__facts">${whoaFacts(c)}</ul></div>`).join('')}</div>
          <p class="whoa__fine">${L('These are the limits you set from the leaflet or your doctor. If your doctor told you otherwise, you can still log it.', 'Ce sont les limites que tu as notées d’après la notice ou ton médecin. Si ton médecin t’a dit autre chose, tu peux quand même l’enregistrer.')}</p>
          <div class="whoa__acts">
            <button type="button" class="btn btn--primary btn--block sq" data-act="primary" data-fid="whoano">${E(primary)}</button>
            <button type="button" class="btn btn--sm btn--ghost btn--block sq" data-act="secondary" data-fid="whoaok">${E(secondary)}</button>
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

// Meter state for an as-needed card. used/max/amount in the med's unit.
function meterState(used, max, amount) {
  const r = used / max, slots = amount ? max / amount : 0;
  const over = r > 1 + 1e-9, full = !over && Math.abs(r - 1) < 1e-9, near = !over && !full && r >= .8;
  return {
    over, full, near, v: Math.min(1, Math.round(r * 1e4) / 1e4),
    cls: used <= 0 ? 'is-empty' : over ? 'is-max is-over' : full ? 'is-max' : near ? 'is-near' : '',
    slots: Number.isInteger(Math.round(slots * 1e6) / 1e6) && slots >= 2 && slots <= 12 ? Math.round(slots) : 0
  };
}
// The little hop from the button into the meter (skipped under reduced motion).
async function flyToMeter(btn, meter, color) {
  if (rm()) return;
  const a = btn.getBoundingClientRect(), f = meter.querySelector('.meter__fill').getBoundingClientRect(), m = meter.getBoundingClientRect();
  const x0 = a.left + a.width / 2 - 9, y0 = a.top + 10, x1 = Math.max(m.left + 4, Math.min(f.right, m.right - 14)) - 9, y1 = m.top + 2;
  const b = Object.assign(document.createElement('span'), { className: 'pn__drop' });
  b.setAttribute('aria-hidden', 'true');
  b.style.cssText = `left:${x0}px;top:${y0}px;background:${color}`; document.body.append(b);
  try {
    await b.animate([{ transform: 'translate(0,0) scale(.6)' }, { transform: `translate(${(x1 - x0) / 2}px,${y1 - y0 - 40}px) scale(1.1)`, offset: .5 },
      { transform: `translate(${x1 - x0}px,${y1 - y0}px) scale(.8)`, opacity: 1, offset: .85 }, { transform: `translate(${x1 - x0}px,${y1 - y0}px) scale(.3)`, opacity: 0 }],
      { duration: 520, easing: 'cubic-bezier(.3,.7,.4,1)' }).finished;
  } finally { b.remove(); }
}

const I = {
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 004 0"/></svg>',
  today: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="7"/><path d="M7 16h10l-1 6H8z"/></svg>',
  meds: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7" cy="16" r="4.5"/><circle cx="17" cy="16" r="4.5"/><circle cx="12" cy="7" r="4.5"/></svg>',
  add: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>',
  stats: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V12M12 20V5M19 20v-9M3 21h18"/></svg>',
  settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.6" fill="#FFF5E8"/><circle cx="15" cy="17" r="2.6" fill="#FFF5E8"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  xRed: '<svg viewBox="0 0 24 24" fill="none" stroke="#C42A1E" stroke-width="4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  tick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M12 8v6M9 11l3 3 3-3"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M4 21h16"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  arrow: '<svg class="side__arrow" viewBox="0 0 40 22" fill="none" stroke="#1D2340" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M38 4C26 2 10 6 4 16"/><path d="M2 9l2 7 7-2"/></svg>',
  balls: '<svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true"><circle cx="11" cy="23" r="8" fill="#FF9A52" stroke="#1D2340" stroke-width="2.5"/><circle cx="25" cy="23" r="8" fill="#7CCBFF" stroke="#1D2340" stroke-width="2.5"/><circle cx="18" cy="11" r="8" fill="#FFD84A" stroke="#1D2340" stroke-width="2.5"/></svg>',
  globe: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
  trashRed: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>'
};

// ---------- page wrapper: re-render detection, scroll + focus memory, nav pill ----------
let lastGone = { page: '', t: 0 }, lastMain = 'today', navPrev = '';
const memo = { scroll: [], fid: null };
function page(name, fn) {
  return (el, c, arg) => {
    bind(c);
    const re = lastGone.page === name && performance.now() - lastGone.t < 250;
    if (MAIN.has(name)) lastMain = name;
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
const crashHtml = () => `<div class="app"><div class="pg"><h1 class="title">${L('Oops.', 'Oups.')}</h1><p class="sub">${L('This page tripped over. Your data is safe.', 'Cette page s’est pris les pieds dans le tapis. Tes données ne craignent rien.')}</p><p style="margin-top:16px"><a class="btn btn--yellow" href="#/today">${L('Back to today', 'Retour à aujourd’hui')}</a></p></div></div>`;

const NAV = [['today', L('Today', 'Aujourd’hui'), '#/today'], ['meds', L('My meds', 'Mes médocs'), '#/meds'], ['add', L('Add', 'Ajouter'), '#/add'], ['stats', 'Stats', '#/stats'], ['settings', L('Settings', 'Réglages'), '#/settings']];
function nav(active) {
  return `<nav class="nv" aria-label="${L('Main', 'Principale')}"><span class="nv__pill" aria-hidden="true"></span>${NAV.map(([id, label, href]) => id === 'add'
    ? `<a class="ad" href="${href}" aria-label="${L('Add a medication', 'Ajouter un médicament')}" data-tab="add"><span>${I.add}</span>${label}</a>`
    : `<a href="${href}" data-tab="${id}"${id === active ? ' aria-current="page"' : ''}>${I[id]}${label}</a>`).join('')}</nav>`;
}
function placePill(root, active, animate = true) {
  const nv = root.querySelector('.nv'); if (!nv) return;
  const pill = nv.querySelector('.nv__pill'), to = nv.querySelector(`[data-tab="${active}"]`);
  if (!pill || !to) return;
  const from = animate && navPrev && navPrev !== active && !rm() ? nv.querySelector(`[data-tab="${navPrev}"]`) : null;
  const put = a => { pill.style.width = a.offsetWidth + 'px'; pill.style.transform = `translate(${a.offsetLeft}px,${a.offsetTop}px)`; };
  pill.style.transition = 'none'; put(from || to);
  if (from) { void pill.offsetWidth; pill.style.transition = ''; put(to); }
  navPrev = active;
}
addEventListener('resize', () => { const r = document.querySelector('.app .nv'); if (r && navPrev) placePill(r.parentElement, navPrev, false); });

// =====================================================================
// G01 TODAY
// =====================================================================
const slotCache = new Map();
function globeSlots(n, R = 86, F = 78) {
  if (slotCache.has(n)) return slotCache.get(n);
  let res = null;
  for (const d of [64, 58, 52, 48, 44, 42, 40, 36]) {
    if (n === 1) { res = { d, pts: [[0, F - d / 2]] }; break; }
    const p = d + 2, r = d / 2, h = p * 0.866, pts = [];
    const y0 = Math.min(F - r, Math.sqrt((R - r) ** 2 - (p / 2) ** 2));
    for (let row = 0; row < 14; row++) {
      const y = y0 - row * h; if (y - r < -R) break;
      const off = row % 2 ? 0 : p / 2;
      for (let k = -8; k <= 8; k++) { const x = k * p + off; if (Math.hypot(x, y) + r <= R + .5) pts.push([Math.round(x), Math.round(y), row]); }
    }
    pts.sort((a, b) => a[2] - b[2] || Math.abs(a[0]) - Math.abs(b[0]) || a[0] - b[0]);
    res = { d, pts: pts.map(q => [q[0], q[1]]) };
    if (pts.length >= n) { res.pts = res.pts.slice(0, n); break; }
  }
  slotCache.set(n, res);
  return res;   // with more doses than the smallest size can hold, pts is shorter than n (extra balls wait off-glass)
}
const globeOrder = open => [...open.filter(d => d.st !== 'missed'), ...open.filter(d => d.st === 'missed')];
function todayModel(now = new Date()) {
  // A dose that was already over when the medication was added is not "missed": it predates it.
  const doses = core.dosesFor(now).map(d => {
    let st = core.stateOf(d, now);
    if (st === 'missed' && d.due < d.med.created) st = 'before';
    // tapping it now would break a limit: HOLD UP
    const c = (OPEN.has(st) || st === 'before') && limited(d.med) ? core.checkTake(d.med.id, { now: +now, skipKey: d.key }) : null;
    return { ...d, st, hold: c && !c.ok ? c : null };
  });
  const globe = globeOrder(doses.filter(d => OPEN.has(d.st)));
  const target = globe[0] && globe[0].st !== 'missed' ? globe[0] : null;
  const prn = core.S.meds.filter(m => m.mode === 'asneeded' && core.isActive(m)).map(m => prnModel(m, now));
  return { now, doses, prn, cal: ctx.calState(), N: doses.length, C: doses.filter(d => d.st !== 'before').length, globe, target, taken: doses.filter(d => d.st === 'taken'), missed: doses.filter(d => d.st === 'missed') };
}
function prnModel(m, now) {
  const c = core.checkTake(m.id, { now: +now });
  const list = core.intakes(m.id).filter(x => x.t <= now && now - x.t < 864e5).reverse();   // newest first, rolling 24 h
  const max = m.amount && m.maxDay ? m.maxDay : 0;
  let st = null;
  if (limited(m)) {
    if (c.ok) st = { k: 'go', text: L('Good to go', 'Feu vert') };
    else if (hasMax(c)) st = { k: 'max', text: `${c.used > max + 1e-9 ? L('Over your max', 'Au-dessus de ton max') : L('Max reached', 'Max atteint')}. ${L('Room again at', 'De la place à nouveau à')} ${clockAt(c.nextOk, +now)}` };
    else {
      const ap = c.problems.find(p => p.type === 'apart' && p.next >= c.nextOk);   // the rule that sets the wait
      st = { k: 'wait', text: `${L('Next one OK from', 'La prochaine dès')} ${clockAt(c.nextOk, +now)}${ap ? `, ${core.gapText(ap.gap)} ${L('after', 'après')} ${ap.other}` : ''}` };
    }
  }
  return { m, c, list, max, used: c.used, st, sig: [m.id, m.amount, m.unit, m.maxDay, m.minGap, list.map(x => x.t).join(','), st?.text].join('|') };
}
const sigOf = M => M.doses.map(d => d.key + d.st + (d.hold ? 'h' : '')).join() + '/' + core.S.meds.length + '/' + M.prn.map(p => p.sig).join(';') + '/' + M.cal;

// Module-level so animations survive main.js re-rendering the page after every save.
const T = { lastPos: new Map(), lastStates: new Map(), lastHaul: new Set(), turns: 0, shown: 0, busy: false, landed: null, restored: null, sig: '' };

function whenText(d, now = new Date()) {
  if (d.st === 'due') return L('Due now', 'À prendre');
  return `${L('In', 'Dans')} ${core.until(d.due - now)}`;
}

function sideHtml(M) {
  if (!core.S.meds.length) {
    return `<p class="side__big">${L('Nothing in here yet.', 'Encore vide.')}</p><p class="side__txt">${L('One medication, one colour, all its doses.', 'Un médicament, une couleur, toutes ses prises.')}</p>
      <a class="btn btn--primary sq" href="#/add">${L('Load your first gumball', 'Charge une boule')}</a>`;
  }
  if (M.target) {
    const d = M.target;
    return `<p class="eyebrow eyebrow--red">${L('NEXT GUMBALL', 'PROCHAINE BOULE')}</p><p class="side__time">${d.time}</p>
      <p class="side__name">${E(d.med.name)}</p>${core.doseText(d.med) ? `<p class="side__dose">${E(core.doseText(d.med))}</p>` : ''}
      <p class="side__when" data-countdown>${whenText(d, M.now)}</p>${I.arrow}<p class="side__hint">${L("Twist the knob once it's down the hatch", 'Tourne la molette une fois que c’est avalé')}</p>`;
  }
  const nx = core.nextDose(M.now);
  const next = !nx ? '' : FR ? `${dayWord(nx.d.due, M.now)} à ${nx.d.time}` : (dayWord(nx.d.due, M.now) === 'tomorrow' ? `at ${nx.d.time}` : `${dayWord(nx.d.due, M.now)} at ${nx.d.time}`);
  const restock = next ? L(` Restocks ${next}.`, ` Recharge ${next}.`) : '';
  let big, txt;
  const counted = M.doses.filter(d => d.st !== 'before').length;
  if (M.N && counted && M.taken.length === counted) { big = L('Machine empty.', 'Machine vide.'); txt = L('Every gumball gulped.', 'Toutes les boules avalées.') + restock; }
  else if (M.N && !M.missed.length) { big = L('Machine empty.', 'Machine vide.'); txt = L('All done for today.', 'Fini pour aujourd’hui.') + restock; }
  else if (M.N) { big = L("That's today.", 'Bilan du jour.'); txt = L(`${plural(M.missed.length, 'dose')} missed. Took one late? Tap it on the receipt.`, `${plural(M.missed.length, 'prise manquée', 'prises manquées')}. Rattrapée en retard ? Touche-la sur le ticket.`); }
  else if (M.prn.length) return `<p class="side__big">${L('Nothing scheduled.', 'Rien de prévu.')}</p><p class="side__txt">${L('Your as-needed meds are On the side, below.', 'Tes médicaments au besoin t’attendent En extra, juste en dessous.')}</p>`;
  else { big = L('Day off.', 'Jour de repos.'); txt = L('Nothing to take today.', 'Rien à prendre aujourd’hui.'); }
  const nextLine = nx && !(M.N && !M.missed.length) ? `<p class="side__next">${L('Next:', 'Prochaine :')} ${E(nx.d.med.name)}, ${dayWord(nx.d.due, M.now)} ${L('at', 'à')} ${nx.d.time}</p>` : '';
  return `<p class="side__big">${big}</p><p class="side__txt">${txt}</p>${nextLine}`;
}

function rowHtml(d, M, i, intro) {
  const prev = T.lastStates.get(d.key);
  const stamp = !intro && d.st === 'taken' && prev && prev !== 'taken';
  const isTarget = M.target && M.target.key === d.key;
  const tag = {
    taken: `<span class="tag tag--gulped${stamp ? ' stamp' : ''}">${L('GULPED', 'AVALÉ')}</span>`,
    skipped: `<span class="tag tag--later">${L('SKIPPED', 'SAUTÉ')}</span>`,
    missed: `<span class="tag tag--missed">${L('MISSED', 'MANQUÉ')}</span>`,
    before: `<span class="tag tag--later">${L('BEFORE START', 'AVANT AJOUT')}</span>`,
    due: `<span class="tag tag--due">${L('DUE', 'À PRENDRE')}</span>`,
    upcoming: isTarget ? `<span class="tag tag--due">${L('NEXT', 'SUIVANTE')}</span>` : `<span class="tag tag--later">${L('LATER', 'PLUS TARD')}</span>`
  }[d.st];
  const word = L({ taken: 'taken', skipped: 'skipped', missed: 'missed', before: 'before you added it', due: 'due now', upcoming: 'later today' },
    { taken: 'prise', skipped: 'sautée', missed: 'manquée', before: 'avant que tu l’ajoutes', due: 'à prendre', upcoming: 'plus tard aujourd’hui' })[d.st];
  const act = d.st === 'taken' || d.st === 'skipped' ? L('Tap to undo', 'Touche pour annuler') : L('Tap to mark taken', 'Touche pour la marquer prise');
  const overNow = L('over your limit right now', 'au-dessus de ta limite pour l’instant');
  const sub = [core.doseText(d.med), d.med.note].filter(Boolean).join(', ');
  const done = d.st === 'taken' || d.st === 'skipped';
  const label = d.hold ? `${d.time} ${d.med.name}${sub ? ' ' + sub : ''}, ${word}, ${overNow}, ${L('tap for details', 'touche pour les détails')}` : `${d.time} ${d.med.name}${sub ? ' ' + sub : ''}, ${word}. ${act}`;
  const subShown = d.hold ? [sub, overNow].filter(Boolean).join(' - ') : sub;
  // The whole row is one big tap target (rrow__hit); Skip sits beside it, never inside it.
  const skip = OPEN.has(d.st) ? `<button type="button" class="rrow__skip sq" data-act="skip" data-key="${E(d.key)}" data-fid="skip-${E(d.key)}" aria-label="${E(`${L('Skip', 'Passer')} ${d.time} ${d.med.name}`)}">${L('Skip', 'Passer')}</button>` : '';
  return `<div class="rrow${intro ? ' print' : ''}${done ? ' is-done' : ''}"${intro ? ` style="animation-delay:${Math.min(i, 12) * 70}ms"` : ''}>
    <button type="button" class="rrow__hit" data-act="row" data-key="${E(d.key)}" data-fid="row-${E(d.key)}" aria-label="${E(label)}"></button>
    <span class="gumball gumball--dot" style="--c:${d.st === 'taken' ? E(d.med.color) : '#FFFFFF'}" aria-hidden="true"></span>
    <span class="rrow__time" aria-hidden="true">${d.time}</span>
    <span class="rrow__txt" aria-hidden="true"><span class="rrow__name">${E(d.med.name)}</span>${subShown ? `<span class="rrow__dose">${E(subShown)}</span>` : ''}</span><span class="rrow__tag" aria-hidden="true">${d.hold ? `<span class="tag tag--hold">${L('HOLD UP', 'HOLÀ')}</span>` : tag}</span>${skip}</div>`;
}

// ---------- On the side (as-needed meds) ----------
const PN = { closed: new Set(), all: new Set(), fresh: null, prevV: new Map() };
function prnHtml(p, i, intro) {
  const m = p.m, id = E(m.id), fr = !intro && PN.fresh === m.id;
  const hid = `pn-${i}`, mid = `${hid}-m`, sid = `${hid}-s`, lid = `${hid}-log`;
  const ms = p.max ? meterState(p.used, p.max, m.amount) : null;
  let lbl, meter = '';
  if (ms) {
    lbl = `<b${fr ? ' class="numpop"' : ''}>${num(p.used)}</b> ${L('of', 'sur')} ${E(amt(p.max, m.unit))} ${L('in the last 24 h', 'ces dernières 24 h')}${ms.over ? L('. Over your max.', '. Au-dessus de ton max.') : ms.near ? L('. Nearly there.', '. Presque au max.') : ''}`;
    const vt = L(`${num(p.used)} of ${num(p.max)} ${unitLong(m.unit)} in the last 24 hours${ms.over ? ', over your max' : ''}`,
      `${num(p.used)} sur ${num(p.max)} ${unitLong(m.unit)} ces dernières 24 heures${ms.over ? ', au-dessus de ton max' : ''}`);
    meter = `<div class="meter" role="meter" aria-labelledby="${mid}" aria-valuemin="0" aria-valuemax="${num(p.max)}" aria-valuenow="${num(Math.min(p.used, p.max))}"
      aria-valuetext="${E(vt)}" data-meter="${id}" style="--v:${ms.v}${ms.slots ? `;--slots:${ms.slots}` : ''}"><span class="meter__fill"></span><span class="meter__ticks" aria-hidden="true"></span></div>`;
  } else lbl = `<b${fr ? ' class="numpop"' : ''}>${p.list.length}</b> ${L('in the last 24 h', 'ces dernières 24 h')}`;
  const st = p.st, go = !st || st.k === 'go';
  const open = p.list.length > 0 && !PN.closed.has(m.id), all = PN.all.has(m.id);
  const rows = (all ? p.list : p.list.slice(0, 3)).map((x, j) => {
    const lab = (isToday(x.t) ? '' : L('Yest. ', 'Hier ')) + core.hm(new Date(x.t));
    return `<li${fr && j === 0 ? ' class="print"' : ''}><span class="pn__t">${lab}</span><span class="pn__d">${x.a ? E(amt(x.a, m.unit)) : ''}</span>
      <button type="button" class="ac sq" data-act="prnundo" data-id="${id}" data-t="${x.t}"${x.key ? ` data-key="${E(x.key)}"` : ''} data-fid="undo-${id}-${x.t}" aria-label="${E(L(`Undo ${m.name} at ${lab}`, `Annuler ${m.name} de ${lab}`))}">${L('Undo', 'Annuler')}</button></li>`;
  }).join('');
  const more = !all && p.list.length > 3 ? `<li class="pn__allrow"><button type="button" class="pn__all" data-act="prnall" data-id="${id}" data-fid="prnall-${id}">${L(`Show ${p.list.length - 3} earlier`, `Voir ${plural(p.list.length - 3, 'plus ancienne', 'plus anciennes')}`)}</button></li>` : '';
  return `<article class="pn${ms?.cls ? ' ' + ms.cls : ''}" data-prn="${id}" aria-labelledby="${hid}">
    <div class="pn__top"><span class="gumball gumball--dot pn__ball" style="--c:${E(m.color)}" aria-hidden="true"></span>
      <h3 class="pn__name" id="${hid}">${E(m.name)}</h3>${core.doseText(m) ? `<span class="pn__amt">${E(core.doseText(m))}</span>` : ''}</div>
    <p class="pn__lbl" id="${mid}">${lbl}</p>${meter}
    ${!limited(m) ? `<a class="pn__add" href="#/edit/${encodeURIComponent(m.id)}" data-fid="pnadd-${id}">${L('No limits set. Add them from the leaflet.', 'Aucune limite. Ajoute-les d’après la notice.')}</a>` : ''}
    ${st ? `<p class="pn__st pn__st--${st.k}${fr ? ' stamp' : ''}" id="${sid}">${E(st.text)}</p>` : ''}
    <button type="button" class="btn ${go ? 'btn--yellow' : 'btn--ghost'} btn--block sq pn__take" data-act="prn" data-id="${id}" data-fid="prn-${id}"${st ? ` aria-describedby="${sid}"` : ''}>${L('I took one', 'J’en ai pris un')}</button>
    ${p.list.length ? `<button type="button" class="pn__more" aria-expanded="${open}" aria-controls="${lid}" data-act="prnlog" data-id="${id}" data-fid="prnlog-${id}">${p.list.length} ${L('in the last 24 h', 'ces dernières 24 h')}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
    <ul class="pn__log" id="${lid}"${open ? '' : ' hidden'}>${rows}${more}</ul>` : ''}
  </article>`;
}
function onSideHtml(M, intro) {
  if (!M.prn.length) return '';
  return `<section class="ons" aria-labelledby="ons-h"><div class="receipt__head eyebrow ons__head"><span id="ons-h">${L('On the side', 'En extra')}</span><span>${L('As needed', 'Au besoin')}</span></div>
    ${M.prn.map((p, i) => prnHtml(p, i, intro)).join('')}</section>`;
}

// Reminders are events in the phone's own calendar. A slip at the top of the receipt while it isn't set up or is out of date.
const CAL_DONE = L('Open the file and add it to a calendar named Pillbell. Steps in Settings.', 'Ouvre le fichier et ajoute-le à un calendrier nommé Pillbell. Les étapes sont dans Réglages.');
function calSlipHtml(M, intro) {
  if (M.cal !== 'none' && M.cal !== 'stale') return '';
  const stale = M.cal === 'stale';
  return `<section class="calslip${stale ? ' calslip--stale' : ''}${intro ? ' rise' : ''}" aria-labelledby="cal-t">
    <span class="ic" aria-hidden="true">${I.cal}</span>
    <div class="calslip__body">
      <p class="calslip__t" id="cal-t">${stale ? L('<b>Your meds changed.</b> Delete the Pillbell calendar and add the new file.', '<b>Tes médicaments ont changé.</b> Supprime le calendrier Pillbell et ajoute le nouveau fichier.') : L('<b>Reminders live in your calendar.</b> It rings even when your phone is locked.', '<b>Tes rappels vivent dans ton calendrier.</b> Il sonne même téléphone verrouillé.')}</p>
      <div class="calslip__acts"><button type="button" class="btn btn--sm btn--yellow sq" data-act="cal" data-fid="cal">${I.cal}${stale ? L('Get the new file', 'Récupérer le nouveau fichier') : L('Add to calendar', 'Ajouter au calendrier')}</button>
        <a class="calslip__how" href="#/settings" data-act="calhow" data-fid="calhow">${L('How it works', 'Comment ça marche')}</a></div>
    </div>
  </section>`;
}

function todayHtml(M, intro) {
  const G = M.N ? globeSlots(M.N) : null;
  const fs = G ? (G.d >= 46 ? 13 : G.d > 36 ? 11 : 10) : 13;
  const balls = G ? M.globe.slice(0, G.pts.length).map((d, i) => {
    const [x, y] = G.pts[i], l = 140 + x - G.d / 2, t = 104 + y - G.d / 2;
    const cls = ['gball', 'gumball', i === 0 && M.target ? 'is-next' : '', d.st === 'missed' ? 'is-missed' : '', intro ? 'restock' : ''].filter(Boolean).join(' ');
    return `<button class="${cls}" data-act="ball" data-key="${E(d.key)}" tabindex="-1" aria-hidden="true"
      style="--c:${E(d.med.color)};--d:${G.d}px;left:${l}px;top:${t}px;font-size:${fs}px${intro ? `;animation-delay:${Math.min(i, 14) * 60}ms,1s` : ''}">${d.time}</button>`;
  }).join('') : '';
  const extra = G && M.globe.length > G.pts.length ? `<span class="globe-more" aria-hidden="true">+${M.globe.length - G.pts.length} ${L('more', 'en plus')}</span>` : '';
  const knobLabel = !core.S.meds.length ? L('Machine is empty, add a medication first', 'La machine est vide, ajoute d’abord un médicament')
    : M.target ? L(`Twist: mark ${M.target.time} ${M.target.med.name} as taken${M.target.hold ? ', over your limit right now' : ''}`,
      `Tourner : marquer ${M.target.time} ${M.target.med.name} comme prise${M.target.hold ? ', au-dessus de ta limite pour l’instant' : ''}`) : L('Nothing due right now', 'Rien à prendre pour l’instant');
  const date = M.now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'short' }).toUpperCase();
  const haul = M.taken;
  const receipt = M.N
    ? `<div class="receipt__head eyebrow"><span>${L('RECEIPT - TAP TO MARK', 'TICKET - TOUCHE POUR COCHER')}</span><span>${L(plural(M.N, 'ITEM', 'ITEMS'), plural(M.N, 'ARTICLE', 'ARTICLES'))}</span></div>${M.doses.map((d, i) => rowHtml(d, M, i, intro)).join('')}`
    : M.prn.length ? ''
    : core.S.meds.length
      ? `<div class="receipt__head eyebrow"><span>${L('RECEIPT - 0 ITEMS', 'TICKET - 0 ARTICLE')}</span></div><p class="receipt__empty">${L('Nothing on the receipt today.', 'Rien sur le ticket aujourd’hui.')}</p><p class="muted" style="font-size:14px">${L('Napping meds and days off stay quiet. Check <a href="#/meds">My meds</a> to change that.', 'Les médicaments en pause et les jours sans restent au calme. Passe par <a href="#/meds">Mes médicaments</a> pour changer ça.')}</p>`
      : `<div class="receipt__head eyebrow"><span>${L('RECEIPT - 0 ITEMS', 'TICKET - 0 ARTICLE')}</span></div><p class="receipt__empty">${L('Your day prints here.', 'Ta journée s’imprime ici.')}</p><p class="muted" style="font-size:14px">${L('Add a medication and every dose lines up by time, ready to tap.', 'Ajoute un médicament et chaque prise s’aligne par heure, prête à être touchée.')}</p>`;
  return `<div class="app">
  <div class="today${intro ? ' enter' : ''}" data-scroll>
    <header class="hd"><div><p class="eyebrow">${E(date)}</p><h1 class="title">${L('Today', 'Aujourd’hui')}</h1></div></header>
    <section class="mrow" aria-label="${L('Gumball machine', 'Distributeur de boules')}">
      <div class="mscale"><div class="machine">
        <svg width="280" height="306" viewBox="0 0 280 306" aria-hidden="true">
          <rect x="128" y="2" width="24" height="12" rx="4" fill="#C42A1E" stroke="#1D2340" stroke-width="3"/>
          <circle cx="140" cy="104" r="94" fill="#E9F6FF" stroke="#1D2340" stroke-width="4"/>
          <path d="M86 52a70 70 0 0 1 40-26" stroke="#FFFFFF" stroke-width="10" fill="none" stroke-linecap="round"/>
          <path d="M58 190h164l-12 112H70z" fill="#E63B2E" stroke="#1D2340" stroke-width="4" stroke-linejoin="round"/>
          <rect x="50" y="184" width="180" height="18" rx="8" fill="#F2B84B" stroke="#1D2340" stroke-width="4"/>
          <path d="M188 240h22v34h-22z" fill="#1D2340"/><path d="M193 246h12v22h-12z" fill="#3A4166"/>
        </svg>
        ${!core.S.meds.length ? '<div class="ghostball" aria-hidden="true">+</div>' : ''}
        ${balls}${extra}
        <span class="chute" aria-hidden="true"></span>
        <button class="knob sq" data-act="knob" data-fid="knob" aria-label="${E(knobLabel)}">
          <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true" style="--turns:${T.shown}"><rect x="18" y="4" width="8" height="36" rx="4" fill="#1D2340"/><circle cx="22" cy="22" r="6" fill="#FFF5E8" stroke="#1D2340" stroke-width="3"/></svg>
        </button>
      </div></div>
      <div class="side">${sideHtml(M)}</div>
    </section>
    ${M.N ? `<section class="haul" aria-label="${L(`The haul: ${M.taken.length} of ${M.C} doses taken today`, `Le butin : ${M.taken.length} prises sur ${M.C} aujourd’hui`)}">
      <div class="haul__count" aria-hidden="true"><span class="haul__n">${M.taken.length}/${M.C}</span><span class="haul__k">${L('THE HAUL', 'LE BUTIN')}</span></div>
      <div class="haul__balls" aria-hidden="true">${haul.map((d, i) => {
        const land = intro ? true : !T.lastHaul.has(d.key) && T.landed !== d.key;
        return `<span class="hball gumball gumball--sm${land ? ' haul-land' : ''}" data-key="${E(d.key)}" data-time="${d.time}" style="--c:${E(d.med.color)}${intro ? `;animation-delay:${Math.min(i, 10) * 60}ms` : ''}"></span>`;
      }).join('')}${haul.length ? '' : `<span class="haul__empty">${L('Twist the knob to start your haul.', 'Tourne la molette pour lancer ton butin.')}</span>`}</div>
    </section>` : ''}
    <div class="receipt" data-scroll>${calSlipHtml(M, intro)}${receipt}${onSideHtml(M, intro)}
      <p class="receipt__foot">${I.lock}${L('Receipt kept on this phone. No cloud, no account.', 'Ticket gardé sur ce téléphone. Pas de cloud, pas de compte.')}</p>
    </div>
  </div>
  ${nav('today')}
</div>`;
}

function layoutHaul(box) {
  if (!box) return;
  const balls = [...box.querySelectorAll('.hball')], n = balls.length;
  const avail = Math.max(36, box.clientWidth || 240);
  const step = n > 1 ? Math.min(40, Math.floor((avail - 36) / (n - 1))) : 40;
  balls.forEach((b, i) => { b.style.marginLeft = i ? (step - 36) + 'px' : '0'; });
}

function confetti(anchor) {
  if (rm() || !anchor) return;
  const r = anchor.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.className = 'confetti-layer'; layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: '1px' });
  const colors = ['#FF9A52', '#FFD84A', '#7CCBFF', '#FF9EC4', '#7FDDB0', '#C3B1FF', '#F2B84B', '#E63B2E'];
  for (let i = 0; i < 14; i++) {
    const b = document.createElement('span'); b.className = 'confetti';
    b.style.left = (10 + Math.random() * Math.max(40, r.width - 40)) + 'px'; b.style.background = colors[i % colors.length];
    b.style.setProperty('--x', (Math.random() * 120 - 60) + 'px'); b.style.animationDelay = (Math.random() * 400) + 'ms';
    layer.append(b);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 2600);
}

function ghostOf(fromEl, rect, color) {
  const g = document.createElement('span');
  g.className = 'gumball'; g.setAttribute('aria-hidden', 'true');
  g.textContent = fromEl.classList.contains('gball') ? fromEl.textContent : '';
  Object.assign(g.style, { position: 'fixed', left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px',
    margin: 0, zIndex: 45, pointerEvents: 'none', fontSize: getComputedStyle(fromEl).fontSize });
  g.style.setProperty('--c', color); g.style.setProperty('--d', rect.width + 'px');
  document.body.append(g);
  return g;
}
// A6: globe slot -> chute -> haul
async function flyToHaul(ball, haulBall, chute, color) {
  const a = ball.getBoundingClientRect(), c = chute.getBoundingClientRect();
  haulBall.style.visibility = 'hidden';
  const b = haulBall.getBoundingClientRect();
  const ghost = ghostOf(ball, a, color);
  ball.style.visibility = 'hidden';
  const cx = c.left + c.width / 2 - (a.left + a.width / 2), cy = c.top + c.height / 2 - (a.top + a.height / 2);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2), s = b.width / a.width;
  try {
    await ghost.animate([
      { transform: 'translate(0,0) scale(1)', offset: 0 },
      { transform: 'translate(0,-10px) scale(1.06)', offset: .12 },
      { transform: `translate(${cx}px,${cy}px) scale(.8)`, offset: .42, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: `translate(${dx}px,${dy - 34}px) scale(${s})`, offset: .74 },
      { transform: `translate(${dx}px,${dy}px) scale(${s * 1.12},${s * .86})`, offset: .88 },
      { transform: `translate(${dx}px,${dy}px) scale(${s})`, offset: 1 }
    ], { duration: 900, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'forwards' }).finished;
  } finally { ghost.remove(); haulBall.style.visibility = ''; }
  navigator.vibrate?.(12);
}
// A9: haul -> globe slot
async function flyBack(haulBall, to, color) {
  const a = haulBall.getBoundingClientRect();
  const ghost = ghostOf(haulBall, a, color);
  haulBall.style.visibility = 'hidden';
  const dx = to.left + to.width / 2 - (a.left + a.width / 2), dy = to.top + to.width / 2 - (a.top + a.height / 2), s = to.width / a.width;
  try {
    await ghost.animate([
      { transform: 'translate(0,0) scale(1)' },
      { transform: `translate(${dx * .5}px,${Math.min(dy, 0) - 60}px) scale(${(1 + s) / 2})`, offset: .55 },
      { transform: `translate(${dx}px,${dy}px) scale(${s})` }
    ], { duration: 700, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'forwards' }).finished;
  } finally { ghost.remove(); }
}

const pageToday = page('today', (el, arg, re) => {
  let alive = true, M = null;
  if (!re) { T.lastPos.clear(); T.lastStates.clear(); T.lastHaul.clear(); T.landed = T.restored = null; T.shown = T.turns; }
  const root = () => el.querySelector('.app');

  function draw(intro) {
    M = todayModel();
    const sc = [...el.querySelectorAll('[data-scroll]')].map(s => s.scrollTop);
    el.innerHTML = todayHtml(M, intro);
    const r = root();
    if (!intro) [...r.querySelectorAll('[data-scroll]')].forEach((s, i) => { if (sc[i]) s.scrollTop = sc[i]; });
    r.addEventListener('click', onClick);
    const mach = r.querySelector('.machine');
    layoutHaul(r.querySelector('.haul__balls'));
    // A8 re-settle: balls glide from where they were to their new slot
    const balls = [...r.querySelectorAll('.gball')];
    balls.forEach(b => {
      const k = b.dataset.key, p = T.lastPos.get(k);
      if (!intro && p && (p.l !== b.style.left || p.t !== b.style.top) && !rm()) {
        const nl = b.style.left, nt = b.style.top;
        b.style.transition = 'none'; b.style.left = p.l; b.style.top = p.t; void b.offsetWidth;
        b.style.transition = ''; b.style.left = nl; b.style.top = nt;
      } else if (!intro && !p && !rm()) {
        if (T.restored === k) b.animate([{ transform: 'translateY(-14px)' }, { transform: 'scale(1.1,.9)' }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
        else b.classList.add('restock');
      }
    });
    T.lastPos = new Map(balls.map(b => [b.dataset.key, { l: b.style.left, t: b.style.top }]));
    // A4 knob
    const ks = mach.querySelector('.knob svg');
    if (T.shown !== T.turns) { if (rm()) ks.style.setProperty('--turns', T.turns); else nextFrame(() => ks.style.setProperty('--turns', T.turns)); T.shown = T.turns; }
    T.lastStates = new Map(M.doses.map(d => [d.key, d.st]));
    T.lastHaul = new Set(M.taken.map(d => d.key));
    T.landed = T.restored = null;
    T.sig = sigOf(M);
    // On the side: meters slide from their previous value to the new one
    r.querySelectorAll('[data-meter]').forEach(mt => {
      const id = mt.dataset.meter, v = mt.style.getPropertyValue('--v'), was = PN.prevV.get(id);
      if (!intro && was !== undefined && was !== v && !rm()) {
        const fill = mt.querySelector('.meter__fill');
        fill.style.transition = 'none'; mt.style.setProperty('--v', was); void fill.offsetWidth;
        fill.style.transition = ''; nextFrame(() => mt.style.setProperty('--v', v));
      }
    });
    PN.prevV = new Map([...r.querySelectorAll('[data-meter]')].map(mt => [mt.dataset.meter, mt.style.getPropertyValue('--v')]));
    PN.fresh = null;
    if (WHOA.open) { r.inert = true; r.dataset.whoaInert = ''; }
    placePill(r, 'today', intro);
    // A14 confetti, once per day
    const today = core.ymd(M.now);
    const counted = M.doses.filter(d => d.st !== 'before').length;
    if (counted && M.taken.length === counted && ui.confetti !== today) {
      ui.confetti = today; saveUi();
      setTimeout(() => confetti(r.querySelector('.mrow')), intro ? 350 : 0);
      say(L(`All ${plural(counted, 'dose')} taken. Machine empty!`, `Toutes les prises avalées (${counted}). Machine vide !`));
    }
  }

  // Before logging any dose of a med with limits: 'go', 'anyway' (Whoa sheet, Log it anyway) or false (Not now).
  async function gate(med, opener, skipKey) {
    if (!limited(med)) return 'go';
    const c = core.checkTake(med.id, { skipKey });
    if (c.ok) return 'go';
    const v = await whoa({ items: [{ med, c }], inertEl: root(), opener });
    if (v === 'secondary') return 'anyway';
    replay(root()?.querySelector('.machine'), 'nope'); ctx.toast(nothingText(c));
    return false;
  }
  const anywayToast = () => ctx.toast(L(`Logged at ${core.hm(new Date())}, over your limit.`, `Enregistré à ${core.hm(new Date())}, au-dessus de ta limite.`));

  async function take(key, opener) {
    if (!root() || T.busy || WHOA.open) return;
    const d0 = M.doses.find(x => x.key === key); if (!d0) return;
    const g = await gate(d0.med, opener, key); if (!g) return;
    const r = root();
    // the page was redrawn while the sheet was open: log without the animation
    if (!alive || !r || T.busy) { T.turns++; core.answer(key, 'taken'); if (g === 'anyway') anywayToast(); return; }
    const d = M.doses.find(x => x.key === key) || d0;
    const mach = r.querySelector('.machine'), ball = mach.querySelector('.gball' + sel(key)), haul = r.querySelector('.haul__balls');
    T.turns++;
    if (rm() || !ball || !haul) { T.shown = T.turns; say(L(`${d.med.name} ${d.time} taken.`, `${d.med.name} ${d.time} : pris.`)); core.answer(key, 'taken'); if (g === 'anyway') anywayToast(); return; }
    T.busy = true;
    replay(mach, 'jiggle');
    mach.querySelector('.knob svg').style.setProperty('--turns', T.turns); T.shown = T.turns;
    haul.querySelector('.haul__empty')?.remove();
    const hb = document.createElement('span');
    hb.className = 'hball gumball gumball--sm'; hb.dataset.time = d.time; hb.style.setProperty('--c', d.med.color);
    const after = [...haul.querySelectorAll('.hball')].find(x => x.dataset.time > d.time);
    haul.insertBefore(hb, after || null); layoutHaul(haul);
    try { await flyToHaul(ball, hb, mach.querySelector('.chute'), d.med.color); } catch (e) { /* animation cancelled */ }
    T.busy = false; T.landed = key;
    say(L(`${d.med.name} ${d.time} taken.`, `${d.med.name} ${d.time} : pris.`));
    core.answer(key, 'taken');
    if (g === 'anyway') anywayToast();
  }

  async function takePrn(id, btn) {
    if (T.busy || WHOA.open) return;
    const m = core.medById(id); if (!m) return;
    const g = await gate(m, btn); if (!g) return;
    const r = alive ? root() : null, card = r?.querySelector(`[data-prn="${CSS.escape(id)}"]`), meter = card?.querySelector('.meter'), b = card?.querySelector('.pn__take');
    if (meter && b) { T.busy = true; try { await flyToMeter(b, meter, m.color); } catch (e) { /* cancelled */ } T.busy = false; }
    PN.fresh = id; PN.closed.delete(id);
    core.takeExtra(id);   // saves, main.js re-renders Today
    const c = core.checkTake(id), t = core.hm(new Date());
    if (g === 'anyway') anywayToast();
    else {
      const n = core.intakes(id).filter(x => Date.now() - x.t < 864e5).length;
      say(L(`${m.name} logged at ${t}. ${m.amount && m.maxDay ? `${num(c.used)} of ${num(m.maxDay)} ${unitLong(m.unit)}` : n} in the last 24 hours.`,
        `${m.name} enregistré à ${t}. ${m.amount && m.maxDay ? `${num(c.used)} sur ${num(m.maxDay)} ${unitLong(m.unit)}` : n} ces dernières 24 heures.`));
    }
  }
  function undoPrn(t) {
    if (T.busy) return;
    const li = t.closest('li'), id = t.dataset.id, ts = Number(t.dataset.t), key = t.dataset.key;
    const lab = li?.querySelector('.pn__t')?.textContent || core.hm(new Date(ts));
    const done = () => {
      T.busy = false;
      if (key) core.undo(key); else core.undoExtra(id, ts);
      ctx.toast(L(`Undone. ${lab} is off the tally.`, `Annulé. ${lab} ne compte plus.`));
      el.querySelector(`[data-fid="prn-${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    };
    if (rm() || !li) return done();
    T.busy = true;
    const h = li.offsetHeight;
    li.style.overflow = 'hidden';
    li.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', minHeight: '0px', opacity: 0, marginTop: '0px', paddingTop: '0px', paddingBottom: '0px', borderWidth: '0px', transform: 'scale(.92)' }],
      { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(done, done);
  }

  async function undo(key) {
    const r = root(); if (!r || T.busy) return;
    const d = M.doses.find(x => x.key === key); if (!d) return;
    const mach = r.querySelector('.machine'), hb = r.querySelector('.hball' + sel(key));
    if (d.st === 'taken') T.turns--;
    const finish = () => { say(L(`${d.med.name} ${d.time} put back.`, `${d.med.name} ${d.time} remis dans la machine.`)); T.restored = key; core.undo(key); };
    if (rm() || !hb || !mach || d.st !== 'taken') { T.shown = T.turns; finish(); return; }
    const now = new Date();
    const back = { ...d, st: now < d.due ? 'upcoming' : now - d.due < core.WINDOW ? 'due' : 'missed' };
    const order = globeOrder(M.doses.filter(x => OPEN.has(x.st)).concat(back).sort((a, b) => a.due - b.due || a.med.name.localeCompare(b.med.name)));
    const idx = order.findIndex(x => x.key === key), G = globeSlots(M.N);
    if (idx < 0 || idx >= G.pts.length) { T.shown = T.turns; finish(); return; }
    const mr = mach.getBoundingClientRect(), s = mr.width / 280, [x, y] = G.pts[idx];
    const to = { left: mr.left + (140 + x - G.d / 2) * s, top: mr.top + (104 + y - G.d / 2) * s, width: G.d * s };
    T.busy = true;
    replay(mach, 'jiggle');
    mach.querySelector('.knob svg').style.setProperty('--turns', T.turns); T.shown = T.turns;
    try { await flyBack(hb, to, d.med.color); } catch (e) { /* cancelled */ }
    T.busy = false;
    finish();
  }

  function onClick(e) {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'cal') {
      if (core.exportIcs()) { say(L('Calendar file downloaded.', 'Fichier calendrier téléchargé.')); ctx.toast(CAL_DONE); }   // saves: the slip goes away
      else ctx.toast(L('Nothing to put in a calendar yet.', 'Rien à mettre dans un calendrier pour l’instant.'));
    } else if (act === 'calhow') SET.calOpen = true;   // the link itself goes to Settings
    else if (act === 'knob') {
      if (M.target) take(M.target.key, t);
      else {
        replay(root().querySelector('.machine'), 'jiggle'); replay(t, 'nope');
        if (!core.S.meds.length) ctx.toast(L('Load a gumball first: tap Add.', 'Charge d’abord une boule : touche Ajouter.'));
        else if (M.missed.length) ctx.toast(L('Nothing due. Took a missed one late? Tap it on the receipt.', 'Rien à prendre. Tu as rattrapé une prise manquée ? Touche-la sur le ticket.'));
        else if (!M.N && M.prn.length) ctx.toast(L('Nothing scheduled. Log as-needed meds On the side.', 'Rien de prévu. Note tes médicaments au besoin dans En extra.'));
      }
    } else if (act === 'ball') take(t.dataset.key, root().querySelector('.knob'));
    else if (act === 'row') {
      const d = M.doses.find(x => x.key === t.dataset.key); if (!d) return;
      if (d.st === 'taken' || d.st === 'skipped') undo(d.key); else take(d.key, t);
    } else if (act === 'skip') {
      const d = M.doses.find(x => x.key === t.dataset.key); if (!d || T.busy) return;
      say(L(`${d.med.name} ${d.time} skipped.`, `${d.med.name} ${d.time} : sauté.`));
      core.answer(d.key, 'skipped');   // saves, Today redraws
      ctx.toast(L(`Skipped ${d.time} ${d.med.name}. No judgement here.`, `${d.time} ${d.med.name} passé. Zéro jugement ici.`));
      el.querySelector(`[data-fid="row-${CSS.escape(d.key)}"]`)?.focus({ preventScroll: true });
    } else if (act === 'prn') takePrn(t.dataset.id, t);
    else if (act === 'prnundo') undoPrn(t);
    else if (act === 'prnlog') {
      const id = t.dataset.id, open = t.getAttribute('aria-expanded') !== 'true';
      if (open) PN.closed.delete(id); else PN.closed.add(id);
      t.setAttribute('aria-expanded', String(open));
      const list = document.getElementById(t.getAttribute('aria-controls')); if (list) list.hidden = !open;
    } else if (act === 'prnall') {
      const id = t.dataset.id; PN.all.add(id); draw(false);
      root()?.querySelector(`[data-prn="${CSS.escape(id)}"] .pn__log li:nth-child(4) .ac`)?.focus({ preventScroll: true });
    }
  }
  const onResize = () => layoutHaul(el.querySelector('.haul__balls'));
  addEventListener('resize', onResize);
  draw(!re);
  return {
    tick() {
      if (!alive || T.busy || WHOA.open) return;
      const m = todayModel();
      if (sigOf(m) !== T.sig) { draw(false); return; }
      M = m;
      const c = el.querySelector('[data-countdown]');
      if (c && M.target) c.textContent = whenText(M.target, M.now);
    },
    destroy() { alive = false; removeEventListener('resize', onResize); }
  };
});

// =====================================================================
// G02 ADD / EDIT
// =====================================================================
const FORM = { key: '', F: null, returnTo: '#/today', confirmDel: false, chkOk: null, undo: null, autoLims: false };
const FORMS_OPTS = () => core.FORMS.map(f => [f, core.formLabel(f)]);
const NONE_SET = L('None set', 'Aucune');
const KEEP_GOING = L('Keeps going until you pause or remove it.', 'Continue jusqu’à ce que tu le mettes en pause ou le retires.');
const END_HELP = L('After the last day its calendar reminders stop and it graduates.', 'Après le dernier jour, ses rappels s’arrêtent et il décroche son diplôme.');
const CAL_STALE = L(' Your calendar needs the new file.', ' Ton calendrier a besoin du nouveau fichier.');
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
const unitBtn = F => F.every.unit === 'h' ? (F.every.n === 1 ? L('hour', 'heure') : L('hours', 'heures')) : 'min';
const unitAria = F => L(`Switch unit, now ${F.every.unit === 'h' ? 'hours' : 'minutes'}`, `Changer d’unité, actuellement en ${F.every.unit === 'h' ? 'heures' : 'minutes'}`);
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const fromMin = m => `${core.pad(Math.floor(m / 60))}:${core.pad(m % 60)}`;
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const SHIELD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/></svg>';

function newForm(med) {
  if (med) {
    const F = { ...JSON.parse(JSON.stringify(med)), endOn: !!med.end };
    F.amt = med.amount ? num(med.amount) : '';
    F.unit = med.amount ? med.unit : '';
    F.max = med.maxDay ? num(med.maxDay) : '';
    // an old free-text dose core could not read: offer it once, pre-filled into Note
    F.legacy = !med.amount && med.dose ? med.dose : '';
    if (F.legacy && !F.note) F.note = F.legacy;
    // keep-apart rules from both sides; saving stores the full list on this med
    F.apart = core.apartRules(med.id).map(r => ({ id: r.id, gap: r.gap }));
    F.apPick = { id: '', gap: 0 };
    F.limsOpen = core.hasLimits(med) || F.apart.length > 0;
    return F;
  }
  const used = new Set(core.S.meds.map(m => m.color));
  return { name: '', amt: '', unit: '', max: '', minGap: 0, apart: [], apPick: { id: '', gap: 0 }, legacy: '', limsOpen: false, note: '', form: 'Tablet', color: core.COLORS.find(c => !used.has(c)) || core.COLORS[0], mode: 'times', times: ['08:00'],
    every: { n: 8, unit: 'h' }, from: '08:00', until: '22:00', days: [0, 1, 2, 3, 4, 5, 6], end: '', endOn: false };
}
// Amount / max fields: '' is "not set" (0); a positive number with at most 2 decimals; a comma reads as a point. NaN = bad.
function parseAmt(s) {
  s = String(s ?? '').trim().replace(',', '.');
  if (!s) return 0;
  return /^(\d+(\.\d{1,2})?|\.\d{1,2})$/.test(s) && Number(s) > 0 ? Number(s) : NaN;
}
const amtOk = F => parseAmt(F.amt) > 0 && !!F.unit;
// What the form would save, in the shape core expects (also used by planCheck / suggestTimes).
function formData(F) {
  const a = parseAmt(F.amt), ok = amtOk(F), mx = parseAmt(F.max);
  const keepLegacy = F.legacy && !F.note.includes(F.legacy) ? F.legacy : '';
  return {
    name: F.name.trim(), note: F.note.trim(), form: F.form, color: F.color, mode: F.mode,
    amount: ok ? a : 0, unit: ok ? F.unit : '', dose: ok ? '' : keepLegacy,
    maxDay: ok && mx > 0 ? mx : 0, minGap: F.minGap,
    apart: F.apart.filter(r => core.medById(r.id)).map(r => ({ ...r })),
    times: [...F.times], every: { n: F.every.n, unit: F.every.unit }, from: F.from, until: F.until, days: [...F.days],
    end: F.endOn ? F.end : ''
  };
}
function limSum(F) {
  const d = formData(F);
  const rules = d.apart.map(r => `${core.gapText(r.gap)} ${L('from', 'après')} ${core.medById(r.id).name}`);
  return [limText({ maxDay: d.maxDay, unit: d.unit, minGap: d.minGap }), ...rules].filter(Boolean).join(', ') || NONE_SET;
}
const intervalTimes = F => toMin(F.until) > toMin(F.from) ? core.timesOf({ mode: 'every', every: F.every, from: F.from, until: F.until }) : [];
const planTimes = F => F.mode === 'times' ? [...F.times].sort() : F.mode === 'every' ? intervalTimes(F) : [];
function summaryText(F) {
  const sl = intervalTimes(F);
  if (!sl.length) return L('Until has to be later than From.', '« Jusqu’à » doit venir après « De ».');
  const list = sl.length > 6 ? sl.slice(0, 4).join(', ') + ' ... ' + sl[sl.length - 1] : sl.join(', ');
  return L(`${plural(sl.length, 'gumball')} a day: ${list}`, `${plural(sl.length, 'boule', 'boules')} par jour : ${list}`);
}
// Every gap shorter than the minimum, in day order, the overnight wrap last.
function shortGaps(times, gap) {
  const t = times.map(toMin).sort((a, b) => a - b), out = [];
  if (t.length < 2 || !gap) return out;
  t.forEach((a, i) => {
    const wrap = i === t.length - 1, b = wrap ? t[0] + 1440 : t[i + 1];
    if (b - a < gap) out.push({ a: fromMin(a), b: fromMin(b % 1440), apart: b - a, wrap });
  });
  return out;
}
// A suggestion that the Every X stepper can draw exactly, or null.
function asEvery(sug) {
  if (sug.length < 2) return null;
  const m = sug.map(toMin), d = m[1] - m[0];
  if (!m.every((x, i) => !i || x - m[i - 1] === d)) return null;
  const every = d % 60 === 0 && d / 60 >= 1 && d / 60 <= 12 ? { n: d / 60, unit: 'h' } : d % 5 === 0 && d >= 5 && d <= 240 ? { n: d, unit: 'm' } : null;
  if (!every) return null;
  const G = { every, from: sug[0], until: sug[sug.length - 1] };
  return intervalTimes(G).join() === sug.join() ? G : null;
}
// The live schedule check: null when there is nothing to say.
function chkModel(F) {
  if (F.mode === 'asneeded') return null;
  const data = formData(F);
  if (!data.maxDay && !data.minGap && !data.apart.length) return null;
  const probs = core.planCheck(data);
  if (!probs.length) return null;
  const u = data.unit, lines = [];
  const mx = probs.find(p => p.type === 'max');
  const oneOver = mx && mx.amount > mx.max + 1e-9;
  if (oneOver) lines.push(L(`One dose is <b>${E(amt(mx.amount, u))}</b>, more than your <b>${E(amt(mx.max, u))}</b> max. Check the amount or the max.`,
    `Une prise fait <b>${E(amt(mx.amount, u))}</b>, plus que ton max de <b>${E(amt(mx.max, u))}</b>. Vérifie la quantité ou le max.`));
  else if (mx) lines.push(L(`${mx.count} doses &times; ${E(amt(mx.amount, u))} = <b>${E(amt(mx.total, u))}</b>, over your <b>${E(amt(mx.max, u))}</b> max.`,
    `${mx.count} prises &times; ${E(amt(mx.amount, u))} = <b>${E(amt(mx.total, u))}</b>, au-dessus de ton max de <b>${E(amt(mx.max, u))}</b>.`));
  const gaps = probs.some(p => p.type === 'gap') ? shortGaps(planTimes(F), data.minGap) : [];
  const facts = gaps.map(g => g.wrap
    ? L(`<b>${g.a}</b> tonight and <b>${g.b}</b> tomorrow are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`,
      `<b>${g.a}</b> ce soir et <b>${g.b}</b> demain ne sont qu’à <b>${durText(g.apart)}</b> d’écart. Ton écart minimum est de <b>${core.gapText(data.minGap)}</b>.`)
    : L(`<b>${g.a}</b> and <b>${g.b}</b> are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`,
      `<b>${g.a}</b> et <b>${g.b}</b> ne sont qu’à <b>${durText(g.apart)}</b> d’écart. Ton écart minimum est de <b>${core.gapText(data.minGap)}</b>.`));
  // keep-apart clashes: one per other medication, the worst one
  const aps = probs.filter(p => p.type === 'apart');
  aps.forEach(p => facts.push(p.apart
    ? L(`<b>${p.a}</b> is only <b>${durText(p.apart)}</b> from ${E(p.other)} at <b>${p.b}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart.`,
      `<b>${p.a}</b> n’est qu’à <b>${durText(p.apart)}</b> de ${E(p.other)} à <b>${p.b}</b>. Garde <b>${core.gapText(p.gap)}</b> entre les deux.`)
    : L(`<b>${p.a}</b> is at the same time as ${E(p.other)}. Keep them <b>${core.gapText(p.gap)}</b> apart.`,
      `<b>${p.a}</b> tombe en même temps que ${E(p.other)}. Garde <b>${core.gapText(p.gap)}</b> entre les deux.`)));
  const shown = facts.slice(0, 3 - lines.length);   // at most 3 fact lines, then the "+N more" line
  lines.push(...shown);
  const rest = facts.length - shown.length;
  if (rest) lines.push(!aps.length ? L(`+${rest} more ${rest === 1 ? 'gap' : 'gaps'} too short`, `+${rest} ${rest === 1 ? 'autre écart trop court' : 'autres écarts trop courts'}`)
    : L(`+${rest} more too close`, `+${rest} ${rest === 1 ? 'autre trop proche' : 'autres trop proches'}`));
  let sug = null;
  if (!oneOver) {
    const s = F.mode === 'every' && toMin(F.until) > toMin(F.from) ? core.suggestTimes(data, F.from, F.until) : core.suggestTimes(data);
    if (s.length && !core.planCheck({ ...data, mode: 'times', times: s }).length) sug = s;
  }
  return { lines, sug };
}
const chipsHtml = (times, fresh, stagger) => times.map((t, i) => `<button type="button" class="chip sq${t === fresh || stagger ? ' is-new' : ''}" data-act="rmtime" data-t="${t}" data-fid="time-${t}" aria-label="${L('Remove', 'Retirer')} ${t}"${stagger ? ` style="animation-delay:${i * 60}ms"` : ''}>${t}${I.xRed}</button>`).join('');

// "Keep apart from": rules as removable chips, then pick another medication + a gap. Works in every mode.
function apartHtml(F, selfId, fresh) {
  const rules = F.apart.filter(r => core.medById(r.id));
  const others = core.S.meds.filter(m => m.id !== selfId && !rules.some(r => r.id === m.id));
  const chips = rules.length ? `<div class="chips aprules">${rules.map(r => {
    const name = core.medById(r.id).name, g = core.gapText(r.gap);
    return `<button type="button" class="chip aprule sq${r.id === fresh ? ' is-new' : ''}" data-act="aprm" data-id="${E(r.id)}" data-fid="aprm-${E(r.id)}" aria-label="${E(L(`Remove rule: ${g} from ${name}`, `Retirer la règle : ${g} d’écart avec ${name}`))}"><span class="aprule__n">${E(name)}</span><span class="aprule__g">&middot; ${g}</span>${I.xRed}</button>`;
  }).join('')}</div>` : '';
  let add;
  if (!core.S.meds.some(m => m.id !== selfId)) add = `<p class="slip">${L('Add the other medication first, then come back.', 'Ajoute d’abord l’autre médicament, puis reviens ici.')}</p>`;
  else if (!others.length) add = `<p class="help">${L('Every other medication already has a rule here.', 'Tous les autres médicaments ont déjà leur règle ici.')}</p>`;
  else {
    const pick = F.apPick;
    if (pick.id && !others.some(m => m.id === pick.id)) pick.id = '';
    add = `<div class="apadd">
      <label class="sr-only" for="f-apmed">${L('Medication to keep apart from', 'Médicament à espacer')}</label>
      <span class="select"><select id="f-apmed" class="input" data-fid="f-apmed" aria-describedby="e-apart"><option value="">${L('Pick a medication', 'Choisis un médicament')}</option>${others.map(m => `<option value="${E(m.id)}"${m.id === pick.id ? ' selected' : ''}>${E(m.name)}${m.paused ? L(' (napping)', ' (en pause)') : ''}</option>`).join('')}</select></span>
      <div class="apadd__row"><label class="sr-only" for="f-apgap">${L('Gap between them', 'Écart entre les deux')}</label>
        <span class="select"><select id="f-apgap" class="input" data-fid="f-apgap" aria-describedby="e-apart"><option value="0">${L('Gap', 'Écart')}</option>${core.APART_GAPS.map(g => `<option value="${g}"${g === pick.gap ? ' selected' : ''}>${L(`${core.gapText(g)} apart`, `${core.gapText(g)} d’écart`)}</option>`).join('')}</select></span>
        <button type="button" class="btn btn--sm btn--yellow sq" data-act="apadd" data-fid="apadd">${L('Add rule', 'Ajouter la règle')}</button></div>
      <p class="err" id="e-apart" hidden>${L('Pick a medication and a gap.', 'Choisis un médicament et un écart.')}</p></div>`;
  }
  return `<fieldset class="lims__gap apart" aria-describedby="h-apart"><legend class="label">${L('Keep apart from', 'Espacer de')}</legend>
    <p class="help" id="h-apart" style="margin-top:0">${L('Some pairs need space, like a probiotic and an antibiotic. Copy the gap from the leaflet or your doctor. It works both ways.', 'Certains duos ont besoin d’air, comme un probiotique et un antibiotique. Recopie l’écart de la notice ou de ton médecin. Ça marche dans les deux sens.')}</p>
    ${chips}${add}</fieldset>`;
}

function limsHtml(F, selfId) {
  return `<section class="lims" data-lims>
    <button type="button" class="lims__hd" aria-expanded="${F.limsOpen}" aria-controls="lims-body" data-act="lims" data-fid="lims">
      <span class="ic" aria-hidden="true">${SHIELD}</span>
      <span class="lims__t">${L('Safety limits', 'Limites de sécurité')}<small data-limsum>${NONE_SET}</small><small data-limsum2 hidden>${L('As-needed meds are where limits earn their keep.', 'C’est sur les médicaments au besoin que les limites servent le plus.')}</small></span>
      <svg class="lims__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    </button>
    <div class="lims__body" id="lims-body"${F.limsOpen ? '' : ' hidden'}>
      <p class="help" style="margin-top:0">${L('Copy these from the leaflet or from your doctor. Pillbell never suggests a number.', 'Recopie-les de la notice ou de ton médecin. Pillbell ne suggère jamais de chiffre.')}</p>
      <label class="label" for="f-max">${L('Max per day', 'Max par jour')}</label>
      <div class="lims__max">
        <input id="f-max" class="input" type="text" inputmode="decimal" autocomplete="off" value="${E(F.max)}" data-fid="f-max" aria-describedby="lims-unit h-max e-max e-maxlow">
        <span class="lims__unit" id="lims-unit" data-limunit></span>
      </div>
      <p class="help" id="h-max">${L('Counted over any 24 hours, not just since midnight.', 'Compté sur 24 heures glissantes, pas seulement depuis minuit.')}</p>
      <p class="err" id="e-max" hidden>${L('Numbers only, like 400 or 2.5.', 'Des chiffres seulement, comme 400 ou 2,5.')}</p>
      <p class="err" id="e-maxlow" hidden>${L("That's less than one dose. Double-check the leaflet.", 'C’est moins qu’une prise. Revérifie la notice.')}</p>
      <fieldset class="lims__gap">
        <legend class="label">${L('Min time between doses', 'Écart minimum entre deux prises')}</legend>
        <div class="chips gapchips">${core.GAPS.map(g => `<label class="chip"><input class="sr-only" type="radio" name="gap" value="${g}" data-fid="gap-${g}"${F.minGap === g ? ' checked' : ''}>${g ? core.gapText(g) : L('None', 'Aucun')}</label>`).join('')}</div>
      </fieldset>
      <div data-apart>${apartHtml(F, selfId)}</div>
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
    el.innerHTML = `<div class="app sheet${re ? '' : ' enter'}"><header class="fhd"><a class="xbtn sq" href="#/meds" aria-label="${L('Close', 'Fermer')}">${I.x}</a><h1 class="title">${L('Edit gumball', 'Modifier la boule')}</h1></header>
      <div class="pg fpg"><p class="sub" style="margin-top:12px">${L("That medication isn't in the machine any more.", 'Ce médicament n’est plus dans la machine.')}</p><p style="margin-top:16px"><a class="btn btn--yellow" href="#/meds">${L('Back to My meds', 'Retour à Mes médicaments')}</a></p></div></div>`;
    return;
  }
  const today = core.ymd(new Date());
  const prn = F.mode === 'asneeded';
  el.innerHTML = `<div class="app sheet${re ? '' : ' enter'}">
  <header class="fhd"><a class="xbtn sq" href="${FORM.returnTo}" aria-label="${L('Close without saving', 'Fermer sans enregistrer')}" data-fid="close">${I.x}</a><h1 class="title">${id ? L('Edit gumball', 'Modifier la boule') : L('New gumball', 'Nouvelle boule')}</h1></header>
  <form class="pg fpg" id="medform" novalidate data-scroll>
    <div class="frow1"><span class="gumball pball" aria-hidden="true" style="--c:${E(F.color)}"></span>
      <div class="grow"><label class="label" for="f-name" style="margin-top:0">${L('Name', 'Nom')}</label>
        <input id="f-name" class="input" name="name" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="${L('e.g. Amoxicillin', 'ex. Amoxicilline')}" value="${E(F.name)}" data-fid="f-name" aria-describedby="e-name">
        <p class="err" id="e-name" hidden>${L('Give it a name so you know what to gulp.', 'Donne-lui un nom pour savoir ce que tu avales.')}</p></div></div>
    <div class="two two--amt">
      <div><label class="label" for="f-amt">${L('Amount', 'Quantité')}</label>
        <input id="f-amt" class="input" name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="400" value="${E(F.amt)}" data-fid="f-amt" aria-describedby="h-amt e-amt"></div>
      <div><label class="label" for="f-unit">${L('Unit', 'Unité')}</label>
        <span class="select"><select id="f-unit" class="input" name="unit" data-fid="f-unit" aria-describedby="h-amt e-unit">
          <option value="">${L('None', 'Aucune')}</option>${core.UNITS.map(u => `<option value="${u}"${F.unit === u ? ' selected' : ''}>${E(core.unitLabel(u, 1))}</option>`).join('')}
        </select></span></div>
    </div>
    <p class="help" id="h-amt">${L('Optional. Fill both to use Safety limits.', 'Facultatif. Remplis les deux pour utiliser les Limites de sécurité.')}</p>
    <p class="err" id="e-amt" hidden>${L('Numbers only, like 400 or 2.5.', 'Des chiffres seulement, comme 400 ou 2,5.')}</p>
    <p class="err" id="e-unit" hidden>${L('Pick a unit for that amount.', 'Choisis une unité pour cette quantité.')}</p>
    ${F.legacy ? `<p class="warn">${L(`Your old dose said "${E(F.legacy)}". Pop it into Amount and Unit, or keep it in the Note.`, `Ton ancienne dose disait « ${E(F.legacy)} ». Glisse-la dans Quantité et Unité, ou garde-la dans la Note.`)}</p>` : ''}
    <label class="label" for="f-note">Note</label>
    <input id="f-note" class="input" name="note" maxlength="120" autocomplete="off" placeholder="${L('With food', 'Pendant le repas')}" value="${E(F.note)}" data-fid="f-note">
    <span class="label" id="l-form">${L('Form', 'Forme')}</span>
    ${segHtml('form', L('Form', 'Forme'), FORMS_OPTS(), F.form)}
    <span class="label">${L('Gumball colour', 'Couleur de la boule')}</span>
    <div class="colours" role="group" aria-label="${L('Gumball colour', 'Couleur de la boule')}">${core.COLORS.map(c => `<button type="button" class="colour" data-act="colour" data-c="${c}" data-fid="col-${c}" aria-label="${COLOUR_NAMES[c] || c}" aria-pressed="${c === F.color}"><span class="gumball" style="--c:${c}"></span></button>`).join('')}</div>
    <span class="label">${L('Schedule', 'Horaires')}</span>
    ${segHtml('mode', L('Schedule', 'Horaires'), [['times', L('Set times', 'Heures fixes')], ['every', L('Every X', 'Toutes les X')], ['asneeded', L('As needed', 'Au besoin')]], F.mode)}
    <div data-wrap="times"${F.mode === 'times' ? '' : ' hidden'}>
      <div class="chips" data-chips>${chipsHtml(F.times)}<span class="addtime"><button type="button" class="chip chip--add sq" data-act="addtime" data-fid="addtime">${L('+ Add time', '+ Ajouter une heure')}</button><input type="time" class="addtime__in" tabindex="-1" aria-hidden="true" data-addtime></span></div>
      <div class="addrow" data-addrow hidden><label class="sr-only" for="f-addtime">${L('New time', 'Nouvelle heure')}</label><input id="f-addtime" type="time" class="input" value="12:00"><button type="button" class="btn btn--sm btn--yellow" data-act="addconfirm">${L('Add', 'Ajouter')}</button></div>
      <p class="err" id="e-times" hidden>${L('Add at least one time.', 'Ajoute au moins une heure.')}</p>
    </div>
    <div data-wrap="every"${F.mode === 'every' ? '' : ' hidden'}>
      <div class="stepper"><span class="stepper__lbl">${L('Every', 'Toutes les')}</span>
        <button type="button" class="rb sq" data-act="dec" aria-label="${L('Less often', 'Moins souvent')}" data-fid="dec">-</button>
        <span class="stepper__v" aria-live="polite" data-ev>${F.every.n}</span>
        <button type="button" class="rb sq" data-act="inc" aria-label="${L('More often', 'Plus souvent')}" data-fid="inc">+</button>
        <button type="button" class="chip sq" data-act="unit" data-fid="unit" data-unit aria-label="${unitAria(F)}">${unitBtn(F)}</button></div>
      <div class="two"><div><label class="label" for="f-from">${L('From', 'De')}</label><input id="f-from" class="input" type="time" value="${F.from}" data-fid="f-from"></div>
        <div><label class="label" for="f-until">${L('Until', 'Jusqu’à')}</label><input id="f-until" class="input" type="time" value="${F.until}" data-fid="f-until"></div></div>
      <p class="slip" aria-live="polite" data-summary>${E(summaryText(F))}</p>
    </div>
    <div data-wrap="prn"${prn ? '' : ' hidden'}>
      <p class="slip">${L('No schedule, so it stays out of your calendar. It waits On the side on Today, next to an "I took one" button.', 'Pas d’horaire, donc pas de place dans ton calendrier. Il t’attend En extra sur Aujourd’hui, à côté d’un bouton « J’en ai pris un ».')}</p>
    </div>
    <div data-chkbox role="status" aria-live="polite"></div>
    ${limsHtml(F, id)}
    <div data-wrap="days"${prn ? ' hidden' : ''}>
      <span class="label">${L('Repeat on', 'Jours')}</span>
      <div class="days" role="group" aria-label="${L('Repeat days', 'Jours de prise')}" data-days>${DAY_ORDER.map(d => `<button type="button" class="day sq" data-act="day" data-d="${d}" data-fid="day-${d}" aria-label="${cap(DAY_FULL[d])}" aria-pressed="${F.days.includes(d)}">${cap(DAY_FULL[d])[0]}</button>`).join('')}</div>
      <p class="err" id="e-days" hidden>${L('Pick at least one day.', 'Choisis au moins un jour.')}</p>
    </div>
    <span class="label">${L('Course ends', 'Fin du traitement')}</span>
    ${segHtml('ends', L('Course ends', 'Fin du traitement'), [['ongoing', L('Ongoing', 'En continu')], ['date', L('On a date', 'À une date')]], F.endOn ? 'date' : 'ongoing')}
    <div data-wrap="end"${F.endOn ? '' : ' hidden'}><label class="label" for="f-end">${L('Last day', 'Dernier jour')}</label><input id="f-end" class="input" type="date" min="${today}" value="${E(F.end)}" data-fid="f-end"><p class="err" id="e-end" hidden>${L('Pick the last day.', 'Choisis le dernier jour.')}</p></div>
    <p class="help" data-endhelp>${F.endOn ? END_HELP : KEEP_GOING}</p>
    ${id ? `<div class="delzone" data-del>${delHtml(F)}</div>` : ''}
  </form>
  <footer class="ffoot"><button type="submit" form="medform" class="btn btn--primary btn--block sq" data-save data-fid="save">${id ? L('Save changes', 'Enregistrer') : L('Load it in', 'Charger la boule')}</button></footer>
</div>`;
  const r = el.querySelector('.app'), form = r.querySelector('form');
  let session = null;   // the chip added by the current time-picker session
  let failing = false;  // the schedule check currently says no

  const $ = s => r.querySelector(s);
  const show = (s, on) => { const n = $(s); if (n) n.hidden = !on; };
  const refreshEvery = () => {
    $('[data-ev]').textContent = F.every.n;
    const u = $('[data-unit]'); u.textContent = unitBtn(F);
    u.setAttribute('aria-label', unitAria(F));
    const bad = F.mode === 'every' && !intervalTimes(F).length, sum = $('[data-summary]');
    sum.textContent = summaryText(F); sum.classList.toggle('is-bad', bad);
    const save = $('[data-save]'); save.disabled = bad;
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
    show('[data-wrap="days"]', v !== 'asneeded');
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
    $('[data-limunit]').textContent = ok ? L(`${unitWord(F.unit)} in 24 h`, `${unitWord(F.unit)} en 24 h`) : L('Pick an amount and unit first', 'Choisis d’abord quantité et unité');
    show('#h-max', ok);
    if (!ok) { maxIn.classList.remove('is-bad'); show('#e-max', false); }
    show('#e-maxlow', ok && mx > 0 && a > 0 && mx < a - 1e-9);
    r.querySelectorAll('.gapchips input').forEach(i => { i.checked = Number(i.value) === F.minGap; });
  };
  const refreshFoot = () => {
    const btn = $('[data-save]'), note = $('#save-note');
    if (failing && !note) {
      btn.insertAdjacentHTML('beforebegin', `<p class="ffoot__note" id="save-note"><span class="chk__ic" aria-hidden="true">!</span>${L('These times break your limits. You can still save.', 'Ces heures dépassent tes limites. Tu peux quand même enregistrer.')}</p>`);
      btn.setAttribute('aria-describedby', 'save-note');
    } else if (!failing && note) { note.remove(); btn.removeAttribute('aria-describedby'); }
    btn.textContent = failing ? L('Save anyway', 'Enregistrer quand même') : id ? L('Save changes', 'Enregistrer') : L('Load it in', 'Charger la boule');
  };
  const refreshChk = () => {
    const box = $('[data-chkbox]'), model = chkModel(F);
    failing = !!model;
    let html = '';
    if (FORM.chkOk && !model) {
      html = `<div class="chk chk--ok" data-chk><div class="chk__hd"><span class="tag tag--ok stamp">${L('SORTED', 'RÉGLÉ')}</span><p class="chk__t">${E(FORM.chkOk)}</p></div>
        <button type="button" class="ac sq" data-act="unfix" data-fid="unfix">${L('Put my times back', 'Remettre mes heures')}</button></div>`;
    } else if (model) {
      FORM.chkOk = null;
      html = `<div class="chk" data-chk><div class="chk__hd"><span class="chk__ic" aria-hidden="true">!</span>
          <div><p class="eyebrow eyebrow--red">${L('Schedule check', 'Vérif des horaires')}</p><p class="chk__t">${L('These times break your limits.', 'Ces heures dépassent tes limites.')}</p></div></div>
        <ul class="chk__facts">${model.lines.map(l => `<li>${l}</li>`).join('')}</ul>
        ${model.sug ? `<div class="chk__fix"><button type="button" class="btn btn--sm btn--yellow sq" data-act="fixit" data-fid="fixit" aria-describedby="chk-sug">${L('Fix it for me', 'Arrange-moi ça')}</button>
          <p class="chk__sug" id="chk-sug">${L('Makes it', 'Ça donne')} ${model.sug.join(', ')}</p></div>` : ''}</div>`;
    }
    if (box.dataset.html !== html) {
      const was = box.dataset.html;
      box.innerHTML = html; box.dataset.html = html;
      if (html && !was) box.firstElementChild.classList.add('rise');
    }
    refreshFoot();
  };
  const refresh = () => { refreshEvery(); refreshLims(); refreshChk(); };
  const renderApart = fresh => { $('[data-apart]').innerHTML = apartHtml(F, id, fresh); };
  // any edit of times or limits: the "SORTED" card has done its job
  const edited = () => { FORM.chkOk = null; FORM.undo = null; refresh(); };
  const addTime = t => {
    if (!/^\d\d:\d\d$/.test(t)) return;
    if (session === t) return;
    if (session) F.times = F.times.filter(x => x !== session);
    if (F.times.includes(t)) { session = null; renderChips(); ctx.toast(L(`${t} is already on the list`, `${t} est déjà dans la liste`)); return; }
    F.times = [...F.times, t].sort(); session = t;
    renderChips(t); show('#e-times', false); edited();
  };
  const fixIt = () => {
    const model = chkModel(F); if (!model?.sug) return;
    const sug = model.sug;
    FORM.undo = { mode: F.mode, times: [...F.times], every: { ...F.every }, from: F.from, until: F.until };
    const ev = F.mode === 'every' ? asEvery(sug) : null;
    if (ev) {
      F.every = ev.every; F.from = ev.from; F.until = ev.until;
      $('#f-from').value = F.from; $('#f-until').value = F.until;
      FORM.chkOk = `${sug.join(', ')}. ${L('All inside your limits.', 'Tout rentre dans tes limites.')}`;
    } else {
      const switched = F.mode !== 'times';
      F.mode = 'times'; F.times = [...sug];
      FORM.chkOk = `${switched ? `${L('Switched to set times:', 'Passé en heures fixes :')} ${sug.join(', ')}` : sug.join(', ')}. ${L('All inside your limits.', 'Tout rentre dans tes limites.')}`;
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
  const apPicked = t => {
    if (t.id === 'f-apmed') F.apPick.id = t.value; else F.apPick.gap = Number(t.value);
    if (core.medById(F.apPick.id) && F.apPick.gap) show('#e-apart', false);
  };
  const checkNum = (inp, errSel) => {
    const bad = !inp.disabled && Number.isNaN(parseAmt(inp.value));
    inp.classList.toggle('is-bad', bad); show(errSel, bad);
    return bad;
  };
  refresh();

  r.addEventListener('click', e => {
    const segB = e.target.closest('[data-seg] button');
    if (segB) {
      const seg = segB.closest('[data-seg]'), v = segB.dataset.v, name = seg.dataset.seg;
      setSeg(seg, v);
      if (name === 'form') F.form = v;
      if (name === 'mode') {
        F.mode = v; showMode();
        if (v === 'asneeded' && !FORM.autoLims) { FORM.autoLims = true; setLimsOpen(true); }
        edited();
      }
      if (name === 'ends') {
        F.endOn = v === 'date'; show('[data-wrap="end"]', F.endOn);
        $('[data-endhelp]').textContent = F.endOn ? END_HELP : KEEP_GOING;
      }
      return;
    }
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'colour') {
      F.color = t.dataset.c;
      r.querySelectorAll('.colour').forEach(b => b.setAttribute('aria-pressed', String(b === t)));
      const p = $('.pball'); p.style.setProperty('--c', F.color); replay(p, 'squash');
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
    else if (act === 'aprm') {
      const rid = t.dataset.id, name = core.medById(rid)?.name || '';
      const i = F.apart.findIndex(x => x.id === rid);
      const done = () => {
        F.apart = F.apart.filter(x => x.id !== rid); renderApart(); edited();
        const chipsLeft = r.querySelectorAll('[data-act="aprm"]');
        (chipsLeft[Math.min(i, chipsLeft.length - 1)] || $('#f-apmed') || $('[data-act="lims"]'))?.focus({ preventScroll: true });
        say(L(`Rule removed: ${name}.`, `Règle retirée : ${name}.`));
      };
      if (rm()) done(); else { t.classList.add('leaving'); setTimeout(done, 220); }
    } else if (act === 'apadd') {
      const pick = F.apPick, other = core.medById(pick.id);
      if (!other || !core.APART_GAPS.includes(pick.gap)) {
        show('#e-apart', true); replay(t, 'nope');
        $(other ? '#f-apgap' : '#f-apmed')?.focus({ preventScroll: true });
        return;
      }
      F.apart = [...F.apart, { id: other.id, gap: pick.gap }]; F.apPick = { id: '', gap: 0 };
      renderApart(other.id); edited();
      ($('#f-apmed') || $(`[data-fid="aprm-${CSS.escape(other.id)}"]`))?.focus({ preventScroll: true });
      say(L(`Added: keep ${core.gapText(pick.gap)} from ${other.name}.`, `Ajouté : ${core.gapText(pick.gap)} d’écart avec ${other.name}.`));
    }
    else if (act === 'fixit') fixIt();
    else if (act === 'unfix') unfix();
    else if (act === 'askdel') { FORM.confirmDel = true; $('[data-del]').innerHTML = delHtml(F); $('[data-act="keep"]').focus(); }
    else if (act === 'keep') { FORM.confirmDel = false; $('[data-del]').innerHTML = delHtml(F); $('[data-act="askdel"]').focus(); }
    else if (act === 'dodel') {
      const name = med.name; FORM.key = ''; FORM.confirmDel = false;
      core.removeMed(id); ctx.toast(L(`${name} is out of the machine.`, `${name} est sorti de la machine.`)); ctx.go('#/meds');
    }
  });
  r.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'f-name') { F.name = t.value; if (t.value.trim()) { t.classList.remove('is-bad'); show('#e-name', false); } }
    else if (t.id === 'f-note') F.note = t.value;
    else if (t.id === 'f-amt') {
      F.amt = t.value;
      if (!Number.isNaN(parseAmt(t.value))) { t.classList.remove('is-bad'); show('#e-amt', false); }
      if (!parseAmt(t.value) || F.unit) { $('#f-unit').classList.remove('is-bad'); show('#e-unit', false); }
      edited();
    } else if (t.id === 'f-unit') {
      F.unit = t.value;
      if (F.unit) { t.classList.remove('is-bad'); show('#e-unit', false); }
      edited();
    } else if (t.id === 'f-max') {
      F.max = t.value;
      if (!Number.isNaN(parseAmt(t.value))) { t.classList.remove('is-bad'); show('#e-max', false); }
      edited();
    } else if (t.name === 'gap') { F.minGap = Number(t.value); edited(); }
    else if (t.id === 'f-from') { F.from = t.value; edited(); }
    else if (t.id === 'f-until') { F.until = t.value; edited(); }
    else if (t.id === 'f-end') { F.end = t.value; t.classList.remove('is-bad'); show('#e-end', false); }
    else if (t.id === 'f-apmed' || t.id === 'f-apgap') apPicked(t);
  });
  // Some browsers only fire change for select and radios
  r.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'f-unit' && F.unit !== t.value) { F.unit = t.value; edited(); }
    else if (t.name === 'gap' && F.minGap !== Number(t.value)) { F.minGap = Number(t.value); edited(); }
    else if (t.id === 'f-apmed' || t.id === 'f-apgap') apPicked(t);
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
    const mark = (inputSel, errSel, on) => { if (inputSel) $(inputSel)?.classList.toggle('is-bad', on); show(errSel, on); if (on) bad.push(inputSel || errSel); };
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
      ctx.toast(L('A couple of things are missing.', 'Il manque deux ou trois trucs.'));
      return;
    }
    const data = formData(F), stillFailing = !!chkModel(F);
    core.upsertMed(data, id || undefined);
    FORM.key = '';
    const cal = ctx.calState() === 'stale' ? CAL_STALE : '';
    ctx.toast(stillFailing ? L('Saved. Your limits still say no to these times.', 'Enregistré. Tes limites disent toujours non à ces heures.') + cal : id ? L('Changes saved.', 'Modifications enregistrées.') + cal : L(`${data.name} is loaded in.`, `${data.name} est dans la machine.`) + cal);
    ctx.go(FORM.returnTo);
  });
}
function delHtml(F) {
  if (!FORM.confirmDel) return `<button type="button" class="btn btn--danger-outline btn--block sq" style="font:700 16px var(--font-body);min-height:50px" data-act="askdel" data-fid="askdel">${L('Delete this medication', 'Supprimer ce médicament')}</button>`;
  return `<div class="confirm" role="alert"><p>${L(`Delete ${E(F.name || 'this medication')}? Its past doses leave Stats too.`, `Supprimer ${E(F.name || 'ce médicament')} ? Ses prises passées quittent aussi les Stats.`)}</p>
    <div class="btn-row"><button type="button" class="btn btn--sm btn--ghost sq" data-act="keep" data-fid="keep">${L('Keep it', 'Le garder')}</button><button type="button" class="btn btn--sm btn--danger sq" data-act="dodel" data-fid="dodel">${L('Delete', 'Supprimer')}</button></div></div>`;
}

// =====================================================================
// G04 MY MEDS
// =====================================================================
const MEDS = { confirm: null };
const pageMeds = page('meds', (el, arg, re) => {
  if (!re) MEDS.confirm = null;
  const meds = core.S.meds, today = core.ymd(new Date());
  const act = meds.filter(m => !core.isGraduated(m, today)), grad = meds.filter(m => core.isGraduated(m, today));
  const nap = act.filter(m => m.paused).length;
  const card = (m, i) => {
    const conf = MEDS.confirm === m.id;
    const lines = [
      [core.doseText(m), core.formLabel(m.form)].filter(Boolean).join(' - '),
      m.mode === 'asneeded' ? L('As needed', 'Au besoin') : core.scheduleText(m) + (m.days.length === 7 ? '' : ` - ${core.daysText(m.days)}`),
      limText(m) ? { lim: limText(m) } : '',
      m.note,
      m.end ? `${L('Last day', 'Dernier jour :')} ${fmtDate(m.end)}` : L('Ongoing', 'En continu')
    ].filter(Boolean);
    return `<article class="card mcard${re ? '' : ' rise'}" data-med="${E(m.id)}"${re ? '' : ` style="animation-delay:${Math.min(i, 10) * 60}ms"`}>
      <div class="mcard__top"><span class="gumball mball${m.paused ? ' gumball--napping' : ''}" aria-hidden="true" style="--c:${E(m.color)}">${m.paused ? 'zz' : ''}</span>
        <div class="mcard__body"><div class="mcard__name"><h2>${E(m.name)}</h2><span class="tag ${m.paused ? 'tag--later' : 'tag--ok'}">${m.paused ? L('NAPPING', 'EN PAUSE') : L('ACTIVE', 'ACTIF')}</span></div>
        ${lines.map(l => l.lim ? `<p class="mcard__line mcard__lim">${SHIELD}${E(l.lim)}</p>` : `<p class="mcard__line">${E(l)}</p>`).join('')}</div></div>
      ${conf ? `<div class="confirm" role="alert"><p>${L(`Say goodbye to ${E(m.name)}? Its past doses leave Stats too.`, `Dire au revoir à ${E(m.name)} ? Ses prises passées quittent aussi les Stats.`)}</p>
          <div class="btn-row"><button class="ac sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">${L('Keep it', 'Le garder')}</button><button class="ac sq" style="background:var(--red-deep);color:#fff" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">${L('Remove', 'Retirer')}</button></div></div>`
        : `<div class="mcard__acts"><a class="ac sq" href="#/edit/${encodeURIComponent(m.id)}" aria-label="${L('Edit', 'Modifier')} ${E(m.name)}" data-fid="edit-${E(m.id)}">${L('Edit', 'Modifier')}</a>
          <button class="ac sq" data-act="nap" data-id="${E(m.id)}" data-fid="nap-${E(m.id)}" aria-label="${m.paused ? L('Resume', 'Réactiver') : L('Pause', 'Mettre en pause')} ${E(m.name)}">${m.paused ? L('Wake up', 'Réactiver') : L('Nap', 'Pause')}</button><span class="sp"></span>
          <button class="ac ac--danger sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="${L('Remove', 'Retirer')} ${E(m.name)}">${L('Remove', 'Retirer')}</button></div>`}
    </article>`;
  };
  const gradCard = m => `<div class="grad" data-med="${E(m.id)}"><div class="grad__row">
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="22" r="15" fill="${E(m.color)}" stroke="#1D2340" stroke-width="3"/><path d="M6 12l14-7 14 7-14 7z" fill="#1D2340"/><path d="M30 13v8" stroke="#1D2340" stroke-width="2.5" stroke-linecap="round"/></svg>
      <div style="flex:1;min-width:0"><div class="grad__name">${E(m.name)}</div><div class="mcard__line">${L('Finished', 'Terminé le')} ${fmtDate(m.end)}</div></div>
      ${MEDS.confirm === m.id ? '' : `<button class="iconbtn sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="${E(L(`Clear ${m.name} from graduated`, `Retirer ${m.name} des diplômés`))}">${I.trash}</button>`}</div>
      ${MEDS.confirm === m.id ? `<div class="confirm" role="alert"><p>${L(`Clear ${E(m.name)}? Its past doses leave Stats too.`, `Effacer ${E(m.name)} ? Ses prises passées quittent aussi les Stats.`)}</p><div class="btn-row"><button class="ac sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">${L('Keep it', 'Le garder')}</button><button class="ac sq" style="background:var(--red-deep);color:#fff" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">${L('Clear', 'Effacer')}</button></div></div>` : ''}</div>`;
  el.innerHTML = `<div class="app">
    <div class="pg${re ? '' : ' enter'}" data-scroll>
      <header class="mhd"><h1 class="title">${L('My meds', 'Mes médicaments')}</h1><p class="eyebrow" style="margin-top:2px">${L(`${act.length - nap} IN THE MACHINE - ${nap} NAPPING`, `${act.length - nap} DANS LA MACHINE - ${nap} EN PAUSE`)}</p></header>
      ${act.length ? act.map(card).join('') : `<div class="card emptycard${re ? '' : ' rise'}"><h2>${L('No flavours yet.', 'Aucun parfum pour l’instant.')}</h2><p>${L('Every medication gets its own gumball colour. Add one and it shows up here.', 'Chaque médicament a sa couleur de boule. Ajoutes-en un et il apparaît ici.')}</p></div>`}
      <a class="addcard sq" href="#/add">${I.plus}${L('Add a flavour', 'Ajouter un parfum')}</a>
      ${grad.length ? `<h2 class="eyebrow" style="margin-top:26px">${L('GRADUATED', 'DIPLÔMÉS')}</h2>${grad.map(gradCard).join('')}<p class="small" style="margin-top:8px">${L('Finished courses graduate here. They still count in Stats until you clear them.', 'Les traitements terminés décrochent leur diplôme ici. Ils comptent dans les Stats jusqu’à ce que tu les effaces.')}</p>` : ''}
    </div>${nav('meds')}</div>`;
  const r = el.querySelector('.app');
  placePill(r, 'meds', !re);
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, m = core.medById(id); if (!m) return;
    const redraw = focusSel => { ctx.go('#/meds'); if (focusSel) el.querySelector(focusSel)?.focus(); };
    if (t.dataset.act === 'nap') {
      core.setPaused(id, !m.paused);
      const cal = ctx.calState() === 'stale' ? CAL_STALE : '';
      ctx.toast(m.paused ? L(`${m.name} is napping.`, `${m.name} est en pause.`) + cal : L(`${m.name} is back in the machine.`, `${m.name} est de retour dans la machine.`) + cal);
    } else if (t.dataset.act === 'ask') { MEDS.confirm = id; redraw(`[data-fid="keep-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'keep') { MEDS.confirm = null; redraw(`[data-fid="ask-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'remove') {
      MEDS.confirm = null;
      const cardEl = t.closest('[data-med]');
      const done = () => { core.removeMed(id); ctx.toast(L(`${m.name} is out of the machine.`, `${m.name} est sorti de la machine.`)); };
      if (rm() || !cardEl) return done();
      const h = cardEl.offsetHeight;
      cardEl.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0, marginTop: '0px', paddingTop: '0px', paddingBottom: '0px', borderWidth: '0px', transform: 'scale(.92)' }],
        { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(done, done);
      cardEl.style.overflow = 'hidden';
    }
  });
});

// =====================================================================
// G05 STATS
// =====================================================================
const STATS = { days: 7, prevI: 0 };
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
  setTimeout(() => { el.textContent = to + '%'; }, ms + 250);   // lands on the real value even if frames are throttled
}
const pageStats = page('stats', (el, arg, re) => {
  function draw(anim, fromI) {
    const now = new Date(), wk = STATS.days === 7, R = core.rangeStats(STATS.days, now);
    const todayAll = core.dosesFor(now).length;
    let bars;
    if (wk) {
      bars = R.rows.map((r, j) => {
        const isToday = j === R.rows.length - 1, sched = isToday ? todayAll : r.total;
        return { label: r.date.toLocaleDateString(locale(), { weekday: 'narrow' }), full: cap(r.date.toLocaleDateString(locale(), { weekday: 'long' })), taken: r.taken, total: r.total, sched, isToday };
      });
    } else {
      bars = [0, 1, 2, 3].map(w => {
        const rows = R.rows.slice(w * 7, w * 7 + 7), isToday = w === 3;
        const taken = rows.reduce((a, r) => a + r.taken, 0), total = rows.reduce((a, r) => a + r.total, 0);
        const label = rows[0].date.toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
        return { label, full: L(`Week of ${label}`, `Semaine du ${label}`), taken, total, sched: total + (isToday ? todayAll - rows[6].total : 0), isToday };
      });
    }
    const rate = R.rate === null ? null : Math.round(R.rate * 100);
    const st = core.streak(now), best = bestStreak(now);
    const per = core.perMed(STATS.days, now);
    const i = wk ? 0 : 1;
    el.innerHTML = `<div class="app"><div class="pg${anim === 'intro' ? ' enter' : ''}" data-scroll>
      <h1 class="title" style="margin:0 2px">Stats</h1>
      <div class="seg" role="group" aria-label="${L('Period', 'Période')}" data-seg="period" style="--n:2;--i:${fromI ?? i};margin-top:12px"><span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" data-v="7" data-fid="p7" aria-pressed="${wk}">${L('Last 7 days', '7 derniers jours')}</button><button type="button" data-v="28" data-fid="p28" aria-pressed="${!wk}">${L('Last 4 weeks', '4 dernières semaines')}</button></div>
      <div class="stat-cards">
        <div class="card card--yellow${anim ? ' rise' : ''}"><p class="eyebrow" style="color:var(--ink)">${L('GULP RATE', 'TAUX DE GLOUPS')}</p>
          <p class="bignum${anim ? ' numpop' : ''}" data-rate>${rate === null ? '--' : (anim && !rm() ? '0%' : rate + '%')}</p>
          <p class="cap">${R.total ? L(`${R.taken} of ${R.total} due doses gulped`, `${R.taken} prises avalées sur ${R.total} prévues`) : L('No doses due yet.', 'Aucune prise prévue pour l’instant.')}</p></div>
        <div class="card card--navy${anim ? ' rise' : ''}" style="animation-delay:60ms"><p class="eyebrow" style="color:var(--ink-on-dark)">${L('STREAK', 'SÉRIE')}</p>
          <p class="streak"><span class="bignum${anim ? ' numpop' : ''}">${st}</span><span style="font-weight:700;font-size:15px">${st === 1 || (FR && st === 0) ? L('day', 'jour') : L('days', 'jours')}</span></p>
          <p class="cap" style="color:var(--ink-on-dark);font-weight:500">${L('Best so far:', 'Record :')} ${best}</p></div>
      </div>
      <section class="card chart${anim ? ' rise grow-in' : ''}" style="animation-delay:120ms" aria-label="${wk ? L('Daily doses chart', 'Graphique des prises par jour') : L('Weekly doses chart', 'Graphique des prises par semaine')}">
        <div class="chart__hd"><h2>${wk ? L('Gumballs per day', 'Boules par jour') : L('Gumballs per week', 'Boules par semaine')}</h2><span class="small">${L('taken of due', 'prises sur prévues')}</span></div>
        <div class="bars${wk ? '' : ' bars--4'}">${bars.map((b, j) => {
          const future = b.isToday && b.total === 0 && b.sched > 0, none = !b.sched;
          const v = b.total ? b.taken / b.total : 0, full = b.total && b.taken === b.total;
          const tip = L(`${b.full}: ${none ? 'no doses' : future ? 'still to come' : `${b.taken} of ${b.total} taken${b.isToday ? ', today so far' : ''}`}`,
            `${b.full} : ${none ? 'aucune prise' : future ? 'à venir' : `${b.taken} sur ${b.total} prises${b.isToday ? ', aujourd’hui pour l’instant' : ''}`}`);
          return `<div class="bar" role="img" aria-label="${E(tip)}"><div class="track${future ? ' track--future' : ''}${none ? ' track--none' : ''}">${v > 0 ? `<div class="fill ${full ? 'fill--full' : 'fill--part'}" style="--v:${v};animation-delay:${j * 70}ms"></div>` : ''}</div>
            <span class="bar__lbl${b.isToday ? ' is-today' : ''}" aria-hidden="true">${E(b.label)}</span><span class="bar__frac" aria-hidden="true">${none || future ? '-' : `${b.taken}/${b.total}`}</span></div>`;
        }).join('')}</div>
        <div class="legend"><span><i style="background:var(--red)"></i>${L('All gulped', 'Tout avalé')}</span><span><i style="background:var(--g-tangerine)"></i>${L('Some missed', 'Quelques oublis')}</span><span><i style="border-style:dashed;border-color:var(--future)"></i>${L('Still to come', 'À venir')}</span></div>
      </section>
      <section class="card flav${anim ? ' rise grow-in' : ''}" style="animation-delay:180ms"><h2>${L('By flavour', 'Par parfum')}</h2>
        ${per.length ? per.map((p, j) => { const v = p.total ? p.taken / p.total : 0; return `<div class="frow" role="img" aria-label="${E(L(`${p.med.name}: ${p.taken} of ${p.total} taken`, `${p.med.name} : ${p.taken} sur ${p.total} prises`))}">
          <div class="frow__top" aria-hidden="true"><span class="gumball dot" style="--c:${E(p.med.color)}"></span><span class="frow__name">${E(p.med.name)}</span><span class="frow__frac">${p.taken}/${p.total}</span></div>
          <div class="htrack" aria-hidden="true">${v > 0 ? `<div class="hfill${v < 1 ? ' hfill--part' : ''}" style="--v:${v};background:${E(p.med.color)};animation-delay:${300 + j * 80}ms"></div>` : ''}</div></div>`; }).join('')
          : `<p class="help" style="padding-bottom:10px">${L('Nothing counted yet. Doses show up here once they are due.', 'Rien de compté pour l’instant. Les prises arrivent ici une fois leur heure passée.')}</p>`}
      </section>
      ${core.S.meds.some(m => m.mode === 'asneeded') ? `<p class="fine">${L("As-needed meds aren't scored. They have no schedule to keep.", 'Les médicaments au besoin ne sont pas notés : ils n’ont pas d’horaire à tenir.')}</p>` : ''}
      <p class="fine">${L('Counted on this phone only. Nobody else sees your score.', 'Compté sur ce téléphone uniquement. Personne d’autre ne voit ton score.')}</p>
    </div>${nav('stats')}</div>`;
    const r = el.querySelector('.app');
    placePill(r, 'stats', anim === 'intro');
    if (fromI !== undefined && fromI !== i) nextFrame(() => r.querySelector('[data-seg]')?.style.setProperty('--i', i));
    if (anim && rate !== null) countUp(r.querySelector('[data-rate]'), rate);
    r.querySelector('[data-seg]').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const d = Number(b.dataset.v); if (d === STATS.days) return;
      const prev = STATS.days === 7 ? 0 : 1;
      STATS.days = d; draw('switch', prev);
      el.querySelector(`[data-fid="p${d}"]`)?.focus({ preventScroll: true });
    });
  }
  draw(re ? null : 'intro');
});

// =====================================================================
// G06 SETTINGS + first-run WELCOME
// =====================================================================
const SET = { howOpen: false, calOpen: false, confirm: null, file: null };
// The calendar: state tag, what it means, the button that matches it.
const CAL_TAG = { ok: `<span class="tag tag--ok">${L('UP TO DATE', 'À JOUR')}</span>`, stale: `<span class="tag tag--hold">${L('NEEDS UPDATING', 'À METTRE À JOUR')}</span>`, none: `<span class="tag tag--missed">${L('NOT ADDED', 'PAS AJOUTÉ')}</span>`, empty: `<span class="tag tag--later">${L('NOTHING YET', 'RIEN ENCORE')}</span>` };
// Notifications: web push from the Pillbell server, shown by the service worker even when the phone is locked.
const PUSH_TAG = { on: `<span class="tag tag--ok">${L('ON', 'ACTIVÉES')}</span>`, error: `<span class="tag tag--hold">${L('CHECK', 'À VÉRIFIER')}</span>`, denied: `<span class="tag tag--missed">${L('BLOCKED', 'BLOQUÉES')}</span>` };
function pushCardHtml() {
  const p = ctx.push.status(), on = p.state === 'on' || p.state === 'error', can = ['off', 'on', 'error', 'busy'].includes(p.state);
  return `<div class="card scard pushcard"><div class="srow"><span class="ic">${I.bell}</span><div class="srow__body">
      <div class="pushrow"><h3 id="push-h">Notifications ${PUSH_TAG[p.state] || ''}</h3>
        ${can ? `<button type="button" class="switch" role="switch" aria-checked="${on}" aria-labelledby="push-h" data-act="push" data-fid="push"${p.state === 'busy' ? ' disabled' : ''}><span></span></button>` : ''}</div>
      <p role="status">${E(p.line)}</p>
      ${on ? `<button class="btn btn--sm btn--ghost sq" style="margin-top:10px" data-act="pushtest" data-fid="pushtest">${I.bell}${L('Send a test', 'Envoyer un test')}</button>` : ''}
    </div></div></div>`;
}
function calCardHtml() {
  const st = core.calendarState();
  const txt = L({
    none: 'Your calendar rings even when your phone is locked, so every scheduled dose goes in as an event. Pillbell keeps track of what you took.',
    stale: 'Your meds changed since you added the file. Delete the Pillbell calendar, then add the new file.',
    ok: 'Your calendar has every scheduled dose and rings even when your phone is locked. Pillbell keeps track of what you took.',
    empty: 'Add a medication with set times and it can go in your calendar, which rings even when your phone is locked.'
  }, {
    none: 'Ton calendrier sonne même téléphone verrouillé : chaque prise prévue y entre comme un événement. Pillbell garde la trace de ce que tu as pris.',
    stale: 'Tes médicaments ont changé depuis que tu as ajouté le fichier. Supprime le calendrier Pillbell, puis ajoute le nouveau fichier.',
    ok: 'Ton calendrier a chaque prise prévue et sonne même téléphone verrouillé. Pillbell garde la trace de ce que tu as pris.',
    empty: 'Ajoute un médicament à heures fixes et il pourra aller dans ton calendrier, qui sonne même téléphone verrouillé.'
  })[st];
  const btn = st === 'empty' ? ''
    : `<button class="btn btn--sm ${st === 'ok' ? 'btn--ghost' : 'btn--yellow'} sq" style="margin-top:10px" data-act="ics" data-fid="ics">${I.cal}${st === 'stale' ? L('Get the new file', 'Récupérer le nouveau fichier') : st === 'ok' ? L('Download the file again', 'Retélécharger le fichier') : L('Add to calendar', 'Ajouter au calendrier')}</button>`;
  return `<div class="card scard"><div class="srow"><span class="ic">${I.cal}</span><div class="srow__body">
      <h3>${ctx.push.isOn() ? `${L("Or use your phone's calendar", 'Ou le calendrier du téléphone')} ${st === 'ok' || st === 'stale' ? CAL_TAG[st] : ''}` : `${L("Your phone's calendar", 'Le calendrier du téléphone')} ${CAL_TAG[st]}`}</h3>
      <p>${txt}</p>${btn}
      <p class="calnote">${L("As-needed meds aren't in the calendar. Log them in Pillbell, On the side on Today.", 'Les médicaments au besoin ne vont pas dans le calendrier. Note-les dans Pillbell, En extra sur Aujourd’hui.')}</p>
      <details class="caldet" data-caldet${SET.calOpen ? ' open' : ''}><summary data-fid="caldet">${L('Keep it in its own calendar', 'Le garder dans son propre calendrier')}<svg class="lims__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>
        <div class="caldet__body">
          <p>${L('Every event is labelled Pillbell, so one search finds them all.', 'Chaque événement porte le nom Pillbell : une seule recherche les retrouve tous.')}</p>
          <h4>iPhone</h4><p>${L('In Calendar, tap Calendars, Add Calendar, name it Pillbell. Open the file, tap Add All and choose Pillbell. To remove everything, delete that calendar.',
            'Dans Calendrier, touche Calendriers, puis Ajouter un calendrier, et nomme-le Pillbell. Ouvre le fichier, touche Tout ajouter et choisis Pillbell. Pour tout retirer, supprime ce calendrier.')}</p>
          <h4>Android</h4><p>${L("On calendar.google.com: Settings, Add calendar, Create new calendar named Pillbell. Then Import &amp; export, pick the file and choose Pillbell. Set that calendar's default notification to 0 minutes so each dose alerts you. To remove everything, delete that calendar.",
            'Dans Google Agenda (calendar.google.com) : Paramètres, Ajouter un agenda, Créer un agenda nommé Pillbell. Puis Importer et exporter, choisis le fichier et l’agenda Pillbell. Règle la notification par défaut de cet agenda sur 0 minute pour que chaque prise te prévienne. Pour tout retirer, supprime cet agenda.')}</p>
          <p class="caldet__tip">${L('Changed your meds? Delete the Pillbell calendar and import the new file.', 'Médicaments modifiés ? Supprime le calendrier Pillbell et importe le nouveau fichier.')}</p>
        </div></details></div></div></div>`;
}
function installRowHtml() {
  const installed = ctx.standalone() || !!ui.installed;
  let body;
  if (ctx.standalone()) body = `<p>${L('Pillbell is on your home screen. Nice.', 'Pillbell est sur ton écran d’accueil. Top.')}</p>`;
  else {
    const steps = ctx.isIOS
      ? L(`<li>In Safari, tap the Share button.</li><li>Choose "Add to Home Screen", then Add.</li><li>Open Pillbell from the new icon.</li>`,
        `<li>Dans Safari, touche le bouton Partager.</li><li>Choisis « Sur l’écran d’accueil », puis Ajouter.</li><li>Ouvre Pillbell depuis la nouvelle icône.</li>`)
      : L(`<li><b>iPhone, Safari:</b> tap Share, then "Add to Home Screen".</li><li><b>Android, Chrome:</b> tap the menu, then "Install app".</li><li>Open Pillbell from the new icon.</li>`,
        `<li><b>iPhone, Safari :</b> touche Partager, puis « Sur l’écran d’accueil ».</li><li><b>Android, Chrome :</b> touche le menu, puis « Installer l’application ».</li><li>Ouvre Pillbell depuis la nouvelle icône.</li>`);
    body = `<p>${L("One tap from your home screen, full screen, like a real app. Handy when it's time to log a dose.", 'À un toucher de ton écran d’accueil, en plein écran, comme une vraie appli. Pratique quand c’est l’heure de noter une prise.')}</p>
      <div class="btn-row">${ctx.canInstall() ? `<button class="btn btn--sm btn--yellow sq" data-act="install" data-fid="install">${L('Install Pillbell', 'Installer Pillbell')}</button>` : ''}
      <button class="btn btn--sm btn--ghost sq" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}">${SET.howOpen ? L('Hide the steps', 'Masquer les étapes') : installed ? L('Show the steps again', 'Revoir les étapes') : L('Show me how', 'Montre-moi')}</button></div>
      ${SET.howOpen ? `<ol class="steps">${steps}</ol>${installed ? '' : `<button class="btn btn--sm btn--yellow sq" style="margin-top:8px" data-act="didit" data-fid="didit">${L("I've done it", 'C’est fait')}</button>`}` : ''}`;
  }
  return `<div class="srow"><span class="ic">${I.phone}</span><div class="srow__body"><h3>${L('Put Pillbell on your home screen', 'Mets Pillbell sur ton écran d’accueil')}${installed ? `<span class="tag tag--ok stamp">${L('DONE', 'FAIT')}</span>` : ''}</h3>${body}</div></div>`;
}
// Language: chips like the other choices; picking one saves and reloads the app.
function langRowHtml() {
  const cur = core.S.settings.lang || 'auto';
  return `<div class="srow"><span class="ic">${I.globe}</span><div class="srow__body"><h3 id="lang-h">${L('Language', 'Langue')}</h3>
    <div class="chips gapchips langchips" role="radiogroup" aria-labelledby="lang-h">${LANGS.map(([id, label]) => `<label class="chip"><input class="sr-only" type="radio" name="lang" value="${id}" data-fid="lang-${id}"${id === cur ? ' checked' : ''}>${E(label())}</label>`).join('')}</div></div></div>`;
}
async function setupAction(act, t, redraw) {
  if (act === 'install') { await ctx.install(); redraw(); }
  else if (act === 'how') { SET.howOpen = !SET.howOpen; redraw('how'); }
  else if (act === 'didit') { ui.installed = true; saveUi(); SET.howOpen = false; redraw('how'); }
  else return false;
  return true;
}

const pageSettings = page('settings', (el, arg, re) => {
  let alive = true;
  if (!re) { SET.confirm = null; SET.file = null; }
  function draw(intro, focusFid) {
    if (!alive) return;
    const S = core.S.settings, theme = ctx.THEMES.find(t => t.id === S.theme) || ctx.THEMES[0];
    const conf = SET.confirm;
    el.innerHTML = `<div class="app"><div class="pg${intro ? ' enter' : ''}" data-scroll>
      <h1 class="title" style="margin:0 2px">${L('Settings', 'Réglages')}</h1>
      <h2 class="eyebrow sec">${L('REMINDERS', 'RAPPELS')}</h2>
      ${pushCardHtml()}
      ${calCardHtml()}
      <h2 class="eyebrow sec">${L('ON YOUR PHONE', 'SUR TON TÉLÉPHONE')}</h2>
      <div class="card scard">${installRowHtml()}</div>
      <h2 class="eyebrow sec">${L('YOUR DATA', 'TES DONNÉES')}</h2>
      <div class="card scard">
        <div class="srow"><span class="ic">${I.down}</span><div class="srow__body"><h3>${L('Save a backup file', 'Enregistrer une sauvegarde')}</h3><p>${L('Keep it somewhere safe, or move it to a new phone.', 'Garde-la en lieu sûr, ou passe-la sur un nouveau téléphone.')}</p>
          <button class="btn btn--sm btn--ghost sq" style="margin-top:8px" data-act="export" data-fid="export">${L('Save backup', 'Sauvegarder')}</button></div></div>
        <div class="srow"><span class="ic">${I.up}</span><div class="srow__body"><h3>${L('Restore a backup file', 'Restaurer une sauvegarde')}</h3><p>${L('Replaces the meds and history on this phone.', 'Remplace les médicaments et l’historique de ce téléphone.')}</p>
          ${conf === 'import' && SET.file ? `<div class="confirm" role="alert"><p>${L(`Replace ${plural(core.S.meds.length, 'medication')} and all history on this phone with "${E(SET.file.name)}"? This can't be undone.`, `Remplacer ${plural(core.S.meds.length, 'médicament', 'médicaments')} et tout l’historique de ce téléphone par « ${E(SET.file.name)} » ? Pas de retour en arrière possible.`)}</p>
            <div class="btn-row"><button class="btn btn--sm btn--ghost sq" data-act="cancel" data-fid="keepmine">${L('Keep mine', 'Garder les miens')}</button><button class="btn btn--sm btn--danger sq" data-act="doimport" data-fid="doimport">${L('Replace', 'Remplacer')}</button></div></div>`
            : `<button class="btn btn--sm btn--ghost sq" style="margin-top:8px" data-act="import" data-fid="import">${L('Restore backup', 'Restaurer')}</button>`}
          <input type="file" accept="application/json,.json" data-file hidden></div></div>
        <div class="srow"><span class="ic">${I.trash}</span><div class="srow__body"><h3>${L('Erase everything', 'Tout effacer')}</h3><p>${L('Removes every medication, the history and these settings from this phone.', 'Retire tous les médicaments, l’historique et ces réglages de ce téléphone.')}</p>
          ${conf === 'wipe' ? `<div class="confirm" role="alert"><p>${L("Erase everything Pillbell knows? This can't be undone. Save a backup first if you might want it back.", 'Effacer tout ce que Pillbell sait ? Pas de retour en arrière possible. Fais d’abord une sauvegarde si tu risques d’en avoir besoin.')}</p>
            <div class="btn-row"><button class="btn btn--sm btn--ghost sq" data-act="cancel" data-fid="keepall">${L('Keep it all', 'Tout garder')}</button><button class="btn btn--sm btn--danger sq" data-act="dowipe" data-fid="dowipe">${L('Erase', 'Effacer')}</button></div></div>`
            : `<button class="btn btn--sm btn--danger-outline sq" style="margin-top:8px" data-act="wipe" data-fid="wipe">${L('Erase everything', 'Tout effacer')}</button>`}</div></div>
      </div>
      <h2 class="eyebrow sec">${L('LOOK', 'APPARENCE')}</h2>
      <div class="card scard"><a class="linkrow" href="#/themes" data-fid="themes">${I.balls}<div class="srow__body"><h3>${L('Theme', 'Thème')}</h3><p>${E(theme.name)}. ${L('Pick the look you like.', 'Choisis le look qui te plaît.')}</p></div><span class="tag tag--navy">${L('IN USE', 'ACTIF')}</span>${I.chev}</a>
        ${langRowHtml()}</div>
      ${privacyHtml()}
      <p class="fine">${L("Pillbell keeps track, it isn't medical advice. Follow your prescriber's instructions.", 'Pillbell tient les comptes, rien de plus : Pillbell n’est pas un avis médical. Suis les consignes de ton prescripteur.')}</p>
    </div>${nav('settings')}</div>`;
    const r = el.querySelector('.app');
    placePill(r, 'settings', intro);
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    const cd = r.querySelector('[data-caldet]');
    cd.addEventListener('toggle', () => { SET.calOpen = cd.open; });
    r.addEventListener('change', e => {
      if (e.target.name === 'lang' && e.target.value !== (core.S.settings.lang || 'auto')) ctx.setLang(e.target.value);
    });
    r.querySelector('[data-file]').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      SET.file = f; SET.confirm = 'import'; draw(false, 'keepmine');
    });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, t, f => draw(false, f))) return;
      if (act === 'push') ctx.toast(await (ctx.push.isOn() ? ctx.push.disable() : ctx.push.enable()));
      else if (act === 'pushtest') ctx.toast(await ctx.push.test());
      else if (act === 'ics') {
        if (core.exportIcs()) { SET.calOpen = true; ctx.toast(L('Open the file and add it to a calendar named Pillbell. Steps below.', 'Ouvre le fichier et ajoute-le à un calendrier nommé Pillbell. Les étapes sont juste en dessous.')); }   // saves: the card redraws
        else ctx.toast(L('Nothing to put in a calendar yet.', 'Rien à mettre dans un calendrier pour l’instant.'));
      }
      else if (act === 'export') { core.exportBackup(); ctx.toast(L('Backup saved to your downloads.', 'Sauvegarde enregistrée dans tes téléchargements.')); }
      else if (act === 'import') { const f = r.querySelector('[data-file]'); f.value = ''; f.click(); }
      else if (act === 'cancel') { const was = SET.confirm; SET.confirm = null; SET.file = null; draw(false, was === 'wipe' ? 'wipe' : 'import'); }
      else if (act === 'doimport') {
        const f = SET.file; SET.confirm = null; SET.file = null;
        try {
          await core.importBackup(f);
          core.setSetting('onboarded', true);
          ctx.toast(L(`Backup restored: ${plural(core.S.meds.length, 'medication')}.`, `Sauvegarde restaurée : ${plural(core.S.meds.length, 'médicament', 'médicaments')}.`));
          if (core.S.settings.theme !== 'gumball') ctx.setTheme(core.S.settings.theme);
        } catch (err) { ctx.toast(L("That file isn't a Pillbell backup.", 'Ce fichier n’est pas une sauvegarde Pillbell.')); draw(false, 'import'); }
      } else if (act === 'wipe') { SET.confirm = 'wipe'; draw(false, 'keepall'); }
      else if (act === 'dowipe') { SET.confirm = null; ui = {}; saveUi(); core.wipe(); ctx.toast(L('Everything erased. Fresh machine.', 'Tout est effacé. Machine toute neuve.')); ctx.go('#/welcome'); }
    });
  }
  draw(!re);
  return { destroy() { alive = false; } };
});

// First run: notifications when this phone can have them, the calendar file when it can't.
function welcomeRemindHtml() {
  const p = ctx.push.status();
  if (p.state === 'unsupported') return `<div class="srow"><span class="ic">${I.cal}</span><div class="srow__body"><h3>${L('Your calendar does the reminding', 'Ton calendrier fait les rappels')}</h3>
    <p>${L('It rings even when your phone is locked. Load your meds, then tap Add to calendar on Today and every scheduled dose goes in.', 'Il sonne même téléphone verrouillé. Charge tes médicaments, puis touche Ajouter au calendrier sur Aujourd’hui : chaque prise prévue y entre.')}</p></div></div>`;
  const on = p.state === 'on';
  return `<div class="srow"><span class="ic">${I.bell}</span><div class="srow__body"><h3>${L('Pillbell taps you on the shoulder', 'Pillbell te tape sur l’épaule')}${on ? `<span class="tag tag--ok stamp">${L('ON', 'ACTIVÉES')}</span>` : ''}</h3>
    <p>${on ? L('Each dose pops up when it is due, even when your phone is locked. Tap Gulped it right from the notification.', 'Chaque prise s’affiche à son heure, même téléphone verrouillé. Touche Avalé directement dans la notification.')
      : p.state === 'off' || p.state === 'busy' ? L('Turn on notifications and each dose pops up when it is due, even when your phone is locked. Only the times go to the Pillbell server.', 'Active les notifications et chaque prise s’affiche à son heure, même téléphone verrouillé. Seules les heures vont au serveur Pillbell.')
      : E(p.line)}</p>
    ${p.state === 'off' || p.state === 'busy' || p.state === 'error' ? `<button class="btn btn--sm btn--yellow sq" style="margin-top:10px" data-act="wpush" data-fid="wpush"${p.state === 'busy' ? ' disabled' : ''}>${I.bell}${L('Turn on notifications', 'Activer les notifications')}</button>` : ''}
    ${on ? '' : `<p class="calnote">${L("Rather not? Your phone's calendar can ring instead: Add to calendar on Today.", 'Pas envie ? Le calendrier de ton téléphone peut sonner à la place : Ajouter au calendrier sur Aujourd’hui.')}</p>`}</div></div>`;
}
function privacyHtml() {
  return `<div class="privacy">${I.lock}<div><b>${L('Everything stays on this phone.', 'Tout reste sur ce téléphone.')}</b><span>${ctx.push.isOn()
    ? L('No account, no tracking. For notifications, only your dose times go to the Pillbell server.', 'Pas de compte, pas de pistage. Pour les notifications, seules tes heures de prise vont au serveur Pillbell.')
    : L('No account, no cloud, no tracking.', 'Pas de compte, pas de cloud, pas de pistage.')}</span></div></div>`;
}
const pageWelcome = page('welcome', (el, arg, re) => {
  let alive = true;
  function draw(intro, focusFid) {
    if (!alive) return;
    el.innerHTML = `<div class="app"><div class="pg${intro ? ' enter' : ''}" data-scroll>
      <h1 class="title" style="margin:0 2px">${L('Quick setup', 'Mise en route')}</h1>
      <p class="sub">${L('How the machine works, in three gumballs.', 'Comment marche la machine, en trois boules.')}</p>
      <div class="card scard">
        ${welcomeRemindHtml()}
        <div class="srow"><span class="ic">${I.tick}</span><div class="srow__body"><h3>${L('Pillbell keeps track', 'Pillbell tient les comptes')}</h3>
          <p>${L("Tap a dose when it's down the hatch. Pillbell checks your limits first, and as-needed meds live On the side.", 'Touche une prise une fois avalée. Pillbell vérifie d’abord tes limites, et les médicaments au besoin vivent En extra.')}</p></div></div>
        ${installRowHtml()}
      </div>
      ${privacyHtml()}
      <p class="fine">${L("Pillbell keeps track, it isn't medical advice.", 'Pillbell tient les comptes. Pillbell n’est pas un avis médical.')}</p>
    </div>
    <footer class="wfoot"><button class="btn btn--primary btn--block sq" data-act="first" data-fid="first">${L('Load your first gumball', 'Charge ta première boule')}</button>
      <button class="skip" data-act="skip" data-fid="skip">${L('Skip for now', 'Plus tard')}</button></footer></div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, t, f => draw(false, f))) return;
      if (act === 'wpush') { ctx.toast(await ctx.push.enable()); return; }
      if (act === 'first' || act === 'skip') { core.setSetting('onboarded', true); ctx.go(act === 'first' ? '#/add' : '#/today'); }
    });
  }
  draw(!re);
  return { destroy() { alive = false; } };
});

// =====================================================================
// THEMES (picked from Settings)
// =====================================================================
const pageThemes = page('themes', (el, arg, re) => {
  const cur = core.S.settings.theme;
  el.innerHTML = `<div class="app"><div class="pg${re ? '' : ' enter'}" data-scroll>
    <div class="backhd"><a class="xbtn sq" href="#/settings" aria-label="${L('Back to Settings', 'Retour aux Réglages')}" data-fid="back">${I.back}</a><h1 class="title">${L('Themes', 'Thèmes')}</h1></div>
    <p class="sub" style="margin-top:10px">${L('Same pills, same schedule, a different look. Your data stays as it is.', 'Mêmes pilules, mêmes horaires, autre look. Tes données ne bougent pas.')}</p>
    ${ctx.THEMES.map((t, i) => {
      const sw = t.swatch || [], on = t.id === cur || (!ctx.THEMES.some(x => x.id === cur && x.ready) && i === 0);
      return `<article class="card tcard${t.ready ? '' : ' is-soon'}${re ? '' : ' rise'}" style="animation-delay:${i * 60}ms"${on ? ' aria-current="true"' : ''}>
        <div class="tprev" aria-hidden="true" style="background:${E(sw[0] || '#fff')}"><i class="t1" style="background:${E(sw[1] || '#1D2340')}"></i><i class="t2" style="background:${E(sw[2] || '#E63B2E')}"></i>
          <i class="t3" style="background:${E(sw[3] || '#F2B84B')}"></i><i class="t4" style="background:${E(sw[4] || '#7CCBFF')}"></i><i class="t5" style="background:${E(sw[1] || '#1D2340')}"></i></div>
        <div class="tcard__body"><h2>${E(t.name)}</h2><p>${E(t.tagline || '')}</p>
          ${on ? `<span class="tag tag--navy">${L('IN USE', 'ACTIF')}</span>` : t.ready
            ? `<button class="btn btn--sm btn--yellow sq" data-act="wear" data-id="${E(t.id)}" data-fid="wear-${E(t.id)}">${L('Wear this one', 'Porter celui-ci')}</button>`
            : `<button class="btn btn--sm btn--ghost" disabled aria-disabled="true">${L('Coming soon', 'Bientôt')}</button>`}</div>
      </article>`;
    }).join('')}
  </div>${nav('settings')}</div>`;
  const r = el.querySelector('.app');
  placePill(r, 'settings', !re);
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act="wear"]'); if (!t) return;
    ctx.setTheme(t.dataset.id);
    ctx.toast(L('New look on.', 'Nouveau look enfilé.'));
  });
});

// ---------- leave animation (main.js awaits it before drawing the next page) ----------
function leave(el, from, to) {
  if (rm()) return Promise.resolve();
  const sheet = (from === 'add' || from === 'edit') && el.querySelector('.sheet');
  if (sheet) return sheet.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 260, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).finished.catch(() => {});
  const pg = el.querySelector('.app > .pg, .app > .today');
  if (!pg) return Promise.resolve();
  return pg.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
}

export default {
  id: 'gumball',
  fonts: 'https://fonts.googleapis.com/css2?family=Bungee&family=Outfit:wght@400;500;600;700&display=swap',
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
