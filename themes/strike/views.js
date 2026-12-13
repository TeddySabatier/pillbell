// Strike Anywhere: every scheduled dose is a match. Taking it = striking it.
// Source of truth for look, copy and motion: the designer's DESIGN-SPEC.md and artboards S01-S07.
// Behaviour mirrors the Gumball reference (themes/gumball/views.js); only look, copy and motion differ.
// Every visible text is L('English', 'Français'); the language is fixed at start-up.
import { L } from '../../js/i18n.js';
const LOC = L('en-GB', 'fr-FR');

let core, ctx;
const bind = c => { ctx = c; core = c.core; };
const E = s => core.esc(s);
const rm = () => ctx.reduceMotion();
const MAIN = new Set(['today', 'meds', 'stats', 'settings', 'themes']);
const OPEN = new Set(['due', 'upcoming', 'missed']);
const COLOUR_NAMES = L({ '#FF9A52': 'Orange', '#FFD84A': 'Yellow', '#7CCBFF': 'Sky', '#B79CFF': 'Lilac', '#FF8FC7': 'Pink', '#7FE0A8': 'Mint', '#FF6B6B': 'Coral', '#FFFFFF': 'White' },
  { '#FF9A52': 'Orange', '#FFD84A': 'Jaune', '#7CCBFF': 'Ciel', '#B79CFF': 'Lilas', '#FF8FC7': 'Rose', '#7FE0A8': 'Menthe', '#FF6B6B': 'Corail', '#FFFFFF': 'Blanc' });
// Sunday first, like Date.getDay(); 4 Jan 1970 was a Sunday.
const DAY_FULL = [0, 1, 2, 3, 4, 5, 6].map(d => { const w = new Date(1970, 0, 4 + d).toLocaleDateString(LOC, { weekday: 'long' }); return w[0].toUpperCase() + w.slice(1); });
const NUM_WORDS = L(['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE'],
  ['ZÉRO', 'UNE', 'DEUX', 'TROIS', 'QUATRE', 'CINQ', 'SIX', 'SEPT', 'HUIT', 'NEUF', 'DIX', 'ONZE', 'DOUZE']);

// Small UI memory that is not app data (embers shown today, home screen done...). Never leaves the phone.
const LS = 'pillbell.strike.ui';
let ui = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const saveUi = () => { try { localStorage.setItem(LS, JSON.stringify(ui)); } catch (e) { /* private mode */ } };

// ---------- helpers ----------
function replay(el, cls) { if (!el || rm()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(s + 'T00:00').toLocaleDateString(LOC, o).replace(/,/g, '');
// English: singular only for 1. French: singular for 0 and 1.
const plural = (n, w, p = w + 's') => `${n} ${(L(n === 1, n < 2)) ? w : p}`;
function nextFrame(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); }
const sel = k => `[data-key="${CSS.escape(k)}"]`;
function dayWord(date, now = new Date()) {
  const a = core.ymd(date), t = core.ymd(now), tm = core.ymd(core.addDays(now, 1));
  if (a === t) return L('today', 'aujourd’hui');
  if (a === tm) return L('tomorrow', 'demain');
  return date.toLocaleDateString(LOC, { weekday: 'long' });
}
let live = null;
function say(msg) {
  if (!live || !live.isConnected) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); document.body.append(live); }
  live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30);
}
// The theme's own toast: 5 s, one at a time, one optional button (Undo by default; main.js's toast has none).
let toastT = null;
function toast(msg, act, label = L('Undo', 'Annuler'), ms = 5000) {
  const t = document.getElementById('toast'); if (!t) return;
  t.innerHTML = `<span class="toast__m">${E(msg)}</span>${act ? `<button type="button" class="sq" data-toast-undo>${E(label)}</button>` : ''}`;
  t.hidden = false; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  if (act) t.querySelector('[data-toast-undo]').addEventListener('click', () => { clearTimeout(toastT); t.hidden = true; act(); });
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms);
}

// ---------- shared drawings ----------
const FLAME = cls => `<svg class="flame${cls ? ' ' + cls : ''}" viewBox="0 0 34 44" aria-hidden="true"><path d="M4 30C4 18 16 14 14 2C26 10 32 20 30 30C28 40 6 42 4 30Z" fill="#FF8A3D"/><path d="M10 31C10 24 17 22 17 14C23 20 25 26 23 31C21 37 11 37 10 31Z" fill="#FFD66B"/></svg>`;
const SMOKE = '<svg class="smoke" viewBox="0 0 30 40" aria-hidden="true"><path d="M12 36c-6-2-6-9 0-11-4-5 3-10 7-6 2-6 10-3 8 3 4 2 2 8-3 8" fill="none" stroke="#B9B2A2" stroke-width="2.5" stroke-linecap="round"/></svg>';
function sparksAt(el) {
  if (rm() || !el) return;
  const r = el.getBoundingClientRect();
  [-60, -20, 20, 60, 100].forEach(a => {
    const s = document.createElement('span'); s.className = 'spark'; s.setAttribute('aria-hidden', 'true');
    Object.assign(s.style, { left: r.left + r.width / 2 + 'px', top: r.top + 'px' }); s.style.setProperty('--a', a + 'deg');
    s.addEventListener('animationend', () => s.remove()); setTimeout(() => s.remove(), 600);
    document.body.append(s);
  });
}
function embers(host) {
  if (rm() || !host) return;
  for (let i = 0; i < 10; i++) {
    const e = document.createElement('span'); e.className = 'ember'; e.setAttribute('aria-hidden', 'true');
    e.style.left = (20 + i * 31) + 'px'; e.style.setProperty('--x', ((i % 3 - 1) * 24) + 'px'); e.style.animationDelay = (i * 7 % 5) * 160 + 'ms';
    e.addEventListener('animationend', () => e.remove()); host.append(e);
  }
}

// ---------- dose amounts, limits, the "Hold that match." sheet ----------
const COUNTABLE = ['tablet', 'capsule', 'drop', 'puff'];
const num = n => String(Math.round(n * 1000) / 1000);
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
// core.hasLimits only knows max/gap; a keep-apart rule (from either side) is a limit too.
const limited = m => !!m && (core.hasLimits(m) || core.apartRules(m.id).length > 0);
const agoAt = t => `${isToday(t) ? L('at', 'à') : L('yesterday at', 'hier à')} <strong>${core.hm(new Date(t))}</strong>`;
const nothingText = c => L(`Nothing logged. ${hasMax(c) ? 'Room again at' : 'Next one OK from'} ${clockAt(c.nextOk)}.`,
  `Rien de noté. ${hasMax(c) ? 'De la place à nouveau à' : 'La prochaine est OK dès'} ${clockAt(c.nextOk)}.`);
const doseLine = m => [core.doseText(m), m.note].filter(Boolean).join(' · ');

function whoaFacts(c) {
  return c.problems.map(p => p.type === 'max'
    ? L(`<li><b>MAX</b><span>That would make <strong>${E(amt(p.after, c.unit))}</strong> in 24 h. Your max is <strong>${E(amt(p.max, c.unit))}</strong>.</span></li>`,
      `<li><b>MAX</b><span>Ça ferait <strong>${E(amt(p.after, c.unit))}</strong> en 24 h. Ton max est de <strong>${E(amt(p.max, c.unit))}</strong>.</span></li>`)
    : p.type === 'gap'
    ? L(`<li><b>GAP</b><span>Last one was ${agoAt(p.last)}. Your gap is <strong>${core.gapText(p.gap)}</strong>, so next from <strong>${clockAt(p.next)}</strong>.</span></li>`,
      `<li><b>ÉCART</b><span>La dernière, c’était ${agoAt(p.last)}. Ton écart est de <strong>${core.gapText(p.gap)}</strong>, donc la prochaine dès <strong>${clockAt(p.next)}</strong>.</span></li>`)
    : p.type === 'apart'
    ? L(`<li><b>APART</b><span>You logged <strong>${E(p.other)}</strong> ${agoAt(p.last)}. Keep them <strong>${core.gapText(p.gap)}</strong> apart, so next from <strong>${clockAt(p.next)}</strong>.</span></li>`,
      `<li><b>ESPACER</b><span>Tu as noté <strong>${E(p.other)}</strong> ${agoAt(p.last)}. Garde <strong>${core.gapText(p.gap)}</strong> entre les deux, donc la prochaine dès <strong>${clockAt(p.next)}</strong>.</span></li>`)
    : '').join('');
}
const WHOA = { open: null };
// items: [{med, c}] (c = core.checkTake result). Resolves 'primary' | 'secondary' | 'dismiss'.
function whoa({ items, inertEl, opener, primary = L('Not now', 'Pas maintenant'), secondary = L('Log it anyway', 'Noter quand même') }) {
  WHOA.open?.cancel();
  return new Promise(done => {
    const col = items[0]?.med.color || '#FF9A52';
    const html = `<div class="whoa" role="alertdialog" aria-modal="true" aria-labelledby="w-t" aria-describedby="w-f">
      <div class="whoa__scrim" data-act="dismiss"></div>
      <div class="whoa__sheet">
        <div class="whoa__hd">
          <svg class="whoa__match shake-no" width="60" height="80" viewBox="0 0 60 80" aria-hidden="true"><rect x="24" y="30" width="12" height="48" rx="2" fill="#E7CFA0" stroke="#0F1730" stroke-width="2.5"/><ellipse cx="30" cy="22" rx="14" ry="16" fill="${E(col)}" stroke="#0F1730" stroke-width="2.5"/><path d="M24 20v1M36 20v1" stroke="#0F1730" stroke-width="3" stroke-linecap="round"/><path d="M25 29h10" stroke="#0F1730" stroke-width="2.5" stroke-linecap="round"/></svg>
          <div><p class="eb">${L('Over your limit', 'Au-dessus de ta limite')}</p><h2 id="w-t" class="A">${L('Hold that match.', 'Range cette allumette.')}</h2>
            <p class="whoa__sub">${items.length > 1 ? L('These would go past the limits you set.', 'Celles-ci dépasseraient les limites que tu as fixées.') : L('This one would go past the limits you set.', 'Celle-ci dépasserait les limites que tu as fixées.')}</p></div>
        </div>
        <div class="whoa__body">
          <div id="w-f">${items.map(({ med, c }) => `<div class="whoa__grp"><p class="whoa__med"><span class="head head--dot" style="--c:${E(med.color)}" aria-hidden="true"></span>${E([med.name, core.doseText(med)].filter(Boolean).join(' '))}</p>
            <ul class="whoa__facts">${whoaFacts(c)}</ul></div>`).join('')}</div>
          <p class="whoa__fine">${L('These are the limits you set from the leaflet or your doctor. If your doctor told you otherwise, you can still log it.', 'Ce sont les limites que tu as reprises de la notice ou de ton médecin. Si ton médecin t’a dit autre chose, tu peux quand même la noter.')}</p>
          <button type="button" class="btn btn--cream btn--block whoa__no sq" data-act="primary">${E(primary)}</button>
          <button type="button" class="btn btn--sm btn--ghost btn--block whoa__ok sq" data-act="secondary">${E(secondary)}</button>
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
      if (rm()) end(); else { root.classList.add('leaving'); setTimeout(end, 240); }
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

const I = {
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17v-6a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21.5h4M12 3v2"/></svg>',
  today: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 21L16 8"/><circle cx="17.5" cy="6" r="3"/></svg>',
  meds: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="12" rx="1.5"/><path d="M3 11h18M8 7V5h8v2"/></svg>',
  add: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  stats: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V12M12 20V5M19 20v-9M3 21h18"/></svg>',
  settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="#3A2A24"/><circle cx="15" cy="17" r="2.5" fill="#3A2A24"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M9.5 15l2 2 3.5-4"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  xCoral: '<svg class="chip__x" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  chevDown: '<svg class="lims__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  emblem: '<svg class="cover__emblem" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" fill="none" stroke="#0F1730" stroke-width="3"/><circle cx="60" cy="60" r="46" fill="none" stroke="#0F1730" stroke-width="1.5" stroke-dasharray="2 5"/><g transform="rotate(-35 60 60)"><rect x="30" y="46" width="60" height="28" rx="14" fill="#0F1730"/><path d="M60 46h16a14 14 0 0 1 0 28h-16z" fill="#F3E9D2"/></g></svg>',
  burnt: '<svg class="fin__ic" width="34" height="24" viewBox="0 0 34 24" aria-hidden="true"><rect x="2" y="10" width="24" height="5" rx="1" fill="#8A7B62"/><circle cx="28" cy="12.5" r="4.5" fill="#2B2422" stroke="#8A93AD" stroke-width="1.5"/><path d="M27 6c-3-2-1-5 1-5" fill="none" stroke="#8A93AD" stroke-width="1.5" stroke-linecap="round"/></svg>',
  emptyBox: '<svg width="120" height="80" viewBox="0 0 120 80" aria-hidden="true"><rect x="10" y="24" width="100" height="48" rx="4" fill="#18223F" stroke="#8A93AD" stroke-width="2.5"/><rect x="10" y="24" width="12" height="48" fill="#3A2A24"/><path d="M30 20l60-12" stroke="#8A93AD" stroke-width="2.5" stroke-dasharray="5 5"/></svg>'
};

// ---------- page wrapper: re-render detection, scroll + focus memory ----------
let lastGone = { page: '', t: 0 }, lastMain = 'today';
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
const crashHtml = () => `<div class="app"><div class="page"><h1 class="A ptitle">${L('Fizzled.', 'Pschitt.')}</h1><p class="help">${L('This page tripped over. Your data is safe.', 'Cette page a trébuché. Tes données sont en sécurité.')}</p><p style="margin-top:16px"><a class="btn btn--primary" href="#/today">${L('Back to today', 'Retour à aujourd’hui')}</a></p></div></div>`;

const NAV = [['today', L('Today', 'Aujourd’hui'), '#/today'], ['meds', L('My meds', 'Mes médocs'), '#/meds'], ['add', L('Add', 'Ajouter'), '#/add'], ['stats', 'Stats', '#/stats'], ['settings', L('Settings', 'Réglages'), '#/settings']];
function nav(active) {
  return `<nav class="nv" aria-label="${L('Main', 'Principale')}">${NAV.map(([id, label, href]) => id === 'add'
    ? `<a class="ad sq" href="${href}" aria-label="${L('Add a medication', 'Ajouter un médicament')}"><span>${I.add}</span>${label}</a>`
    : `<a class="sq" href="${href}"${id === active ? ' aria-current="page"' : ''}>${I[id]}${label}</a>`).join('')}</nav>`;
}

// =====================================================================
// S01 TODAY
// =====================================================================
function todayModel(now = new Date()) {
  // A dose that was already over when the medication was added is not "missed": it predates it.
  const doses = core.dosesFor(now).map(d => {
    let st = core.stateOf(d, now);
    if (st === 'missed' && d.due < d.med.created) st = 'before';
    // striking it now would break a limit: HOLD UP
    const c = (OPEN.has(st) || st === 'before') && limited(d.med) ? core.checkTake(d.med.id, { now: +now, skipKey: d.key }) : null;
    return { ...d, st, hold: c && !c.ok ? c : null };
  });
  // target: first due, else first upcoming
  const target = doses.find(d => d.st === 'due') || doses.find(d => d.st === 'upcoming') || null;
  const taken = doses.filter(d => d.st === 'taken');
  let flick = null;
  for (const d of taken) { const t = core.S.log[d.key]?.t || 0; if (!flick || t > flick.t) flick = { key: d.key, t }; }
  const prn = core.S.meds.filter(m => m.mode === 'asneeded' && core.isActive(m)).map(m => prnModel(m, now));
  return { now, doses, prn, N: doses.length, C: doses.filter(d => d.st !== 'before').length, target, taken, flick: flick?.key || null, missed: doses.filter(d => d.st === 'missed') };
}
function prnModel(m, now) {
  const c = core.checkTake(m.id, { now: +now });
  const list = core.intakes(m.id).filter(x => x.t <= now && now - x.t < 864e5).reverse();   // newest first, rolling 24 h
  const max = m.amount && m.maxDay ? m.maxDay : 0;
  let st = null;
  if (limited(m)) {
    if (c.ok) st = { k: 'go', text: L('Good to go', 'C’est bon') };
    else if (hasMax(c)) st = { k: 'max', text: L(`${c.used > max + 1e-9 ? 'Over your max' : 'Max reached'}. Room again at ${clockAt(c.nextOk, +now)}`, `${c.used > max + 1e-9 ? 'Au-dessus de ton max' : 'Max atteint'}. De la place à ${clockAt(c.nextOk, +now)}`) };
    else st = { k: 'wait', text: L(`Next one OK from ${clockAt(c.nextOk, +now)}`, `Prochaine OK dès ${clockAt(c.nextOk, +now)}`) };
  }
  return { m, c, list, max, used: c.used, st, sig: [m.id, m.amount, m.unit, m.maxDay, m.minGap, list.map(x => x.t).join(','), st?.text].join('|') };
}
const sigOf = M => M.doses.map(d => d.key + d.st + (d.hold ? 'h' : '')).join() + '/' + core.S.meds.length + '/' + M.prn.map(p => p.sig).join(';');

// Module-level so animations survive main.js re-rendering the page after every save.
const T = { lastStates: new Map(), busy: false, puff: null, sig: '', view: null };
const PN = { all: new Set(), fresh: null, prevV: new Map() };

const WORD = L({ taken: 'lit, taken', skipped: 'skipped', missed: 'missed', before: 'before you added it', due: 'due now', upcoming: 'later today' },
  { taken: 'allumée, prise', skipped: 'sautée', missed: 'manquée', before: 'avant son ajout', due: 'à prendre', upcoming: 'plus tard aujourd’hui' });
function rowHtml(d, M, i, intro) {
  const prev = T.lastStates.get(d.key);
  const fresh = !intro && d.st === 'taken' && prev !== undefined && prev !== 'taken';
  const isTarget = M.target?.key === d.key;
  const tag = d.hold ? `<span class="tag tag--hold">${L('HOLD UP', 'MINUTE')}</span>` : {
    taken: `<span class="tag tag--lit${fresh ? ' stamp' : ''}">${L('LIT', 'ALLUMÉE')}</span>`,
    skipped: `<span class="tag tag--skipped">${L('SKIPPED', 'SAUTÉE')}</span>`,
    missed: `<span class="tag tag--missed">${L('MISSED', 'MANQUÉE')}</span>`,
    before: `<span class="tag tag--before">${L('BEFORE START', 'AVANT AJOUT')}</span>`,
    due: `<span class="tag tag--due">${L('DUE', 'À PRENDRE')}</span>`,
    upcoming: isTarget ? `<span class="tag tag--due">${L('NEXT', 'SUIVANTE')}</span>` : `<span class="tag tag--later">${L('LATER', 'PLUS TARD')}</span>`
  }[d.st];
  const sub = doseLine(d.med);
  const done = d.st === 'taken' || d.st === 'skipped';
  const label = d.hold ? L(`${d.time} ${d.med.name}${sub ? ' ' + sub : ''}, ${WORD[d.st]}, over your limit right now, tap for details`, `${d.time} ${d.med.name}${sub ? ' ' + sub : ''}, ${WORD[d.st]}, au-dessus de ta limite pour l’instant, touche pour les détails`)
    : `${d.time} ${d.med.name}${sub ? ' ' + sub : ''}, ${WORD[d.st]}. ${done ? L('Tap to undo', 'Touche pour annuler') : L('Tap to mark taken', 'Touche pour la marquer prise')}`;
  const subShown = d.hold ? [sub, L('over your limit right now', 'au-dessus de ta limite pour l’instant')].filter(Boolean).join(' · ') : sub;
  let fire = '';
  if (d.st === 'taken') fire = FLAME(fresh ? 'ignite' : d.key === M.flick ? 'flicker' : '');
  else if (T.puff === d.key) fire = SMOKE;
  return `<button class="mt sq s-${d.st}${isTarget ? ' is-next' : ''}${intro ? ' pull' : ''}" data-act="row" data-key="${E(d.key)}" data-fid="row-${E(d.key)}"
    aria-label="${E(label)}"${intro ? ` style="animation-delay:${Math.min(i, 12) * 50}ms"` : ''}>
    <span class="mt__stick"><span class="mt__time">${d.time}</span>
      <span class="mt__name"><b>${E(d.med.name)}</b>${subShown ? `<small>${E(subShown)}</small>` : ''}</span>${tag}</span>
    <span class="mt__head" style="--c:${E(d.med.color)}" aria-hidden="true"></span>
    <span class="mt__fire" aria-hidden="true">${fire}</span></button>`;
}

function strikerHtml(M) {
  if (!core.S.meds.length) {
    return `<p class="A striker__big">${L('An empty box.', 'Une boîte vide.')}</p><p class="striker__txt">${L('No matches in here yet. Add a med and it lines up below, ready to strike.', 'Pas encore d’allumettes ici. Ajoute un médicament : il se range en dessous, prêt à craquer.')}</p>
      <a class="btn btn--primary btn--block btn--onstriker sq" href="#/add" data-fid="first">${L('Add your first med', 'Ajoute ton premier médicament')}</a>`;
  }
  if (M.target) {
    const d = M.target, when = { due: L('DUE NOW', 'À PRENDRE'), upcoming: L('LATER TODAY', 'PLUS TARD') }[d.st];
    const sub = doseLine(d.med);
    const lbl = L(`Strike to mark taken: ${d.time} ${d.med.name}${core.doseText(d.med) ? ' ' + core.doseText(d.med) : ''}${d.hold ? ', over your limit right now' : ''}`,
      `Craque pour la marquer prise : ${d.time} ${d.med.name}${core.doseText(d.med) ? ' ' + core.doseText(d.med) : ''}${d.hold ? ', au-dessus de ta limite pour l’instant' : ''}`);
    return `<p class="eb eb--peach">${L('NEXT MATCH', 'PROCHAINE')} · ${d.time} · ${when}${d.hold ? ` · ${L('HOLD UP', 'MINUTE')}` : ''}</p>
      <div class="striker__top"><div class="striker__who"><p class="striker__name">${E(d.med.name)}</p>${sub ? `<p class="striker__dose">${E(sub)}</p>` : '<p class="striker__dose"></p>'}</div>
        <button type="button" class="striker__skip sq" data-act="skip" data-key="${E(d.key)}" data-fid="skip" aria-label="${E(L(`Skip ${d.time} ${d.med.name}`, `Passer ${d.time} ${d.med.name}`))}">${L('Skip', 'Passer')}</button></div>
      <button class="swipe" data-act="swipe" data-fid="swipe" aria-label="${E(lbl)}">
        <span class="swipe__match" aria-hidden="true"><span class="swipe__stick"></span><span class="swipe__head" style="--c:${E(d.med.color)}"></span></span>
        <span class="swipe__lbl" aria-hidden="true">${L('SWIPE TO STRIKE', 'GLISSE POUR CRAQUER')} ${I.arrow}</span>
      </button>`;
  }
  const nx = core.nextDose(M.now);
  const nextAt = nx ? `${dayWord(nx.d.due, M.now)} ${L('at', 'à')} ${nx.d.time}` : '';
  const fresh = nx ? L(` A fresh box opens ${nextAt}.`, ` Nouvelle boîte ${nextAt}.`) : '';
  if (M.N && M.C && M.taken.length === M.C) {
    const w = NUM_WORDS[M.C] || String(M.C);
    return `<p class="A striker__done" role="status">${M.C === 1 ? L('LIT.', 'ALLUMÉE.') : L(`ALL ${w} LIT.`, `LES ${w} ALLUMÉES.`)}</p><p class="striker__txt">${L('What a glow.', 'Quel éclat.')}${fresh}</p>`;
  }
  if (M.N && M.missed.length) return `<p class="A striker__big">${L("That's today.", 'C’est tout pour aujourd’hui.')}</p><p class="striker__txt">${L(`${M.missed.length} fizzled. Took one late? Tap it in the list.`, `${M.missed.length} ${M.missed.length < 2 ? 'a fait' : 'ont fait'} long feu. Prise en retard ? Touche-la dans la liste.`)}</p>`;
  if (M.N) return `<p class="A striker__big">${L('Box closed.', 'Boîte fermée.')}</p><p class="striker__txt">${L('All done for today.', 'Tout est fait pour aujourd’hui.')}${fresh}</p>`;
  if (M.prn.length) return `<p class="A striker__big">${L('No strikes scheduled.', 'Rien de prévu.')}</p><p class="striker__txt">${L('Your spare matches are below.', 'Tes allumettes de secours sont en dessous.')}</p>`;
  return `<p class="A striker__big">${L('Day off.', 'Jour de repos.')}</p><p class="striker__txt">${L('Nothing to strike today.', 'Rien à craquer aujourd’hui.')}${nx ? L(` Next: ${E(nx.d.med.name)}, ${nextAt}.`, ` Prochaine : ${E(nx.d.med.name)}, ${nextAt}.`) : ''}</p>`;
}

function tallyHtml(M) {
  const counted = M.doses.filter(d => d.st !== 'before'), N = counted.length;
  if (!N || N > 34) return '';
  const gap = N > 15 ? 2 : 4, w = Math.max(3, Math.min(8, Math.floor((170 - (N - 1) * gap) / N)));
  return `<div class="tally" aria-hidden="true" style="--w:${w}px;gap:${gap}px">${counted.map(d => {
    const on = d.st === 'taken', prev = T.lastStates.get(d.key);
    return `<span class="${on ? 'is-lit' : ''}${on && prev !== undefined && prev !== 'taken' ? ' is-new' : ''}"></span>`;
  }).join('')}</div>`;
}

// ---------- Spare matches (as-needed meds) ----------
function prnHtml(p, i, intro) {
  const m = p.m, id = E(m.id), fr = !intro && PN.fresh === m.id;
  const hid = `pn-${i}`, mid = `${hid}-m`, sid = `${hid}-s`;
  const ms = p.max ? meterState(p.used, p.max, m.amount) : null;
  let lbl, meter = '';
  if (ms) {
    const nb = `<b${fr ? ' class="numpop"' : ''}>${core.amountText(p.used, '').trim()}</b>`;
    lbl = ms.over ? L(`${nb} of ${E(amt(p.max, m.unit))}. Over your max.`, `${nb} sur ${E(amt(p.max, m.unit))}. Au-dessus de ton max.`)
      : L(`${nb} of ${E(amt(p.max, m.unit))} in the last 24 h${ms.near ? '. Nearly there.' : ''}`, `${nb} sur ${E(amt(p.max, m.unit))} en 24 h${ms.near ? '. Presque au max.' : ''}`);
    const vt = L(`${num(p.used)} of ${num(p.max)} ${unitLong(m.unit)} in the last 24 hours${ms.over ? ', over your max' : ''}`,
      `${core.amountText(p.used, '').trim()} sur ${core.amountText(p.max, '').trim()} ${unitLong(m.unit)} sur les dernières 24 heures${ms.over ? ', au-dessus de ton max' : ''}`);
    meter = `<div class="meter" role="meter" aria-labelledby="${mid}" aria-valuemin="0" aria-valuemax="${num(p.max)}" aria-valuenow="${num(p.used)}"
      aria-valuetext="${E(vt)}" data-meter="${id}" style="--v:${ms.v}${ms.slots ? `;--slots:${ms.slots}` : ''}"><span class="meter__fill${ms.v > 0 && ms.v < 1 ? ' has-cap' : ''}"></span>${ms.slots ? '<span class="meter__ticks" aria-hidden="true"></span>' : ''}</div>`;
  } else lbl = L(`<b${fr ? ' class="numpop"' : ''}>${p.list.length}</b> in the last 24 h`, `<b${fr ? ' class="numpop"' : ''}>${p.list.length}</b> en 24 h`);
  const st = p.st, go = !st || st.k === 'go';
  const all = PN.all.has(m.id);
  const rows = (all ? p.list : p.list.slice(0, 3)).map((x, j) => {
    const lab = (isToday(x.t) ? '' : L('Yest. ', 'Hier ')) + core.hm(new Date(x.t));
    return `<li${fr && j === 0 ? ' class="rise"' : ''}><span class="pn__t">${lab}</span><span class="pn__d">${x.a ? E(amt(x.a, m.unit)) : ''}</span>
      <button type="button" class="pn__undo sq" data-act="prnundo" data-id="${id}" data-t="${x.t}"${x.key ? ` data-key="${E(x.key)}"` : ''} data-fid="undo-${id}-${x.t}" aria-label="${E(L(`Undo ${m.name} at ${lab}`, `Annuler ${m.name} de ${lab}`))}">${L('Undo', 'Annuler')}</button></li>`;
  }).join('');
  const more = !all && p.list.length > 3 ? `<button type="button" class="pn__all sq" data-act="prnall" data-id="${id}" data-fid="prnall-${id}">${L(`Show ${p.list.length - 3} earlier`, `Voir ${p.list.length - 3} de plus`)}</button>` : '';
  return `<article class="card pn${ms?.cls ? ' ' + ms.cls : ''}" data-prn="${id}" aria-labelledby="${hid}">
    <div class="pn__top"><span class="head head--dot" style="--c:${E(m.color)}" aria-hidden="true"></span>
      <h3 class="pn__name" id="${hid}">${E(m.name)}</h3>${core.doseText(m) ? `<span class="pn__amt">${E(core.doseText(m))}</span>` : ''}</div>
    <p class="pn__lbl" id="${mid}">${lbl}</p>${meter}
    ${st ? `<p class="pill pill--${st.k}${fr ? ' stamp' : ''}" id="${sid}">${E(st.text)}</p>` : ''}
    ${!limited(m) ? `<a class="pn__add" href="#/edit/${encodeURIComponent(m.id)}" data-fid="pnadd-${id}">${L('No limits set. Add them from the leaflet.', 'Aucune limite. Ajoute-les depuis la notice.')}</a>` : ''}
    <button type="button" class="btn ${go ? 'btn--yellow' : 'btn--ghost'} btn--block sq pn__take" data-act="prn" data-id="${id}" data-fid="prn-${id}"${st ? ` aria-describedby="${sid}"` : ''}>${L('I took one', 'J’en ai pris une')}</button>
    ${p.list.length ? `<ul class="pn__log" aria-label="${E(L(`${m.name}, last 24 hours`, `${m.name}, dernières 24 heures`))}">${rows}</ul>${more}` : ''}
  </article>`;
}
function spareHtml(M, intro) {
  if (!M.prn.length) return '';
  return `<section class="spare" aria-labelledby="sp-h"><div class="eb lhd lhd--spare"><span id="sp-h">${L('Spare matches', 'Allumettes de secours')}</span><span>${L('As needed', 'Au besoin')}</span></div>
    ${M.prn.map((p, i) => prnHtml(p, i, intro)).join('')}</section>`;
}

// ---------- calendar = the reminder (the phone's calendar rings even when it is locked) ----------
const CAL_STEPS = L('Open the file and add it to a calendar named Pillbell. Steps in Settings.', 'Ouvre le fichier et ajoute-le à un calendrier nommé Pillbell. Les étapes sont dans Réglages.');
// Today's card: only while the calendar is missing or out of date. 'ok' and 'empty' show nothing.
function calCardHtml(state) {
  if (state !== 'none' && state !== 'stale') return '';
  const stale = state === 'stale';
  return `<section class="cal cal--${state}" aria-labelledby="cal-t">
    <span class="cal__ic" aria-hidden="true">${I.cal}</span>
    <div class="cal__body">
      <p class="cal__t" id="cal-t">${stale ? L('<b>Your meds changed.</b> Delete the Pillbell calendar and add the new file.', '<b>Tes médicaments ont changé.</b> Supprime le calendrier Pillbell et ajoute le nouveau fichier.')
        : L('<b>Reminders live in your calendar.</b> It rings even when your phone is locked.', '<b>Les rappels vivent dans ton calendrier.</b> Il sonne même quand ton téléphone est verrouillé.')}</p>
      <div class="cal__acts"><button type="button" class="btn btn--sm btn--yellow sq" data-act="cal" data-fid="cal">${stale ? L('Get the new file', 'Récupérer le nouveau fichier') : L('Add to calendar', 'Ajouter au calendrier')}</button>
        <a class="linkbtn" href="#/settings/cal" data-fid="calhow">${L('See the steps', 'Voir les étapes')}</a></div>
    </div>
  </section>`;
}
// Saves the .ics; core.save() re-renders, so the card goes away on its own.
function exportCal(fromSettings) {
  const was = core.calendarState();
  if (!core.exportIcs()) { toast(L('Nothing to put in a calendar yet. Add a med with set times first.', 'Rien à mettre dans un calendrier pour l’instant. Ajoute d’abord un médicament à heures fixes.')); return false; }
  const msg = was === 'stale' ? L('New file saved. Delete the old Pillbell calendar, then add this one.', 'Nouveau fichier enregistré. Supprime l’ancien calendrier Pillbell, puis ajoute celui-ci.')
    : fromSettings ? L('Saved. Open the file and add it to a calendar named Pillbell.', 'Enregistré. Ouvre le fichier et ajoute-le à un calendrier nommé Pillbell.') : CAL_STEPS;
  if (fromSettings) toast(msg, null, '', 8000); else toast(msg, () => ctx.go('#/settings/cal'), L('Steps', 'Étapes'), 8000);
  say(msg);
  return true;
}

function todayHtml(M, intro) {
  const date = M.now.toLocaleDateString(LOC, { weekday: 'short' }) + ' · ' + M.now.toLocaleDateString(LOC, { day: 'numeric', month: 'long' });
  const hours = M.N ? (M.doses[0].time === M.doses[M.N - 1].time ? L(`ONE STRIKE AT ${M.doses[0].time}`, `UNE SEULE À ${M.doses[0].time}`) : L(`OPEN ${M.doses[0].time} TILL ${M.doses[M.N - 1].time}`, `OUVERT DE ${M.doses[0].time} À ${M.doses[M.N - 1].time}`))
    : core.S.meds.length ? L('CLOSED TODAY', 'FERMÉ AUJOURD’HUI') : L('OPENS WHEN YOU ADD A MED', 'OUVRE DÈS TON PREMIER MÉDICAMENT');
  const litText = M.N ? L(`${M.taken.length} OF ${M.C} LIT`, `${M.taken.length} SUR ${M.C} ${M.taken.length < 2 ? 'ALLUMÉE' : 'ALLUMÉES'}`) : core.S.meds.length ? L('DAY OFF', 'JOUR DE REPOS') : L('NO MATCHES YET', 'PAS ENCORE D’ALLUMETTES');
  let list;
  if (M.N) list = M.doses.map((d, i) => rowHtml(d, M, i, intro)).join('');
  else if (!core.S.meds.length) list = `<div class="ghostmatch" aria-hidden="true"><span>${L('Your matches line up here.', 'Tes allumettes se rangent ici.')}</span><i></i></div><p class="sr-only">${L('Your matches line up here.', 'Tes allumettes se rangent ici.')}</p>`;
  else if (!M.prn.length) list = `<p class="list__empty">${L('No matches today. Napping meds and days off stay quiet. Check <a href="#/meds">My meds</a> to change that.', 'Pas d’allumettes aujourd’hui. Les médicaments en pause et les jours sans restent silencieux. Passe par <a href="#/meds">Mes médicaments</a> pour changer ça.')}</p>`;
  else list = '';
  return `<div class="app">
  <div class="today${intro ? ' enter' : ''}" data-scroll>
    <header class="hd"><p class="eb">${E(date.toUpperCase())}</p>
      <a class="iconbtn sq" href="#/settings/cal" data-fid="calset" aria-label="${L('Calendar reminders', 'Rappels du calendrier')}">${I.cal}</a></header>
    <section class="cover" aria-label="${E(M.N ? L(`${M.taken.length} of ${M.C} doses taken today`, `${M.taken.length} ${M.taken.length < 2 ? 'prise' : 'prises'} sur ${M.C} aujourd’hui`) : litText.toLowerCase())}">${I.emblem}
      <p class="eb">${hours}</p>
      <p class="A cover__t">${L("PILL O'CLOCK", 'PILE À L’HEURE')}</p>
      <div class="cover__row">${tallyHtml(M)}<p class="eb">${litText}</p></div>
    </section>
    <section class="striker" aria-label="${L('Next match', 'Prochaine allumette')}">${strikerHtml(M)}</section>
    <div class="eb lhd"><span>${L("Today's matches", 'Allumettes du jour')}</span><span>${L('Lit = taken', 'Allumée = prise')}</span></div>
    <div class="list" data-scroll>${calCardHtml(ctx.calState())}${list}${spareHtml(M, intro)}
      <p class="eb foot">${L('Close cover before striking', 'Fermer avant de craquer')} · ${ctx.push.isOn() ? L('Only dose times leave this phone', 'Seules les heures quittent ce téléphone') : L('Everything stays on this phone', 'Tout reste sur ce téléphone')}</p>
    </div>
  </div>
  ${nav('today')}
</div>`;
}

// A4 swipe-to-strike. Tap, Enter and Space also strike (the button's click), so the swipe is never required.
function bindSwipe(btn, onStrike, plain) {
  const m = btn.querySelector('.swipe__match');
  let x0 = null, dx = 0, max = 0, dragged = false, pid = null;
  btn.addEventListener('pointerdown', e => {
    if (e.button !== 0 || WHOA.open || T.busy) return;
    x0 = e.clientX; dx = 0; dragged = false; pid = e.pointerId;
    max = btn.clientWidth - m.offsetWidth - 20;
    try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
    btn.classList.add('is-drag');
  });
  btn.addEventListener('pointermove', e => {
    if (x0 === null || e.pointerId !== pid) return;
    dx = Math.max(0, Math.min(max, e.clientX - x0));
    if (dx > 6) dragged = true;
    if (!rm()) m.style.transform = `translateX(${dx}px)`;
  });
  const end = () => {
    if (x0 === null) return; x0 = null; btn.classList.remove('is-drag');
    if (dragged && dx < max * .6) {
      if (!rm()) m.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.3,1.6,.5,1)' });
      m.style.transform = ''; btn.dataset.skipClick = '1'; return;
    }
    if (dragged) { btn.dataset.skipClick = '1'; strike(); }
  };
  btn.addEventListener('pointerup', end); btn.addEventListener('pointercancel', () => { x0 = null; btn.classList.remove('is-drag'); m.style.transform = ''; });
  btn.addEventListener('click', () => { if (btn.dataset.skipClick) { delete btn.dataset.skipClick; return; } strike(); });
  async function strike() {
    if (T.busy || WHOA.open) return;
    if (plain()) { m.style.transform = ''; onStrike(btn); return; }   // over a limit: straight to the sheet
    T.busy = true;
    if (!rm()) {
      try {
        await m.animate([{ transform: m.style.transform || 'none' }, { transform: `translateX(${Math.max(0, max)}px)` }], { duration: 160, easing: 'ease-in', fill: 'forwards' }).finished;
      } catch (err) { /* cancelled */ }
      sparksAt(m.lastElementChild);
    }
    m.style.transform = ''; navigator.vibrate?.(15);
    T.busy = false;
    onStrike(btn, true);
  }
}

const pageToday = page('today', (el, arg, re) => {
  let alive = true, M = null;
  if (!re) { T.lastStates.clear(); T.puff = null; }
  const root = () => el.querySelector('.app');

  function draw(intro) {
    M = todayModel();
    const sc = [...el.querySelectorAll('[data-scroll]')].map(s => s.scrollTop);
    el.innerHTML = todayHtml(M, intro);
    const r = root();
    if (!intro) [...r.querySelectorAll('[data-scroll]')].forEach((s, i) => { if (sc[i]) s.scrollTop = sc[i]; });
    r.addEventListener('click', onClick);
    const sw = r.querySelector('.swipe');
    if (sw && M.target) { const key = M.target.key; bindSwipe(sw, (b, animated) => take(key, b, animated), () => !!M.target?.hold); }
    // A15 meters slide from their previous value to the new one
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
    T.lastStates = new Map(M.doses.map(d => [d.key, d.st]));
    T.puff = null;
    T.sig = sigOf(M);
    if (WHOA.open) { r.inert = true; r.dataset.whoaInert = ''; }
    // A12 embers, once per day
    const today = core.ymd(M.now);
    if (M.C && M.taken.length === M.C && ui.embers !== today) {
      ui.embers = today; saveUi();
      setTimeout(() => embers(root()?.querySelector('.striker')), intro ? 350 : 0);
      say(M.C === 1 ? L("Lit. What a glow.", 'Allumée. Quel éclat.') : L(`All ${M.C} lit. What a glow.`, `Les ${M.C} allumées. Quel éclat.`));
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

  async function take(key, opener, sparked) {
    if (!root() || T.busy || WHOA.open) return;
    const d = M.doses.find(x => x.key === key); if (!d) return;
    const g = await gate(d.med, opener, key); if (!g) return;
    if (!sparked && alive) sparksAt(root()?.querySelector('.mt' + sel(key) + ' .mt__head'));
    say(L(`${d.med.name} ${d.time} lit. ${M.taken.length + (d.st === 'before' ? 0 : 1)} of ${M.C} taken.`, `${d.med.name} ${d.time} allumée. ${M.taken.length + (d.st === 'before' ? 0 : 1)} sur ${M.C} prises.`));
    navigator.vibrate?.(15);
    core.answer(key, 'taken');   // saves; main.js redraws Today, the row ignites
    const undoIt = () => undoKey(key);
    if (g === 'anyway') toast(L(`Logged at ${core.hm(new Date())}, over your limit.`, `Notée à ${core.hm(new Date())}, au-dessus de ta limite.`), undoIt);
    else toast(L(`Lit. ${d.med.name} ${d.time} taken.`, `Allumée. ${d.med.name} de ${d.time} prise.`), undoIt);
  }

  async function takePrn(id, btn) {
    if (T.busy || WHOA.open) return;
    const m = core.medById(id); if (!m) return;
    const g = await gate(m, btn); if (!g) return;
    PN.fresh = id;
    core.takeExtra(id);   // saves, main.js re-renders Today
    const ts = Math.max(...core.S.extra.filter(e => e.id === id).map(e => e.t));
    const c = core.checkTake(id), t = core.hm(new Date(ts));
    const undoIt = () => { core.undoExtra(id, ts); toast(L(`Blown out. ${t} is off the tally.`, `Soufflée. ${t} sort du compte.`)); };
    const n = core.intakes(id).filter(x => Date.now() - x.t < 864e5).length;
    const usedN = L(num(c.used), core.amountText(c.used, '').trim());
    const tally = m.amount && m.maxDay ? L(`${usedN} of ${amt(m.maxDay, m.unit)}`, `${usedN} sur ${amt(m.maxDay, m.unit)}`) : plural(n, L('dose', 'prise'));
    if (g === 'anyway') toast(L(`Logged at ${t}, over your limit.`, `Notée à ${t}, au-dessus de ta limite.`), undoIt);
    else toast(L(`${m.name} logged at ${t}. ${tally} in the last 24 h.`, `${m.name} notée à ${t}. ${tally} en 24 h.`), undoIt);
    const spoken = m.amount && m.maxDay ? L(`${usedN} of ${num(m.maxDay)} ${unitLong(m.unit)}`, `${usedN} sur ${core.amountText(m.maxDay, '').trim()} ${unitLong(m.unit)}`) : plural(n, L('dose', 'prise'));
    say(L(`${m.name} logged at ${t}. ${spoken} in the last 24 hours.`, `${m.name} notée à ${t}. ${spoken} sur les dernières 24 heures.`));
  }
  function undoPrn(t) {
    if (T.busy) return;
    const li = t.closest('li'), id = t.dataset.id, ts = Number(t.dataset.t), key = t.dataset.key;
    const lab = li?.querySelector('.pn__t')?.textContent || core.hm(new Date(ts));
    const done = () => {
      T.busy = false;
      if (key) core.undo(key); else core.undoExtra(id, ts);
      toast(L(`Blown out. ${lab} is off the tally.`, `Soufflée. ${lab} sort du compte.`));
      say(L(`Undone. ${lab} is off the tally.`, `Annulé. ${lab} sort du compte.`));
      el.querySelector(`[data-fid="prn-${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    };
    if (rm() || !li) return done();
    T.busy = true;
    li.insertAdjacentHTML('beforeend', `<span class="pn__smoke" aria-hidden="true">${SMOKE}</span>`);
    const h = li.offsetHeight;
    li.style.overflow = 'hidden';
    li.animate([{ height: h + 'px', opacity: 1 }, { height: h + 'px', opacity: 1, offset: .45 }, { height: '0px', minHeight: '0px', opacity: 0, borderTopWidth: '0px' }],
      { duration: 560, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(done, done);
  }

  // A7 undo: douse the flame, then a puff of smoke after the redraw
  async function undo(key) {
    const r = root(); if (!r || T.busy) return;
    const d = M.doses.find(x => x.key === key); if (!d) { core.undo(key); return; }
    const wasTaken = d.st === 'taken';
    const flame = r.querySelector('.mt' + sel(key) + ' .mt__fire svg');
    if (wasTaken && flame && !rm()) {
      T.busy = true;
      try { await flame.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(.2,.4)', opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' }).finished; } catch (e) { /* cancelled */ }
      T.busy = false;
    }
    if (wasTaken) T.puff = key;
    core.undo(key);
    if (wasTaken) { const w = L(`Blown out. ${d.time} ${d.med.name} is back in the box.`, `Soufflée. ${d.med.name} de ${d.time} retourne dans la boîte.`); toast(w); say(w); }
    else { toast(L(`Unskipped. ${d.time} ${d.med.name} is back in the box.`, `Plus sautée. ${d.med.name} de ${d.time} retourne dans la boîte.`)); say(L(`${d.time} ${d.med.name} is back in the box.`, `${d.med.name} de ${d.time} retourne dans la boîte.`)); }
  }
  T.view = { undo: k => (alive ? undo(k) : null) };

  function onClick(e) {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'cal') exportCal(false);
    else if (act === 'row') {
      const d = M.doses.find(x => x.key === t.dataset.key); if (!d) return;
      if (d.st === 'taken' || d.st === 'skipped') undo(d.key); else take(d.key, t);
    } else if (act === 'skip') {
      const d = M.doses.find(x => x.key === t.dataset.key); if (!d || T.busy || WHOA.open) return;
      core.answer(d.key, 'skipped');   // saves; Today redraws with the row SKIPPED
      toast(L(`Left in the box. ${d.time} ${d.med.name} skipped.`, `Laissée dans la boîte. ${d.med.name} de ${d.time} sautée.`), () => undoKey(d.key));
      say(L(`${d.time} ${d.med.name} skipped.`, `${d.med.name} de ${d.time} sautée.`));
      el.querySelector(`[data-fid="row-${CSS.escape(d.key)}"]`)?.focus({ preventScroll: true });
    } else if (act === 'prn') takePrn(t.dataset.id, t);
    else if (act === 'prnundo') undoPrn(t);
    else if (act === 'prnall') {
      const id = t.dataset.id; PN.all.add(id); draw(false);
      root()?.querySelector(`[data-prn="${CSS.escape(id)}"] .pn__log li:nth-child(4) .pn__undo`)?.focus({ preventScroll: true });
    }
  }
  draw(!re);
  return {
    tick() {
      if (!alive || T.busy || WHOA.open) return;
      const m = todayModel();
      if (sigOf(m) !== T.sig) draw(false); else M = m;
    },
    destroy() { alive = false; }
  };
});
// Undo from the toast: blow it out on Today if it is on screen, else just put it back.
function undoKey(key) {
  if (document.querySelector('#app .today') && T.view) T.view.undo(key);
  else { core.undo(key); const i = core.info(key); if (i) toast(L(`Blown out. ${i.time} ${i.med.name} is back in the box.`, `Soufflée. ${i.med.name} de ${i.time} retourne dans la boîte.`)); }
}

// =====================================================================
// S02 ADD / EDIT
// =====================================================================
const FORM = { key: '', F: null, returnTo: '#/today', confirmDel: false, chkOk: null, undo: null, autoLims: false };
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
const NONE_SET = L('None set', 'Aucune');
const PV_EMPTY = L('Your med, ready to strike', 'Ton médicament, prêt à craquer');
const SAVE_CH = L('Save changes', 'Enregistrer');
const INTO_BOX = L('Into the box', 'Dans la boîte');
const KEEP_IT = L('Keep it', 'Le garder');
const unitShort = F => F.every.unit === 'h' ? (F.every.n === 1 ? L('hour', 'heure') : L('hours', 'heures')) : 'min';
const unitAria = F => L(`Switch unit, now ${F.every.unit === 'h' ? 'hours' : 'minutes'}`, `Changer d’unité, en ${F.every.unit === 'h' ? 'heures' : 'minutes'} pour l’instant`);
const NUM_ERR = L('Numbers only, like 400 or 2.5.', 'Des chiffres seulement, comme 400 ou 2,5.');
const END_HELP = on => on ? L('After the last day it moves to Finished boxes. Its calendar events stop that day too.', 'Après le dernier jour, il passe dans Boîtes terminées. Ses rendez-vous du calendrier s’arrêtent ce jour-là aussi.')
  : L('Keeps going until you nap or remove it.', 'Continue jusqu’à ce que tu le mettes en pause ou le retires.');

function newForm(med) {
  if (med) {
    const F = { ...JSON.parse(JSON.stringify(med)), endOn: !!med.end };
    F.amt = med.amount ? num(med.amount) : '';
    F.unit = med.amount ? med.unit : '';
    F.max = med.maxDay ? num(med.maxDay) : '';
    // an old free-text dose core could not read: offer it once, pre-filled into Note
    F.legacy = !med.amount && med.dose ? med.dose : '';
    if (F.legacy && !F.note) F.note = F.legacy;
    F.apart = core.apartRules(med.id).map(r => ({ id: r.id, gap: r.gap }));
    F.apPick = { id: '', gap: 0 };
    F.limsOpen = limited(med);
    return F;
  }
  const used = new Set(core.S.meds.map(m => m.color));
  return { name: '', amt: '', unit: '', max: '', minGap: 0, apart: [], apPick: { id: '', gap: 0 }, legacy: '', limsOpen: false, note: '', form: 'Tablet', color: core.COLORS.find(c => !used.has(c)) || core.COLORS[0], mode: 'times', times: ['08:00'],
    every: { n: 4, unit: 'h' }, from: '08:00', until: '20:00', days: [0, 1, 2, 3, 4, 5, 6], end: '', endOn: false };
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
    maxDay: ok && mx > 0 ? mx : 0, minGap: F.minGap, apart: F.apart.map(r => ({ ...r })),
    times: [...F.times], every: { n: F.every.n, unit: F.every.unit }, from: F.from, until: F.until, days: [...F.days],
    end: F.endOn ? F.end : ''
  };
}
function limSum(F) {
  const d = formData(F);
  const parts = [limText({ maxDay: d.maxDay, unit: d.unit, minGap: d.minGap }), ...apartRows(F).map(r => L(`${core.gapText(r.gap)} from ${r.name}`, `${core.gapText(r.gap)} d’écart avec ${r.name}`))].filter(Boolean);
  return parts.join(', ') || NONE_SET;
}
const intervalTimes = F => toMin(F.until) > toMin(F.from) ? core.timesOf({ mode: 'every', every: F.every, from: F.from, until: F.until }) : [];
const planTimes = F => F.mode === 'times' ? [...F.times].sort() : F.mode === 'every' ? intervalTimes(F) : [];
function summaryText(F) {
  const sl = intervalTimes(F);
  if (!sl.length) return L('Until has to be later than From.', 'Jusqu’à doit être plus tard que De.');
  const list = sl.length > 6 ? sl.slice(0, 4).join(', ') + ' ... ' + sl[sl.length - 1] : sl.join(', ');
  return L(`${plural(sl.length, 'match', 'matches')} a day: ${list}`, `${plural(sl.length, 'allumette')} par jour : ${list}`);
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
  const aparts = probs.filter(p => p.type === 'apart').map(p => p.apart
    ? L(`<b>${p.a}</b> is only <b>${durText(p.apart)}</b> from ${E(p.other)} at <b>${p.b}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart.`,
      `<b>${p.a}</b> n’est qu’à <b>${durText(p.apart)}</b> de ${E(p.other)} à <b>${p.b}</b>. Garde <b>${core.gapText(p.gap)}</b> entre les deux.`)
    : L(`<b>${p.a}</b> is at the same time as ${E(p.other)}. Keep them <b>${core.gapText(p.gap)}</b> apart.`,
      `<b>${p.a}</b> tombe en même temps que ${E(p.other)}. Garde <b>${core.gapText(p.gap)}</b> entre les deux.`));
  const room = Math.max(1, 3 - lines.length - Math.min(aparts.length, 1));   // keep a seat for a clash with another med
  const shownGaps = gaps.slice(0, room);
  shownGaps.forEach(g => lines.push(g.wrap
    ? L(`<b>${g.a}</b> tonight and <b>${g.b}</b> tomorrow are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`,
      `<b>${g.a}</b> ce soir et <b>${g.b}</b> demain n’ont que <b>${durText(g.apart)}</b> d’écart. Ton écart est de <b>${core.gapText(data.minGap)}</b>.`)
    : L(`<b>${g.a}</b> and <b>${g.b}</b> are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`,
      `<b>${g.a}</b> et <b>${g.b}</b> n’ont que <b>${durText(g.apart)}</b> d’écart. Ton écart est de <b>${core.gapText(data.minGap)}</b>.`)));
  const rest = gaps.length - shownGaps.length;
  if (rest) lines.push(L(`+${rest} more ${rest === 1 ? 'gap' : 'gaps'} too short`, `+${rest} ${rest === 1 ? 'autre écart trop court' : 'autres écarts trop courts'}`));
  const shownApart = aparts.slice(0, Math.max(1, 4 - lines.length));
  lines.push(...shownApart);
  if (aparts.length > shownApart.length) lines.push(L(`+${aparts.length - shownApart.length} more too close to other meds`, `+${aparts.length - shownApart.length} de plus trop près d’autres médicaments`));
  let sug = null;
  if (!oneOver) {
    const s = F.mode === 'every' && toMin(F.until) > toMin(F.from) ? core.suggestTimes(data, F.from, F.until) : core.suggestTimes(data);
    if (s.length && !core.planCheck({ ...data, mode: 'times', times: s }).length) sug = s;
  }
  return { lines, sug };
}
const chipsHtml = (times, fresh, stagger) => times.map((t, i) => `<button type="button" class="chip sq${t === fresh || stagger ? ' is-new' : ''}" data-act="rmtime" data-t="${t}" data-fid="time-${t}" aria-label="${L('Remove', 'Retirer')} ${t}"${stagger ? ` style="animation-delay:${i * 60}ms"` : ''}>${t}${I.xCoral}</button>`).join('');

function limsHtml(F) {
  return `<section class="card lims" data-lims>
    <button type="button" class="lims__hd" aria-expanded="${F.limsOpen}" aria-controls="lims-body" data-act="lims" data-fid="lims">
      <span class="lims__ic" aria-hidden="true">${I.shield}</span>
      <span class="lims__t">${L('Safety limits', 'Limites de sécurité')}<small data-limsum>${NONE_SET}</small><small class="lims__why" data-limsum2 hidden>${L('As-needed meds are where limits earn their keep.', 'C’est pour les médicaments au besoin que les limites servent le plus.')}</small></span>
      ${I.chevDown}
    </button>
    <div class="lims__body" id="lims-body"${F.limsOpen ? '' : ' hidden'}>
      <p class="help" style="margin-top:0">${L('Copy these from the leaflet or from your doctor. Pillbell never suggests a number.', 'Recopie-les depuis la notice ou ce que dit ton médecin. Pillbell ne propose jamais de chiffre.')}</p>
      <label class="label" for="f-max">${L('Max per day', 'Max par jour')}</label>
      <div class="lims__max">
        <input id="f-max" class="input" type="text" inputmode="decimal" autocomplete="off" value="${E(F.max)}" data-fid="f-max" aria-describedby="lims-unit h-max e-max e-maxlow">
        <span class="lims__unit" id="lims-unit" data-limunit></span>
      </div>
      <p class="help" id="h-max">${L('Counted over any 24 hours, not just since midnight.', 'Compté sur n’importe quelles 24 heures, pas seulement depuis minuit.')}</p>
      <p class="err" id="e-max" hidden>${NUM_ERR}</p>
      <p class="err" id="e-maxlow" hidden>${L("That's less than one dose. Double-check the leaflet.", 'C’est moins qu’une prise. Revérifie la notice.')}</p>
      <fieldset class="lims__gap">
        <legend class="label">${L('Min time between doses', 'Écart minimum entre les prises')}</legend>
        <div class="chips gapchips">${core.GAPS.map(g => `<label class="chip"><input class="sr-only" type="radio" name="gap" value="${g}" data-fid="gap-${g}"${F.minGap === g ? ' checked' : ''}>${g ? core.gapText(g) : L('None', 'Aucun')}</label>`).join('')}</div>
      </fieldset>
      <div class="apart" data-apart>${apartHtml(F)}</div>
    </div>
  </section>`;
}

// ---------- keep apart from other meds (a rule works both ways, whichever med stores it) ----------
function apartRows(F) {
  return F.apart.map(r => { const o = core.medById(r.id); return o ? { ...r, name: o.name, color: o.color, paused: !!o.paused } : null; }).filter(Boolean);
}
const apartOthers = F => core.S.meds.filter(m => m.id !== F.id && !F.apart.some(r => r.id === m.id));
function apartHtml(F) {
  const rows = apartRows(F), others = apartOthers(F), anyOther = core.S.meds.some(m => m.id !== F.id);
  if (F.apPick.id && !others.some(m => m.id === F.apPick.id)) F.apPick.id = '';
  const list = rows.length ? `<ul class="apart__list" aria-label="${L('Kept apart from', 'Espacé de')}">${rows.map(r => `<li class="apart__row" data-apid="${E(r.id)}">
      <span class="head head--dot" style="--c:${E(r.color)}" aria-hidden="true"></span><span class="apart__name">${E(r.name)}</span><span class="apart__gap">${core.gapText(r.gap)}</span>
      <button type="button" class="iconbtn apart__rm sq" data-act="aprm" data-id="${E(r.id)}" data-fid="aprm-${E(r.id)}" aria-label="${E(L(`Stop keeping apart from ${r.name}`, `Ne plus espacer de ${r.name}`))}">${I.x}</button></li>`).join('')}</ul>` : '';
  let add;
  if (!anyOther) add = `<p class="slip">${L('Add the other medication first, then come back.', 'Ajoute d’abord l’autre médicament, puis reviens ici.')}</p>`;
  else if (!others.length) add = `<p class="help">${L('Every other med already has a rule here.', 'Tous les autres médicaments ont déjà une règle ici.')}</p>`;
  else add = `<div class="apart__add">
      <label class="sr-only" for="f-apmed">${L('Medication to keep apart from', 'Médicament à espacer')}</label>
      <span class="select"><select id="f-apmed" class="input" data-fid="f-apmed" aria-describedby="e-apart">
        <option value="">${L('Pick a med', 'Choisis un médicament')}</option>${others.map(m => `<option value="${E(m.id)}"${F.apPick.id === m.id ? ' selected' : ''}>${E(m.name)}${m.paused ? L(' (napping)', ' (en pause)') : ''}</option>`).join('')}
      </select></span>
      <fieldset class="apart__gaps"><legend class="sr-only">${L('At least this far apart', 'Au moins cet écart')}</legend>
        <div class="chips">${core.APART_GAPS.map(g => `<label class="chip chip--sm"><input class="sr-only" type="radio" name="apgap" value="${g}" data-fid="apgap-${g}"${F.apPick.gap === g ? ' checked' : ''}>${core.gapText(g)}</label>`).join('')}</div>
      </fieldset>
      <button type="button" class="btn btn--sm btn--yellow sq apart__go" data-act="apadd" data-fid="apadd">${L('Keep apart', 'Espacer')}</button>
      <p class="err" id="e-apart" hidden>${L('Pick a med and a gap first.', 'Choisis d’abord un médicament et un écart.')}</p>
    </div>`;
  return `<span class="label" id="apart-l">${L('Keep apart from', 'Espacer de')}</span>
    <p class="help apart__help">${L('Some pairs need space, like a probiotic and an antibiotic. Copy the gap from the leaflet or your doctor. It works both ways.', 'Certains duos ont besoin d’air, comme un probiotique et un antibiotique. Recopie l’écart depuis la notice ou ce que dit ton médecin. Ça marche dans les deux sens.')}</p>
    ${list}${add}`;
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
    el.innerHTML = `<div class="app sheet${re ? '' : ' enter'}"><header class="fhd"><a class="iconbtn sq" href="#/meds" aria-label="${L('Close', 'Fermer')}">${I.x}</a><h1 class="A fhd__t">${L('EDIT MATCH', 'MODIFIER')}</h1></header>
      <div class="page"><p class="help">${L("That medication isn't in the box any more.", 'Ce médicament n’est plus dans la boîte.')}</p><p style="margin-top:16px"><a class="btn btn--primary" href="#/meds">${L('Back to My meds', 'Retour à Mes médicaments')}</a></p></div></div>`;
    return;
  }
  const today = core.ymd(new Date());
  const prn = F.mode === 'asneeded';
  el.innerHTML = `<div class="app sheet${re ? '' : ' enter'}">
  <header class="fhd"><a class="iconbtn sq" href="${FORM.returnTo}" aria-label="${L('Close without saving', 'Fermer sans enregistrer')}" data-fid="close">${I.x}</a><h1 class="A fhd__t">${id ? L('EDIT MATCH', 'MODIFIER') : L('NEW MATCH', 'NOUVELLE ALLUMETTE')}</h1></header>
  <form class="page fpage" id="medform" novalidate data-scroll>
    <div class="pv" aria-hidden="true"><span class="pv__stick" data-pvname>${E(F.name.trim() || PV_EMPTY)}</span><span class="pv__head" style="--c:${E(F.color)}"></span></div>
    <label class="label" for="f-name">${L('Name', 'Nom')}</label>
    <input id="f-name" class="input" name="name" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="${L('Amoxicillin', 'Amoxicilline')}" value="${E(F.name)}" data-fid="f-name" aria-describedby="e-name">
    <p class="err" id="e-name" hidden>${L("Every match needs a name. What's it called?", 'Chaque allumette a besoin d’un nom. Comment il s’appelle ?')}</p>
    <div class="two">
      <div><label class="label" for="f-amt">${L('Amount', 'Quantité')}</label>
        <input id="f-amt" class="input" name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="400" value="${E(F.amt)}" data-fid="f-amt" aria-describedby="h-amt e-amt"></div>
      <div><label class="label" for="f-unit">${L('Unit', 'Unité')}</label>
        <span class="select"><select id="f-unit" class="input" name="unit" data-fid="f-unit" aria-describedby="h-amt e-unit">
          <option value="">${L('None', 'Aucune')}</option>${core.UNITS.map(u => `<option value="${u}"${F.unit === u ? ' selected' : ''}>${E(core.unitLabel(u))}</option>`).join('')}
        </select></span></div>
    </div>
    <p class="help" id="h-amt">${L('Optional. Fill both to use Safety limits.', 'Facultatif. Remplis les deux pour utiliser les limites de sécurité.')}</p>
    <p class="err" id="e-amt" hidden>${NUM_ERR}</p>
    <p class="err" id="e-unit" hidden>${L('Pick a unit for that amount.', 'Choisis une unité pour cette quantité.')}</p>
    ${F.legacy ? `<p class="slip">${L(`Your old dose said "${E(F.legacy)}". Pop it into Amount and Unit, or keep it in the Note.`, `Ton ancienne dose disait « ${E(F.legacy)} ». Mets-la dans Quantité et Unité, ou garde-la dans la note.`)}</p>` : ''}
    <label class="label" for="f-note">${L('Note', 'Note')}</label>
    <input id="f-note" class="input" name="note" maxlength="120" autocomplete="off" placeholder="${L('With food', 'Pendant le repas')}" value="${E(F.note)}" data-fid="f-note">
    <span class="label">${L('Form', 'Forme')}</span>
    ${segHtml('form', L('Form', 'Forme'), core.FORMS.map(f => [f, core.formLabel(f)]), F.form)}
    <span class="label">${L('Head colour', 'Couleur de la tête')}</span>
    <div class="colours" role="group" aria-label="${L('Head colour', 'Couleur de la tête')}">${core.COLORS.map(c => `<button type="button" class="colour" data-act="colour" data-c="${c}" data-fid="col-${c}" aria-label="${COLOUR_NAMES[c] || c}" aria-pressed="${c === F.color}"><span style="--c:${c}"></span></button>`).join('')}</div>
    <span class="label">${L('Schedule', 'Horaire')}</span>
    ${segHtml('mode', L('Schedule', 'Horaire'), [['times', L('Set times', 'Heures fixes')], ['every', L('Every X', 'Toutes les X')], ['asneeded', L('As needed', 'Au besoin')]], F.mode)}
    <div data-wrap="times"${F.mode === 'times' ? '' : ' hidden'}>
      <div class="chips" data-chips>${chipsHtml(F.times)}<span class="addtime"><button type="button" class="chip chip--add sq" data-act="addtime" data-fid="addtime">${L('+ Add time', '+ Ajouter une heure')}</button><input type="time" class="addtime__in" tabindex="-1" aria-hidden="true" data-addtime></span></div>
      <div class="addrow" data-addrow hidden><label class="sr-only" for="f-addtime">${L('New time', 'Nouvelle heure')}</label><input id="f-addtime" type="time" class="input" value="12:00"><button type="button" class="btn btn--sm btn--yellow sq" data-act="addconfirm">${L('Add', 'Ajouter')}</button></div>
      <p class="err" id="e-times" hidden>${L('Add at least one time.', 'Ajoute au moins une heure.')}</p>
    </div>
    <div data-wrap="every"${F.mode === 'every' ? '' : ' hidden'}>
      <div class="stepper">
        <button type="button" class="day sq" data-act="dec" aria-label="${L('Less time between', 'Moins d’écart')}" data-fid="dec">-</button>
        <span class="stepper__v A" aria-live="polite" data-ev>${F.every.n}</span>
        <button type="button" class="day sq" data-act="inc" aria-label="${L('More time between', 'Plus d’écart')}" data-fid="inc">+</button>
        <button type="button" class="chip chip--sm sq" data-act="unit" data-fid="unit" data-unit aria-label="${E(unitAria(F))}">${E(unitShort(F))}</button><span class="stepper__lbl">${L('apart', 'd’écart')}</span></div>
      <div class="two"><div><label class="label" for="f-from">${L('From', 'De')}</label><input id="f-from" class="input" type="time" value="${F.from}" data-fid="f-from"></div>
        <div><label class="label" for="f-until">${L('Until', 'Jusqu’à')}</label><input id="f-until" class="input" type="time" value="${F.until}" data-fid="f-until"></div></div>
      <p class="slip" aria-live="polite" data-summary>${E(summaryText(F))}</p>
    </div>
    <div data-wrap="prn"${prn ? '' : ' hidden'}>
      <p class="slip">${L('No schedule, so it stays out of your calendar. It waits with the Spare matches on Today, next to an "I took one" button.', 'Pas d’horaire, donc il reste hors de ton calendrier. Il attend avec les allumettes de secours sur Aujourd’hui, à côté d’un bouton « J’en ai pris une ».')}</p>
    </div>
    <div data-chkbox role="status" aria-live="polite"></div>
    ${limsHtml(F)}
    <div data-wrap="days"${prn ? ' hidden' : ''}>
      <span class="label">${L('Repeat on', 'Jours')}</span>
      <div class="days" role="group" aria-label="${L('Repeat days', 'Jours de répétition')}" data-days>${DAY_ORDER.map(d => `<button type="button" class="day sq" data-act="day" data-d="${d}" data-fid="day-${d}" aria-label="${DAY_FULL[d]}" aria-pressed="${F.days.includes(d)}">${DAY_FULL[d][0]}</button>`).join('')}</div>
      <p class="err" id="e-days" hidden>${L('Pick at least one day.', 'Choisis au moins un jour.')}</p>
    </div>
    <span class="label">${L('Course ends', 'Fin du traitement')}</span>
    ${segHtml('ends', L('Course ends', 'Fin du traitement'), [['ongoing', L('Ongoing', 'En continu')], ['date', L('On a date', 'À une date')]], F.endOn ? 'date' : 'ongoing')}
    <div data-wrap="end"${F.endOn ? '' : ' hidden'}><label class="sr-only" for="f-end">${L('Last day', 'Dernier jour')}</label><input id="f-end" class="input" style="margin-top:10px" type="date" min="${today}" value="${E(F.end)}" data-fid="f-end"><p class="err" id="e-end" hidden>${L('Pick the last day.', 'Choisis le dernier jour.')}</p></div>
    <p class="help" data-endhelp>${END_HELP(F.endOn)}</p>
    ${id ? `<div class="delzone" data-del>${delHtml(F)}</div>` : ''}
  </form>
  <footer class="ffoot"><button type="submit" form="medform" class="btn btn--primary btn--block sq" data-save data-fid="save">${id ? SAVE_CH : INTO_BOX}</button></footer>
</div>`;
  const r = el.querySelector('.app'), form = r.querySelector('form');
  let session = null;   // the chip added by the current time-picker session
  let failing = false;  // the schedule check currently says no

  const $ = s => r.querySelector(s);
  const show = (s, on) => { const n = $(s); if (n) n.hidden = !on; };
  const refreshEvery = () => {
    $('[data-ev]').textContent = F.every.n;
    const u = $('[data-unit]'); u.textContent = unitShort(F);
    u.setAttribute('aria-label', unitAria(F));
    const bad = F.mode === 'every' && !intervalTimes(F).length, sum = $('[data-summary]');
    sum.textContent = summaryText(F); sum.classList.toggle('is-bad', bad);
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
      btn.insertAdjacentHTML('beforebegin', `<p class="ffoot__note" id="save-note">${L('These times break your limits. You can still save.', 'Ces heures dépassent tes limites. Tu peux quand même enregistrer.')}</p>`);
      btn.setAttribute('aria-describedby', 'save-note');
    } else if (!failing && note) { note.remove(); btn.removeAttribute('aria-describedby'); }
    btn.textContent = failing ? L('Save anyway', 'Enregistrer quand même') : id ? SAVE_CH : INTO_BOX;
  };
  const refreshChk = () => {
    const box = $('[data-chkbox]'), model = chkModel(F);
    failing = !!model;
    let html = '';
    if (FORM.chkOk && !model) {
      html = `<div class="chk chk--ok" data-chk><p class="chk__ok"><span class="tag tag--ok stamp">${L('SORTED', 'ARRANGÉ')}</span>${E(FORM.chkOk)}</p>
        <button type="button" class="btn btn--sm btn--ghost sq" data-act="unfix" data-fid="unfix">${L('Put my times back', 'Remettre mes heures')}</button></div>`;
    } else if (model) {
      FORM.chkOk = null;
      html = `<div class="chk" data-chk><p class="eb">${L('Schedule check', 'Vérif des horaires')}</p><p class="chk__t">${L('These times break your limits.', 'Ces heures dépassent tes limites.')}</p>
        <div class="chk__facts">${model.lines.map(l => `<p>${l}</p>`).join('')}</div>
        ${model.sug ? `<div class="chk__fix"><button type="button" class="btn btn--sm btn--yellow sq" data-act="fixit" data-fid="fixit" aria-describedby="chk-sug">${L('Fix it for me', 'Arrange-moi ça')}</button>
          <span class="chk__sug" id="chk-sug">${L('Makes it', 'Ça donne')} ${model.sug.join(', ')}</span></div>` : ''}</div>`;
    }
    if (box.dataset.html !== html) {
      const was = box.dataset.html;
      box.innerHTML = html; box.dataset.html = html;
      if (html && !was) box.firstElementChild.classList.add('rise');
    }
    refreshFoot();
  };
  const drawApart = () => { $('[data-apart]').innerHTML = apartHtml(F); };
  const refresh = () => { refreshEvery(); refreshLims(); refreshChk(); };
  const edited = () => { FORM.chkOk = null; FORM.undo = null; refresh(); };
  const addTime = t => {
    if (!/^\d\d:\d\d$/.test(t)) return;
    if (session === t) return;
    if (session) F.times = F.times.filter(x => x !== session);
    if (F.times.includes(t)) { session = null; renderChips(); toast(L(`${t} is already on the list.`, `${t} est déjà dans la liste.`)); return; }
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
      FORM.chkOk = L(`${sug.join(', ')}. All inside your limits.`, `${sug.join(', ')}. Tout tient dans tes limites.`);
    } else {
      const switched = F.mode !== 'times';
      F.mode = 'times'; F.times = [...sug];
      FORM.chkOk = L(`${switched ? `Switched to set times: ${sug.join(', ')}` : sug.join(', ')}. All inside your limits.`,
        `${switched ? `Passé en heures fixes : ${sug.join(', ')}` : sug.join(', ')}. Tout tient dans tes limites.`);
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
      if (name === 'ends') { F.endOn = v === 'date'; show('[data-wrap="end"]', F.endOn); $('[data-endhelp]').textContent = END_HELP(F.endOn); }
      return;
    }
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'colour') {
      F.color = t.dataset.c;
      r.querySelectorAll('.colour').forEach(b => b.setAttribute('aria-pressed', String(b === t)));
      const p = $('.pv__head'); p.style.setProperty('--c', F.color); replay(p, 'squash');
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
    else if (act === 'apadd') {
      const { id: oid, gap } = F.apPick;
      if (!oid || !gap) { show('#e-apart', true); ($('#f-apmed')?.value ? $('[name="apgap"]') : $('#f-apmed'))?.focus(); return; }
      F.apart = [...F.apart, { id: oid, gap }]; F.apPick = { id: '', gap: 0 };
      drawApart(); edited();
      say(L(`Keeping ${core.medById(oid)?.name || 'it'} ${core.gapText(gap)} apart.`, `${core.medById(oid)?.name || 'Il'} sera espacé de ${core.gapText(gap)}.`));
      ($('#f-apmed') || $(`[data-fid="aprm-${CSS.escape(oid)}"]`))?.focus({ preventScroll: true });
    } else if (act === 'aprm') {
      const oid = t.dataset.id, i = F.apart.findIndex(r => r.id === oid), name = core.medById(oid)?.name || L('that med', 'ce médicament');
      const done = () => {
        F.apart = F.apart.filter(r => r.id !== oid); drawApart(); edited();
        say(L(`No longer kept apart from ${name}.`, `Plus espacé de ${name}.`));
        const rms = r.querySelectorAll('[data-act="aprm"]');
        (rms[Math.min(i, rms.length - 1)] || $('#f-apmed') || $('[data-act="lims"]'))?.focus({ preventScroll: true });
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
      core.removeMed(id); toast(L(`${name} is out of the box.`, `${name} est sorti de la boîte.`)); ctx.go('#/meds');
    }
  });
  r.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'f-name') {
      F.name = t.value; $('[data-pvname]').textContent = t.value.trim() || PV_EMPTY;
      if (t.value.trim()) { t.classList.remove('is-bad'); show('#e-name', false); }
    } else if (t.id === 'f-note') F.note = t.value;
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
    else if (t.id === 'f-apmed') { F.apPick.id = t.value; show('#e-apart', false); }
    else if (t.name === 'apgap') { F.apPick.gap = Number(t.value); show('#e-apart', false); }
  });
  r.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'f-unit' && F.unit !== t.value) { F.unit = t.value; edited(); }
    else if (t.name === 'gap' && F.minGap !== Number(t.value)) { F.minGap = Number(t.value); edited(); }
    else if (t.id === 'f-apmed') F.apPick.id = t.value;
    else if (t.name === 'apgap') F.apPick.gap = Number(t.value);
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
      toast(L('A couple of things are missing.', 'Il manque une ou deux choses.'));
      return;
    }
    const data = formData(F), stillFailing = !!chkModel(F);
    core.upsertMed(data, id || undefined);
    FORM.key = '';
    toast(stillFailing ? L('Saved. Your limits still say no to these times.', 'Enregistré. Tes limites disent toujours non à ces heures.') : id ? L('Changes saved.', 'Modifications enregistrées.') : L(`Saved. ${data.name} is in the box.`, `Enregistré. ${data.name} est dans la boîte.`));
    ctx.go(FORM.returnTo);
  });
}
function delHtml(F) {
  if (!FORM.confirmDel) return `<button type="button" class="btn btn--danger-outline btn--block sq" data-act="askdel" data-fid="askdel">${L('Delete this medication', 'Supprimer ce médicament')}</button>`;
  return `<div class="confirm" role="alert"><p>${L(`Delete ${E(F.name || 'this medication')}? Its past strikes leave Stats too.`, `Supprimer ${E(F.name || 'ce médicament')} ? Ses allumettes passées quittent aussi les Stats.`)}</p>
    <div class="btn-row"><button type="button" class="btn btn--sm btn--cream sq" data-act="keep" data-fid="keep">${KEEP_IT}</button><button type="button" class="btn btn--sm btn--danger sq" data-act="dodel" data-fid="dodel">${L('Delete', 'Supprimer')}</button></div></div>`;
}

// =====================================================================
// S04 MY MEDS
// =====================================================================
const MEDS = { confirm: null };
function daysShort(days) {
  if (days.length === 7) return L('every day', 'tous les jours');
  if (days.join() === '1,2,3,4,5') return L('Mon to Fri', 'lun. au ven.');
  if (days.join() === '0,6') return L('Sat and Sun', 'sam. et dim.');
  return core.daysText(days);
}
function schedLine(m) {
  if (m.mode === 'asneeded') return L('As needed', 'Au besoin');
  const base = m.mode === 'every' ? L(`Every ${m.every.n} ${m.every.unit === 'h' ? 'h' : 'min'}, ${m.from} to ${m.until}`, `Toutes les ${m.every.n} ${m.every.unit === 'h' ? 'h' : 'min'}, de ${m.from} à ${m.until}`) : m.times.join(', ');
  return `${base} · ${daysShort(m.days)}`;
}
const pageMeds = page('meds', (el, arg, re) => {
  if (!re) MEDS.confirm = null;
  const meds = core.S.meds, today = core.ymd(new Date());
  const act = meds.filter(m => !core.isGraduated(m, today)), grad = meds.filter(m => core.isGraduated(m, today));
  const nap = act.filter(m => m.paused).length;
  const card = (m, i) => {
    const conf = MEDS.confirm === m.id, prn = m.mode === 'asneeded', hid = `mh-${i}`;
    const tag = m.paused ? `<span class="tag tag--napping">${L('NAPPING', 'EN PAUSE')}</span>` : prn ? `<span class="tag tag--asneeded">${L('AS NEEDED', 'AU BESOIN')}</span>` : `<span class="tag tag--ok">${L('ACTIVE', 'ACTIF')}</span>`;
    return `<article class="box${m.paused ? ' is-napping' : ''}${re ? '' : ' rise'}" data-med="${E(m.id)}" aria-labelledby="${hid}"${re ? '' : ` style="animation-delay:${Math.min(i, 10) * 60}ms"`}>
      <span class="box__edge" aria-hidden="true"></span>
      <div class="box__body">
        <div class="box__top"><span class="head head--box" style="--c:${E(m.color)}" aria-hidden="true"></span><h2 id="${hid}">${E(m.name)}</h2>${tag}</div>
        ${[core.doseText(m), m.form].filter(Boolean).length ? `<p class="box__line">${E([core.doseText(m), m.form && core.formLabel(m.form)].filter(Boolean).join(' · '))}</p>` : ''}
        <p class="box__line">${I.clock}<span>${E(schedLine(m))}</span></p>
        ${limited(m) ? `<p class="box__line">${I.shield}<span>${E(core.limitText(m))}</span></p>` : ''}
        ${m.note ? `<p class="box__line">${E(m.note)}</p>` : ''}
        ${m.end ? `<p class="box__line">${L('Ends', 'Fin le')} ${E(fmtDate(m.end))}</p>` : ''}
        ${m.paused ? `<p class="box__line box__nap"><span class="zz" aria-hidden="true">z z</span><span>${L('Napping. Off the Today list until you wake it.', 'En pause. Hors de la liste du jour jusqu’à ce que tu le réactives.')}</span></p>` : ''}
        ${conf ? `<div class="confirm" role="alert"><p>${L(`Say goodbye to ${E(m.name)}? Its past strikes leave Stats too.`, `Dire au revoir à ${E(m.name)} ? Ses allumettes passées quittent aussi les Stats.`)}</p>
            <div class="btn-row"><button class="btn btn--sm btn--cream sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">${KEEP_IT}</button><button class="btn btn--sm btn--danger sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">${L('Remove', 'Retirer')}</button></div></div>`
          : `<div class="box__acts"><a class="btn btn--sm btn--ghost sq" href="#/edit/${encodeURIComponent(m.id)}" aria-label="${L('Edit', 'Modifier')} ${E(m.name)}" data-fid="edit-${E(m.id)}">${L('Edit', 'Modifier')}</a>
            <button class="btn btn--sm btn--ghost sq" data-act="nap" data-id="${E(m.id)}" data-fid="nap-${E(m.id)}" aria-label="${m.paused ? L('Wake up', 'Réactiver') : L('Nap', 'Mettre en pause')} ${E(m.name)}">${m.paused ? L('Wake up', 'Réactiver') : L('Nap', 'Pause')}</button>
            <button class="btn btn--sm btn--coral sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="${L('Remove', 'Retirer')} ${E(m.name)}">${L('Remove', 'Retirer')}</button></div>`}
      </div>
    </article>`;
  };
  const finCard = m => `<div class="fin" data-med="${E(m.id)}"><div class="fin__row">${I.burnt}
      <div class="fin__body"><p class="fin__name">${E(m.name)}</p><p class="fin__sub">${E([core.doseText(m), L(`finished ${fmtDate(m.end)}`, `terminé le ${fmtDate(m.end)}`)].filter(Boolean).join(' · '))}</p></div>
      ${MEDS.confirm === m.id ? '' : `<button class="iconbtn sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="${E(L(`Clear ${m.name} from finished boxes`, `Retirer ${m.name} des boîtes terminées`))}">${I.x}</button>`}</div>
      ${MEDS.confirm === m.id ? `<div class="confirm" role="alert"><p>${L(`Clear ${E(m.name)}? Its past strikes leave Stats too.`, `Retirer ${E(m.name)} ? Ses allumettes passées quittent aussi les Stats.`)}</p><div class="btn-row"><button class="btn btn--sm btn--cream sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">${KEEP_IT}</button><button class="btn btn--sm btn--danger sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">${L('Clear', 'Retirer')}</button></div></div>` : ''}</div>`;
  el.innerHTML = `<div class="app">
    <div class="page${re ? '' : ' enter'}" data-scroll>
      <header class="phd"><h1 class="A ptitle">${L('MY MEDS', 'MES MÉDOCS')}</h1><p class="eb">${act.length ? L(`${act.length} IN THE BOX${nap ? ` · ${nap} NAPPING` : ''}`, `${act.length} DANS LA BOÎTE${nap ? ` · ${nap} EN PAUSE` : ''}`) : L('THE BOX IS EMPTY', 'LA BOÎTE EST VIDE')}</p></header>
      ${act.length ? act.map(card).join('') : `<div class="emptybox${re ? '' : ' rise'}">${I.emptyBox}<p class="A">${L('Nothing in the box.', 'Rien dans la boîte.')}</p><p>${L('Add your first med and it gets its own little matchbox here.', 'Ajoute ton premier médicament : il aura sa petite boîte d’allumettes ici.')}</p></div>`}
      <a class="addcard sq" href="#/add"><span aria-hidden="true">+</span>${act.length ? L('Add a match', 'Ajouter une allumette') : L('Add your first med', 'Ajoute ton premier médicament')}</a>
      ${grad.length ? `<h2 class="eb sec">${L('Finished boxes', 'Boîtes terminées')}</h2>${grad.map(finCard).join('')}<p class="help">${L('Burnt out and done. They still count in Stats until you clear them.', 'Consumées et terminées. Elles comptent encore dans les Stats tant que tu ne les retires pas.')}</p>` : ''}
    </div>${nav('meds')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, m = core.medById(id); if (!m) return;
    const redraw = focusSel => { ctx.go('#/meds'); if (focusSel) el.querySelector(focusSel)?.focus(); };
    if (t.dataset.act === 'nap') {
      core.setPaused(id, !m.paused);
      toast(m.paused ? L(`${m.name} is napping. Off the list till you wake it.`, `${m.name} est en pause. Hors de la liste jusqu’à ce que tu le réactives.`) : L(`${m.name} is awake. Back on the list.`, `${m.name} est réactivé. De retour dans la liste.`));
    } else if (t.dataset.act === 'ask') { MEDS.confirm = id; redraw(`[data-fid="keep-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'keep') { MEDS.confirm = null; redraw(`[data-fid="ask-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'remove') {
      MEDS.confirm = null;
      const cardEl = t.closest('[data-med]');
      const done = () => { core.removeMed(id); toast(L(`${m.name} removed.`, `${m.name} retiré.`)); };
      if (rm() || !cardEl) return done();
      const h = cardEl.offsetHeight;
      cardEl.style.overflow = 'hidden';
      cardEl.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0, marginTop: '0px', paddingTop: '0px', paddingBottom: '0px', borderWidth: '0px', transform: 'scale(.92)' }],
        { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(done, done);
    }
  });
});

// =====================================================================
// S05 STATS
// =====================================================================
const STATS = { days: 7 };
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
  if (!el) return;
  if (rm()) { el.textContent = to + '%'; return; }
  const t0 = performance.now();
  const step = t => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e) + '%'; if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step);
  setTimeout(() => { el.textContent = to + '%'; }, ms + 250);
}
const pageStats = page('stats', (el, arg, re) => {
  function draw(anim, fromI) {
    const now = new Date(), wk = STATS.days === 7, R = core.rangeStats(STATS.days, now);
    // doses of today that are neither due yet nor logged: "still to come"
    const toCome = Math.max(0, core.dosesFor(now).length - R.rows[R.rows.length - 1].total);
    let bars;
    if (wk) {
      bars = R.rows.map((r, j) => {
        const isToday = j === R.rows.length - 1;
        return { label: isToday ? L('TODAY', 'AUJ.') : r.date.toLocaleDateString(LOC, { weekday: 'narrow' }), full: r.date.toLocaleDateString(LOC, { weekday: 'long' }),
          taken: r.taken, sched: r.total + (isToday ? toCome : 0), toCome: isToday ? toCome : 0, isToday };
      });
    } else {
      bars = [0, 1, 2, 3].map(w => {
        const rows = R.rows.slice(w * 7, w * 7 + 7), isToday = w === 3;
        const taken = rows.reduce((a, r) => a + r.taken, 0), total = rows.reduce((a, r) => a + r.total, 0);
        const label = rows[0].date.toLocaleDateString(L('en-US', 'fr-FR'), { month: 'short', day: 'numeric' });
        return { label, full: L(`Week of ${label}`, `Semaine du ${label}`), taken, sched: total + (isToday ? toCome : 0), toCome: isToday ? toCome : 0, isToday };
      });
    }
    const rate = R.rate === null ? null : Math.round(R.rate * 100);
    const st = core.streak(now), best = bestStreak(now);
    const per = core.perMed(STATS.days, now);
    const i = wk ? 0 : 1;
    el.innerHTML = `<div class="app"><div class="page${anim === 'intro' ? ' enter' : ''}" data-scroll>
      <h1 class="A ptitle">STATS</h1>
      <div class="seg" role="group" aria-label="${L('Period', 'Période')}" data-seg="period" style="--n:2;--i:${fromI ?? i};margin-top:10px"><span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" data-v="7" data-fid="p7" aria-pressed="${wk}">${L('This week', 'Cette semaine')}</button><button type="button" data-v="28" data-fid="p28" aria-pressed="${!wk}">${L('Last 4 weeks', '4 dernières semaines')}</button></div>
      <div class="statcards">
        <div class="statcard statcard--rate${anim ? ' rise' : ''}"><p class="eb">${L('STRIKE RATE', 'TAUX D’ALLUMAGE')}</p>
          <p class="A bignum" data-rate>${rate === null ? '-' : (anim && !rm() ? '0%' : rate + '%')}</p>
          <p class="statcard__cap">${R.total ? L(`${R.taken} of ${R.total} due doses lit`, `${R.taken} sur ${R.total} ${R.total < 2 ? 'prise allumée' : 'prises allumées'}`) : L('Your first strikes show up here.', 'Tes premières allumettes s’affichent ici.')}</p></div>
        <div class="statcard statcard--streak${anim ? ' rise' : ''}" style="animation-delay:60ms"><p class="eb eb--peach">${L('STREAK', 'SÉRIE')}</p>
          <p class="A bignum bignum--peach${anim ? ' numpop' : ''}">${st}<span>${L(st === 1 ? 'day' : 'days', st < 2 ? 'jour' : 'jours')}</span></p>
          <p class="statcard__cap">${L('Best so far:', 'Record :')} ${plural(best, L('day', 'jour'))}</p></div>
      </div>
      <h2 class="eb sec">${wk ? L('LAST 7 DAYS', '7 DERNIERS JOURS') : L('LAST 4 WEEKS', '4 DERNIÈRES SEMAINES')}</h2>
      <div class="bars${wk ? '' : ' bars--4'}">${bars.map((b, j) => {
        const toCome = b.toCome || 0;
        const future = b.isToday && toCome > 0, none = !b.sched;
        const v = b.sched ? b.taken / b.sched : 0, full = b.sched > 0 && b.taken >= b.sched;
        const headCls = none ? 'bar__head--none' : full ? 'bar__head--full' : future ? 'bar__head--future' : 'bar__head--part';
        const tip = L(`${b.full}: ${none ? 'no doses' : `${b.taken} of ${b.sched} taken${future ? `, ${toCome} still to come` : ''}`}`,
          `${b.full} : ${none ? 'aucune prise' : `${b.taken} sur ${b.sched} ${b.taken < 2 ? 'prise' : 'prises'}${future ? `, ${toCome} encore à venir` : ''}`}`);
        return `<div class="bar" role="img" aria-label="${E(tip)}">
          <div class="bar__top" aria-hidden="true">${full ? FLAME('flicker bar__flame') : ''}<span class="bar__head ${headCls}"></span></div>
          <div class="trk${future ? ' trk--future' : ''}${none ? ' trk--none' : ''}" aria-hidden="true">${v > 0 ? `<span class="fil ${full ? 'fil--full' : 'fil--part'}${anim ? ' grow' : ''}" style="--v:${Math.min(1, v)};animation-delay:${j * 70}ms"></span>` : ''}</div>
          <span class="bar__lbl${b.isToday ? ' is-today' : ''}" aria-hidden="true">${E(b.label)}</span><span class="bar__frac" aria-hidden="true">${none ? '-' : `${b.taken}/${b.sched}`}</span></div>`;
      }).join('')}</div>
      <div class="legend" aria-hidden="true"><span><i class="lg--full"></i>${L('All lit', 'Toutes allumées')}</span><span><i class="lg--part"></i>${L('Some missed', 'Quelques manquées')}</span><span><i class="lg--future"></i>${L('Still to come', 'Encore à venir')}</span></div>
      <h2 class="eb sec">${L('BY MED', 'PAR MÉDICAMENT')}</h2>
      ${per.length ? per.map((p, j) => { const v = p.total ? p.taken / p.total : 0; return `<div class="byrow">
          <div class="byrow__top"><span class="byrow__name">${E(p.med.name)}</span><span class="byrow__n">${p.taken} ${L('of', 'sur')} ${p.total}</span></div>
          <div class="byrow__bar"><span class="head head--tiny" style="--c:${E(p.med.color)}" aria-hidden="true"></span><div class="htr" role="img" aria-label="${E(L(`${p.med.name}: ${p.taken} of ${p.total} due doses taken`, `${p.med.name} : ${p.taken} sur ${p.total} ${p.taken < 2 ? 'prise' : 'prises'}`))}">${v > 0 ? `<span class="hfi ${v >= 1 ? 'hfi--full' : 'hfi--part'}${anim ? ' grow' : ''}" style="--v:${v};animation-delay:${300 + j * 80}ms"></span>` : ''}</div></div></div>`; }).join('')
        : `<p class="help">${L('Nothing counted yet. Doses show up here once they are due.', 'Rien de compté pour l’instant. Les prises apparaissent ici une fois leur heure passée.')}</p>`}
      ${core.S.meds.some(m => m.mode === 'asneeded') ? `<p class="help" style="margin-top:14px">${L("As-needed meds aren't scored. They have no schedule to keep.", 'Les médicaments au besoin ne sont pas notés. Ils n’ont pas d’horaire à tenir.')}</p>` : ''}
      <p class="eb foot">${L('Counted on this phone only · Nobody else sees your score', 'Compté sur ce téléphone seulement · Personne d’autre ne voit ton score')}</p>
    </div>${nav('stats')}</div>`;
    const r = el.querySelector('.app');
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
// S06 SETTINGS + first-run WELCOME
// =====================================================================
// Notifications: web push from the Pillbell server, shown by the service worker even when the phone is locked.
const PUSH_TAG = { on: ['tag--ok', L('On', 'Activées')], error: ['tag--hold', L('Check', 'À vérifier')], denied: ['tag--off', L('Blocked', 'Bloquées')] };
function pushSetHtml() {
  const p = ctx.push.status(), on = p.state === 'on' || p.state === 'error', can = ['off', 'on', 'error', 'busy'].includes(p.state), tag = PUSH_TAG[p.state];
  return `<section class="card pushset" aria-labelledby="push-h">
    <div class="srow srow--wrap"><span class="pushset__ic" aria-hidden="true">${I.bell}</span>
      <div class="srow__body"><div class="calset__hd"><h3 id="push-h">Notifications</h3>${tag ? `<span class="tag ${tag[0]}">${tag[1]}</span>` : ''}</div></div>
      ${can ? `<button type="button" class="switch sq" role="switch" aria-checked="${on}" aria-labelledby="push-h" data-act="push" data-fid="push"${p.state === 'busy' ? ' disabled' : ''}><span></span></button>` : ''}
      <p class="pushset__line" role="status">${E(p.line)}</p>
      ${on ? `<button type="button" class="btn btn--sm btn--ghost sq pushset__test" data-act="pushtest" data-fid="pushtest">${L('Send a test', 'Envoyer un test')}</button>` : ''}</div>
  </section>`;
}
const DONE_TAG = L('DONE', 'FAIT');
const SET = { howOpen: false, calOpen: false, confirm: null, file: null };
const CAL_TAG = { ok: ['tag--ok', L('Up to date', 'À jour')], stale: ['tag--hold', L('Needs updating', 'À mettre à jour')], none: ['tag--off', L('Not added', 'Pas ajouté')], empty: ['tag--off', L('Nothing to add', 'Rien à ajouter')] };
// Settings, first card: the calendar is the reminder. State tag, the file, and the "own calendar" steps.
function calSetHtml() {
  const st = core.calendarState(), [cls, word] = CAL_TAG[st], push = ctx.push.isOn();
  const tag = !push || st === 'ok' || st === 'stale' ? `<span class="tag ${cls}">${word}</span>` : '';
  const lead = L({
    ok: 'Every scheduled dose is an event in your Pillbell calendar. It rings even when your phone is locked. Change a med and Pillbell tells you to update it.',
    stale: 'Your meds changed since the last file. Delete the Pillbell calendar and add the new file.',
    none: "Every scheduled dose becomes an event in your phone's calendar. It rings even when your phone is locked. Pillbell keeps track of what you took.",
    empty: 'Add a med with set times and it can go in your calendar. The calendar does the ringing, even when your phone is locked.'
  }, {
    ok: 'Chaque prise prévue est un rendez-vous dans ton calendrier Pillbell. Il sonne même quand ton téléphone est verrouillé. Change un médicament et Pillbell te dira de le mettre à jour.',
    stale: 'Tes médicaments ont changé depuis le dernier fichier. Supprime le calendrier Pillbell et ajoute le nouveau fichier.',
    none: 'Chaque prise prévue devient un rendez-vous dans le calendrier de ton téléphone. Il sonne même quand ton téléphone est verrouillé. Pillbell garde la trace de ce que tu as pris.',
    empty: 'Ajoute un médicament à heures fixes et il pourra aller dans ton calendrier. C’est le calendrier qui sonne, même quand ton téléphone est verrouillé.'
  })[st];
  const btn = st === 'empty' ? '' : `<button class="btn btn--sm ${st === 'ok' ? 'btn--ghost' : 'btn--yellow'} sq" data-act="ics" data-fid="ics">${st === 'stale' ? L('Get the new file', 'Récupérer le nouveau fichier') : st === 'ok' ? L('Get it again', 'Le récupérer à nouveau') : L('Add to calendar', 'Ajouter au calendrier')}</button>`;
  return `<section class="card calset" id="cal" aria-labelledby="calset-h">
    <div class="srow srow--wrap"><div class="srow__body"><div class="calset__hd"><h3 id="calset-h">${push ? L("Or use your phone's calendar", 'Ou utilise le calendrier du téléphone') : L('Your calendar rings', 'Ton calendrier sonne')}</h3>${tag}</div><p>${lead}</p></div>${btn ? `<div class="srow__acts">${btn}</div>` : ''}</div>
    <p class="calset__prn">${L("As-needed meds aren't in the calendar. Log them in Pillbell when you take one.", 'Les médicaments au besoin ne sont pas dans le calendrier. Note-les dans Pillbell quand tu en prends un.')}</p>
    <details class="calhelp"${SET.calOpen ? ' open' : ''}><summary class="calhelp__s sq" data-fid="calhelp">${L('Keep it in its own calendar', 'Le garder dans son propre calendrier')}${I.chevDown}</summary>
      <div class="calhelp__b">
        <p>${L('Every event is labelled Pillbell, so one search finds them all.', 'Chaque rendez-vous porte l’étiquette Pillbell : une seule recherche les trouve tous.')}</p>
        <h4 class="eb">iPhone</h4>
        <p>${L('In Calendar, tap Calendars, Add Calendar, name it Pillbell. Open the file, tap Add All and choose Pillbell. To remove everything, delete that calendar.', 'Dans Calendrier, touche Calendriers, Ajouter un calendrier, nomme-le Pillbell. Ouvre le fichier, touche Tout ajouter et choisis Pillbell. Pour tout retirer, supprime ce calendrier.')}</p>
        <h4 class="eb">Android</h4>
        <p>${L("On calendar.google.com: Settings, Add calendar, Create new calendar named Pillbell. Then Import &amp; export, pick the file and choose Pillbell. Set that calendar's default notification to 0 minutes so each dose alerts you. To remove everything, delete that calendar.", 'Dans Google Agenda (calendar.google.com) : Paramètres, Ajouter un agenda, Créer un agenda nommé Pillbell. Puis Importer et exporter, choisis le fichier et l’agenda Pillbell. Règle la notification par défaut de cet agenda sur 0 minute pour que chaque prise te prévienne. Pour tout retirer, supprime cet agenda.')}</p>
        <p class="slip">${L('Changed your meds? Delete the Pillbell calendar and import the new file.', 'Tes médicaments ont changé ? Supprime le calendrier Pillbell et importe le nouveau fichier.')}</p>
      </div></details>
  </section>`;
}
// "Put Pillbell on your home screen" row (Settings and Welcome).
function installHtml() {
  if (ctx.standalone()) return `<div class="srow"><div class="srow__body"><h3>${L('On your home screen', 'Sur ton écran d’accueil')}</h3><p>${L('Pillbell opens like an app. Nice.', 'Pillbell s’ouvre comme une appli. Bien joué.')}</p></div><span class="tag tag--ok">${DONE_TAG}</span></div>`;
  const done = !!ui.installed;
  let act = ctx.canInstall() ? `<button class="btn btn--sm btn--yellow sq" data-act="install" data-fid="install">${L('Install', 'Installer')}</button>`
    : `<button class="btn btn--sm btn--ghost sq" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}" aria-controls="how-steps">${SET.howOpen ? L('Hide the steps', 'Masquer les étapes') : L('Show me how', 'Montre-moi')}</button>`;
  if (ctx.canInstall()) act += `<button class="btn btn--sm btn--ghost sq" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}" aria-controls="how-steps">${SET.howOpen ? L('Hide', 'Masquer') : L('How?', 'Comment ?')}</button>`;
  let more = '';
  if (SET.howOpen) {
    const steps = ctx.isIOS
      ? L('<li>In Safari, tap the Share button.</li><li>Choose "Add to Home Screen", then Add.</li><li>Open Pillbell from the new icon.</li>',
        '<li>Dans Safari, touche le bouton Partager.</li><li>Choisis « Sur l’écran d’accueil », puis Ajouter.</li><li>Ouvre Pillbell depuis la nouvelle icône.</li>')
      : L('<li><b>iPhone:</b> tap Share, then "Add to Home Screen".</li><li><b>Android:</b> tap the menu, then "Install app".</li><li>Open Pillbell from the new icon.</li>',
        '<li><b>iPhone :</b> touche Partager, puis « Sur l’écran d’accueil ».</li><li><b>Android :</b> touche le menu, puis « Installer l’application ».</li><li>Ouvre Pillbell depuis la nouvelle icône.</li>');
    more = `<ol class="steps" id="how-steps">${steps}</ol>${done ? '' : `<button class="btn btn--sm btn--ghost sq" data-act="didit" data-fid="didit">${L("I've done it", 'C’est fait')}</button>`}`;
  }
  const tag = done ? `<span class="tag tag--ok">${DONE_TAG}</span>` : '';
  return `<div class="srow srow--wrap"><div class="srow__body"><h3>${L('Put Pillbell on your home screen', 'Mets Pillbell sur ton écran d’accueil')}</h3><p>${L("So it opens like an app, one tap away when it's time to strike.", 'Il s’ouvre comme une appli, à une touche quand c’est l’heure de craquer.')}</p></div>
    ${done && !SET.howOpen ? tag : `<div class="srow__acts">${tag}${act}</div>`}${more ? `<div class="srow__more">${more}</div>` : ''}</div>`;
}
async function installAction(act, redraw) {
  if (act === 'install') { await ctx.install(); redraw(); }
  else if (act === 'how') { SET.howOpen = !SET.howOpen; redraw('how'); }
  else if (act === 'didit') { ui.installed = true; saveUi(); SET.howOpen = false; redraw('how'); }
  else return false;
  return true;
}
const privacyHtml = () => `<div class="privacy">${I.lock}<p><b>${L('Everything stays on this phone.', 'Tout reste sur ce téléphone.')}</b> ${ctx.push.isOn() ? L('No account, no tracking. For notifications, only your dose times go to the Pillbell server.', 'Pas de compte, pas de pistage. Pour les notifications, seules tes heures de prise vont au serveur Pillbell.') : L('No account, no cloud, no tracking.', 'Pas de compte, pas de cloud, pas de pistage.')}</p></div>
  <p class="fine">${L('Pillbell is a planner and a log, not medical advice.', 'Pillbell est un agenda et un carnet. Pillbell n’est pas un avis médical.')}</p>`;

// Language picker: the same segmented control as the form's choices. Choosing saves and reloads.
function langHtml() {
  const cur = core.S.settings.lang || 'auto', opts = core.LANGS.map(([id, label]) => [id, label()]);
  const i = Math.max(0, opts.findIndex(o => o[0] === cur));
  return `<div class="srow srow--wrap langrow"><div class="srow__body"><h3 id="lang-h">${L('Language', 'Langue')}</h3></div>
    <div class="seg seg--lang" role="group" aria-labelledby="lang-h" style="--n:${opts.length};--i:${i}"><span class="seg__thumb" aria-hidden="true"></span>${
      opts.map(([id, label]) => `<button type="button" data-act="lang" data-v="${E(id)}" data-fid="lang-${E(id)}" aria-pressed="${id === cur}"${id === 'en' ? ' lang="en"' : id === 'fr' ? ' lang="fr"' : ''}>${E(label)}</button>`).join('')}</div></div>`;
}
const pageSettings = page('settings', (el, arg, re) => {
  let alive = true;
  if (!re) { SET.confirm = null; SET.file = null; if (arg === 'cal') SET.calOpen = true; }
  function draw(intro, focusFid) {
    if (!alive) return;
    const S = core.S.settings, theme = ctx.THEMES.find(t => t.id === S.theme) || ctx.THEMES[0], sw = theme.swatch || [];
    const conf = SET.confirm;
    el.innerHTML = `<div class="app"><div class="page${intro ? ' enter' : ''}" data-scroll>
      <h1 class="A ptitle">${L('SETTINGS', 'RÉGLAGES')}</h1>
      <h2 class="eb sec">${L('Reminders', 'Rappels')}</h2>
      ${pushSetHtml()}
      ${calSetHtml()}
      <h2 class="eb sec">${L('Home screen', 'Écran d’accueil')}</h2>
      <section class="card">${installHtml()}</section>
      <h2 class="eb sec">${L('Your data', 'Tes données')}</h2>
      <section class="card">
        <div class="srow"><div class="srow__body"><h3>${L('Save a backup', 'Faire une sauvegarde')}</h3><p>${L('One small file with every med and every strike.', 'Un petit fichier avec chaque médicament et chaque allumette.')}</p></div><button class="btn btn--sm btn--ghost sq" data-act="export" data-fid="export">${L('Save', 'Sauver')}</button></div>
        <div class="srow srow--wrap"><div class="srow__body"><h3>${L('Restore a backup', 'Restaurer une sauvegarde')}</h3><p>${L('Asks before it replaces anything.', 'Demande avant de remplacer quoi que ce soit.')}</p></div>
          ${conf === 'import' && SET.file ? `<div class="confirm" role="alert"><p>${L(`Replace ${plural(core.S.meds.length, 'medication')} and all history on this phone with "${E(SET.file.name)}"? There is no undo for this one.`, `Remplacer ${plural(core.S.meds.length, 'médicament')} et tout l’historique de ce téléphone par « ${E(SET.file.name)} » ? Impossible d’annuler celle-là.`)}</p>
            <div class="btn-row"><button class="btn btn--sm btn--cream sq" data-act="cancel" data-fid="keepmine">${L('Keep mine', 'Garder les miens')}</button><button class="btn btn--sm btn--danger sq" data-act="doimport" data-fid="doimport">${L('Replace', 'Remplacer')}</button></div></div>`
            : `<button class="btn btn--sm btn--ghost sq" data-act="import" data-fid="import">${L('Restore', 'Restaurer')}</button>`}
          <input type="file" accept="application/json,.json" data-file hidden></div>
        <div class="srow srow--wrap"><div class="srow__body"><h3>${L('Erase everything', 'Tout effacer')}</h3><p>${L('Meds, history and settings, gone from this phone.', 'Médicaments, historique et réglages, effacés de ce téléphone.')}</p></div>
          ${conf === 'wipe' ? `<div class="confirm" role="alert"><p>${L('Erase all meds, history and settings? There is no undo for this one.', 'Effacer tous les médicaments, l’historique et les réglages ? Impossible d’annuler celle-là.')}</p>
            <div class="btn-row"><button class="btn btn--sm btn--cream sq" data-act="cancel" data-fid="keepall">${L('Keep it all', 'Tout garder')}</button><button class="btn btn--sm btn--danger sq" data-act="dowipe" data-fid="dowipe">${L('Erase', 'Effacer')}</button></div></div>`
            : `<button class="btn btn--sm btn--coral sq" data-act="wipe" data-fid="wipe">${L('Erase', 'Effacer')}</button>`}</div>
      </section>
      <h2 class="eb sec">${L('Look', 'Apparence')}</h2>
      <section class="card">${langHtml()}<a class="srow linkrow" href="#/themes" data-fid="themes"><span class="mini" aria-hidden="true"><i style="background:${E(sw[0] || '#0F1730')}"></i><i style="background:${E(sw[2] || '#F0532E')}"></i><i style="background:${E(sw[3] || '#E7CFA0')}"></i></span>
        <span class="srow__body"><h3>${L('Theme', 'Thème')}</h3><p>${E(theme.name)}</p></span>${I.chev}</a></section>
      ${privacyHtml()}
    </div>${nav('settings')}</div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.querySelector('.calhelp').addEventListener('toggle', e => { SET.calOpen = e.target.open; });
    r.querySelector('[data-file]').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      SET.file = f; SET.confirm = 'import'; draw(false, 'keepmine');
    });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await installAction(act, f => draw(false, f))) return;
      if (act === 'push') toast(await (ctx.push.isOn() ? ctx.push.disable() : ctx.push.enable()));
      else if (act === 'pushtest') toast(await ctx.push.test());
      else if (act === 'ics') exportCal(true);
      else if (act === 'lang') { const id = t.dataset.v; if (id !== (core.S.settings.lang || 'auto')) ctx.setLang(id); }
      else if (act === 'export') { core.exportBackup(); toast(L('Backup saved to your downloads.', 'Sauvegarde enregistrée dans tes téléchargements.')); }
      else if (act === 'import') { const f = r.querySelector('[data-file]'); f.value = ''; f.click(); }
      else if (act === 'cancel') { const was = SET.confirm; SET.confirm = null; SET.file = null; draw(false, was === 'wipe' ? 'wipe' : 'import'); }
      else if (act === 'doimport') {
        const f = SET.file; SET.confirm = null; SET.file = null;
        try {
          await core.importBackup(f);
          core.setSetting('onboarded', true);
          toast(L(`Backup restored: ${plural(core.S.meds.length, 'medication')}.`, `Sauvegarde restaurée : ${plural(core.S.meds.length, 'médicament')}.`));
          if (core.S.settings.theme !== 'strike') ctx.setTheme(core.S.settings.theme);
        } catch (err) { toast(L("That file isn't a Pillbell backup.", 'Ce fichier n’est pas une sauvegarde Pillbell.')); draw(false, 'import'); }
      } else if (act === 'wipe') { SET.confirm = 'wipe'; draw(false, 'keepall'); }
      else if (act === 'dowipe') {
        SET.confirm = null; ui = {}; saveUi();
        core.wipe();
        core.setSetting('theme', 'strike');   // keep the outfit the user is wearing (Gumball stays Gumball too)
        toast(L('Everything erased. A fresh box.', 'Tout est effacé. Une boîte toute neuve.'));
        ctx.go('#/welcome');
      }
    });
  }
  draw(!re);
  // Came from Today's "See the steps": open on the calendar card.
  if (!re && arg === 'cal') el.querySelector('#cal')?.scrollIntoView({ block: 'start' });
  return { destroy() { alive = false; } };
});

// First run, step 2: notifications when this phone can have them, the calendar file when it can't.
function welcomeRemindHtml() {
  const p = ctx.push.status();
  if (p.state === 'unsupported') return `<div class="srow"><div class="srow__body"><h3>${L('2. Add them to your calendar', '2. Mets-les dans ton calendrier')}</h3><p>${L("One file. Your phone's calendar rings at every dose, even when it's locked. As-needed meds stay out of it.", 'Un seul fichier. Le calendrier de ton téléphone sonne à chaque prise, même verrouillé. Les médicaments au besoin restent en dehors.')}</p></div></div>`;
  const on = p.state === 'on', pitch = p.state === 'off' || p.state === 'busy' || p.state === 'error';
  return `<div class="srow srow--wrap"><div class="srow__body"><div class="calset__hd"><h3>${L('2. Let your phone strike first', '2. Laisse ton téléphone craquer le premier')}</h3>${on ? `<span class="tag tag--ok">${L('On', 'Activées')}</span>` : ''}</div>
    <p>${on ? L('Each dose pops up when it\'s due, even when your phone is locked. Light it right from the notification.', 'Chaque prise s’affiche à son heure, même téléphone verrouillé. Allume-la directement depuis la notification.')
      : pitch ? L('Each dose pops up when it\'s due, even when your phone is locked. Only the times go to the Pillbell server.', 'Chaque prise s’affiche à son heure, même téléphone verrouillé. Seules les heures vont au serveur Pillbell.')
      : E(p.line)}</p>
    ${pitch ? `<button type="button" class="btn btn--sm btn--yellow sq wpush" data-act="wpush" data-fid="wpush"${p.state === 'busy' ? ' disabled' : ''}>${L('Turn on notifications', 'Activer les notifications')}</button>` : ''}
    ${on ? '' : `<p class="wnote">${L('Rather not? Your phone\'s calendar can ring instead: Add to calendar on Today.', 'Pas envie ? Le calendrier de ton téléphone peut sonner à la place : Ajouter au calendrier, sur Aujourd’hui.')}</p>`}</div></div>`;
}
const pageWelcome = page('welcome', (el, arg, re) => {
  let alive = true;
  function draw(intro, focusFid) {
    if (!alive) return;
    el.innerHTML = `<div class="app"><div class="page${intro ? ' enter' : ''}" data-scroll>
      <h1 class="A ptitle">${L('QUICK SETUP', 'BIENVENUE')}</h1>
      <p class="lede">${L('Pillbell keeps the plan and the log, and makes sure your phone rings at every dose.', 'Pillbell garde le planning et le carnet, et fait sonner ton téléphone à chaque prise.')}</p>
      <section class="card setup" aria-labelledby="setup-h">
        <div class="setup__hd"><h2 class="eb eb--peach" id="setup-h">${L('How it works', 'Comment ça marche')}</h2><div class="sms" aria-hidden="true"><span class="sm"></span><span class="sm"></span><span class="sm"></span></div></div>
        <div class="srow"><div class="srow__body"><h3>${L('1. Fill the box', '1. Remplis la boîte')}</h3><p>${L('Add your meds, their times, and any limits from the leaflet.', 'Ajoute tes médicaments, leurs heures et les limites de la notice.')}</p></div></div>
        ${welcomeRemindHtml()}
        <div class="srow"><div class="srow__body"><h3>${L('3. Strike it here', '3. Craque-la ici')}</h3><p>${L('Took one? Light its match. Pillbell keeps the score and watches your limits.', 'Tu l’as prise ? Allume son allumette. Pillbell tient le compte et veille sur tes limites.')}</p></div></div>
      </section>
      <section class="card setup2">${installHtml()}</section>
      ${privacyHtml()}
    </div>
    <footer class="ffoot ffoot--welcome"><button class="btn btn--primary btn--block sq" data-act="first" data-fid="first">${L('Add your first med', 'Ajoute ton premier médicament')}</button>
      <button class="skip" data-act="skip" data-fid="skip">${L('Skip for now', 'Plus tard')}</button></footer></div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await installAction(act, f => draw(false, f))) return;
      if (act === 'wpush') { toast(await ctx.push.enable()); return; }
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
  el.innerHTML = `<div class="app"><div class="page${re ? '' : ' enter'}" data-scroll>
    <div class="backhd"><a class="iconbtn sq" href="#/settings" aria-label="${L('Back to settings', 'Retour aux réglages')}" data-fid="back">${I.back}</a><h1 class="A ptitle">${L('THEMES', 'THÈMES')}</h1></div>
    <p class="lede">${L("Same meds, same log, new outfit. Your data doesn't move.", 'Mêmes médicaments, même carnet, nouvelle tenue. Tes données ne bougent pas.')}</p>
    ${ctx.THEMES.map((t, i) => {
      const sw = t.swatch || [], on = t.id === cur;
      const lbl = `${t.name}. ${t.tagline || ''}${on ? L(' In use.', ' Utilisé.') : t.ready ? L(' Tap to switch.', ' Touche pour changer.') : L(' Coming soon.', ' Bientôt.')}`;
      return `<button type="button" class="tcard sq${on ? ' is-cur' : ''}${t.ready ? '' : ' is-soon'}${re ? '' : ' rise'}" style="animation-delay:${i * 60}ms" data-act="wear" data-id="${E(t.id)}" data-fid="wear-${E(t.id)}"
        aria-label="${E(lbl)}"${on ? ' aria-current="page"' : ''}${t.ready ? '' : ' aria-disabled="true"'}>
        <span class="tthumb" aria-hidden="true" style="background:${E(sw[0] || '#fff')}"><i class="tb" style="background:${E(sw[2] || '#F0532E')}"></i><i class="tl1" style="background:${E(sw[1] || '#0F1730')}"></i><i class="tl2" style="background:${E(sw[4] || '#FFB27A')}"></i><i class="td" style="background:${E(sw[3] || '#E7CFA0')}"></i></span>
        <span class="tcard__body"><span class="tcard__name">${E(t.name)}</span><span class="tcard__tag">${E(t.tagline || '')}</span></span>
        ${on ? `<span class="tag tag--lit">${L('IN USE', 'UTILISÉ')}</span>` : t.ready ? '' : `<span class="tag tag--soon">${L('COMING SOON', 'BIENTÔT')}</span>`}
      </button>`;
    }).join('')}
  </div>${nav('settings')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act="wear"]'); if (!t) return;
    const th = ctx.THEMES.find(x => x.id === t.dataset.id);
    if (!th || !th.ready || th.id === cur) return;
    document.getElementById('toast').hidden = true;
    ctx.setTheme(th.id);
    ctx.toast(L('New look on.', 'Nouveau look en place.'));
  });
});

// ---------- leave animation (main.js awaits it before drawing the next page) ----------
function leave(el, from) {
  if (rm()) return Promise.resolve();
  const sheet = (from === 'add' || from === 'edit') && el.querySelector('.sheet');
  if (sheet) return sheet.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 240, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).finished.catch(() => {});
  const pg = el.querySelector('.app > .page, .app > .today');
  if (!pg) return Promise.resolve();
  return pg.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
}

export default {
  id: 'strike',
  fonts: 'https://fonts.googleapis.com/css2?family=Anton&family=Oswald:wght@400;500;600&display=swap',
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
