// Sun Arc: a smiling sun walks across the day's arc. Each scheduled dose is a dot pinned to the arc
// at its exact time; the sun's position is the current time. As-needed meds sit "Off the arc".
// Source of truth for look, copy and motion: the designer's DESIGN-SPEC.md and artboards A01-A07.
// Data and logic all come from js/core.js; the behaviour mirrors themes/gumball/views.js.
// Every visible text is L('English', 'Français'): the language is fixed at start-up.
import { L, locale } from '../../js/i18n.js';

let core, ctx;
const bind = c => { ctx = c; core = c.core; };
const E = s => core.esc(s);
const rm = () => ctx.reduceMotion();
const META_DAY = '#FBEFD9', META_NIGHT = '#1B2440';
const MAIN = new Set(['today', 'meds', 'stats', 'settings', 'themes']);
const OPEN = new Set(['due', 'upcoming', 'missed']);
const COLOUR_NAMES = L({ '#FF9A52': 'Tangerine', '#FFD84A': 'Lemon', '#7CCBFF': 'Sky', '#B79CFF': 'Lilac', '#FF8FC7': 'Pink', '#7FE0A8': 'Mint', '#FF6B6B': 'Coral', '#FFFFFF': 'White' },
  { '#FF9A52': 'Mandarine', '#FFD84A': 'Citron', '#7CCBFF': 'Ciel', '#B79CFF': 'Lilas', '#FF8FC7': 'Rose', '#7FE0A8': 'Menthe', '#FF6B6B': 'Corail', '#FFFFFF': 'Blanc' });
// 7 Jan 2024 was a Sunday: day names come from the phone's own calendar words.
const DAY_FULL = [0, 1, 2, 3, 4, 5, 6].map(d => new Date(2024, 0, 7 + d).toLocaleDateString(locale(), { weekday: 'long' }));
const DAY_SHORT = DAY_FULL.map(d => d.charAt(0).toUpperCase() + d.slice(1, 2));
const NAVY = '#1B2440', SUN = '#F26B3A', GOLD = '#F2B84B', SKY = '#8FB8E8', CREAM = '#FBEFD9';

// Small UI memory that is not app data (setup steps done). Never leaves the phone.
const LS = 'pillbell.sunarc.ui', LS_CELEB = 'sunarc.celebrated';
let ui = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const saveUi = () => { try { localStorage.setItem(LS, JSON.stringify(ui)); } catch (e) { /* private mode */ } };
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } };

// ---------- helpers ----------
function replay(el, cls) { if (!el || rm()) return; el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); }
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(s + 'T00:00').toLocaleDateString(locale(), o);
const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
// French counts 0 and 1 as singular.
const pluralFr = (n, w, p = w + 's') => `${n} ${n <= 1 ? w : p}`;
const nPl = (n, en, fr) => L(plural(n, en), pluralFr(n, fr));
const setMeta = c => { const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = c; };
// The browser bar follows the page (cream by day, navy on Today at night).
const setBase = c => setMeta(c);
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
const numT = n => L(num(n), num(n).replace('.', ','));   // shown to people: decimal comma in French
const unitWord = u => L(COUNTABLE.includes(u) ? u + 's' : u, core.unitLabel(u, 2));
const UNIT_LONG = L({ mg: 'milligrams', mcg: 'micrograms', g: 'grams', ml: 'millilitres', IU: 'international units' },
  { mg: 'milligrammes', mcg: 'microgrammes', g: 'grammes', ml: 'millilitres', IU: 'unités internationales' });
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
  return core.hm(d) + (day > today ? L(' tomorrow', ' demain') : '');
}
const isToday = t => core.ymd(new Date(t)) === core.ymd(new Date());
const hasMax = c => c.problems.some(p => p.type === 'max');
// Anything that can stop a take: max, gap, or a keep-apart rule (from either side).
const limited = m => !!m && (core.hasLimits(m) || core.apartRules(m.id).length > 0);
const agoAt = t => `${isToday(t) ? L('at', 'à') : L('yesterday at', 'hier à')} <b>${core.hm(new Date(t))}</b>`;
const nothingText = c => L(`Nothing logged. ${hasMax(c) ? 'Room again at' : 'Next one OK from'} ${clockAt(c.nextOk)}.`,
  `Rien de noté. ${hasMax(c) ? 'De nouveau possible à' : 'Prochaine OK dès'} ${clockAt(c.nextOk)}.`);

// ---------- icons ----------
const SV = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"${extra}>${d}</svg>`;
const I = {
  today: SV('<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 6v3M5.6 9.6l2 2M18.4 9.6l-2 2"/>'),
  meds: SV('<rect x="3" y="8" width="18" height="8" rx="4"/><path d="M12 8v8"/>'),
  add: SV('<path d="M12 5v14M5 12h14"/>'),
  stats: SV('<path d="M5 20V12M12 20V5M19 20v-8"/>'),
  settings: SV('<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="#FBEFD9"/><circle cx="15" cy="17" r="2.5" fill="#FBEFD9"/>'),
  bell: SV('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 21a2 2 0 0 0 4 0M12 3v2"/>'),
  cal: SV('<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/><circle cx="12" cy="15" r="1.6"/>'),
  x: SV('<path d="M6 6l12 12M18 6L6 18"/>'),
  xRed: '<svg class="ic-xred" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2 2l8 8M10 2l-8 8"/></svg>',
  back: SV('<path d="M15 5l-7 7 7 7"/>'),
  chev: SV('<path d="M9 5l7 7-7 7"/>'),
  down: SV('<path d="M6 9l6 6 6-6"/>'),
  shield: SV('<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>'),
  lock: SV('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  sunset: '<svg width="28" height="28" viewBox="-14 -14 28 28" aria-hidden="true" focusable="false"><path d="M-12 6H12M-8 6a8 8 0 0 1 16 0" fill="none" stroke="#1B2440" stroke-width="2"/><path d="M0 -12v4M-9 -6l2.5 2.5M9 -6l-2.5 2.5" stroke="#1B2440" stroke-width="2" stroke-linecap="round"/></svg>'
};

// ---------- the over-limit sheet: "Hang on, sunshine." ----------
function sheetFacts(c) {
  return c.problems.map(p => p.type === 'max'
    ? L(`<li><span class="sh__k">MAX</span><span>That would make <b>${E(amt(p.after, c.unit))}</b> in 24 h. Your max is <b>${E(amt(p.max, c.unit))}</b>.</span></li>`,
      `<li><span class="sh__k">MAX</span><span>Ça ferait <b>${E(amt(p.after, c.unit))}</b> en 24 h. Ton max, c’est <b>${E(amt(p.max, c.unit))}</b>.</span></li>`)
    : p.type === 'gap'
      ? L(`<li><span class="sh__k">GAP</span><span>Last one was ${agoAt(p.last)}. Your gap is <b>${core.gapText(p.gap)}</b>, so next from <b>${clockAt(p.next)}</b>.</span></li>`,
        `<li><span class="sh__k">ÉCART</span><span>La dernière, c’était ${agoAt(p.last)}. Ton écart est de <b>${core.gapText(p.gap)}</b>, donc la prochaine dès <b>${clockAt(p.next)}</b>.</span></li>`)
      : p.type === 'apart'
        ? L(`<li><span class="sh__k">APART</span><span>You logged <b>${E(p.other)}</b> ${agoAt(p.last)}. Keep them <b>${core.gapText(p.gap)}</b> apart, so next from <b>${clockAt(p.next)}</b>.</span></li>`,
          `<li><span class="sh__k">ESPACER</span><span>Tu as noté <b>${E(p.other)}</b> ${agoAt(p.last)}. Garde <b>${core.gapText(p.gap)}</b> entre les deux, donc la prochaine dès <b>${clockAt(p.next)}</b>.</span></li>`)
        : '').join('');
}
const WHOA = { open: null };
const FROWN = `<svg class="sh__sun" width="72" height="72" viewBox="-36 -36 72 72" aria-hidden="true" focusable="false"><path d="M0 -28v-6M0 28v6M-28 0h-6M28 0h6M20 20l4 4M-20 -20l-4 -4M20 -20l4 -4M-20 20l-4 4" stroke="#F2B84B" stroke-width="3.5" stroke-linecap="round"/><circle r="22" fill="#F2B84B"/><path d="M-11 -9l7 2M11 -9l-7 2" stroke="#1B2440" stroke-width="2.5" stroke-linecap="round"/><circle cx="-7" cy="-2" r="2.4" fill="#1B2440"/><circle cx="7" cy="-2" r="2.4" fill="#1B2440"/><path d="M-6 10h12" stroke="#1B2440" stroke-width="2.5" stroke-linecap="round"/></svg>`;
// items: [{med, c}] (c = core.checkTake result). Resolves 'primary' | 'secondary' | 'dismiss'.
function whoa({ items, inertEl, opener, primary = L('Not now', 'Pas maintenant'), secondary = L('Log it anyway', 'Noter quand même') }) {
  WHOA.open?.cancel();
  return new Promise(done => {
    let fi = 0;
    const html = `<div class="sh" role="alertdialog" aria-modal="true" aria-labelledby="sh-t" aria-describedby="sh-facts">
      <div class="sh__scrim" data-act="dismiss"></div>
      <div class="sh__sheet">
        <div class="sh__hd">${FROWN}
          <div><p class="k sh__eb">${L('Over your limit', 'Au-dessus de ta limite')}</p><h2 class="sh__t" id="sh-t">${L('Hang on, sunshine.', 'Minute, rayon de soleil.')}</h2>
            <p class="sh__sub">${L(`The sun's holding ${items.length > 1 ? 'these' : 'this one'}.`, `Le soleil ${items.length > 1 ? 'les' : 'le'} retient un instant.`)}</p></div>
        </div>
        <div class="sh__body">
          <div id="sh-facts">${items.map(({ med, c }) => `<div class="sh__grp"><p class="sh__med">${medDot(med.color, 16)}<span>${E([med.name, core.doseText(med)].filter(Boolean).join(' '))}</span></p>
            <ul class="sh__facts">${sheetFacts(c).replace(/<li>/g, () => `<li class="rise" style="animation-delay:${200 + 60 * fi++}ms">`)}</ul></div>`).join('')}</div>
          <p class="sh__fine">${L('These are the limits you set from the leaflet or your doctor. If your doctor told you otherwise, you can still log it.', 'Ce sont les limites que tu as notées d’après la notice ou ton médecin. Si ton médecin t’a dit autre chose, tu peux quand même la noter.')}</p>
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
const crashHtml = () => `<div class="app"><div class="pg"><h1 class="title">${L('Clouds rolled in.', 'Les nuages sont arrivés.')}</h1><p class="sub">${L('This page tripped over. Your data is safe.', 'Cette page a trébuché. Tes données sont à l’abri.')}</p><p style="margin-top:16px"><a class="btn btn--sun sq" href="#/today">${L('Back to today', 'Retour à aujourd’hui')}</a></p></div></div>`;

const NAV = [['today', L('Today', 'Aujourd’hui')], ['meds', L('My meds', 'Mes médocs')], ['add', L('Add', 'Ajouter')], ['stats', 'Stats'], ['settings', L('Settings', 'Réglages')]];
const nav = active => `<nav class="nv" aria-label="${L('Main', 'Principale')}">${NAV.map(([id, label]) => id === 'add'
  ? `<a class="nv__add sq" href="#/add" aria-label="${L('Add a medication', 'Ajouter un médicament')}" data-fid="nav-add"><i>${I.add}</i>${label}</a>`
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
  // next: the first due, else the first upcoming
  const next = doses.find(d => d.st === 'due') || doses.find(d => d.st === 'upcoming') || null;
  const prn = core.S.meds.filter(m => m.mode === 'asneeded' && core.isActive(m)).map(m => prnModel(m, now));
  const allDone = counted.length > 0 && taken.length === counted.length;
  return { now, vd, vkey, doses, span, nowM, phase, counted, taken, missed: doses.filter(d => d.st === 'missed'), next, prn, allDone,
    geo: arcGeo(doses, span.S, span.E), medsN: core.S.meds.length, cal: ctx.calState() };
}
function prnModel(m, now) {
  const c = core.checkTake(m.id, { now: +now });
  const list = core.intakes(m.id).filter(x => x.t <= now && now - x.t < 864e5).reverse();   // newest first, rolling 24 h
  const max = m.amount && m.maxDay ? m.maxDay : 0;
  let st = null;
  if (limited(m)) {
    if (c.ok) st = { k: 'go', text: L('Good to go', 'C’est bon') };
    else if (hasMax(c)) st = { k: 'max', text: L(`${c.used > max + 1e-9 ? 'Over your max' : 'Max reached'}. Room again at ${clockAt(c.nextOk, +now)}`, `${c.used > max + 1e-9 ? 'Au-dessus de ton max' : 'Max atteint'}. De nouveau possible à ${clockAt(c.nextOk, +now)}`) };
    else st = { k: 'wait', text: L(`Next one OK from ${clockAt(c.nextOk, +now)}`, `Prochaine OK dès ${clockAt(c.nextOk, +now)}`) };
  }
  return { m, c, list, max, used: c.used, st, sig: [m.id, m.amount, m.unit, m.maxDay, m.minGap, m.name, m.color, list.map(x => x.t).join(','), st?.text].join('|') };
}
function greeting(M) {
  if (M.phase === 'dawn') return L('Up with the larks.', 'Debout aux aurores.');
  if (M.phase === 'night') return L('Night owl hours.', 'L’heure des hiboux.');
  return M.nowM < 720 ? L('Good morning.', 'Bonjour.') : M.nowM < 1020 ? L('Good afternoon.', 'Bon après-midi.') : L('Good evening.', 'Bonsoir.');
}
const sigOf = M => [M.vkey, M.cal, M.phase, greeting(M), M.next?.key, M.medsN, M.span.S, M.span.E, M.doses.map(d => d.key + d.st + (d.hold ? 'h' : '')).join(), M.prn.map(p => p.sig).join(';')].join('/');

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
  return '';
}
function dotLook(d) {
  const hold = d.hold && d.st !== 'taken' && d.st !== 'skipped';
  const fill = hold ? GOLD : d.st === 'taken' ? d.med.color : d.st === 'due' ? SUN : '';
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
    const L = dotLook(d), r = f1(g.r), isNext = M.next && M.next.key === d.key && (d.st === 'upcoming' || d.st === 'due');
    dots.push(`<g transform="translate(${f1(g.x)} ${f1(g.y)})"><g class="sa-dot fb" data-dot="${E(d.key)}" data-i="${k}">
      ${isNext && !d.hold ? `<circle class="sa-pulse pulse fb" r="${r}"/>` : ''}
      <circle class="sa-dotc${L.bg ? ' sk-dbg' : ''}" r="${r}"${L.fill ? ` style="fill:${E(L.fill)}"` : ''}${L.dash ? ' stroke-dasharray="3 3"' : ''}${L.op < 1 ? ' opacity=".4"' : ''}/>
      ${glyph(d, g.r) && d.st !== 'before' ? `<path class="sa-gl${L.onFill ? ' on-fill' : ''}" d="${glyph(d, g.r)}"/>` : ''}
      <g class="sa-petals fb" hidden><path d="${petalsPath(g.r)}"/></g></g></g>`);
  });
  const eyes = view.eyes;
  const hasDoses = M.doses.length > 0;
  const centre = hasDoses
    ? `<text class="sa-c-big" x="195" y="187" text-anchor="middle">${M.taken.length}<tspan class="sa-c-of" dx="4">${L('of', 'sur')} ${M.counted.length}</tspan></text><text class="sa-c-k" x="195" y="211" text-anchor="middle">${L('DOSES DOWN', 'AVALÉES')}</text>`
    : M.medsN ? `<text class="sa-c-txt" x="195" y="182" text-anchor="middle">${L('Feet up', 'Pieds en')}</text><text class="sa-c-txt" x="195" y="205" text-anchor="middle">${L('today.', 'éventail.')}</text>`
      : `<text class="sa-c-txt" x="195" y="182" text-anchor="middle">${L('Your day', 'Ta journée')}</text><text class="sa-c-txt" x="195" y="205" text-anchor="middle">${L('goes here.', 'vient ici.')}</text>`;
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
    <g class="sa-lbl"><text x="18" y="272">${fromMin(S0)}</text><text class="sm" x="18" y="286">${L('UP', 'DEBOUT')}</text><text x="372" y="272" text-anchor="end">${fromMin(E0)}</text><text class="sm" x="372" y="286" text-anchor="end">${L('LIGHTS OUT', 'DODO')}</text></g>
  </svg>`;
}

function whenEyebrow(M) {
  const d = M.next; if (!d) return '';
  if (d.hold) return L('HOLD UP · OVER YOUR LIMIT', 'MINUTE · AU-DESSUS DE TA LIMITE');
  if (d.st === 'due') return L(`DUE NOW · ${d.time}`, `À PRENDRE · ${d.time}`);
  const u = core.until(d.due - M.now);
  return u === core.until(0) ? L('NEXT UP · NOW', 'ENSUITE · MAINTENANT') : L(`NEXT UP · IN ${u.toUpperCase()}`, `ENSUITE · DANS ${u.toUpperCase()}`);
}
function vdWord(date, M) {
  const a = core.ymd(date);
  if (a === M.vkey) return L('today', 'aujourd’hui');
  if (a === core.ymd(core.addDays(M.vd, 1))) return L('tomorrow', 'demain');
  return date.toLocaleDateString(locale(), { weekday: 'long' });
}
function cardHtml(M) {
  const btn = (label, aria, act, key, gold) => `<button type="button" class="btn btn--sun on-dark sq${gold ? ' is-hold' : ''}" data-act="${act}"${key ? ` data-key="${E(key)}"` : ''} data-fid="next" aria-label="${E(aria)}">${label}</button>`;
  let eb, title, sub = '', action = '';
  if (!M.medsN) {
    eb = L('WELCOME', 'BIENVENUE'); title = L('Nothing on the arc yet.', 'Rien sur l’arc pour l’instant.'); sub = L('Add a med and it gets its own spot in the sky.', 'Ajoute un médicament : il aura sa place dans le ciel.');
    action = `<a class="btn btn--sun on-dark sq" href="#/add" data-fid="next">${L('Add a med', 'Ajouter un médicament')}</a>`;
  } else if (!M.doses.length) {
    const nx = core.nextDose(M.now);
    eb = L('NO DOSES TODAY', 'AUCUNE PRISE AUJOURD’HUI'); title = L('Day off.', 'Jour de repos.');
    sub = nx ? L(`Next: ${nx.d.med.name}, ${vdWord(nx.d.due, M)} at ${nx.d.time}.`, `Prochaine : ${nx.d.med.name}, ${vdWord(nx.d.due, M)} à ${nx.d.time}.`)
      : M.prn.length ? L('Your as-needed meds wait Off the arc, below.', 'Tes médicaments au besoin t’attendent plus bas, Hors de l’arc.') : L('Nothing on the arc coming up.', 'Rien de prévu sur l’arc.');
  } else if (M.allDone) {
    const nx = core.nextDose(M.now);
    eb = L(`ALL ${M.counted.length}, DONE`, M.counted.length === 1 ? 'LA PRISE DU JOUR, FAITE' : `LES ${M.counted.length}, C’EST FAIT`); title = L("That's the lot.", 'C’est tout bon.');
    sub = L(`The sun can clock off.${nx ? ` Back at ${nx.d.time} ${vdWord(nx.d.due, M) === 'tomorrow' ? 'tomorrow' : vdWord(nx.d.due, M)}.` : ''}`,
      `Le soleil peut aller se coucher.${nx ? ` Retour ${vdWord(nx.d.due, M)} à ${nx.d.time}.` : ''}`);
  } else if (M.next) {
    const d = M.next;
    eb = whenEyebrow(M); title = d.med.name;
    sub = [L(`${core.doseText(d.med) ? core.doseText(d.med) + ' at' : 'At'} ${d.time}${d.late ? ' (after midnight)' : ''}`,
      `${core.doseText(d.med) ? core.doseText(d.med) + ' à' : 'À'} ${d.time}${d.late ? ' (après minuit)' : ''}`), d.med.note].filter(Boolean).join(' · ');
    action = `<div class="nx__acts">${btn(L('Gulped it', 'Avalé'), L(`Gulped it: mark ${d.time} ${d.med.name} as taken${d.hold ? ', over your limit right now' : ''}`, `Avalé : noter ${d.med.name} de ${d.time} comme pris${d.hold ? ', au-dessus de ta limite pour l’instant' : ''}`), 'next', d.key, !!d.hold)}
      <button type="button" class="lnk nx__skip" data-act="skip" data-key="${E(d.key)}" data-fid="skip" aria-label="${E(L(`Skip ${d.time} ${d.med.name}`, `Passer ${d.med.name} de ${d.time}`))}">${L('Skip', 'Passer')}</button></div>`;
  } else {
    eb = L('NOTHING LEFT TODAY', 'PLUS RIEN AUJOURD’HUI'); title = L("That's today.", 'Journée bouclée.');
    sub = M.missed.length ? L(`${plural(M.missed.length, 'dose')} missed. Took one late? Tap it below.`, `${pluralFr(M.missed.length, 'prise manquée', 'prises manquées')}. Prise en retard ? Touche-la plus bas.`)
      : L(`${M.taken.length} of ${M.counted.length} down. Nothing left on the arc.`, `${M.taken.length} sur ${M.counted.length} avalées. Plus rien sur l’arc.`);
  }
  return `<section class="nx" aria-live="polite" aria-labelledby="nx-t">
    <div class="nx__txt"><p class="k nx__eb${M.next?.hold && M.doses.length && !M.allDone ? ' is-hold' : ''}" data-eb>${E(eb)}</p><h2 class="nx__t" id="nx-t">${E(title)}</h2>${sub ? `<p class="nx__s">${E(sub)}</p>` : ''}</div>${action}</section>`;
}

const TAGS = L({
  taken: ['taken', 'TAKEN'], skipped: ['idle', 'SKIPPED'], missed: ['missed', 'MISSED'], before: ['idle', 'BEFORE START'],
  due: ['due', 'DUE'], upcoming: ['idle', 'LATER']
}, {
  taken: ['taken', 'PRISE'], skipped: ['idle', 'SAUTÉE'], missed: ['missed', 'MANQUÉE'], before: ['idle', 'AVANT AJOUT'],
  due: ['due', 'À PRENDRE'], upcoming: ['idle', 'PLUS TARD']
});
const WORD = L({ taken: 'taken', skipped: 'skipped', missed: 'missed', before: 'before you added it', due: 'due now', upcoming: 'later' },
  { taken: 'prise', skipped: 'sautée', missed: 'manquée', before: 'avant que tu l’ajoutes', due: 'à prendre', upcoming: 'plus tard' });
function rowDot(d) {
  const L = dotLook(d), r = d.st === 'before' ? 3 : 8.5, gp = d.st === 'before' ? '' : glyph(d, 8.5);
  return `<svg class="row__dot" viewBox="-11 -11 22 22" aria-hidden="true" focusable="false"><circle r="${r}" fill="${E(L.fill || CREAM)}" stroke="#1B2440" stroke-width="2"${L.dash ? ' stroke-dasharray="3 3"' : ''}${L.op < 1 ? ' opacity=".4"' : ''}/>${gp ? `<path d="${gp}"/>` : ''}</svg>`;
}
function rowHtml(d, M, k, intro) {
  const prev = T.lastStates.get(d.key);
  const stamp = !intro && d.st === 'taken' && prev && prev !== 'taken';
  const hold = d.hold && d.st !== 'taken' && d.st !== 'skipped';
  const isNext = M.next && M.next.key === d.key && d.st === 'upcoming';
  const [tk, tt] = hold ? ['hold', L('HOLD UP', 'MINUTE')] : isNext ? ['next', L('NEXT', 'ENSUITE')] : TAGS[d.st];
  const sub = [core.doseText(d.med), d.med.note].filter(Boolean).join(', ');
  const when = `${d.time}${d.late ? L(' after midnight', ' après minuit') : ''}`;
  const label = hold ? L(`${when} ${d.med.name}${sub ? ' ' + sub : ''}, over your limit right now, tap for details`, `${when} ${d.med.name}${sub ? ' ' + sub : ''}, au-dessus de ta limite pour l’instant, touche pour les détails`)
    : `${when} ${d.med.name}${sub ? ' ' + sub : ''}, ${WORD[d.st]}. ${d.st === 'taken' || d.st === 'skipped' ? L('Tap to undo', 'Touche pour annuler') : L('Tap to mark taken', 'Touche pour noter la prise')}`;
  const div = d.late && (!k || !M.doses[k - 1].late) ? `<p class="k row-div">${L('After midnight', 'Après minuit')}</p>` : '';
  return `${div}<button type="button" class="row sq" data-act="row" data-key="${E(d.key)}" data-fid="row-${E(d.key)}" aria-label="${E(label)}">
    <span class="row__time">${d.time}</span>${rowDot(d)}
    <span class="row__txt"><b>${E(d.med.name)}</b>${sub || hold ? `<span>${E([sub, hold ? L('over your limit right now', 'au-dessus de ta limite pour l’instant') : ''].filter(Boolean).join(' - '))}</span>` : ''}</span>
    <span class="tag tag--${tk}${stamp ? ' stamp' : ''}">${tt}</span></button>`;
}

// ---------- Off the arc (as-needed meds, A07 card) ----------
function prnHtml(p, i, intro) {
  const m = p.m, id = E(m.id), fr = !intro && PN.fresh === m.id;
  const hid = `pn-${i}`, mid = `${hid}-m`, sid = `${hid}-s`;
  const ms = p.max ? meterState(p.used, p.max, m.amount) : null;
  let lbl, meter = '';
  if (ms) {
    lbl = `<b class="pn__n${fr ? ' stamp' : ''}">${numT(p.used)}</b> ${L('of', 'sur')} ${E(amt(p.max, m.unit))}${ms.over ? L('. Over your max.', '. Au-dessus de ton max.') : L(` in the last 24 h${ms.near ? '. Nearly there.' : ''}`, ` sur les dernières 24 h${ms.near ? '. Presque au max.' : ''}`)}`;
    const vt = L(`${num(p.used)} of ${num(p.max)} ${unitLong(m.unit)} in the last 24 hours${ms.over ? ', over your max' : ''}`,
      `${numT(p.used)} sur ${numT(p.max)} ${unitLong(m.unit)} sur les dernières 24 heures${ms.over ? ', au-dessus de ton max' : ''}`);
    meter = `<div class="meter ${ms.cls}" role="meter" aria-labelledby="${mid}" aria-valuemin="0" aria-valuemax="${num(p.max)}" aria-valuenow="${num(Math.min(p.used, p.max))}"
      aria-valuetext="${E(vt)}" data-meter="${id}" style="--v:${ms.v}${ms.slots ? `;--slots:${ms.slots}` : ''}"><span class="meter__fill"></span>${ms.slots ? '<span class="meter__ticks" aria-hidden="true"></span>' : ''}</div>`;
  } else lbl = `<b class="pn__n${fr ? ' stamp' : ''}">${p.list.length}</b> ${L('in the last 24 h', 'sur les dernières 24 h')}`;
  const st = p.st, go = !st || st.k === 'go', all = PN.all.has(m.id);
  const rows = (all ? p.list : p.list.slice(0, 3)).map((x, j) => {
    const lab = (isToday(x.t) ? '' : L('Yest. ', 'Hier ')) + core.hm(new Date(x.t));
    return `<li class="pl${fr && j === 0 ? ' print' : ''}"><b>${lab}</b><span>${x.a ? E(amt(x.a, m.unit)) : ''}</span>
      <button type="button" class="lnk sq" data-act="prnundo" data-id="${id}" data-t="${x.t}"${x.key ? ` data-key="${E(x.key)}"` : ''} data-fid="undo-${id}-${x.t}" aria-label="${E(L(`Undo ${m.name} at ${lab}`, `Annuler ${m.name} de ${lab}`))}">${L('Undo', 'Annuler')}</button></li>`;
  }).join('');
  const more = !all && p.list.length > 3 ? `<button type="button" class="lnk lnk--more" data-act="prnall" data-id="${id}" data-fid="prnall-${id}">${L(`Show ${p.list.length - 3} earlier`, `Voir les ${p.list.length - 3} d’avant`)}</button>` : '';
  return `<article class="card pn${ms?.over ? ' is-over' : ''}" data-prn="${id}" aria-labelledby="${hid}">
    <div class="pn__top">${medDot(m.color, 16)}<h3 class="pn__name" id="${hid}">${E(m.name)}</h3>${core.doseText(m) ? `<span class="pn__amt">${E(core.doseText(m))}</span>` : ''}</div>
    <p class="pn__lbl" id="${mid}">${lbl}</p>${meter}
    ${!limited(m) ? `<a class="lnk pn__add" href="#/edit/${encodeURIComponent(m.id)}" data-fid="pnadd-${id}">${L('No limits set. Add them from the leaflet.', 'Aucune limite. Ajoute-les d’après la notice.')}</a>` : ''}
    ${st ? `<p class="pill pill--${st.k}${fr ? ' stamp' : ''}" id="${sid}">${E(st.text)}</p>` : ''}
    <button type="button" class="btn ${go ? 'btn--sun' : 'btn--ghost'} btn--block sq pn__take" data-act="prn" data-id="${id}" data-fid="prn-${id}"${st ? ` aria-describedby="${sid}"` : ''}>${L('I took one', 'J’en ai pris un')}</button>
    ${p.list.length ? `<ul class="pn__log" aria-label="${E(L(`${m.name} in the last 24 hours`, `${m.name} sur les dernières 24 heures`))}">${rows}</ul>${more}` : ''}
  </article>`;
}
function offArcHtml(M, intro) {
  if (!M.prn.length) return '';
  return `<section class="ons" aria-labelledby="ons-h"><div class="k ons__hd"><h2 id="ons-h">${L('Off the arc', 'Hors de l’arc')}</h2><span>${L('As needed', 'Au besoin')}</span></div>
    ${M.prn.map((p, i) => prnHtml(p, i, intro)).join('')}</section>`;
}

function srSentence(M) {
  const parts = [L(`Sun at ${core.hm(M.now)}.`, `Soleil à ${core.hm(M.now)}.`)];
  if (M.doses.length) parts.push(L(`${M.taken.length} of ${M.counted.length} doses taken.`, `${M.taken.length} prises faites sur ${M.counted.length}.`));
  if (M.next) parts.push(L(`Next: ${M.next.med.name} at ${M.next.time}${M.next.late ? ' after midnight' : ''}.`, `Prochaine : ${M.next.med.name} à ${M.next.time}${M.next.late ? ' après minuit' : ''}.`));
  return parts.join(' ');
}

// The phone's calendar is the reminder (it rings even when the phone is locked). A compact card while it
// is missing or out of date; once it's in, only a quiet line at the foot of the list.
function calNudge(st) {
  if (st !== 'none' && st !== 'stale') return '';
  const stale = st === 'stale';
  return `<section class="calnudge${stale ? ' is-stale' : ''}" aria-labelledby="cn-t">
    <span class="calnudge__ic" aria-hidden="true">${I.cal}</span>
    <div class="calnudge__b">${stale ? `<p class="k calnudge__k">${L('Calendar out of date', 'Calendrier pas à jour')}</p>` : ''}
      <h2 class="calnudge__t" id="cn-t">${stale ? L('Your meds changed.', 'Tes médicaments ont changé.') : L('Reminders live in your calendar.', 'Tes rappels vivent dans ton calendrier.')}</h2>
      <p class="calnudge__s">${stale ? L('Delete the Pillbell calendar and add the new file.', 'Supprime le calendrier Pillbell et ajoute le nouveau fichier.') : L('It rings even when your phone is locked. Pillbell keeps the log.', 'Il sonne même téléphone verrouillé. Pillbell tient le journal.')}</p>
      <div class="calnudge__acts"><button type="button" class="btn btn--sun btn--sm sq" data-act="ics" data-fid="ics-today">${stale ? L('Get the new file', 'Récupérer le nouveau fichier') : L('Add to calendar', 'Ajouter au calendrier')}</button>
        <a class="lnk" href="#/settings/cal" data-fid="calsteps">${L('How it works', 'Comment ça marche')}</a></div></div>
  </section>`;
}
const ICS_NEXT = L('Open the file and add it to a calendar named Pillbell. Steps in Settings.', 'Ouvre le fichier et ajoute-le à un calendrier nommé Pillbell. Les étapes sont dans Réglages.');
function addToCalendar() {
  if (core.exportIcs()) ctx.toast(ICS_NEXT);
  else ctx.toast(L('Nothing to add yet. As-needed meds stay in Pillbell.', 'Rien à ajouter pour l’instant. Les médicaments au besoin restent dans Pillbell.'));
}

function todayHtml(M, view, intro) {
  const date = M.vd.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'short' }).replace(/^([^\s,]+),?\s/, '$1 · ').toUpperCase();
  const rows = M.doses.map((d, k) => rowHtml(d, M, k, intro)).join('');
  const quiet = !M.doses.length && M.medsN && !M.prn.length ? `<p class="quiet">${L('Nothing on the arc today. Napping meds and days off stay quiet.', 'Rien sur l’arc aujourd’hui. Les médicaments en pause et les jours de repos restent discrets.')} <a class="lnk" href="#/meds">${L('My meds', 'Mes médicaments')}</a></p>` : '';
  return `<div class="app">
  <div class="td ${view.cls}${intro ? ' enter' : ''}" data-scroll>
    <div class="sky">
      <header class="td__hd"><div><p class="k td__date">${E(date)}</p><h1 class="td__greet" data-greet>${greeting(M)}</h1></div></header>
      <p class="sr-only" data-sr>${E(srSentence(M))}</p>
      <div class="scene">${sceneHtml(M, view)}</div>
    </div>
    ${cardHtml(M)}
    <div class="td__list" data-scroll>${calNudge(M.cal)}${rows}${quiet}${offArcHtml(M, intro)}
      ${M.cal === 'ok' ? `<p class="foot">${I.cal}<span>${L('Your calendar does the ringing.', 'C’est ton calendrier qui sonne.')} <a class="lnk" href="#/settings/cal" data-fid="calsteps-ok">${L('Steps', 'Étapes')}</a></span></p>` : ''}
      ${M.cal === 'push' ? `<p class="foot">${I.bell}<span>${L('Notifications do the ringing.', 'Ce sont les notifications qui sonnent.')} <a class="lnk" href="#/settings" data-fid="push-ok">${L('Settings', 'Réglages')}</a></span></p>` : ''}
      <p class="foot">${I.lock}${ctx.push.isOn() ? L('No account. For notifications, only dose times go to the Pillbell server.', 'Aucun compte. Pour les notifications, seules les heures des prises vont au serveur Pillbell.') : L('Kept on this phone. No cloud, no account.', 'Gardé sur ce téléphone. Rien en ligne, pas de compte.')}</p></div>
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
  t.innerHTML = `<span>${E(msg)}</span>${key ? `<button type="button" class="sq" aria-label="${E(L(`Undo: ${msg}`, `Annuler : ${msg}`))}">${L('Undo', 'Annuler')}</button>` : ''}`;
  document.body.append(t);
  t.querySelector('button')?.addEventListener('click', () => {
    hideUndo();
    const i = core.info(key);
    if (core.S.log[key]) { core.undo(key); say(L(`${i ? `${i.med.name} ${i.time}` : 'Dose'} put back.`, `${i ? `${i.med.name} ${i.time}` : 'Prise'} : annulé.`)); }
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
      say(L(`All ${plural(M.counted.length, 'dose')} down. The sun can clock off.`, `${M.counted.length === 1 ? 'Ta prise est faite' : `Tes ${M.counted.length} prises sont faites`}. Le soleil peut aller se coucher.`));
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
    say(L(`${d.med.name} ${d.time} logged. ${M2.taken.length} of ${M2.counted.length} doses down.`, `${d.med.name} ${d.time} : c’est noté. ${M2.taken.length} sur ${M2.counted.length} avalées.`));
    undoToast(g === 'anyway' ? L(`Logged at ${core.hm(new Date())}, over your limit.`, `Noté à ${core.hm(new Date())}, au-dessus de ta limite.`) : L(`${d.med.name} ${d.time} logged.`, `${d.med.name} ${d.time} : c’est noté.`), key);
  }
  function skipDose(key) {
    if (!root() || T.busy || WHOA.open) return;
    const d = M.doses.find(x => x.key === key); if (!d || core.S.log[key]) return;
    core.answer(key, 'skipped');   // stays on the arc as skipped
    say(L(`${d.med.name} ${d.time} skipped.`, `${d.med.name} ${d.time} : passé.`));
    undoToast(L(`${d.med.name} ${d.time} skipped. No judgement here.`, `${d.med.name} ${d.time} : passé. Ici, on ne juge pas.`), key);
  }
  function undoDose(key) {
    const d = M.doses.find(x => x.key === key); if (!d) return;
    hideUndo();
    core.undo(key);   // back to its glyph instantly: it's a correction
    say(L(`${d.med.name} ${d.time} put back.`, `${d.med.name} ${d.time} : annulé.`));
  }

  async function takePrn(id, btn) {
    if (T.busy || WHOA.open) return;
    const m = core.medById(id); if (!m) return;
    const g = await gate(m, btn); if (!g) return;
    PN.fresh = id;
    core.takeExtra(id);   // saves, main.js re-renders Today
    const c = core.checkTake(id), t = core.hm(new Date());
    if (g === 'anyway') ctx.toast(L(`Logged at ${t}, over your limit.`, `Noté à ${t}, au-dessus de ta limite.`));
    else {
      const n = core.intakes(id).filter(x => Date.now() - x.t < 864e5).length;
      ctx.toast(L(`${m.name} logged at ${t}. ${m.amount && m.maxDay ? `${num(c.used)} of ${amt(m.maxDay, m.unit)}` : n} in the last 24 hours.`,
        `${m.name} : noté à ${t}. ${m.amount && m.maxDay ? `${numT(c.used)} sur ${amt(m.maxDay, m.unit)}` : n} sur les dernières 24 heures.`));
    }
  }
  function undoPrn(t) {
    if (T.busy) return;
    const li = t.closest('li'), id = t.dataset.id, ts = Number(t.dataset.t), key = t.dataset.key;
    const lab = li?.querySelector('b')?.textContent || core.hm(new Date(ts));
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
    li.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', minHeight: '0px', opacity: 0, transform: 'scale(.94)' }],
      { duration: 260, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(done, done);
  }

  function onClick(e) {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'ics') { hideUndo(); addToCalendar(); }
    else if (act === 'next') take(t.dataset.key, t);
    else if (act === 'skip') skipDose(t.dataset.key);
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
    const F = { ...JSON.parse(JSON.stringify(med)), endOn: !!med.end };
    F.amt = med.amount ? numT(med.amount) : '';
    F.unit = med.amount ? med.unit : '';
    F.max = med.maxDay ? numT(med.maxDay) : '';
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
    maxDay: ok && mx > 0 ? mx : 0, minGap: F.minGap, apart: F.apart.map(r => ({ ...r })),
    times: [...F.times], every: { n: F.every.n, unit: F.every.unit }, from: F.from, until: F.until, days: [...F.days],
    end: F.endOn ? F.end : ''
  };
}
function limSum(F) {
  const d = formData(F), t = core.limitText({ maxDay: d.maxDay, unit: d.unit, minGap: d.minGap });
  return t || (F.mode === 'asneeded' ? L('None set. As-needed meds are where limits earn their keep.', 'Aucune. C’est avec les médicaments au besoin que les limites servent le plus.') : L('None set', 'Aucune'));
}
const intervalTimes = F => toMin(F.until) > toMin(F.from) ? core.timesOf({ mode: 'every', every: F.every, from: F.from, until: F.until }) : [];
const planTimes = F => F.mode === 'times' ? [...F.times].sort() : F.mode === 'every' ? intervalTimes(F) : [];
function summaryText(F) {
  const sl = intervalTimes(F);
  if (!sl.length) return L('Until has to be later than From.', '« Jusqu’à » doit venir après « De ».');
  return `${sl.length} ${L('a day:', 'par jour :')} ${sl.length > 6 ? sl.slice(0, 4).join(', ') + ' ... ' + sl[sl.length - 1] : sl.join(', ')}`;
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
  if (oneOver) lines.push(L(`One dose is <b>${E(amt(mx.amount, u))}</b>, more than your <b>${E(amt(mx.max, u))}</b> max. Check the amount or the max.`,
    `Une prise fait <b>${E(amt(mx.amount, u))}</b>, plus que ton max de <b>${E(amt(mx.max, u))}</b>. Vérifie la quantité ou le max.`));
  else if (mx) lines.push(L(`${mx.count} doses &times; ${E(amt(mx.amount, u))} = <b>${E(amt(mx.total, u))}</b>, over your <b>${E(amt(mx.max, u))}</b> max.`,
    `${mx.count} prises &times; ${E(amt(mx.amount, u))} = <b>${E(amt(mx.total, u))}</b>, au-dessus de ton max de <b>${E(amt(mx.max, u))}</b>.`));
  const gaps = probs.some(p => p.type === 'gap') ? shortGaps(planTimes(F), data.minGap) : [];
  const more = gaps.map(g => g.wrap
    ? L(`<b>${g.a}</b> tonight and <b>${g.b}</b> tomorrow are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`,
      `<b>${g.a}</b> ce soir et <b>${g.b}</b> demain : seulement <b>${durText(g.apart)}</b> d’écart. Ton écart minimum est de <b>${core.gapText(data.minGap)}</b>.`)
    : L(`<b>${g.a}</b> and <b>${g.b}</b> are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`,
      `<b>${g.a}</b> et <b>${g.b}</b> : seulement <b>${durText(g.apart)}</b> d’écart. Ton écart minimum est de <b>${core.gapText(data.minGap)}</b>.`));
  probs.filter(p => p.type === 'apart').forEach(p => more.push(p.apart
    ? L(`<b>${p.a}</b> is only <b>${durText(p.apart)}</b> from ${E(p.other)} at <b>${p.b}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart.`,
      `<b>${p.a}</b> n’est qu’à <b>${durText(p.apart)}</b> de ${E(p.other)} à <b>${p.b}</b>. Garde <b>${core.gapText(p.gap)}</b> entre les deux.`)
    : L(`<b>${p.a}</b> lands at the same time as ${E(p.other)}. Keep them <b>${core.gapText(p.gap)}</b> apart.`,
      `<b>${p.a}</b> tombe en même temps que ${E(p.other)}. Garde <b>${core.gapText(p.gap)}</b> entre les deux.`)));
  const room = Math.max(1, 3 - lines.length), shown = more.length > room ? more.slice(0, room - 1) : more;
  lines.push(...shown);
  const rest = more.length - shown.length;
  if (rest) lines.push(L(`+${rest} more ${rest === 1 ? 'clash' : 'clashes'} to sort out`, `+${rest} ${rest === 1 ? 'autre conflit' : 'autres conflits'} à régler`));
  let sug = null;
  if (!oneOver) {
    const s = F.mode === 'every' && toMin(F.until) > toMin(F.from) ? core.suggestTimes(data, F.from, F.until) : core.suggestTimes(data);
    if (s.length && !core.planCheck({ ...data, mode: 'times', times: s }).length) sug = s;
  }
  return { lines, sug };
}
const chipsHtml = (times, fresh, stagger) => times.map((t, i) => `<button type="button" class="chip sq${t === fresh || stagger ? ' is-new' : ''}" data-act="rmtime" data-t="${t}" data-fid="time-${t}" aria-label="${L('Remove', 'Retirer')} ${t}"${stagger ? ` style="animation-delay:${i * 60}ms"` : ''}>${t}${I.xRed}</button>`).join('');
const sunSwatch = (c, on) => `<svg width="40" height="40" viewBox="-20 -20 40 40" aria-hidden="true" focusable="false">${on ? '<path class="sw-rays" d="M0 -15v-4M0 15v4M-15 0h-4M15 0h4M11 -11l3 -3M-11 11l-3 3M11 11l3 3M-11 -11l-3 -3"/>' : ''}<circle r="12" fill="${c}" stroke="#1B2440" stroke-width="2"/></svg>`;

function limsHtml(F) {
  return `<section class="card lims" data-lims>
    <button type="button" class="lims__hd" aria-expanded="${F.limsOpen}" aria-controls="lims-body" data-act="lims" data-fid="lims">
      <span class="ic" aria-hidden="true">${I.shield}</span>
      <span class="lims__t"><b>${L('Safety limits', 'Limites de sécurité')}</b><small data-limsum>${L('None set', 'Aucune')}</small></span>
      <span class="lims__chev" aria-hidden="true">${I.down}</span>
    </button>
    <div class="lims__body" id="lims-body"${F.limsOpen ? '' : ' hidden'}>
      <p class="help">${L('Copy these from the leaflet or from your doctor. Pillbell never suggests a number.', 'Recopie-les depuis la notice ou d’après ton médecin. Pillbell ne propose jamais de chiffre.')}</p>
      <label class="k label" for="f-max">${L('Max per day', 'Max par jour')}</label>
      <div class="lims__max">
        <input id="f-max" class="input" type="text" inputmode="decimal" autocomplete="off" value="${E(F.max)}" data-fid="f-max" aria-describedby="lims-unit h-max e-max e-maxlow">
        <span class="lims__unit" id="lims-unit" data-limunit></span>
      </div>
      <p class="help" id="h-max">${L('Counted over any 24 hours, not just since midnight.', 'Compté sur n’importe quelles 24 heures, pas seulement depuis minuit.')}</p>
      <p class="err" id="e-max" hidden>${L('Numbers only, like 400 or 2.5.', 'Des chiffres seulement, comme 400 ou 2,5.')}</p>
      <p class="err" id="e-maxlow" hidden>${L("That's less than one dose. Double-check the leaflet.", 'C’est moins qu’une prise. Revérifie la notice.')}</p>
      <fieldset class="lims__gap">
        <legend class="k label">${L('Min time between doses', 'Écart minimum entre les prises')}</legend>
        <div class="chips gapchips" role="radiogroup" aria-label="${L('Min time between doses', 'Écart minimum entre les prises')}">${core.GAPS.map(g => `<label class="chip chip--r"><input class="sr-only" type="radio" name="gap" value="${g}" data-fid="gap-${g}"${F.minGap === g ? ' checked' : ''}>${g ? core.gapText(g) : L('None', 'Aucun')}</label>`).join('')}</div>
      </fieldset>
    </div>
  </section>`;
}
// ---------- keep apart from (works both ways; Pillbell never suggests a gap) ----------
const APT_ICON = SV('<circle cx="5" cy="12" r="2.6"/><circle cx="19" cy="12" r="2.6"/><path d="M9.5 12h5M11.5 9.8L9.3 12l2.2 2.2M12.5 9.8l2.2 2.2-2.2 2.2"/>');
const aptRules = F => F.apart.map(r => ({ ...r, med: core.medById(r.id) })).filter(r => r.med);
function aptSum(F) {
  const rs = aptRules(F);
  if (!rs.length) return L('None set', 'Aucune');
  if (rs.length === 1) return L(`${core.gapText(rs[0].gap)} from ${rs[0].med.name}`, `${core.gapText(rs[0].gap)} d’écart avec ${rs[0].med.name}`);
  return L(`${rs.length} rules: ${rs.map(r => r.med.name).join(', ')}`, `${rs.length} règles : ${rs.map(r => r.med.name).join(', ')}`);
}
function aptHtml(F, selfId, fresh) {
  const rs = aptRules(F), taken = new Set(rs.map(r => r.id));
  const others = core.S.meds.filter(m => m.id !== selfId), left = others.filter(m => !taken.has(m.id));
  const rows = rs.map(r => `<li class="apt__row${r.id === fresh ? ' is-new' : ''}">${medDot(r.med.color, 16)}<span class="apt__txt"><b>${E(r.med.name)}</b> · ${core.gapText(r.gap)}</span>
    <button type="button" class="apt__rm sq" data-act="aptrm" data-id="${E(r.id)}" data-fid="aptrm-${E(r.id)}" aria-label="${E(L(`Remove the rule: ${core.gapText(r.gap)} from ${r.med.name}`, `Retirer la règle : ${core.gapText(r.gap)} d’écart avec ${r.med.name}`))}">${I.xRed}</button></li>`).join('');
  let add;
  if (!others.length) add = `<p class="slip">${L('Add the other medication first, then come back.', 'Ajoute d’abord l’autre médicament, puis reviens ici.')}</p>`;
  else if (!left.length) add = `<p class="help">${L('Every other medication has a rule already. Remove one to change its gap.', 'Chaque autre médicament a déjà sa règle. Retires-en une pour changer son écart.')}</p>`;
  else add = `<label class="k label" for="f-aptmed">${rs.length ? L('Add another', 'En ajouter une autre') : L('Keep it apart from', 'Espacer de')}</label>
      <span class="select"><select id="f-aptmed" class="input" data-fid="f-aptmed" aria-describedby="e-apt">
        <option value="">${L('Pick a medication', 'Choisis un médicament')}</option>${left.map(m => `<option value="${E(m.id)}"${F.aptId === m.id ? ' selected' : ''}>${E(m.name)}${m.paused ? L(' (napping)', ' (en pause)') : ''}</option>`).join('')}
      </select></span>
      <fieldset class="lims__gap">
        <legend class="k label">${L('By at least', 'D’au moins')}</legend>
        <div class="chips gapchips" role="radiogroup" aria-label="${L('Keep them apart by at least', 'Les espacer d’au moins')}">${core.APART_GAPS.map(g => `<label class="chip chip--r"><input class="sr-only" type="radio" name="aptgap" value="${g}" data-fid="aptgap-${g}"${F.aptGap === g ? ' checked' : ''}>${core.gapText(g)}</label>`).join('')}</div>
      </fieldset>
      <p class="err" id="e-apt" hidden>${L('Pick a medication and a gap first.', 'Choisis d’abord un médicament et un écart.')}</p>
      <button type="button" class="btn btn--gold btn--sm sq apt__add" data-act="aptadd" data-fid="aptadd">${L('Add this rule', 'Ajouter cette règle')}</button>`;
  return `<section class="card lims apt" data-apt>
    <button type="button" class="lims__hd" aria-expanded="${F.aptOpen}" aria-controls="apt-body" data-act="apt" data-fid="apt">
      <span class="ic" aria-hidden="true">${APT_ICON}</span>
      <span class="lims__t"><b>${L('Keep apart from', 'Espacer de')}</b><small data-aptsum>${E(aptSum(F))}</small></span>
      <span class="lims__chev" aria-hidden="true">${I.down}</span>
    </button>
    <div class="lims__body" id="apt-body"${F.aptOpen ? '' : ' hidden'}>
      <p class="help">${L('Some pairs need space, like a probiotic and an antibiotic. Copy the gap from the leaflet or your doctor. It works both ways.', 'Certains duos ont besoin d’air, comme un probiotique et un antibiotique. Recopie l’écart depuis la notice ou d’après ton médecin. Ça marche dans les deux sens.')}</p>
      ${rows ? `<ul class="apt__list" aria-label="${L('Kept apart from', 'Espacé de')}">${rows}</ul>` : ''}
      ${add}
    </div>
  </section>`;
}
function previewInner(F) {
  const prn = F.mode === 'asneeded', times = planTimes(F);
  return `${miniArc(times, F.color, MINI_A02, { prn })}<div class="pv__txt"><b>${E(F.name.trim() || L('Your med', 'Ton médoc'))}</b>${prn ? L('As needed, off the arc', 'Au besoin, hors de l’arc') : L(`${times.length} a day on the arc`, `${times.length} par jour sur l’arc`)}</div>`;
}
const previewLabel = F => {
  const t = planTimes(F);
  return F.mode === 'asneeded' ? L('Preview: as needed, off the arc', 'Aperçu : au besoin, hors de l’arc')
    : L(`Preview: ${plural(t.length, 'dose')} a day${t.length ? ` at ${t.join(', ')}` : ''}`, `Aperçu : ${pluralFr(t.length, 'prise')} par jour${t.length ? ` à ${t.join(', ')}` : ''}`);
};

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
    el.innerHTML = `<div class="app fs${re ? '' : ' enter'}"><header class="fhd"><a class="xbtn sq" href="#/meds" aria-label="${L('Close', 'Fermer')}">${I.x}</a><div><p class="k">${L('EDIT', 'MODIFIER')}</p><h1 class="title">${L('Gone from the arc', 'Disparu de l’arc')}</h1></div></header>
      <div class="pg"><p class="sub">${L("That medication isn't on the arc any more.", 'Ce médicament n’est plus sur l’arc.')}</p><p style="margin-top:16px"><a class="btn btn--sun sq" href="#/meds">${L('Back to My meds', 'Retour à Mes médicaments')}</a></p></div></div>`;
    return;
  }
  const today = core.ymd(new Date());
  const prn = F.mode === 'asneeded';
  el.innerHTML = `<div class="app fs${re ? '' : ' enter'}">
  <header class="fhd"><a class="xbtn sq" href="${FORM.returnTo}" aria-label="${L('Close without saving', 'Fermer sans enregistrer')}" data-fid="close">${I.x}</a>
    <div class="fhd__txt"><p class="k">${id ? L('EDIT', 'MODIFIER') : L('NEW ON THE ARC', 'NOUVEAU SUR L’ARC')}</p><h1 class="title">${id ? `${L('Edit', 'Modifier')} ${E(med.name)}` : L('New medication', 'Nouveau médicament')}</h1></div></header>
  <form class="pg fpg" id="medform" novalidate data-scroll aria-label="${id ? `${L('Edit', 'Modifier')} ${E(med.name)}` : L('New medication', 'Nouveau médicament')}">
    <div class="card pv" role="img" aria-label="${E(previewLabel(F))}" data-pv>${previewInner(F)}</div>
    <label class="k label" for="f-name">${L('Name', 'Nom')}</label>
    <input id="f-name" class="input" name="name" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="${L('Amoxicillin', 'Amoxicilline')}" value="${E(F.name)}" data-fid="f-name" aria-describedby="e-name">
    <p class="err" id="e-name" hidden>${L('Give it a name. A nickname works too.', 'Donne-lui un nom. Un surnom, ça marche aussi.')}</p>
    <div class="two two--amt">
      <div><label class="k label" for="f-amt">${L('Amount', 'Quantité')}</label>
        <input id="f-amt" class="input" name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="400" value="${E(F.amt)}" data-fid="f-amt" aria-describedby="h-amt e-amt"></div>
      <div><label class="k label" for="f-unit">${L('Unit', 'Unité')}</label>
        <span class="select"><select id="f-unit" class="input" name="unit" data-fid="f-unit" aria-describedby="h-amt e-unit">
          <option value="">${L('None', 'Aucune')}</option>${core.UNITS.map(u => `<option value="${u}"${F.unit === u ? ' selected' : ''}>${E(core.unitLabel(u, 1))}</option>`).join('')}
        </select></span></div>
    </div>
    <p class="help" id="h-amt">${L('Optional. Fill both to use Safety limits.', 'Facultatif. Remplis les deux pour utiliser les Limites de sécurité.')}</p>
    <p class="err" id="e-amt" hidden>${L('The amount has to be a number, like 400 or 2.5.', 'La quantité doit être un nombre, comme 400 ou 2,5.')}</p>
    <p class="err" id="e-unit" hidden>${L('Pick a unit for that amount.', 'Choisis une unité pour cette quantité.')}</p>
    ${F.legacy ? `<p class="warn">${L(`Your old dose said "${E(F.legacy)}". Pop it into Amount and Unit, or keep it in the Note.`, `Ton ancienne dose disait « ${E(F.legacy)} ». Glisse-la dans Quantité et Unité, ou garde-la dans la Note.`)}</p>` : ''}
    <label class="k label" for="f-note">Note</label>
    <input id="f-note" class="input" name="note" maxlength="120" autocomplete="off" placeholder="${L('With food', 'Pendant le repas')}" value="${E(F.note)}" data-fid="f-note">
    <span class="k label" id="l-form">${L('Form', 'Forme')}</span>
    ${segHtml('form', L('Form', 'Forme'), core.FORMS.map(f => [f, core.formLabel(f)]), F.form)}
    <span class="k label" id="l-col">${L('Colour on the arc', 'Couleur sur l’arc')}</span>
    <div class="colours" role="group" aria-labelledby="l-col">${core.COLORS.map(c => `<button type="button" class="colour sq" data-act="colour" data-c="${c}" data-fid="col-${c}" aria-label="${COLOUR_NAMES[c] || c}" aria-pressed="${c === F.color}">${sunSwatch(c, c === F.color)}</button>`).join('')}</div>
    <span class="k label">${L('Schedule', 'Horaire')}</span>
    ${segHtml('mode', L('Schedule', 'Horaire'), [['times', L('Set times', 'Heures fixes')], ['every', L('Every X', 'Toutes les X')], ['asneeded', L('As needed', 'Au besoin')]], F.mode)}
    <div data-wrap="times"${F.mode === 'times' ? '' : ' hidden'}>
      <div class="chips" data-chips>${chipsHtml(F.times)}<span class="addtime"><button type="button" class="chip chip--add sq" data-act="addtime" data-fid="addtime">${L('+ Add time', '+ Ajouter une heure')}</button><input type="time" class="addtime__in" tabindex="-1" aria-hidden="true" data-addtime></span></div>
      <div class="addrow" data-addrow hidden><label class="sr-only" for="f-addtime">${L('New time', 'Nouvelle heure')}</label><input id="f-addtime" type="time" class="input" value="12:00"><button type="button" class="btn btn--sm btn--sun sq" data-act="addconfirm">${L('Add', 'Ajouter')}</button></div>
      <p class="err" id="e-times" hidden>${L('Add at least one time, so the sun knows where to stop.', 'Ajoute au moins une heure, que le soleil sache où s’arrêter.')}</p>
    </div>
    <div class="card every" data-wrap="every"${F.mode === 'every' ? '' : ' hidden'}>
      <div class="stepper"><span class="stepper__lbl">${L('Every', 'Toutes les')}</span>
        <button type="button" class="rb sq" data-act="dec" aria-label="${L('Less often', 'Moins souvent')}" data-fid="dec">-</button>
        <b class="stepper__v" aria-live="polite" data-ev>${F.every.n}</b>
        <button type="button" class="rb sq" data-act="inc" aria-label="${L('More often', 'Plus souvent')}" data-fid="inc">+</button>
        <button type="button" class="chip sq" data-act="unit" data-fid="unit" data-unit aria-label="${E(unitAria(F))}">${unitName(F)}</button></div>
      <div class="two"><div><label class="k label" for="f-from">${L('From', 'De')}</label><input id="f-from" class="input" type="time" value="${F.from}" data-fid="f-from"></div>
        <div><label class="k label" for="f-until">${L('Until', 'Jusqu’à')}</label><input id="f-until" class="input" type="time" value="${F.until}" data-fid="f-until"></div></div>
      <p class="slip" aria-live="polite" data-summary>${E(summaryText(F))}</p>
    </div>
    <div data-wrap="prn"${prn ? '' : ' hidden'}>
      <p class="slip">${L('Not in your calendar, no spot on the arc. It waits Off the arc on Today, next to an "I took one" button.', 'Pas dans ton calendrier, pas de place sur l’arc. Il attend Hors de l’arc sur Aujourd’hui, à côté d’un bouton « J’en ai pris un ».')}</p>
    </div>
    <div data-chkbox role="status" aria-live="polite"></div>
    ${limsHtml(F)}
    ${aptHtml(F, id)}
    <div data-wrap="days"${prn ? ' hidden' : ''}>
      <span class="k label" id="l-days">${L('Repeat on', 'Répéter le')}</span>
      <div class="days" role="group" aria-labelledby="l-days" data-days>${DAY_ORDER.map(d => `<button type="button" class="day sq" data-act="day" data-d="${d}" data-fid="day-${d}" aria-label="${DAY_FULL[d]}" aria-pressed="${F.days.includes(d)}">${DAY_SHORT[d]}</button>`).join('')}</div>
      <p class="err" id="e-days" hidden>${L('Pick at least one day.', 'Choisis au moins un jour.')}</p>
    </div>
    <span class="k label">${L('Course ends', 'Fin du traitement')}</span>
    ${segHtml('ends', L('Course ends', 'Fin du traitement'), [['ongoing', L('Ongoing', 'En continu')], ['date', L('On a date', 'À une date')]], F.endOn ? 'date' : 'ongoing')}
    <div data-wrap="end"${F.endOn ? '' : ' hidden'}><label class="k label" for="f-end">${L('Last day', 'Dernier jour')}</label><input id="f-end" class="input" type="date" min="${today}" value="${E(F.end)}" data-fid="f-end"><p class="err" id="e-end" hidden>${L('Pick the last day.', 'Choisis le dernier jour.')}</p></div>
    <p class="help" data-endhelp>${F.endOn ? END_HELP : ONGOING_HELP}</p>
    <p class="slip slip--cal" data-wrap="calnote"${prn ? ' hidden' : ''}>${I.cal}<span>${ctx.push.isOn() ? L('Notifications do the ringing. They pick up your changes when you save.', 'Ce sont les notifications qui sonnent. Elles suivent tes changements dès que tu enregistres.') : L("Your phone's calendar does the reminding. After saving, Today hands you the calendar file.", 'C’est le calendrier de ton téléphone qui te le rappelle. Après l’enregistrement, Aujourd’hui te tend le fichier calendrier.')}</span></p>
    ${id ? `<div class="delzone" data-del>${delHtml(F)}</div>` : ''}
  </form>
  <footer class="ffoot"><button type="submit" form="medform" class="btn btn--sun btn--block btn--lg sq" data-save data-fid="save">${id ? L('Save changes', 'Enregistrer') : L('Add to my day', 'Ajouter à ma journée')}</button></footer>
</div>`;
  const r = el.querySelector('.app'), form = r.querySelector('form');
  let session = null, failing = false;
  const $ = s => r.querySelector(s);
  const show = (s, on) => { const n = $(s); if (n) n.hidden = !on; };
  const refreshPreview = () => { const pv = $('[data-pv]'); pv.innerHTML = previewInner(F); pv.setAttribute('aria-label', previewLabel(F)); };
  const refreshEvery = () => {
    $('[data-ev]').textContent = F.every.n;
    const u = $('[data-unit]'); u.textContent = unitName(F);
    u.setAttribute('aria-label', unitAria(F));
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
    const ok = amtOk(F), mx = parseAmt(F.max), a = parseAmt(F.amt);
    $('[data-limsum]').textContent = limSum(F);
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
    btn.textContent = failing ? L('Save anyway', 'Enregistrer quand même') : id ? L('Save changes', 'Enregistrer') : L('Add to my day', 'Ajouter à ma journée');
    btn.classList.toggle('btn--sun', !failing); btn.classList.toggle('btn--ghost', failing);
  };
  const refreshChk = () => {
    const box = $('[data-chkbox]'), model = chkModel(F);
    failing = !!model;
    let html = '';
    if (FORM.chkOk && !model) {
      html = `<div class="card chk chk--ok" data-chk><p class="chk__ok"><span class="tag tag--taken stamp">${L('SORTED', 'RÉGLÉ')}</span>${E(FORM.chkOk)}</p>
        <button type="button" class="lnk sq" data-act="unfix" data-fid="unfix">${L('Put my times back', 'Remettre mes heures')}</button></div>`;
    } else if (model) {
      FORM.chkOk = null;
      html = `<div class="card chk" data-chk><p class="k chk__k">${L('Schedule check', 'Vérification de l’horaire')}</p><p class="chk__t">${L('These times break your limits.', 'Ces heures dépassent tes limites.')}</p>
        <ul class="chk__facts">${model.lines.map(l => `<li>${l}</li>`).join('')}</ul>
        ${model.sug ? `<div class="chk__fix"><button type="button" class="btn btn--gold sq" data-act="fixit" data-fid="fixit" aria-describedby="chk-sug">${L('Fix it for me', 'Arrange-moi ça')}</button>
          <p class="help" id="chk-sug">${L('Makes it', 'Ça donne')} ${model.sug.join(', ')}</p></div>` : ''}</div>`;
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
    if (F.times.includes(t)) { session = null; renderChips(); ctx.toast(L(`${t} is already on the arc`, `${t} est déjà sur l’arc`)); return; }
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
        $('[data-endhelp]').textContent = F.endOn ? END_HELP : ONGOING_HELP;
      }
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
      say(L(`Keeping ${core.gapText(g)} from ${o.name}.`, `${core.gapText(g)} d’écart avec ${o.name}, c’est noté.`));
      edited();
    } else if (act === 'aptrm') {
      const rid = t.dataset.id, o = core.medById(rid);
      const done = () => { F.apart = F.apart.filter(x => x.id !== rid); renderApt(null, $('#f-aptmed') ? 'f-aptmed' : 'apt'); edited(); if (o) say(L(`Rule removed. ${o.name} is no longer kept apart.`, `Règle retirée. Plus d’écart imposé avec ${o.name}.`)); };
      const row = t.closest('.apt__row');
      if (rm() || !row) done(); else { row.classList.add('leaving'); setTimeout(done, 220); }
    }
    else if (act === 'fixit') fixIt();
    else if (act === 'unfix') unfix();
    else if (act === 'askdel') { FORM.confirmDel = true; $('[data-del]').innerHTML = delHtml(F); $('[data-act="keep"]').focus(); }
    else if (act === 'keep') { FORM.confirmDel = false; $('[data-del]').innerHTML = delHtml(F); $('[data-act="askdel"]').focus(); }
    else if (act === 'dodel') {
      const name = med.name; FORM.key = ''; FORM.confirmDel = false;
      core.removeMed(id); ctx.toast(L(`${name} is off the arc.`, `${name} a quitté l’arc.`)); ctx.go('#/meds');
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
    core.upsertMed(data, id || undefined);
    FORM.key = '';
    const calHint = ctx.calState() === 'stale' ? L(' Your calendar needs the new file.', ' Ton calendrier a besoin du nouveau fichier.') : '';
    ctx.toast((stillFailing ? L('Saved. Your limits still say no to these times.', 'Enregistré. Tes limites disent toujours non à ces heures.') : id ? L('Changes saved.', 'Modifications enregistrées.')
      : data.mode === 'asneeded' ? L(`${data.name} waits Off the arc.`, `${data.name} attend Hors de l’arc.`) : L(`${data.name} is on the arc.`, `${data.name} est sur l’arc.`)) + calHint);
    ctx.go(FORM.returnTo);
  });
}
const END_HELP = L('After the last day it leaves the arc and moves to Finished.', 'Après le dernier jour, il quitte l’arc et passe dans Terminés.');
const ONGOING_HELP = L('Keeps going until you nap or remove it.', 'Continue jusqu’à ce que tu le mettes en pause ou le retires.');
const unitName = F => F.every.unit === 'h' ? L('hours', 'heures') : 'minutes';
const unitAria = F => L(`Unit: ${unitName(F)}. Tap to switch`, `Unité : ${unitName(F)}. Touche pour changer`);
function delHtml(F) {
  if (!FORM.confirmDel) return `<button type="button" class="btn btn--danger btn--block sq" data-act="askdel" data-fid="askdel">${L('Delete this medication', 'Supprimer ce médicament')}</button>`;
  return `<div class="confirm" role="alert"><p>${L(`Delete ${E(F.name || 'this medication')}? Its past doses leave Stats too.`, `Supprimer ${E(F.name || 'ce médicament')} ? Ses prises passées quittent aussi les Stats.`)}</p>
    <div class="btn-row"><button type="button" class="btn btn--ghost sq" data-act="keep" data-fid="keep">${L('Keep it', 'Le garder')}</button><button type="button" class="btn btn--danger-solid sq" data-act="dodel" data-fid="dodel">${L('Delete', 'Supprimer')}</button></div></div>`;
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
    const sched = m.mode === 'asneeded' ? L('As needed', 'Au besoin')
      : `${core.scheduleText(m)} · ${core.daysText(m.days)}${m.end ? L(`, until ${fmtDate(m.end)}`, `, jusqu’au ${fmtDate(m.end)}`) : ''}`;
    return `<article class="card mc${m.paused ? ' card--napping' : ''}${re ? '' : ' rise'}" data-med="${E(m.id)}" aria-labelledby="${hid}"${re ? '' : ` style="animation-delay:${Math.min(i, 10) * 60}ms"`}>
      <div class="mc__top">${miniArc(m.mode === 'asneeded' ? [] : core.timesOf(m), m.color, MINI_A04, { prn: m.mode === 'asneeded', nap: m.paused })}
        <div class="mc__body"><div class="mc__name"><h2 id="${hid}">${E(m.name)}</h2><span class="tag ${m.paused ? 'tag--idle' : 'tag--taken'}">${m.paused ? L('NAPPING', 'EN PAUSE') : L('ACTIVE', 'ACTIF')}</span></div>
          ${[core.doseText(m), m.form].filter(Boolean).length ? `<p class="mc__ln">${E([core.doseText(m), m.form && core.formLabel(m.form)].filter(Boolean).join(' · '))}</p>` : ''}
          <p class="mc__ln mc__sched">${E(sched)}</p>
          ${limited(m) ? `<p class="mc__ln mc__lim">${I.shield}${E(core.limitText(m))}</p>` : ''}
          ${m.note ? `<p class="mc__ln">${E(m.note)}</p>` : ''}</div></div>
      ${conf ? `<div class="confirm" role="alert"><p>${L(`Say goodbye to ${E(m.name)}? Its past doses leave Stats too.`, `Dire au revoir à ${E(m.name)} ? Ses prises passées quittent aussi les Stats.`)}</p>
          <div class="btn-row"><button type="button" class="btn btn--ghost btn--sm sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">${L('Keep it', 'Le garder')}</button><button type="button" class="btn btn--danger-solid btn--sm sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">${L('Remove', 'Retirer')}</button></div></div>`
        : `<div class="mc__acts"><a class="btn btn--ghost btn--sm sq" href="#/edit/${encodeURIComponent(m.id)}" aria-label="${L('Edit', 'Modifier')} ${E(m.name)}" data-fid="edit-${E(m.id)}">${L('Edit', 'Modifier')}</a>
          <button type="button" class="btn btn--ghost btn--sm sq" data-act="nap" data-id="${E(m.id)}" data-fid="nap-${E(m.id)}" aria-label="${m.paused ? L('Wake up', 'Réactiver') : L('Nap', 'Mettre en pause')} ${E(m.name)}">${m.paused ? L('Wake up', 'Réactiver') : L('Nap', 'Pause')}</button><span class="sp"></span>
          <button type="button" class="btn btn--danger btn--sm sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="${L('Remove', 'Retirer')} ${E(m.name)}">${L('Remove', 'Retirer')}</button></div>`}
    </article>`;
  };
  const gradRow = m => `<div class="fin" data-med="${E(m.id)}"><div class="fin__row">${I.sunset}
      <div class="fin__txt"><b>${E(m.name)}</b><span>${E([core.doseText(m), L(`Finished ${fmtDate(m.end)}`, `Terminé le ${fmtDate(m.end)}`)].filter(Boolean).join(' · '))}</span></div>
      ${MEDS.confirm === m.id ? '' : `<button type="button" class="iconbtn sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="${L(`Clear ${E(m.name)} from this list`, `Retirer ${E(m.name)} de cette liste`)}">${I.x}</button>`}</div>
      ${MEDS.confirm === m.id ? `<div class="confirm" role="alert"><p>${L(`Clear ${E(m.name)}? Its past doses leave Stats too.`, `Effacer ${E(m.name)} ? Ses prises passées quittent aussi les Stats.`)}</p><div class="btn-row"><button type="button" class="btn btn--ghost btn--sm sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">${L('Keep it', 'Le garder')}</button><button type="button" class="btn btn--danger-solid btn--sm sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">${L('Clear', 'Effacer')}</button></div></div>` : ''}</div>`;
  const summary = !meds.length ? L('NOTHING YET', 'RIEN POUR L’INSTANT') : L(`${act.length - nap} ON THE ARC · ${nap} NAPPING`, `${act.length - nap} SUR L’ARC · ${nap} EN PAUSE`);
  el.innerHTML = `<div class="app"><div class="pg${re ? '' : ' enter'}" data-scroll>
      ${hdr(summary, L('My meds', 'Mes médicaments'))}
      ${act.length ? act.map(card).join('') + `<a class="addcard sq" href="#/add" data-fid="addcard">${L('+ Add a medication', '+ Ajouter un médicament')}</a>`
        : `<div class="empty${re ? '' : ' rise'}">${SLEEPY_SUN}<h2>${L('No meds yet.', 'Aucun médicament.')}</h2><p>${L("The sky's wide open. Add one and its doses take their spots on the arc.", 'Le ciel est grand ouvert. Ajoutes-en un et ses prises prennent place sur l’arc.')}</p>
          <a class="btn btn--sun btn--lg sq" href="#/add" data-fid="addfirst">${L('Add a medication', 'Ajouter un médicament')}</a></div>`}
      ${grad.length ? `<h2 class="k sec">${L('Finished', 'Terminés')}</h2>${grad.map(gradRow).join('')}<p class="small">${L('Courses that ran their course. They count in Stats until you clear them.', 'Des traitements menés jusqu’au bout. Ils comptent dans les Stats jusqu’à ce que tu les effaces.')}</p>` : ''}
    </div>${nav('meds')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, m = core.medById(id); if (!m) return;
    const redraw = focusSel => { ctx.go('#/meds'); if (focusSel) el.querySelector(focusSel)?.focus(); };
    if (t.dataset.act === 'nap') {
      core.setPaused(id, !m.paused);
      ctx.toast(m.paused ? L(`${m.name} is napping. It's off the arc until you wake it.`, `${m.name} fait la sieste. Hors de l’arc jusqu’à ce que tu le réactives.`) : L(`${m.name} is back on the arc.`, `${m.name} est de retour sur l’arc.`));
    } else if (t.dataset.act === 'ask') { MEDS.confirm = id; redraw(`[data-fid="keep-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'keep') { MEDS.confirm = null; redraw(`[data-fid="ask-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'remove') {
      MEDS.confirm = null;
      const cardEl = t.closest('[data-med]');
      const nextEl = cardEl?.nextElementSibling?.closest('[data-med]'), nextSel = nextEl ? `[data-med="${CSS.escape(nextEl.dataset.med)}"] :is(a,button)` : '[data-fid="addcard"],[data-fid="addfirst"]';
      const done = () => { core.removeMed(id); ctx.toast(L(`${m.name} is off the arc.`, `${m.name} a quitté l’arc.`)); (el.querySelector(nextSel) || el.querySelector('.phd .title'))?.focus({ preventScroll: false }); };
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
        return { label: r.date.toLocaleDateString(locale(), { weekday: 'narrow' }), full: isT ? L('Today', 'Aujourd’hui') : r.date.toLocaleDateString(locale(), { weekday: 'long' }), taken: r.taken, due: r.total, sched: isT ? Math.max(todayAll, r.total) : r.total, isT };
      });
    } else {
      bars = [0, 1, 2, 3].map(w => {
        const rows = R.rows.slice(w * 7, w * 7 + 7), isT = w === 3;
        const taken = rows.reduce((a, r) => a + r.taken, 0), due = rows.reduce((a, r) => a + r.total, 0);
        const label = rows[0].date.toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
        return { label, full: isT ? L('This week', 'Cette semaine') : L(`Week of ${label}`, `Semaine du ${label}`), taken, due, sched: due + (isT ? Math.max(0, todayAll - rows[6].total) : 0), isT };
      });
    }
    const rate = R.rate === null ? null : Math.round(R.rate * 100);
    const st = core.streak(now), best = bestStreak(now);
    const per = core.perMed(STATS.days, now);
    const i = wk ? 0 : 1;
    el.innerHTML = `<div class="app"><div class="pg${anim === 'intro' ? ' enter' : ''}" data-scroll>
      ${hdr(L("How the sun's been doing", 'Comment va le soleil'), 'Stats')}
      <div class="seg" role="group" aria-label="${L('Period', 'Période')}" data-seg="period" style="--n:2;--i:${fromI ?? i}"><span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" data-v="7" data-fid="p7" aria-pressed="${wk}">${L('This week', 'Cette semaine')}</button><button type="button" data-v="28" data-fid="p28" aria-pressed="${!wk}">${L('Last 4 weeks', '4 dernières semaines')}</button></div>
      <div class="scards">
        <div class="card card--gold${anim ? ' rise' : ''}"><p class="k">${L('Doses down', 'Prises avalées')}</p>
          <p class="big" data-rate>${rate === null ? '--' : (anim && !rm() ? '0%' : rate + '%')}</p>
          <p class="cap">${R.total ? L(`${R.taken} of ${R.total} due doses down`, `${R.taken} sur ${R.total} prises prévues`) : L('No doses due yet.', 'Aucune prise prévue pour l’instant.')}</p></div>
        <div class="card card--navy${anim ? ' rise' : ''}" style="animation-delay:60ms"><p class="k">${L('Sunny streak', 'Série au soleil')}</p>
          <p class="big">${st}<span> ${L(st === 1 ? 'day' : 'days', st <= 1 ? 'jour' : 'jours')}</span></p>
          <p class="cap">${L('Best so far:', 'Record :')} ${best}</p></div>
      </div>
      <section class="card chart${anim ? ' rise' : ''}" style="animation-delay:120ms" aria-labelledby="ch-t">
        <h2 class="k" id="ch-t">${wk ? L('Per day', 'Par jour') : L('Per week', 'Par semaine')}</h2>
        <div class="bars${wk ? '' : ' bars--4'}">${bars.map((b, j) => {
          const left = b.isT && b.sched > b.due, none = !b.sched;
          const v = b.sched ? b.taken / b.sched : 0, allDue = b.taken >= b.due;
          const tip = L(`${b.full}: ${none ? 'no doses' : `${b.taken} of ${b.sched} taken${left ? `, ${b.sched - b.due} still to come` : ''}`}`,
            `${b.full} : ${none ? 'aucune prise' : `${b.taken} sur ${b.sched} prises${left ? `, encore ${b.sched - b.due} à venir` : ''}`}`);
          return `<div class="bar" role="img" aria-label="${E(tip)}"><div class="track${left ? ' track--future' : ''}">${v > 0 ? `<span class="fill${allDue ? '' : ' fill--missed'}${b.taken < b.sched ? ' fill--part' : ''}${anim ? ' grow' : ''}" style="--v:${Math.round(v * 1e4) / 1e4};animation-delay:${j * 70}ms"></span>` : ''}</div>
            <span class="bar__lbl${b.isT ? ' is-today' : ''}" aria-hidden="true">${E(b.label)}</span><span class="bar__n" aria-hidden="true">${none ? '-' : `${b.taken}/${b.sched}`}</span></div>`;
        }).join('')}</div>
        <div class="legend" aria-hidden="true"><span><i class="lg lg--sun"></i>${L('All down', 'Toutes avalées')}</span><span><i class="lg lg--gold"></i>${L('Some missed', 'Quelques oublis')}</span><span><i class="lg lg--dash"></i>${L('Still to come', 'À venir')}</span></div>
      </section>
      <section class="card permed${anim ? ' rise' : ''}" style="animation-delay:180ms" aria-labelledby="pm-t"><h2 class="k" id="pm-t">${L('By medication', 'Par médicament')}</h2>
        ${per.length ? per.map((p, j) => { const v = p.total ? p.taken / p.total : 0; return `<div class="pm">
          <div class="pm__top"><b>${E(p.med.name)}</b><span>${p.taken}/${p.total}</span></div>
          <div class="htrack" role="img" aria-label="${E(L(`${p.med.name}: ${p.taken} of ${p.total} due doses taken`, `${p.med.name} : ${p.taken} prises faites sur ${p.total} prévues`))}">${v > 0 ? `<span class="hfill${v < 1 ? ' hfill--part' : ''}${anim ? ' growx' : ''}" style="--v:${Math.round(v * 1e4) / 1e4};--med:${E(p.med.color)};animation-delay:${300 + j * 80}ms"></span>` : ''}</div></div>`; }).join('')
          : `<p class="help">${L('Nothing counted yet. Doses show up here once they are due.', 'Rien de compté pour l’instant. Les prises arrivent ici dès qu’elles sont dues.')}</p>`}
        ${core.S.meds.some(m => m.mode === 'asneeded') ? `<p class="help">${L("As-needed meds aren't scored. They don't keep a schedule, so there's nothing to miss.", 'Les médicaments au besoin ne sont pas comptés. Pas d’horaire, donc rien à manquer.')}</p>` : ''}
      </section>
      <p class="small">${L('Counted on this phone only. Nobody else sees your score.', 'Compté sur ce téléphone uniquement. Personne d’autre ne voit ton score.')}</p>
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
const SET = { howOpen: false, calOpen: false, confirm: null, file: null, arg: '' };
const installed = () => ctx.standalone() || !!ui.installed;
const stampTag = t => `<span class="tag tag--taken stamp">${t}</span>`;
// "Put Pillbell on your home screen": shared by Welcome and Settings
function installParts() {
  if (ctx.standalone()) return { body: `<p>${L('Pillbell is on your home screen. Nice.', 'Pillbell est sur ton écran d’accueil. Top.')}</p>`, btn: '' };
  const steps = ctx.isIOS
    ? L(`<li>In Safari, tap Share.</li><li>Choose Add to Home Screen, then Add.</li><li>Open Pillbell from the new icon.</li>`,
      `<li>Dans Safari, touche Partager.</li><li>Choisis Sur l’écran d’accueil, puis Ajouter.</li><li>Ouvre Pillbell depuis la nouvelle icône.</li>`)
    : L(`<li><b>iPhone:</b> Share, then Add to Home Screen.</li><li><b>Android:</b> the menu, then Install app.</li><li>Open Pillbell from the new icon.</li>`,
      `<li><b>iPhone :</b> Partager, puis Sur l’écran d’accueil.</li><li><b>Android :</b> le menu, puis Installer l’application.</li><li>Ouvre Pillbell depuis la nouvelle icône.</li>`);
  const body = `<p>${L('One tap to open, like any other app.', 'Une touche pour l’ouvrir, comme n’importe quelle appli.')}</p>
    ${SET.howOpen ? `<ol class="steps" id="how-steps">${steps}</ol>` : ''}
    <button type="button" class="lnk" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}"${SET.howOpen ? ' aria-controls="how-steps"' : ''}>${SET.howOpen ? L('Hide the steps', 'Masquer les étapes') : L('Show me how', 'Montre-moi')}</button>`;
  const btn = installed() ? '' : ctx.canInstall() ? `<button type="button" class="btn btn--sun btn--sm sq" data-act="install" data-fid="install">${L('Install', 'Installer')}</button>`
    : `<button type="button" class="btn btn--ghost btn--sm sq" data-act="didit" data-fid="didit" aria-label="${L('Done: Pillbell is on my home screen', 'Fait : Pillbell est sur mon écran d’accueil')}">${L('Done', 'Fait')}</button>`;
  return { body, btn };
}
// First run: two steps. The calendar is the reminder; Pillbell keeps the log and the limits.
// Step 1 of first run: notifications when this phone can have them, the calendar file when it can't.
function remindStep() {
  const p = ctx.push.status(), calOk = core.calendarState() === 'ok';
  if (p.state === 'unsupported') return { done: calOk, html: `<div class="srow"><span class="srow__n" aria-hidden="true">1</span><div class="srow__b"><h3>${L('Reminders live in your calendar', 'Tes rappels vivent dans ton calendrier')}</h3>
      <p>${L("Your phone's calendar rings even when the phone is locked. Add your meds, then tap Add to calendar on Today. Pillbell keeps the log and the limits.", 'Le calendrier de ton téléphone sonne même téléphone verrouillé. Ajoute tes médicaments, puis touche Ajouter au calendrier sur Aujourd’hui. Pillbell tient le journal et les limites.')}</p></div>${calOk ? stampTag(L('DONE', 'FAIT')) : ''}</div>` };
  const on = p.state === 'on', can = ['off', 'busy', 'error'].includes(p.state);
  const txt = on ? L('Each dose pops up when it is due, even when your phone is locked. Log it right from the notification.', 'Chaque prise s’affiche à son heure, même téléphone verrouillé. Note-la directement depuis la notification.')
    : p.state === 'off' || p.state === 'busy' ? L('Each dose pops up when it is due, even when your phone is locked. Only the times go to the Pillbell server.', 'Chaque prise s’affiche à son heure, même téléphone verrouillé. Seules les heures vont au serveur Pillbell.')
    : E(p.line);
  return { done: on || calOk, html: `<div class="srow"><span class="srow__n" aria-hidden="true">1</span><div class="srow__b"><h3>${L('Let the sun nudge you', 'Laisse le soleil te faire signe')}</h3>
      <p${can || on ? '' : ' role="status"'}>${txt}</p>
      ${can ? `<button type="button" class="btn btn--sun btn--sm sq setup__push" data-act="wpush" data-fid="wpush"${p.state === 'busy' ? ' disabled' : ''}>${I.bell}${L('Turn on notifications', 'Activer les notifications')}</button>` : ''}
      ${on ? '' : `<p class="setup__alt">${L("Rather not? Your phone's calendar can ring instead: Add to calendar on Today.", 'Pas envie ? Le calendrier de ton téléphone peut sonner à la place : Ajouter au calendrier, sur Aujourd’hui.')}</p>`}</div>${on ? stampTag(L('ON', 'ACTIVÉ')) : ''}</div>` };
}
function setupHtml() {
  const r = remindStep(), cal = r.done, home = installed(), n = [cal, home].filter(Boolean).length, ins = installParts();
  return `<section class="card setup" aria-labelledby="setup-h">
    <div class="setup__hd"><h2 class="k" id="setup-h">${L('Getting set up', 'Préparatifs')}</h2><span class="setup__n" aria-live="polite">${n} ${L('of', 'sur')} 2</span>
      <span class="pips" aria-hidden="true">${[cal, home].map(d => `<i${d ? ' class="on"' : ''}></i>`).join('')}</span></div>
    ${r.html}
    <div class="srow"><span class="srow__n" aria-hidden="true">2</span><div class="srow__b"><h3>${L('Put Pillbell on your home screen', 'Mets Pillbell sur ton écran d’accueil')}</h3>${ins.body}</div>${home ? stampTag(L('DONE', 'FAIT')) : ins.btn}</div>
  </section>`;
}
const CAL_STATE = L({
  ok: ['taken', 'UP TO DATE', 'Your calendar matches your meds. Lost it? Delete the Pillbell calendar, then add the file again.', 'Download again', 'btn--ghost'],
  stale: ['hold', 'NEEDS UPDATING', 'Your meds changed since the last file. Delete the Pillbell calendar and add the new file.', 'Get the new file', 'btn--sun'],
  none: ['idle', 'NOT ADDED', 'Not added yet. One file, every scheduled dose.', 'Add to calendar', 'btn--sun'],
  empty: ['idle', 'NOTHING TO ADD', 'No scheduled meds yet. Add one with set times and it goes in the file.', '', '']
}, {
  ok: ['taken', 'À JOUR', 'Ton calendrier colle à tes médicaments. Perdu ? Supprime le calendrier Pillbell, puis ajoute à nouveau le fichier.', 'Télécharger à nouveau', 'btn--ghost'],
  stale: ['hold', 'À METTRE À JOUR', 'Tes médicaments ont changé depuis le dernier fichier. Supprime le calendrier Pillbell et ajoute le nouveau fichier.', 'Récupérer le nouveau fichier', 'btn--sun'],
  none: ['idle', 'PAS AJOUTÉ', 'Pas encore ajouté. Un seul fichier, toutes les prises prévues.', 'Ajouter au calendrier', 'btn--sun'],
  empty: ['idle', 'RIEN À AJOUTER', 'Pas encore de médicament à heures fixes. Ajoutes-en un et il ira dans le fichier.', '', '']
});
// Notifications: web push from the Pillbell server, shown by the service worker even when the phone is locked.
const PUSH_TAG = L({ on: ['taken', 'ON'], error: ['hold', 'CHECK'], denied: ['missed', 'BLOCKED'] },
  { on: ['taken', 'ACTIVÉ'], error: ['hold', 'À VÉRIFIER'], denied: ['missed', 'BLOQUÉ'] });
function pushCardHtml() {
  const p = ctx.push.status(), on = p.state === 'on' || p.state === 'error', can = ['off', 'on', 'error', 'busy'].includes(p.state), tag = PUSH_TAG[p.state];
  return `<section class="card calc pushc" aria-labelledby="push-h">
      <div class="calc__hd"><span class="calc__ic" aria-hidden="true">${I.bell}</span><h3 id="push-h">Notifications</h3>${tag ? `<span class="tag tag--${tag[0]}">${tag[1]}</span>` : ''}
        ${can ? `<button type="button" class="switch sq" role="switch" aria-checked="${on}" aria-labelledby="push-h" data-act="push" data-fid="push"${p.state === 'busy' ? ' disabled' : ''}><span></span></button>` : ''}</div>
      <p class="calc__state" role="status">${E(p.line)}</p>
      ${on ? `<button type="button" class="btn btn--ghost btn--block btn--sm sq calc__btn pushc__test" data-act="pushtest" data-fid="pushtest">${L('Send a test', 'Envoyer un test')}</button>` : ''}
    </section>`;
}
function calCardHtml() {
  const st = core.calendarState(), [tk, tt, txt, label, cls] = CAL_STATE[st], alt = ctx.push.isOn();
  return `<h2 class="k sec" id="cal-sec">${L('Reminders', 'Rappels')}</h2>
    ${pushCardHtml()}
    <section class="card calc" aria-labelledby="calc-h">
      <div class="calc__hd"><span class="calc__ic" aria-hidden="true">${I.cal}</span><h3 id="calc-h">${alt ? L("Or use your phone's calendar", 'Ou le calendrier du téléphone') : L("Your phone's calendar", 'Le calendrier du téléphone')}</h3>${!alt || st === 'ok' || st === 'stale' ? `<span class="tag tag--${tk}">${tt}</span>` : ''}</div>
      <p class="calc__lead">${L('It does the ringing, even when your phone is locked. Pillbell keeps the log, the limits and the keep-apart rules.', 'C’est lui qui sonne, même téléphone verrouillé. Pillbell tient le journal, les limites et les règles d’espacement.')}</p>
      <p class="calc__state" role="status">${txt}</p>
      ${label ? `<button type="button" class="btn ${alt ? 'btn--ghost' : cls} btn--block btn--sm sq calc__btn" data-act="ics" data-fid="ics">${label}</button>` : ''}
      <p class="calc__prn">${L("As-needed meds aren't in the calendar. Log them in Pillbell when you take one.", 'Les médicaments au besoin ne sont pas dans le calendrier. Note-les dans Pillbell quand tu en prends un.')}</p>
      <details class="cal"${SET.calOpen ? ' open' : ''} data-cal>
        <summary class="cal__sum" data-fid="cal"><span>${L('Keep it in its own calendar', 'Le garder dans son propre calendrier')}</span>${I.down}</summary>
        <div class="cal__body">${L(`
          <p>Every event is labelled Pillbell, so one search finds them all.</p>
          <h4 class="k">iPhone</h4>
          <p>In Calendar, tap Calendars, Add Calendar, name it Pillbell. Open the file, tap Add All and choose Pillbell. To remove everything, delete that calendar.</p>
          <h4 class="k">Android</h4>
          <p>On calendar.google.com: Settings, Add calendar, Create new calendar named Pillbell. Then Import &amp; export, pick the file and choose Pillbell. Set that calendar's default notification to 0 minutes so each dose alerts you. To remove everything, delete that calendar.</p>
          <p class="cal__tip">Changed your meds? Delete the Pillbell calendar and import the new file.</p>
        `, `
          <p>Chaque événement porte le nom Pillbell : une seule recherche les retrouve tous.</p>
          <h4 class="k">iPhone</h4>
          <p>Dans Calendrier, touche Calendriers, puis Ajouter un calendrier, et nomme-le Pillbell. Ouvre le fichier, touche Tout ajouter et choisis Pillbell. Pour tout retirer, supprime ce calendrier.</p>
          <h4 class="k">Android</h4>
          <p>Dans Google Agenda (calendar.google.com) : Paramètres, Ajouter un agenda, Créer un agenda nommé Pillbell. Puis Importer et exporter : choisis le fichier et l’agenda Pillbell. Règle la notification par défaut de cet agenda sur 0 minute, pour que chaque prise te prévienne. Pour tout retirer, supprime cet agenda.</p>
          <p class="cal__tip">Tes médicaments ont changé ? Supprime le calendrier Pillbell et importe le nouveau fichier.</p>
        `)}</div>
      </details>
    </section>`;
}
const FINE = L('Pillbell is a planner and a log, not medical advice. Your doctor or pharmacist has the last word.', 'Pillbell organise et note, mais Pillbell n’est pas un avis médical. Ton médecin ou ton pharmacien a le dernier mot.');
const privacyText = () => ctx.push.isOn() ? L('Everything else stays on this phone. No account, no tracking. For notifications, only your dose times go to the Pillbell server.', 'Tout le reste ne quitte pas ce téléphone. Aucun compte, aucun pistage. Pour les notifications, seules les heures de tes prises vont au serveur Pillbell.')
  : L('Everything stays on this phone. No account, no cloud, no tracking.', 'Tout reste sur ce téléphone. Aucun compte, rien en ligne, aucun pistage.');
function homeCardHtml() {
  const ins = installParts();
  return `<h2 class="k sec">${L('Home screen', 'Écran d’accueil')}</h2>
    <div class="card list"><div class="srow"><div class="srow__b"><h3>${L('Put Pillbell on your home screen', 'Mets Pillbell sur ton écran d’accueil')}</h3>${ins.body}</div>${installed() ? stampTag(L('DONE', 'FAIT')) : ins.btn}</div></div>`;
}
// Language: chips like the other choices. Picking one saves and reloads (ctx.setLang).
function langCardHtml() {
  const cur = core.S.settings.lang || 'auto';
  return `<div class="card list langc"><div class="srow srow--col"><div class="srow__b"><h3 id="lang-h">${L('Language', 'Langue')}</h3></div>
      <div class="chips" role="radiogroup" aria-labelledby="lang-h">${core.LANGS.map(([id, label]) => `<label class="chip chip--r"${id === 'auto' ? '' : ` lang="${E(id)}"`}><input class="sr-only" type="radio" name="lang" value="${E(id)}" data-fid="lang-${E(id)}"${id === cur ? ' checked' : ''}>${E(label())}</label>`).join('')}</div></div></div>`;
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
  const fresh = !re || SET.arg !== arg;   // #/settings/cal (from Today) opens the calendar steps
  SET.arg = arg;
  if (fresh) { SET.confirm = null; SET.file = null; SET.calOpen = arg === 'cal'; }
  function draw(intro, focusFid) {
    if (!alive) return;
    const S = core.S.settings, theme = ctx.THEMES.find(t => t.id === S.theme) || ctx.THEMES[0];
    const conf = SET.confirm;
    el.innerHTML = `<div class="app"><div class="pg${intro ? ' enter' : ''}" data-scroll>
      ${hdr(L('Fine-tuning', 'Réglages fins'), L('Settings', 'Réglages'))}
      ${calCardHtml()}
      ${homeCardHtml()}
      <h2 class="k sec">${L('Your data', 'Tes données')}</h2>
      <div class="card list">
        <div class="srow"><div class="srow__b"><h3>${L('Save a backup', 'Faire une sauvegarde')}</h3><p>${L('A small file with your meds and history.', 'Un petit fichier avec tes médicaments et ton historique.')}</p></div><button type="button" class="btn btn--ghost btn--sm sq" data-act="export" data-fid="export" aria-label="${L('Save a backup', 'Faire une sauvegarde')}">${L('Save', 'Sauver')}</button></div>
        <div class="srow${conf === 'import' ? ' srow--col' : ''}"><div class="srow__b"><h3>${L('Restore a backup', 'Restaurer une sauvegarde')}</h3><p>${L("Replaces what's on this phone. We ask first.", 'Remplace ce qu’il y a sur ce téléphone. On te demande avant.')}</p></div>
          ${conf === 'import' && SET.file ? `<div class="confirm" role="alert"><p>${L(`Replace ${plural(core.S.meds.length, 'medication')} and all history on this phone with "${E(SET.file.name)}"? This can't be undone.`, `Remplacer ${pluralFr(core.S.meds.length, 'médicament')} et tout l’historique de ce téléphone par « ${E(SET.file.name)} » ? Impossible de revenir en arrière.`)}</p>
            <div class="btn-row"><button type="button" class="btn btn--ghost btn--sm sq" data-act="cancel" data-fid="keepmine">${L('Keep mine', 'Garder les miens')}</button><button type="button" class="btn btn--danger-solid btn--sm sq" data-act="doimport" data-fid="doimport">${L('Replace', 'Remplacer')}</button></div></div>`
            : `<button type="button" class="btn btn--ghost btn--sm sq" data-act="import" data-fid="import" aria-label="${L('Restore a backup', 'Restaurer une sauvegarde')}">${L('Restore', 'Restaurer')}</button>`}
          <input type="file" accept="application/json,.json" data-file hidden></div>
        <div class="srow srow--col">${conf === 'wipe' ? `<div class="confirm" role="alert"><p>${L("Erase all meds, history and settings from this phone? This can't be undone.", 'Effacer tous les médicaments, l’historique et les réglages de ce téléphone ? Impossible de revenir en arrière.')}</p>
            <div class="btn-row"><button type="button" class="btn btn--ghost btn--sm sq" data-act="cancel" data-fid="keepall">${L('Keep everything', 'Tout garder')}</button><button type="button" class="btn btn--danger-solid btn--sm sq" data-act="dowipe" data-fid="dowipe">${L('Erase', 'Effacer')}</button></div></div>`
            : `<button type="button" class="btn btn--danger btn--block btn--sm sq" data-act="wipe" data-fid="wipe">${L('Erase everything', 'Tout effacer')}</button>`}</div>
      </div>
      <h2 class="k sec">${L('Look', 'Apparence')}</h2>
      <a class="card linkrow sq" href="#/themes" data-fid="themes" aria-label="${L(`Theme: ${E(theme.name)}. Change theme`, `Thème : ${E(theme.name)}. Changer de thème`)}">
        <svg width="56" height="40" viewBox="0 0 56 40" aria-hidden="true" focusable="false"><rect x=".75" y=".75" width="54.5" height="38.5" rx="8" fill="#FBEFD9" stroke="#1B2440" stroke-width="1.5"/><path d="M6 32H50M12 32A16 16 0 0 1 44 32" fill="none" stroke="#1B2440" stroke-width="1.5"/><circle cx="20" cy="22" r="5" fill="#F26B3A"/></svg>
        <span class="linkrow__t"><b>${L('Theme', 'Thème')}</b><span>${E(theme.name)}</span></span>${I.chev}</a>
      ${langCardHtml()}
      <div class="privacy">${I.lock}<p>${privacyText()}</p></div>
      <p class="small fine">${FINE}</p>
    </div>${nav('settings')}</div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    else if (fresh && arg === 'cal') nextFrame(() => r.querySelector('#cal-sec')?.scrollIntoView({ block: 'start', behavior: rm() ? 'auto' : 'smooth' }));
    r.querySelector('[data-cal]').addEventListener('toggle', e => { SET.calOpen = e.target.open; });
    r.querySelector('.langc').addEventListener('change', e => { if (e.target.name === 'lang') { hideUndo(); ctx.setLang(e.target.value); } });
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
      else if (act === 'ics') addToCalendar();
      else if (act === 'export') { core.exportBackup(); ctx.toast(L('Backup saved to your downloads.', 'Sauvegarde enregistrée dans tes téléchargements.')); }
      else if (act === 'import') { const f = r.querySelector('[data-file]'); f.value = ''; f.click(); }
      else if (act === 'cancel') { const was = SET.confirm; SET.confirm = null; SET.file = null; draw(false, was === 'wipe' ? 'wipe' : 'import'); }
      else if (act === 'doimport') {
        const f = SET.file; SET.confirm = null; SET.file = null;
        try {
          await core.importBackup(f);
          core.setSetting('onboarded', true);
          ctx.toast(L(`Backup restored: ${plural(core.S.meds.length, 'medication')}.`, `Sauvegarde restaurée : ${pluralFr(core.S.meds.length, 'médicament')}.`));
          if (core.S.settings.theme !== 'sunarc') { hideUndo(); ctx.setTheme(core.S.settings.theme); }
        } catch (err) { ctx.toast(L("That file isn't a Pillbell backup.", 'Ce fichier n’est pas une sauvegarde Pillbell.')); draw(false, 'import'); }
      } else if (act === 'wipe') { SET.confirm = 'wipe'; draw(false, 'keepall'); }
      else if (act === 'dowipe') {
        SET.confirm = null; ui = {}; saveUi(); lsSet(LS_CELEB, null);
        core.wipe(); core.setSetting('theme', 'sunarc');   // erasing data keeps the look you picked
        hideUndo(); ctx.toast(L('Everything erased. Clear skies.', 'Tout est effacé. Ciel dégagé.')); ctx.go('#/welcome');
      }
    });
  }
  draw(fresh);
  return { destroy() { alive = false; } };
});

const pageWelcome = page('welcome', (el, arg, re) => {
  let alive = true;
  function draw(intro, focusFid) {
    if (!alive) return;
    el.innerHTML = `<div class="app"><div class="pg${intro ? ' enter' : ''}" data-scroll>
      ${hdr(L('Welcome to Pillbell', 'Bienvenue dans Pillbell'), L('Quick setup', 'Mise en route'), `<p class="sub">${L("Two steps and the sun's ready to rise.", 'Deux étapes et le soleil est prêt à se lever.')}</p>`)}
      ${setupHtml()}
      <p class="small fine">${FINE}</p>
    </div>
    <footer class="wfoot"><button type="button" class="btn btn--sun btn--block btn--lg sq" data-act="first" data-fid="first">${L('Add my first med', 'Ajouter mon premier médoc')}</button>
      <button type="button" class="lnk wfoot__skip" data-act="skip" data-fid="skip">${L('Skip for now', 'Plus tard')}</button></footer></div>`;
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

const pageThemes = page('themes', (el, arg, re) => {
  const cur = core.S.settings.theme;
  const curOk = ctx.THEMES.some(x => x.id === cur && x.ready);
  el.innerHTML = `<div class="app"><div class="pg${re ? '' : ' enter'}" data-scroll>
    <header class="phd phd--back"><a class="xbtn sq" href="#/settings" aria-label="${L('Back to settings', 'Retour aux réglages')}" data-fid="back">${I.back}</a><div class="phd__txt"><p class="k">${L('Settings', 'Réglages')}</p><h1 class="title">${L('Theme', 'Thème')}</h1></div></header>
    <p class="sub">${L('Same meds, same log. Just a different sky.', 'Mêmes médicaments, même journal. Juste un autre ciel.')}</p>
    ${ctx.THEMES.map((t, i) => {
      const sw = t.swatch || [], on = t.id === cur || (!curOk && i === 0);
      return `<button type="button" class="card tc sq${on ? ' is-on' : ''}${t.ready ? '' : ' is-soon'}${re ? '' : ' rise'}" style="animation-delay:${i * 60}ms" data-act="wear" data-id="${E(t.id)}" data-fid="wear-${E(t.id)}"
          aria-pressed="${on}"${t.ready ? '' : ' aria-disabled="true"'}>
        <svg width="64" height="48" viewBox="0 0 64 48" aria-hidden="true" focusable="false"><rect x=".75" y=".75" width="62.5" height="46.5" rx="9" fill="${E(sw[0] || '#fff')}" stroke="#1B2440" stroke-width="1.5"/><rect x="8" y="9" width="30" height="5" rx="2.5" fill="${E(sw[1] || NAVY)}"/><rect x="8" y="19" width="20" height="4" rx="2" fill="${E(sw[3] || GOLD)}"/><circle cx="46" cy="30" r="9" fill="${E(sw[2] || SUN)}"/><rect x="8" y="32" width="24" height="7" rx="3.5" fill="${E(sw[4] || SKY)}" stroke="${E(sw[1] || NAVY)}" stroke-width="1"/></svg>
        <span class="tc__t"><b>${E(t.name)}</b><span>${E(t.tagline || '')}</span></span>
        ${on ? `<span class="tag tag--taken">${L('IN USE', 'EN COURS')}</span>` : t.ready ? '' : `<span class="tag tag--idle">${L('SOON', 'BIENTÔT')}</span>`}</button>`;
    }).join('')}
  </div>${nav('settings')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act="wear"]'); if (!t) return;
    const th = ctx.THEMES.find(x => x.id === t.dataset.id);
    if (!th?.ready || th.id === cur) return;
    hideUndo();
    ctx.setTheme(th.id);
    ctx.toast(L('New look on.', 'Nouveau look enfilé.'));
  });
});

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
  leave
};
