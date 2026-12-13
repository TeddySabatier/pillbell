// Sun Arc: a smiling sun walks across the day's arc. Each scheduled dose is a dot pinned to the arc
// at its exact time; the sun's position is the current time. As-needed meds sit "Off the arc".
// Source of truth for look, copy and motion: the designer's DESIGN-SPEC.md and artboards A01-A07.
// Data and logic all come from js/core.js; the behaviour mirrors themes/gumball/views.js.

let core, ctx;
const bind = c => { ctx = c; core = c.core; };
const E = s => core.esc(s);
const rm = () => ctx.reduceMotion();
const META_DAY = '#FBEFD9', META_NIGHT = '#1B2440', META_ALARM = '#F26B3A';
const MAIN = new Set(['today', 'meds', 'stats', 'settings', 'themes']);
const OPEN = new Set(['due', 'snoozed', 'upcoming', 'missed']);
const COLOUR_NAMES = { '#FF9A52': 'Tangerine', '#FFD84A': 'Lemon', '#7CCBFF': 'Sky', '#B79CFF': 'Lilac', '#FF8FC7': 'Pink', '#7FE0A8': 'Mint', '#FF6B6B': 'Coral', '#FFFFFF': 'White' };
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const NAVY = '#1B2440', SUN = '#F26B3A', GOLD = '#F2B84B', SKY = '#8FB8E8', CREAM = '#FBEFD9';

// Small UI memory that is not app data (setup steps done). Never leaves the phone.
const LS = 'pillbell.sunarc.ui', LS_CELEB = 'sunarc.celebrated';
let ui = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const saveUi = () => { try { localStorage.setItem(LS, JSON.stringify(ui)); } catch (e) { /* private mode */ } };
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } };

// ---------- helpers ----------
function replay(el, cls) { if (!el || rm()) return; el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); }
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(s + 'T00:00').toLocaleDateString('en-GB', o);
const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
const setMeta = c => { const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = c; };
// The browser bar follows the page (cream by day, navy on Today at night); the alarm overrides it while open.
const META = { base: META_DAY };
const alarmUp = () => !!document.querySelector('.sa-result') || (document.getElementById('ring') && !document.getElementById('ring').hidden);
function setBase(c) { META.base = c; if (!alarmUp()) setMeta(c); }
function nextFrame(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); }
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const fromMin = m => `${core.pad(Math.floor(m / 60) % 24)}:${core.pad(Math.round(m) % 60)}`;
let live = null;
function say(msg) {
  if (!live || !live.isConnected) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); document.body.append(live); }
  live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30);
}

// ---------- amounts, limits ----------
const COUNTABLE = ['tablet', 'capsule', 'drop', 'puff'];
const num = n => String(Math.round(n * 1000) / 1000);
const unitWord = u => COUNTABLE.includes(u) ? u + 's' : u;
const UNIT_LONG = { mg: 'milligrams', mcg: 'micrograms', g: 'grams', ml: 'millilitres', IU: 'international units' };
const unitLong = u => UNIT_LONG[u] || unitWord(u);
const amt = (n, u) => core.amountText(n, u);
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
// Anything that can stop a take: max, gap, or a keep-apart rule (from either side).
const limited = m => !!m && (core.hasLimits(m) || core.apartRules(m.id).length > 0);
const agoAt = t => `${isToday(t) ? 'at' : 'yesterday at'} <b>${core.hm(new Date(t))}</b>`;
const nothingText = c => `Nothing logged. ${hasMax(c) ? 'Room again at' : 'Next one OK from'} ${clockAt(c.nextOk)}.`;

// ---------- icons ----------
const SV = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"${extra}>${d}</svg>`;
const I = {
  today: SV('<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 6v3M5.6 9.6l2 2M18.4 9.6l-2 2"/>'),
  meds: SV('<rect x="3" y="8" width="18" height="8" rx="4"/><path d="M12 8v8"/>'),
  add: SV('<path d="M12 5v14M5 12h14"/>'),
  stats: SV('<path d="M5 20V12M12 20V5M19 20v-8"/>'),
  settings: SV('<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="#FBEFD9"/><circle cx="15" cy="17" r="2.5" fill="#FBEFD9"/>'),
  bell: SV('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>'),
  x: SV('<path d="M6 6l12 12M18 6L6 18"/>'),
  xRed: '<svg class="ic-xred" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2 2l8 8M10 2l-8 8"/></svg>',
  back: SV('<path d="M15 5l-7 7 7 7"/>'),
  chev: SV('<path d="M9 5l7 7-7 7"/>'),
  down: SV('<path d="M6 9l6 6 6-6"/>'),
  shield: SV('<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>'),
  lock: SV('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  sunset: '<svg width="28" height="28" viewBox="-14 -14 28 28" aria-hidden="true" focusable="false"><path d="M-12 6H12M-8 6a8 8 0 0 1 16 0" fill="none" stroke="#1B2440" stroke-width="2"/><path d="M0 -12v4M-9 -6l2.5 2.5M9 -6l-2.5 2.5" stroke="#1B2440" stroke-width="2" stroke-linecap="round"/></svg>',
  speaker: SV('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9a4 4 0 0 1 0 6"/>')
};
// The big sun faces (alarm result, sheet, meds empty state)
const RAYS = r => { const a = r + 8, b = r + 22, c = Math.round(r * .72), d = Math.round(r * .72 + 9); return `M0 -${a}v-${b - a}M0 ${a}v${b - a}M-${a} 0h-${b - a}M${a} 0h${b - a}M${c} ${c}l${d - c} ${d - c}M-${c} -${c}l-${d - c} -${d - c}M${c} -${c}l${d - c} -${d - c}M-${c} ${c}l-${d - c} ${d - c}`; };
const FACE = {
  happy: 'M-14 -8q4 -6 8 0M6 -8q4 -6 8 0M-16 8q16 18 32 0z',
  flat: 'M-14 -6h8M6 -6h8M-8 12h16',
  shrug: 'M-14 -6h8M6 -6h8M-10 14q10 -6 20 0'
};

// ---------- the over-limit sheet: "Hang on, sunshine." ----------
function sheetFacts(c) {
  return c.problems.map(p => p.type === 'max'
    ? `<li><span class="sh__k">MAX</span><span>That would make <b>${E(amt(p.after, c.unit))}</b> in 24 h. Your max is <b>${E(amt(p.max, c.unit))}</b>.</span></li>`
    : p.type === 'gap'
      ? `<li><span class="sh__k">GAP</span><span>Last one was ${agoAt(p.last)}. Your gap is <b>${core.gapText(p.gap)}</b>, so next from <b>${clockAt(p.next)}</b>.</span></li>`
      : p.type === 'apart'
        ? `<li><span class="sh__k">APART</span><span>You logged <b>${E(p.other)}</b> ${agoAt(p.last)}. Keep them <b>${core.gapText(p.gap)}</b> apart, so next from <b>${clockAt(p.next)}</b>.</span></li>`
        : '').join('');
}
const WHOA = { open: null };
const FROWN = `<svg class="sh__sun" width="72" height="72" viewBox="-36 -36 72 72" aria-hidden="true" focusable="false"><path d="M0 -28v-6M0 28v6M-28 0h-6M28 0h6M20 20l4 4M-20 -20l-4 -4M20 -20l4 -4M-20 20l-4 4" stroke="#F2B84B" stroke-width="3.5" stroke-linecap="round"/><circle r="22" fill="#F2B84B"/><path d="M-11 -9l7 2M11 -9l-7 2" stroke="#1B2440" stroke-width="2.5" stroke-linecap="round"/><circle cx="-7" cy="-2" r="2.4" fill="#1B2440"/><circle cx="7" cy="-2" r="2.4" fill="#1B2440"/><path d="M-6 10h12" stroke="#1B2440" stroke-width="2.5" stroke-linecap="round"/></svg>`;
// items: [{med, c}] (c = core.checkTake result). Resolves 'primary' | 'secondary' | 'dismiss'.
function whoa({ items, inertEl, opener, primary = 'Not now', secondary = 'Log it anyway' }) {
  WHOA.open?.cancel();
  return new Promise(done => {
    let fi = 0;
    const html = `<div class="sh" role="alertdialog" aria-modal="true" aria-labelledby="sh-t" aria-describedby="sh-facts">
      <div class="sh__scrim" data-act="dismiss"></div>
      <div class="sh__sheet">
        <div class="sh__hd">${FROWN}
          <div><p class="k sh__eb">Over your limit</p><h2 class="sh__t" id="sh-t">Hang on, sunshine.</h2>
            <p class="sh__sub">The sun's holding ${items.length > 1 ? 'these' : 'this one'}.</p></div>
        </div>
        <div class="sh__body">
          <div id="sh-facts">${items.map(({ med, c }) => `<div class="sh__grp"><p class="sh__med">${medDot(med.color, 16)}<span>${E([med.name, core.doseText(med)].filter(Boolean).join(' '))}</span></p>
            <ul class="sh__facts">${sheetFacts(c).replace(/<li>/g, () => `<li class="rise" style="animation-delay:${200 + 60 * fi++}ms">`)}</ul></div>`).join('')}</div>
          <p class="sh__fine">These are the limits you set from the leaflet or your doctor. If your doctor told you otherwise, you can still log it.</p>
          <button type="button" class="btn btn--navy btn--block btn--lg sq" data-act="primary">${E(primary)}</button>
          <button type="button" class="btn btn--ghost btn--block btn--sm sq sh__any" data-act="secondary">${E(secondary)}</button>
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
const medDot = (c, s = 22) => `<svg class="mdot" width="${s}" height="${s}" viewBox="-11 -11 22 22" aria-hidden="true" focusable="false"><circle r="8.5" fill="${E(c)}" stroke="#1B2440" stroke-width="2"/></svg>`;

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

// ---------- page wrapper: re-render detection, scroll + focus memory ----------
let lastGone = { page: '', t: 0 }, lastMain = 'today';
const memo = { scroll: [], fid: null };
function page(name, fn) {
  return (el, c, arg) => {
    bind(c);
    const re = lastGone.page === name && performance.now() - lastGone.t < 250;
    if (MAIN.has(name)) lastMain = name;
    if (name !== 'today') setBase(META_DAY);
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
const crashHtml = () => `<div class="app"><div class="pg"><h1 class="title">Clouds rolled in.</h1><p class="sub">This page tripped over. Your data is safe.</p><p style="margin-top:16px"><a class="btn btn--sun sq" href="#/today">Back to today</a></p></div></div>`;

const NAV = [['today', 'Today'], ['meds', 'My meds'], ['add', 'Add'], ['stats', 'Stats'], ['settings', 'Settings']];
const nav = active => `<nav class="nv" aria-label="Main">${NAV.map(([id, label]) => id === 'add'
  ? `<a class="nv__add sq" href="#/add" aria-label="Add a medication" data-fid="nav-add"><i>${I.add}</i>Add</a>`
  : `<a href="#/${id}" data-fid="nav-${id}"${id === active ? ' aria-current="page"' : ''}><i>${I[id]}</i>${label}</a>`).join('')}</nav>`;
const hdr = (eb, title, extra = '') => `<header class="phd"><div class="phd__txt"><p class="k">${eb}</p><h1 class="title">${title}</h1>${extra}</div></header>`;

// =====================================================================
// THE ARC: real geometry (DESIGN-SPEC section 6). viewBox 0 0 390 290.
// =====================================================================
const CX = 195, CY = 222, R_TICK = 142, R_DOT = 166, R_SUN = 104, RY = 44, L_ARC = Math.PI * R_DOT;
const ROLL = 240;   // the view day rolls over at 04:00
const f1 = v => Math.round(v * 10) / 10;
const P = (r, a) => [CX + r * Math.cos(a), CY - r * Math.sin(a)];
const pt = p => `${f1(p[0])} ${f1(p[1])}`;
// 1-D isotonic regression (pool adjacent violators): u sorted desired positions -> spaced >= g, clamped to [0, L]
function relax(u, g, L) {
  const blocks = [];
  u.forEach((x, i) => {
    blocks.push({ s: x - i * g, n: 1 });
    while (blocks.length > 1) {
      const a = blocks[blocks.length - 2], b = blocks[blocks.length - 1];
      if (a.s / a.n <= b.s / b.n) break;
      a.s += b.s; a.n += b.n; blocks.pop();
    }
  });
  const hi = Math.max(0, L - (u.length - 1) * g), out = [];
  let i = 0;
  for (const b of blocks) {
    const m = Math.min(hi, Math.max(0, b.s / b.n));
    for (let k = 0; k < b.n; k++, i++) out.push(m + i * g);
  }
  return out;
}
// The arc's time span (6.1): 06:00-22:00, stretched to the hour of the earliest / latest dose before midnight.
function spanOf(ms) {
  let S = 360, E = 1320;
  const day = ms.filter(m => m < 1440).sort((a, b) => a - b);
  if (day.length) {
    S = Math.max(240, Math.min(S, Math.floor(day[0] / 60) * 60));
    E = Math.min(1440, Math.max(E, Math.ceil(day[day.length - 1] / 60) * 60));
  }
  return { S, E };
}
const nightPhi = (m, S, E) => Math.PI * (m - E) / (S + 1440 - E);
const nightP = (m, S, E) => { const f = nightPhi(m, S, E); return [CX + R_TICK * Math.cos(f), CY + RY * Math.sin(f)]; };
// Ticks stay exact; dots make room (6.3). Returns Map key -> geometry.
function arcGeo(doses, S, E) {
  const out = new Map();
  const day = doses.filter(d => d.m < 1440), late = doses.filter(d => d.m >= 1440);
  const n = day.length;
  let g = 22; if (n > 1 && (n - 1) * g > L_ARC) g = L_ARC / (n - 1);
  const dot = Math.min(20, g - 2), dotsOn = n <= 47;
  const th = m => Math.PI * (1 - (m - S) / (E - S));
  const u = day.map(d => (d.m - S) / (E - S) * L_ARC);
  const v = relax(u, g, L_ARC);
  day.forEach((d, k) => {
    const a = th(d.m), a2 = Math.PI * (1 - v[k] / L_ARC), p = P(R_DOT, a2);
    out.set(d.key, {
      x: p[0], y: p[1], r: d.st === 'before' ? dot * .3 : dot / 2, dotsOn,
      tick: `M${pt(P(R_TICK - 5, a))}L${pt(P(R_TICK + 5, a))}`,
      lead: Math.abs(v[k] - u[k]) > 2 ? `M${pt(P(R_TICK + 7, a))}L${pt(P(R_DOT - dot / 2, a2))}` : ''
    });
  });
  // after midnight: on the night ellipse, relaxed along its x if two collide
  if (late.length) {
    const Ln = 2 * R_TICK; let gn = 22; if (late.length > 1 && (late.length - 1) * gn > Ln) gn = Ln / (late.length - 1);
    const dn = Math.min(20, gn - 2);
    const ex = late.map(d => nightP(d.m, S, E)), un = ex.map(p => CX + R_TICK - p[0]), vn = relax(un, gn, Ln);
    late.forEach((d, k) => {
      const x = CX + R_TICK - vn[k], c = Math.max(-1, Math.min(1, (x - CX) / R_TICK)), y = CY + RY * Math.sqrt(1 - c * c);
      out.set(d.key, {
        x, y, r: d.st === 'before' ? dn * .3 : dn / 2, dotsOn: late.length <= 47, late: true,
        tick: `M${pt([ex[k][0], ex[k][1] - 5])}L${pt([ex[k][0], ex[k][1] + 5])}`,
        lead: Math.abs(vn[k] - un[k]) > 2 ? `M${pt(ex[k])}L${pt([x, y])}` : ''
      });
    });
  }
  return out;
}

// ---------- the view day: 04:00 -> 04:00 (display only; keys, log and Stats stay per calendar date) ----------
function viewDay(now = new Date()) {
  const d = new Date(now);
  if (d.getHours() * 60 + d.getMinutes() < ROLL) d.setDate(d.getDate() - 1);
  d.setHours(0, 0, 0, 0);
  return d;
}
function viewDoses(vd) {
  const a = core.dosesFor(vd).filter(d => toMin(d.time) >= ROLL).map(d => ({ ...d, m: toMin(d.time), late: false }));
  const b = core.dosesFor(core.addDays(vd, 1)).filter(d => toMin(d.time) < ROLL).map(d => ({ ...d, m: toMin(d.time) + 1440, late: true }));
  return [...a, ...b];
}
// The span is computed once per view day (and again only if that day's dose list itself changes).
const SPAN = { k: '', S: 360, E: 1320 };
function spanFor(vkey, doses) {
  const k = vkey + '|' + doses.map(d => d.m).join(',');
  if (SPAN.k !== k) Object.assign(SPAN, spanOf(doses.map(d => d.m)), { k });
  return { S: SPAN.S, E: SPAN.E };
}

// =====================================================================
// A01 TODAY
// =====================================================================
function todayModel(now = new Date()) {
  const vd = viewDay(now), vkey = core.ymd(vd);
  const doses = viewDoses(vd).map(d => {
    let st = core.stateOf(d, now);
    // A dose that was already over when the medication was added is not "missed": it predates it.
    if (st === 'missed' && d.due < d.med.created) st = 'before';
    // tapping it now would break a limit: HOLD UP
    const c = (OPEN.has(st) || st === 'before') && limited(d.med) ? core.checkTake(d.med.id, { now: +now, skipKey: d.key }) : null;
    return { ...d, st, hold: c && !c.ok ? c : null };
  });
  const span = spanFor(vkey, doses);
  const nowM = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60 + (core.ymd(now) !== vkey ? 1440 : 0);
  const phase = nowM < span.S ? 'dawn' : nowM > span.E ? 'night' : 'day';
  const counted = doses.filter(d => d.st !== 'before'), taken = doses.filter(d => d.st === 'taken');
  // next: ringing first, then the first due, else the first snoozed, else the first upcoming
  const next = doses.find(d => core.ringing.includes(d.key) && OPEN.has(d.st)) || doses.find(d => d.st === 'due') || doses.find(d => d.st === 'snoozed') || doses.find(d => d.st === 'upcoming') || null;
  const prn = core.S.meds.filter(m => m.mode === 'asneeded' && core.isActive(m)).map(m => prnModel(m, now));
  const allDone = counted.length > 0 && taken.length === counted.length;
  return { now, vd, vkey, doses, span, nowM, phase, counted, taken, missed: doses.filter(d => d.st === 'missed'), next, prn, allDone,
    geo: arcGeo(doses, span.S, span.E), medsN: core.S.meds.length };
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
  return { m, c, list, max, used: c.used, st, sig: [m.id, m.amount, m.unit, m.maxDay, m.minGap, m.name, m.color, list.map(x => x.t).join(','), st?.text].join('|') };
}
function greeting(M) {
  if (M.phase === 'dawn') return 'Up with the larks.';
  if (M.phase === 'night') return 'Night owl hours.';
  return M.nowM < 720 ? 'Good morning.' : M.nowM < 1020 ? 'Good afternoon.' : 'Good evening.';
}
const sigOf = M => [M.vkey, M.phase, greeting(M), M.next?.key, M.medsN, M.span.S, M.span.E, M.doses.map(d => d.key + d.st + (d.hold ? 'h' : '')).join(), M.prn.map(p => p.sig).join(';')].join('/');

// Module-level so animations survive main.js re-rendering the page after every save.
const T = { lastStates: new Map(), sig: '', prev: null, busy: false, vkey: '' };
const PN = { all: new Set(), fresh: null, prevV: new Map() };

// ---- sun pose (6.5 / 6.6) ----
function sunPose(M) {
  const { S, E } = M.span, n = M.nowM;
  if (M.phase === 'day') {
    const p = Math.min(1, Math.max(0, (n - S) / (E - S))), deg = p * 180, a = deg * Math.PI / 180;
    return { tx: 0, ty: 0, deg, s: 1, p, x: CX - R_SUN * Math.cos(a), y: CY - R_SUN * Math.sin(a) };
  }
  if (M.phase === 'night') {
    const q = nightP(n, S, E);
    // the orbit keeps its 180deg turn and slides, so day -> night is one smooth glide off the right end
    return { tx: q[0] - (CX + R_SUN), ty: q[1] - CY, deg: 180, s: .7, p: 1, x: q[0], y: q[1] };
  }
  return { tx: 0, ty: 14, deg: 0, s: .7, p: 0, x: CX - R_SUN, y: CY + 14 };   // pre-dawn: waiting half under the horizon
}
const orbitT = s => `translate(${f1(s.tx)}px,${f1(s.ty)}px) rotate(${f1(s.deg * 10) / 10}deg)`;
const uprightT = s => `rotate(${-f1(s.deg * 10) / 10}deg) scale(${s.s})`;
function eyesFor(M, pose) {
  if (M.phase !== 'day' || !M.next) return [0, 0];
  const g = M.geo.get(M.next.key); if (!g) return [0, 0];
  const dx = g.x - pose.x, dy = g.y - pose.y, l = Math.hypot(dx, dy) || 1;
  return [f1(dx / l * 1.6), f1(dy / l * 1.6)];
}
function faceOf(M) {
  if (M.phase !== 'day') return 'sleep';
  if (!M.doses.length && M.medsN) return 'off';
  if (M.allDone) return 'happy';
  return 'day';
}
const skyCls = M => M.phase === 'day' ? '' : M.phase === 'night' ? 'is-sleep is-night' : 'is-sleep is-dawn';

// ---- dot looks (6.4): shape, not only colour ----
function glyph(d, r) {
  const q = r * .45, g = v => f1(v * 10) / 10;
  if (d.hold && d.st !== 'taken' && d.st !== 'skipped') return `M0 ${g(-q * 1.25)}v${g(q * 1.3)}M0 ${g(q * 1.1)}v.01`;
  if (d.st === 'taken') return `M${g(-q)} 0l${g(.7 * q)} ${g(.8 * q)}l${g(1.4 * q)} ${g(-1.7 * q)}`;
  if (d.st === 'skipped') return `M${g(-q)} ${g(q)}L${g(q)} ${g(-q)}`;
  if (d.st === 'snoozed') return `M${g(-q)} ${g(-q)}h${g(2 * q)}l${g(-2 * q)} ${g(2 * q)}h${g(2 * q)}`;
  return '';
}
function dotLook(d) {
  const hold = d.hold && d.st !== 'taken' && d.st !== 'skipped';
  const fill = hold ? GOLD : d.st === 'taken' ? d.med.color : d.st === 'snoozed' ? SKY : d.st === 'due' ? SUN : '';
  return { fill, bg: !fill, dash: d.st === 'missed' ? '3 3' : '', op: d.st === 'before' ? .4 : 1, onFill: !!fill };
}
const petalsPath = r => { const a = f1(r + 4), b = f1(r + 9), c = f1((r + 4) * .71), e = f1((r + 9) * .71); return `M0 -${a}V-${b}M0 ${a}V${b}M-${a} 0H-${b}M${a} 0H${b}M${c} -${c}L${e} -${e}M-${c} ${c}L-${e} ${e}M${c} ${c}L${e} ${e}M-${c} -${c}L-${e} -${e}`; };

function sceneHtml(M, view) {
  const { S: S0, E: E0 } = M.span, pose = view.pose;
  const nightPath = M.doses.some(d => d.m >= 1440) || M.phase === 'night';
  const ticks = [], dots = [];
  M.doses.forEach((d, k) => {
    const g = M.geo.get(d.key); if (!g) return;
    if (!g.late) ticks.push(`<path class="sk-ink-s sa-tick" d="${g.tick}"/>`);
    else if (g.lead) ticks.push(`<path class="sk-ink-s sa-tick sa-tick--n" d="${g.tick}"/>`);
    if (g.lead && g.dotsOn) ticks.push(`<path class="sk-ink-s sa-lead" d="${g.lead}"/>`);
    if (!g.dotsOn) return;
    const L = dotLook(d), r = f1(g.r), isNext = M.next && M.next.key === d.key && (d.st === 'upcoming' || d.st === 'due' || d.st === 'snoozed');
    dots.push(`<g transform="translate(${f1(g.x)} ${f1(g.y)})"><g class="sa-dot fb" data-dot="${E(d.key)}" data-i="${k}">
      ${isNext && !d.hold ? `<circle class="sa-pulse pulse fb" r="${r}"/>` : ''}
      <circle class="sa-dotc${L.bg ? ' sk-dbg' : ''}" r="${r}"${L.fill ? ` style="fill:${E(L.fill)}"` : ''}${L.dash ? ' stroke-dasharray="3 3"' : ''}${L.op < 1 ? ' opacity=".4"' : ''}/>
      ${glyph(d, g.r) && d.st !== 'before' ? `<path class="sa-gl${L.onFill ? ' on-fill' : ''}" d="${glyph(d, g.r)}"/>` : ''}
      <g class="sa-petals fb" hidden><path d="${petalsPath(g.r)}"/></g></g></g>`);
  });
  const eyes = view.eyes;
  const hasDoses = M.doses.length > 0;
  const centre = hasDoses
    ? `<text class="sa-c-big" x="195" y="187" text-anchor="middle">${M.taken.length}<tspan class="sa-c-of" dx="4">of ${M.counted.length}</tspan></text><text class="sa-c-k" x="195" y="211" text-anchor="middle">DOSES DOWN</text>`
    : M.medsN ? `<text class="sa-c-txt" x="195" y="182" text-anchor="middle">Feet up</text><text class="sa-c-txt" x="195" y="205" text-anchor="middle">today.</text>`
      : `<text class="sa-c-txt" x="195" y="182" text-anchor="middle">Your day</text><text class="sa-c-txt" x="195" y="205" text-anchor="middle">goes here.</text>`;
  return `<svg class="sa-svg" viewBox="0 0 390 290" aria-hidden="true" focusable="false">
    <defs><clipPath id="sa-above"><rect x="0" y="0" width="390" height="222"/></clipPath></defs>
    <g class="sa-nightsky"><path d="M44 24a13 13 0 1 0 12 18a10 10 0 1 1 -12 -18z"/><circle class="tw" cx="300" cy="28" r="2"/><circle class="tw" cx="352" cy="64" r="1.6" style="animation-delay:1s"/><circle class="tw" cx="96" cy="70" r="1.6" style="animation-delay:.5s"/></g>
    <path class="sa-dune" d="M0 222H390V290H0Z"/>
    <line class="sk-ink-s" x1="16" y1="222" x2="374" y2="222" stroke-width="1.5"/>
    ${nightPath ? '<path class="sk-ink-s sa-nightpath" d="M337 222A142 44 0 0 1 53 222"/>' : ''}
    <path class="sk-ink-s sa-hours" d="M53 222A142 142 0 0 1 337 222" pathLength="${(E0 - S0) / 60}"/>
    <path class="sa-rail" d="M91 222A104 104 0 0 1 299 222"/>
    <path class="sa-fill" d="M91 222A104 104 0 0 1 299 222" pathLength="1" style="stroke-dasharray:${f1(pose.p * 1000) / 1000} 2"/>
    <g class="sa-centre">${centre}</g>
    ${ticks.join('')}
    <g class="sa-sunclip"><g class="sa-orbit" style="transform:${orbitT(pose)}"><g class="sa-upright" style="transform:${uprightT(pose)}">
      <g transform="translate(91 222)"><g class="sa-sun" data-face="${view.face}">
        <circle class="sa-halo halo" r="34"/>
        <g class="sa-rays-s fb"><g class="rays fb"><path d="M0 -25v-6M0 25v6M-25 0h-6M25 0h6M18 18l4 4M-18 -18l-4 -4M18 -18l4 -4M-18 18l-4 4"/></g></g>
        <circle class="sa-body" r="20"/>
        <g class="f f-day"><path d="M-7 6q7 6 14 0"/><g class="sa-eyes" style="transform:translate(${eyes[0]}px,${eyes[1]}px)"><circle cx="-6" cy="-3" r="2.2"/><circle cx="6" cy="-3" r="2.2"/></g></g>
        <g class="f f-happy"><path d="M-9 -1q3 -5 6 0M3 -1q3 -5 6 0"/><path class="fill" d="M-8 5q8 9 16 0z"/></g>
        <g class="f f-off"><path class="fill" d="M-12 -6h9v4a4.5 4.5 0 0 1 -9 0zM3 -6h9v4a4.5 4.5 0 0 1 -9 0z"/><path d="M-3 -5h6M-6 7q6 4 12 0"/></g>
        <g class="f f-sleep"><path d="M-9 -3q3 3 6 0M3 -3q3 3 6 0M-5 7q5 3 10 0"/><text class="zz sa-z" x="17" y="-16">z</text></g>
      </g></g>
    </g></g></g>
    ${dots.join('')}
    <g class="sa-lbl"><text x="18" y="272">${fromMin(S0)}</text><text class="sm" x="18" y="286">UP</text><text x="372" y="272" text-anchor="end">${fromMin(E0)}</text><text class="sm" x="372" y="286" text-anchor="end">LIGHTS OUT</text></g>
  </svg>`;
}

function whenEyebrow(M) {
  const d = M.next; if (!d) return '';
  if (d.hold) return 'HOLD UP · OVER YOUR LIMIT';
  if (d.st === 'due') return `DUE NOW · ${d.time}`;
  if (d.st === 'snoozed') { const t = core.S.snooze[d.key]; return t ? `SNOOZED · BACK AT ${core.hm(new Date(t))}` : 'SNOOZED'; }
  const u = core.until(d.due - M.now);
  return u === 'now' ? 'NEXT UP · NOW' : `NEXT UP · IN ${u.toUpperCase()}`;
}
function vdWord(date, M) {
  const a = core.ymd(date);
  if (a === M.vkey) return 'today';
  if (a === core.ymd(core.addDays(M.vd, 1))) return 'tomorrow';
  return date.toLocaleDateString('en-GB', { weekday: 'long' });
}
function cardHtml(M) {
  const btn = (label, aria, act, key, gold) => `<button type="button" class="btn btn--sun on-dark sq${gold ? ' is-hold' : ''}" data-act="${act}"${key ? ` data-key="${E(key)}"` : ''} data-fid="next" aria-label="${E(aria)}">${label}</button>`;
  let eb, title, sub = '', action = '';
  if (!M.medsN) {
    eb = 'WELCOME'; title = 'Nothing on the arc yet.'; sub = 'Add a med and it gets its own spot in the sky.';
    action = `<a class="btn btn--sun on-dark sq" href="#/add" data-fid="next">Add a med</a>`;
  } else if (!M.doses.length) {
    const nx = core.nextDose(M.now);
    eb = 'NO DOSES TODAY'; title = 'Day off.';
    sub = nx ? `Next: ${nx.d.med.name}, ${vdWord(nx.d.due, M)} at ${nx.d.time}.` : M.prn.length ? 'Your as-needed meds wait Off the arc, below.' : 'Nothing on the arc coming up.';
  } else if (M.allDone) {
    const nx = core.nextDose(M.now);
    eb = `ALL ${M.counted.length}, DONE`; title = "That's the lot.";
    sub = `The sun can clock off.${nx ? ` Back at ${nx.d.time} ${vdWord(nx.d.due, M) === 'tomorrow' ? 'tomorrow' : vdWord(nx.d.due, M)}.` : ''}`;
  } else if (M.next) {
    const d = M.next;
    eb = whenEyebrow(M); title = d.med.name;
    sub = [`${core.doseText(d.med) ? core.doseText(d.med) + ' at' : 'At'} ${d.time}${d.late ? ' (after midnight)' : ''}`, d.med.note].filter(Boolean).join(' · ');
    action = btn('Gulped it', `Gulped it: mark ${d.time} ${d.med.name} as taken${d.hold ? ', over your limit right now' : ''}`, 'next', d.key, !!d.hold);
  } else {
    eb = 'NOTHING LEFT TODAY'; title = "That's today.";
    sub = M.missed.length ? `${plural(M.missed.length, 'dose')} missed. Took one late? Tap it below.` : `${M.taken.length} of ${M.counted.length} down. Nothing left on the arc.`;
  }
  return `<section class="nx" aria-live="polite" aria-labelledby="nx-t">
    <div class="nx__txt"><p class="k nx__eb${M.next?.hold && M.doses.length && !M.allDone ? ' is-hold' : ''}" data-eb>${E(eb)}</p><h2 class="nx__t" id="nx-t">${E(title)}</h2>${sub ? `<p class="nx__s">${E(sub)}</p>` : ''}</div>${action}</section>`;
}

const TAGS = {
  taken: ['taken', 'TAKEN'], skipped: ['idle', 'SKIPPED'], missed: ['missed', 'MISSED'], before: ['idle', 'BEFORE START'],
  due: ['due', 'DUE'], snoozed: ['snoozed', 'SNOOZED'], upcoming: ['idle', 'LATER']
};
const WORD = { taken: 'taken', skipped: 'skipped', missed: 'missed', before: 'before you added it', due: 'due now', snoozed: 'snoozed', upcoming: 'later' };
function rowDot(d) {
  const L = dotLook(d), r = d.st === 'before' ? 3 : 8.5, gp = d.st === 'before' ? '' : glyph(d, 8.5);
  return `<svg class="row__dot" viewBox="-11 -11 22 22" aria-hidden="true" focusable="false"><circle r="${r}" fill="${E(L.fill || CREAM)}" stroke="#1B2440" stroke-width="2"${L.dash ? ' stroke-dasharray="3 3"' : ''}${L.op < 1 ? ' opacity=".4"' : ''}/>${gp ? `<path d="${gp}"/>` : ''}</svg>`;
}
function rowHtml(d, M, k, intro) {
  const prev = T.lastStates.get(d.key);
  const stamp = !intro && d.st === 'taken' && prev && prev !== 'taken';
  const hold = d.hold && d.st !== 'taken' && d.st !== 'skipped';
  const isNext = M.next && M.next.key === d.key && d.st === 'upcoming';
  const [tk, tt] = hold ? ['hold', 'HOLD UP'] : isNext ? ['next', 'NEXT'] : TAGS[d.st];
  const sub = [core.doseText(d.med), d.med.note].filter(Boolean).join(', ');
  const when = `${d.time}${d.late ? ' after midnight' : ''}`;
  const label = hold ? `${when} ${d.med.name}${sub ? ' ' + sub : ''}, over your limit right now, tap for details`
    : `${when} ${d.med.name}${sub ? ' ' + sub : ''}, ${WORD[d.st]}. ${d.st === 'taken' || d.st === 'skipped' ? 'Tap to undo' : 'Tap to mark taken'}`;
  const div = d.late && (!k || !M.doses[k - 1].late) ? '<p class="k row-div">After midnight</p>' : '';
  return `${div}<button type="button" class="row sq" data-act="row" data-key="${E(d.key)}" data-fid="row-${E(d.key)}" aria-label="${E(label)}">
    <span class="row__time">${d.time}</span>${rowDot(d)}
    <span class="row__txt"><b>${E(d.med.name)}</b>${sub || hold ? `<span>${E([sub, hold ? 'over your limit right now' : ''].filter(Boolean).join(' - '))}</span>` : ''}</span>
    <span class="tag tag--${tk}${stamp ? ' stamp' : ''}">${tt}</span></button>`;
}

// ---------- Off the arc (as-needed meds, A07 card) ----------
function prnHtml(p, i, intro) {
  const m = p.m, id = E(m.id), fr = !intro && PN.fresh === m.id;
  const hid = `pn-${i}`, mid = `${hid}-m`, sid = `${hid}-s`;
  const ms = p.max ? meterState(p.used, p.max, m.amount) : null;
  let lbl, meter = '';
  if (ms) {
    lbl = `<b class="pn__n${fr ? ' stamp' : ''}">${num(p.used)}</b> of ${E(amt(p.max, m.unit))}${ms.over ? '. Over your max.' : ` in the last 24 h${ms.near ? '. Nearly there.' : ''}`}`;
    const vt = `${num(p.used)} of ${num(p.max)} ${unitLong(m.unit)} in the last 24 hours${ms.over ? ', over your max' : ''}`;
    meter = `<div class="meter ${ms.cls}" role="meter" aria-labelledby="${mid}" aria-valuemin="0" aria-valuemax="${num(p.max)}" aria-valuenow="${num(Math.min(p.used, p.max))}"
      aria-valuetext="${E(vt)}" data-meter="${id}" style="--v:${ms.v}${ms.slots ? `;--slots:${ms.slots}` : ''}"><span class="meter__fill"></span>${ms.slots ? '<span class="meter__ticks" aria-hidden="true"></span>' : ''}</div>`;
  } else lbl = `<b class="pn__n${fr ? ' stamp' : ''}">${p.list.length}</b> in the last 24 h`;
  const st = p.st, go = !st || st.k === 'go', all = PN.all.has(m.id);
  const rows = (all ? p.list : p.list.slice(0, 3)).map((x, j) => {
    const lab = (isToday(x.t) ? '' : 'Yest. ') + core.hm(new Date(x.t));
    return `<li class="pl${fr && j === 0 ? ' print' : ''}"><b>${lab}</b><span>${x.a ? E(amt(x.a, m.unit)) : ''}</span>
      <button type="button" class="lnk sq" data-act="prnundo" data-id="${id}" data-t="${x.t}"${x.key ? ` data-key="${E(x.key)}"` : ''} data-fid="undo-${id}-${x.t}" aria-label="${E(`Undo ${m.name} at ${lab}`)}">Undo</button></li>`;
  }).join('');
  const more = !all && p.list.length > 3 ? `<button type="button" class="lnk lnk--more" data-act="prnall" data-id="${id}" data-fid="prnall-${id}">Show ${p.list.length - 3} earlier</button>` : '';
  return `<article class="card pn${ms?.over ? ' is-over' : ''}" data-prn="${id}" aria-labelledby="${hid}">
    <div class="pn__top">${medDot(m.color, 16)}<h3 class="pn__name" id="${hid}">${E(m.name)}</h3>${core.doseText(m) ? `<span class="pn__amt">${E(core.doseText(m))}</span>` : ''}</div>
    <p class="pn__lbl" id="${mid}">${lbl}</p>${meter}
    ${!limited(m) ? `<a class="lnk pn__add" href="#/edit/${encodeURIComponent(m.id)}" data-fid="pnadd-${id}">No limits set. Add them from the leaflet.</a>` : ''}
    ${st ? `<p class="pill pill--${st.k}${fr ? ' stamp' : ''}" id="${sid}">${E(st.text)}</p>` : ''}
    <button type="button" class="btn ${go ? 'btn--sun' : 'btn--ghost'} btn--block sq pn__take" data-act="prn" data-id="${id}" data-fid="prn-${id}"${st ? ` aria-describedby="${sid}"` : ''}>I took one</button>
    ${p.list.length ? `<ul class="pn__log" aria-label="${E(`${m.name} in the last 24 hours`)}">${rows}</ul>${more}` : ''}
  </article>`;
}
function offArcHtml(M, intro) {
  if (!M.prn.length) return '';
  return `<section class="ons" aria-labelledby="ons-h"><div class="k ons__hd"><h2 id="ons-h">Off the arc</h2><span>As needed</span></div>
    ${M.prn.map((p, i) => prnHtml(p, i, intro)).join('')}</section>`;
}

function srSentence(M) {
  const parts = [`Sun at ${core.hm(M.now)}.`];
  if (M.doses.length) parts.push(`${M.taken.length} of ${M.counted.length} doses taken.`);
  if (M.next) parts.push(`Next: ${M.next.med.name} at ${M.next.time}${M.next.late ? ' after midnight' : ''}.`);
  return parts.join(' ');
}

function todayHtml(M, view, intro) {
  const date = M.vd.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }).replace(/^(\w+)\s/, '$1 · ').toUpperCase();
  const rows = M.doses.map((d, k) => rowHtml(d, M, k, intro)).join('');
  const quiet = !M.doses.length && M.medsN && !M.prn.length ? '<p class="quiet">Nothing on the arc today. Napping meds and days off stay quiet. <a class="lnk" href="#/meds">My meds</a></p>' : '';
  return `<div class="app">
  <div class="td ${view.cls}${intro ? ' enter' : ''}" data-scroll>
    <div class="sky">
      <header class="td__hd"><div><p class="k td__date">${E(date)}</p><h1 class="td__greet" data-greet>${greeting(M)}</h1></div>
        <button type="button" class="bell sq" data-act="bell" data-fid="bell" aria-label="Ring a test alarm">${I.bell}</button></header>
      <p class="sr-only" data-sr>${E(srSentence(M))}</p>
      <div class="scene">${sceneHtml(M, view)}</div>
    </div>
    ${cardHtml(M)}
    <div class="td__list" data-scroll>${rows}${quiet}${offArcHtml(M, intro)}
      <p class="foot">${I.lock}Kept on this phone. No cloud, no account.</p></div>
  </div>
  ${nav('today')}
</div>`;
}

// The Undo toast (A10): it lives outside #app so it survives the redraw after every save.
const UT = { el: null, t: 0 };
function hideUndo() { clearTimeout(UT.t); UT.el?.remove(); UT.el = null; }
function undoToast(msg, key) {
  hideUndo();
  const tEl = document.getElementById('toast'); if (tEl) tEl.hidden = true;
  const t = document.createElement('div');
  t.className = 'sa-toast'; t.setAttribute('role', 'status');
  t.innerHTML = `<span>${E(msg)}</span>${key ? `<button type="button" class="sq" aria-label="${E(`Undo: ${msg}`)}">Undo</button>` : ''}`;
  document.body.append(t);
  t.querySelector('button')?.addEventListener('click', () => {
    hideUndo();
    const i = core.info(key);
    if (core.S.log[key]) { core.undo(key); say(`${i ? `${i.med.name} ${i.time}` : 'Dose'} put back.`); }
    document.querySelector(`[data-fid="row-${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  });
  UT.el = t; UT.t = setTimeout(hideUndo, 6000);
}

const pageToday = page('today', (el, arg, re) => {
  let alive = true, M = null;
  if (!re) { T.lastStates.clear(); T.prev = null; }
  const root = () => el.querySelector('.app');

  function draw(intro) {
    M = todayModel();
    if (T.vkey && T.vkey !== M.vkey) { intro = true; T.lastStates.clear(); }   // the view day rolled over at 04:00
    const pose = sunPose(M), face = faceOf(M), cls = skyCls(M), eyes = eyesFor(M, pose);
    const cur = { pose, face, cls, eyes };
    const glide = !intro && T.prev && !rm();
    const view = glide ? T.prev : cur;
    const sc = [...el.querySelectorAll('[data-scroll]')].map(s => s.scrollTop);
    el.innerHTML = todayHtml(M, view, intro);
    const r = root();
    if (!intro) [...r.querySelectorAll('[data-scroll]')].forEach((s, i) => { if (sc[i]) s.scrollTop = sc[i]; });
    r.addEventListener('click', onClick);
    setBase(M.phase === 'day' ? META_DAY : META_NIGHT);
    // A1 sunrise on load / A2 glide from where the sun was drawn last time
    if (glide) nextFrame(() => applyView(cur));
    else if (intro && !rm()) sunrise(r, M, pose);
    // A5 bloom: every dot that has just become taken
    const fresh = M.doses.filter(d => d.st === 'taken' && T.lastStates.has(d.key) && T.lastStates.get(d.key) !== 'taken');
    // A7 + A4: the whole day done, once per view day
    const celebrate = M.allDone && lsGet(LS_CELEB) !== M.vkey;
    if (celebrate) {
      lsSet(LS_CELEB, M.vkey);
      say(`All ${plural(M.counted.length, 'dose')} down. The sun can clock off.`);
      if (!rm()) setTimeout(() => wave(r), intro ? 900 : 350);
    } else fresh.forEach(d => bloomDot(r, d.key));
    // A20 meters slide from their previous value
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
    T.prev = cur; T.vkey = M.vkey; T.sig = sigOf(M);
    T.lastStates = new Map(M.doses.map(d => [d.key, d.st]));
  }

  // Move the sun, the elapsed fill, the eyes and the sky to `v` (CSS transitions do the gliding).
  function applyView(v) {
    const r = root(); if (!r) return;
    const td = r.querySelector('.td');
    td.classList.remove('is-sleep', 'is-night', 'is-dawn');
    if (v.cls) td.classList.add(...v.cls.split(' '));
    r.querySelector('.sa-orbit').style.transform = orbitT(v.pose);
    r.querySelector('.sa-upright').style.transform = uprightT(v.pose);
    r.querySelector('.sa-fill').style.strokeDasharray = `${f1(v.pose.p * 1000) / 1000} 2`;
    r.querySelector('.sa-eyes').style.transform = `translate(${v.eyes[0]}px,${v.eyes[1]}px)`;
    r.querySelector('.sa-sun').dataset.face = v.face;
  }
  function sunrise(r, M, pose) {
    const o = r.querySelector('.sa-orbit'), u = r.querySelector('.sa-upright'), f = r.querySelector('.sa-fill');
    const opt = { duration: 1400, easing: 'cubic-bezier(.45,0,.2,1)' };
    if (M.phase === 'day') {
      o.animate([{ transform: orbitT({ tx: 0, ty: 0, deg: 0 }) }, { transform: orbitT(pose) }], opt);
      u.animate([{ transform: uprightT({ deg: 0, s: 1 }) }, { transform: uprightT(pose) }], opt);
      f.animate([{ strokeDasharray: '0 2' }, { strokeDasharray: `${f1(pose.p * 1000) / 1000} 2` }], opt);
    } else if (M.phase === 'night') {
      o.animate([{ transform: orbitT({ tx: 0, ty: 0, deg: 180 }) }, { transform: orbitT(pose) }], opt);
      u.animate([{ transform: uprightT({ deg: 180, s: 1 }) }, { transform: uprightT(pose) }], opt);
    }
  }
  function bloomDot(r, key) {
    if (rm()) return;
    const g = r.querySelector(`.sa-dot[data-dot="${CSS.escape(key)}"]`); if (!g) return;
    replay(g, 'bloom');
    const p = g.querySelector('.sa-petals');
    if (p) { p.hidden = false; replay(p, 'petals'); p.addEventListener('animationend', () => { p.hidden = true; }, { once: true }); }
    navigator.vibrate?.(12);
  }
  function wave(r) {
    if (!r.isConnected) return;
    const ids = M.counted.map(d => d.key);
    [...r.querySelectorAll('.sa-dot')].filter(g => ids.includes(g.dataset.dot)).forEach((g, i) => {
      g.style.animationDelay = i * 70 + 'ms';
      replay(g, 'bloom');
    });
    replay(r.querySelector('.sa-sun'), 'burst');
  }

  // Before logging any dose of a med with limits: 'go', 'anyway' (sheet, Log it anyway) or false (Not now).
  async function gate(med, opener, skipKey) {
    if (!limited(med)) return 'go';
    const c = core.checkTake(med.id, { skipKey });
    if (c.ok) return 'go';
    const v = await whoa({ items: [{ med, c }], inertEl: root(), opener });
    if (v === 'secondary') return 'anyway';
    ctx.toast(nothingText(c));
    return false;
  }

  async function take(key, opener) {
    if (!root() || T.busy || WHOA.open) return;
    const d = M.doses.find(x => x.key === key); if (!d) return;
    const g = await gate(d.med, opener, key); if (!g) return;
    if (core.S.log[key]?.s === 'taken') return;
    core.answer(key, 'taken');   // saves; main.js redraws Today, which blooms the dot and stamps the row
    const M2 = todayModel();
    say(`${d.med.name} ${d.time} logged. ${M2.taken.length} of ${M2.counted.length} doses down.`);
    undoToast(g === 'anyway' ? `Logged at ${core.hm(new Date())}, over your limit.` : `${d.med.name} ${d.time} logged.`, key);
  }
  function undoDose(key) {
    const d = M.doses.find(x => x.key === key); if (!d) return;
    hideUndo();
    core.undo(key);   // back to its glyph instantly: it's a correction
    say(`${d.med.name} ${d.time} put back.`);
  }

  async function takePrn(id, btn) {
    if (T.busy || WHOA.open) return;
    const m = core.medById(id); if (!m) return;
    const g = await gate(m, btn); if (!g) return;
    PN.fresh = id;
    core.takeExtra(id);   // saves, main.js re-renders Today
    const c = core.checkTake(id), t = core.hm(new Date());
    if (g === 'anyway') ctx.toast(`Logged at ${t}, over your limit.`);
    else {
      const n = core.intakes(id).filter(x => Date.now() - x.t < 864e5).length;
      ctx.toast(`${m.name} logged at ${t}. ${m.amount && m.maxDay ? `${num(c.used)} of ${amt(m.maxDay, m.unit)}` : n} in the last 24 hours.`);
    }
  }
  function undoPrn(t) {
    if (T.busy) return;
    const li = t.closest('li'), id = t.dataset.id, ts = Number(t.dataset.t), key = t.dataset.key;
    const lab = li?.querySelector('b')?.textContent || core.hm(new Date(ts));
    const done = () => {
      T.busy = false;
      if (key) core.undo(key); else core.undoExtra(id, ts);
      ctx.toast(`Undone. ${lab} is off the tally.`);
      el.querySelector(`[data-fid="prn-${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    };
    if (rm() || !li) return done();
    T.busy = true;
    const h = li.offsetHeight;
    li.style.overflow = 'hidden';
    li.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', minHeight: '0px', opacity: 0, transform: 'scale(.94)' }],
      { duration: 260, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(done, done);
  }

  function onClick(e) {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'bell') { replay(t.querySelector('svg'), 'ding'); core.testAlarm(); }
    else if (act === 'next') take(t.dataset.key, t);
    else if (act === 'row') {
      const d = M.doses.find(x => x.key === t.dataset.key); if (!d) return;
      if (d.st === 'taken' || d.st === 'skipped') undoDose(d.key); else take(d.key, t);
    } else if (act === 'prn') takePrn(t.dataset.id, t);
    else if (act === 'prnundo') undoPrn(t);
    else if (act === 'prnall') {
      const id = t.dataset.id; PN.all.add(id); draw(false);
      root()?.querySelector(`[data-prn="${CSS.escape(id)}"] .pn__log li:nth-child(4) button`)?.focus({ preventScroll: true });
    }
  }
  draw(!re);
  return {
    // every 10 s from main.js: the sun glides along the arc without a full re-render
    tick() {
      if (!alive || T.busy || WHOA.open) return;
      const m = todayModel();
      if (sigOf(m) !== T.sig) { draw(false); return; }
      M = m;
      const pose = sunPose(M), cur = { pose, face: faceOf(M), cls: skyCls(M), eyes: eyesFor(M, pose) };
      applyView(cur);
      T.prev = cur;
      const r = root(); if (!r) return;
      const eb = r.querySelector('[data-eb]'); if (eb && M.next && !M.allDone) eb.textContent = whenEyebrow(M);
      const sr = r.querySelector('[data-sr]'); if (sr) sr.textContent = srSentence(M);
    },
    destroy() { alive = false; }
  };
});

// =====================================================================
// A02 ADD / EDIT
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
const REMIND_HELP = { alarm: 'The full sunrise: sound, buzz and a big screen.', notify: 'A polite tap on the shoulder, your usual notification sound.', silent: 'Just a quiet note. No sound, no buzz.' };

// Mini arc (A02 preview, A04 cards): same mapping as 6.2, bounds 06:00-22:00 extended like 6.1.
function miniArc(times, color, { w, h, cx, cy, r, dr, ext, dash }, { prn = false, nap = false, cls = '' } = {}) {
  const ms = times.map(toMin).map(m => m < ROLL ? m + 1440 : m).sort((a, b) => a - b);
  const { S, E: En } = spanOf(ms);
  const dots = prn ? '' : ms.map(m => {
    const a = Math.PI * (1 - Math.min(1, Math.max(0, (m - S) / (En - S))));
    return `<circle class="mi-dot" cx="${f1(cx + r * Math.cos(a))}" cy="${f1(cy - r * Math.sin(a))}" r="${dr}" fill="${E(nap ? '#E9DCC4' : color)}"/>`;
  }).join('');
  return `<svg class="mini ${cls}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false"><path class="mi-ink" d="M${cx - r - ext} ${cy}H${cx + r + ext}"/><path class="mi-ink" d="M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke-dasharray="${prn ? '1 3' : dash}" stroke-linecap="round"/>${dots}${nap ? `<text class="zz-nap" x="${w - 18}" y="14">zz</text>` : ''}</svg>`;
}
const MINI_A02 = { w: 170, h: 84, cx: 85, cy: 78, r: 70, dr: 7, ext: 7, dash: '2 5' };
const MINI_A04 = { w: 64, h: 40, cx: 32, cy: 36, r: 26, dr: 5, ext: 4, dash: '2 4' };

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
    F.aptOpen = F.apart.length > 0; F.aptId = ''; F.aptGap = 0;
    return F;
  }
  const used = new Set(core.S.meds.map(m => m.color));
  return { name: '', amt: '', unit: '', max: '', minGap: 0, apart: [], aptOpen: false, aptId: '', aptGap: 0, legacy: '', limsOpen: false, note: '', form: 'Tablet', color: core.COLORS.find(c => !used.has(c)) || core.COLORS[0], mode: 'times', times: ['08:00'],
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
    maxDay: ok && mx > 0 ? mx : 0, minGap: F.minGap, apart: F.apart.map(r => ({ ...r })),
    times: [...F.times], every: { n: F.every.n, unit: F.every.unit }, from: F.from, until: F.until, days: [...F.days],
    end: F.endOn ? F.end : '', remind: F.remind, ringUntil: F.ringUntil
  };
}
function limSum(F) {
  const d = formData(F), t = core.limitText({ maxDay: d.maxDay, unit: d.unit, minGap: d.minGap });
  return t || (F.mode === 'asneeded' ? 'None set. As-needed meds are where limits earn their keep.' : 'None set');
}
const intervalTimes = F => toMin(F.until) > toMin(F.from) ? core.timesOf({ mode: 'every', every: F.every, from: F.from, until: F.until }) : [];
const planTimes = F => F.mode === 'times' ? [...F.times].sort() : F.mode === 'every' ? intervalTimes(F) : [];
function summaryText(F) {
  const sl = intervalTimes(F);
  if (!sl.length) return 'Until has to be later than From.';
  return `${sl.length} a day: ${sl.length > 6 ? sl.slice(0, 4).join(', ') + ' ... ' + sl[sl.length - 1] : sl.join(', ')}`;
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
  const more = gaps.map(g => g.wrap
    ? `<b>${g.a}</b> tonight and <b>${g.b}</b> tomorrow are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`
    : `<b>${g.a}</b> and <b>${g.b}</b> are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`);
  probs.filter(p => p.type === 'apart').forEach(p => more.push(p.apart
    ? `<b>${p.a}</b> is only <b>${durText(p.apart)}</b> from ${E(p.other)} at <b>${p.b}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart.`
    : `<b>${p.a}</b> lands at the same time as ${E(p.other)}. Keep them <b>${core.gapText(p.gap)}</b> apart.`));
  const room = Math.max(1, 3 - lines.length), shown = more.length > room ? more.slice(0, room - 1) : more;
  lines.push(...shown);
  const rest = more.length - shown.length;
  if (rest) lines.push(`+${rest} more ${rest === 1 ? 'clash' : 'clashes'} to sort out`);
  let sug = null;
  if (!oneOver) {
    const s = F.mode === 'every' && toMin(F.until) > toMin(F.from) ? core.suggestTimes(data, F.from, F.until) : core.suggestTimes(data);
    if (s.length && !core.planCheck({ ...data, mode: 'times', times: s }).length) sug = s;
  }
  return { lines, sug };
}
const chipsHtml = (times, fresh, stagger) => times.map((t, i) => `<button type="button" class="chip sq${t === fresh || stagger ? ' is-new' : ''}" data-act="rmtime" data-t="${t}" data-fid="time-${t}" aria-label="Remove ${t}"${stagger ? ` style="animation-delay:${i * 60}ms"` : ''}>${t}${I.xRed}</button>`).join('');
const sunSwatch = (c, on) => `<svg width="40" height="40" viewBox="-20 -20 40 40" aria-hidden="true" focusable="false">${on ? '<path class="sw-rays" d="M0 -15v-4M0 15v4M-15 0h-4M15 0h4M11 -11l3 -3M-11 11l-3 3M11 11l3 3M-11 -11l-3 -3"/>' : ''}<circle r="12" fill="${c}" stroke="#1B2440" stroke-width="2"/></svg>`;

function limsHtml(F) {
  return `<section class="card lims" data-lims>
    <button type="button" class="lims__hd" aria-expanded="${F.limsOpen}" aria-controls="lims-body" data-act="lims" data-fid="lims">
      <span class="ic" aria-hidden="true">${I.shield}</span>
      <span class="lims__t"><b>Safety limits</b><small data-limsum>None set</small></span>
      <span class="lims__chev" aria-hidden="true">${I.down}</span>
    </button>
    <div class="lims__body" id="lims-body"${F.limsOpen ? '' : ' hidden'}>
      <p class="help">Copy these from the leaflet or from your doctor. Pillbell never suggests a number.</p>
      <label class="k label" for="f-max">Max per day</label>
      <div class="lims__max">
        <input id="f-max" class="input" type="text" inputmode="decimal" autocomplete="off" value="${E(F.max)}" data-fid="f-max" aria-describedby="lims-unit h-max e-max e-maxlow">
        <span class="lims__unit" id="lims-unit" data-limunit></span>
      </div>
      <p class="help" id="h-max">Counted over any 24 hours, not just since midnight.</p>
      <p class="err" id="e-max" hidden>Numbers only, like 400 or 2.5.</p>
      <p class="err" id="e-maxlow" hidden>That's less than one dose. Double-check the leaflet.</p>
      <fieldset class="lims__gap">
        <legend class="k label">Min time between doses</legend>
        <div class="chips gapchips" role="radiogroup" aria-label="Min time between doses">${core.GAPS.map(g => `<label class="chip chip--r"><input class="sr-only" type="radio" name="gap" value="${g}" data-fid="gap-${g}"${F.minGap === g ? ' checked' : ''}>${g ? core.gapText(g) : 'None'}</label>`).join('')}</div>
      </fieldset>
    </div>
  </section>`;
}
// ---------- keep apart from (works both ways; Pillbell never suggests a gap) ----------
const APT_ICON = SV('<circle cx="5" cy="12" r="2.6"/><circle cx="19" cy="12" r="2.6"/><path d="M9.5 12h5M11.5 9.8L9.3 12l2.2 2.2M12.5 9.8l2.2 2.2-2.2 2.2"/>');
const aptRules = F => F.apart.map(r => ({ ...r, med: core.medById(r.id) })).filter(r => r.med);
function aptSum(F) {
  const rs = aptRules(F);
  if (!rs.length) return 'None set';
  if (rs.length === 1) return `${core.gapText(rs[0].gap)} from ${rs[0].med.name}`;
  return `${rs.length} rules: ${rs.map(r => r.med.name).join(', ')}`;
}
function aptHtml(F, selfId, fresh) {
  const rs = aptRules(F), taken = new Set(rs.map(r => r.id));
  const others = core.S.meds.filter(m => m.id !== selfId), left = others.filter(m => !taken.has(m.id));
  const rows = rs.map(r => `<li class="apt__row${r.id === fresh ? ' is-new' : ''}">${medDot(r.med.color, 16)}<span class="apt__txt"><b>${E(r.med.name)}</b> · ${core.gapText(r.gap)}</span>
    <button type="button" class="apt__rm sq" data-act="aptrm" data-id="${E(r.id)}" data-fid="aptrm-${E(r.id)}" aria-label="${E(`Remove the rule: ${core.gapText(r.gap)} from ${r.med.name}`)}">${I.xRed}</button></li>`).join('');
  let add;
  if (!others.length) add = `<p class="slip">Add the other medication first, then come back.</p>`;
  else if (!left.length) add = `<p class="help">Every other medication has a rule already. Remove one to change its gap.</p>`;
  else add = `<label class="k label" for="f-aptmed">${rs.length ? 'Add another' : 'Keep it apart from'}</label>
      <span class="select"><select id="f-aptmed" class="input" data-fid="f-aptmed" aria-describedby="e-apt">
        <option value="">Pick a medication</option>${left.map(m => `<option value="${E(m.id)}"${F.aptId === m.id ? ' selected' : ''}>${E(m.name)}${m.paused ? ' (napping)' : ''}</option>`).join('')}
      </select></span>
      <fieldset class="lims__gap">
        <legend class="k label">By at least</legend>
        <div class="chips gapchips" role="radiogroup" aria-label="Keep them apart by at least">${core.APART_GAPS.map(g => `<label class="chip chip--r"><input class="sr-only" type="radio" name="aptgap" value="${g}" data-fid="aptgap-${g}"${F.aptGap === g ? ' checked' : ''}>${core.gapText(g)}</label>`).join('')}</div>
      </fieldset>
      <p class="err" id="e-apt" hidden>Pick a medication and a gap first.</p>
      <button type="button" class="btn btn--gold btn--sm sq apt__add" data-act="aptadd" data-fid="aptadd">Add this rule</button>`;
  return `<section class="card lims apt" data-apt>
    <button type="button" class="lims__hd" aria-expanded="${F.aptOpen}" aria-controls="apt-body" data-act="apt" data-fid="apt">
      <span class="ic" aria-hidden="true">${APT_ICON}</span>
      <span class="lims__t"><b>Keep apart from</b><small data-aptsum>${E(aptSum(F))}</small></span>
      <span class="lims__chev" aria-hidden="true">${I.down}</span>
    </button>
    <div class="lims__body" id="apt-body"${F.aptOpen ? '' : ' hidden'}>
      <p class="help">Some pairs need space, like a probiotic and an antibiotic. Copy the gap from the leaflet or your doctor. It works both ways.</p>
      ${rows ? `<ul class="apt__list" aria-label="Kept apart from">${rows}</ul>` : ''}
      ${add}
    </div>
  </section>`;
}
function previewInner(F) {
  const prn = F.mode === 'asneeded', times = planTimes(F);
  return `${miniArc(times, F.color, MINI_A02, { prn })}<div class="pv__txt"><b>${E(F.name.trim() || 'Your med')}</b>${prn ? 'As needed, off the arc' : `${times.length} a day on the arc`}</div>`;
}
const previewLabel = F => { const t = planTimes(F); return F.mode === 'asneeded' ? 'Preview: as needed, off the arc' : `Preview: ${plural(t.length, 'dose')} a day${t.length ? ` at ${t.join(', ')}` : ''}`; };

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
    el.innerHTML = `<div class="app fs${re ? '' : ' enter'}"><header class="fhd"><a class="xbtn sq" href="#/meds" aria-label="Close">${I.x}</a><div><p class="k">EDIT</p><h1 class="title">Gone from the arc</h1></div></header>
      <div class="pg"><p class="sub">That medication isn't on the arc any more.</p><p style="margin-top:16px"><a class="btn btn--sun sq" href="#/meds">Back to My meds</a></p></div></div>`;
    return;
  }
  const soundIds = Object.keys(core.SOUNDS);
  const perm = core.notifPermission();
  const today = core.ymd(new Date());
  const prn = F.mode === 'asneeded';
  el.innerHTML = `<div class="app fs${re ? '' : ' enter'}">
  <header class="fhd"><a class="xbtn sq" href="${FORM.returnTo}" aria-label="Close without saving" data-fid="close">${I.x}</a>
    <div class="fhd__txt"><p class="k">${id ? 'EDIT' : 'NEW ON THE ARC'}</p><h1 class="title">${id ? `Edit ${E(med.name)}` : 'New medication'}</h1></div></header>
  <form class="pg fpg" id="medform" novalidate data-scroll aria-label="${id ? `Edit ${E(med.name)}` : 'New medication'}">
    <div class="card pv" role="img" aria-label="${E(previewLabel(F))}" data-pv>${previewInner(F)}</div>
    <label class="k label" for="f-name">Name</label>
    <input id="f-name" class="input" name="name" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="Amoxicillin" value="${E(F.name)}" data-fid="f-name" aria-describedby="e-name">
    <p class="err" id="e-name" hidden>Give it a name. A nickname works too.</p>
    <div class="two two--amt">
      <div><label class="k label" for="f-amt">Amount</label>
        <input id="f-amt" class="input" name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="400" value="${E(F.amt)}" data-fid="f-amt" aria-describedby="h-amt e-amt"></div>
      <div><label class="k label" for="f-unit">Unit</label>
        <span class="select"><select id="f-unit" class="input" name="unit" data-fid="f-unit" aria-describedby="h-amt e-unit">
          <option value="">None</option>${core.UNITS.map(u => `<option value="${u}"${F.unit === u ? ' selected' : ''}>${u}</option>`).join('')}
        </select></span></div>
    </div>
    <p class="help" id="h-amt">Optional. Fill both to use Safety limits.</p>
    <p class="err" id="e-amt" hidden>The amount has to be a number, like 400 or 2.5.</p>
    <p class="err" id="e-unit" hidden>Pick a unit for that amount.</p>
    ${F.legacy ? `<p class="warn">Your old dose said "${E(F.legacy)}". Pop it into Amount and Unit, or keep it in the Note.</p>` : ''}
    <label class="k label" for="f-note">Note</label>
    <input id="f-note" class="input" name="note" maxlength="120" autocomplete="off" placeholder="With food" value="${E(F.note)}" data-fid="f-note">
    <span class="k label" id="l-form">Form</span>
    ${segHtml('form', 'Form', core.FORMS.map(f => [f, f]), F.form)}
    <span class="k label" id="l-col">Colour on the arc</span>
    <div class="colours" role="group" aria-labelledby="l-col">${core.COLORS.map(c => `<button type="button" class="colour sq" data-act="colour" data-c="${c}" data-fid="col-${c}" aria-label="${COLOUR_NAMES[c] || c}" aria-pressed="${c === F.color}">${sunSwatch(c, c === F.color)}</button>`).join('')}</div>
    <span class="k label">Reminders</span>
    ${segHtml('mode', 'Reminders', [['times', 'Set times'], ['every', 'Every X'], ['asneeded', 'As needed']], F.mode)}
    <div data-wrap="times"${F.mode === 'times' ? '' : ' hidden'}>
      <div class="chips" data-chips>${chipsHtml(F.times)}<span class="addtime"><button type="button" class="chip chip--add sq" data-act="addtime" data-fid="addtime">+ Add time</button><input type="time" class="addtime__in" tabindex="-1" aria-hidden="true" data-addtime></span></div>
      <div class="addrow" data-addrow hidden><label class="sr-only" for="f-addtime">New time</label><input id="f-addtime" type="time" class="input" value="12:00"><button type="button" class="btn btn--sm btn--sun sq" data-act="addconfirm">Add</button></div>
      <p class="err" id="e-times" hidden>Add at least one time, so the sun knows where to stop.</p>
    </div>
    <div class="card every" data-wrap="every"${F.mode === 'every' ? '' : ' hidden'}>
      <div class="stepper"><span class="stepper__lbl">Every</span>
        <button type="button" class="rb sq" data-act="dec" aria-label="Less often" data-fid="dec">-</button>
        <b class="stepper__v" aria-live="polite" data-ev>${F.every.n}</b>
        <button type="button" class="rb sq" data-act="inc" aria-label="More often" data-fid="inc">+</button>
        <button type="button" class="chip sq" data-act="unit" data-fid="unit" data-unit aria-label="Unit: ${F.every.unit === 'h' ? 'hours' : 'minutes'}. Tap to switch">${F.every.unit === 'h' ? 'hours' : 'minutes'}</button></div>
      <div class="two"><div><label class="k label" for="f-from">From</label><input id="f-from" class="input" type="time" value="${F.from}" data-fid="f-from"></div>
        <div><label class="k label" for="f-until">Until</label><input id="f-until" class="input" type="time" value="${F.until}" data-fid="f-until"></div></div>
      <p class="slip" aria-live="polite" data-summary>${E(summaryText(F))}</p>
    </div>
    <div data-wrap="prn"${prn ? '' : ' hidden'}>
      <p class="slip">No alarms, no spot on the arc. It waits Off the arc on Today, next to an "I took one" button.</p>
    </div>
    <div data-chkbox role="status" aria-live="polite"></div>
    ${limsHtml(F)}
    ${aptHtml(F, id)}
    <div data-wrap="days"${prn ? ' hidden' : ''}>
      <span class="k label" id="l-days">Repeat on</span>
      <div class="days" role="group" aria-labelledby="l-days" data-days>${DAY_ORDER.map(d => `<button type="button" class="day sq" data-act="day" data-d="${d}" data-fid="day-${d}" aria-label="${DAY_FULL[d]}" aria-pressed="${F.days.includes(d)}">${DAY_FULL[d].slice(0, 2)}</button>`).join('')}</div>
      <p class="err" id="e-days" hidden>Pick at least one day.</p>
    </div>
    <span class="k label">Course ends</span>
    ${segHtml('ends', 'Course ends', [['ongoing', 'Ongoing'], ['date', 'On a date']], F.endOn ? 'date' : 'ongoing')}
    <div data-wrap="end"${F.endOn ? '' : ' hidden'}><label class="k label" for="f-end">Last day</label><input id="f-end" class="input" type="date" min="${today}" value="${E(F.end)}" data-fid="f-end"><p class="err" id="e-end" hidden>Pick the last day.</p></div>
    <p class="help" data-endhelp>${F.endOn ? 'After the last day its alarms go quiet and it moves to Finished.' : 'Keeps going until you nap or remove it.'}</p>
    <div data-wrap="remind"${prn ? ' hidden' : ''}>
      <span class="k label">How to remind</span>
      ${segHtml('remind', 'How to remind', [['alarm', 'Alarm'], ['notify', 'Notification'], ['silent', 'Silent']], F.remind)}
      <p class="help" data-remindhelp>${REMIND_HELP[F.remind]}</p>
      ${perm !== 'granted' ? `<p class="warn">Notifications are off, so Pillbell can only remind you while it's open. <a class="lnk" href="#/settings">Turn them on in Settings</a>.</p>` : ''}
      <div class="card acard" data-wrap="alarm"${F.remind === 'alarm' ? '' : ' hidden'}>
        <div class="acard__row"><span class="acard__lbl"><b>Sound</b><small>Tap to hear the next one</small></span>
          <button type="button" class="chip sq" data-act="sound" data-fid="sound" aria-label="Sound: ${E(core.SOUNDS[F.sound]?.name || '')}. Tap for the next sound">${I.speaker}<span data-soundname>${E(core.SOUNDS[F.sound]?.name || soundIds[0])}</span></button></div>
        <div class="acard__row"><span class="acard__lbl"><b>Ring until I respond</b><small data-ringhelp>${F.ringUntil ? 'Keeps ringing for 5 minutes' : 'Otherwise it rings for a minute'}</small></span>
          <button type="button" class="switch" role="switch" data-act="ring" data-fid="ring" aria-checked="${F.ringUntil}" aria-label="Ring until I respond"><span></span></button></div>
      </div>
    </div>
    ${id ? `<div class="delzone" data-del>${delHtml(F)}</div>` : ''}
  </form>
  <footer class="ffoot"><button type="submit" form="medform" class="btn btn--sun btn--block btn--lg sq" data-save data-fid="save">${id ? 'Save changes' : 'Add to my day'}</button></footer>
</div>`;
  const r = el.querySelector('.app'), form = r.querySelector('form');
  let session = null, failing = false;
  const $ = s => r.querySelector(s);
  const show = (s, on) => { const n = $(s); if (n) n.hidden = !on; };
  const refreshPreview = () => { const pv = $('[data-pv]'); pv.innerHTML = previewInner(F); pv.setAttribute('aria-label', previewLabel(F)); };
  const refreshEvery = () => {
    $('[data-ev]').textContent = F.every.n;
    const u = $('[data-unit]'); u.textContent = F.every.unit === 'h' ? 'hours' : 'minutes';
    u.setAttribute('aria-label', `Unit: ${F.every.unit === 'h' ? 'hours' : 'minutes'}. Tap to switch`);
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
    r.querySelectorAll('.gapchips input').forEach(i => { i.checked = Number(i.value) === F.minGap; });
  };
  const refreshFoot = () => {
    const btn = $('[data-save]'), note = $('#save-note');
    if (failing && !note) {
      btn.insertAdjacentHTML('beforebegin', '<p class="ffoot__note" id="save-note">These times break your limits. You can still save.</p>');
      btn.setAttribute('aria-describedby', 'save-note');
    } else if (!failing && note) { note.remove(); btn.removeAttribute('aria-describedby'); }
    btn.textContent = failing ? 'Save anyway' : id ? 'Save changes' : 'Add to my day';
    btn.classList.toggle('btn--sun', !failing); btn.classList.toggle('btn--ghost', failing);
  };
  const refreshChk = () => {
    const box = $('[data-chkbox]'), model = chkModel(F);
    failing = !!model;
    let html = '';
    if (FORM.chkOk && !model) {
      html = `<div class="card chk chk--ok" data-chk><p class="chk__ok"><span class="tag tag--taken stamp">SORTED</span>${E(FORM.chkOk)}</p>
        <button type="button" class="lnk sq" data-act="unfix" data-fid="unfix">Put my times back</button></div>`;
    } else if (model) {
      FORM.chkOk = null;
      html = `<div class="card chk" data-chk><p class="k chk__k">Schedule check</p><p class="chk__t">These times break your limits.</p>
        <ul class="chk__facts">${model.lines.map(l => `<li>${l}</li>`).join('')}</ul>
        ${model.sug ? `<div class="chk__fix"><button type="button" class="btn btn--gold sq" data-act="fixit" data-fid="fixit" aria-describedby="chk-sug">Fix it for me</button>
          <p class="help" id="chk-sug">Makes it ${model.sug.join(', ')}</p></div>` : ''}</div>`;
    }
    if (box.dataset.html !== html) {
      const was = box.dataset.html;
      box.innerHTML = html; box.dataset.html = html;
      if (html && !was) box.firstElementChild.classList.add('rise');
    }
    refreshFoot();
  };
  const renderApt = (fresh, focusFid) => {
    const box = $('[data-apt]'); if (!box) return;
    box.outerHTML = aptHtml(F, id, fresh);
    if (focusFid) $(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
  };
  const refresh = () => { refreshEvery(); refreshLims(); refreshChk(); refreshPreview(); };
  const edited = () => { FORM.chkOk = null; FORM.undo = null; refresh(); };
  const addTime = t => {
    if (!/^\d\d:\d\d$/.test(t)) return;
    if (session === t) return;
    if (session) F.times = F.times.filter(x => x !== session);
    if (F.times.includes(t)) { session = null; renderChips(); ctx.toast(`${t} is already on the arc`); return; }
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
      if (name === 'ends') {
        F.endOn = v === 'date'; show('[data-wrap="end"]', F.endOn);
        $('[data-endhelp]').textContent = F.endOn ? 'After the last day its alarms go quiet and it moves to Finished.' : 'Keeps going until you nap or remove it.';
      }
      if (name === 'remind') { F.remind = v; $('[data-remindhelp]').textContent = REMIND_HELP[v]; show('[data-wrap="alarm"]', v === 'alarm'); }
      return;
    }
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'colour') {
      F.color = t.dataset.c;
      r.querySelectorAll('.colour').forEach(b => { const on = b === t; b.setAttribute('aria-pressed', String(on)); b.innerHTML = sunSwatch(b.dataset.c, on); });
      replay(t.querySelector('svg'), 'pop');
      refreshPreview();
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
    else if (act === 'apt') { F.aptOpen = !F.aptOpen; t.setAttribute('aria-expanded', String(F.aptOpen)); show('#apt-body', F.aptOpen); }
    else if (act === 'aptadd') {
      const o = core.medById(F.aptId);
      if (!o || !F.aptGap) { show('#e-apt', true); (o ? $('[name="aptgap"]') : $('#f-aptmed'))?.focus(); return; }
      F.apart = [...F.apart.filter(x => x.id !== o.id), { id: o.id, gap: F.aptGap }];
      const g = F.aptGap; F.aptId = ''; F.aptGap = 0;
      renderApt(o.id, $('#f-aptmed') ? 'f-aptmed' : 'apt');
      say(`Keeping ${core.gapText(g)} from ${o.name}.`);
      edited();
    } else if (act === 'aptrm') {
      const rid = t.dataset.id, o = core.medById(rid);
      const done = () => { F.apart = F.apart.filter(x => x.id !== rid); renderApt(null, $('#f-aptmed') ? 'f-aptmed' : 'apt'); edited(); if (o) say(`Rule removed. ${o.name} is no longer kept apart.`); };
      const row = t.closest('.apt__row');
      if (rm() || !row) done(); else { row.classList.add('leaving'); setTimeout(done, 220); }
    }
    else if (act === 'fixit') fixIt();
    else if (act === 'unfix') unfix();
    else if (act === 'sound') {
      const ids = Object.keys(core.SOUNDS);
      F.sound = ids[(ids.indexOf(F.sound) + 1) % ids.length];
      $('[data-soundname]').textContent = core.SOUNDS[F.sound].name;
      t.setAttribute('aria-label', `Sound: ${core.SOUNDS[F.sound].name}. Tap for the next sound`);
      if (!core.ringing.length) core.startSound(3, F.sound);
    } else if (act === 'ring') {
      F.ringUntil = !F.ringUntil; t.setAttribute('aria-checked', String(F.ringUntil));
      $('[data-ringhelp]').textContent = F.ringUntil ? 'Keeps ringing for 5 minutes' : 'Otherwise it rings for a minute';
    } else if (act === 'askdel') { FORM.confirmDel = true; $('[data-del]').innerHTML = delHtml(F); $('[data-act="keep"]').focus(); }
    else if (act === 'keep') { FORM.confirmDel = false; $('[data-del]').innerHTML = delHtml(F); $('[data-act="askdel"]').focus(); }
    else if (act === 'dodel') {
      const name = med.name; FORM.key = ''; FORM.confirmDel = false;
      core.removeMed(id); ctx.toast(`${name} is off the arc.`); ctx.go('#/meds');
    }
  });
  r.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'f-name') { F.name = t.value; if (t.value.trim()) { t.classList.remove('is-bad'); show('#e-name', false); } refreshPreview(); }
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
  });
  r.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'f-unit' && F.unit !== t.value) { F.unit = t.value; edited(); }
    else if (t.name === 'gap' && F.minGap !== Number(t.value)) { F.minGap = Number(t.value); edited(); }
    else if (t.id === 'f-aptmed') { F.aptId = t.value; if (F.aptId && F.aptGap) show('#e-apt', false); }
    else if (t.name === 'aptgap') { F.aptGap = Number(t.value); if (F.aptId && F.aptGap) show('#e-apt', false); }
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
      else if (bad[0] === '#e-times') $('[data-act="addtime"]')?.focus({ preventScroll: true });
      return;
    }
    // a rule picked but not added yet still counts: nobody wants to lose it to a missed tap
    if (F.aptId && F.aptGap && core.medById(F.aptId)) { F.apart = [...F.apart.filter(x => x.id !== F.aptId), { id: F.aptId, gap: F.aptGap }]; F.aptId = ''; F.aptGap = 0; }
    const data = formData(F), stillFailing = !!chkModel(F);
    if (!core.ringing.length) core.stopSound();
    if (F.sound !== core.S.settings.sound && core.SOUNDS[F.sound]) core.setSetting('sound', F.sound);
    core.upsertMed(data, id || undefined);
    FORM.key = '';
    ctx.toast(stillFailing ? 'Saved. Your limits still say no to these times.' : id ? 'Changes saved.' : data.mode === 'asneeded' ? `${data.name} waits Off the arc.` : `${data.name} is on the arc.`);
    ctx.go(FORM.returnTo);
  });
  return { destroy() { if (!core.ringing.length) core.stopSound(); } };
}
function delHtml(F) {
  if (!FORM.confirmDel) return `<button type="button" class="btn btn--danger btn--block sq" data-act="askdel" data-fid="askdel">Delete this medication</button>`;
  return `<div class="confirm" role="alert"><p>Delete ${E(F.name || 'this medication')} and all its alarms? Its past doses leave Stats too.</p>
    <div class="btn-row"><button type="button" class="btn btn--ghost sq" data-act="keep" data-fid="keep">Keep it</button><button type="button" class="btn btn--danger-solid sq" data-act="dodel" data-fid="dodel">Delete</button></div></div>`;
}

// =====================================================================
// A04 MY MEDS
// =====================================================================
const MEDS = { confirm: null };
const SLEEPY_SUN = `<svg width="160" height="90" viewBox="0 0 160 90" aria-hidden="true" focusable="false"><path d="M6 84H154" stroke="#1B2440" stroke-width="1.5"/><path d="M16 84A64 64 0 0 1 144 84" fill="none" stroke="#1B2440" stroke-width="1.5" stroke-dasharray="2 6" stroke-linecap="round"/><g class="nap"><circle cx="80" cy="66" r="16" fill="#F26B3A"/><path d="M72 64q3 3 6 0M82 64q3 3 6 0M75 72q5 3 10 0" stroke="#1B2440" stroke-width="2" fill="none" stroke-linecap="round"/></g></svg>`;
const pageMeds = page('meds', (el, arg, re) => {
  if (!re) MEDS.confirm = null;
  const meds = core.S.meds, today = core.ymd(new Date());
  const act = meds.filter(m => !core.isGraduated(m, today)), grad = meds.filter(m => core.isGraduated(m, today));
  const nap = act.filter(m => m.paused).length;
  const card = (m, i) => {
    const conf = MEDS.confirm === m.id, hid = `m-${i}`;
    const sched = m.mode === 'asneeded' ? 'As needed'
      : `${core.scheduleText(m)} · ${core.daysText(m.days)}${m.end ? `, until ${fmtDate(m.end)}` : ''}`;
    return `<article class="card mc${m.paused ? ' card--napping' : ''}${re ? '' : ' rise'}" data-med="${E(m.id)}" aria-labelledby="${hid}"${re ? '' : ` style="animation-delay:${Math.min(i, 10) * 60}ms"`}>
      <div class="mc__top">${miniArc(m.mode === 'asneeded' ? [] : core.timesOf(m), m.color, MINI_A04, { prn: m.mode === 'asneeded', nap: m.paused })}
        <div class="mc__body"><div class="mc__name"><h2 id="${hid}">${E(m.name)}</h2><span class="tag ${m.paused ? 'tag--idle' : 'tag--taken'}">${m.paused ? 'NAPPING' : 'ACTIVE'}</span></div>
          ${[core.doseText(m), m.form].filter(Boolean).length ? `<p class="mc__ln">${E([core.doseText(m), m.form].filter(Boolean).join(' · '))}</p>` : ''}
          <p class="mc__ln mc__sched">${E(sched)}</p>
          ${limited(m) ? `<p class="mc__ln mc__lim">${I.shield}${E(core.limitText(m))}</p>` : ''}
          ${m.note ? `<p class="mc__ln">${E(m.note)}</p>` : ''}</div></div>
      ${conf ? `<div class="confirm" role="alert"><p>Say goodbye to ${E(m.name)}? Its alarms leave with it, and its past doses leave Stats.</p>
          <div class="btn-row"><button type="button" class="btn btn--ghost btn--sm sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">Keep it</button><button type="button" class="btn btn--danger-solid btn--sm sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">Remove</button></div></div>`
        : `<div class="mc__acts"><a class="btn btn--ghost btn--sm sq" href="#/edit/${encodeURIComponent(m.id)}" aria-label="Edit ${E(m.name)}" data-fid="edit-${E(m.id)}">Edit</a>
          <button type="button" class="btn btn--ghost btn--sm sq" data-act="nap" data-id="${E(m.id)}" data-fid="nap-${E(m.id)}" aria-label="${m.paused ? 'Wake up' : 'Nap'} ${E(m.name)}">${m.paused ? 'Wake up' : 'Nap'}</button><span class="sp"></span>
          <button type="button" class="btn btn--danger btn--sm sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="Remove ${E(m.name)}">Remove</button></div>`}
    </article>`;
  };
  const gradRow = m => `<div class="fin" data-med="${E(m.id)}"><div class="fin__row">${I.sunset}
      <div class="fin__txt"><b>${E(m.name)}</b><span>${E([core.doseText(m), `Finished ${fmtDate(m.end)}`].filter(Boolean).join(' · '))}</span></div>
      ${MEDS.confirm === m.id ? '' : `<button type="button" class="iconbtn sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="Clear ${E(m.name)} from this list">${I.x}</button>`}</div>
      ${MEDS.confirm === m.id ? `<div class="confirm" role="alert"><p>Clear ${E(m.name)}? Its past doses leave Stats too.</p><div class="btn-row"><button type="button" class="btn btn--ghost btn--sm sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">Keep it</button><button type="button" class="btn btn--danger-solid btn--sm sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">Clear</button></div></div>` : ''}</div>`;
  const summary = !meds.length ? 'NOTHING YET' : `${act.length - nap} ON THE ARC · ${nap} NAPPING`;
  el.innerHTML = `<div class="app"><div class="pg${re ? '' : ' enter'}" data-scroll>
      ${hdr(summary, 'My meds')}
      ${act.length ? act.map(card).join('') + `<a class="addcard sq" href="#/add" data-fid="addcard">+ Add a medication</a>`
        : `<div class="empty${re ? '' : ' rise'}">${SLEEPY_SUN}<h2>No meds yet.</h2><p>The sky's wide open. Add one and its doses take their spots on the arc.</p>
          <a class="btn btn--sun btn--lg sq" href="#/add" data-fid="addfirst">Add a medication</a></div>`}
      ${grad.length ? `<h2 class="k sec">Finished</h2>${grad.map(gradRow).join('')}<p class="small">Courses that ran their course. They count in Stats until you clear them.</p>` : ''}
    </div>${nav('meds')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, m = core.medById(id); if (!m) return;
    const redraw = focusSel => { ctx.go('#/meds'); if (focusSel) el.querySelector(focusSel)?.focus(); };
    if (t.dataset.act === 'nap') {
      core.setPaused(id, !m.paused);
      ctx.toast(m.paused ? `${m.name} is napping. No alarms until you wake it.` : `${m.name} is back on the arc.`);
    } else if (t.dataset.act === 'ask') { MEDS.confirm = id; redraw(`[data-fid="keep-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'keep') { MEDS.confirm = null; redraw(`[data-fid="ask-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'remove') {
      MEDS.confirm = null;
      const cardEl = t.closest('[data-med]');
      const nextEl = cardEl?.nextElementSibling?.closest('[data-med]'), nextSel = nextEl ? `[data-med="${CSS.escape(nextEl.dataset.med)}"] :is(a,button)` : '[data-fid="addcard"],[data-fid="addfirst"]';
      const done = () => { core.removeMed(id); ctx.toast(`${m.name} is off the arc.`); (el.querySelector(nextSel) || el.querySelector('.phd .title'))?.focus({ preventScroll: false }); };
      if (rm() || !cardEl) return done();
      const h = cardEl.offsetHeight;
      cardEl.style.overflow = 'hidden';
      cardEl.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0, marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px', borderWidth: '0px', transform: 'scale(.94)' }],
        { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(done, done);
    }
  });
});

// =====================================================================
// A05 STATS
// =====================================================================
const STATS = { days: 7, prevI: null };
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
        const isT = j === R.rows.length - 1;
        return { label: r.date.toLocaleDateString('en-GB', { weekday: 'narrow' }), full: isT ? 'Today' : r.date.toLocaleDateString('en-GB', { weekday: 'long' }), taken: r.taken, due: r.total, sched: isT ? Math.max(todayAll, r.total) : r.total, isT };
      });
    } else {
      bars = [0, 1, 2, 3].map(w => {
        const rows = R.rows.slice(w * 7, w * 7 + 7), isT = w === 3;
        const taken = rows.reduce((a, r) => a + r.taken, 0), due = rows.reduce((a, r) => a + r.total, 0);
        const label = rows[0].date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
        return { label, full: isT ? 'This week' : `Week of ${label}`, taken, due, sched: due + (isT ? Math.max(0, todayAll - rows[6].total) : 0), isT };
      });
    }
    const rate = R.rate === null ? null : Math.round(R.rate * 100);
    const st = core.streak(now), best = bestStreak(now);
    const per = core.perMed(STATS.days, now);
    const i = wk ? 0 : 1;
    el.innerHTML = `<div class="app"><div class="pg${anim === 'intro' ? ' enter' : ''}" data-scroll>
      ${hdr("How the sun's been doing", 'Stats')}
      <div class="seg" role="group" aria-label="Period" data-seg="period" style="--n:2;--i:${fromI ?? i}"><span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" data-v="7" data-fid="p7" aria-pressed="${wk}">This week</button><button type="button" data-v="28" data-fid="p28" aria-pressed="${!wk}">Last 4 weeks</button></div>
      <div class="scards">
        <div class="card card--gold${anim ? ' rise' : ''}"><p class="k">Doses down</p>
          <p class="big" data-rate>${rate === null ? '--' : (anim && !rm() ? '0%' : rate + '%')}</p>
          <p class="cap">${R.total ? `${R.taken} of ${R.total} due doses down` : 'No doses due yet.'}</p></div>
        <div class="card card--navy${anim ? ' rise' : ''}" style="animation-delay:60ms"><p class="k">Sunny streak</p>
          <p class="big">${st}<span> ${st === 1 ? 'day' : 'days'}</span></p>
          <p class="cap">Best so far: ${best}</p></div>
      </div>
      <section class="card chart${anim ? ' rise' : ''}" style="animation-delay:120ms" aria-labelledby="ch-t">
        <h2 class="k" id="ch-t">${wk ? 'Per day' : 'Per week'}</h2>
        <div class="bars${wk ? '' : ' bars--4'}">${bars.map((b, j) => {
          const left = b.isT && b.sched > b.due, none = !b.sched;
          const v = b.sched ? b.taken / b.sched : 0, allDue = b.taken >= b.due;
          const tip = `${b.full}: ${none ? 'no doses' : `${b.taken} of ${b.sched} taken${left ? `, ${b.sched - b.due} still to come` : ''}`}`;
          return `<div class="bar" role="img" aria-label="${E(tip)}"><div class="track${left ? ' track--future' : ''}">${v > 0 ? `<span class="fill${allDue ? '' : ' fill--missed'}${b.taken < b.sched ? ' fill--part' : ''}${anim ? ' grow' : ''}" style="--v:${Math.round(v * 1e4) / 1e4};animation-delay:${j * 70}ms"></span>` : ''}</div>
            <span class="bar__lbl${b.isT ? ' is-today' : ''}" aria-hidden="true">${E(b.label)}</span><span class="bar__n" aria-hidden="true">${none ? '-' : `${b.taken}/${b.sched}`}</span></div>`;
        }).join('')}</div>
        <div class="legend" aria-hidden="true"><span><i class="lg lg--sun"></i>All down</span><span><i class="lg lg--gold"></i>Some missed</span><span><i class="lg lg--dash"></i>Still to come</span></div>
      </section>
      <section class="card permed${anim ? ' rise' : ''}" style="animation-delay:180ms" aria-labelledby="pm-t"><h2 class="k" id="pm-t">By medication</h2>
        ${per.length ? per.map((p, j) => { const v = p.total ? p.taken / p.total : 0; return `<div class="pm">
          <div class="pm__top"><b>${E(p.med.name)}</b><span>${p.taken}/${p.total}</span></div>
          <div class="htrack" role="img" aria-label="${E(`${p.med.name}: ${p.taken} of ${p.total} due doses taken`)}">${v > 0 ? `<span class="hfill${v < 1 ? ' hfill--part' : ''}${anim ? ' growx' : ''}" style="--v:${Math.round(v * 1e4) / 1e4};--med:${E(p.med.color)};animation-delay:${300 + j * 80}ms"></span>` : ''}</div></div>`; }).join('')
          : '<p class="help">Nothing counted yet. Doses show up here once they are due.</p>'}
        ${core.S.meds.some(m => m.mode === 'asneeded') ? `<p class="help">As-needed meds aren't scored. They don't keep a schedule, so there's nothing to miss.</p>` : ''}
      </section>
      <p class="small">Counted on this phone only. Nobody else sees your score.</p>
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
// A06 SETTINGS + first-run WELCOME + THEME page
// =====================================================================
const SET = { howOpen: false, calOpen: false, confirm: null, file: null };
function setupState() {
  const perm = core.notifPermission();
  return { perm, notif: perm === 'granted', installed: ctx.standalone() || !!ui.installed, tested: !!ui.tested };
}
const BELL_BTN = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-bellic><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>`;
function setupHtml() {
  const s = setupState(), n = [s.notif, s.installed, s.tested].filter(Boolean).length;
  let notifBody, notifBtn = '';
  if (s.perm === 'granted') notifBody = `<p>On. Your phone and browser still have the final say, so keep Pillbell's notifications allowed.</p>`;
  else if (s.perm === 'default') {
    notifBody = `<p>So the alarm can ring when the app is closed. Your phone and browser have the final say; if they block it, we'll show you how to switch it back on.</p>`;
    notifBtn = `<button type="button" class="btn btn--sun btn--sm sq" data-act="notif" data-fid="notif">Allow</button>`;
  } else if (s.perm === 'denied') notifBody = `<p>Blocked for now, so Pillbell can only ring while it's open. To switch it back on, open this site's settings in your browser (the icon next to the address bar, or your phone's Settings, then Notifications) and allow notifications.</p>`;
  else notifBody = ctx.isIOS && !ctx.standalone()
    ? `<p>On iPhone, notifications only work once Pillbell is on your home screen. Do step 2 first, then open Pillbell from its icon.</p>`
    : `<p>This browser can't show notifications, so Pillbell can only ring while it's open.</p>`;
  let installBody, installBtn = '';
  if (ctx.standalone()) installBody = `<p>Pillbell is on your home screen. Nice.</p>`;
  else {
    const steps = ctx.isIOS
      ? `<li>In Safari, tap Share.</li><li>Choose Add to Home Screen, then Add.</li><li>Open Pillbell from the new icon.</li>`
      : `<li><b>iPhone:</b> Share, then Add to Home Screen.</li><li><b>Android:</b> the menu, then Install app.</li><li>Open Pillbell from the new icon.</li>`;
    installBody = `<p>Phones nap apps that live in a browser tab.</p>
      ${SET.howOpen ? `<ol class="steps" id="how-steps">${steps}</ol>` : ''}
      <button type="button" class="lnk" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}"${SET.howOpen ? ' aria-controls="how-steps"' : ''}>${SET.howOpen ? 'Hide the steps' : 'Show me how'}</button>`;
    if (!s.installed) installBtn = ctx.canInstall() ? `<button type="button" class="btn btn--sun btn--sm sq" data-act="install" data-fid="install">Install</button>`
      : `<button type="button" class="btn btn--ghost btn--sm sq" data-act="didit" data-fid="didit" aria-label="Done: Pillbell is on my home screen">Done</button>`;
  }
  const stamp = t => `<span class="tag tag--taken stamp">${t}</span>`;
  return `<section class="card setup" aria-labelledby="setup-h">
    <div class="setup__hd"><h2 class="k" id="setup-h">Getting set up</h2><span class="setup__n" aria-live="polite">${n} of 3</span>
      <span class="pips" aria-hidden="true">${[s.notif, s.installed, s.tested].map(d => `<i${d ? ' class="on"' : ''}></i>`).join('')}</span></div>
    <div class="srow"><span class="srow__n" aria-hidden="true">1</span><div class="srow__b"><h3>Allow reminders</h3>${notifBody}</div>${s.notif ? stamp('ON') : notifBtn}</div>
    <div class="srow"><span class="srow__n" aria-hidden="true">2</span><div class="srow__b"><h3>Put Pillbell on your home screen</h3>${installBody}</div>${s.installed ? stamp('DONE') : installBtn}</div>
    <div class="srow"><span class="srow__n" aria-hidden="true">3</span><div class="srow__b"><h3>Test the ding</h3><p>Turn the volume up first. <button type="button" class="lnk lnk--in" data-act="fullalarm" data-fid="fullalarm">See the full alarm</button></p></div>
      ${s.tested ? stamp('HEARD IT') : ''}<button type="button" class="btn btn--ghost btn--icon sq" data-act="ding" data-fid="ding" aria-label="Ding me now">${BELL_BTN}</button></div>
  </section>`;
}
async function setupAction(act, t, redraw) {
  if (act === 'notif') {
    const p = await core.askNotify();
    if (p === 'granted') { core.scheduleAhead(); ctx.toast('Reminders are on.'); }
    else if (p === 'denied') ctx.toast('Notifications are blocked. Pillbell rings while it is open.');
    redraw('notif');
  } else if (act === 'install') { await ctx.install(); redraw(); }
  else if (act === 'how') { SET.howOpen = !SET.howOpen; redraw('how'); }
  else if (act === 'didit') { ui.installed = true; saveUi(); SET.howOpen = false; redraw('how'); }
  else if (act === 'ding') {
    if (!core.ringing.length) core.startSound(3);
    ui.tested = true; saveUi(); redraw('ding');
    replay(document.querySelector('[data-bellic]'), 'ding');
  } else if (act === 'fullalarm') { ui.tested = true; saveUi(); core.testAlarm(); }
  else return false;
  return true;
}

const pageSettings = page('settings', (el, arg, re) => {
  let alive = true;
  if (!re) { SET.confirm = null; SET.file = null; SET.calOpen = false; }
  function draw(intro, focusFid) {
    if (!alive) return;
    const S = core.S.settings, theme = ctx.THEMES.find(t => t.id === S.theme) || ctx.THEMES[0];
    const conf = SET.confirm;
    el.innerHTML = `<div class="app"><div class="pg${intro ? ' enter' : ''}" data-scroll>
      ${hdr('Fine-tuning', 'Settings')}
      ${setupHtml()}
      <h2 class="k sec">Alarm</h2>
      <div class="card list">
        <div class="srow srow--col"><h3>Sound</h3><div class="chips" role="group" aria-label="Alarm sound">${Object.entries(core.SOUNDS).map(([id, s]) => `<button type="button" class="chip chip--sm sq" data-act="sound" data-v="${id}" data-fid="snd-${id}" aria-pressed="${S.sound === id}">${E(s.name)}</button>`).join('')}</div></div>
        <div class="srow srow--col"><h3>Snooze length</h3><p>How long "more minutes" waits before ringing again.</p>
          <div class="chips" role="group" aria-label="Snooze length">${[5, 10, 15, 30].map(n => `<button type="button" class="chip chip--sm sq" data-act="snooze" data-v="${n}" data-fid="snz-${n}" aria-pressed="${S.snooze === n}">${n} min</button>`).join('')}</div></div>
        <div class="srow srow--cal"><div class="srow__b"><h3>Backup alarm in your calendar</h3><p>Adds every dose as a calendar event, all labelled Pillbell. Calendar alerts ring even when the phone is locked, where the app's own alarm may not.</p></div><button type="button" class="btn btn--ghost btn--sm sq" data-act="ics" data-fid="ics" aria-label="Add a backup alarm to your calendar">Add</button></div>
        <details class="cal"${SET.calOpen ? ' open' : ''} data-cal>
          <summary class="cal__sum" data-fid="cal"><span>Keep it in its own calendar</span>${I.down}</summary>
          <div class="cal__body">
            <p>Every event is labelled Pillbell, so one search finds them all.</p>
            <h4 class="k">iPhone</h4>
            <p>In Calendar, tap Calendars, Add Calendar, name it Pillbell. Open the file, tap Add All and choose Pillbell. To remove everything, delete that calendar.</p>
            <h4 class="k">Android</h4>
            <p>On calendar.google.com: Settings, Add calendar, Create new calendar named Pillbell. Then Import &amp; export, pick the file and choose Pillbell. Set that calendar's default notification to 0 minutes so each dose alerts you. To remove everything, delete that calendar.</p>
            <p class="cal__tip">Changed your meds? Delete the Pillbell calendar and import the new file.</p>
          </div>
        </details>
      </div>
      <h2 class="k sec">Your data</h2>
      <div class="card list">
        <div class="srow"><div class="srow__b"><h3>Save a backup</h3><p>A small file with your meds and history.</p></div><button type="button" class="btn btn--ghost btn--sm sq" data-act="export" data-fid="export" aria-label="Save a backup">Save</button></div>
        <div class="srow${conf === 'import' ? ' srow--col' : ''}"><div class="srow__b"><h3>Restore a backup</h3><p>Replaces what's on this phone. We ask first.</p></div>
          ${conf === 'import' && SET.file ? `<div class="confirm" role="alert"><p>Replace ${plural(core.S.meds.length, 'medication')} and all history on this phone with "${E(SET.file.name)}"? This can't be undone.</p>
            <div class="btn-row"><button type="button" class="btn btn--ghost btn--sm sq" data-act="cancel" data-fid="keepmine">Keep mine</button><button type="button" class="btn btn--danger-solid btn--sm sq" data-act="doimport" data-fid="doimport">Replace</button></div></div>`
            : `<button type="button" class="btn btn--ghost btn--sm sq" data-act="import" data-fid="import" aria-label="Restore a backup">Restore</button>`}
          <input type="file" accept="application/json,.json" data-file hidden></div>
        <div class="srow srow--col">${conf === 'wipe' ? `<div class="confirm" role="alert"><p>Erase all meds, history and settings from this phone? This can't be undone.</p>
            <div class="btn-row"><button type="button" class="btn btn--ghost btn--sm sq" data-act="cancel" data-fid="keepall">Keep everything</button><button type="button" class="btn btn--danger-solid btn--sm sq" data-act="dowipe" data-fid="dowipe">Erase</button></div></div>`
            : `<button type="button" class="btn btn--danger btn--block btn--sm sq" data-act="wipe" data-fid="wipe">Erase everything</button>`}</div>
      </div>
      <h2 class="k sec">Look</h2>
      <a class="card linkrow sq" href="#/themes" data-fid="themes" aria-label="Theme: ${E(theme.name)}. Change theme">
        <svg width="56" height="40" viewBox="0 0 56 40" aria-hidden="true" focusable="false"><rect x=".75" y=".75" width="54.5" height="38.5" rx="8" fill="#FBEFD9" stroke="#1B2440" stroke-width="1.5"/><path d="M6 32H50M12 32A16 16 0 0 1 44 32" fill="none" stroke="#1B2440" stroke-width="1.5"/><circle cx="20" cy="22" r="5" fill="#F26B3A"/></svg>
        <span class="linkrow__t"><b>Theme</b><span>${E(theme.name)}</span></span>${I.chev}</a>
      <div class="privacy">${I.lock}<p>Everything stays on this phone. No account, no cloud, no tracking.</p></div>
      <p class="small fine">Pillbell is a reminder, not medical advice. Your doctor or pharmacist has the last word.</p>
    </div>${nav('settings')}</div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.querySelector('[data-cal]').addEventListener('toggle', e => { SET.calOpen = e.target.open; });
    r.querySelector('[data-file]').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      SET.file = f; SET.confirm = 'import'; draw(false, 'keepmine');
    });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, t, f => draw(false, f))) return;
      if (act === 'sound') { core.setSetting('sound', t.dataset.v); if (!core.ringing.length) core.startSound(3, t.dataset.v); }
      else if (act === 'snooze') core.setSetting('snooze', Number(t.dataset.v));
      else if (act === 'ics') { if (core.exportIcs()) ctx.toast('Calendar file saved. Open it to add the doses.'); else ctx.toast('Nothing to add yet. Add a med first.'); }
      else if (act === 'export') { core.exportBackup(); ctx.toast('Backup saved to your downloads.'); }
      else if (act === 'import') { const f = r.querySelector('[data-file]'); f.value = ''; f.click(); }
      else if (act === 'cancel') { const was = SET.confirm; SET.confirm = null; SET.file = null; draw(false, was === 'wipe' ? 'wipe' : 'import'); }
      else if (act === 'doimport') {
        const f = SET.file; SET.confirm = null; SET.file = null;
        try {
          await core.importBackup(f);
          core.setSetting('onboarded', true);
          ctx.toast(`Backup restored: ${plural(core.S.meds.length, 'medication')}.`);
          if (core.S.settings.theme !== 'sunarc') { hideUndo(); ctx.setTheme(core.S.settings.theme); }
        } catch (err) { ctx.toast("That file isn't a Pillbell backup."); draw(false, 'import'); }
      } else if (act === 'wipe') { SET.confirm = 'wipe'; draw(false, 'keepall'); }
      else if (act === 'dowipe') {
        SET.confirm = null; ui = {}; saveUi(); lsSet(LS_CELEB, null);
        core.wipe(); core.setSetting('theme', 'sunarc');   // erasing data keeps the look you picked
        hideUndo(); ctx.toast('Everything erased. Clear skies.'); ctx.go('#/welcome');
      }
    });
  }
  draw(!re);
  return { destroy() { alive = false; if (!core.ringing.length) core.stopSound(); } };
});

const pageWelcome = page('welcome', (el, arg, re) => {
  let alive = true;
  function draw(intro, focusFid) {
    if (!alive) return;
    el.innerHTML = `<div class="app"><div class="pg${intro ? ' enter' : ''}" data-scroll>
      ${hdr('Welcome to Pillbell', 'Quick setup', `<p class="sub">Three taps and the sun's ready to rise.</p>`)}
      ${setupHtml()}
      <p class="small fine">Pillbell is a reminder, not medical advice. Your doctor or pharmacist has the last word.</p>
    </div>
    <footer class="wfoot"><button type="button" class="btn btn--sun btn--block btn--lg sq" data-act="first" data-fid="first">Add my first med</button>
      <button type="button" class="lnk wfoot__skip" data-act="skip" data-fid="skip">Skip for now</button></footer></div>`;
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
  return { destroy() { alive = false; } };
});

const pageThemes = page('themes', (el, arg, re) => {
  const cur = core.S.settings.theme;
  const curOk = ctx.THEMES.some(x => x.id === cur && x.ready);
  el.innerHTML = `<div class="app"><div class="pg${re ? '' : ' enter'}" data-scroll>
    <header class="phd phd--back"><a class="xbtn sq" href="#/settings" aria-label="Back to settings" data-fid="back">${I.back}</a><div class="phd__txt"><p class="k">Settings</p><h1 class="title">Theme</h1></div></header>
    <p class="sub">Same meds, same alarms. Just a different sky.</p>
    ${ctx.THEMES.map((t, i) => {
      const sw = t.swatch || [], on = t.id === cur || (!curOk && i === 0);
      return `<button type="button" class="card tc sq${on ? ' is-on' : ''}${t.ready ? '' : ' is-soon'}${re ? '' : ' rise'}" style="animation-delay:${i * 60}ms" data-act="wear" data-id="${E(t.id)}" data-fid="wear-${E(t.id)}"
          aria-pressed="${on}"${t.ready ? '' : ' aria-disabled="true"'}>
        <svg width="64" height="48" viewBox="0 0 64 48" aria-hidden="true" focusable="false"><rect x=".75" y=".75" width="62.5" height="46.5" rx="9" fill="${E(sw[0] || '#fff')}" stroke="#1B2440" stroke-width="1.5"/><rect x="8" y="9" width="30" height="5" rx="2.5" fill="${E(sw[1] || NAVY)}"/><rect x="8" y="19" width="20" height="4" rx="2" fill="${E(sw[3] || GOLD)}"/><circle cx="46" cy="30" r="9" fill="${E(sw[2] || SUN)}"/><rect x="8" y="32" width="24" height="7" rx="3.5" fill="${E(sw[4] || SKY)}" stroke="${E(sw[1] || NAVY)}" stroke-width="1"/></svg>
        <span class="tc__t"><b>${E(t.name)}</b><span>${E(t.tagline || '')}</span></span>
        ${on ? '<span class="tag tag--taken">IN USE</span>' : t.ready ? '' : '<span class="tag tag--idle">SOON</span>'}</button>`;
    }).join('')}
  </div>${nav('settings')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act="wear"]'); if (!t) return;
    const th = ctx.THEMES.find(x => x.id === t.dataset.id);
    if (!th?.ready || th.id === cur) return;
    hideUndo();
    ctx.setTheme(th.id);
    ctx.toast('New look on.');
  });
});

// =====================================================================
// A03 ALARM (inside #ring)
// =====================================================================
let ringObs = null;
function clearResult() { document.querySelectorAll('.sa-result').forEach(n => n.remove()); }
function showResult(title, text, face = 'happy') {
  clearResult();
  const r = document.createElement('div');
  r.className = 'sa-result'; r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-label', title);
  r.innerHTML = `<div class="sa-result__in up" role="status">
      <svg width="150" height="150" viewBox="-75 -75 150 150" aria-hidden="true" focusable="false"><g class="rays fb"><path d="M0 -50v-14M0 50v14M-50 0h-14M50 0h14M36 36l9 9M-36 -36l-9 -9M36 -36l9 -9M-36 36l-9 9" stroke="#1B2440" stroke-width="4" stroke-linecap="round"/></g><circle r="42" fill="#F2B84B" stroke="#1B2440" stroke-width="3"/><path d="${FACE[face]}" fill="#1B2440" stroke="#1B2440" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <h1 class="sa-result__t">${E(title)}</h1><p class="sa-result__x">${E(text)}</p></div>
    <button type="button" class="btn btn--navy btn--block btn--lg sq" data-back>Back to today</button>`;
  setMeta(META_ALARM);
  let tm;
  const close = goToday => { clearTimeout(tm); r.remove(); setMeta(META.base); if (goToday) ctx.go('#/today'); };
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
    // would logging this dose now break a limit? (HOLD UP strip + the sheet on Gulped it)
    const k = !it.test && limited(it.med) ? core.checkTake(it.med.id, { skipKey: it.key }) : null;
    return { ...it, hold: k && !k.ok ? k : null };
  });
  if (!list.length) return;
  const n = list.length, test = list.every(i => i.test), first = list[0];
  const snoozeMin = core.S.settings.snooze;
  const shown = list.slice(0, 3), multi = n > 1;
  setMeta(META_ALARM);
  el.innerHTML = `<div class="al ring${first.hold ? ' is-hold' : ''}">
    <p class="k al__eb">Psst... it's pill o'clock</p>
    <p class="al__time time">${E(first.time)}</p>
    <svg class="al__art" width="220" height="150" viewBox="0 0 220 150" aria-hidden="true" focusable="false">
      <path d="M10 140H210" stroke="#1B2440" stroke-width="2"/><path d="M30 140A80 80 0 0 1 190 140" fill="none" stroke="#1B2440" stroke-width="2" stroke-dasharray="2 7" stroke-linecap="round"/>
      <g class="wave"><path d="M48 52a70 70 0 0 0 0 40M172 52a70 70 0 0 1 0 40"/></g>
      <g class="wave wave2"><path d="M34 42a90 90 0 0 0 0 60M186 42a90 90 0 0 1 0 60"/></g>
      <g class="alarm-sun"><g transform="translate(110 72)"><g class="rays rays--fast fb"><path d="M0 -44v-12M0 44v12M-44 0h-12M44 0h12M31 31l8 8M-31 -31l-8 -8M31 -31l8 -8M-31 31l-8 8" stroke="#1B2440" stroke-width="4" stroke-linecap="round"/></g>
        <circle r="38" fill="#F2B84B" stroke="#1B2440" stroke-width="3"/><circle cx="-12" cy="-6" r="4" fill="#1B2440"/><circle cx="12" cy="-6" r="4" fill="#1B2440"/><ellipse cx="0" cy="13" rx="9" ry="8" fill="#1B2440"/></g></g>
    </svg>
    <div class="al__cards${multi ? ' multi' : ''}">${shown.map((it, i) => {
      const sub = [it.test ? it.med.dose : core.doseText(it.med), it.med.note].filter(Boolean).join(', ');
      const H = i === 0 && !multi ? 'h1' : 'h2';
      let hold = '';
      if (it.hold) {
        const k = it.hold, mx = k.problems.find(p => p.type === 'max'), gp = k.problems.find(p => p.type === 'gap'), ap = k.problems.find(p => p.type === 'apart');
        const txt = multi ? 'Over your limit right now.' : mx ? `That would make ${amt(mx.after, k.unit)} in 24 h, over your ${amt(mx.max, k.unit)} max.`
          : gp ? `Only ${durText(Math.max(1, (Date.now() - gp.last) / 60e3))} since the last one. Your gap is ${core.gapText(gp.gap)}.`
            : ap ? `You logged ${ap.other} at ${core.hm(new Date(ap.last))}. Keep them ${core.gapText(ap.gap)} apart, so next from ${clockAt(ap.next)}.`
              : 'Over your limit right now.';
        hold = `<p class="al__hold" id="al-hold-${i}"><b>HOLD UP</b>${E(txt)}</p>`;
      }
      return `<div class="al__card up" style="animation-delay:${i * 80}ms">${medDot(it.med.color, 28)}<div class="al__ct">
        <${H}>${E(it.med.name)}</${H}>${sub || multi ? `<p>${E([sub, multi ? it.time : ''].filter(Boolean).join(' · '))}</p>` : ''}${hold}</div></div>`;
    }).join('')}${n > 3 ? `<p class="al__more">+${n - 3} more due now: ${E(list.slice(3).map(i => i.med.name).join(', '))}</p>` : ''}</div>
    <div class="al__acts">
      <button type="button" class="btn btn--navy btn--xl btn--block sq" data-act="gulp"${shown.some(i => i.hold) ? ` aria-describedby="${shown.map((it, i) => it.hold ? `al-hold-${i}` : '').filter(Boolean).join(' ')}"` : ''}>${multi ? `Gulped all ${n}` : 'Gulped it'}</button>
      <div class="al__row"><button type="button" class="btn btn--line sq" data-act="snooze">${snoozeMin} more minutes</button><button type="button" class="btn btn--line sq" data-act="skip">${multi ? 'Skip these' : 'Skip this one'}</button></div>
    </div>
  </div>`;
  el.setAttribute('aria-label', test ? 'Test ding' : `Pill o'clock: ${list.map(i => i.med.name).join(', ')}`);
  ringObs?.disconnect();
  ringObs = new MutationObserver(() => { if (el.hidden) { ringObs.disconnect(); ringObs = null; if (!document.querySelector('.sa-result')) setMeta(META.base); } });
  ringObs.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  const box = el.querySelector('.al');
  // Take doses off the ringing list without logging them: they stay DUE on Today and do not ring again.
  const release = keys => { core.snooze(keys); keys.forEach(k => { delete core.S.snooze[k]; }); core.save(); };
  const label = arr => arr.length > 1 ? plural(arr.length, 'dose') : `${arr[0].med.name} ${arr[0].time}`;
  box.addEventListener('click', async e => {
    const t = e.target.closest('[data-act]'); if (!t || WHOA.open) return;
    box.classList.remove('ring');
    if (t.dataset.act === 'gulp') {
      const held = list.filter(i => i.hold), ok = list.filter(i => !i.hold);
      if (!held.length) {
        list.forEach(i => core.answer(i.key, 'taken'));
        showResult(test ? "That's the ding." : 'Down the hatch.', test ? 'Test done. Nothing was logged.' : multi ? `All ${n} logged. The sun approves.` : `${first.med.name} ${first.time} is on the arc.`);
        return;
      }
      core.stopSound(); navigator.vibrate?.(0);   // the user has responded
      const mixed = ok.length > 0;
      const v = await whoa({ items: held.map(i => ({ med: i.med, c: i.hold })), inertEl: box, opener: t,
        primary: mixed ? `Log the other ${ok.length}` : 'Not now', secondary: multi ? `Log all ${n} anyway` : 'Log it anyway' });
      if (!core.ringing.some(k => list.some(i => i.key === k))) return;   // answered elsewhere meanwhile
      if (v === 'secondary') {
        list.forEach(i => core.answer(i.key, 'taken'));
        showResult('Down the hatch.', multi ? `All ${n} logged, over your limit.` : `${first.med.name} ${first.time} is on the arc, over your limit.`);
      } else if (v === 'primary' && mixed) {
        ok.forEach(i => core.answer(i.key, 'taken'));
        release(held.map(i => i.key));
        showResult('Down the hatch.', `${label(ok)} logged. ${label(held)} ${held.length > 1 ? 'stay' : 'stays'} on today. Nothing else was logged.`);
      } else if (!mixed) {
        release(held.map(i => i.key));
        showResult(held.length > 1 ? 'Holding those.' : 'Holding that one.', `${label(held)} ${held.length > 1 ? 'stay' : 'stays'} on today. Nothing was logged.`, 'flat');
      } else box.classList.add('ring');   // mixed + Escape / scrim: back on the alarm, nothing logged yet
    } else if (t.dataset.act === 'snooze') {
      const back = core.hm(new Date(Date.now() + snoozeMin * 60e3));
      core.snooze();
      showResult('Snoozing.', test ? 'Test done. Nothing was logged.' : `Back at ${back}, same sun, same spot.`, 'flat');
    } else if (t.dataset.act === 'skip') {
      core.skip();
      showResult('Skipped.', test ? 'Test done. Nothing was logged.' : `No judgement here. ${multi ? 'They stay' : 'It stays'} on the arc as skipped.`, 'shrug');
    }
  });
  requestAnimationFrame(() => el.querySelector('[data-act="gulp"]')?.focus({ preventScroll: true }));
}

// ---------- leave animation (main.js awaits it before drawing the next page) ----------
function leave(el, from, to) {
  if (from === 'today') hideUndo();
  if (rm()) return Promise.resolve();
  const sheet = (from === 'add' || from === 'edit') && el.querySelector('.fs');
  if (sheet) return sheet.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 260, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).finished.catch(() => {});
  const pg = el.querySelector('.app > .pg, .app > .td');
  if (!pg) return Promise.resolve();
  return pg.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
}

export default {
  id: 'sunarc',
  fonts: 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=DM+Sans:wght@400;500;700&display=swap',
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
