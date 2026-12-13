// Pop Sheet: every day is a fresh foil blister sheet. Press a bubble, the foil tears, the pill jumps out.
// Source of truth for look, copy and motion: popsheet/DESIGN-SPEC.md and artboards P01-P07.
// Behaviour mirrors themes/gumball/views.js (the reference implementation); only look, copy and motion differ.

let core, ctx;
const bind = c => { ctx = c; core = c.core; };
const E = s => core.esc(s);
const rm = () => ctx.reduceMotion();
const META = '#1C2541', META_ALARM = '#F0683F';
const MAIN = new Set(['today', 'meds', 'stats', 'settings', 'themes']);
const OPEN = new Set(['due', 'snoozed', 'upcoming', 'missed']);
const COLOUR_NAMES = { '#FF9A52': 'Tangerine', '#FFD84A': 'Lemon', '#7CCBFF': 'Sky', '#B79CFF': 'Lilac', '#FF8FC7': 'Bubblegum', '#7FE0A8': 'Mint', '#FF6B6B': 'Cherry', '#FFFFFF': 'Chalk' };
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Small UI memory that is not app data (confetti shown today, test ding heard...). Never leaves the phone.
const LS = 'pillbell.popsheet.ui';
let ui = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const saveUi = () => { try { localStorage.setItem(LS, JSON.stringify(ui)); } catch (e) { /* private mode */ } };

// ---------- helpers ----------
function replay(el, cls) { if (!el || rm()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(s + 'T00:00').toLocaleDateString('en-GB', o);
const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
const setMeta = c => { const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = c; };
function nextFrame(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); }
const sel = k => `[data-key="${CSS.escape(k)}"]`;
const wait = ms => new Promise(r => setTimeout(r, ms));
function dayWord(date, now = new Date()) {
  const a = core.ymd(date), t = core.ymd(now), tm = core.ymd(core.addDays(now, 1));
  if (a === t) return 'today';
  if (a === tm) return 'tomorrow';
  return date.toLocaleDateString('en-GB', { weekday: 'long' });
}
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
let live = null;
function say(msg) {
  if (!live || !live.isConnected) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); document.body.append(live); }
  live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30);
}
// The theme's own toast in #toast: a message, plus an Undo button when there is something to undo.
let toastT;
function toast(msg, undo) {
  const t = document.getElementById('toast'); if (!t) return;
  t.innerHTML = `<span class="toast__msg">${E(msg)}</span>${undo ? '<button type="button" class="btn toast__undo sq">Undo</button>' : ''}`;
  t.hidden = false; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, undo ? 6000 : 3400);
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
const nothingText = c => `Nothing logged. ${hasMax(c) ? 'Room again at' : 'Next one OK from'} ${clockAt(c.nextOk)}.`;
const medLine = m => [m.name, core.doseText(m)].filter(Boolean).join(' ');
// Own limits (max, gap) or a keep-apart rule from either side: worth a checkTake before logging.
const limited = m => !!m && (core.hasLimits(m) || (!!m.id && core.apartRules(m.id).length > 0));
const apartWord = r => `${core.gapText(r.gap)} from ${r.name}`;

function whoaFacts(c) {
  return c.problems.map(p => p.type === 'max'
    ? `<li><span class="whoa__k">MAX</span><span>That would make <b>${E(amt(p.after, c.unit))}</b> in 24 h. Your max is <b>${E(amt(p.max, c.unit))}</b>.</span></li>`
    : p.type === 'gap'
    ? `<li><span class="whoa__k">GAP</span><span>Last one was ${isToday(p.last) ? 'at' : 'yesterday at'} <b>${core.hm(new Date(p.last))}</b>. Your gap is ${core.gapText(p.gap)}, so next from <b>${clockAt(p.next)}</b>.</span></li>`
    : p.type === 'apart'
    ? `<li><span class="whoa__k">APART</span><span>You logged <b>${E(p.other)}</b> ${isToday(p.last) ? 'at' : 'yesterday at'} <b>${core.hm(new Date(p.last))}</b>. Keep them <b>${nb(core.gapText(p.gap))}</b> apart, so next from <b>${clockAt(p.next)}</b>.</span></li>`
    : '').join('');
}
const WHOA = { open: null };
// items: [{med, c}] (c = core.checkTake result). Resolves 'primary' | 'secondary' | 'dismiss'.
function whoa({ items, inertEl, opener, primary = 'Not now', secondary = 'Log it anyway' }) {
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
          <div><p class="whoa__eb">OVER YOUR LIMIT</p><h2 class="whoa__t" id="whoa-t">Hold the pop.</h2>
            <p class="whoa__sub">${items.length > 1 ? 'These bubbles stay sealed for now.' : 'This bubble stays sealed for now.'}</p></div>
        </div>
        <div class="whoa__body">
          <div id="whoa-facts">${items.map(({ med, c }) => `<div class="whoa__grp"><p class="whoa__med"><span class="whoa__dot" style="background:${E(med.color)}" aria-hidden="true"></span>${E(medLine(med))}</p>
            <ul class="whoa__facts">${whoaFacts(c)}</ul></div>`).join('')}</div>
          <p class="whoa__fine">These are the limits you set from the leaflet or your doctor. If your doctor told you otherwise, you can still log it.</p>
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
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  bellSm: '<svg class="bellic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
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
    if (name !== 'add' && name !== 'edit' && !document.querySelector('.al-result') && !core.ringing.length) setMeta(META);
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
const crashHtml = () => `<div class="app"><div class="pg"><h1 class="title">Oops.</h1><p class="sub">This page tripped over. Your data is safe.</p><p style="margin-top:16px"><a class="btn btn--pop" href="#/today">Back to today</a></p></div></div>`;

const NAV = [['today', 'Today', '#/today'], ['meds', 'My meds', '#/meds'], ['add', 'Add', '#/add'], ['stats', 'Stats', '#/stats'], ['settings', 'Settings', '#/settings']];
function nav(active) {
  return `<nav class="nv" aria-label="Main">${NAV.map(([id, label, href]) => id === 'add'
    ? `<a class="ad" href="${href}" aria-label="Add a medication"><span>${I.add}</span>Add</a>`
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
  // which bubble POP! presses: the first due, else held, else snoozed, else upcoming (never a missed one)
  const pick = k => doses.find(d => d.show === k && (k !== 'hold' || d.st === 'due' || d.st === 'snoozed' || d.st === 'upcoming'));
  const target = pick('due') || pick('hold') || pick('snoozed') || pick('upcoming') || null;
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
    if (c.ok) st = { k: 'go', text: 'Good to go' };
    else if (hasMax(c)) {
      const word = c.used > max + 1e-9 ? 'Over your max' : c.used >= max - 1e-9 ? 'Max reached' : 'No room for one more';
      st = { k: 'max', text: `${word}. Room again at ${clockAt(c.nextOk, +now)}` };
    } else st = { k: 'wait', text: `Next one OK from ${clockAt(c.nextOk, +now)}` };
  }
  return { m, c, list, max, used: c.used, st, sig: [m.id, m.amount, m.unit, m.maxDay, m.minGap, m.name, m.color, list.map(x => x.t).join(','), st?.text].join('|') };
}
const sigOf = M => M.doses.map(d => d.key + d.show).join() + '/' + core.S.meds.length + '/' + M.prn.map(p => p.sig).join(';') + '/' + (M.target?.key || '');

// Module-level so animations survive main.js re-rendering the page after every save.
const T = { busy: false, popTail: null, resealed: null, prevV: null, sig: '', shine: true };

function layoutOf(n) {
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3;
  const size = n <= 2 ? 'L' : n <= 9 ? 'M' : 'S';
  return { cols, size, row: { L: 210, M: 150, S: 128 }[size], blanks: n ? (cols - n % cols) % cols : 0 };
}
const DAY_UP = d => d.toLocaleDateString('en-GB', { weekday: 'short' }).toUpperCase();

function heroHtml(M) {
  const d = M.target;
  let eb, main, sub = '', right = '';
  if (!core.S.meds.length) { eb = 'WELCOME'; main = 'A fresh, empty sheet'; sub = 'Add a med to print your first bubbles.'; }
  else if (M.allDone) {
    const nx = core.nextDose(M.now);
    eb = 'SHEET CLEARED'; main = 'Every bubble popped.';
    sub = nx ? `Fresh sheet ${dayWord(nx.d.due, M.now)} at ${nx.d.time}.` : 'Nothing else on the way.';
    right = I.seal;
  } else if (d) {
    const note = d.med.note ? cap(d.med.note) : '';
    main = medLine(d.med);
    if (d.show === 'due') { eb = `DUE NOW · ${d.time}`; sub = [note, 'One press. Very satisfying.'].filter(Boolean).join(' · '); }
    else if (d.show === 'hold') { eb = `HOLD UP · ${d.time}`; sub = note || 'Over your limit right now.'; }
    else if (d.show === 'snoozed') { const t = core.S.snooze[d.key]; eb = `SNOOZED · BACK AT ${t ? core.hm(new Date(t)) : d.time}`; sub = note; }
    else { eb = `NEXT BUBBLE · ${d.time}`; sub = [note, `in ${core.until(d.due - M.now)}`].filter(Boolean).join(' · '); }
    right = `<button class="pop sq" data-act="pop" data-fid="pop" aria-label="${E(`Pop ${d.time} ${medLine(d.med)}${d.hold ? ', over your limit right now' : ''}`)}">POP!</button>`;
  } else if (M.N) {
    const nx = core.nextDose(M.now);
    eb = "THAT'S TODAY";
    main = M.missed.length ? `${M.missed.length} missed, nothing left to pop` : 'Nothing left to pop';
    sub = M.missed.length ? 'Popped one late? Tap its bubble.' : nx ? `Fresh sheet ${dayWord(nx.d.due, M.now)} at ${nx.d.time}.` : 'Skipped ones reseal with a tap.';
  } else if (M.prn.length) { eb = 'NO ALARMS TODAY'; main = 'Nothing on the sheet'; sub = 'Your as-needed meds are in Loose ones, below.'; }
  else {
    const nx = core.nextDose(M.now);
    eb = 'DAY OFF'; main = 'Nothing to pop today';
    sub = nx ? `Next: ${nx.d.med.name}, ${cap(dayWord(nx.d.due, M.now))} at ${nx.d.time}.` : 'Napping meds stay quiet until you wake them.';
  }
  return `<section class="hero" aria-label="Next dose"><div class="hero__txt"><p class="eyebrow">${E(eb)}</p><p class="hero__main">${E(main)}</p>${sub ? `<p class="hero__sub" data-countdown>${E(sub)}</p>` : ''}</div>${right}</section>`;
}

const TAGS = {
  taken: ['POPPED', 'tag--popped', 'popped'], skipped: ['SKIPPED', 'tag--white', 'skipped'], missed: ['MISSED', 'tag--miss', 'missed'],
  before: ['BEFORE START', 'tag--white', 'before you added it'], due: ['NOW', 'tag--pop', 'due now'], hold: ['HOLD UP', 'tag--lemon', 'over your limit right now'],
  snoozed: ['SNOOZED', 'tag--lemon', 'snoozed'], upcoming: ['NEXT', 'tag--pop', 'later today']
};
function cellHtml(d, M, i, L) {
  const s = d.show, isT = M.target?.key === d.key;
  const tg = s === 'upcoming' && !isT ? null : TAGS[s];
  const snoozeAt = s === 'snoozed' && core.S.snooze[d.key] ? core.hm(new Date(core.S.snooze[d.key])) : '';
  const base = [core.doseText(d.med), d.med.note].filter(Boolean).join(', ');
  const line = base + (s === 'hold' ? `${base ? ' - ' : ''}over your limit right now` : snoozeAt ? `${base ? ', ' : ''}back at ${snoozeAt}` : '');
  const word = s === 'snoozed' && snoozeAt ? `snoozed until ${snoozeAt}` : s === 'upcoming' ? (isT ? 'next up' : 'later today') : TAGS[s][2];
  const act = d.st === 'taken' || d.st === 'skipped' ? 'Tap to reseal' : s === 'hold' ? 'Tap for details' : 'Tap to pop';
  const label = `${d.time} ${d.med.name}${base ? ' ' + base : ''}, ${word}. ${act}`;
  const r = Math.floor(i / L.cols), rows = Math.ceil((M.N + L.blanks) / L.cols), c = i % L.cols;
  const perf = `border-right:${c === L.cols - 1 ? '0' : '1.5px dashed var(--perf)'};border-bottom:${r === rows - 1 ? '0' : '1.5px dashed var(--perf)'}`;
  const taken = d.st === 'taken';
  const cls = ['cell', isT && !taken ? 'is-next' : '', ['missed', 'before', 'skipped'].includes(d.st) ? 'is-dim' : '',
    taken && T.popTail === d.key ? 'pop-tail' : '', !taken && T.resealed === d.key ? 'just-resealed' : ''].filter(Boolean).join(' ');
  const bub = taken ? holeSvg() + jumpSvg(d.med.color, d.med.form) : domeSvg(d.med.color, d.med.form) + (d.st === 'skipped' ? '<span class="tape" aria-hidden="true"></span>' : '');
  return `<button class="${cls}" style="${perf}" data-act="cell" data-key="${E(d.key)}" data-fid="cell-${E(d.key)}" aria-label="${E(label)}">
    <span class="bub">${bub}</span><span class="cell__time">${d.time}</span><span class="cell__name">${E(d.med.name)}</span>${line ? `<span class="cell__dose">${E(line)}</span>` : ''}
    ${tg ? `<span class="tag ${tg[1]}${taken && T.popTail === d.key ? ' stamp' : ''}">${tg[0]}</span>` : ''}</button>`;
}
function blankHtml(k, M, L) {
  const rows = Math.ceil((M.N + L.blanks) / L.cols), i = M.N + k, r = Math.floor(i / L.cols), c = i % L.cols;
  return `<div class="cell cell--blank" aria-hidden="true" style="border-right:${c === L.cols - 1 ? '0' : '1.5px dashed var(--perf)'};border-bottom:${r === rows - 1 ? '0' : '1.5px dashed var(--perf)'}">POP<br>SHEET</div>`;
}

function sheetHtml(M, shine) {
  const day = DAY_UP(M.now);
  if (!M.N) {
    const meds = core.S.meds.length, nx = meds ? core.nextDose(M.now) : null;
    const big = meds ? 'Day off.' : 'Nothing to pop yet.';
    const txt = !meds ? 'Add a med and each dose lines up here as a bubble, ready to press.'
      : nx ? `No bubbles on today's sheet. Your next one is ${nx.d.med.name}, ${cap(dayWord(nx.d.due, M.now))} at ${nx.d.time}.`
      : M.prn.length ? "No bubbles on today's sheet. Your as-needed meds sit in Loose ones, below." : "No bubbles on today's sheet. Napping meds stay quiet.";
    return `<section class="sheet${shine ? ' shine' : ''}" aria-label="Today's blister sheet"><div class="sheet__head"><span>${day} · 0 BUBBLES</span></div>
      <div class="ghost"><svg width="240" height="70" viewBox="0 0 240 70" aria-hidden="true"><g fill="rgba(255,255,255,.4)" stroke="#5E6780" stroke-width="2" stroke-dasharray="5 5"><ellipse cx="40" cy="35" rx="34" ry="25"/><ellipse cx="120" cy="35" rx="34" ry="25"/><ellipse cx="200" cy="35" rx="34" ry="25"/></g></svg>
        <p class="ghost__big">${big}</p><p class="ghost__txt">${E(txt)}</p>${meds ? '' : '<a class="btn btn--navy sq" href="#/add" data-fid="first">Add your first med</a>'}</div></section>`;
  }
  const L = layoutOf(M.N), v = M.C ? M.taken.length / M.C : 0;
  return `<section class="sheet ${L.size}${shine ? ' shine' : ''}" aria-label="Today's blister sheet">
    <div class="sheet__head"><span>${day} · ${plural(M.N, 'BUBBLE', 'BUBBLES')}</span><span>${M.allDone ? 'ALL POPPED' : 'PRESS TO POP'}</span></div>
    <div class="grid" style="--cols:${L.cols};--row:${L.row}px">${M.doses.map((d, i) => cellHtml(d, M, i, L)).join('')}${Array.from({ length: L.blanks }, (_, k) => blankHtml(k, M, L)).join('')}</div>
    <div class="sheet__foot"><div class="prog" role="progressbar" aria-label="Doses popped today" aria-valuemin="0" aria-valuemax="${M.C}" aria-valuenow="${M.taken.length}" aria-valuetext="${M.taken.length} of ${M.C} popped"><div class="prog__fill" data-prog style="--v:${Math.round(v * 1e4) / 1e4}"></div></div>
      <span class="sheet__count" aria-hidden="true">${M.taken.length} of ${M.C} popped</span></div>
  </section>`;
}

// ---------- Loose ones (as-needed meds) ----------
const PN = { open: new Set(), all: new Set(), fresh: null, prevPopped: new Map(), prevV: new Map() };
function looseMedHtml(p, i, intro) {
  const m = p.m, id = E(m.id), fr = !intro && PN.fresh === m.id;
  const hid = `lo-${i}`, mid = `${hid}-m`, sid = `${hid}-s`, lid = `${hid}-log`;
  const ms = p.max ? meterState(p.used, p.max, m.amount) : null;
  let lbl, meter = '';
  if (ms) {
    lbl = `<b${fr ? ' class="numpop"' : ''}>${num(p.used)}</b> of ${E(amt(p.max, m.unit))} in the last 24 h${ms.over ? '. Over your max.' : ms.near ? '. Nearly there.' : ''}`;
    const vt = `${num(p.used)} of ${num(p.max)} ${unitLong(m.unit)} in the last 24 hours${ms.over ? ', over your max' : ''}`;
    const aria = `role="meter" aria-labelledby="${mid}" aria-valuemin="0" aria-valuemax="${num(p.max)}" aria-valuenow="${num(Math.min(p.used, p.max))}" aria-valuetext="${E(vt)}"`;
    // the strip only when the next dose would fit exactly into whole bubbles
    const fits = ms.slots && (ms.over || ms.full || p.c.ok || !hasMax(p.c));
    if (fits) {
      const popped = Math.min(ms.slots, Math.floor(p.used / m.amount + 1e-6)), was = PN.prevPopped.get(m.id) ?? popped;
      const overN = ms.over ? Math.max(1, Math.round((p.used - p.max) / m.amount)) : 0;
      meter = `<div class="lo__meter"><div class="strip" ${aria} style="--slots:${ms.slots}">${Array.from({ length: ms.slots }, (_, k) =>
        `<span class="sb${k < popped ? ' is-popped' : ''}${k < popped && k >= was && !intro ? ' is-new' : ''}"></span>`).join('')}</div>${overN ? `<span class="over-chip">+${overN} over</span>` : ''}</div>`;
      PN.prevPopped.set(m.id, popped);
    } else {
      if (!ms.over && !ms.full && !ms.near && !p.c.ok && hasMax(p.c)) lbl += '. Nearly there.';
      meter = `<div class="lo__meter"><div class="bmeter" ${aria} data-meter="${id}" style="--v:${ms.v}"><span class="bmeter__fill"></span></div></div>`;
    }
  } else lbl = `<b${fr ? ' class="numpop"' : ''}>${p.list.length}</b> in the last 24 h`;
  const st = p.st, go = !st || st.k === 'go';
  const open = p.list.length > 0 && PN.open.has(m.id), all = PN.all.has(m.id);
  const rows = (all ? p.list : p.list.slice(0, 3)).map((x, j) => {
    const lab = (isToday(x.t) ? '' : 'Yest. ') + core.hm(new Date(x.t));
    return `<li class="log-row${fr && j === 0 ? ' print' : ''}"><span class="log-row__t">${lab}</span><span class="log-row__a">${x.a ? E(amt(x.a, m.unit)) : ''}</span>
      <button type="button" class="chip sq" data-act="prnundo" data-id="${id}" data-t="${x.t}"${x.key ? ` data-key="${E(x.key)}"` : ''} data-fid="undo-${id}-${x.t}" aria-label="${E(`Undo ${m.name} at ${lab}`)}">Undo</button></li>`;
  }).join('');
  const more = !all && p.list.length > 3 ? `<li><button type="button" class="lo__all" data-act="prnall" data-id="${id}" data-fid="prnall-${id}">Show ${p.list.length - 3} earlier</button></li>` : '';
  return `<article class="lo${ms?.cls ? ' ' + ms.cls : ''}" data-prn="${id}" aria-labelledby="${hid}">
    <div class="lo__top"><h3 class="lo__name" id="${hid}">${E(m.name)}</h3>${core.doseText(m) ? `<span class="lo__amt">${E(core.doseText(m))}</span>` : ''}</div>
    <p class="lo__lbl" id="${mid}">${lbl}</p>${meter}
    ${!limited(m) ? `<a class="lo__add" href="#/edit/${encodeURIComponent(m.id)}" data-fid="loadd-${id}">No limits set. Add them from the leaflet.</a>` : ''}
    ${st ? `<p class="status status--${st.k}${fr ? ' stamp' : ''}" id="${sid}">${E(st.text)}</p>` : ''}
    <button type="button" class="btn ${go ? 'btn--pop' : 'btn--ghost'} btn--block sq lo__take" data-act="prn" data-id="${id}" data-fid="prn-${id}"${st ? ` aria-describedby="${sid}"` : ''}>I took one</button>
    ${p.list.length ? `<button type="button" class="lo__more" aria-expanded="${open}" aria-controls="${lid}" data-act="prnlog" data-id="${id}" data-fid="prnlog-${id}">${p.list.length} in the last 24 h${I.down}</button>
    <ul class="lo__log" id="${lid}"${open ? '' : ' hidden'}>${rows}${more}</ul>` : ''}
  </article>`;
}
function looseHtml(M, intro) {
  if (!M.prn.length) return '';
  return `<section class="loose" aria-labelledby="lo-h"><div class="loose__head eyebrow"><span id="lo-h">LOOSE ONES</span><span>AS NEEDED</span></div>
    ${M.prn.map((p, i) => looseMedHtml(p, i, intro)).join('')}</section>`;
}

function todayHtml(M, intro) {
  const date = M.now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
  return `<div class="app">
    <header class="hd${intro ? ' enter' : ''}"><div><p class="eyebrow">${E(date)}</p><h1 class="title">Pop sheet</h1></div>
      <button class="bell sq" data-act="bell" data-fid="bell" aria-label="Preview the alarm">${I.bell}</button></header>
    ${heroHtml(M)}
    <div class="today-scroll${intro ? ' enter' : ''}" data-scroll>
      ${sheetHtml(M, intro && T.shine)}
      ${looseHtml(M, intro)}
      <p class="fine" style="margin:0">Your sheet lives on this phone only. No cloud, no account.</p>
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
      say(`All ${plural(M.C, 'dose')} popped. Sheet cleared!`);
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
  const anywayToast = () => toast(`Logged at ${core.hm(new Date())}, over your limit.`);

  // M5-M7: squash, tear, pill jump, then commit
  async function take(key, opener) {
    if (!root() || T.busy || WHOA.open) return;
    const d0 = M.doses.find(x => x.key === key); if (!d0) return;
    const g = await gate(d0.med, opener, key); if (!g) return;
    const d = d0, label = `${d.med.name} ${d.time}`;
    const done = () => {
      say(`${label} popped.`);
      core.answer(key, 'taken');
      if (g === 'anyway') anywayToast(); else toast(`Popped: ${label}.`, () => reseal(key, label));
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
    say(`Resealed. ${label} is back on the sheet.`);
  }

  async function takePrn(id, btn) {
    if (T.busy || WHOA.open) return;
    const m = core.medById(id); if (!m) return;
    const g = await gate(m, btn); if (!g) return;
    PN.fresh = id; PN.open.add(id);
    core.takeExtra(id);   // saves, main.js re-renders Today
    const c = core.checkTake(id), t = core.hm(new Date());
    const n = core.intakes(id).filter(x => Date.now() - x.t < 864e5).length;
    const tally = m.amount && m.maxDay ? `${num(c.used)} of ${amt(m.maxDay, m.unit)}` : plural(n, 'dose');
    if (g === 'anyway') anywayToast();
    else toast(`${m.name} logged at ${t}. ${tally} in the last 24 h.`);
    say(`${m.name} logged at ${t}. ${m.amount && m.maxDay ? `${num(c.used)} of ${num(m.maxDay)} ${unitLong(m.unit)}` : plural(n, 'dose')} in the last 24 hours.`);
  }
  function undoPrn(t) {
    if (T.busy) return;
    const li = t.closest('li'), id = t.dataset.id, ts = Number(t.dataset.t), key = t.dataset.key;
    const lab = li?.querySelector('.log-row__t')?.textContent || core.hm(new Date(ts));
    const done = () => {
      T.busy = false;
      PN.prevPopped.delete(id);
      if (key) core.undo(key); else core.undoExtra(id, ts);
      toast(`Undone. ${lab} is off the tally.`);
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
    if (act === 'bell') { replay(t.querySelector('svg'), 'ding'); core.testAlarm(); }
    else if (act === 'pop') {
      if (M.target) take(M.target.key, t);
      else replay(t, 'nope');
    } else if (act === 'cell') {
      const d = M.doses.find(x => x.key === t.dataset.key); if (!d || T.busy) return;
      if (d.st === 'taken' || d.st === 'skipped') {
        const label = `${d.med.name} ${d.time}`;
        reseal(d.key, label);
        toast(`Resealed. ${label} is back on the sheet.`);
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
        c.textContent = [note, `in ${core.until(M.target.due - M.now)}`].filter(Boolean).join(' · ');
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
const REMIND_HELP = { alarm: 'The full pop: sound, buzz and a big screen.', notify: 'A polite tap on the shoulder, your usual notification sound.', silent: 'Just a quiet notification. No sound, no buzz.' };
const END_HELP = on => on ? 'After the last day its bubbles stop printing and it moves to Finished.' : 'Keeps printing until you nap or remove it.';

function newForm(med) {
  if (med) {
    const F = { ...JSON.parse(JSON.stringify(med)), endOn: !!med.end, sound: core.S.settings.sound };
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
    every: { n: 4, unit: 'h' }, from: '08:00', until: '22:00', days: [0, 1, 2, 3, 4, 5, 6], end: '', endOn: false, remind: 'alarm', ringUntil: true, sound: core.S.settings.sound };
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
    end: F.endOn ? F.end : '', remind: F.remind, ringUntil: F.ringUntil,
    apart: F.apart.map(r => ({ ...r }))
  };
}
function limSum(F) {
  const d = formData(F);
  return limText({ maxDay: d.maxDay, unit: d.unit, minGap: d.minGap }) || 'None set';
}
const intervalTimes = F => toMin(F.until) > toMin(F.from) ? core.timesOf({ mode: 'every', every: F.every, from: F.from, until: F.until }) : [];
const planTimes = F => F.mode === 'times' ? [...F.times].sort() : F.mode === 'every' ? intervalTimes(F) : [];
function summaryText(F) {
  const sl = intervalTimes(F);
  if (!sl.length) return 'Until has to be later than From.';
  return `${plural(sl.length, 'bubble')} a day: ${sl.length > 6 ? sl.slice(0, 4).join(', ') + ' ... ' + sl[sl.length - 1] : sl.join(', ')}`;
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
  if (oneOver) lines.push(`One dose is <b>${nb(E(amt(mx.amount, u)))}</b>, more than your <b>${nb(E(amt(mx.max, u)))}</b> max. Check the amount or the max.`);
  else if (mx) lines.push(`${mx.count} doses &times; ${E(amt(mx.amount, u))} = <b>${nb(E(amt(mx.total, u)))}</b>, over your <b>${nb(E(amt(mx.max, u)))}</b> max.`);
  const gaps = probs.some(p => p.type === 'gap') ? shortGaps(planTimes(F), data.minGap) : [];
  const shownGaps = gaps.slice(0, 3 - lines.length);
  shownGaps.forEach(g => lines.push(g.wrap
    ? `<b>${g.a}</b> tonight and <b>${g.b}</b> tomorrow are only <b>${nb(durText(g.apart))}</b> apart. Your gap is <b>${nb(core.gapText(data.minGap))}</b>.`
    : `<b>${g.a}</b> and <b>${g.b}</b> are only <b>${nb(durText(g.apart))}</b> apart. Your gap is <b>${nb(core.gapText(data.minGap))}</b>.`));
  const rest = gaps.length - shownGaps.length;
  if (rest) lines.push(`+${rest} more ${rest === 1 ? 'gap' : 'gaps'} too short`);
  probs.filter(p => p.type === 'apart').forEach(p => lines.push(p.apart
    ? `<b>${p.a}</b> is only <b>${nb(durText(p.apart))}</b> from ${E(p.other)} at <b>${p.b}</b>. Keep them <b>${nb(core.gapText(p.gap))}</b> apart.`
    : `<b>${p.a}</b> is at the same time as ${E(p.other)}. Keep them <b>${nb(core.gapText(p.gap))}</b> apart.`));
  let sug = null;
  if (!oneOver) {
    const s = F.mode === 'every' && toMin(F.until) > toMin(F.from) ? core.suggestTimes(data, F.from, F.until) : core.suggestTimes(data);
    if (s.length && !core.planCheck({ ...data, mode: 'times', times: s }).length) sug = s;
  }
  return { lines, sug };
}
const chipsHtml = (times, fresh, stagger) => times.map((t, i) => `<button type="button" class="chip sq${t === fresh || stagger ? ' is-new' : ''}" data-act="rmtime" data-t="${t}" data-fid="time-${t}" aria-label="Remove ${t}"${stagger ? ` style="animation-delay:${i * 60}ms"` : ''}>${t}${I.xPop}</button>`).join('');
const previewTile = F => `<svg class="ptile" data-ptile viewBox="0 0 84 62" aria-hidden="true"><rect x="0" y="0" width="84" height="62" rx="14" fill="#C3C9D2"/><ellipse cx="42" cy="31" rx="36" ry="25" fill="rgba(255,255,255,.6)" stroke="#8E96A6" stroke-width="1.5"/>${pillPaths(F.color, F.form)}<ellipse cx="30" cy="18" rx="10" ry="4" fill="#fff" opacity=".85"/></svg>`;

function limsHtml(F) {
  return `<section class="lims" data-lims>
    <button type="button" class="lims__hd sq" aria-expanded="${F.limsOpen}" aria-controls="lims-body" data-act="lims" data-fid="lims">${I.shield}
      <span class="lims__t">Safety limits<small data-limsum>None set</small><small data-limsum2 hidden>As-needed meds are where limits earn their keep.</small></span>
      <svg class="lims__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    </button>
    <div class="lims__body" id="lims-body"${F.limsOpen ? '' : ' hidden'}>
      <p class="help">Copy these from the leaflet or from your doctor. Pillbell never suggests a number.</p>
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
    </div>
  </section>`;
}

// ---------- Keep apart from (rules work both ways; core mirrors them) ----------
const AP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="8.5" width="7.5" height="7" rx="3.5"/><rect x="15" y="8.5" width="7.5" height="7" rx="3.5"/><path d="M11 12h2" stroke-dasharray="1 1.6" stroke-linecap="round"/></svg>';
const apName = r => core.medById(r.id)?.name || 'another med';
const apSum = F => F.apart.length ? F.apart.map(r => apartWord({ gap: r.gap, name: apName(r) })).join(', ') : 'None set';
function apInnerHtml(F, id) {
  const others = core.S.meds.filter(m => m.id !== id);
  const free = others.filter(m => !F.apart.some(r => r.id === m.id));
  const rules = F.apart.length ? `<ul class="ap__rules" aria-label="Kept apart">${F.apart.map(r => {
    const o = core.medById(r.id), nm = apName(r);
    return `<li class="ap__rule${FORM.apFresh === r.id ? ' is-new' : ''}"><span class="ap__dot" style="background:${E(o?.color || '#C9D0E3')}" aria-hidden="true"></span>
      <span class="ap__txt"><b>${E(nm)}</b><span aria-hidden="true"> · </span><span class="sr-only">, </span>${E(core.gapText(r.gap))}</span>
      <button type="button" class="ap__rm sq" data-act="aprm" data-id="${E(r.id)}" data-fid="aprm-${E(r.id)}" aria-label="${E(`Stop keeping ${nm} apart`)}">${I.xPop}</button></li>`;
  }).join('')}</ul>` : '';
  let add;
  if (!others.length) add = `<p class="slip">Add the other medication first, then come back.</p>`;
  else if (!free.length) add = `<p class="help">Every other med already has a gap here.</p>`;
  else {
    if (F.apPick.id && !free.some(m => m.id === F.apPick.id)) F.apPick.id = '';
    add = `<div class="ap__add">
      <label class="label" for="ap-med">Medication</label>
      <span class="select"><select id="ap-med" class="input" data-fid="ap-med" aria-describedby="e-ap"><option value="">Pick one</option>${free.map(m =>
        `<option value="${E(m.id)}"${F.apPick.id === m.id ? ' selected' : ''}>${E(m.name)}${m.paused ? ' (napping)' : ''}</option>`).join('')}</select></span>
      <fieldset class="lims__gap"><legend class="label">Keep them apart by</legend>
        <div class="chips gapchips">${core.APART_GAPS.map(g => `<label class="chip"><input class="sr-only" type="radio" name="apgap" value="${g}" data-fid="apgap-${g}"${F.apPick.gap === g ? ' checked' : ''}>${core.gapText(g)}</label>`).join('')}</div></fieldset>
      <button type="button" class="btn btn--sm btn--pop sq ap__go" data-act="apadd" data-fid="apadd">Keep them apart</button>
      <p class="err" id="e-ap" hidden>Pick a medication and a gap first.</p></div>`;
  }
  return rules + add;
}
function apartHtml(F, id) {
  return `<section class="lims ap" data-ap>
    <button type="button" class="lims__hd sq" aria-expanded="${F.apOpen}" aria-controls="ap-body" data-act="aptoggle" data-fid="aptoggle">${AP_ICON}
      <span class="lims__t">Keep apart from<small data-apsum>${E(apSum(F))}</small></span>
      <svg class="lims__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    </button>
    <div class="lims__body" id="ap-body"${F.apOpen ? '' : ' hidden'}>
      <p class="help">Some pairs need space, like a probiotic and an antibiotic. Copy the gap from the leaflet or your doctor. It works both ways.</p>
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
    el.innerHTML = `<div class="app sheetpg${re ? '' : ' enter'}"><header class="fhd"><a class="iconbtn sq" href="#/meds" aria-label="Close">${I.x}</a><div><p class="eyebrow">EDIT STRIP</p><h1 class="title">Edit med</h1></div></header>
      <div class="pg fpg"><p class="sub" style="margin-top:12px">That med isn't on your sheet any more.</p><p style="margin-top:16px"><a class="btn btn--pop" href="#/meds">Back to My meds</a></p></div></div>`;
    return;
  }
  const soundIds = Object.keys(core.SOUNDS);
  const perm = core.notifPermission();
  const today = core.ymd(new Date());
  const prn = F.mode === 'asneeded';
  const saveLabel = () => id ? 'Save changes' : 'Add to my sheet';
  el.innerHTML = `<div class="app sheetpg${re ? '' : ' enter'}">
  <header class="fhd"><a class="iconbtn sq" href="${FORM.returnTo}" aria-label="Close without saving" data-fid="close">${I.x}</a>
    <div><p class="eyebrow">${id ? 'EDIT STRIP' : 'PRINT A NEW STRIP'}</p><h1 class="title">${id ? 'Edit med' : 'Add a med'}</h1></div></header>
  <form class="pg fpg" id="medform" novalidate data-scroll>
    <div class="frow1">${previewTile(F)}
      <div class="grow"><label class="label" for="f-name">Name</label>
        <input id="f-name" class="input" name="name" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="e.g. Amoxicillin" value="${E(F.name)}" data-fid="f-name" aria-describedby="e-name"></div></div>
    <p class="err" id="e-name" hidden>Give it a name first. Even a nickname works.</p>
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
    ${F.legacy ? `<p class="warn">Your old dose said "${E(F.legacy)}". Put it into Amount and Unit, or keep it in the Note.</p>` : ''}
    <label class="label" for="f-note">Note</label>
    <input id="f-note" class="input" name="note" maxlength="120" autocomplete="off" placeholder="With food" value="${E(F.note)}" data-fid="f-note">
    <span class="label">Form</span>
    ${segHtml('form', 'Form', core.FORMS.map(f => [f, f]), F.form)}
    <span class="label">Pill colour</span>
    <div class="colours" role="group" aria-label="Pill colour">${core.COLORS.map(c => `<button type="button" class="colour sq" data-act="colour" data-c="${c}" data-fid="col-${c}" aria-label="${COLOUR_NAMES[c] || c}" aria-pressed="${c === F.color}"><span style="background:${c}"></span></button>`).join('')}</div>
    <span class="label">Reminders</span>
    ${segHtml('mode', 'Reminder mode', [['times', 'Set times'], ['every', 'Every X'], ['asneeded', 'As needed']], F.mode)}
    <div data-wrap="times"${F.mode === 'times' ? '' : ' hidden'}>
      <div class="chips" data-chips>${chipsHtml(F.times)}<span class="addtime"><button type="button" class="chip is-on sq" data-act="addtime" data-fid="addtime">+ Add time</button><input type="time" class="addtime__in" tabindex="-1" aria-hidden="true" data-addtime></span></div>
      <div class="addrow" data-addrow hidden><label class="sr-only" for="f-addtime">New time</label><input id="f-addtime" type="time" class="input" value="12:00"><button type="button" class="btn btn--sm btn--pop" data-act="addconfirm">Add</button></div>
      <p class="err" id="e-times" hidden>Add at least one time, or pick As needed.</p>
    </div>
    <div data-wrap="every"${F.mode === 'every' ? '' : ' hidden'}>
      <div class="stepper"><span class="stepper__lbl">Every</span>
        <button type="button" class="rb sq" data-act="dec" aria-label="Less often" data-fid="dec">-</button>
        <span class="stepper__v" aria-live="polite" data-ev>${F.every.n}</span>
        <button type="button" class="rb sq" data-act="inc" aria-label="More often" data-fid="inc">+</button>
        <button type="button" class="chip sq" data-act="unit" data-fid="unit" data-unit aria-label="Switch unit, now ${F.every.unit === 'h' ? 'hours' : 'minutes'}">${F.every.unit === 'h' ? (F.every.n === 1 ? 'hour' : 'hours') : 'min'}</button></div>
      <div class="two"><div><label class="label" for="f-from">From</label><input id="f-from" class="input" type="time" value="${F.from}" data-fid="f-from"></div>
        <div><label class="label" for="f-until">Until</label><input id="f-until" class="input" type="time" value="${F.until}" data-fid="f-until"></div></div>
      <p class="slip" aria-live="polite" data-summary>${E(summaryText(F))}</p>
    </div>
    <div data-wrap="prn"${prn ? '' : ' hidden'}>
      <p class="slip">No alarms, no sheet. It sits in Loose ones on Today, next to an "I took one" button.</p>
    </div>
    <div data-chkbox role="status" aria-live="polite"></div>
    ${limsHtml(F)}
    ${apartHtml(F, id)}
    <div data-wrap="days"${prn ? ' hidden' : ''}>
      <span class="label">Repeat on</span>
      <div class="days" role="group" aria-label="Repeat days" data-days>${DAY_ORDER.map(d => `<button type="button" class="day sq" data-act="day" data-d="${d}" data-fid="day-${d}" aria-label="${DAY_FULL[d]}" aria-pressed="${F.days.includes(d)}">${DAY_FULL[d][0]}</button>`).join('')}</div>
      <p class="err" id="e-days" hidden>Pick at least one day.</p>
    </div>
    <span class="label">Course ends</span>
    ${segHtml('ends', 'Course ends', [['ongoing', 'Ongoing'], ['date', 'On a date']], F.endOn ? 'date' : 'ongoing')}
    <div data-wrap="end"${F.endOn ? '' : ' hidden'}><label class="label" for="f-end">Last day</label><input id="f-end" class="input" type="date" min="${today}" value="${E(F.end)}" data-fid="f-end"><p class="err" id="e-end" hidden>Pick the last day.</p></div>
    <p class="help" data-endhelp>${END_HELP(F.endOn)}</p>
    <div data-wrap="remind"${prn ? ' hidden' : ''}>
      <span class="label">How to remind</span>
      ${segHtml('remind', 'How to remind', [['alarm', 'Alarm'], ['notify', 'Notification'], ['silent', 'Silent']], F.remind)}
      <p class="help" data-remindhelp>${REMIND_HELP[F.remind]}</p>
      ${perm !== 'granted' ? `<p class="warn">Notifications are off, so Pillbell can only remind you while it's open. <a href="#/settings">Turn them on in Settings</a>.</p>` : ''}
      <div class="acard" data-wrap="alarm"${F.remind === 'alarm' ? '' : ' hidden'}>
        <div class="acard__row"><span class="acard__lbl">Sound<small>Shared by every alarm</small></span>
          <button type="button" class="chip is-on sq" data-act="sound" data-fid="sound" aria-label="Alarm sound: ${E(core.SOUNDS[F.sound]?.name || '')}. Tap to change and hear it"><span data-soundname>${E(core.SOUNDS[F.sound]?.name || core.SOUNDS[soundIds[0]].name)}</span></button></div>
        <div class="acard__row"><span class="acard__lbl">Ring until I respond<small>${F.ringUntil ? 'Keeps ringing for 5 minutes' : 'Gives up after 1 minute'}</small></span>
          <button type="button" class="switch" role="switch" data-act="ring" data-fid="ring" aria-checked="${F.ringUntil}" aria-label="Ring until I respond"><span></span></button></div>
      </div>
    </div>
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
    const u = $('[data-unit]'); u.textContent = F.every.unit === 'h' ? (F.every.n === 1 ? 'hour' : 'hours') : 'min';
    u.setAttribute('aria-label', `Switch unit, now ${F.every.unit === 'h' ? 'hours' : 'minutes'}`);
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
    btn.textContent = failing ? 'Save anyway' : saveLabel();
  };
  const refreshChk = () => {
    const box = $('[data-chkbox]'), model = chkModel(F);
    failing = !!model;
    let html = '';
    if (FORM.chkOk && !model) {
      html = `<div class="chk chk--ok" data-chk><span class="tag tag--ok stamp">SORTED</span><p class="chk__t">${E(FORM.chkOk)}</p>
        <button type="button" class="chip sq" data-act="unfix" data-fid="unfix">Put my times back</button></div>`;
    } else if (model) {
      FORM.chkOk = null;
      html = `<div class="chk" data-chk><p class="eyebrow">Schedule check</p><p class="chk__t">These times break your limits.</p>
        <ul class="chk__facts">${model.lines.map(l => `<li>${l}</li>`).join('')}</ul>
        ${model.sug ? `<div class="chk__fix"><button type="button" class="btn sq" data-act="fixit" data-fid="fixit" aria-describedby="chk-sug">Fix it for me</button>
          <span class="chk__sug" id="chk-sug">Makes it ${model.sug.join(', ')}</span></div>` : ''}</div>`;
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
    if (F.times.includes(t)) { session = null; renderChips(); toast(`${t} is already on the list`); return; }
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
      if (name === 'remind') { F.remind = v; $('[data-remindhelp]').textContent = REMIND_HELP[v]; show('[data-wrap="alarm"]', v === 'alarm'); }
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
      say(`Keeping ${nm} ${core.gapText(F.apart[F.apart.length - 1].gap)} apart.`);
    } else if (act === 'aprm') {
      const rid = t.dataset.id, i = F.apart.findIndex(r => r.id === rid); if (i < 0) return;
      const nm = apName(F.apart[i]);
      const done = () => {
        F.apart = F.apart.filter(r => r.id !== rid);
        const next = F.apart[Math.min(i, F.apart.length - 1)];
        refreshAp(next ? `[data-act="aprm"][data-id="${CSS.escape(next.id)}"]` : '#ap-med'); edited();
        say(`${nm} is off the keep-apart list.`);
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
      t.setAttribute('aria-label', `Alarm sound: ${core.SOUNDS[F.sound].name}. Tap to change and hear it`);
      if (!core.ringing.length) core.startSound(3, F.sound);
    } else if (act === 'ring') {
      F.ringUntil = !F.ringUntil; t.setAttribute('aria-checked', String(F.ringUntil));
      t.previousElementSibling.querySelector('small').textContent = F.ringUntil ? 'Keeps ringing for 5 minutes' : 'Gives up after 1 minute';
    } else if (act === 'askdel') { FORM.confirmDel = true; $('[data-del]').innerHTML = delHtml(F); $('[data-act="keep"]').focus(); }
    else if (act === 'keep') { FORM.confirmDel = false; $('[data-del]').innerHTML = delHtml(F); $('[data-act="askdel"]').focus(); }
    else if (act === 'dodel') {
      const name = med.name; FORM.key = ''; FORM.confirmDel = false;
      core.removeMed(id); toast(`${name} is off your sheet.`); ctx.go('#/meds');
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
    if (!core.ringing.length) core.stopSound();
    if (F.sound !== core.S.settings.sound && core.SOUNDS[F.sound]) core.setSetting('sound', F.sound);
    core.upsertMed(data, id || undefined);
    FORM.key = '';
    toast(stillFailing ? 'Saved. Your limits still say no to these times.' : id ? 'Changes saved.' : `${data.name} is on your sheet.`);
    ctx.go(FORM.returnTo);
  });
  return { destroy() { if (!core.ringing.length) core.stopSound(); } };
}
function delHtml(F) {
  if (!FORM.confirmDel) return `<button type="button" class="btn btn--danger-outline btn--block sq" data-act="askdel" data-fid="askdel">Delete this medication</button>`;
  return `<div class="confirm" role="alert"><p>Delete ${E(F.name || 'this medication')} and all its alarms? Its past doses leave Stats too.</p>
    <div class="btn-row"><button type="button" class="btn btn--cream sq" data-act="keep" data-fid="keep">Keep it</button><button type="button" class="btn btn--danger sq" data-act="dodel" data-fid="dodel">Delete</button></div></div>`;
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
    const tag = m.paused ? ['NAPPING', 'tag--nap'] : m.mode === 'asneeded' ? ['AS NEEDED', 'tag--lemon'] : ['ACTIVE', 'tag--ok'];
    const extra = m.paused ? 'Napping: no bubbles print until you wake it.' : [m.note, m.end ? `Last day ${fmtDate(m.end)}` : ''].filter(Boolean).join(' · ');
    return `<article class="mc${m.paused ? ' is-nap' : ''}${re ? '' : ' rise'}" data-med="${id}" aria-labelledby="med-${id}"${re ? '' : ` style="animation-delay:${Math.min(i, 10) * 60}ms"`}>
      <div class="mc__top"><div class="mtile">${tileSvg(m.color, m.form)}</div>
        <div class="mc__body"><div class="mc__name"><h2 id="med-${id}">${E(m.name)}</h2><span class="tag ${tag[1]}">${tag[0]}</span></div>
          <p class="ln ln--strong">${E([core.doseText(m), m.form].filter(Boolean).join(' · '))}</p>
          <p class="ln">${E(m.mode === 'asneeded' ? 'As needed' : `${core.scheduleText(m)} · ${core.daysText(m.days)}`)}</p>
          ${limited(m) ? `<p class="ln ln--lim">${I.shield}${E(limText(m))}</p>` : ''}
          ${extra ? `<p class="ln">${E(extra)}</p>` : ''}</div></div>
      ${conf ? `<div class="confirm" role="alert"><p>Say goodbye to ${E(m.name)}? Its bubbles stop printing, and its past doses leave Stats.</p>
          <div class="btn-row"><button class="btn btn--cream sq" data-act="keep" data-id="${id}" data-fid="keep-${id}">Keep it</button><button class="btn btn--danger sq" data-act="remove" data-id="${id}" data-fid="rm-${id}">Remove</button></div></div>`
        : `<div class="mc__acts"><a class="chip sq" href="#/edit/${encodeURIComponent(m.id)}" aria-label="Edit ${E(m.name)}" data-fid="edit-${id}">Edit</a>
          <button class="chip sq" data-act="nap" data-id="${id}" data-fid="nap-${id}" aria-label="${m.paused ? 'Wake up' : 'Nap'} ${E(m.name)}">${m.paused ? 'Wake up' : 'Nap'}</button>
          <button class="chip chip--warn push sq" data-act="ask" data-id="${id}" data-fid="ask-${id}" aria-label="Remove ${E(m.name)}">Remove</button></div>`}
    </article>`;
  };
  const finCard = m => {
    const id = E(m.id), conf = MEDS.confirm === m.id;
    return `<div class="fin__wrap" data-med="${id}"><div class="fin">
      <svg width="48" height="36" viewBox="0 0 84 62" aria-hidden="true"><rect width="84" height="62" rx="12" fill="#C3C9D2"/><path d="M14 30L20 16L30 20L38 10L48 17L58 11L63 21L71 24L66 33L70 44L59 45L52 53L42 47L32 52L27 43L15 42Z" fill="#1C2541"/></svg>
      <div style="flex:1;min-width:0"><p class="fin__name">${E(m.name)}</p><p class="ln" style="margin:0!important">${E([core.doseText(m), `Finished ${fmtDate(m.end)}`].filter(Boolean).join(' · '))}</p></div>
      ${conf ? '' : `<button class="chip sq" data-act="ask" data-id="${id}" data-fid="ask-${id}" aria-label="Clear ${E(m.name)} from this list">Clear</button>`}</div>
      ${conf ? `<div class="confirm" role="alert" style="background:var(--navy-2)"><p>Clear ${E(m.name)}? Its past doses leave Stats too.</p><div class="btn-row"><button class="btn btn--cream sq" data-act="keep" data-id="${id}" data-fid="keep-${id}">Keep it</button><button class="btn btn--danger sq" data-act="remove" data-id="${id}" data-fid="rm-${id}">Clear</button></div></div>` : ''}</div>`;
  };
  const summary = !meds.length ? 'NOTHING HERE YET' : `${plural(act.length, 'STRIP', 'STRIPS')}${nap ? ` · ${nap} NAPPING` : ''}`;
  el.innerHTML = `<div class="app">
    <header class="hd hd--plain${re ? '' : ' enter'}"><p class="eyebrow">${summary}</p><h1 class="title">My meds</h1></header>
    <div class="pg${re ? '' : ' enter'}" data-scroll><div class="mlist">
      ${act.length ? act.map(card).join('') : `<div class="emptyst"><svg width="150" height="96" viewBox="0 0 150 96" aria-hidden="true"><rect x="4" y="4" width="142" height="88" rx="18" fill="none" stroke="#8B95B8" stroke-width="2" stroke-dasharray="6 6"/><ellipse cx="45" cy="48" rx="26" ry="20" fill="none" stroke="#8B95B8" stroke-width="2" stroke-dasharray="5 5"/><ellipse cx="105" cy="48" rx="26" ry="20" fill="none" stroke="#8B95B8" stroke-width="2" stroke-dasharray="5 5"/></svg>
        <p class="emptyst__big">No strips yet.</p><p class="emptyst__txt">Every med you add gets its own strip of bubbles.</p></div>`}
      <a class="addcard sq" href="#/add">${I.plus}${act.length ? 'Add a med' : 'Add your first med'}</a>
      ${grad.length ? `<h2 class="eyebrow" style="margin:14px 2px 0">FINISHED STRIPS</h2>${grad.map(finCard).join('')}<p class="ln" style="margin:0 2px!important">They still count in Stats until you clear them.</p>` : ''}
    </div></div>${nav('meds')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, m = core.medById(id); if (!m) return;
    const redraw = focusSel => { ctx.go('#/meds'); if (focusSel) el.querySelector(focusSel)?.focus(); };
    if (t.dataset.act === 'nap') {
      core.setPaused(id, !m.paused);
      toast(m.paused ? `${m.name} is napping. No bubbles print until you wake it.` : `${m.name} is awake and back on the sheet.`);
    } else if (t.dataset.act === 'ask') { MEDS.confirm = id; redraw(`[data-fid="keep-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'keep') { MEDS.confirm = null; redraw(`[data-fid="ask-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'remove') {
      MEDS.confirm = null;
      const cardEl = t.closest('[data-med]');
      const done = () => { core.removeMed(id); toast(`${m.name} is off your sheet.`); };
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
        return { ...r, label: d.toLocaleDateString('en-GB', { weekday: 'narrow' }), full: d.toLocaleDateString('en-GB', { weekday: 'long' }) }; });
    } else {
      span = 21 + sinceMon + 1;
      bars = [3, 2, 1, 0].map(w => {
        const start = core.addDays(monday, -7 * w), isThis = w === 0;
        const days = Array.from({ length: isThis ? sinceMon + 1 : 7 }, (_, i) => core.dayStats(core.addDays(start, i), now));
        const taken = days.reduce((a, r) => a + r.taken, 0), total = days.reduce((a, r) => a + r.total, 0);
        const sched = isThis ? total + (core.dosesFor(now).length - days[days.length - 1].total) : total;
        const label = isThis ? 'This wk' : start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
        return { taken, total, sched, isToday: isThis, future: false, label, full: isThis ? 'This week so far' : `Week of ${label}` };
      });
    }
    const counted = bars.filter(b => !b.future), taken = counted.reduce((a, b) => a + b.taken, 0), total = counted.reduce((a, b) => a + b.total, 0);
    const rate = total ? Math.round(taken / total * 100) : null;
    const st = core.streak(now), best = bestStreak(now);
    const per = core.perMed(span, now);
    const i = wk ? 0 : 1;
    el.innerHTML = `<div class="app">
      <header class="hd hd--plain${anim === 'intro' ? ' enter' : ''}"><p class="eyebrow">HOW THE SHEETS WENT</p><h1 class="title">Stats</h1></header>
      <div class="pg${anim === 'intro' ? ' enter' : ''}" data-scroll>
      <div class="seg" role="group" aria-label="Period" data-seg="period" style="--n:2;--i:${fromI ?? i}"><span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" data-v="wk" data-fid="pwk" aria-pressed="${wk}">This week</button><button type="button" data-v="mo" data-fid="pmo" aria-pressed="${!wk}">Last 4 weeks</button></div>
      <div class="stat-cards">
        <div class="foil${anim ? ' rise' : ''}"><p class="stat-k">POP RATE</p>
          <p class="bignum${anim ? ' numpop' : ''}" data-rate>${rate === null ? '--' : (anim && !rm() ? '0%' : rate + '%')}</p>
          <p class="stat-cap">${total ? `${taken} of ${total} due doses popped` : 'No doses due yet.'}</p></div>
        <div class="card${anim ? ' rise' : ''}" style="animation-delay:60ms"><p class="eyebrow">STREAK</p>
          <p class="bignum${anim ? ' numpop' : ''}">${st}<small> ${st === 1 ? 'day' : 'days'}</small></p>
          <p class="stat-cap stat-cap--mist">Best so far: ${best}</p></div>
      </div>
      <section class="panel${anim ? ' rise grow-in' : ''}" style="animation-delay:120ms" aria-labelledby="bh">
        <h2 id="bh" class="eyebrow">${wk ? 'THIS WEEK, DAY BY DAY' : 'LAST 4 WEEKS'}</h2>
        <div class="bars">${bars.map((b, j) => {
          const future = b.future || (b.isToday && b.total === 0 && b.sched > 0), none = !b.sched && !b.total;
          const v = b.total ? b.taken / b.total : 0, full = b.total && b.taken === b.total;
          const tip = `${b.full}: ${none ? 'no doses' : future ? 'still to come' : `${b.taken} of ${b.total} popped${b.isToday && wk ? ', today so far' : ''}`}`;
          return `<div class="bar" role="img" aria-label="${E(tip)}"><div class="trk${wk ? '' : ' trk--wide'}${future ? ' trk--future' : ''}${none && !future ? ' trk--none' : ''}">${v > 0 ? `<div class="fil ${full ? 'fil--full' : 'fil--part'}" style="--v:${v};animation-delay:${j * 70}ms"></div>` : ''}</div>
            <span class="bar__lbl${b.isToday ? ' is-today' : ''}" aria-hidden="true">${E(b.label)}</span><span class="bar__frac" aria-hidden="true">${none || future ? '-' : `${b.taken}/${b.total}`}</span></div>`;
        }).join('')}</div>
        <div class="legend" aria-hidden="true"><span><i style="background:var(--pop-fill)"></i>All popped</span><span><i style="background:var(--peach)"></i>Some missed</span><span><i style="border-style:dashed;border-color:var(--dash)"></i>Still to come</span></div>
      </section>
      <section class="panel${anim ? ' rise grow-in' : ''}" style="animation-delay:180ms" aria-labelledby="mh"><h2 id="mh" class="eyebrow" style="margin:0!important">BY MED</h2>
        ${per.length ? per.map((p, j) => { const v = p.total ? p.taken / p.total : 0; return `<div class="mrow" role="img" aria-label="${E(`${p.med.name}: ${p.taken} of ${p.total} popped`)}">
          <div class="mrow__top" aria-hidden="true"><b>${E(p.med.name)}</b><span>${p.taken} of ${p.total}</span></div>
          <div class="htr" aria-hidden="true">${v > 0 ? `<div class="hfl ${v < 1 ? 'hfl--part' : 'hfl--full'}" style="--v:${v};animation-delay:${300 + j * 70}ms"></div>` : ''}</div></div>`; }).join('')
          : '<p class="help">Nothing counted yet. Doses show up here once they are due.</p>'}
        ${core.S.meds.some(m => m.mode === 'asneeded') ? `<p class="panel__note">As-needed meds aren't scored. They have no sheet to keep.</p>` : ''}
      </section>
      <p class="fine" style="margin-top:16px">Counted on this phone only. Nobody else sees your score.</p>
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
const SET = { howOpen: false, calOpen: false, confirm: null, file: null, prevDone: null };
function setupState() {
  const perm = core.notifPermission();
  return { perm, notif: perm === 'granted', installed: ctx.standalone() || !!ui.installed, tested: !!ui.tested };
}
function setupHtml() {
  const s = setupState(), flags = [s.notif, s.installed, s.tested], n = flags.filter(Boolean).length;
  const was = SET.prevDone || flags; SET.prevDone = flags;
  let notifBody;
  if (s.perm === 'granted') notifBody = `<p>Done. Your phone and browser still have the final say, so keep Pillbell's notifications allowed.</p>`;
  else if (s.perm === 'default') notifBody = `<p>Pillbell asks, but your phone and browser have the final say. If they say no, alarms only ring while Pillbell is open.</p><div class="btn-row" style="flex-wrap:wrap"><button class="chip is-on sq" data-act="notif" data-fid="notif">Allow reminders</button></div>`;
  else if (s.perm === 'denied') notifBody = `<p>Blocked for now, so alarms only ring while Pillbell is open. To undo it, open this site's settings in your browser (the icon next to the address bar, or your phone's Settings, then Notifications) and allow notifications.</p>`;
  else notifBody = ctx.isIOS && !ctx.standalone()
    ? `<p>On iPhone, notifications only work once Pillbell is on your home screen. Do step 2 first, then open Pillbell from its icon.</p>`
    : `<p>This browser can't show notifications, so alarms only ring while Pillbell is open.</p>`;
  let installBody;
  if (ctx.standalone()) installBody = `<p>Pillbell is on your home screen. Nice.</p>`;
  else {
    const steps = ctx.isIOS
      ? `<li>In Safari, tap the Share button.</li><li>Choose "Add to Home Screen", then Add.</li><li>Open Pillbell from the new icon.</li>`
      : `<li><b>iPhone, Safari:</b> tap Share, then "Add to Home Screen".</li><li><b>Android, Chrome:</b> tap the menu, then "Install app".</li><li>Open Pillbell from the new icon.</li>`;
    installBody = `<p>Alarms are more reliable from an installed app, and on iPhone it's the only way to get notifications.</p>
      <div class="btn-row" style="flex-wrap:wrap">${ctx.canInstall() ? `<button class="chip is-on sq" data-act="install" data-fid="install">Install Pillbell</button>` : ''}
      <button class="chip sq" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}" aria-controls="how-steps">${SET.howOpen ? 'Hide the steps' : s.installed ? 'Show the steps again' : 'Show me how'}</button></div>
      <div id="how-steps"${SET.howOpen ? '' : ' hidden'}><ol class="steps">${steps}</ol>${s.installed ? '' : `<div class="btn-row" style="flex-wrap:wrap"><button class="chip is-on sq" data-act="didit" data-fid="didit">I've done it</button></div>`}</div>`;
  }
  const tag = (on, txt) => on ? `<span class="tag tag--ok stamp">${txt}</span>` : '';
  return `<div class="sethd"><h2 class="eyebrow">GETTING SET UP</h2><span class="sethd__n">${n} of 3</span>
      ${flags.map((d, i) => `<span class="dt${d ? ' is-on' : ''}${d && !was[i] ? ' is-new' : ''}" aria-hidden="true"></span>`).join('')}</div>
    <div class="cd">
      <div class="rw"><div class="rw__body"><h3>1. Allow reminders${tag(s.notif, 'ON')}</h3>${notifBody}</div></div>
      <div class="rw"><div class="rw__body"><h3>2. Put Pillbell on your home screen${tag(s.installed, 'DONE')}</h3>${installBody}</div></div>
      <div class="rw"><div class="rw__body"><h3>3. Test the ding${tag(s.tested, 'HEARD IT')}</h3><p>Turn the volume up first.</p>
        <div class="btn-row" style="flex-wrap:wrap"><button class="chip is-on sq" data-act="ding" data-fid="ding">${I.bellSm}Ding me now</button><button class="chip sq" data-act="fullalarm" data-fid="fullalarm">See the full alarm</button></div></div></div>
    </div>`;
}
async function setupAction(act, t, redraw) {
  if (act === 'notif') {
    const p = await core.askNotify();
    if (p === 'granted') { core.scheduleAhead(); toast('Reminders are on.'); }
    else if (p === 'denied') toast('Notifications are blocked. Alarms ring while Pillbell is open.');
    redraw('notif');
  } else if (act === 'install') { await ctx.install(); redraw(); }
  else if (act === 'how') { SET.howOpen = !SET.howOpen; redraw('how'); }
  else if (act === 'didit') { ui.installed = true; saveUi(); SET.howOpen = false; redraw('how'); }
  else if (act === 'ding') {
    if (!core.ringing.length) core.startSound(3);
    ui.tested = true; saveUi(); redraw('ding');
    replay(document.querySelector('[data-fid="ding"] svg'), 'ding');
  } else if (act === 'fullalarm') { ui.tested = true; saveUi(); core.testAlarm(); }
  else return false;
  return true;
}
const privacyHtml = () => `<div class="privacy">${I.lock}<p>Everything stays on this phone. No account, no cloud, no tracking.</p></div>`;

const pageSettings = page('settings', (el, arg, re) => {
  let alive = true;
  if (!re) { SET.confirm = null; SET.file = null; SET.prevDone = null; }
  function draw(intro, focusFid) {
    if (!alive) return;
    const S = core.S.settings, theme = ctx.THEMES.find(t => t.id === S.theme) || ctx.THEMES[0];
    const sw = theme.swatch || [];
    const conf = SET.confirm;
    const sc = [...el.querySelectorAll('[data-scroll]')].map(s => s.scrollTop);
    el.innerHTML = `<div class="app">
      <header class="hd hd--plain${intro ? ' enter' : ''}"><p class="eyebrow">MAKE IT YOURS</p><h1 class="title">Settings</h1></header>
      <div class="pg${intro ? ' enter' : ''}" data-scroll style="padding-top:0">
      ${setupHtml()}
      <h2 class="eyebrow sec" id="snd-h">ALARM SOUND</h2>
      <div class="radios" role="radiogroup" aria-labelledby="snd-h">${Object.entries(core.SOUNDS).map(([id, s]) => `<button class="chip sq" role="radio" data-act="sound" data-v="${id}" data-fid="snd-${id}" aria-checked="${S.sound === id}" tabindex="${S.sound === id ? 0 : -1}">${E(s.name)}</button>`).join('')}</div>
      <p class="help">Tap one to hear it.</p>
      <h2 class="eyebrow sec" id="snz-h">SNOOZE LENGTH</h2>
      <div class="radios radios--fill" role="radiogroup" aria-labelledby="snz-h">${[5, 10, 15, 30].map(n => `<button class="chip sq" role="radio" data-act="snooze" data-v="${n}" data-fid="snz-${n}" aria-checked="${S.snooze === n}" tabindex="${S.snooze === n ? 0 : -1}">${n} min</button>`).join('')}</div>
      <p class="help">How long "more minutes" waits before ringing again.</p>
      <h2 class="eyebrow sec">BACKUP ALARM</h2>
      <div class="cd"><div class="rw"><div class="rw__body"><h3>Add all doses to your calendar</h3><p>A second alarm from your calendar app. It rings even when the phone is locked, where Pillbell's own alarm may stay quiet.</p></div>
        <button class="chip sq" data-act="ics" data-fid="ics">Get .ics</button></div>
        <div class="rw cal"><div class="rw__body"><button class="cal__hd sq" data-act="cal" data-fid="cal" aria-expanded="${SET.calOpen}" aria-controls="cal-help"><span>Keep it in its own calendar</span>${I.down}</button>
          <div class="cal__body" id="cal-help"${SET.calOpen ? '' : ' hidden'}>
            <p>Every event is labelled Pillbell, so one search finds them all.</p>
            <ol class="steps">
              <li><b>iPhone:</b> In Calendar, tap Calendars, Add Calendar, name it Pillbell. Open the file, tap Add All and choose Pillbell. To remove everything, delete that calendar.</li>
              <li><b>Android:</b> On calendar.google.com: Settings, Add calendar, Create new calendar named Pillbell. Then Import &amp; export, pick the file and choose Pillbell. Set that calendar's default notification to 0 minutes so each dose alerts you. To remove everything, delete that calendar.</li>
            </ol>
            <p>Changed your meds? Delete the Pillbell calendar and import the new file.</p>
          </div></div></div></div>
      <h2 class="eyebrow sec">YOUR DATA</h2>
      <div class="cd">
        <div class="rw rw--wrap"><div class="rw__body" style="flex-basis:100%"><h3>Backup</h3><p>A small file with your meds and history. Restoring replaces what's here, after a check.</p>
          ${conf === 'import' && SET.file ? `<div class="confirm" role="alert"><p>Replace ${plural(core.S.meds.length, 'med')} and all history on this phone with "${E(SET.file.name)}"? This can't be undone.</p>
            <div class="btn-row"><button class="btn btn--cream sq" data-act="cancel" data-fid="keepmine">Keep mine</button><button class="btn btn--danger sq" data-act="doimport" data-fid="doimport">Replace</button></div></div>`
            : `<div class="btn-row" style="flex-wrap:wrap"><button class="chip sq" data-act="export" data-fid="export">Save a backup</button><button class="chip sq" data-act="import" data-fid="import">Restore a backup</button></div>`}
          <input type="file" accept="application/json,.json" data-file hidden></div></div>
        <div class="rw" style="display:block">${conf === 'wipe' ? `<div class="confirm" role="alert" style="margin:0;padding:0;background:none"><p>Erase every med, dose and setting? This can't be undone. Save a backup first if you might want them back.</p>
            <div class="btn-row"><button class="btn btn--cream sq" data-act="cancel" data-fid="keepall">Keep it all</button><button class="btn btn--danger sq" data-act="dowipe" data-fid="dowipe">Erase</button></div></div>`
          : `<button class="chip chip--warn sq" style="width:100%" data-act="wipe" data-fid="wipe">Erase everything</button>`}</div>
      </div>
      <h2 class="eyebrow sec">LOOK</h2>
      <a class="lookrow sq" href="#/themes" data-fid="themes"><span class="lookrow__sw" aria-hidden="true">${sw.slice(0, 4).map(c => `<i style="background:${E(c)}"></i>`).join('')}</span>
        <span style="flex:1;min-width:0"><b>Theme: ${E(theme.name)}</b><span class="sm">${ctx.THEMES.length} looks to pick from</span></span>${I.chev}</a>
      ${privacyHtml()}
      <p class="fine">Pillbell is a reminder, not medical advice. Follow your prescriber's instructions.</p>
    </div>${nav('settings')}</div>`;
    const r = el.querySelector('.app');
    if (!intro) [...r.querySelectorAll('[data-scroll]')].forEach((s, i) => { if (sc[i]) s.scrollTop = sc[i]; });
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.querySelector('[data-file]').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      SET.file = f; SET.confirm = 'import'; draw(false, 'keepmine');
    });
    // radio groups: arrow keys move the choice
    r.querySelectorAll('[role="radiogroup"]').forEach(g => g.addEventListener('keydown', e => {
      if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
      const bs = [...g.querySelectorAll('[role="radio"]')], i = bs.indexOf(document.activeElement); if (i < 0) return;
      e.preventDefault(); bs[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].click();
    }));
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, t, f => draw(false, f))) return;
      if (act === 'sound') { if (!core.ringing.length) core.startSound(3, t.dataset.v); if (S.sound !== t.dataset.v) core.setSetting('sound', t.dataset.v); }
      else if (act === 'snooze') { const n = Number(t.dataset.v); if (S.snooze !== n) core.setSetting('snooze', n); }
      else if (act === 'cal') { SET.calOpen = !SET.calOpen; draw(false, 'cal'); }
      else if (act === 'ics') { if (core.exportIcs()) toast('Calendar file saved. Open it to add the doses.'); else toast('Nothing to add yet. Add a med first.'); }
      else if (act === 'export') { core.exportBackup(); toast('Backup saved to your downloads.'); }
      else if (act === 'import') { const f = r.querySelector('[data-file]'); f.value = ''; f.click(); }
      else if (act === 'cancel') { const was = SET.confirm; SET.confirm = null; SET.file = null; draw(false, was === 'wipe' ? 'wipe' : 'import'); }
      else if (act === 'doimport') {
        const f = SET.file; SET.confirm = null; SET.file = null;
        try {
          await core.importBackup(f);
          core.setSetting('onboarded', true);
          toast(`Backup restored: ${plural(core.S.meds.length, 'med')}.`);
          if (core.S.settings.theme !== 'popsheet') ctx.setTheme(core.S.settings.theme);
        } catch (err) { toast("That file isn't a Pillbell backup."); draw(false, 'import'); }
      } else if (act === 'wipe') { SET.confirm = 'wipe'; draw(false, 'keepall'); }
      else if (act === 'dowipe') {
        SET.confirm = null; ui = {}; saveUi();
        core.wipe(); core.setSetting('theme', 'popsheet');
        toast('Everything erased. A fresh, empty sheet.'); ctx.go('#/welcome');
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
    el.innerHTML = `<div class="app">
      <header class="hd hd--plain${intro ? ' enter' : ''}"><p class="eyebrow">WELCOME TO PILLBELL</p><h1 class="title">Quick setup</h1>
        <p class="sub">Three quick presses and your sheet is ready to pop.</p></header>
      <div class="pg${intro ? ' enter' : ''}" data-scroll style="padding-top:0">
      ${setupHtml()}
      ${privacyHtml()}
      <p class="fine">Pillbell is a reminder, not medical advice.</p>
    </div>
    <footer class="wfoot"><button class="btn btn--pop btn--block sq" data-act="first" data-fid="first">Add your first med</button>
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

const pageThemes = page('themes', (el, arg, re) => {
  const cur = core.S.settings.theme;
  el.innerHTML = `<div class="app">
    <header class="backhd${re ? '' : ' enter'}"><a class="iconbtn sq" href="#/settings" aria-label="Back to Settings" data-fid="back">${I.back}</a><div><p class="eyebrow">SETTINGS</p><h1 class="title">Theme</h1></div></header>
    <div class="pg${re ? '' : ' enter'}" data-scroll>
    <p class="sub" style="margin:0 2px 14px">Same doses, same alarms, different outfit. Switch any time.</p>
    <div class="tlist">${ctx.THEMES.map((t, i) => {
      const s = t.swatch || [], on = t.id === cur;
      return `<article class="tcard${on ? ' is-cur' : ''}${re ? '' : ' rise'}" style="animation-delay:${i * 60}ms"${on ? ' aria-current="true"' : ''}>
        <svg width="54" height="84" viewBox="0 0 54 84" aria-hidden="true"><rect x="1" y="1" width="52" height="82" rx="10" fill="${E(s[0] || '#fff')}" stroke="#45507A" stroke-width="1.5"/><rect x="8" y="10" width="26" height="5" rx="2.5" fill="${E(s[1] || '#000')}"/>
          <rect x="8" y="22" width="38" height="30" rx="6" fill="${E(s[3] || '#ccc')}"/><circle cx="20" cy="37" r="7" fill="${E(s[2] || '#f00')}"/><circle cx="36" cy="37" r="7" fill="${E(s[4] || '#0af')}"/>
          <rect x="8" y="60" width="38" height="5" rx="2.5" fill="${E(s[1] || '#000')}" opacity=".5"/><circle cx="27" cy="74" r="5" fill="${E(s[2] || '#f00')}"/></svg>
        <div class="tcard__body"><h2>${E(t.name)}</h2><p>${E(t.tagline || '')}</p></div>
        ${on ? '<span class="tag tag--ok">IN USE</span>' : t.ready
          ? `<button class="chip sq" data-act="wear" data-id="${E(t.id)}" data-fid="wear-${E(t.id)}" aria-label="Use the ${E(t.name)} theme">Use this</button>`
          : '<span class="tcard__soon">Coming soon</span>'}
      </article>`;
    }).join('')}</div>
  </div></div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act="wear"]'); if (!t) return;
    ctx.setTheme(t.dataset.id);
    ctx.toast('New look on.');
  });
});

// =====================================================================
// P03 ALARM (inside #ring)
// =====================================================================
let ringObs = null;
function clearResult() { document.querySelectorAll('.al-result').forEach(n => n.remove()); }
const RES_ART = {
  pop: `<path d="M14 30L20 16L30 20L38 10L48 17L58 11L63 21L71 24L66 33L70 44L59 45L52 53L42 47L32 52L27 43L15 42Z" fill="#1C2541" stroke="#1C2541" stroke-width="1.8" stroke-linejoin="round"/><path d="M30 31l8 8 16-16" fill="none" stroke="#F5B7A1" stroke-width="3" stroke-linecap="round"/>`,
  snooze: c => `${pillPaths(c.color, c.form, 1.8)}<path d="M60 8h8l-8 8h8" fill="none" stroke="#1C2541" stroke-width="3" stroke-linecap="round"/>`,
  skip: c => `${pillPaths(c.color, c.form, 1.8)}<path d="M20 46L64 16" fill="none" stroke="#1C2541" stroke-width="3" stroke-linecap="round"/>`,
  hold: c => `${pillPaths(c.color, c.form, 1.8)}<path d="M18 50h48" fill="none" stroke="#1C2541" stroke-width="3" stroke-linecap="round"/>`
};
function showResult(kind, med, title, text) {
  clearResult();
  const r = document.createElement('div');
  r.className = 'al-result'; r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-label', title);
  const art = kind === 'pop' ? RES_ART.pop : RES_ART[kind](med);
  r.innerHTML = `<div class="al-result__in"><svg width="160" height="120" viewBox="0 0 84 62" aria-hidden="true"><rect x="2" y="2" width="80" height="58" rx="14" fill="#D5DAE2" stroke="#1C2541" stroke-width="2"/>${art}</svg>
    <h1 class="al-result__t" role="status">${E(title)}</h1><p class="al-result__x">${E(text)}</p>
    <button class="btn sq" data-back>Back to today</button></div>`;
  setMeta(META_ALARM);
  let tm;
  const close = goToday => { clearTimeout(tm); r.remove(); setMeta(META); if (goToday) ctx.go('#/today'); };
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
    // would logging this dose now break a limit? (HOLD UP strip + Hold the pop on Popped it)
    const k = !it.test && limited(it.med) ? core.checkTake(it.med.id, { skipKey: it.key }) : null;
    return { ...it, hold: k && !k.ok ? k : null };
  });
  if (!list.length) return;
  const n = list.length, test = list.every(i => i.test), first = list[0], multi = n > 1;
  const snoozeMin = core.S.settings.snooze;
  const shown = list.slice(0, 3), rest = list.slice(3);
  const held = first.hold && !multi;
  const pf = first.med.form || 'Capsule', pc = first.med.color || '#FF6B6B';
  setMeta(META_ALARM);
  el.innerHTML = `<div class="al ring${multi ? ' multi' : ''}">
    <p class="al__eb">PSST... IT'S PILL O'CLOCK</p>
    <p class="al__time" role="timer" aria-label="It is ${E(first.time)}">${E(first.time)}</p>
    <div class="al__mid">
      <div class="al__art" aria-hidden="true">
        <svg class="al__wave" width="250" height="150" viewBox="0 0 250 150"><path d="M38 40a70 70 0 0 0 0 70M212 40a70 70 0 0 1 0 70" fill="none" stroke="#1C2541" stroke-width="5" stroke-linecap="round"/></svg>
        <svg class="al__wave al__wave2" width="250" height="150" viewBox="0 0 250 150"><path d="M18 25a95 95 0 0 0 0 100M232 25a95 95 0 0 1 0 100" fill="none" stroke="#1C2541" stroke-width="5" stroke-linecap="round" opacity=".6"/></svg>
        <svg class="al__tile" width="150" height="${multi ? 120 : 150}" viewBox="0 0 150 150"><rect x="8" y="14" width="134" height="122" rx="22" fill="#D5DAE2" stroke="#1C2541" stroke-width="3"/>
          <path d="M75 14v122M8 75h134" stroke="#8E96A6" stroke-width="1.5" stroke-dasharray="4 4"/><ellipse cx="41" cy="44" rx="24" ry="18" fill="#1C2541"/><ellipse cx="109" cy="44" rx="24" ry="18" fill="#1C2541"/>
          <ellipse cx="41" cy="106" rx="24" ry="18" fill="#fff" stroke="#8E96A6" stroke-width="1.5"/><ellipse cx="109" cy="106" rx="24" ry="18" fill="#fff" stroke="#1C2541" stroke-width="2"/>
          <g class="${held ? '' : 'hop'}"><g transform="translate(109 106) scale(.62) translate(-42 -31)">${pillPaths(pc, pf, 3)}</g></g>
          ${held ? '<rect x="78" y="98" width="62" height="16" rx="3" fill="#FFD25E" stroke="#1C2541" stroke-width="2" transform="rotate(-10 109 106)"/>' : ''}</svg>
      </div>
      <div class="al__cards">${shown.map((it, i) => {
        const sub = [it.test ? it.med.dose : core.doseText(it.med), it.med.note, multi ? it.time : ''].filter(Boolean).join(', ');
        const H = i === 0 && !multi ? 'h1' : 'h2';
        let hold = '';
        if (it.hold) {
          const k = it.hold, mx = k.problems.find(p => p.type === 'max'), gp = k.problems.find(p => p.type === 'gap'), ap = k.problems.find(p => p.type === 'apart');
          const txt = mx ? `That would make ${amt(mx.after, k.unit)} in 24 h, over your ${amt(mx.max, k.unit)} max.`
            : gp ? `Only ${durText(Math.max(1, (Date.now() - gp.last) / 60e3))} since the last one. Your gap is ${core.gapText(gp.gap)}.`
            : ap ? `You logged ${ap.other} at ${core.hm(new Date(ap.last))}. Keep them ${core.gapText(ap.gap)} apart, so next from ${clockAt(ap.next)}.`
            : 'Over your limit right now.';
          hold = `<p class="al__hold" id="al-hold-${i}"><span class="tag">HOLD UP</span>${E(txt)}</p>`;
        }
        return `<div class="al__card">${tileSvg(it.med.color || '#FFD84A', it.med.form)}<div><${H} class="al__name">${E(it.med.name)}</${H}>${sub ? `<p class="al__dose">${E(sub)}</p>` : ''}</div>${hold}</div>`;
      }).join('')}${rest.length ? `<p class="al__more">+${rest.length} more: ${E(rest.map(i => medLine(i.med)).join(', '))}</p>` : ''}</div>
    </div>
    <div class="al__acts">
      <button class="al__pop sq" data-act="gulp"${shown.some(i => i.hold) ? ` aria-describedby="${shown.map((it, i) => it.hold ? `al-hold-${i}` : '').filter(Boolean).join(' ')}"` : ''}>${multi ? `Popped all ${n}` : 'Popped it'}</button>
      <div class="al__row"><button class="sq" data-act="snooze">${snoozeMin} more minutes</button><button class="sq" data-act="skip">${multi ? 'Skip these' : 'Skip this one'}</button></div>
    </div>
  </div>`;
  el.setAttribute('aria-label', test ? 'Test ding' : `Pill o'clock: ${list.map(i => i.med.name).join(', ')}`);
  ringObs?.disconnect();
  ringObs = new MutationObserver(() => { if (el.hidden) { ringObs.disconnect(); ringObs = null; if (!document.querySelector('.al-result')) setMeta(META); } });
  ringObs.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  const box = el.querySelector('.al');
  // Take doses off the ringing list without logging them: they stay on the sheet and do not ring again.
  const release = keys => { core.snooze(keys); keys.forEach(k => { delete core.S.snooze[k]; }); core.save(); };
  box.addEventListener('click', async e => {
    const t = e.target.closest('[data-act]'); if (!t || WHOA.open) return;
    box.classList.remove('ring');
    const what = multi ? `All ${n} are` : `${first.med.name} ${first.time} is`;
    if (t.dataset.act === 'gulp') {
      const heldL = list.filter(i => i.hold), ok = list.filter(i => !i.hold);
      if (!heldL.length) {
        list.forEach(i => core.answer(i.key, 'taken'));
        showResult('pop', first.med, test ? "That's the ding." : 'Popped. Nice and crisp.', test ? 'Test done. Nothing was logged.' : `${what} off the sheet.${multi ? ' Back to your day.' : ''}`);
        return;
      }
      core.stopSound(); navigator.vibrate?.(0);   // the user has responded
      const mixed = ok.length > 0;
      const v = await whoa({ items: heldL.map(i => ({ med: i.med, c: i.hold })), inertEl: box, opener: t,
        primary: mixed ? `Log the other ${ok.length}` : 'Not now', secondary: multi ? `Log all ${n} anyway` : 'Log it anyway' });
      if (!core.ringing.some(k => list.some(i => i.key === k))) return;   // answered elsewhere meanwhile
      const heldWhat = heldL.length > 1 ? plural(heldL.length, 'dose') : `${heldL[0].med.name} ${heldL[0].time}`;
      if (v === 'secondary') {
        list.forEach(i => core.answer(i.key, 'taken'));
        toast(`Logged at ${core.hm(new Date())}, over your limit.`);
        showResult('pop', first.med, 'Popped. Nice and crisp.', `${what} off the sheet.`);
      } else if (v === 'primary' && mixed) {
        ok.forEach(i => core.answer(i.key, 'taken'));
        release(heldL.map(i => i.key));
        showResult('pop', first.med, 'Popped. Nice and crisp.', `${ok.length > 1 ? plural(ok.length, 'dose') + ' are' : `${ok[0].med.name} ${ok[0].time} is`} off the sheet. ${heldWhat} ${heldL.length > 1 ? 'stay' : 'stays'} on today's sheet.`);
      } else if (!mixed) {
        release(heldL.map(i => i.key));
        showResult('hold', heldL[0].med, heldL.length > 1 ? 'Holding those.' : 'Holding that one.', `${heldWhat} ${heldL.length > 1 ? 'stay' : 'stays'} on today's sheet. Nothing was logged.`);
      }
      // mixed + Escape / scrim: back on the alarm screen, nothing logged yet
    } else if (t.dataset.act === 'snooze') {
      const back = core.hm(new Date(Date.now() + snoozeMin * 60e3));
      core.snooze();
      showResult('snooze', first.med, 'Snoozing.', test ? 'Test done. Nothing was logged.' : `Back at ${back}. ${multi ? 'The bubbles wait' : 'The bubble waits'}, sealed.`);
    } else if (t.dataset.act === 'skip') {
      core.skip();
      showResult('skip', first.med, 'Skipped.', test ? 'Test done. Nothing was logged.' : `${multi ? 'The bubbles stay' : 'The bubble stays'} sealed. No judgement here.`);
    }
  });
  requestAnimationFrame(() => el.querySelector('.al__pop')?.focus({ preventScroll: true }));
}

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
  alarm,
  leave
};
