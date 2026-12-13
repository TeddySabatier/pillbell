// Strike Anywhere: every scheduled dose is a match. Taking it = striking it.
// Source of truth for look, copy and motion: the designer's DESIGN-SPEC.md and artboards S01-S07.
// Behaviour mirrors the Gumball reference (themes/gumball/views.js); only look, copy and motion differ.

let core, ctx;
const bind = c => { ctx = c; core = c.core; };
const E = s => core.esc(s);
const rm = () => ctx.reduceMotion();
const META = '#0F1730', META_ALARM = '#F0532E';
const MAIN = new Set(['today', 'meds', 'stats', 'settings', 'themes']);
const OPEN = new Set(['due', 'snoozed', 'upcoming', 'missed']);
const COLOUR_NAMES = { '#FF9A52': 'Orange', '#FFD84A': 'Yellow', '#7CCBFF': 'Sky', '#B79CFF': 'Lilac', '#FF8FC7': 'Pink', '#7FE0A8': 'Mint', '#FF6B6B': 'Coral', '#FFFFFF': 'White' };
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const NUM_WORDS = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE'];

// Small UI memory that is not app data (embers shown today, test ding heard...). Never leaves the phone.
const LS = 'pillbell.strike.ui';
let ui = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const saveUi = () => { try { localStorage.setItem(LS, JSON.stringify(ui)); } catch (e) { /* private mode */ } };

// ---------- helpers ----------
function replay(el, cls) { if (!el || rm()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(s + 'T00:00').toLocaleDateString('en-GB', o).replace(/,/g, '');
const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
const setMeta = c => { const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = c; };
function nextFrame(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); }
const sel = k => `[data-key="${CSS.escape(k)}"]`;
function dayWord(date, now = new Date()) {
  const a = core.ymd(date), t = core.ymd(now), tm = core.ymd(core.addDays(now, 1));
  if (a === t) return 'today';
  if (a === tm) return 'tomorrow';
  return date.toLocaleDateString('en-GB', { weekday: 'long' });
}
let live = null;
function say(msg) {
  if (!live || !live.isConnected) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); document.body.append(live); }
  live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30);
}
// The theme's own toast: 5 s, one at a time, optional UNDO (main.js's toast has no button).
let toastT = null;
function toast(msg, undo) {
  const t = document.getElementById('toast'); if (!t) return;
  t.innerHTML = `<span class="toast__m">${E(msg)}</span>${undo ? '<button type="button" class="sq" data-toast-undo>Undo</button>' : ''}`;
  t.hidden = false; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  if (undo) t.querySelector('[data-toast-undo]').addEventListener('click', () => { clearTimeout(toastT); t.hidden = true; undo(); });
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 5000);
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
const unitWord = u => COUNTABLE.includes(u) ? u + 's' : u;
const UNIT_LONG = { mg: 'milligrams', mcg: 'micrograms', g: 'grams', ml: 'millilitres', IU: 'international units' };
const unitLong = u => UNIT_LONG[u] || unitWord(u);
const amt = (n, u) => core.amountText(n, u);
const limText = m => core.limitText(m).replace(' a day', '/day');
function durText(min) {
  min = Math.max(0, Math.round(min));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), r = min % 60;
  return r ? `${h} h ${core.pad(r)}` : `${h} h`;
}
function clockAt(t, now = Date.now()) {
  const d = new Date(t), day = core.ymd(d), today = core.ymd(new Date(now));
  return core.hm(d) + (day > today ? ' tomorrow' : '');
}
const isToday = t => core.ymd(new Date(t)) === core.ymd(new Date());
const hasMax = c => c.problems.some(p => p.type === 'max');
// core.hasLimits only knows max/gap; a keep-apart rule (from either side) is a limit too.
const limited = m => !!m && (core.hasLimits(m) || core.apartRules(m.id).length > 0);
const agoAt = t => `${isToday(t) ? 'at' : 'yesterday at'} <strong>${core.hm(new Date(t))}</strong>`;
const nothingText = c => `Nothing logged. ${hasMax(c) ? 'Room again at' : 'Next one OK from'} ${clockAt(c.nextOk)}.`;
const doseLine = m => [core.doseText(m), m.note].filter(Boolean).join(' · ');

function whoaFacts(c) {
  return c.problems.map(p => p.type === 'max'
    ? `<li><b>MAX</b><span>That would make <strong>${E(amt(p.after, c.unit))}</strong> in 24 h. Your max is <strong>${E(amt(p.max, c.unit))}</strong>.</span></li>`
    : p.type === 'gap'
    ? `<li><b>GAP</b><span>Last one was ${agoAt(p.last)}. Your gap is <strong>${core.gapText(p.gap)}</strong>, so next from <strong>${clockAt(p.next)}</strong>.</span></li>`
    : p.type === 'apart'
    ? `<li><b>APART</b><span>You logged <strong>${E(p.other)}</strong> ${agoAt(p.last)}. Keep them <strong>${core.gapText(p.gap)}</strong> apart, so next from <strong>${clockAt(p.next)}</strong>.</span></li>`
    : '').join('');
}
const WHOA = { open: null };
// items: [{med, c}] (c = core.checkTake result). Resolves 'primary' | 'secondary' | 'dismiss'.
function whoa({ items, inertEl, opener, primary = 'Not now', secondary = 'Log it anyway' }) {
  WHOA.open?.cancel();
  return new Promise(done => {
    const col = items[0]?.med.color || '#FF9A52';
    const html = `<div class="whoa" role="alertdialog" aria-modal="true" aria-labelledby="w-t" aria-describedby="w-f">
      <div class="whoa__scrim" data-act="dismiss"></div>
      <div class="whoa__sheet">
        <div class="whoa__hd">
          <svg class="whoa__match shake-no" width="60" height="80" viewBox="0 0 60 80" aria-hidden="true"><rect x="24" y="30" width="12" height="48" rx="2" fill="#E7CFA0" stroke="#0F1730" stroke-width="2.5"/><ellipse cx="30" cy="22" rx="14" ry="16" fill="${E(col)}" stroke="#0F1730" stroke-width="2.5"/><path d="M24 20v1M36 20v1" stroke="#0F1730" stroke-width="3" stroke-linecap="round"/><path d="M25 29h10" stroke="#0F1730" stroke-width="2.5" stroke-linecap="round"/></svg>
          <div><p class="eb">Over your limit</p><h2 id="w-t" class="A">Hold that match.</h2>
            <p class="whoa__sub">${items.length > 1 ? 'These would go past the limits you set.' : 'This one would go past the limits you set.'}</p></div>
        </div>
        <div class="whoa__body">
          <div id="w-f">${items.map(({ med, c }) => `<div class="whoa__grp"><p class="whoa__med"><span class="head head--dot" style="--c:${E(med.color)}" aria-hidden="true"></span>${E([med.name, core.doseText(med)].filter(Boolean).join(' '))}</p>
            <ul class="whoa__facts">${whoaFacts(c)}</ul></div>`).join('')}</div>
          <p class="whoa__fine">These are the limits you set from the leaflet or your doctor. If your doctor told you otherwise, you can still log it.</p>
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
  today: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 21L16 8"/><circle cx="17.5" cy="6" r="3"/></svg>',
  meds: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="12" rx="1.5"/><path d="M3 11h18M8 7V5h8v2"/></svg>',
  add: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  stats: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V12M12 20V5M19 20v-9M3 21h18"/></svg>',
  settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="#3A2A24"/><circle cx="15" cy="17" r="2.5" fill="#3A2A24"/></svg>',
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  xCoral: '<svg class="chip__x" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  speaker: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9a4 4 0 0 1 0 6"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  chevDown: '<svg class="lims__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  emblem: '<svg class="cover__emblem" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" fill="none" stroke="#0F1730" stroke-width="3"/><circle cx="60" cy="60" r="46" fill="none" stroke="#0F1730" stroke-width="1.5" stroke-dasharray="2 5"/><g transform="rotate(-35 60 60)"><rect x="30" y="46" width="60" height="28" rx="14" fill="#0F1730"/><path d="M60 46h16a14 14 0 0 1 0 28h-16z" fill="#F3E9D2"/></g></svg>',
  burnt: '<svg class="fin__ic" width="34" height="24" viewBox="0 0 34 24" aria-hidden="true"><rect x="2" y="10" width="24" height="5" rx="1" fill="#8A7B62"/><circle cx="28" cy="12.5" r="4.5" fill="#2B2422" stroke="#8A93AD" stroke-width="1.5"/><path d="M27 6c-3-2-1-5 1-5" fill="none" stroke="#8A93AD" stroke-width="1.5" stroke-linecap="round"/></svg>',
  emptyBox: '<svg width="120" height="80" viewBox="0 0 120 80" aria-hidden="true"><rect x="10" y="24" width="100" height="48" rx="4" fill="#18223F" stroke="#8A93AD" stroke-width="2.5"/><rect x="10" y="24" width="12" height="48" fill="#3A2A24"/><path d="M30 20l60-12" stroke="#8A93AD" stroke-width="2.5" stroke-dasharray="5 5"/></svg>',
  took: '<svg class="al-took__ic" width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21L15 9" stroke="#E7CFA0" stroke-width="3" stroke-linecap="round"/><circle cx="16.5" cy="7" r="4" fill="#F0532E"/></svg>'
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
const crashHtml = () => `<div class="app"><div class="page"><h1 class="A ptitle">Fizzled.</h1><p class="help">This page tripped over. Your data is safe.</p><p style="margin-top:16px"><a class="btn btn--primary" href="#/today">Back to today</a></p></div></div>`;

const NAV = [['today', 'Today', '#/today'], ['meds', 'My meds', '#/meds'], ['add', 'Add', '#/add'], ['stats', 'Stats', '#/stats'], ['settings', 'Settings', '#/settings']];
function nav(active) {
  return `<nav class="nv" aria-label="Main">${NAV.map(([id, label, href]) => id === 'add'
    ? `<a class="ad sq" href="${href}" aria-label="Add a medication"><span>${I.add}</span>Add</a>`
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
  // target: first due, else first snoozed, else first upcoming
  const target = doses.find(d => d.st === 'due') || doses.find(d => d.st === 'snoozed') || doses.find(d => d.st === 'upcoming') || null;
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
    if (c.ok) st = { k: 'go', text: 'Good to go' };
    else if (hasMax(c)) st = { k: 'max', text: `${c.used > max + 1e-9 ? 'Over your max' : 'Max reached'}. Room again at ${clockAt(c.nextOk, +now)}` };
    else st = { k: 'wait', text: `Next one OK from ${clockAt(c.nextOk, +now)}` };
  }
  return { m, c, list, max, used: c.used, st, sig: [m.id, m.amount, m.unit, m.maxDay, m.minGap, list.map(x => x.t).join(','), st?.text].join('|') };
}
const sigOf = M => M.doses.map(d => d.key + d.st + (d.hold ? 'h' : '')).join() + '/' + core.S.meds.length + '/' + M.prn.map(p => p.sig).join(';');

// Module-level so animations survive main.js re-rendering the page after every save.
const T = { lastStates: new Map(), busy: false, puff: null, sig: '', view: null };
const PN = { all: new Set(), fresh: null, prevV: new Map() };

const WORD = { taken: 'lit, taken', skipped: 'skipped', missed: 'missed', before: 'before you added it', due: 'due now', snoozed: 'snoozed', upcoming: 'later today' };
function rowHtml(d, M, i, intro) {
  const prev = T.lastStates.get(d.key);
  const fresh = !intro && d.st === 'taken' && prev !== undefined && prev !== 'taken';
  const isTarget = M.target?.key === d.key;
  const tag = d.hold ? '<span class="tag tag--hold">HOLD UP</span>' : {
    taken: `<span class="tag tag--lit${fresh ? ' stamp' : ''}">LIT</span>`,
    skipped: '<span class="tag tag--skipped">SKIPPED</span>',
    missed: '<span class="tag tag--missed">MISSED</span>',
    before: '<span class="tag tag--before">BEFORE START</span>',
    due: '<span class="tag tag--due">DUE</span>',
    snoozed: '<span class="tag tag--snoozed">SNOOZED</span>',
    upcoming: isTarget ? '<span class="tag tag--due">NEXT</span>' : '<span class="tag tag--later">LATER</span>'
  }[d.st];
  const sub = doseLine(d.med);
  const done = d.st === 'taken' || d.st === 'skipped';
  const label = d.hold ? `${d.time} ${d.med.name}${sub ? ' ' + sub : ''}, ${WORD[d.st]}, over your limit right now, tap for details`
    : `${d.time} ${d.med.name}${sub ? ' ' + sub : ''}, ${WORD[d.st]}. ${done ? 'Tap to undo' : 'Tap to mark taken'}`;
  const subShown = d.hold ? [sub, 'over your limit right now'].filter(Boolean).join(' · ') : sub;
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
    return `<p class="A striker__big">An empty box.</p><p class="striker__txt">No matches in here yet. Add a med and it lines up below, ready to strike.</p>
      <a class="btn btn--primary btn--block btn--onstriker sq" href="#/add" data-fid="first">Add your first med</a>`;
  }
  if (M.target) {
    const d = M.target, when = { due: 'DUE NOW', snoozed: 'SNOOZED', upcoming: 'LATER TODAY' }[d.st];
    const sub = doseLine(d.med);
    const lbl = `Strike to mark taken: ${d.time} ${d.med.name}${core.doseText(d.med) ? ' ' + core.doseText(d.med) : ''}${d.hold ? ', over your limit right now' : ''}`;
    return `<p class="eb eb--peach">NEXT MATCH · ${d.time} · ${when}${d.hold ? ' · HOLD UP' : ''}</p>
      <p class="striker__name">${E(d.med.name)}</p>${sub ? `<p class="striker__dose">${E(sub)}</p>` : '<p class="striker__dose"></p>'}
      <button class="swipe" data-act="swipe" data-fid="swipe" aria-label="${E(lbl)}">
        <span class="swipe__match" aria-hidden="true"><span class="swipe__stick"></span><span class="swipe__head" style="--c:${E(d.med.color)}"></span></span>
        <span class="swipe__lbl" aria-hidden="true">SWIPE TO STRIKE ${I.arrow}</span>
      </button>`;
  }
  const nx = core.nextDose(M.now);
  const nextAt = nx ? `${dayWord(nx.d.due, M.now)} at ${nx.d.time}` : '';
  if (M.N && M.C && M.taken.length === M.C) {
    const w = NUM_WORDS[M.C] || String(M.C);
    return `<p class="A striker__done" role="status">${M.C === 1 ? 'LIT.' : `ALL ${w} LIT.`}</p><p class="striker__txt">What a glow.${nx ? ` A fresh box opens ${nextAt}.` : ''}</p>`;
  }
  if (M.N && M.missed.length) return `<p class="A striker__big">That's today.</p><p class="striker__txt">${M.missed.length} fizzled. Took one late? Tap it in the list.</p>`;
  if (M.N) return `<p class="A striker__big">Box closed.</p><p class="striker__txt">All done for today.${nx ? ` A fresh box opens ${nextAt}.` : ''}</p>`;
  if (M.prn.length) return `<p class="A striker__big">No strikes scheduled.</p><p class="striker__txt">Your spare matches are below.</p>`;
  return `<p class="A striker__big">Day off.</p><p class="striker__txt">Nothing to strike today.${nx ? ` Next: ${E(nx.d.med.name)}, ${nextAt}.` : ''}</p>`;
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
    lbl = ms.over ? `<b${fr ? ' class="numpop"' : ''}>${num(p.used)}</b> of ${E(amt(p.max, m.unit))}. Over your max.`
      : `<b${fr ? ' class="numpop"' : ''}>${num(p.used)}</b> of ${E(amt(p.max, m.unit))} in the last 24 h${ms.near ? '. Nearly there.' : ''}`;
    const vt = `${num(p.used)} of ${num(p.max)} ${unitLong(m.unit)} in the last 24 hours${ms.over ? ', over your max' : ''}`;
    meter = `<div class="meter" role="meter" aria-labelledby="${mid}" aria-valuemin="0" aria-valuemax="${num(p.max)}" aria-valuenow="${num(p.used)}"
      aria-valuetext="${E(vt)}" data-meter="${id}" style="--v:${ms.v}${ms.slots ? `;--slots:${ms.slots}` : ''}"><span class="meter__fill${ms.v > 0 && ms.v < 1 ? ' has-cap' : ''}"></span>${ms.slots ? '<span class="meter__ticks" aria-hidden="true"></span>' : ''}</div>`;
  } else lbl = `<b${fr ? ' class="numpop"' : ''}>${p.list.length}</b> in the last 24 h`;
  const st = p.st, go = !st || st.k === 'go';
  const all = PN.all.has(m.id);
  const rows = (all ? p.list : p.list.slice(0, 3)).map((x, j) => {
    const lab = (isToday(x.t) ? '' : 'Yest. ') + core.hm(new Date(x.t));
    return `<li${fr && j === 0 ? ' class="rise"' : ''}><span class="pn__t">${lab}</span><span class="pn__d">${x.a ? E(amt(x.a, m.unit)) : ''}</span>
      <button type="button" class="pn__undo sq" data-act="prnundo" data-id="${id}" data-t="${x.t}"${x.key ? ` data-key="${E(x.key)}"` : ''} data-fid="undo-${id}-${x.t}" aria-label="${E(`Undo ${m.name} at ${lab}`)}">Undo</button></li>`;
  }).join('');
  const more = !all && p.list.length > 3 ? `<button type="button" class="pn__all sq" data-act="prnall" data-id="${id}" data-fid="prnall-${id}">Show ${p.list.length - 3} earlier</button>` : '';
  return `<article class="card pn${ms?.cls ? ' ' + ms.cls : ''}" data-prn="${id}" aria-labelledby="${hid}">
    <div class="pn__top"><span class="head head--dot" style="--c:${E(m.color)}" aria-hidden="true"></span>
      <h3 class="pn__name" id="${hid}">${E(m.name)}</h3>${core.doseText(m) ? `<span class="pn__amt">${E(core.doseText(m))}</span>` : ''}</div>
    <p class="pn__lbl" id="${mid}">${lbl}</p>${meter}
    ${st ? `<p class="pill pill--${st.k}${fr ? ' stamp' : ''}" id="${sid}">${E(st.text)}</p>` : ''}
    ${!limited(m) ? `<a class="pn__add" href="#/edit/${encodeURIComponent(m.id)}" data-fid="pnadd-${id}">No limits set. Add them from the leaflet.</a>` : ''}
    <button type="button" class="btn ${go ? 'btn--yellow' : 'btn--ghost'} btn--block sq pn__take" data-act="prn" data-id="${id}" data-fid="prn-${id}"${st ? ` aria-describedby="${sid}"` : ''}>I took one</button>
    ${p.list.length ? `<ul class="pn__log" aria-label="${E(`${m.name}, last 24 hours`)}">${rows}</ul>${more}` : ''}
  </article>`;
}
function spareHtml(M, intro) {
  if (!M.prn.length) return '';
  return `<section class="spare" aria-labelledby="sp-h"><div class="eb lhd lhd--spare"><span id="sp-h">Spare matches</span><span>As needed</span></div>
    ${M.prn.map((p, i) => prnHtml(p, i, intro)).join('')}</section>`;
}

function todayHtml(M, intro) {
  const date = M.now.toLocaleDateString('en-GB', { weekday: 'short' }) + ' · ' + M.now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  const hours = M.N ? (M.doses[0].time === M.doses[M.N - 1].time ? `ONE STRIKE AT ${M.doses[0].time}` : `OPEN ${M.doses[0].time} TILL ${M.doses[M.N - 1].time}`) : core.S.meds.length ? 'CLOSED TODAY' : 'OPENS WHEN YOU ADD A MED';
  const litText = M.N ? `${M.taken.length} OF ${M.C} LIT` : core.S.meds.length ? 'DAY OFF' : 'NO MATCHES YET';
  let list;
  if (M.N) list = M.doses.map((d, i) => rowHtml(d, M, i, intro)).join('');
  else if (!core.S.meds.length) list = `<div class="ghostmatch" aria-hidden="true"><span>Your matches line up here.</span><i></i></div><p class="sr-only">Your matches line up here.</p>`;
  else if (!M.prn.length) list = `<p class="list__empty">No matches today. Napping meds and days off stay quiet. Check <a href="#/meds">My meds</a> to change that.</p>`;
  else list = '';
  return `<div class="app">
  <div class="today${intro ? ' enter' : ''}" data-scroll>
    <header class="hd"><p class="eb">${E(date.toUpperCase())}</p>
      <button class="iconbtn sq" data-act="bell" data-fid="bell" aria-label="Test the alarm">${I.bell}</button></header>
    <section class="cover" aria-label="${E(M.N ? `${M.taken.length} of ${M.C} doses taken today` : litText.toLowerCase())}">${I.emblem}
      <p class="eb">${hours}</p>
      <p class="A cover__t">PILL O'CLOCK</p>
      <div class="cover__row">${tallyHtml(M)}<p class="eb">${litText}</p></div>
    </section>
    <section class="striker" aria-label="Next match">${strikerHtml(M)}</section>
    <div class="eb lhd"><span>Today's matches</span><span>Lit = taken</span></div>
    <div class="list" data-scroll>${list}${spareHtml(M, intro)}
      <p class="eb foot">Close cover before striking · Everything stays on this phone</p>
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
      say(M.C === 1 ? "Lit. What a glow." : `All ${M.C} lit. What a glow.`);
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
    say(`${d.med.name} ${d.time} lit. ${M.taken.length + (d.st === 'before' ? 0 : 1)} of ${M.C} taken.`);
    navigator.vibrate?.(15);
    core.answer(key, 'taken');   // saves; main.js redraws Today, the row ignites
    const undoIt = () => undoKey(key);
    if (g === 'anyway') toast(`Logged at ${core.hm(new Date())}, over your limit.`, undoIt);
    else toast(`Lit. ${d.med.name} ${d.time} taken.`, undoIt);
  }

  async function takePrn(id, btn) {
    if (T.busy || WHOA.open) return;
    const m = core.medById(id); if (!m) return;
    const g = await gate(m, btn); if (!g) return;
    PN.fresh = id;
    core.takeExtra(id);   // saves, main.js re-renders Today
    const ts = Math.max(...core.S.extra.filter(e => e.id === id).map(e => e.t));
    const c = core.checkTake(id), t = core.hm(new Date(ts));
    const undoIt = () => { core.undoExtra(id, ts); toast(`Blown out. ${t} is off the tally.`); };
    const n = core.intakes(id).filter(x => Date.now() - x.t < 864e5).length;
    const tally = m.amount && m.maxDay ? `${num(c.used)} of ${amt(m.maxDay, m.unit)}` : plural(n, 'dose');
    if (g === 'anyway') toast(`Logged at ${t}, over your limit.`, undoIt);
    else toast(`${m.name} logged at ${t}. ${tally} in the last 24 h.`, undoIt);
    say(`${m.name} logged at ${t}. ${m.amount && m.maxDay ? `${num(c.used)} of ${num(m.maxDay)} ${unitLong(m.unit)}` : plural(n, 'dose')} in the last 24 hours.`);
  }
  function undoPrn(t) {
    if (T.busy) return;
    const li = t.closest('li'), id = t.dataset.id, ts = Number(t.dataset.t), key = t.dataset.key;
    const lab = li?.querySelector('.pn__t')?.textContent || core.hm(new Date(ts));
    const done = () => {
      T.busy = false;
      if (key) core.undo(key); else core.undoExtra(id, ts);
      toast(`Blown out. ${lab} is off the tally.`);
      say(`Undone. ${lab} is off the tally.`);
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
    if (wasTaken) { toast(`Blown out. ${d.time} ${d.med.name} is back in the box.`); say(`Blown out. ${d.time} ${d.med.name} is back in the box.`); }
    else { toast(`Unskipped. ${d.time} ${d.med.name} is back in the box.`); say(`${d.time} ${d.med.name} is back in the box.`); }
  }
  T.view = { undo: k => (alive ? undo(k) : null) };

  function onClick(e) {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'bell') core.testAlarm();
    else if (act === 'row') {
      const d = M.doses.find(x => x.key === t.dataset.key); if (!d) return;
      if (d.st === 'taken' || d.st === 'skipped') undo(d.key); else take(d.key, t);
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
  else { core.undo(key); const i = core.info(key); if (i) toast(`Blown out. ${i.time} ${i.med.name} is back in the box.`); }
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
const REMIND_HELP = { alarm: 'The full show: sound, buzz and a big screen to strike.', notify: 'A polite tap on the shoulder, your usual notification sound.', silent: 'Just a quiet notification. No sound, no buzz.' };
const END_HELP = on => on ? 'After the last day the alarms go quiet and it moves to Finished boxes.' : 'Keeps going until you nap or remove it.';

function newForm(med) {
  if (med) {
    const F = { ...JSON.parse(JSON.stringify(med)), endOn: !!med.end, sound: core.S.settings.sound };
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
    every: { n: 4, unit: 'h' }, from: '08:00', until: '20:00', days: [0, 1, 2, 3, 4, 5, 6], end: '', endOn: false, remind: 'alarm', ringUntil: true, sound: core.S.settings.sound };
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
    end: F.endOn ? F.end : '', remind: F.remind, ringUntil: F.ringUntil
  };
}
function limSum(F) {
  const d = formData(F);
  const parts = [limText({ maxDay: d.maxDay, unit: d.unit, minGap: d.minGap }), ...apartRows(F).map(r => `${core.gapText(r.gap)} from ${r.name}`)].filter(Boolean);
  return parts.join(', ') || 'None set';
}
const intervalTimes = F => toMin(F.until) > toMin(F.from) ? core.timesOf({ mode: 'every', every: F.every, from: F.from, until: F.until }) : [];
const planTimes = F => F.mode === 'times' ? [...F.times].sort() : F.mode === 'every' ? intervalTimes(F) : [];
function summaryText(F) {
  const sl = intervalTimes(F);
  if (!sl.length) return 'Until has to be later than From.';
  return `${plural(sl.length, 'match', 'matches')} a day: ${sl.length > 6 ? sl.slice(0, 4).join(', ') + ' ... ' + sl[sl.length - 1] : sl.join(', ')}`;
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
  if (oneOver) lines.push(`One dose is <b>${E(amt(mx.amount, u))}</b>, more than your <b>${E(amt(mx.max, u))}</b> max. Check the amount or the max.`);
  else if (mx) lines.push(`${mx.count} doses &times; ${E(amt(mx.amount, u))} = <b>${E(amt(mx.total, u))}</b>, over your <b>${E(amt(mx.max, u))}</b> max.`);
  const gaps = probs.some(p => p.type === 'gap') ? shortGaps(planTimes(F), data.minGap) : [];
  const aparts = probs.filter(p => p.type === 'apart').map(p => p.apart
    ? `<b>${p.a}</b> is only <b>${durText(p.apart)}</b> from ${E(p.other)} at <b>${p.b}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart.`
    : `<b>${p.a}</b> is at the same time as ${E(p.other)}. Keep them <b>${core.gapText(p.gap)}</b> apart.`);
  const room = Math.max(1, 3 - lines.length - Math.min(aparts.length, 1));   // keep a seat for a clash with another med
  const shownGaps = gaps.slice(0, room);
  shownGaps.forEach(g => lines.push(g.wrap
    ? `<b>${g.a}</b> tonight and <b>${g.b}</b> tomorrow are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`
    : `<b>${g.a}</b> and <b>${g.b}</b> are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`));
  const rest = gaps.length - shownGaps.length;
  if (rest) lines.push(`+${rest} more ${rest === 1 ? 'gap' : 'gaps'} too short`);
  const shownApart = aparts.slice(0, Math.max(1, 4 - lines.length));
  lines.push(...shownApart);
  if (aparts.length > shownApart.length) lines.push(`+${aparts.length - shownApart.length} more too close to other meds`);
  let sug = null;
  if (!oneOver) {
    const s = F.mode === 'every' && toMin(F.until) > toMin(F.from) ? core.suggestTimes(data, F.from, F.until) : core.suggestTimes(data);
    if (s.length && !core.planCheck({ ...data, mode: 'times', times: s }).length) sug = s;
  }
  return { lines, sug };
}
const chipsHtml = (times, fresh, stagger) => times.map((t, i) => `<button type="button" class="chip sq${t === fresh || stagger ? ' is-new' : ''}" data-act="rmtime" data-t="${t}" data-fid="time-${t}" aria-label="Remove ${t}"${stagger ? ` style="animation-delay:${i * 60}ms"` : ''}>${t}${I.xCoral}</button>`).join('');

function limsHtml(F) {
  return `<section class="card lims" data-lims>
    <button type="button" class="lims__hd" aria-expanded="${F.limsOpen}" aria-controls="lims-body" data-act="lims" data-fid="lims">
      <span class="lims__ic" aria-hidden="true">${I.shield}</span>
      <span class="lims__t">Safety limits<small data-limsum>None set</small><small class="lims__why" data-limsum2 hidden>As-needed meds are where limits earn their keep.</small></span>
      ${I.chevDown}
    </button>
    <div class="lims__body" id="lims-body"${F.limsOpen ? '' : ' hidden'}>
      <p class="help" style="margin-top:0">Copy these from the leaflet or from your doctor. Pillbell never suggests a number.</p>
      <label class="label" for="f-max">Max per day</label>
      <div class="lims__max">
        <input id="f-max" class="input" type="text" inputmode="decimal" autocomplete="off" value="${E(F.max)}" data-fid="f-max" aria-describedby="lims-unit h-max e-max e-maxlow">
        <span class="lims__unit" id="lims-unit" data-limunit></span>
      </div>
      <p class="help" id="h-max">Counted over any 24 hours, not just since midnight.</p>
      <p class="err" id="e-max" hidden>Numbers only, like 400 or 2.5.</p>
      <p class="err" id="e-maxlow" hidden>That's less than one dose. Double-check the leaflet.</p>
      <fieldset class="lims__gap">
        <legend class="label">Min time between doses</legend>
        <div class="chips gapchips">${core.GAPS.map(g => `<label class="chip"><input class="sr-only" type="radio" name="gap" value="${g}" data-fid="gap-${g}"${F.minGap === g ? ' checked' : ''}>${g ? core.gapText(g) : 'None'}</label>`).join('')}</div>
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
  const list = rows.length ? `<ul class="apart__list" aria-label="Kept apart from">${rows.map(r => `<li class="apart__row" data-apid="${E(r.id)}">
      <span class="head head--dot" style="--c:${E(r.color)}" aria-hidden="true"></span><span class="apart__name">${E(r.name)}</span><span class="apart__gap">${core.gapText(r.gap)}</span>
      <button type="button" class="iconbtn apart__rm sq" data-act="aprm" data-id="${E(r.id)}" data-fid="aprm-${E(r.id)}" aria-label="${E(`Stop keeping apart from ${r.name}`)}">${I.x}</button></li>`).join('')}</ul>` : '';
  let add;
  if (!anyOther) add = '<p class="slip">Add the other medication first, then come back.</p>';
  else if (!others.length) add = '<p class="help">Every other med already has a rule here.</p>';
  else add = `<div class="apart__add">
      <label class="sr-only" for="f-apmed">Medication to keep apart from</label>
      <span class="select"><select id="f-apmed" class="input" data-fid="f-apmed" aria-describedby="e-apart">
        <option value="">Pick a med</option>${others.map(m => `<option value="${E(m.id)}"${F.apPick.id === m.id ? ' selected' : ''}>${E(m.name)}${m.paused ? ' (napping)' : ''}</option>`).join('')}
      </select></span>
      <fieldset class="apart__gaps"><legend class="sr-only">At least this far apart</legend>
        <div class="chips">${core.APART_GAPS.map(g => `<label class="chip chip--sm"><input class="sr-only" type="radio" name="apgap" value="${g}" data-fid="apgap-${g}"${F.apPick.gap === g ? ' checked' : ''}>${core.gapText(g)}</label>`).join('')}</div>
      </fieldset>
      <button type="button" class="btn btn--sm btn--yellow sq apart__go" data-act="apadd" data-fid="apadd">Keep apart</button>
      <p class="err" id="e-apart" hidden>Pick a med and a gap first.</p>
    </div>`;
  return `<span class="label" id="apart-l">Keep apart from</span>
    <p class="help apart__help">Some pairs need space, like a probiotic and an antibiotic. Copy the gap from the leaflet or your doctor. It works both ways.</p>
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
    el.innerHTML = `<div class="app sheet${re ? '' : ' enter'}"><header class="fhd"><a class="iconbtn sq" href="#/meds" aria-label="Close">${I.x}</a><h1 class="A fhd__t">EDIT MATCH</h1></header>
      <div class="page"><p class="help">That medication isn't in the box any more.</p><p style="margin-top:16px"><a class="btn btn--primary" href="#/meds">Back to My meds</a></p></div></div>`;
    return;
  }
  const soundIds = Object.keys(core.SOUNDS);
  const perm = core.notifPermission();
  const today = core.ymd(new Date());
  const prn = F.mode === 'asneeded';
  el.innerHTML = `<div class="app sheet${re ? '' : ' enter'}">
  <header class="fhd"><a class="iconbtn sq" href="${FORM.returnTo}" aria-label="Close without saving" data-fid="close">${I.x}</a><h1 class="A fhd__t">${id ? 'EDIT MATCH' : 'NEW MATCH'}</h1></header>
  <form class="page fpage" id="medform" novalidate data-scroll>
    <div class="pv" aria-hidden="true"><span class="pv__stick" data-pvname>${E(F.name.trim() || 'Your med, ready to strike')}</span><span class="pv__head" style="--c:${E(F.color)}"></span></div>
    <label class="label" for="f-name">Name</label>
    <input id="f-name" class="input" name="name" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="Amoxicillin" value="${E(F.name)}" data-fid="f-name" aria-describedby="e-name">
    <p class="err" id="e-name" hidden>Every match needs a name. What's it called?</p>
    <div class="two">
      <div><label class="label" for="f-amt">Amount</label>
        <input id="f-amt" class="input" name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="400" value="${E(F.amt)}" data-fid="f-amt" aria-describedby="h-amt e-amt"></div>
      <div><label class="label" for="f-unit">Unit</label>
        <span class="select"><select id="f-unit" class="input" name="unit" data-fid="f-unit" aria-describedby="h-amt e-unit">
          <option value="">None</option>${core.UNITS.map(u => `<option value="${u}"${F.unit === u ? ' selected' : ''}>${u}</option>`).join('')}
        </select></span></div>
    </div>
    <p class="help" id="h-amt">Optional. Fill both to use Safety limits.</p>
    <p class="err" id="e-amt" hidden>Numbers only, like 400 or 2.5.</p>
    <p class="err" id="e-unit" hidden>Pick a unit for that amount.</p>
    ${F.legacy ? `<p class="slip">Your old dose said "${E(F.legacy)}". Pop it into Amount and Unit, or keep it in the Note.</p>` : ''}
    <label class="label" for="f-note">Note</label>
    <input id="f-note" class="input" name="note" maxlength="120" autocomplete="off" placeholder="With food" value="${E(F.note)}" data-fid="f-note">
    <span class="label">Form</span>
    ${segHtml('form', 'Form', core.FORMS.map(f => [f, f]), F.form)}
    <span class="label">Head colour</span>
    <div class="colours" role="group" aria-label="Head colour">${core.COLORS.map(c => `<button type="button" class="colour" data-act="colour" data-c="${c}" data-fid="col-${c}" aria-label="${COLOUR_NAMES[c] || c}" aria-pressed="${c === F.color}"><span style="--c:${c}"></span></button>`).join('')}</div>
    <span class="label">Reminders</span>
    ${segHtml('mode', 'Reminder mode', [['times', 'Set times'], ['every', 'Every X'], ['asneeded', 'As needed']], F.mode)}
    <div data-wrap="times"${F.mode === 'times' ? '' : ' hidden'}>
      <div class="chips" data-chips>${chipsHtml(F.times)}<span class="addtime"><button type="button" class="chip chip--add sq" data-act="addtime" data-fid="addtime">+ Add time</button><input type="time" class="addtime__in" tabindex="-1" aria-hidden="true" data-addtime></span></div>
      <div class="addrow" data-addrow hidden><label class="sr-only" for="f-addtime">New time</label><input id="f-addtime" type="time" class="input" value="12:00"><button type="button" class="btn btn--sm btn--yellow sq" data-act="addconfirm">Add</button></div>
      <p class="err" id="e-times" hidden>Add at least one time.</p>
    </div>
    <div data-wrap="every"${F.mode === 'every' ? '' : ' hidden'}>
      <div class="stepper">
        <button type="button" class="day sq" data-act="dec" aria-label="Less time between" data-fid="dec">-</button>
        <span class="stepper__v A" aria-live="polite" data-ev>${F.every.n}</span>
        <button type="button" class="day sq" data-act="inc" aria-label="More time between" data-fid="inc">+</button>
        <button type="button" class="chip chip--sm sq" data-act="unit" data-fid="unit" data-unit aria-label="Switch unit, now ${F.every.unit === 'h' ? 'hours' : 'minutes'}">${F.every.unit === 'h' ? (F.every.n === 1 ? 'hour' : 'hours') : 'min'}</button><span class="stepper__lbl">apart</span></div>
      <div class="two"><div><label class="label" for="f-from">From</label><input id="f-from" class="input" type="time" value="${F.from}" data-fid="f-from"></div>
        <div><label class="label" for="f-until">Until</label><input id="f-until" class="input" type="time" value="${F.until}" data-fid="f-until"></div></div>
      <p class="slip" aria-live="polite" data-summary>${E(summaryText(F))}</p>
    </div>
    <div data-wrap="prn"${prn ? '' : ' hidden'}>
      <p class="slip">No alarms, no schedule. It waits with the Spare matches on Today, next to an "I took one" button.</p>
    </div>
    <div data-chkbox role="status" aria-live="polite"></div>
    ${limsHtml(F)}
    <div data-wrap="days"${prn ? ' hidden' : ''}>
      <span class="label">Repeat on</span>
      <div class="days" role="group" aria-label="Repeat days" data-days>${DAY_ORDER.map(d => `<button type="button" class="day sq" data-act="day" data-d="${d}" data-fid="day-${d}" aria-label="${DAY_FULL[d]}" aria-pressed="${F.days.includes(d)}">${DAY_FULL[d][0]}</button>`).join('')}</div>
      <p class="err" id="e-days" hidden>Pick at least one day.</p>
    </div>
    <span class="label">Course ends</span>
    ${segHtml('ends', 'Course ends', [['ongoing', 'Ongoing'], ['date', 'On a date']], F.endOn ? 'date' : 'ongoing')}
    <div data-wrap="end"${F.endOn ? '' : ' hidden'}><label class="sr-only" for="f-end">Last day</label><input id="f-end" class="input" style="margin-top:10px" type="date" min="${today}" value="${E(F.end)}" data-fid="f-end"><p class="err" id="e-end" hidden>Pick the last day.</p></div>
    <p class="help" data-endhelp>${END_HELP(F.endOn)}</p>
    <div data-wrap="remind"${prn ? ' hidden' : ''}>
      <span class="label">How to remind</span>
      ${segHtml('remind', 'How to remind', [['alarm', 'Alarm'], ['notify', 'Notification'], ['silent', 'Silent']], F.remind)}
      <p class="help" data-remindhelp>${REMIND_HELP[F.remind]}</p>
      ${perm !== 'granted' ? `<p class="slip">Notifications are off, so Pillbell can only remind you while it's open. <a href="#/settings">Turn them on in Settings</a>.</p>` : ''}
      <div class="card acard" data-wrap="alarm"${F.remind === 'alarm' ? '' : ' hidden'}>
        <div class="acard__row"><span class="acard__lbl">Sound<small>Shared by every alarm</small></span>
          <button type="button" class="chip sq" data-act="sound" data-fid="sound" aria-label="Sound: ${E(core.SOUNDS[F.sound]?.name || '')}. Tap to try the next one"><span data-soundname>${E(core.SOUNDS[F.sound]?.name || soundIds[0])}</span>${I.speaker}</button></div>
        <div class="acard__row"><span class="acard__lbl" id="ring-l">Ring until I respond<small>${F.ringUntil ? 'Keeps ringing for 5 minutes' : 'Gives up after 1 minute'}</small></span>
          <button type="button" class="switch" role="switch" data-act="ring" data-fid="ring" aria-checked="${F.ringUntil}" aria-label="Ring until I respond"><span></span></button></div>
      </div>
    </div>
    ${id ? `<div class="delzone" data-del>${delHtml(F)}</div>` : ''}
  </form>
  <footer class="ffoot"><button type="submit" form="medform" class="btn btn--primary btn--block sq" data-save data-fid="save">${id ? 'Save changes' : 'Into the box'}</button></footer>
</div>`;
  const r = el.querySelector('.app'), form = r.querySelector('form');
  let session = null;   // the chip added by the current time-picker session
  let failing = false;  // the schedule check currently says no

  const $ = s => r.querySelector(s);
  const show = (s, on) => { const n = $(s); if (n) n.hidden = !on; };
  const refreshEvery = () => {
    $('[data-ev]').textContent = F.every.n;
    const u = $('[data-unit]'); u.textContent = F.every.unit === 'h' ? (F.every.n === 1 ? 'hour' : 'hours') : 'min';
    u.setAttribute('aria-label', `Switch unit, now ${F.every.unit === 'h' ? 'hours' : 'minutes'}`);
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
    show('[data-wrap="days"]', v !== 'asneeded'); show('[data-wrap="remind"]', v !== 'asneeded');
  };
  const setLimsOpen = open => {
    F.limsOpen = open;
    $('[data-act="lims"]').setAttribute('aria-expanded', String(open));
    show('#lims-body', open);
  };
  const refreshLims = () => {
    const ok = amtOk(F), mx = parseAmt(F.max), a = parseAmt(F.amt), sum = limSum(F);
    $('[data-limsum]').textContent = sum;
    show('[data-limsum2]', F.mode === 'asneeded' && sum === 'None set');
    const maxIn = $('#f-max');
    maxIn.disabled = !ok;
    $('[data-limunit]').textContent = ok ? `${unitWord(F.unit)} in 24 h` : 'Pick an amount and unit first';
    show('#h-max', ok);
    if (!ok) { maxIn.classList.remove('is-bad'); show('#e-max', false); }
    show('#e-maxlow', ok && mx > 0 && a > 0 && mx < a - 1e-9);
    r.querySelectorAll('.gapchips input').forEach(i => { i.checked = Number(i.value) === F.minGap; });
  };
  const refreshFoot = () => {
    const btn = $('[data-save]'), note = $('#save-note');
    if (failing && !note) {
      btn.insertAdjacentHTML('beforebegin', '<p class="ffoot__note" id="save-note">These times break your limits. You can still save.</p>');
      btn.setAttribute('aria-describedby', 'save-note');
    } else if (!failing && note) { note.remove(); btn.removeAttribute('aria-describedby'); }
    btn.textContent = failing ? 'Save anyway' : id ? 'Save changes' : 'Into the box';
  };
  const refreshChk = () => {
    const box = $('[data-chkbox]'), model = chkModel(F);
    failing = !!model;
    let html = '';
    if (FORM.chkOk && !model) {
      html = `<div class="chk chk--ok" data-chk><p class="chk__ok"><span class="tag tag--ok stamp">SORTED</span>${E(FORM.chkOk)}</p>
        <button type="button" class="btn btn--sm btn--ghost sq" data-act="unfix" data-fid="unfix">Put my times back</button></div>`;
    } else if (model) {
      FORM.chkOk = null;
      html = `<div class="chk" data-chk><p class="eb">Schedule check</p><p class="chk__t">These times break your limits.</p>
        <div class="chk__facts">${model.lines.map(l => `<p>${l}</p>`).join('')}</div>
        ${model.sug ? `<div class="chk__fix"><button type="button" class="btn btn--sm btn--yellow sq" data-act="fixit" data-fid="fixit" aria-describedby="chk-sug">Fix it for me</button>
          <span class="chk__sug" id="chk-sug">Makes it ${model.sug.join(', ')}</span></div>` : ''}</div>`;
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
    if (F.times.includes(t)) { session = null; renderChips(); toast(`${t} is already on the list.`); return; }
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
      FORM.chkOk = `${sug.join(', ')}. All inside your limits.`;
    } else {
      const switched = F.mode !== 'times';
      F.mode = 'times'; F.times = [...sug];
      FORM.chkOk = `${switched ? `Switched to set times: ${sug.join(', ')}` : sug.join(', ')}. All inside your limits.`;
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
      if (name === 'remind') { F.remind = v; $('[data-remindhelp]').textContent = REMIND_HELP[v]; show('[data-wrap="alarm"]', v === 'alarm'); }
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
      say(`Keeping ${core.medById(oid)?.name || 'it'} ${core.gapText(gap)} apart.`);
      ($('#f-apmed') || $(`[data-fid="aprm-${CSS.escape(oid)}"]`))?.focus({ preventScroll: true });
    } else if (act === 'aprm') {
      const oid = t.dataset.id, i = F.apart.findIndex(r => r.id === oid), name = core.medById(oid)?.name || 'that med';
      const done = () => {
        F.apart = F.apart.filter(r => r.id !== oid); drawApart(); edited();
        say(`No longer kept apart from ${name}.`);
        const rms = r.querySelectorAll('[data-act="aprm"]');
        (rms[Math.min(i, rms.length - 1)] || $('#f-apmed') || $('[data-act="lims"]'))?.focus({ preventScroll: true });
      };
      const li = t.closest('li');
      if (rm() || !li) done(); else { li.classList.add('leaving'); setTimeout(done, 220); }
    }
    else if (act === 'fixit') fixIt();
    else if (act === 'unfix') unfix();
    else if (act === 'sound') {
      const ids = Object.keys(core.SOUNDS);
      F.sound = ids[(ids.indexOf(F.sound) + 1) % ids.length];
      $('[data-soundname]').textContent = core.SOUNDS[F.sound].name;
      t.setAttribute('aria-label', `Sound: ${core.SOUNDS[F.sound].name}. Tap to try the next one`);
      if (!core.ringing.length) core.startSound(3, F.sound);
    } else if (act === 'ring') {
      F.ringUntil = !F.ringUntil; t.setAttribute('aria-checked', String(F.ringUntil));
      t.previousElementSibling.querySelector('small').textContent = F.ringUntil ? 'Keeps ringing for 5 minutes' : 'Gives up after 1 minute';
    } else if (act === 'askdel') { FORM.confirmDel = true; $('[data-del]').innerHTML = delHtml(F); $('[data-act="keep"]').focus(); }
    else if (act === 'keep') { FORM.confirmDel = false; $('[data-del]').innerHTML = delHtml(F); $('[data-act="askdel"]').focus(); }
    else if (act === 'dodel') {
      const name = med.name; FORM.key = ''; FORM.confirmDel = false;
      core.removeMed(id); toast(`${name} is out of the box.`); ctx.go('#/meds');
    }
  });
  r.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'f-name') {
      F.name = t.value; $('[data-pvname]').textContent = t.value.trim() || 'Your med, ready to strike';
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
      toast('A couple of things are missing.');
      return;
    }
    const data = formData(F), stillFailing = !!chkModel(F);
    if (!core.ringing.length) core.stopSound();
    if (F.sound !== core.S.settings.sound && core.SOUNDS[F.sound]) core.setSetting('sound', F.sound);
    core.upsertMed(data, id || undefined);
    FORM.key = '';
    toast(stillFailing ? 'Saved. Your limits still say no to these times.' : id ? 'Changes saved.' : `Saved. ${data.name} is in the box.`);
    ctx.go(FORM.returnTo);
  });
  return { destroy() { if (!core.ringing.length) core.stopSound(); } };
}
function delHtml(F) {
  if (!FORM.confirmDel) return `<button type="button" class="btn btn--danger-outline btn--block sq" data-act="askdel" data-fid="askdel">Delete this medication</button>`;
  return `<div class="confirm" role="alert"><p>Delete ${E(F.name || 'this medication')} and all its alarms? Its past strikes leave Stats too.</p>
    <div class="btn-row"><button type="button" class="btn btn--sm btn--cream sq" data-act="keep" data-fid="keep">Keep it</button><button type="button" class="btn btn--sm btn--danger sq" data-act="dodel" data-fid="dodel">Delete</button></div></div>`;
}

// =====================================================================
// S04 MY MEDS
// =====================================================================
const MEDS = { confirm: null };
function daysShort(days) {
  if (days.length === 7) return 'every day';
  if (days.join() === '1,2,3,4,5') return 'Mon to Fri';
  if (days.join() === '0,6') return 'Sat and Sun';
  return core.daysText(days);
}
function schedLine(m) {
  if (m.mode === 'asneeded') return 'As needed';
  const base = m.mode === 'every' ? `Every ${m.every.n} ${m.every.unit === 'h' ? 'h' : 'min'}, ${m.from} to ${m.until}` : m.times.join(', ');
  return `${base} · ${daysShort(m.days)}`;
}
const pageMeds = page('meds', (el, arg, re) => {
  if (!re) MEDS.confirm = null;
  const meds = core.S.meds, today = core.ymd(new Date());
  const act = meds.filter(m => !core.isGraduated(m, today)), grad = meds.filter(m => core.isGraduated(m, today));
  const nap = act.filter(m => m.paused).length;
  const card = (m, i) => {
    const conf = MEDS.confirm === m.id, prn = m.mode === 'asneeded', hid = `mh-${i}`;
    const tag = m.paused ? '<span class="tag tag--napping">NAPPING</span>' : prn ? '<span class="tag tag--asneeded">AS NEEDED</span>' : '<span class="tag tag--ok">ACTIVE</span>';
    return `<article class="box${m.paused ? ' is-napping' : ''}${re ? '' : ' rise'}" data-med="${E(m.id)}" aria-labelledby="${hid}"${re ? '' : ` style="animation-delay:${Math.min(i, 10) * 60}ms"`}>
      <span class="box__edge" aria-hidden="true"></span>
      <div class="box__body">
        <div class="box__top"><span class="head head--box" style="--c:${E(m.color)}" aria-hidden="true"></span><h2 id="${hid}">${E(m.name)}</h2>${tag}</div>
        ${[core.doseText(m), m.form].filter(Boolean).length ? `<p class="box__line">${E([core.doseText(m), m.form].filter(Boolean).join(' · '))}</p>` : ''}
        <p class="box__line">${I.clock}<span>${E(schedLine(m))}</span></p>
        ${limited(m) ? `<p class="box__line">${I.shield}<span>${E(core.limitText(m))}</span></p>` : ''}
        ${m.note ? `<p class="box__line">${E(m.note)}</p>` : ''}
        ${m.end ? `<p class="box__line">Ends ${E(fmtDate(m.end))}</p>` : ''}
        ${m.paused ? '<p class="box__line box__nap"><span class="zz" aria-hidden="true">z z</span><span>Napping. No alarms until you wake it.</span></p>' : ''}
        ${conf ? `<div class="confirm" role="alert"><p>Say goodbye to ${E(m.name)}? Its alarms leave with it, and its past strikes leave Stats too.</p>
            <div class="btn-row"><button class="btn btn--sm btn--cream sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">Keep it</button><button class="btn btn--sm btn--danger sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">Remove</button></div></div>`
          : `<div class="box__acts"><a class="btn btn--sm btn--ghost sq" href="#/edit/${encodeURIComponent(m.id)}" aria-label="Edit ${E(m.name)}" data-fid="edit-${E(m.id)}">Edit</a>
            <button class="btn btn--sm btn--ghost sq" data-act="nap" data-id="${E(m.id)}" data-fid="nap-${E(m.id)}" aria-label="${m.paused ? 'Wake up' : 'Nap'} ${E(m.name)}">${m.paused ? 'Wake up' : 'Nap'}</button>
            <button class="btn btn--sm btn--coral sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="Remove ${E(m.name)}">Remove</button></div>`}
      </div>
    </article>`;
  };
  const finCard = m => `<div class="fin" data-med="${E(m.id)}"><div class="fin__row">${I.burnt}
      <div class="fin__body"><p class="fin__name">${E(m.name)}</p><p class="fin__sub">${E([core.doseText(m), `finished ${fmtDate(m.end)}`].filter(Boolean).join(' · '))}</p></div>
      ${MEDS.confirm === m.id ? '' : `<button class="iconbtn sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="Clear ${E(m.name)} from finished boxes">${I.x}</button>`}</div>
      ${MEDS.confirm === m.id ? `<div class="confirm" role="alert"><p>Clear ${E(m.name)}? Its past strikes leave Stats too.</p><div class="btn-row"><button class="btn btn--sm btn--cream sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">Keep it</button><button class="btn btn--sm btn--danger sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">Clear</button></div></div>` : ''}</div>`;
  el.innerHTML = `<div class="app">
    <div class="page${re ? '' : ' enter'}" data-scroll>
      <header class="phd"><h1 class="A ptitle">MY MEDS</h1><p class="eb">${act.length ? `${act.length} IN THE BOX${nap ? ` · ${nap} NAPPING` : ''}` : 'THE BOX IS EMPTY'}</p></header>
      ${act.length ? act.map(card).join('') : `<div class="emptybox${re ? '' : ' rise'}">${I.emptyBox}<p class="A">Nothing in the box.</p><p>Add your first med and it gets its own little matchbox here.</p></div>`}
      <a class="addcard sq" href="#/add"><span aria-hidden="true">+</span>${act.length ? 'Add a match' : 'Add your first med'}</a>
      ${grad.length ? `<h2 class="eb sec">Finished boxes</h2>${grad.map(finCard).join('')}<p class="help">Burnt out and done. They still count in Stats until you clear them.</p>` : ''}
    </div>${nav('meds')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, m = core.medById(id); if (!m) return;
    const redraw = focusSel => { ctx.go('#/meds'); if (focusSel) el.querySelector(focusSel)?.focus(); };
    if (t.dataset.act === 'nap') {
      core.setPaused(id, !m.paused);
      toast(m.paused ? `${m.name} is napping. No alarms till you wake it.` : `${m.name} is awake. Alarms are back on.`);
    } else if (t.dataset.act === 'ask') { MEDS.confirm = id; redraw(`[data-fid="keep-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'keep') { MEDS.confirm = null; redraw(`[data-fid="ask-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'remove') {
      MEDS.confirm = null;
      const cardEl = t.closest('[data-med]');
      const done = () => { core.removeMed(id); toast(`${m.name} removed.`); };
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
        return { label: isToday ? 'TODAY' : r.date.toLocaleDateString('en-GB', { weekday: 'narrow' }), full: r.date.toLocaleDateString('en-GB', { weekday: 'long' }),
          taken: r.taken, sched: r.total + (isToday ? toCome : 0), toCome: isToday ? toCome : 0, isToday };
      });
    } else {
      bars = [0, 1, 2, 3].map(w => {
        const rows = R.rows.slice(w * 7, w * 7 + 7), isToday = w === 3;
        const taken = rows.reduce((a, r) => a + r.taken, 0), total = rows.reduce((a, r) => a + r.total, 0);
        const label = rows[0].date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        return { label, full: `Week of ${label}`, taken, sched: total + (isToday ? toCome : 0), toCome: isToday ? toCome : 0, isToday };
      });
    }
    const rate = R.rate === null ? null : Math.round(R.rate * 100);
    const st = core.streak(now), best = bestStreak(now);
    const per = core.perMed(STATS.days, now);
    const i = wk ? 0 : 1;
    el.innerHTML = `<div class="app"><div class="page${anim === 'intro' ? ' enter' : ''}" data-scroll>
      <h1 class="A ptitle">STATS</h1>
      <div class="seg" role="group" aria-label="Period" data-seg="period" style="--n:2;--i:${fromI ?? i};margin-top:10px"><span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" data-v="7" data-fid="p7" aria-pressed="${wk}">This week</button><button type="button" data-v="28" data-fid="p28" aria-pressed="${!wk}">Last 4 weeks</button></div>
      <div class="statcards">
        <div class="statcard statcard--rate${anim ? ' rise' : ''}"><p class="eb">STRIKE RATE</p>
          <p class="A bignum" data-rate>${rate === null ? '-' : (anim && !rm() ? '0%' : rate + '%')}</p>
          <p class="statcard__cap">${R.total ? `${R.taken} of ${R.total} due doses lit` : 'Your first strikes show up here.'}</p></div>
        <div class="statcard statcard--streak${anim ? ' rise' : ''}" style="animation-delay:60ms"><p class="eb eb--peach">STREAK</p>
          <p class="A bignum bignum--peach${anim ? ' numpop' : ''}">${st}<span>${st === 1 ? 'day' : 'days'}</span></p>
          <p class="statcard__cap">Best so far: ${plural(best, 'day')}</p></div>
      </div>
      <h2 class="eb sec">${wk ? 'LAST 7 DAYS' : 'LAST 4 WEEKS'}</h2>
      <div class="bars${wk ? '' : ' bars--4'}">${bars.map((b, j) => {
        const toCome = b.toCome || 0;
        const future = b.isToday && toCome > 0, none = !b.sched;
        const v = b.sched ? b.taken / b.sched : 0, full = b.sched > 0 && b.taken >= b.sched;
        const headCls = none ? 'bar__head--none' : full ? 'bar__head--full' : future ? 'bar__head--future' : 'bar__head--part';
        const tip = `${b.full}: ${none ? 'no doses' : `${b.taken} of ${b.sched} taken${future ? `, ${toCome} still to come` : ''}`}`;
        return `<div class="bar" role="img" aria-label="${E(tip)}">
          <div class="bar__top" aria-hidden="true">${full ? FLAME('flicker bar__flame') : ''}<span class="bar__head ${headCls}"></span></div>
          <div class="trk${future ? ' trk--future' : ''}${none ? ' trk--none' : ''}" aria-hidden="true">${v > 0 ? `<span class="fil ${full ? 'fil--full' : 'fil--part'}${anim ? ' grow' : ''}" style="--v:${Math.min(1, v)};animation-delay:${j * 70}ms"></span>` : ''}</div>
          <span class="bar__lbl${b.isToday ? ' is-today' : ''}" aria-hidden="true">${E(b.label)}</span><span class="bar__frac" aria-hidden="true">${none ? '-' : `${b.taken}/${b.sched}`}</span></div>`;
      }).join('')}</div>
      <div class="legend" aria-hidden="true"><span><i class="lg--full"></i>All lit</span><span><i class="lg--part"></i>Some missed</span><span><i class="lg--future"></i>Still to come</span></div>
      <h2 class="eb sec">BY MED</h2>
      ${per.length ? per.map((p, j) => { const v = p.total ? p.taken / p.total : 0; return `<div class="byrow">
          <div class="byrow__top"><span class="byrow__name">${E(p.med.name)}</span><span class="byrow__n">${p.taken} of ${p.total}</span></div>
          <div class="byrow__bar"><span class="head head--tiny" style="--c:${E(p.med.color)}" aria-hidden="true"></span><div class="htr" role="img" aria-label="${E(`${p.med.name}: ${p.taken} of ${p.total} due doses taken`)}">${v > 0 ? `<span class="hfi ${v >= 1 ? 'hfi--full' : 'hfi--part'}${anim ? ' grow' : ''}" style="--v:${v};animation-delay:${300 + j * 80}ms"></span>` : ''}</div></div></div>`; }).join('')
        : '<p class="help">Nothing counted yet. Doses show up here once they are due.</p>'}
      ${core.S.meds.some(m => m.mode === 'asneeded') ? `<p class="help" style="margin-top:14px">As-needed meds aren't scored. They have no schedule to keep.</p>` : ''}
      <p class="eb foot">Counted on this phone only · Nobody else sees your score</p>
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
const SET = { howOpen: false, calOpen: false, confirm: null, file: null, prevDone: null };
function setupState() {
  const perm = core.notifPermission();
  return { perm, notif: perm === 'granted', installed: ctx.standalone() || !!ui.installed, tested: !!ui.tested };
}
function setupHtml() {
  const s = setupState(), done = [s.notif, s.installed, s.tested], n = done.filter(Boolean).length;
  const prev = SET.prevDone; SET.prevDone = done;
  const stamp = (k, w) => done[k] ? `<span class="tag tag--ok${prev && !prev[k] ? ' stamp' : ''}">${w}</span>` : '';
  let notifBody, notifAct = '';
  if (s.perm === 'granted') notifBody = 'Done. Your phone and browser still have the final say, so keep Pillbell\'s notifications allowed.';
  else if (s.perm === 'default') { notifBody = 'Your phone and browser have the final say on notifications. Pillbell asks nicely; they decide.'; notifAct = `<button class="btn btn--sm btn--ghost sq" data-act="notif" data-fid="notif">Allow</button>`; }
  else if (s.perm === 'denied') notifBody = 'Blocked in the browser. Settings > Site settings > Notifications to turn it back on.';
  else notifBody = ctx.isIOS && !ctx.standalone() ? 'On iPhone, notifications only work once Pillbell is on your home screen. Do step 2 first, then open Pillbell from its icon.' : 'This browser can\'t show notifications, so Pillbell can only ring while it\'s open.';
  let installAct = '', installMore = '';
  if (!ctx.standalone()) {
    installAct = ctx.canInstall() ? `<button class="btn btn--sm btn--yellow sq" data-act="install" data-fid="install">Install</button>`
      : `<button class="btn btn--sm btn--ghost sq" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}" aria-controls="how-steps">${SET.howOpen ? 'Hide the steps' : 'Show me how'}</button>`;
    if (ctx.canInstall()) installAct += `<button class="btn btn--sm btn--ghost sq" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}" aria-controls="how-steps">${SET.howOpen ? 'Hide' : 'How?'}</button>`;
    if (SET.howOpen) {
      const steps = ctx.isIOS
        ? '<li>In Safari, tap the Share button.</li><li>Choose "Add to Home Screen", then Add.</li><li>Open Pillbell from the new icon.</li>'
        : '<li><b>iPhone:</b> tap Share, then "Add to Home Screen".</li><li><b>Android:</b> tap the menu, then "Install app".</li><li>Open Pillbell from the new icon.</li>';
      installMore = `<ol class="steps" id="how-steps">${steps}</ol>${s.installed ? '' : `<button class="btn btn--sm btn--ghost sq" data-act="didit" data-fid="didit">I've done it</button>`}`;
    }
  }
  const sticks = done.map((d, k) => `<span class="sm${d ? ' is-on' : ''}">${d ? FLAME(prev && !prev[k] ? 'sm__flame ignite' : 'sm__flame') : ''}</span>`).join('');
  return `<section class="card setup" aria-labelledby="setup-h">
      <div class="setup__hd"><h2 class="eb eb--peach" id="setup-h">Getting set up</h2><div class="sms" role="img" aria-label="${n} of 3 set up">${sticks}</div></div>
      <div class="srow"><div class="srow__body"><h3>1. Allow reminders</h3><p>${notifBody}</p></div>${stamp(0, 'ON') || notifAct}</div>
      <div class="srow srow--wrap"><div class="srow__body"><h3>2. Put Pillbell on your home screen</h3><p>${ctx.standalone() ? 'Pillbell is on your home screen. Nice.' : 'So it opens like an app and rings more reliably. On iPhone it\'s the only way to get notifications.'}</p></div>
        ${s.installed && !SET.howOpen ? stamp(1, 'DONE') : `<div class="srow__acts">${stamp(1, 'DONE')}${installAct}</div>`}${installMore ? `<div class="srow__more">${installMore}</div>` : ''}</div>
      <div class="srow srow--wrap"><div class="srow__body"><h3>3. Test the ding</h3><p>Strike a test match and hear your alarm sound.</p></div>${stamp(2, 'HEARD IT') || `<button class="btn btn--sm btn--ghost sq" data-act="ding" data-fid="ding">Strike a test</button>`}
        <div class="srow__more"><button class="linkbtn" data-act="fullalarm" data-fid="fullalarm">See the full alarm screen</button></div></div>
    </section>`;
}
async function setupAction(act, t, redraw) {
  if (act === 'notif') {
    const p = await core.askNotify();
    if (p === 'granted') { core.scheduleAhead(); toast('Reminders are on.'); }
    else if (p === 'denied') toast('Notifications are blocked. Pillbell rings while it is open.');
    redraw('notif');
  } else if (act === 'install') { await ctx.install(); redraw(); }
  else if (act === 'how') { SET.howOpen = !SET.howOpen; redraw('how'); }
  else if (act === 'didit') { ui.installed = true; saveUi(); SET.howOpen = false; redraw('how'); }
  else if (act === 'ding') {
    if (!core.ringing.length) core.startSound(3);
    ui.tested = true; saveUi(); redraw('fullalarm');
    say('Test match struck. Heard it.');
  } else if (act === 'fullalarm') { ui.tested = true; saveUi(); core.testAlarm(); }
  else return false;
  return true;
}
const privacyHtml = () => `<div class="privacy">${I.lock}<p><b>Everything stays on this phone.</b> No account, no cloud, no tracking.</p></div>
  <p class="fine">Pillbell is a reminder, not medical advice.</p>`;

const pageSettings = page('settings', (el, arg, re) => {
  let alive = true;
  if (!re) { SET.confirm = null; SET.file = null; SET.prevDone = null; }
  function draw(intro, focusFid) {
    if (!alive) return;
    const S = core.S.settings, theme = ctx.THEMES.find(t => t.id === S.theme) || ctx.THEMES[0], sw = theme.swatch || [];
    const conf = SET.confirm;
    el.innerHTML = `<div class="app"><div class="page${intro ? ' enter' : ''}" data-scroll>
      <h1 class="A ptitle">SETTINGS</h1>
      ${setupHtml()}
      <h2 class="eb sec">Alarm</h2>
      <section class="card">
        <fieldset class="fs"><legend class="fs__t">Alarm sound</legend>
          <div class="chips">${Object.entries(core.SOUNDS).map(([id, s]) => `<label class="chip"><input class="sr-only" type="radio" name="sound" value="${id}" data-fid="snd-${id}"${S.sound === id ? ' checked' : ''}>${E(s.name)}</label>`).join('')}</div></fieldset>
        <fieldset class="fs"><legend class="fs__t">Snooze length</legend><p class="help" style="margin:0 0 8px">How long "more minutes" waits before striking again.</p>
          <div class="chips chips--fill">${[5, 10, 15, 30].map(n => `<label class="chip"><input class="sr-only" type="radio" name="snooze" value="${n}" data-fid="sn-${n}"${S.snooze === n ? ' checked' : ''}>${n} min</label>`).join('')}</div></fieldset>
      </section>
      <h2 class="eb sec">Backup alarm</h2>
      <section class="card"><div class="srow"><div class="srow__body"><h3>Add all doses to your calendar</h3><p>A second alarm from your calendar app. It rings even when the phone is locked, which Pillbell's own alarm may not.</p></div>
        <button class="btn btn--sm btn--ghost sq" data-act="ics" data-fid="ics">Get .ics</button></div>
        <details class="calhelp"${SET.calOpen ? ' open' : ''}><summary class="calhelp__s sq" data-fid="calhelp">Keep it in its own calendar${I.chevDown}</summary>
          <div class="calhelp__b">
            <p>Every event is labelled Pillbell, so one search finds them all.</p>
            <h4 class="eb">iPhone</h4>
            <p>In Calendar, tap Calendars, Add Calendar, name it Pillbell. Open the file, tap Add All and choose Pillbell. To remove everything, delete that calendar.</p>
            <h4 class="eb">Android</h4>
            <p>On calendar.google.com: Settings, Add calendar, Create new calendar named Pillbell. Then Import &amp; export, pick the file and choose Pillbell. Set that calendar's default notification to 0 minutes so each dose alerts you. To remove everything, delete that calendar.</p>
            <p class="slip">Changed your meds? Delete the Pillbell calendar and import the new file.</p>
          </div></details></section>
      <h2 class="eb sec">Your data</h2>
      <section class="card">
        <div class="srow"><div class="srow__body"><h3>Save a backup</h3><p>One small file with every med and every strike.</p></div><button class="btn btn--sm btn--ghost sq" data-act="export" data-fid="export">Save</button></div>
        <div class="srow srow--wrap"><div class="srow__body"><h3>Restore a backup</h3><p>Asks before it replaces anything.</p></div>
          ${conf === 'import' && SET.file ? `<div class="confirm" role="alert"><p>Replace ${plural(core.S.meds.length, 'medication')} and all history on this phone with "${E(SET.file.name)}"? There is no undo for this one.</p>
            <div class="btn-row"><button class="btn btn--sm btn--cream sq" data-act="cancel" data-fid="keepmine">Keep mine</button><button class="btn btn--sm btn--danger sq" data-act="doimport" data-fid="doimport">Replace</button></div></div>`
            : `<button class="btn btn--sm btn--ghost sq" data-act="import" data-fid="import">Restore</button>`}
          <input type="file" accept="application/json,.json" data-file hidden></div>
        <div class="srow srow--wrap"><div class="srow__body"><h3>Erase everything</h3><p>Meds, history and settings, gone from this phone.</p></div>
          ${conf === 'wipe' ? `<div class="confirm" role="alert"><p>Erase all meds, history and settings? There is no undo for this one.</p>
            <div class="btn-row"><button class="btn btn--sm btn--cream sq" data-act="cancel" data-fid="keepall">Keep it all</button><button class="btn btn--sm btn--danger sq" data-act="dowipe" data-fid="dowipe">Erase</button></div></div>`
            : `<button class="btn btn--sm btn--coral sq" data-act="wipe" data-fid="wipe">Erase</button>`}</div>
      </section>
      <h2 class="eb sec">Look</h2>
      <section class="card"><a class="srow linkrow" href="#/themes" data-fid="themes"><span class="mini" aria-hidden="true"><i style="background:${E(sw[0] || '#0F1730')}"></i><i style="background:${E(sw[2] || '#F0532E')}"></i><i style="background:${E(sw[3] || '#E7CFA0')}"></i></span>
        <span class="srow__body"><h3>Theme</h3><p>${E(theme.name)}</p></span>${I.chev}</a></section>
      ${privacyHtml()}
    </div>${nav('settings')}</div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.querySelector('.calhelp').addEventListener('toggle', e => { SET.calOpen = e.target.open; });
    r.querySelector('[data-file]').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      SET.file = f; SET.confirm = 'import'; draw(false, 'keepmine');
    });
    r.addEventListener('change', e => {
      const t = e.target;
      if (t.name === 'sound') { core.setSetting('sound', t.value); if (!core.ringing.length) core.startSound(3, t.value); }
      else if (t.name === 'snooze') core.setSetting('snooze', Number(t.value));
    });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, t, f => draw(false, f))) return;
      if (act === 'ics') { if (core.exportIcs()) toast('Calendar file saved. Open it to add the doses.'); else toast('Nothing to add yet. Add a med first.'); }
      else if (act === 'export') { core.exportBackup(); toast('Backup saved to your downloads.'); }
      else if (act === 'import') { const f = r.querySelector('[data-file]'); f.value = ''; f.click(); }
      else if (act === 'cancel') { const was = SET.confirm; SET.confirm = null; SET.file = null; draw(false, was === 'wipe' ? 'wipe' : 'import'); }
      else if (act === 'doimport') {
        const f = SET.file; SET.confirm = null; SET.file = null;
        try {
          await core.importBackup(f);
          core.setSetting('onboarded', true);
          toast(`Backup restored: ${plural(core.S.meds.length, 'medication')}.`);
          if (core.S.settings.theme !== 'strike') ctx.setTheme(core.S.settings.theme);
        } catch (err) { toast("That file isn't a Pillbell backup."); draw(false, 'import'); }
      } else if (act === 'wipe') { SET.confirm = 'wipe'; draw(false, 'keepall'); }
      else if (act === 'dowipe') {
        SET.confirm = null; ui = {}; saveUi();
        core.wipe();
        core.setSetting('theme', 'strike');   // keep the outfit the user is wearing (Gumball stays Gumball too)
        toast('Everything erased. A fresh box.');
        ctx.go('#/welcome');
      }
    });
  }
  draw(!re);
  return { destroy() { alive = false; if (!core.ringing.length) core.stopSound(); } };
});

const pageWelcome = page('welcome', (el, arg, re) => {
  let alive = true;
  if (!re) SET.prevDone = null;
  function draw(intro, focusFid) {
    if (!alive) return;
    el.innerHTML = `<div class="app"><div class="page${intro ? ' enter' : ''}" data-scroll>
      <h1 class="A ptitle">QUICK SETUP</h1>
      <p class="lede">Three quick strikes and the box is ready.</p>
      ${setupHtml()}
      ${privacyHtml()}
    </div>
    <footer class="ffoot ffoot--welcome"><button class="btn btn--primary btn--block sq" data-act="first" data-fid="first">Add your first med</button>
      <button class="skip" data-act="skip" data-fid="skip">Skip for now</button></footer></div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, t, f => draw(false, f))) return;
      if (act === 'first' || act === 'skip') { core.setSetting('onboarded', true); ctx.go(act === 'first' ? '#/add' : '#/today'); }
    });
  }
  draw(!re);
  return { destroy() { alive = false; if (!core.ringing.length) core.stopSound(); } };
});

// =====================================================================
// THEMES (picked from Settings)
// =====================================================================
const pageThemes = page('themes', (el, arg, re) => {
  const cur = core.S.settings.theme;
  el.innerHTML = `<div class="app"><div class="page${re ? '' : ' enter'}" data-scroll>
    <div class="backhd"><a class="iconbtn sq" href="#/settings" aria-label="Back to settings" data-fid="back">${I.back}</a><h1 class="A ptitle">THEMES</h1></div>
    <p class="lede">Same meds, same alarms, new outfit. Your data doesn't move.</p>
    ${ctx.THEMES.map((t, i) => {
      const sw = t.swatch || [], on = t.id === cur;
      const lbl = `${t.name}. ${t.tagline || ''}${on ? ' In use.' : t.ready ? ' Tap to switch.' : ' Coming soon.'}`;
      return `<button type="button" class="tcard sq${on ? ' is-cur' : ''}${t.ready ? '' : ' is-soon'}${re ? '' : ' rise'}" style="animation-delay:${i * 60}ms" data-act="wear" data-id="${E(t.id)}" data-fid="wear-${E(t.id)}"
        aria-label="${E(lbl)}"${on ? ' aria-current="page"' : ''}${t.ready ? '' : ' aria-disabled="true"'}>
        <span class="tthumb" aria-hidden="true" style="background:${E(sw[0] || '#fff')}"><i class="tb" style="background:${E(sw[2] || '#F0532E')}"></i><i class="tl1" style="background:${E(sw[1] || '#0F1730')}"></i><i class="tl2" style="background:${E(sw[4] || '#FFB27A')}"></i><i class="td" style="background:${E(sw[3] || '#E7CFA0')}"></i></span>
        <span class="tcard__body"><span class="tcard__name">${E(t.name)}</span><span class="tcard__tag">${E(t.tagline || '')}</span></span>
        ${on ? '<span class="tag tag--lit">IN USE</span>' : t.ready ? '' : '<span class="tag tag--soon">COMING SOON</span>'}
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
    ctx.toast('New look on.');
  });
});

// =====================================================================
// S03 ALARM (inside #ring)
// =====================================================================
let ringObs = null;
function artSvg(color, { lit = false, smoke = false, h = 160 } = {}) {
  return `<svg class="al-art" width="140" height="${h}" viewBox="0 -12 140 182" aria-hidden="true">
    <g class="al-spark"><path d="M100 18l8-10M112 34l13-3M30 30l-11-7" stroke="#0F1730" stroke-width="4" stroke-linecap="round"/></g>
    <g class="al-spark al-spark2"><path d="M88 8l1-8M118 52l12 4M40 14l-6-10" stroke="#F3E9D2" stroke-width="3.5" stroke-linecap="round"/></g>
    <g class="al-match"><rect x="56" y="62" width="14" height="104" rx="3" fill="#E7CFA0" stroke="#0F1730" stroke-width="3"/><ellipse cx="63" cy="52" rx="17" ry="20" fill="${E(color)}" stroke="#0F1730" stroke-width="3"/>
      ${lit ? '<g class="ignite"><path d="M44 40C44 22 62 18 60 -2C78 12 86 26 82 40C78 56 46 58 44 40Z" fill="#FFD66B" stroke="#0F1730" stroke-width="3"/><path d="M54 42C54 32 63 30 63 18C71 26 73 34 70 42C67 50 56 50 54 42Z" fill="#FF8A3D"/></g>' : ''}</g>
    ${smoke ? '<path class="smoke smoke--al" d="M58 30c-8-3-8-12 0-14-5-7 4-13 9-8 3-8 14-4 11 4 5 3 3 10-4 10" fill="none" stroke="#0F1730" stroke-width="3" stroke-linecap="round"/>' : ''}
  </svg>`;
}
function clearResult() { document.querySelectorAll('.al-result').forEach(n => n.remove()); }
function showResult(first, title, text, kind) {
  clearResult();
  const r = document.createElement('div');
  r.className = 'al-result'; r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-label', title);
  r.innerHTML = `<div class="al al--result">
    <p class="eb al-eb">PILL O'CLOCK · ${E(first.time)}</p>
    <p class="A al-time">${E(first.time)}</p>
    ${artSvg(first.med.color, { lit: kind === 'lit', smoke: kind === 'smoke' })}
    <div class="al-cards"><div class="al-card"><span class="head head--al" style="--c:${E(first.med.color)}" aria-hidden="true"></span>
      <div class="al-card__txt"><p class="al-card__name">${E(first.med.name)}</p>${first.sub ? `<p>${E(first.sub)}</p>` : ''}</div></div></div>
    <div class="al-res" role="status"><p class="A al-res__t">${E(title)}</p><p class="al-res__x">${E(text)}</p></div>
    <button class="btn btn--navy btn--block sq" data-back>Back to today</button></div>`;
  setMeta(META_ALARM);
  let tm;
  const close = goToday => { clearTimeout(tm); r.remove(); if (document.getElementById('ring')?.hidden !== false) setMeta(META); if (goToday) ctx.go('#/today'); };
  r.querySelector('[data-back]').addEventListener('click', () => close(true));
  r.addEventListener('keydown', e => { if (e.key === 'Escape') close(false); });
  document.body.append(r);
  r.querySelector('[data-back]').focus();
  tm = setTimeout(() => { if (r.isConnected) close(false); }, 7000);
}
function alarm(el, c, items) {
  bind(c);
  clearResult();
  WHOA.open?.cancel();
  const list = (items || []).filter(Boolean).map(it => {
    const k = !it.test && limited(it.med) ? core.checkTake(it.med.id, { skipKey: it.key }) : null;
    const sub = it.test ? it.med.dose : [core.doseText(it.med), it.med.note || it.med.form].filter(Boolean).join(' · ');
    return { ...it, sub, hold: k && !k.ok ? k : null };
  });
  if (!list.length) return;
  const n = list.length, test = list.every(i => i.test), first = list[0];
  const snoozeMin = core.S.settings.snooze;
  const shown = list.slice(0, 3);
  setMeta(META_ALARM);
  el.innerHTML = `<div class="al ring${n > 1 ? ' is-multi' : ''}${first.hold ? ' is-hold' : ''}">
    <p class="eb al-eb">PSST. IT'S PILL O'CLOCK</p>
    <p class="A al-time">${E(first.time)}</p>
    ${artSvg(first.med.color, { h: n > 1 ? 118 : 160 })}
    <div class="al-cards">${shown.map((it, i) => {
      const H = i === 0 && n === 1 ? 'h1' : 'h2';
      let hold = '';
      if (it.hold) {
        const k = it.hold, mx = k.problems.find(p => p.type === 'max'), gp = k.problems.find(p => p.type === 'gap'), ap = k.problems.find(p => p.type === 'apart');
        const txt = mx ? `That would make ${amt(mx.after, k.unit)} in 24 h, over your ${amt(mx.max, k.unit)} max.`
          : gp ? `Only ${durText(Math.max(1, (Date.now() - gp.last) / 60e3))} since the last one. Your gap is ${core.gapText(gp.gap)}.`
          : ap ? `You logged ${ap.other} at ${core.hm(new Date(ap.last))}. Keep them ${core.gapText(ap.gap)} apart, so next from ${clockAt(ap.next)}.`
          : 'This one would go past the limits you set.';
        hold = `<p class="al-hold" id="al-hold-${i}"><b>HOLD UP</b> ${E(txt)}</p>`;
      }
      const sub = [it.sub, n > 1 ? it.time : ''].filter(Boolean).join(' · ');
      return `<div class="al-card${it.hold ? ' is-hold' : ''}"><span class="head head--al" style="--c:${E(it.med.color)}" aria-hidden="true"></span>
        <div class="al-card__txt"><${H} class="al-card__name">${E(it.med.name)}</${H}>${sub ? `<p>${E(sub)}</p>` : ''}</div>${hold}</div>`;
    }).join('')}${n > 3 ? `<p class="eb al-more">+ ${n - 3} MORE IN THIS BATCH</p>` : ''}</div>
    <div class="al-acts">
      <button class="btn btn--navy btn--block al-took sq" data-act="took"${shown.some(i => i.hold) ? ` aria-describedby="${shown.map((it, i) => it.hold ? `al-hold-${i}` : '').filter(Boolean).join(' ')}"` : ''}>${I.took}${n > 1 ? `Took all ${n}` : 'Took it'}</button>
      <button class="btn btn--line btn--block sq" data-act="snooze">${snoozeMin} more minutes</button>
      <button class="btn btn--line btn--block sq" data-act="skip">${n > 1 ? 'Skip these' : 'Skip this one'}</button>
    </div>
  </div>`;
  el.setAttribute('aria-label', test ? 'Test ding' : `Pill o'clock: ${list.map(i => i.med.name).join(', ')}`);
  ringObs?.disconnect();
  ringObs = new MutationObserver(() => { if (el.hidden) { ringObs.disconnect(); ringObs = null; if (!document.querySelector('.al-result')) setMeta(META); } });
  ringObs.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  const box = el.querySelector('.al');
  // Take doses off the ringing list without logging them: they stay DUE on today's list and do not ring again.
  const release = keys => { core.snooze(keys); keys.forEach(k => { delete core.S.snooze[k]; }); core.save(); };
  const label = arr => arr.length > 1 ? plural(arr.length, 'dose') : `${arr[0].med.name} ${arr[0].time}`;
  box.addEventListener('click', async e => {
    const t = e.target.closest('[data-act]'); if (!t || WHOA.open) return;
    box.classList.remove('ring');
    if (test) {   // the test ding: any action just closes it
      if (t.dataset.act === 'snooze') core.snooze(['test']); else core.answer('test', 'taken');
      return;
    }
    if (t.dataset.act === 'took') {
      const held = list.filter(i => i.hold), ok = list.filter(i => !i.hold);
      if (!held.length) {
        list.forEach(i => core.answer(i.key, 'taken'));
        say(`${label(list)} lit.`);
        showResult(first, 'Lit. Nice strike.', n > 1 ? `All ${n} are glowing on today's list.` : `${first.med.name} ${first.time} is glowing on today's list.`, 'lit');
        return;
      }
      core.stopSound(); navigator.vibrate?.(0);   // the user has responded
      const mixed = ok.length > 0;
      const v = await whoa({ items: held.map(i => ({ med: i.med, c: i.hold })), inertEl: box, opener: t,
        primary: mixed ? `Log the other ${ok.length}` : 'Not now', secondary: n > 1 ? `Log all ${n} anyway` : 'Log it anyway' });
      if (!core.ringing.some(k => list.some(i => i.key === k))) return;   // answered elsewhere meanwhile
      if (v === 'secondary') {
        list.forEach(i => core.answer(i.key, 'taken'));
        showResult(first, 'Lit, over your limit.', `Logged at ${core.hm(new Date())}. Your call, and it's on the list.`, 'lit');
      } else if (v === 'primary' && mixed) {
        ok.forEach(i => core.answer(i.key, 'taken'));
        release(held.map(i => i.key));
        showResult(ok[0], 'Lit. Nice strike.', `${label(ok)} ${ok.length > 1 ? 'are' : 'is'} glowing. ${label(held)} ${held.length > 1 ? 'stay' : 'stays'} on today's list. Nothing was logged for ${held.length > 1 ? 'those' : 'that one'}.`, 'lit');
      } else if (!mixed) {
        release(held.map(i => i.key));
        showResult(first, held.length > 1 ? 'Holding those.' : 'Holding that one.', `${label(held)} ${held.length > 1 ? 'stay' : 'stays'} on today's list. Nothing was logged.`, 'smoke');
      } else box.classList.add('ring');   // mixed + Escape / scrim: back on the alarm screen, nothing logged yet
    } else if (t.dataset.act === 'snooze') {
      const back = core.hm(new Date(Date.now() + snoozeMin * 60e3));
      core.snooze();
      showResult(first, `Back in ${snoozeMin}.`, `We'll strike again at ${back}. Go finish your thing.`, 'smoke');
    } else if (t.dataset.act === 'skip') {
      core.skip();
      showResult(first, 'Left in the box.', 'Skipped. No judgement here.', 'smoke');
    }
  });
  requestAnimationFrame(() => el.querySelector('.al-took')?.focus({ preventScroll: true }));
}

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
  alarm,
  leave
};
