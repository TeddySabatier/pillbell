// The Daily Dose: your doses, printed as a front-page newspaper.
// Source of truth for look, copy and motion: the designer's DESIGN-SPEC.md and artboards D01-D07.
// Behaviour mirrors the Gumball reference theme; all data and logic come from js/core.js.

let core, ctx;
const bind = c => { ctx = c; core = c.core; };
const E = s => core.esc(s);
const rm = () => ctx.reduceMotion();
const META = '#F3EFE6', META_ALARM = '#B3261E';
const MAIN = new Set(['today', 'meds', 'stats', 'settings', 'themes']);
const OPEN = new Set(['due', 'snoozed', 'upcoming', 'missed']);
const INK_NAMES = { '#FF9A52': 'Tangerine', '#FFD84A': 'Lemon', '#7CCBFF': 'Sky', '#B79CFF': 'Lilac', '#FF8FC7': 'Pink', '#7FE0A8': 'Mint', '#FF6B6B': 'Coral', '#FFFFFF': 'Plain white' };
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Small UI memory that is not app data (headline show seen today, test ding heard...). Never leaves the phone.
const LS = 'pillbell.dailydose.ui';
let ui = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const saveUi = () => { try { localStorage.setItem(LS, JSON.stringify(ui)); } catch (e) { /* private mode */ } };

// ---------- helpers ----------
function replay(el, cls) { if (!el || rm()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const wait = ms => new Promise(r => setTimeout(r, ms));
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(s + 'T00:00').toLocaleDateString('en-GB', o);
const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
const setMeta = c => { const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = c; };
function nextFrame(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); }
const sel = k => `[data-key="${CSS.escape(k)}"]`;
const ink = (c, cls = '') => `<span class="ink${cls ? ' ' + cls : ''}" style="--c:${E(c)}" aria-hidden="true"></span>`;
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const fromMin = m => `${core.pad(Math.floor(m / 60))}:${core.pad(m % 60)}`;
function dayWord(date, now = new Date()) {
  const a = core.ymd(date), t = core.ymd(now), tm = core.ymd(core.addDays(now, 1));
  if (a === t) return 'today';
  if (a === tm) return 'tomorrow';
  return date.toLocaleDateString('en-GB', { weekday: 'short' });
}
let live = null;
function say(msg) {
  if (!live || !live.isConnected) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); document.body.append(live); }
  live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30);
}

// ---------- the ink slip (toast), with an optional Undo ----------
let slipEl = null, slipT = 0;
function hideSlip() { clearTimeout(slipT); if (slipEl) slipEl.hidden = true; }
function toast(msg, undo) {
  const mainToast = document.getElementById('toast'); if (mainToast) mainToast.hidden = true;
  if (!slipEl || !slipEl.isConnected) {
    slipEl = document.createElement('div'); slipEl.className = 'dd-toast'; slipEl.setAttribute('role', 'status');
    document.body.append(slipEl);
  }
  slipEl.innerHTML = `<span class="dd-toast__t">${E(msg)}</span>${undo ? '<button type="button" class="dd-toast__u sq">Undo</button>' : ''}`;
  slipEl.classList.toggle('is-high', !document.querySelector('#app .nv'));
  slipEl.hidden = false; replay(slipEl, 'is-in');
  clearTimeout(slipT); slipT = setTimeout(hideSlip, undo ? 4000 : 3200);
  if (undo) slipEl.querySelector('button').addEventListener('click', () => { hideSlip(); undo(); });
}

// ---------- amounts, limits ----------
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
// Max/gap on the med itself, or a keep-apart rule from either side: worth a checkTake before logging.
const guarded = m => !!m && (core.hasLimits(m) || core.apartRules(m.id).length > 0);
const whenAt = t => `${isToday(t) ? 'at' : 'yesterday at'} <b>${core.hm(new Date(t))}</b>`;
const apartHtml = p => `You logged <b>${E(p.other)}</b> ${whenAt(p.last)}. Keep them <b>${core.gapText(p.gap)}</b> apart, so next from <b>${clockAt(p.next)}</b>.`;
const apartPlain = p => `You logged ${p.other} ${isToday(p.last) ? 'at' : 'yesterday at'} ${core.hm(new Date(p.last))}. Keep them ${core.gapText(p.gap)} apart, so next from ${clockAt(p.next)}.`;
const nothingText = c => `Nothing logged. ${hasMax(c) ? 'Room again at' : 'Next one OK from'} ${clockAt(c.nextOk)}.`;
const anywayText = () => `Logged at ${core.hm(new Date())}, over your limit.`;

// ---------- "Hold the presses." (the over-limit sheet) ----------
function holdFacts(c) {
  return c.problems.map(p => p.type === 'max'
    ? `<p class="fact"><b class="k">Max</b><span>That would make <b>${E(amt(p.after, c.unit))}</b> in 24 h. Your max is <b>${E(amt(p.max, c.unit))}</b>.</span></p>`
    : p.type === 'gap'
    ? `<p class="fact"><b class="k">Gap</b><span>Last one was ${whenAt(p.last)}. Your gap is <b>${core.gapText(p.gap)}</b>, so next from <b>${clockAt(p.next)}</b>.</span></p>`
    : p.type === 'apart'
    ? `<p class="fact"><b class="k">Apart</b><span>${apartHtml(p)}</span></p>`
    : '').join('');
}
const HOLD = { open: null };
// items: [{med, c, time?}]. Resolves 'primary' | 'secondary' | 'dismiss'.
function hold({ items, inertEl, opener, primary = 'Not now', secondary = 'Log it anyway' }) {
  HOLD.open?.cancel();
  return new Promise(done => {
    let fi = 0;
    const groups = items.map(({ med, c, time }) => `<div class="hold__grp"><p class="hold__med">${ink(med.color)}<span>${E([med.name, core.doseText(med)].filter(Boolean).join(' ') + (time ? `, ${time}` : ''))}</span></p>
      <div class="hold__facts">${holdFacts(c).replace(/<p class="fact">/g, () => `<p class="fact" style="animation-delay:${200 + 60 * fi++}ms">`)}</div></div>`).join('');
    const html = `<div class="hold" role="alertdialog" aria-modal="true" aria-labelledby="hold-t" aria-describedby="hold-facts">
      <div class="hold__scrim" data-act="dismiss"></div>
      <div class="hold__sheet">
        <div class="hold__hd"><p class="k">${items.every(i => i.c.problems.every(p => p.type === 'apart')) ? "Editor's note: too close" : "Editor's note: over your limit"}</p><h2 class="hold__t pd no" id="hold-t">Hold the presses.</h2>
          <p class="hold__sub">We're not running ${items.length > 1 ? 'these' : 'this one'} yet.</p></div>
        <div class="hold__body">
          <div id="hold-facts">${groups}</div>
          <p class="hold__fine">These are the limits you set from the leaflet or your doctor. If your doctor told you otherwise, you can still log it.</p>
          <button type="button" class="btn btn--ink hold__no sq" data-act="primary">${E(primary)}</button>
          <button type="button" class="btn btn--sm hold__ok sq" data-act="secondary">${E(secondary)}</button>
        </div>
      </div>
    </div>`;
    const w = document.createElement('div'); w.innerHTML = html; const root = w.firstElementChild;
    const fid = opener?.closest('[data-fid]')?.dataset.fid;
    document.body.append(root);
    if (inertEl) { inertEl.inert = true; inertEl.dataset.holdInert = ''; }
    navigator.vibrate?.([30, 40, 30]);
    const no = root.querySelector('[data-act="primary"]'), ok = root.querySelector('[data-act="secondary"]');
    no.focus();
    let closed = false;
    const close = val => {
      if (closed) return; closed = true; HOLD.open = null;
      const end = () => {
        root.remove();
        document.querySelectorAll('[data-hold-inert]').forEach(n => { n.inert = false; delete n.dataset.holdInert; });
        const back = opener?.isConnected ? opener : fid ? document.querySelector(`[data-fid="${CSS.escape(fid)}"]`) : null;
        back?.focus({ preventScroll: true });
        done(val);
      };
      if (rm()) end(); else { root.classList.add('leaving'); setTimeout(end, 220); }
    };
    HOLD.open = { cancel: () => close('dismiss') };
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
  x: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2l12 12M14 2L2 14" stroke="currentColor" stroke-width="2.2"/></svg>',
  xRed: '<svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="#B3261E" stroke-width="2.4"/></svg>',
  back: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 2L4 8l6 6" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>',
  chev: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>',
  down: '<svg class="chevd" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  clock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  shield: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/></svg>',
  shieldL: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/></svg>',
  bell: '<svg class="bellic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg>',
  speaker: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9a4 4 0 0 1 0 6"/></svg>',
  clockFig: `<svg class="clk" width="92" height="104" viewBox="0 0 92 104" aria-hidden="true"><circle cx="45" cy="52" r="30" fill="#FFFDF8" stroke="#1A1A1A" stroke-width="2"/><g stroke="#1A1A1A" stroke-width="1"><path d="M45 26v5M45 73v5M19 52h5M66 52h5"/><path d="M33 36l3 3M57 36l-3 3M33 68l3-3M57 68l-3-3"/></g><path d="M45 52V36M45 52l10 6" stroke="#1A1A1A" stroke-width="2.5" stroke-linecap="round"/><path d="M16 26a12 12 0 0 1 16-8zM74 26a12 12 0 0 0-16-8z" fill="#1A1A1A"/><path d="M28 80l-6 9M62 80l6 9" stroke="#1A1A1A" stroke-width="2.5"/><path d="M6 44c-3 5-3 11 0 16M86 44c3 5 3 11 0 16M1 40c-4 8-4 16 0 24M91 40c4 8 4 16 0 24" fill="none" stroke="#B3261E" stroke-width="1.5"/><text x="46" y="102" font-family="Old Standard TT, Georgia, serif" font-style="italic" font-size="10" fill="#1A1A1A" text-anchor="middle">fig. 2, ringing</text></svg>`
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
const crashHtml = () => `<div class="app"><header class="sec"><div class="sec__mast"><span class="mast">The Daily Dose</span><span class="k">Errata</span></div><h1 class="sec__t pd">Misprint.</h1>
  <p class="deck">This page came off the press crooked. Your data is safe.</p></header><div class="page"><a class="btn btn--ink sq" href="#/today">Back to today</a></div></div>`;

const NAV = [['today', 'A', 'Today'], ['meds', 'B', 'My meds'], ['add', '+', 'Add'], ['stats', 'C', 'Stats'], ['settings', 'D', 'Settings']];
const nav = active => `<nav class="nv" aria-label="Main">${NAV.map(([id, l, label]) => id === 'add'
  ? `<a class="ad sq" href="#/add" aria-label="Add a medication" data-fid="nav-add"><b aria-hidden="true">${l}</b><span>${label}</span></a>`
  : `<a class="sq" href="#/${id}" data-fid="nav-${id}"${id === active ? ' aria-current="page"' : ''}><b aria-hidden="true">${l}</b><span>${label}</span></a>`).join('')}</nav>`;
// Section header for every page but Today: small masthead, section, page title, optional deck.
function secHead({ section, title, deck, back }) {
  return `<header class="sec"><div class="sec__mast"><span class="mast">The Daily Dose</span><span class="k">${E(section)}</span></div>
    <div class="sec__row">${back ? `<a class="xbtn sq" href="${back[0]}" aria-label="${E(back[1])}" data-fid="back">${I.back}</a>` : ''}<h1 class="sec__t pd">${E(title)}</h1></div>
    ${deck ? `<p class="deck">${E(deck)}</p>` : ''}</header>`;
}

// =====================================================================
// D01 TODAY
// =====================================================================
const DECKS = ['Sources confirm a glass of water is standing by.', 'Toast reportedly supportive.', 'Dessert remains under negotiation.', 'Our correspondent reports no queue at the tap.'];
function todayModel(now = new Date()) {
  // A dose that was already over when the medication was added is not "missed": it predates it.
  const doses = core.dosesFor(now).map(d => {
    let st = core.stateOf(d, now);
    if (st === 'missed' && d.due < d.med.created) st = 'before';
    const c = (OPEN.has(st) || st === 'before') && guarded(d.med) ? core.checkTake(d.med.id, { now: +now, skipKey: d.key }) : null;
    return { ...d, st, hold: c && !c.ok ? c : null };
  });
  const open = doses.filter(d => OPEN.has(d.st));
  const target = open.find(d => d.st === 'due') || open.find(d => d.st === 'snoozed') || open.find(d => d.st === 'upcoming') || null;
  const prn = core.S.meds.filter(m => m.mode === 'asneeded' && core.isActive(m)).map(m => prnModel(m, now));
  return { now, doses, prn, N: doses.length, C: doses.filter(d => d.st !== 'before').length, target,
    taken: doses.filter(d => d.st === 'taken'), missed: doses.filter(d => d.st === 'missed') };
}
function prnModel(m, now) {
  const c = core.checkTake(m.id, { now: +now });
  const list = core.intakes(m.id).filter(x => x.t <= now && now - x.t < 864e5).reverse();   // newest first, rolling 24 h
  const max = m.amount && m.maxDay ? m.maxDay : 0;
  let st = null;
  if (guarded(m)) {
    if (c.ok) st = { k: 'go', text: 'Good to go' };
    else if (hasMax(c)) st = { k: 'max', text: `${c.used > max + 1e-9 ? 'Over your max' : 'Max reached'}. Room again at ${clockAt(c.nextOk, +now)}` };
    else st = { k: 'wait', text: `Next one OK from ${clockAt(c.nextOk, +now)}` };
  }
  return { m, c, list, max, used: c.used, st, sig: [m.id, m.name, m.color, m.amount, m.unit, m.maxDay, m.minGap, list.map(x => x.t).join(','), st?.text].join('|') };
}
const sigOf = M => M.doses.map(d => d.key + d.st + (d.hold ? 'h' : '')).join() + '/' + core.S.meds.length + '/' + M.prn.map(p => p.sig).join(';') + '/' + (M.target ? M.target.key : '');

// Module-level so animations survive main.js re-rendering the page after every save.
const T = { busy: false, sig: '' };
const PN = { closed: new Set(), all: new Set(), fresh: null, prevV: new Map() };

function kickerOf(d, now = new Date()) {
  if (d.st === 'due') return `Due now, ${d.time}`;
  if (d.st === 'snoozed') { const t = core.S.snooze[d.key]; return t ? `Snoozed until ${core.hm(new Date(t))}` : 'Snoozed'; }
  return `Next up, ${d.time}, in ${core.until(d.due - now)}`;
}
const words = (txt, redN = 0) => txt.split(' ').map((w, i) => `<span class="w${i < redN ? ' w--red' : ''}">${E(w)}</span>`).join(' ');

function leadHtml(M) {
  const t = M.target;
  if (t) {
    const sub = [core.doseText(t.med), t.med.note].filter(Boolean).join(', ');
    const label = `I took it: ${[t.med.name, core.doseText(t.med)].filter(Boolean).join(' ')}, ${t.time}${t.hold ? ', over your limit right now' : ''}`;
    return `<p class="k lead__k${t.st === 'due' ? ' is-due' : ''}" data-countdown>${E(kickerOf(t, M.now))}</p>
      <h2 class="lead__h pd${t.med.name.length > 22 ? ' is-long' : ''}" id="lead">${E(t.med.name)}</h2>
      ${sub ? `<p class="lead__dose">${E(sub)}</p>` : ''}
      <p class="lead__deck">${E(DECKS[toMin(t.time) % 4])}</p>
      <button type="button" class="btn btn--ink take sq" data-act="lead" data-key="${E(t.key)}" data-fid="lead" aria-label="${E(label)}"><span class="k">Stop the presses</span><span>I TOOK IT</span></button>`;
  }
  const nx = core.nextDose(M.now);
  const nextAt = nx ? `${dayWord(nx.d.due, M.now) === 'tomorrow' ? '' : dayWord(nx.d.due, M.now) === 'today' ? 'today ' : dayWord(nx.d.due, M.now) + ' '}at ${nx.d.time}` : '';
  let k, h, deck, extra = '', red = 0, long = false;
  if (!core.S.meds.length) {
    k = 'Stop press'; h = 'Nothing to report. Yet.'; deck = 'This paper runs on medications, and it has none on file.';
    extra = '<a class="btn btn--red sq lead__cta" href="#/add" data-fid="first">Place your first listing</a>';
  } else if (M.N && M.C && M.taken.length === M.C) {
    k = 'Late city final'; red = 2;
    h = `Extra! Extra! ${M.C === 1 ? "Today's dose is down" : `All ${M.C} doses down`}`;
    deck = `Officials confirm nothing left to swallow today.${nx ? ` Presses roll again ${nextAt}.` : ''}`;
  } else if (M.N && M.missed.length) {
    k = "That's today's edition"; h = `${plural(M.missed.length, 'dose')} missed`; long = true;
    deck = 'Took one late? Tap it in the listings. No scolding in this paper.';
  } else if (M.N) {
    k = "That's today's edition"; h = 'All filed for today'; long = true;
    deck = `Every listing has its answer.${nx ? ` Presses roll again ${nextAt}.` : ''}`;
  } else if (M.prn.length && !core.S.meds.some(m => m.mode !== 'asneeded' && core.isActive(m))) {
    k = 'Scheduled doses: none'; h = 'No alarms today'; deck = 'Your as-needed meds are in the Sidebar, below.';
  } else {
    k = `${M.now.toLocaleDateString('en-GB', { weekday: 'long' })} edition`; h = 'Slow news day';
    deck = `Nothing to take today.${nx ? ` Next edition: ${dayWord(nx.d.due, M.now)} at ${nx.d.time}, ${nx.d.med.name}.` : ''}`;
  }
  return `<p class="k lead__k">${E(k)}</p><h2 class="lead__h pd${long ? ' is-long' : ''}" id="lead" data-headline>${words(h, red)}</h2>
    <p class="lead__deck">${E(deck)}</p>${extra}`;
}

function rowHtml(d, M, i, intro) {
  const isTarget = M.target && M.target.key === d.key;
  const snz = d.st === 'snoozed' && core.S.snooze[d.key] ? core.hm(new Date(core.S.snooze[d.key])) : '';
  const tag = d.hold ? '<span class="tag tag--hold">Hold up</span>' : {
    taken: '<span class="stamp">TAKEN</span>',
    skipped: '<span class="tag tag--soft">skipped</span>',
    missed: '<span class="tag tag--missed">MISSED</span>',
    before: '<span class="tag tag--soft">before you added it</span>',
    due: '<span class="tag tag--due">DUE NOW</span>',
    snoozed: `<span class="tag tag--soft">snoozed${snz ? ` till ${snz}` : ''}</span>`,
    upcoming: isTarget ? '<span class="tag tag--soft tag--next">next up</span>' : '<span class="tag tag--soft">later</span>'
  }[d.st];
  const word = { taken: 'taken', skipped: 'skipped', missed: 'missed', before: 'before you added it', due: 'due now', snoozed: 'snoozed', upcoming: 'later today' }[d.st];
  const act = d.st === 'taken' || d.st === 'skipped' ? 'Tap to undo' : 'Tap to mark taken';
  const sub = [core.doseText(d.med), d.med.note].filter(Boolean).join(', ');
  const who = `${d.time} ${d.med.name}${sub ? ' ' + sub : ''}`;
  const label = d.hold ? `${who}, ${word}, over your limit right now, tap for details` : `${who}, ${word}. ${act}`;
  const quiet = d.st === 'skipped' || d.st === 'before';
  return `<button type="button" class="row${intro ? ' press' : ''}${quiet ? ' row--quiet' : ''}" data-act="row" data-key="${E(d.key)}" data-fid="row-${E(d.key)}"
    aria-label="${E(label)}"${intro ? ` style="animation-delay:${Math.min(i, 10) * 60}ms"` : ''}>
    <span class="row__time pd">${d.time}</span>${ink(d.med.color, 'row__ink')}
    <span class="row__txt"><b>${E(d.med.name)}</b>${sub ? ' ' + E(sub) : ''}${d.hold ? '<i class="row__hold">over your limit right now</i>' : ''}</span>
    <span class="row__st">${tag}</span></button>`;
}

// ---------- Sidebar (as-needed meds) ----------
function prnHtml(p, i, intro) {
  const m = p.m, id = E(m.id), fr = !intro && PN.fresh === m.id;
  const hid = `pn-${i}`, mid = `${hid}-m`, sid = `${hid}-s`, lid = `${hid}-log`;
  const ms = p.max ? meterState(p.used, p.max, m.amount) : null;
  let lbl, meter = '';
  if (ms) {
    lbl = `<b class="pd">${num(p.used)}</b> of ${E(amt(p.max, m.unit))} in the last 24 h${ms.over ? '. Over your max.' : ms.near ? '. Nearly there.' : ''}`;
    const vt = `${num(p.used)} of ${num(p.max)} ${unitLong(m.unit)} in the last 24 hours${ms.over ? ', over your max' : ''}`;
    meter = `<div class="meter" role="meter" aria-labelledby="${mid}" aria-valuemin="0" aria-valuemax="${num(p.max)}" aria-valuenow="${num(Math.min(p.used, p.max))}"
      aria-valuetext="${E(vt)}" data-meter="${id}" style="--v:${ms.v}${ms.slots ? `;--slots:${ms.slots}` : ''}"><span class="meter__fill${ms.v > 0 && ms.v < 1 ? ' part' : ''}"></span>${ms.slots ? '<span class="meter__ticks" aria-hidden="true"></span>' : ''}</div>`;
  } else lbl = `<b class="pd">${p.list.length}</b> in the last 24 h`;
  const st = p.st, go = !st || st.k === 'go';
  const open = p.list.length > 0 && !PN.closed.has(m.id), all = PN.all.has(m.id);
  const rows = (all ? p.list : p.list.slice(0, 3)).map((x, j) => {
    const lab = (isToday(x.t) ? '' : 'Yest. ') + core.hm(new Date(x.t));
    return `<li class="lg${fr && j === 0 ? ' press' : ''}"><b class="lg__t pd">${lab}</b><span class="lg__d">${x.a ? E(amt(x.a, m.unit)) : ''}</span>
      <button type="button" class="ub sq" data-act="prnundo" data-id="${id}" data-t="${x.t}"${x.key ? ` data-key="${E(x.key)}"` : ''} data-fid="undo-${id}-${x.t}" aria-label="${E(`Undo ${m.name} at ${lab}`)}">Undo</button></li>`;
  }).join('');
  const more = !all && p.list.length > 3 ? `<li class="lg lg--more"><button type="button" class="lg__all" data-act="prnall" data-id="${id}" data-fid="prnall-${id}">Show ${p.list.length - 3} earlier</button></li>` : '';
  return `<article class="pn${ms?.cls ? ' ' + ms.cls : ''}" data-prn="${id}" aria-labelledby="${hid}">
    <div class="pn__top">${ink(m.color)}<h3 class="pn__name pd" id="${hid}">${E(m.name)}</h3>${core.doseText(m) ? `<b class="pn__amt">${E(core.doseText(m))}</b>` : ''}</div>
    <p class="pn__lbl" id="${mid}">${lbl}</p>${meter}
    ${!guarded(m) ? `<a class="pn__add" href="#/edit/${encodeURIComponent(m.id)}" data-fid="pnadd-${id}">No limits set. Add them from the leaflet.</a>` : ''}
    ${st ? `<p class="pn__st pn__st--${st.k}${fr ? ' is-new' : ''}" id="${sid}">${E(st.text)}</p>` : ''}
    <button type="button" class="btn ${go ? 'btn--ink' : 'btn--out'} pn__take sq" data-act="prn" data-id="${id}" data-fid="prn-${id}"${st ? ` aria-describedby="${sid}"` : ''}>I took one</button>
    ${p.list.length ? `<button type="button" class="pn__more" aria-expanded="${open}" aria-controls="${lid}" data-act="prnlog" data-id="${id}" data-fid="prnlog-${id}">${p.list.length} in the last 24 h${I.down}</button>
    <ul class="pn__log" id="${lid}"${open ? '' : ' hidden'}>${rows}${more}</ul>` : ''}
  </article>`;
}
function sidebarHtml(M, intro) {
  if (!M.prn.length) return '';
  return `<section class="sidebar" aria-labelledby="sb-h"><div class="sidebar__hd k"><span id="sb-h">Sidebar</span><span>As needed</span></div>
    ${M.prn.map((p, i) => prnHtml(p, i, intro)).join('')}</section>`;
}

function todayHtml(M, intro) {
  const now = M.now;
  const date = now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  let prog = M.N ? `${M.taken.length} of ${M.C} taken` : 'No doses today';
  if (prog.length > 12) prog = `${M.taken.length}/${M.C} taken`;
  const ed = now.getHours() < 12 ? 'Early ed.' : 'Late ed.';
  const tally = M.N ? `<span class="tally" role="img" aria-label="${M.taken.length} of ${M.C} taken">${M.doses.map(d => `<i class="${d.st === 'taken' ? 'on' : d.st === 'before' ? 'before' : ''}"></i>`).join('')}</span>` : '';
  const empty = M.N ? '' : `<p class="empty">${!core.S.meds.length ? 'Your listings print here.' : M.prn.length && !core.S.meds.some(m => m.mode !== 'asneeded' && core.isActive(m)) ? 'No scheduled listings today.' : 'No listings today. Enjoy the quiet.'}</p>`;
  return `<div class="app">
  <div class="today turn${intro ? ' turn-in' : ''}" data-scroll>
    <header class="mh">
      <div class="mh__strip k"><span>Vol. XII</span><span>${E(date)}</span><span>Price: 1 sip</span></div>
      <p class="mh__title mast">The Daily Dose</p>
      <div class="mh__strip mh__strip--2 k"><span>${ed}</span><span>${E(prog)}</span><span>On this phone</span></div>
    </header>
    <h1 class="sr-only">Today</h1>
    <article class="lead" aria-labelledby="lead">${leadHtml(M)}</article>
    <div class="lhead"><h2 class="lhead__t pd">TODAY'S LISTINGS</h2>${tally}</div>
    <div class="list" data-scroll>
      ${M.doses.map((d, i) => rowHtml(d, M, i, intro)).join('')}${empty}
      ${sidebarHtml(M, intro)}
      <p class="foot">Printed and kept on this phone. No server. No subscription.</p>
    </div>
  </div>
  ${nav('today')}
</div>`;
}

// A4 + A5: the typeset headline and ticker tape, once a day.
function extra(host, headline, n) {
  const d = core.ymd(new Date());
  if (ui.extra === d) return;
  ui.extra = d; saveUi();
  say(`Extra! All ${plural(n, 'dose')} taken today.`);
  if (rm() || !host || !headline) return;
  headline.querySelectorAll('.w').forEach((w, i) => { w.classList.add('ty'); w.style.animationDelay = i * 90 + 'ms'; });
  const W = host.clientWidth || 354;
  for (let i = 0; i < 14; i++) {
    const t = document.createElement('span'); t.className = 'tape' + (i % 3 ? '' : ' tape--red'); t.setAttribute('aria-hidden', 'true');
    t.style.left = (14 + Math.random() * Math.max(40, W - 40)) + 'px'; t.style.setProperty('--x', (Math.random() * 100 - 50) + 'px');
    t.style.animationDelay = Math.random() * 440 + 'ms'; t.addEventListener('animationend', () => t.remove()); host.append(t);
    setTimeout(() => t.remove(), 3000);
  }
}

const pageToday = page('today', (el, arg, re) => {
  let alive = true, M = null;
  const root = () => el.querySelector('.app');

  function draw(intro) {
    M = todayModel();
    const sc = [...el.querySelectorAll('[data-scroll]')].map(s => s.scrollTop);
    el.innerHTML = todayHtml(M, intro);
    const r = root();
    if (!intro) [...r.querySelectorAll('[data-scroll]')].forEach((s, i) => { if (sc[i]) s.scrollTop = sc[i]; });
    r.addEventListener('click', onClick);
    T.sig = sigOf(M);
    // Sidebar meters slide from their previous value to the new one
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
    if (HOLD.open) { r.inert = true; r.dataset.holdInert = ''; }
    if (M.N && M.C && M.taken.length === M.C) extra(r, r.querySelector('[data-headline]'), M.C);
  }

  // Before logging any dose of a med with limits: 'go', 'anyway' (Log it anyway) or false (Not now).
  async function gate(med, opener, skipKey, time) {
    if (!guarded(med)) return 'go';
    const c = core.checkTake(med.id, { skipKey });
    if (c.ok) return 'go';
    const v = await hold({ items: [{ med, c, time }], inertEl: root(), opener });
    if (v === 'secondary') return 'anyway';
    toast(nothingText(c));
    return false;
  }

  async function take(key, opener) {
    if (!root() || T.busy || HOLD.open) return;
    const d = M.doses.find(x => x.key === key); if (!d) return;
    const g = await gate(d.med, opener, key, d.time); if (!g) return;
    const r = alive ? root() : null, row = r?.querySelector('.row' + sel(key));
    if (row && !rm() && !T.busy) {
      // A3: the rubber stamp lands before the paper is reprinted
      T.busy = true;
      row.querySelector('.row__st').innerHTML = '<span class="stamp is-new">TAKEN</span>';
      replay(row, 'thunk');
      if (opener?.classList.contains('take')) replay(opener, 'thunk');
      navigator.vibrate?.(12);
      await wait(400);
      T.busy = false;
    }
    say(`${d.med.name} ${d.time} taken.`);
    core.answer(key, 'taken');
    toast(g === 'anyway' ? anywayText() : `Filed: ${d.time} ${d.med.name}, taken.`, () => {
      if (core.S.log[key]?.s !== 'taken') return;
      core.undo(key); toast(`Correction: ${d.time} ${d.med.name} is back on the listings.`);
    });
  }
  function undo(key) {
    if (T.busy) return;
    const d = M.doses.find(x => x.key === key); if (!d) return;
    say(`${d.med.name} ${d.time} put back.`);
    core.undo(key);
    toast(`Correction: ${d.time} ${d.med.name} is back on the listings.`);
  }

  async function takePrn(id, btn) {
    if (T.busy || HOLD.open) return;
    const m = core.medById(id); if (!m) return;
    const g = await gate(m, btn); if (!g) return;
    PN.fresh = id; PN.closed.delete(id);
    core.takeExtra(id);   // saves, main.js re-renders Today
    const c = core.checkTake(id), t = core.hm(new Date());
    if (g === 'anyway') { toast(anywayText()); return; }
    const n = core.intakes(id).filter(x => Date.now() - x.t < 864e5).length;
    toast(`${m.name} logged at ${t}. ${m.amount && m.maxDay ? `${num(c.used)} of ${amt(m.maxDay, m.unit)}` : n} in the last 24 h.`);
  }
  function undoPrn(t) {
    if (T.busy) return;
    const li = t.closest('li'), id = t.dataset.id, ts = Number(t.dataset.t), key = t.dataset.key;
    const lab = li?.querySelector('.lg__t')?.textContent || core.hm(new Date(ts));
    const done = () => {
      T.busy = false;
      if (key) core.undo(key); else core.undoExtra(id, ts);
      toast(`Undone. ${lab} is off the tally.`);
      el.querySelector(`[data-fid="prn-${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    };
    if (rm() || !li) return done();
    T.busy = true;
    cut(li).then(done, done);
  }

  function onClick(e) {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'lead') take(t.dataset.key, t);
    else if (act === 'row') {
      const d = M.doses.find(x => x.key === t.dataset.key); if (!d) return;
      if (d.st === 'taken' || d.st === 'skipped') undo(d.key); else take(d.key, t);
    } else if (act === 'prn') takePrn(t.dataset.id, t);
    else if (act === 'prnundo') undoPrn(t);
    else if (act === 'prnlog') {
      const id = t.dataset.id, open = t.getAttribute('aria-expanded') !== 'true';
      if (open) PN.closed.delete(id); else PN.closed.add(id);
      t.setAttribute('aria-expanded', String(open));
      const list = document.getElementById(t.getAttribute('aria-controls')); if (list) list.hidden = !open;
    } else if (act === 'prnall') {
      const id = t.dataset.id; PN.all.add(id); draw(false);
      root()?.querySelector(`[data-prn="${CSS.escape(id)}"] .pn__log li:nth-child(4) .ub`)?.focus({ preventScroll: true });
    }
  }
  draw(!re);
  return {
    tick() {
      if (!alive || T.busy || HOLD.open) return;
      const m = todayModel();
      if (sigOf(m) !== T.sig) { draw(false); return; }
      M = m;
      const c = el.querySelector('[data-countdown]');
      if (c && M.target) c.textContent = kickerOf(M.target, M.now);
    },
    destroy() { alive = false; }
  };
});

// A12 column cut: height to 0 + opacity, then resolve.
function cut(node) {
  if (rm()) return Promise.resolve();
  node.style.overflow = 'hidden';
  return node.animate([{ height: node.offsetHeight + 'px', opacity: 1 }, { height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', borderWidth: '0px' }],
    { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished;
}

// =====================================================================
// D02 ADD / EDIT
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
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const REMIND_HELP = { alarm: 'Full front-page treatment: sound, buzz and a big screen.', notify: 'A polite tap on the shoulder, your usual notification sound.', silent: 'Just a quiet notification. No sound, no buzz.' };
const ENDS_HELP = on => on ? 'After the last day the alarms go quiet and it moves to the Archive.' : 'Keeps running until you pause or remove it.';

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
    F.apPick = ''; F.apGap = 120;
    F.limsOpen = core.hasLimits(med) || F.apart.length > 0;
    return F;
  }
  const used = new Set(core.S.meds.map(m => m.color));
  return { name: '', amt: '', unit: '', max: '', minGap: 0, legacy: '', limsOpen: false, note: '', form: 'Tablet', color: core.COLORS.find(c => !used.has(c)) || core.COLORS[0], mode: 'times', times: ['08:00'],
    every: { n: 8, unit: 'h' }, from: '08:00', until: '22:00', days: [0, 1, 2, 3, 4, 5, 6], end: '', endOn: false, remind: 'alarm', ringUntil: true, sound: core.S.settings.sound, apart: [], apPick: '', apGap: 120 };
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
  const own = limText({ maxDay: d.maxDay, unit: d.unit, minGap: d.minGap });
  return [own, ...apartLive(F).map(r => `${core.gapText(r.gap)} from ${r.name}`)].filter(Boolean).join(', ') || 'None set';
}
// The form's keep-apart rules with names, skipping medications that no longer exist.
const apartLive = F => F.apart.map(r => ({ ...r, med: core.medById(r.id) })).filter(r => r.med).map(r => ({ ...r, name: r.med.name }));
const intervalTimes = F => toMin(F.until) > toMin(F.from) ? core.timesOf({ mode: 'every', every: F.every, from: F.from, until: F.until }) : [];
const planTimes = F => F.mode === 'times' ? [...F.times].sort() : F.mode === 'every' ? intervalTimes(F) : [];
const shortList = sl => sl.length > 5 ? `${sl.slice(0, 4).join(', ')}, \u2026, ${sl[sl.length - 1]}` : sl.join(', ');
function summaryText(F) {
  const sl = intervalTimes(F);
  if (!sl.length) return 'Until has to be later than From.';
  return `${plural(sl.length, 'edition')} a day: ${shortList(sl)}`;
}
function proofLine(F) {
  const d = formData(F);
  const when = F.mode === 'asneeded' ? 'As needed' : shortList(planTimes(F));
  return [d.amount ? amt(d.amount, d.unit) : F.legacy && !F.note ? F.legacy : '', F.form, when].filter(Boolean).join(' \u00b7 ');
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
// The live Fact check: null when there is nothing to say.
function chkModel(F) {
  if (F.mode === 'asneeded') return null;
  const data = formData(F);
  if (!data.maxDay && !data.minGap && !F.apart.length) return null;
  const probs = core.planCheck(data);
  if (!probs.length) return null;
  const u = data.unit, lines = [];
  const mx = probs.find(p => p.type === 'max');
  const oneOver = mx && mx.amount > mx.max + 1e-9;
  if (oneOver) lines.push(`One dose is <b>${E(amt(mx.amount, u))}</b>, more than your <b>${E(amt(mx.max, u))}</b> max. Check the amount or the max.`);
  else if (mx) lines.push(`${mx.count} doses &times; ${E(amt(mx.amount, u))} = <b>${E(amt(mx.total, u))}</b>, over your <b>${E(amt(mx.max, u))}</b> max.`);
  const gaps = probs.some(p => p.type === 'gap') ? shortGaps(planTimes(F), data.minGap) : [];
  const more = [...gaps.map(g => g.wrap
    ? `<b>${g.a}</b> tonight and <b>${g.b}</b> tomorrow are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`
    : `<b>${g.a}</b> and <b>${g.b}</b> are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`),
    ...probs.filter(p => p.type === 'apart').map(p => p.apart === 0
    ? `<b>${p.a}</b> is at the same time as ${E(p.other)} at <b>${p.b}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart.`
    : `<b>${p.a}</b> is only <b>${durText(p.apart)}</b> from ${E(p.other)} at <b>${p.b}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart.`)];
  const room = more.length + lines.length > 3 ? 2 - lines.length : 3 - lines.length;   // at most 3 fact lines, the last may be "+N more"
  lines.push(...more.slice(0, Math.max(0, room)));
  const rest = more.length - Math.max(0, room);
  if (rest > 0) lines.push(`+${rest} more ${rest === 1 ? 'clash' : 'clashes'}`);
  const onlyApart = probs.every(p => p.type === 'apart');
  let sug = null;
  if (!oneOver) {
    const s = F.mode === 'every' && toMin(F.until) > toMin(F.from) ? core.suggestTimes(data, F.from, F.until) : core.suggestTimes(data);
    if (s.length && !core.planCheck({ ...data, mode: 'times', times: s }).length) sug = s;
  }
  return { lines, sug, onlyApart };
}
const chipsHtml = (times, fresh, stagger) => times.map((t, i) => `<button type="button" class="chip sq${t === fresh || stagger ? ' is-new' : ''}" data-act="rmtime" data-t="${t}" data-fid="time-${t}" aria-label="Remove ${t}"${stagger ? ` style="animation-delay:${i * 60}ms"` : ''}><span class="pd">${t}</span>${I.xRed}</button>`).join('');

function limsHtml(F, selfId) {
  return `<section class="lims" data-lims>
    <button type="button" class="lims__hd" aria-expanded="${F.limsOpen}" aria-controls="lims-body" data-act="lims" data-fid="lims">
      ${I.shieldL}<span class="lims__t"><b class="pd">Safety limits</b><span data-limsum>None set</span></span>${I.down}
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
      <span class="label" id="gap-l">Min time between doses</span>
      <div class="chips" role="radiogroup" aria-labelledby="gap-l">${core.GAPS.map(g => `<label class="chip chip--radio sq"><input class="sr-only" type="radio" name="gap" value="${g}" data-fid="gap-${g}"${F.minGap === g ? ' checked' : ''}>${g ? core.gapText(g) : 'None'}</label>`).join('')}</div>
      <div class="apart" data-apart>${apartHtmlBox(F, selfId)}</div>
    </div>
  </section>`;
}

// "Keep apart from": rules on top, then the picker. Re-rendered whole on every change.
function apartHtmlBox(F, selfId) {
  const rules = apartLive(F);
  const taken = new Set(F.apart.map(r => r.id));
  const others = core.S.meds.filter(m => m.id !== selfId && !taken.has(m.id));
  if (F.apPick && !others.some(m => m.id === F.apPick)) F.apPick = '';
  const pick = F.apPick || others[0]?.id || '';
  const list = rules.length ? `<ul class="apart__list">${rules.map(r => `<li class="apart__r">${ink(r.med.color)}<span class="apart__n"><b>${E(r.name)}</b> \u00b7 <span class="pd">${core.gapText(r.gap)}</span></span>
      <button type="button" class="xbtn apart__x sq" data-act="aprm" data-id="${E(r.id)}" data-fid="aprm-${E(r.id)}" aria-label="${E(`Remove the rule: ${core.gapText(r.gap)} from ${r.name}`)}">${I.xRed}</button></li>`).join('')}</ul>` : '';
  const add = others.length ? `<div class="apart__add">
      <label class="sr-only" for="f-apmed">Medication to keep apart from</label>
      <select id="f-apmed" class="input select" data-fid="f-apmed">${others.map(m => `<option value="${E(m.id)}"${m.id === pick ? ' selected' : ''}>${E(m.name)}${m.paused ? ' (napping)' : ''}</option>`).join('')}</select>
      <div class="apart__row"><label class="sr-only" for="f-apgap">Time apart</label>
        <select id="f-apgap" class="input select" data-fid="f-apgap">${core.APART_GAPS.map(g => `<option value="${g}"${g === F.apGap ? ' selected' : ''}>${core.gapText(g)} apart</option>`).join('')}</select>
        <button type="button" class="btn btn--sm btn--ink sq" data-act="apadd" data-fid="apadd">Add rule</button></div></div>`
    : `<p class="note"><b class="k">Editor's note</b> ${rules.length ? 'Every other med already has a rule.' : 'Add the other medication first, then come back.'}</p>`;
  return `<span class="label" id="ap-l">Keep apart from</span>
    <p class="help" id="h-ap">Some pairs need space, like a probiotic and an antibiotic. Copy the gap from the leaflet or your doctor. It works both ways.</p>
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
  const head = title => `<header class="fhd"><a class="xbtn sq" href="${id ? '#/meds' : FORM.returnTo}" aria-label="Close without saving" data-fid="close">${I.x}</a>
    <div><p class="mast fhd__mast">The Daily Dose</p><h1 class="fhd__t pd">${title}</h1></div></header>`;
  if (id && !med) {
    el.innerHTML = `<div class="app">${head('Corrections desk')}<div class="page turn${re ? '' : ' turn-in'}"><p class="empty">That medication isn't on file any more.</p>
      <a class="btn btn--ink sq" href="#/meds">Back to My meds</a></div></div>`;
    return;
  }
  const soundIds = Object.keys(core.SOUNDS);
  const perm = core.notifPermission();
  const today = core.ymd(new Date());
  const prn = F.mode === 'asneeded';
  el.innerHTML = `<div class="app">
  ${head(id ? 'Corrections desk' : 'Wanted: a new med')}
  <form class="page fpage turn${re ? '' : ' turn-in'}" id="medform" novalidate data-scroll>
    <div class="proof" aria-live="polite" data-proof>${ink(F.color, 'proof__ink')}<div class="proof__txt"><span class="k">Proof</span><b class="pd" data-proofname></b> <span data-proofline></span></div></div>
    <label class="label" for="f-name">Name</label>
    <input id="f-name" class="input" name="name" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="e.g. Amoxicillin" value="${E(F.name)}" data-fid="f-name" aria-describedby="e-name">
    <p class="err" id="e-name" hidden>Every story needs a headline. Give it a name.</p>
    <div class="two">
      <div><label class="label" for="f-amt">Amount</label>
        <input id="f-amt" class="input" name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="400" value="${E(F.amt)}" data-fid="f-amt" aria-describedby="h-amt e-amt"></div>
      <div><label class="label" for="f-unit">Unit</label>
        <select id="f-unit" class="input select" name="unit" data-fid="f-unit" aria-describedby="h-amt e-unit">
          <option value="">None</option>${core.UNITS.map(u => `<option value="${u}"${F.unit === u ? ' selected' : ''}>${u}</option>`).join('')}
        </select></div>
    </div>
    <p class="help" id="h-amt">Optional. Fill both to use Safety limits.</p>
    <p class="err" id="e-amt" hidden>Numbers only, like 400 or 2.5.</p>
    <p class="err" id="e-unit" hidden>Pick a unit for that amount.</p>
    ${F.legacy ? `<p class="note"><b class="k">Editor's note</b> Your old dose said "${E(F.legacy)}". Set it in Amount and Unit, or keep it in the Note.</p>` : ''}
    <label class="label" for="f-note">Note</label>
    <input id="f-note" class="input" name="note" maxlength="120" autocomplete="off" placeholder="With food" value="${E(F.note)}" data-fid="f-note">
    <span class="label">Form</span>
    ${segHtml('form', 'Form', core.FORMS.map(f => [f, f]), F.form)}
    <span class="label">Ink colour</span>
    <div class="inkpick" role="group" aria-label="Ink colour">${core.COLORS.map(c => `<button type="button" class="sq" data-act="colour" data-c="${c}" data-fid="col-${c}" aria-label="${INK_NAMES[c] || c} ink" aria-pressed="${c === F.color}"><span style="--c:${c}"></span></button>`).join('')}</div>
    <span class="label">Reminders</span>
    ${segHtml('mode', 'Reminder mode', [['times', 'Set times'], ['every', 'Every X'], ['asneeded', 'As needed']], F.mode)}
    <div data-wrap="times"${F.mode === 'times' ? '' : ' hidden'}>
      <div class="chips" data-chips>${chipsHtml(F.times)}<span class="addtime"><button type="button" class="chip chip--ink sq" data-act="addtime" data-fid="addtime">+ Add time</button><input type="time" class="addtime__in" tabindex="-1" aria-hidden="true" data-addtime></span></div>
      <div class="addrow" data-addrow hidden><label class="sr-only" for="f-addtime">New time</label><input id="f-addtime" type="time" class="input" value="12:00"><button type="button" class="btn btn--sm btn--ink" data-act="addconfirm">Add</button></div>
      <p class="err" id="e-times" hidden>No times, no edition. Add at least one.</p>
    </div>
    <div data-wrap="every"${F.mode === 'every' ? '' : ' hidden'}>
      <div class="stepper"><b>Every</b>
        <button type="button" class="rb sq" data-act="dec" aria-label="Less often" data-fid="dec">-</button>
        <span class="stepper__v pd" aria-live="polite" data-ev>${F.every.n}</span>
        <button type="button" class="rb sq" data-act="inc" aria-label="More often" data-fid="inc">+</button>
        <button type="button" class="chip sq" data-act="unit" data-fid="unit" data-unit></button></div>
      <div class="two"><div><label class="label" for="f-from">From</label><input id="f-from" class="input" type="time" value="${F.from}" data-fid="f-from"></div>
        <div><label class="label" for="f-until">Until</label><input id="f-until" class="input" type="time" value="${F.until}" data-fid="f-until"></div></div>
      <p class="slip" aria-live="polite" data-summary></p>
    </div>
    <div data-wrap="prn"${prn ? '' : ' hidden'}>
      <p class="slip">No alarms, no schedule. It waits in the Sidebar on Today, next to an "I took one" button.</p>
    </div>
    <div data-chkbox role="status" aria-live="polite"></div>
    ${limsHtml(F, id)}
    <div data-wrap="days"${prn ? ' hidden' : ''}>
      <span class="label">Repeat on</span>
      <div class="days" role="group" aria-label="Repeat days" data-days>${DAY_ORDER.map(d => `<button type="button" class="day sq" data-act="day" data-d="${d}" data-fid="day-${d}" aria-label="${DAY_FULL[d]}" aria-pressed="${F.days.includes(d)}">${DAY_FULL[d][0]}</button>`).join('')}</div>
      <p class="err" id="e-days" hidden>Pick at least one day.</p>
    </div>
    <span class="label">Course ends</span>
    ${segHtml('ends', 'Course ends', [['ongoing', 'Ongoing'], ['date', 'On a date']], F.endOn ? 'date' : 'ongoing')}
    <div data-wrap="end"${F.endOn ? '' : ' hidden'}><label class="label" for="f-end">Last day</label><input id="f-end" class="input" type="date" min="${today}" value="${E(F.end)}" data-fid="f-end"><p class="err" id="e-end" hidden>Pick the last day.</p></div>
    <p class="help" data-endhelp>${ENDS_HELP(F.endOn)}</p>
    <div data-wrap="remind"${prn ? ' hidden' : ''}>
      <span class="label">How to remind</span>
      ${segHtml('remind', 'How to remind', [['alarm', 'Alarm'], ['notify', 'Notification'], ['silent', 'Silent']], F.remind)}
      <p class="help" data-remindhelp>${REMIND_HELP[F.remind]}</p>
      ${perm !== 'granted' ? `<p class="note"><b class="k">Editor's note</b> Notifications are off, so Pillbell can only remind you while it's open. <a href="#/settings">Turn them on in Settings</a>.</p>` : ''}
      <div class="abox" data-wrap="alarm"${F.remind === 'alarm' ? '' : ' hidden'}>
        <div class="abox__row"><b>Alarm sound</b>
          <button type="button" class="chip sq" data-act="sound" data-fid="sound" aria-label="Alarm sound: ${E(core.SOUNDS[F.sound]?.name || '')}. Tap to change and hear it">${I.speaker}<span data-soundname>${E(core.SOUNDS[F.sound]?.name || soundIds[0])}</span></button></div>
        <div class="abox__row"><span class="abox__l"><b>Ring until I respond</b><small data-ringhelp>${F.ringUntil ? 'Keeps ringing for 5 minutes' : 'Gives up after 1 minute'}</small></span>
          <button type="button" class="switch" role="switch" data-act="ring" data-fid="ring" aria-checked="${F.ringUntil}" aria-label="Ring until I respond"></button></div>
      </div>
    </div>
    ${id ? `<div class="delzone" data-del>${delHtml(F)}</div>` : ''}
  </form>
  <footer class="ffoot foot-cta"><button type="submit" form="medform" class="btn btn--red save sq" data-save data-fid="save">${id ? 'Save changes' : 'Run the listing'}</button></footer>
</div>`;
  const r = el.querySelector('.app'), form = r.querySelector('form');
  let session = null;   // the chip added by the current time-picker session
  let failing = false;  // the Fact check currently says no

  const $ = s => r.querySelector(s);
  const show = (s, on) => { const n = $(s); if (n) n.hidden = !on; };
  const refreshProof = () => {
    $('[data-proofname]').textContent = F.name.trim() || 'Your headline here';
    $('[data-proofline]').textContent = proofLine(F);
  };
  const refreshEvery = () => {
    $('[data-ev]').textContent = F.every.n;
    const u = $('[data-unit]'), uw = F.every.unit === 'h' ? (F.every.n === 1 ? 'hour' : 'hours') : 'min';
    u.textContent = uw; u.setAttribute('aria-label', `Unit: ${F.every.unit === 'h' ? 'hours' : 'minutes'}. Tap to switch`);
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
    const ok = amtOk(F), mx = parseAmt(F.max), a = parseAmt(F.amt);
    $('[data-limsum]').textContent = limSum(F);
    const maxIn = $('#f-max');
    maxIn.disabled = !ok;
    $('[data-limunit]').textContent = ok ? `${unitWord(F.unit)} in 24 h` : 'Pick an amount and unit first';
    show('#h-max', ok);
    if (!ok) { maxIn.classList.remove('is-bad'); show('#e-max', false); }
    show('#e-maxlow', ok && mx > 0 && a > 0 && mx < a - 1e-9);
    r.querySelectorAll('input[name="gap"]').forEach(i => { i.checked = Number(i.value) === F.minGap; });
  };
  const refreshApart = focusSel => {
    $('[data-apart]').innerHTML = apartHtmlBox(F, id);
    if (focusSel) ($(focusSel) || $('[data-act="lims"]'))?.focus({ preventScroll: true });
  };
  const refreshFoot = () => {
    const btn = $('[data-save]'), note = $('#save-note');
    if (failing && !note) {
      btn.insertAdjacentHTML('beforebegin', '<p class="ffoot__note" id="save-note">These times break your limits. You can still save.</p>');
      btn.setAttribute('aria-describedby', 'save-note');
    } else if (!failing && note) { note.remove(); btn.removeAttribute('aria-describedby'); }
    btn.textContent = failing ? 'Save anyway' : id ? 'Save changes' : 'Run the listing';
  };
  const refreshChk = () => {
    const box = $('[data-chkbox]'), model = chkModel(F);
    failing = !!model;
    let html = '', fresh = false;
    if (FORM.chkOk && !model) {
      html = `<div class="chk chk--ok" data-chk><span class="stamp stamp--v is-new">VERIFIED</span><p class="chk__okt">${E(FORM.chkOk)}</p>
        <button type="button" class="chip sq" data-act="unfix" data-fid="unfix">Put my times back</button></div>`;
    } else if (model) {
      FORM.chkOk = null;
      html = `<div class="chk" data-chk><span class="k chk__k">Fact check</span><p class="chk__t pd">${model.onlyApart ? 'These times crowd another med.' : 'These times break your limits.'}</p>
        ${model.lines.map(l => `<p class="chk__f">${l}</p>`).join('')}
        ${model.sug ? `<div class="chk__fix"><button type="button" class="chip chip--ink sq" data-act="fixit" data-fid="fixit" aria-describedby="chk-sug">Fix it for me</button>
          <span class="help" id="chk-sug">Makes it ${model.sug.join(', ')}</span></div>` : ''}</div>`;
    }
    if (box.dataset.html !== html) {
      fresh = !box.dataset.html;
      box.innerHTML = html; box.dataset.html = html;
      if (html && fresh && !rm()) box.firstElementChild.classList.add('rise');
    }
    refreshFoot();
  };
  const refresh = () => { refreshEvery(); refreshLims(); refreshChk(); refreshProof(); };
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
      if (name === 'form') { F.form = v; refreshProof(); }
      if (name === 'mode') {
        F.mode = v; showMode();
        if (v === 'asneeded' && !FORM.autoLims) { FORM.autoLims = true; setLimsOpen(true); }
        edited();
      }
      if (name === 'ends') { F.endOn = v === 'date'; show('[data-wrap="end"]', F.endOn); $('[data-endhelp]').textContent = ENDS_HELP(F.endOn); }
      if (name === 'remind') { F.remind = v; $('[data-remindhelp]').textContent = REMIND_HELP[v]; show('[data-wrap="alarm"]', v === 'alarm'); }
      return;
    }
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'colour') {
      F.color = t.dataset.c;
      r.querySelectorAll('[data-act="colour"]').forEach(b => b.setAttribute('aria-pressed', String(b === t)));
      $('.proof__ink').style.setProperty('--c', F.color); replay($('[data-proof]'), 'press');   // A2: the Proof re-prints
    } else if (act === 'rmtime') {
      const v = t.dataset.t; session = null;
      F.times = F.times.filter(x => x !== v); renderChips(); edited();
      $('[data-act="addtime"]')?.focus({ preventScroll: true });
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
      const oid = $('#f-apmed')?.value, g = Number($('#f-apgap')?.value);
      if (!oid || !core.APART_GAPS.includes(g) || F.apart.some(x => x.id === oid)) return;
      F.apart = [...F.apart, { id: oid, gap: g }]; F.apPick = ''; F.apGap = g;
      refreshApart('[data-act="apadd"]'); replay($(`[data-fid="aprm-${CSS.escape(oid)}"]`)?.closest('li'), 'press');
      say(`Rule added: ${core.gapText(g)} from ${core.medById(oid)?.name || 'that med'}.`);
      edited();
    } else if (act === 'aprm') {
      const oid = t.dataset.id, nm = core.medById(oid)?.name || 'that med';
      F.apart = F.apart.filter(x => x.id !== oid);
      refreshApart('#f-apmed'); say(`Rule removed: ${nm}.`);
      edited();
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
      $('[data-ringhelp]').textContent = F.ringUntil ? 'Keeps ringing for 5 minutes' : 'Gives up after 1 minute';
    } else if (act === 'askdel') { FORM.confirmDel = true; $('[data-del]').innerHTML = delHtml(F); $('[data-act="keep"]').focus(); }
    else if (act === 'keep') { FORM.confirmDel = false; $('[data-del]').innerHTML = delHtml(F); $('[data-act="askdel"]').focus(); }
    else if (act === 'dodel') {
      const name = med.name; FORM.key = ''; FORM.confirmDel = false;
      core.removeMed(id); ctx.go('#/meds'); toast(`${name} is pulled from the paper.`);
    }
  });
  r.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'f-name') { F.name = t.value; refreshProof(); if (t.value.trim()) { t.classList.remove('is-bad'); t.removeAttribute('aria-invalid'); show('#e-name', false); } }
    else if (t.id === 'f-note') { F.note = t.value; refreshProof(); }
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
  });
  r.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'f-unit' && F.unit !== t.value) { F.unit = t.value; edited(); }
    else if (t.name === 'gap' && F.minGap !== Number(t.value)) { F.minGap = Number(t.value); edited(); }
    else if (t.id === 'f-apmed') F.apPick = t.value;
    else if (t.id === 'f-apgap') F.apGap = Number(t.value);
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
      if (inputSel) { const n = $(inputSel); n?.classList.toggle('is-bad', on); if (on) n?.setAttribute('aria-invalid', 'true'); else n?.removeAttribute('aria-invalid'); }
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
      replay($('[data-save]'), 'shake');   // A9
      if (bad.includes('#f-max') && !F.limsOpen) setLimsOpen(true);
      const first = $(bad[0]); first?.scrollIntoView({ block: 'center', behavior: rm() ? 'auto' : 'smooth' });
      if (first?.matches('input, select')) first.focus({ preventScroll: true });
      else (bad[0] === '#e-times' ? $('[data-act="addtime"]') : bad[0] === '#e-days' ? $('[data-act="day"]') : null)?.focus({ preventScroll: true });
      return;
    }
    const data = formData(F), stillFailing = !!chkModel(F);
    if (!core.ringing.length) core.stopSound();
    if (F.sound !== core.S.settings.sound && core.SOUNDS[F.sound]) core.setSetting('sound', F.sound);
    core.upsertMed(data, id || undefined);
    FORM.key = '';
    ctx.go(FORM.returnTo);
    toast(stillFailing ? 'Saved. Your limits still say no to these times.' : id ? 'Corrections filed.' : `${data.name} is on the listings.`);
  });
  return { destroy() { if (!core.ringing.length) core.stopSound(); } };
}
function delHtml(F) {
  if (!FORM.confirmDel) return `<button type="button" class="btn btn--danger sq" data-act="askdel" data-fid="askdel">Delete this medication</button>`;
  return `<div class="confirm" role="alert"><p>Pull <b>${E(F.name || 'this medication')}</b> from the paper? Its alarms go with it, and its past doses leave Stats.</p>
    <div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="keep" data-fid="keep">Keep it</button><button type="button" class="btn btn--sm btn--redfill sq" data-act="dodel" data-fid="dodel">Delete</button></div></div>`;
}

// =====================================================================
// D04 MY MEDS: "Section B"
// =====================================================================
const MEDS = { confirm: null };
const pageMeds = page('meds', (el, arg, re) => {
  if (!re) MEDS.confirm = null;
  const meds = core.S.meds, today = core.ymd(new Date());
  const act = meds.filter(m => !core.isGraduated(m, today)), grad = meds.filter(m => core.isGraduated(m, today));
  const nap = act.filter(m => m.paused).length;
  const card = (m, i) => {
    const conf = MEDS.confirm === m.id, hid = `med-${E(m.id)}`;
    const dose = [core.doseText(m), m.form].filter(Boolean).join(' \u00b7 ');
    const sched = m.mode === 'asneeded' ? 'As needed' : `${core.scheduleText(m)} \u00b7 ${core.daysText(m.days)}`;
    return `<article class="card mcard${m.paused ? ' card--nap' : ''}${re ? '' : ' press'}" data-med="${E(m.id)}" aria-labelledby="${hid}"${re ? '' : ` style="animation-delay:${Math.min(i, 10) * 60}ms"`}>
      <div class="mcard__top">${ink(m.color, 'mcard__ink')}<h2 class="mcard__name pd" id="${hid}">${E(m.name)}</h2><span class="tg ${m.paused ? 'tg--nap' : 'tg--on'}">${m.paused ? 'Napping' : 'Active'}</span></div>
      ${dose ? `<p class="ln"><b>${E(dose)}</b></p>` : ''}
      <p class="ln">${I.clock}<span>${E(sched)}</span></p>
      ${limText(m) ? `<p class="ln">${I.shield}<span>${E(limText(m))}</span></p>` : ''}
      ${m.note ? `<p class="ln ln--i">${E(m.note)}</p>` : ''}
      ${m.end ? `<p class="ln ln--soft">Last day: ${E(fmtDate(m.end))}</p>` : ''}
      ${conf ? `<div class="confirm mcard__conf" role="alert"><p>Say goodbye to <b>${E(m.name)}</b>? Its alarms leave with it, and its past doses leave Stats.</p>
          <div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">Keep it</button><button type="button" class="btn btn--sm btn--redfill sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">Remove</button></div></div>`
        : `<div class="strip"><a class="ac sq" href="#/edit/${encodeURIComponent(m.id)}" aria-label="Edit ${E(m.name)}" data-fid="edit-${E(m.id)}">Edit</a>
          <button type="button" class="ac sq" data-act="nap" data-id="${E(m.id)}" data-fid="nap-${E(m.id)}" aria-label="${m.paused ? 'Wake up' : 'Nap'} ${E(m.name)}">${m.paused ? 'Wake up' : 'Nap'}</button>
          <button type="button" class="ac ac--red sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="Remove ${E(m.name)}">Remove</button></div>`}
    </article>`;
  };
  const archRow = m => `<div class="arch" data-med="${E(m.id)}"><div class="arch__row"><span class="arch__sq" aria-hidden="true"></span>
      <div class="arch__txt"><b class="pd">${E(m.name)}</b><span>${E([core.doseText(m), `Finished ${fmtDate(m.end)}`].filter(Boolean).join(' \u00b7 '))}</span></div>
      ${MEDS.confirm === m.id ? '' : `<button type="button" class="xbtn sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="Clear ${E(m.name)} from the archive">${I.x}</button>`}</div>
      ${MEDS.confirm === m.id ? `<div class="confirm" role="alert"><p>Clear <b>${E(m.name)}</b> from the archive? Its past doses leave Stats too.</p><div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">Keep it</button><button type="button" class="btn btn--sm btn--redfill sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">Clear</button></div></div>` : ''}</div>`;
  el.innerHTML = `<div class="app">
    ${secHead({ section: 'Section B', title: 'My meds' })}
    <div class="page turn${re ? '' : ' turn-in'}" data-scroll>
      ${act.length ? `<p class="k sum">${act.length - nap} running \u00b7 ${nap} napping</p>${act.map(card).join('')}`
        : `<div class="emptybox"><p class="pd emptybox__t">No listings on file.</p><p class="deck">The classifieds are empty. Place your first med and it runs here.</p></div>`}
      <a class="wanted sq" href="#/add" data-fid="wanted"><b class="k">Wanted:</b> place a new listing</a>
      ${grad.length ? `<div class="k rulehd"><span>The archive</span><span>Graduated</span></div>${grad.map(archRow).join('')}<p class="fine">Their history stays in Stats until you clear them.</p>` : ''}
    </div>${nav('meds')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, m = core.medById(id); if (!m) return;
    const redraw = focusSel => { ctx.go('#/meds'); if (focusSel) el.querySelector(focusSel)?.focus(); };
    if (t.dataset.act === 'nap') {
      core.setPaused(id, !m.paused);
      toast(m.paused ? `${m.name} is napping. No alarms until you wake it.` : `${m.name} is back on the listings.`);
    } else if (t.dataset.act === 'ask') { MEDS.confirm = id; redraw(`[data-fid="keep-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'keep') { MEDS.confirm = null; redraw(`[data-fid="ask-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'remove') {
      MEDS.confirm = null;
      const node = t.closest('[data-med]');
      const done = () => { core.removeMed(id); toast(core.isGraduated(m) ? `${m.name} is cleared from the archive.` : `${m.name} is pulled from the paper.`); el.querySelector('[data-fid="wanted"]')?.focus({ preventScroll: true }); };
      if (rm() || !node) return done();
      cut(node).then(done, done);
    }
  });
});

// =====================================================================
// D05 STATS: "The figures"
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
  if (rm()) { el.textContent = to + '%'; return; }
  const t0 = performance.now();
  const step = t => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e) + '%'; if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step);
  setTimeout(() => { el.textContent = to + '%'; }, ms + 250);
}
const pageStats = page('stats', (el, arg, re) => {
  function draw(anim, fromI) {
    const now = new Date(), wk = STATS.days === 7, R = core.rangeStats(STATS.days, now);
    const todayAll = core.dosesFor(now).length;
    let bars;
    if (wk) {
      bars = R.rows.map((r, j) => {
        const isToday = j === R.rows.length - 1;
        return { label: r.date.toLocaleDateString('en-GB', { weekday: 'narrow' }), full: r.date.toLocaleDateString('en-GB', { weekday: 'long' }), taken: r.taken, total: r.total, sched: isToday ? todayAll : r.total, isToday };
      });
    } else {
      bars = [0, 1, 2, 3].map(w => {
        const rows = R.rows.slice(w * 7, w * 7 + 7), isToday = w === 3;
        const taken = rows.reduce((a, r) => a + r.taken, 0), total = rows.reduce((a, r) => a + r.total, 0);
        return { label: `W${w + 1}`, full: isToday ? 'This week' : `Week of ${rows[0].date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`, taken, total, sched: total + (isToday ? todayAll - rows[6].total : 0), isToday };
      });
    }
    const rate = R.rate === null ? null : Math.round(R.rate * 100);
    const st = core.streak(now), best = bestStreak(now);
    const per = core.perMed(STATS.days, now);
    const i = wk ? 0 : 1;
    el.innerHTML = `<div class="app">
      ${secHead({ section: 'Section C', title: 'The figures' })}
      <div class="page turn${anim === 'intro' ? ' turn-in' : ''}" data-scroll>
      <div class="seg" role="group" aria-label="Period" data-seg="period" style="--n:2;--i:${fromI ?? i}"><span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" data-v="7" data-fid="p7" aria-pressed="${wk}">This week</button><button type="button" data-v="28" data-fid="p28" aria-pressed="${!wk}">Last 4 weeks</button></div>
      <div class="figs">
        <div class="figs__rate"><p class="k">Taken rate</p><p class="big pd" data-rate>${rate === null ? '--' : (anim && !rm() ? '0%' : rate + '%')}</p>
          <p class="cap">${R.total ? `${R.taken} of ${R.total} due doses taken. Later today is not counted as missed.` : 'No doses due yet. Later today is not counted as missed.'}</p></div>
        <div class="inverse figs__streak"><p class="k">Streak</p><p class="pd figs__n">${st}</p><p class="cap">${st === 1 ? 'day' : 'days'} running.<br>Best so far: ${best}.</p></div>
      </div>
      <p class="k chart__t">${wk ? 'Day by day' : 'Week by week'}</p>
      <div class="bars${wk ? '' : ' bars--4'}">${bars.map((b, j) => {
        const future = b.isToday && b.total === 0 && b.sched > 0, none = !b.sched && !b.total;
        const v = b.total ? b.taken / b.total : 0, full = b.total && b.taken === b.total;
        const tip = `${b.full}: ${none ? 'no doses' : future ? 'still to come' : `${b.taken} of ${b.total} taken${b.isToday && wk ? ', today so far' : ''}`}`;
        return `<div class="bar"><div class="track${future ? ' track--future' : ''}" role="img" aria-label="${E(tip)}">${v > 0 ? `<span class="fill ${full ? 'fill--full' : 'fill--part'}${anim ? ' grow' : ''}" style="--v:${v};animation-delay:${j * 70}ms"></span>` : ''}</div>
          <span class="bar__lbl pd${b.isToday ? ' is-today' : ''}" aria-hidden="true">${E(b.label)}</span><span class="bar__n" aria-hidden="true">${none || future ? '-' : `${b.taken}/${b.total}`}</span></div>`;
      }).join('')}</div>
      <div class="legend"><span><i class="lg1"></i>All taken</span><span><i class="lg2"></i>Some missed</span><span><i class="lg3"></i>Still to come</span></div>
      <p class="k rulehd">By medication</p>
      ${per.length ? per.map((p, j) => { const v = p.total ? p.taken / p.total : 0; return `<div class="pm">
          <div class="pm__top">${ink(p.med.color)}<b class="pm__name">${E(p.med.name)}</b><span class="pm__n">${p.taken} of ${p.total}</span></div>
          <div class="track htrack" role="img" aria-label="${E(`${p.med.name}: ${p.taken} of ${p.total} taken`)}">${v > 0 ? `<span class="hfill ${v >= 1 ? 'fill--full' : 'hfill--part'}${anim ? ' grow' : ''}" style="--v:${v};animation-delay:${300 + j * 70}ms"></span>` : ''}</div></div>`; }).join('')
        : '<p class="help">Nothing counted yet. Doses show up here once they are due.</p>'}
      ${core.S.meds.some(m => m.mode === 'asneeded') ? `<p class="fine">As-needed meds aren't scored. They have no schedule to keep.</p>` : ''}
      <p class="fine fine--c">Counted on this phone only. Nobody else reads this column.</p>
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
// D06 SETTINGS + first-run WELCOME + THEMES: "Section D"
// =====================================================================
const SET = { calOpen: false, howOpen: false, confirm: null, file: null, seen: null, ding: false };
function setupState() {
  const perm = core.notifPermission();
  return { perm, notif: perm === 'granted', installed: ctx.standalone() || !!ui.installed, tested: !!ui.tested };
}
function setupHtml() {
  const s = setupState(), done = [s.notif, s.installed, s.tested], n = done.filter(Boolean).length;
  const was = SET.seen; SET.seen = done;
  const stamp = (i, txt) => done[i] ? `<span class="stamp${was && !was[i] ? ' is-new' : ''}">${txt}</span>` : '';
  let notifBody;
  if (s.perm === 'granted') notifBody = `<p>Your phone and browser still have the final say, so keep Pillbell's notifications allowed.</p><div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="notif" data-fid="notif">Allowed</button></div>`;
  else if (s.perm === 'default') notifBody = `<p>Your phone and browser have the final say. If they block us, alarms only ring while Pillbell is open.</p><div class="btn-row"><button type="button" class="btn btn--sm btn--inks sq" data-act="notif" data-fid="notif">Allow reminders</button></div>`;
  else if (s.perm === 'denied') notifBody = `<p>Blocked. To fix it: open your browser settings, Site settings, Notifications, and allow Pillbell.</p>`;
  else notifBody = ctx.isIOS && !ctx.standalone()
    ? `<p>On iPhone, reminders only work once Pillbell is on your home screen. Do step 2 first, then open Pillbell from its icon.</p>`
    : `<p>This browser can't show notifications, so alarms only ring while Pillbell is open.</p>`;
  let installBody;
  if (ctx.standalone()) installBody = `<p>Pillbell is on your home screen. It rings more reliably from there.</p>`;
  else {
    installBody = `<p>It rings more reliably from there, and opens like an app.</p>
      <div class="btn-row">${ctx.canInstall() ? `<button type="button" class="btn btn--sm btn--inks sq" data-act="install" data-fid="install">Install Pillbell</button>` : ''}
      <button type="button" class="btn btn--sm${s.installed || ctx.canInstall() ? '' : ' btn--inks'} sq" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}" aria-controls="how-steps">${SET.howOpen ? 'Hide the steps' : 'Show me how'}</button></div>
      <div id="how-steps"${SET.howOpen ? '' : ' hidden'}><p class="howto">iPhone: tap Share, then Add to Home Screen.<br>Android: tap the menu, then Install app.</p>
      ${s.installed ? '' : `<div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="didit" data-fid="didit">I've done it</button></div>`}</div>`;
  }
  const at = core.nextDose()?.d.time || '08:00';
  return `<section class="setup" aria-labelledby="setup-h"><div class="setup__hd"><h2 class="k" id="setup-h">Getting set up</h2><span class="k" role="status">${n} of 3</span></div>
    <div class="rw"><div class="rw__hd"><b class="pd">1.</b><h3>Allow reminders</h3>${stamp(0, 'ON')}</div>${notifBody}</div>
    <div class="rw"><div class="rw__hd"><b class="pd">2.</b><h3>Put Pillbell on your home screen</h3>${stamp(1, 'DONE')}</div>${installBody}</div>
    <div class="rw rw--last"><div class="rw__hd"><b class="pd">3.</b><h3>Test the ding</h3>${stamp(2, 'HEARD IT')}</div>
      <p>Hear the alarm sound now, so ${at} is no surprise.</p>
      <div class="btn-row"><button type="button" class="btn btn--sm${s.tested ? '' : ' btn--inks'} sq" data-act="ding" data-fid="ding">${I.bell}${s.tested ? 'Ding again' : 'Ding me now'}</button><button type="button" class="btn btn--sm sq" data-act="fullalarm" data-fid="fullalarm">See the full alarm</button></div></div>
  </section>`;
}
async function setupAction(act, t, redraw) {
  if (act === 'notif') {
    if (core.notifPermission() === 'granted') { toast('Reminders are already on.'); return true; }
    const p = await core.askNotify();
    if (p === 'granted') { core.scheduleAhead(); toast('Reminders are on.'); }
    else if (p === 'denied') toast('Reminders are blocked. Pillbell rings while it is open.');
    redraw('notif');
  } else if (act === 'install') { await ctx.install(); redraw(); }
  else if (act === 'how') { SET.howOpen = !SET.howOpen; redraw('how'); }
  else if (act === 'didit') { ui.installed = true; saveUi(); SET.howOpen = false; redraw('how'); }
  else if (act === 'ding') {
    if (!core.ringing.length) core.startSound(3);
    ui.tested = true; saveUi(); redraw('ding');
    replay(document.querySelector('[data-fid="ding"] .bellic'), 'ding');   // A14
  } else if (act === 'fullalarm') { ui.tested = true; saveUi(); core.testAlarm(); }
  else return false;
  return true;
}
const PRIVACY = `<div class="inverse privacy"><b class="pd">Everything stays on this phone.</b><p>No account, no cloud, no tracking.</p></div>
  <p class="fine">Pillbell is a reminder, not medical advice. Follow your prescriber's instructions.</p>`;

const pageSettings = page('settings', (el, arg, re) => {
  let alive = true;
  if (!re) { SET.confirm = null; SET.file = null; SET.seen = null; }
  function draw(intro, focusFid) {
    if (!alive) return;
    const S = core.S.settings, theme = ctx.THEMES.find(t => t.id === S.theme) || ctx.THEMES[0];
    const conf = SET.confirm;
    el.innerHTML = `<div class="app">
      ${secHead({ section: 'Section D', title: 'Settings', deck: "The editor's desk." })}
      <div class="page turn${intro ? ' turn-in' : ''}" data-scroll>
      ${setupHtml()}
      <h2 class="k sh" id="snd-l">Alarm sound</h2>
      <div class="chips" role="radiogroup" aria-labelledby="snd-l">${Object.entries(core.SOUNDS).map(([id, s]) => `<label class="chip chip--radio sq"><input class="sr-only" type="radio" name="sound" value="${id}" data-fid="snd-${id}"${S.sound === id ? ' checked' : ''}>${E(s.name)}</label>`).join('')}</div>
      <p class="help">Tap one to hear it.</p>
      <h2 class="k sh" id="snz-l">Snooze length</h2>
      <div class="chips" role="radiogroup" aria-labelledby="snz-l">${[5, 10, 15, 30].map(n => `<label class="chip chip--radio sq"><input class="sr-only" type="radio" name="snooze" value="${n}" data-fid="snz-${n}"${S.snooze === n ? ' checked' : ''}>${n} min</label>`).join('')}</div>
      <p class="help">How long "more minutes" waits before ringing again.</p>
      <h2 class="k sh">Backup alarm</h2>
      <div class="rw"><h3>Add all doses to your calendar</h3><p>Downloads a .ics file. Calendar alerts ring even when the phone is locked, when Pillbell's own alarm may not.</p>
        <div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="ics" data-fid="ics">Get the calendar file</button></div>
        <details class="cal"${SET.calOpen ? ' open' : ''} data-cal><summary class="cal__s" data-fid="calhelp"><span>Keep it in its own calendar</span>${I.down}</summary>
          <div class="cal__b">
            <p>Every event is labelled Pillbell, so one search finds them all.</p>
            <p><b class="k">iPhone</b> In Calendar, tap Calendars, Add Calendar, name it Pillbell. Open the file, tap Add All and choose Pillbell. To remove everything, delete that calendar.</p>
            <p><b class="k">Android</b> On calendar.google.com: Settings, Add calendar, Create new calendar named Pillbell. Then Import &amp; export, pick the file and choose Pillbell. Set that calendar's default notification to 0 minutes so each dose alerts you. To remove everything, delete that calendar.</p>
            <p class="cal__x">Changed your meds? Delete the Pillbell calendar and import the new file.</p>
          </div></details></div>
      <h2 class="k sh">Your data</h2>
      <div class="rw"><h3>Save a backup file</h3><p>Keep it somewhere safe, or move it to a new phone.</p>
        <div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="export" data-fid="export">Save backup</button></div></div>
      <div class="rw"><h3>Restore a backup file</h3><p>Replaces the meds and history on this phone.</p>
        ${conf === 'import' && SET.file ? `<div class="confirm" role="alert"><p>Replace ${plural(core.S.meds.length, 'medication')} and all history on this phone with "${E(SET.file.name)}"? This can't be undone.</p>
          <div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="cancel" data-fid="keepmine">Keep mine</button><button type="button" class="btn btn--sm btn--redfill sq" data-act="doimport" data-fid="doimport">Replace</button></div></div>`
          : `<div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="import" data-fid="import">Choose a file</button></div>`}
        <input type="file" accept="application/json,.json" data-file hidden></div>
      <div class="rw"><h3>Erase everything</h3><p>Removes every medication, the history and these settings from this phone.</p>
        ${conf === 'wipe' ? `<div class="confirm" role="alert"><p>Erase everything Pillbell knows? This can't be undone. Save a backup first if you might want it back.</p>
          <div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="cancel" data-fid="keepall">Keep it all</button><button type="button" class="btn btn--sm btn--redfill sq" data-act="dowipe" data-fid="dowipe">Erase</button></div></div>`
          : `<div class="btn-row"><button type="button" class="btn btn--sm btn--danger sq" data-act="wipe" data-fid="wipe">Erase everything</button></div>`}</div>
      <h2 class="k sh">Look</h2>
      <a class="linkrow sq" href="#/themes" data-fid="themes"><span><b class="pd">Theme: ${E(theme.name)}</b><span>Pick the look you like.</span></span>${I.chev}</a>
      ${PRIVACY}
    </div>${nav('settings')}</div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.querySelector('[data-cal]').addEventListener('toggle', e => { SET.calOpen = e.target.open; });
    r.querySelector('[data-file]').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      SET.file = f; SET.confirm = 'import'; draw(false, 'keepmine');
    });
    r.addEventListener('change', e => {
      const t = e.target;
      if (t.name === 'snooze' && Number(t.value) !== core.S.settings.snooze) core.setSetting('snooze', Number(t.value));
    });
    r.addEventListener('click', async e => {
      const rad = e.target.closest('input[name="sound"]');
      if (rad) { if (core.S.settings.sound !== rad.value) core.setSetting('sound', rad.value); if (!core.ringing.length) core.startSound(3, rad.value); return; }
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, t, f => draw(false, f))) return;
      if (act === 'ics') { if (core.exportIcs()) toast('Calendar file saved. Open it to add the doses.'); else toast('Nothing to add yet. Place a listing first.'); }
      else if (act === 'export') { core.exportBackup(); toast('Backup saved to your downloads.'); }
      else if (act === 'import') { const f = r.querySelector('[data-file]'); f.value = ''; f.click(); }
      else if (act === 'cancel') { const was = SET.confirm; SET.confirm = null; SET.file = null; draw(false, was === 'wipe' ? 'wipe' : 'import'); }
      else if (act === 'doimport') {
        const f = SET.file; SET.confirm = null; SET.file = null;
        try {
          await core.importBackup(f);
          core.setSetting('onboarded', true);
          toast(`Backup restored: ${plural(core.S.meds.length, 'medication')}.`);
          if (core.S.settings.theme !== 'dailydose') ctx.setTheme(core.S.settings.theme);
        } catch (err) { toast("That file isn't a Pillbell backup."); draw(false, 'import'); }
      } else if (act === 'wipe') { SET.confirm = 'wipe'; draw(false, 'keepall'); }
      else if (act === 'dowipe') {
        SET.confirm = null; ui = {}; saveUi(); core.wipe();
        // a fresh start keeps the paper the person picked
        if (core.S.settings.theme !== 'dailydose') core.setSetting('theme', 'dailydose');
        ctx.go('#/welcome'); toast('Everything erased. Fresh edition.');
      }
    });
  }
  draw(!re);
  return { destroy() { alive = false; if (!core.ringing.length) core.stopSound(); } };
});

const pageWelcome = page('welcome', (el, arg, re) => {
  let alive = true;
  if (!re) SET.seen = null;
  function draw(intro, focusFid) {
    if (!alive) return;
    el.innerHTML = `<div class="app">
      ${secHead({ section: 'First edition', title: 'Quick setup', deck: 'Three quick jobs and the presses are ready to roll.' })}
      <div class="page turn${intro ? ' turn-in' : ''}" data-scroll>${setupHtml()}${PRIVACY}</div>
      <footer class="wfoot foot-cta"><button type="button" class="btn btn--red sq" data-act="first" data-fid="first">Place your first listing</button>
        <button type="button" class="skip sq" data-act="skip" data-fid="skip">Skip for now</button></footer></div>`;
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
    ${secHead({ section: 'Section D', title: 'Themes', deck: 'Same pills, same alarms, a different paper. Your data stays put.', back: ['#/settings', 'Back to Settings'] })}
    <div class="page turn${re ? '' : ' turn-in'}" data-scroll>
    ${ctx.THEMES.map((t, i) => {
      const sw = t.swatch || [], on = t.id === cur || (!ctx.THEMES.some(x => x.id === cur && x.ready) && i === 0);
      return `<article class="tcard${on ? ' is-cur' : ''}${re ? '' : ' press'}" style="animation-delay:${Math.min(i, 10) * 60}ms"${on ? ' aria-current="true"' : ''}>
        <div class="tprev" aria-hidden="true" style="background:${E(sw[0] || '#fff')}"><i class="t1" style="background:${E(sw[1] || '#1A1A1A')}"></i><i class="t2" style="background:${E(sw[2] || '#B3261E')}"></i>
          <i class="t3" style="background:${E(sw[3] || '#2945A0')}"></i><i class="t4" style="background:${E(sw[4] || '#F4D35E')}"></i></div>
        <div class="tcard__b"><h2 class="pd">${E(t.name)}</h2><p>${E(t.tagline || '')}</p>
          ${on ? '<span class="k inprint">In print</span>' : t.ready
            ? `<button type="button" class="btn btn--sm btn--inks sq" data-act="wear" data-id="${E(t.id)}" data-fid="wear-${E(t.id)}">Wear this one</button>`
            : `<button type="button" class="btn btn--sm btn--soon" disabled>Coming soon</button>`}</div>
      </article>`;
    }).join('')}
  </div>${nav('settings')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act="wear"]'); if (!t) return;
    hideSlip(); slipEl?.remove(); slipEl = null; live?.remove(); live = null;
    ctx.setTheme(t.dataset.id);
    ctx.toast('New look on. Same news.');
  });
});

// =====================================================================
// D03 ALARM: "Special edition" (inside #ring)
// =====================================================================
let ringObs = null;
function clearResult() { document.querySelectorAll('.dd-result').forEach(n => n.remove()); }
function showResult({ k, title, text, stamp }) {
  clearResult();
  const r = document.createElement('div');
  r.className = 'dd-result'; r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-labelledby', 'res-t');
  r.innerHTML = `<div class="dd-result__in">${stamp ? '<div class="dd-result__stamp"><span class="stamp stamp--big">TAKEN</span></div>' : ''}
    <p class="k dd-result__k">${E(k)}</p><h2 class="pd dd-result__t" id="res-t" role="status">${E(title)}</h2>
    <p class="dd-result__x">${E(text)}</p>
    <button type="button" class="btn btn--ink btn--big sq" data-back>Back to today</button></div>`;
  setMeta(META);
  let tm;
  const close = goToday => { clearTimeout(tm); r.remove(); if (goToday) ctx.go('#/today'); };
  r.querySelector('[data-back]').addEventListener('click', () => close(true));
  r.addEventListener('keydown', e => { if (e.key === 'Escape') close(false); });
  document.body.append(r);
  r.querySelector('[data-back]').focus();
  tm = setTimeout(() => { if (r.isConnected) close(false); }, 7000);
}
function alarm(el, c, items) {
  bind(c);
  clearResult();
  HOLD.open?.cancel();
  const list = (items || []).filter(Boolean).map(it => {
    const k = !it.test && guarded(it.med) ? core.checkTake(it.med.id, { skipKey: it.key }) : null;
    return { ...it, hold: k && !k.ok ? k : null };
  });
  if (!list.length) return;
  const n = list.length, test = list.every(i => i.test), first = list[0];
  const snoozeMin = core.S.settings.snooze;
  const shown = list.slice(0, 3), rest = list.slice(3);
  const tick = Array.from({ length: 8 }, (_, i) => `<span>${i % 2 ? 'Extra! Extra!' : "Pill o'clock"}</span>`).join('');
  setMeta(META_ALARM);
  el.innerHTML = `<div class="al ring">
    <div class="al__band" aria-hidden="true"><div class="ticker k">${tick}${tick}</div></div>
    <div class="al__hd">
      <div class="sec__mast"><span class="mast mast--26">The Daily Dose</span><span class="k">Special edition</span></div>
      <div class="al__top"><div class="al__head"><p class="k al__brk">Breaking</p><h1 class="al__h pd">It's pill o'clock.</h1>
        <div class="al__time pd" role="timer" aria-label="Due at ${E(first.time)}">${E(first.time)}</div></div>${I.clockFig}</div>
    </div>
    <div class="al__body">${shown.map((it, i) => {
      const sub = [it.test ? it.med.dose : core.doseText(it.med), it.med.note].filter(Boolean).join(', ');
      let holdP = '';
      if (it.hold) {
        const k = it.hold, mx = k.problems.find(p => p.type === 'max'), gp = k.problems.find(p => p.type === 'gap'), ap = k.problems.find(p => p.type === 'apart');
        const txt = mx ? `That would make ${amt(mx.after, k.unit)} in 24 h, over your ${amt(mx.max, k.unit)} max.`
          : gp ? `Only ${durText(Math.max(1, (Date.now() - gp.last) / 60e3))} since the last one. Your gap is ${core.gapText(gp.gap)}.`
          : ap ? apartPlain(ap) : `Next one OK from ${clockAt(k.nextOk)}.`;
        holdP = `<p class="al__hold" id="al-hold-${i}"><b class="k">Hold up</b> ${E(txt)}</p>`;
      }
      return `<div class="al__card${n > 1 ? ' is-multi' : ''}" style="animation-delay:${i * 80}ms">${ink(it.med.color, 'al__ink')}<div class="al__ct">
        <h2 class="pd">${E(it.med.name)}</h2>${sub || n > 1 ? `<p>${E([sub, n > 1 ? it.time : ''].filter(Boolean).join(', '))}</p>` : ''}${holdP}</div></div>`;
    }).join('')}
    ${n === 1 ? '<p class="al__deck">A glass of water is standing by. The rest of the day can wait thirty seconds.</p>' : ''}
    ${rest.length ? `<p class="al__more">+${rest.length} more on the same page: ${E(rest.map(i => i.med.name).join(', '))}.</p>` : ''}</div>
    <div class="al__acts">
      <button type="button" class="btn btn--ink btn--big sq" data-act="gulp"${shown.some(i => i.hold) ? ` aria-describedby="${shown.map((it, i) => it.hold ? `al-hold-${i}` : '').filter(Boolean).join(' ')}"` : ''}>${n > 1 ? `Gulped all ${n}` : 'Gulped it'}</button>
      <div class="al__row"><button type="button" class="btn sq" data-act="snooze">${snoozeMin} more minutes</button><button type="button" class="btn sq" data-act="skip">${n > 1 ? 'Skip these' : 'Skip this one'}</button></div>
    </div>
  </div>`;
  el.setAttribute('aria-label', test ? 'Test ding' : `Pill o'clock: ${list.map(i => i.med.name).join(', ')}`);
  ringObs?.disconnect();
  ringObs = new MutationObserver(() => { if (el.hidden) { ringObs.disconnect(); ringObs = null; setMeta(META); } });
  ringObs.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  const box = el.querySelector('.al');
  // Take doses off the ringing list without logging them: they stay DUE on the listings and do not ring again.
  const release = keys => { core.snooze(keys); keys.forEach(k => { delete core.S.snooze[k]; }); core.save(); };
  const whatOf = arr => arr.length > 1 ? plural(arr.length, 'dose') : `${arr[0].med.name} ${arr[0].time}`;
  box.addEventListener('click', async e => {
    const t = e.target.closest('[data-act]'); if (!t || HOLD.open) return;
    box.classList.remove('ring');   // the loops stop on any action
    if (t.dataset.act === 'gulp') {
      const held = list.filter(i => i.hold), ok = list.filter(i => !i.hold);
      const takenRes = arr => ({ k: 'Filed', title: arr.length > 1 ? `All ${arr.length} down.` : 'Dose down.', text: 'Into the record it goes. Back to the crossword.', stamp: true });
      if (!held.length) {
        list.forEach(i => core.answer(i.key, 'taken'));
        showResult(test ? { k: 'Test', title: "That's the ding.", text: 'Test done. Nothing was logged.' } : takenRes(list));
        return;
      }
      core.stopSound(); navigator.vibrate?.(0);   // the person has responded
      const mixed = ok.length > 0;
      const v = await hold({ items: held.map(i => ({ med: i.med, c: i.hold, time: n > 1 ? i.time : '' })), inertEl: box, opener: t,
        primary: mixed ? `Log the other ${ok.length}` : 'Not now', secondary: n > 1 ? `Log all ${n} anyway` : 'Log it anyway' });
      if (!core.ringing.some(k => list.some(i => i.key === k))) return;   // answered elsewhere meanwhile
      const heldWhat = whatOf(held), stay = held.length > 1 ? 'stay' : 'stays';
      if (v === 'secondary') {
        list.forEach(i => core.answer(i.key, 'taken'));
        showResult(takenRes(list));
      } else if (v === 'primary' && mixed) {
        ok.forEach(i => core.answer(i.key, 'taken'));
        release(held.map(i => i.key));
        showResult({ k: 'Filed', title: ok.length > 1 ? `${ok.length} down, ${held.length} held.` : `1 down, ${held.length} held.`, text: `${heldWhat} ${stay} on today's listings. Nothing was logged for ${held.length > 1 ? 'them' : 'it'}.`, stamp: true });
      } else if (!mixed) {
        release(held.map(i => i.key));
        showResult({ k: 'Held', title: held.length > 1 ? 'Holding those.' : 'Holding that one.', text: `${heldWhat} ${stay} on today's listings. Nothing was logged.` });
      }
      // mixed + Escape / scrim: back on the alarm screen, nothing logged yet
    } else if (t.dataset.act === 'snooze') {
      const back = core.hm(new Date(Date.now() + snoozeMin * 60e3));
      core.snooze();
      showResult(test ? { k: 'Test', title: "That's the ding.", text: 'Test done. Nothing was logged.' }
        : { k: 'Snoozed', title: `Back at ${back}.`, text: `${snoozeMin === 10 ? 'Ten' : snoozeMin} more minutes. The presses will wait.` });
    } else if (t.dataset.act === 'skip') {
      core.skip();
      showResult(test ? { k: 'Test', title: "That's the ding.", text: 'Test done. Nothing was logged.' }
        : { k: 'Skipped', title: 'Skipped.', text: 'Logged as skipped. No judgement from the editor.' });
    }
  });
  requestAnimationFrame(() => el.querySelector('[data-act="gulp"]')?.focus({ preventScroll: true }));
}

// ---------- A1 page turn (main.js awaits it before drawing the next page) ----------
function leave(el) {
  if (rm()) return Promise.resolve();
  const pg = el.querySelector('.turn');
  if (!pg) return Promise.resolve();
  pg.style.transformOrigin = 'left center';
  return pg.animate([
    { transform: 'perspective(1200px) rotateY(0)', filter: 'brightness(1)', opacity: 1 },
    { transform: 'perspective(1200px) rotateY(-100deg)', filter: 'brightness(.85)', opacity: .2 }
  ], { duration: 300, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' }).finished.catch(() => {});
}

export default {
  id: 'dailydose',
  fonts: 'https://fonts.googleapis.com/css2?family=UnifrakturMaguntia&family=Playfair+Display:ital,wght@0,700;0,900;1,400;1,700&family=Old+Standard+TT:ital,wght@0,400;0,700;1,400&display=swap',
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
