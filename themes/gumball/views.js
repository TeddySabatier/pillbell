// Gumball Rx: the first Pillbell theme. Every page draws into the element main.js hands over.
// Source of truth for look, copy and motion: the designer's DESIGN-SPEC.md and artboards G01-G06.

let core, ctx;
const bind = c => { ctx = c; core = c.core; };
const E = s => core.esc(s);
const rm = () => ctx.reduceMotion();
const META = '#FFF5E8', META_ALARM = '#C42A1E';
const MAIN = new Set(['today', 'meds', 'stats', 'settings', 'themes']);
const OPEN = new Set(['due', 'snoozed', 'upcoming', 'missed']);
const COLOUR_NAMES = { '#FF9A52': 'Tangerine', '#FFD84A': 'Lemon', '#7CCBFF': 'Sky', '#B79CFF': 'Lilac', '#FF8FC7': 'Bubblegum', '#7FE0A8': 'Mint', '#FF6B6B': 'Cherry', '#FFFFFF': 'Vanilla' };
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Small UI memory that is not app data (confetti shown today, test ding heard...). Never leaves the phone.
const LS = 'pillbell.gumball.ui';
let ui = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const saveUi = () => { try { localStorage.setItem(LS, JSON.stringify(ui)); } catch (e) { /* private mode */ } };

// ---------- helpers ----------
function replay(el, cls) { if (!el || rm()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(s + 'T00:00').toLocaleDateString('en-GB', o);
const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
const setMeta = c => { const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = c; };
// Run after the browser has painted the current frame (falls back to a timer when frames are throttled).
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
  if (!live) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); document.body.append(live); }
  live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30);
}

const I = {
  today: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="7"/><path d="M7 16h10l-1 6H8z"/></svg>',
  meds: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7" cy="16" r="4.5"/><circle cx="17" cy="16" r="4.5"/><circle cx="12" cy="7" r="4.5"/></svg>',
  add: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>',
  stats: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V12M12 20V5M19 20v-9M3 21h18"/></svg>',
  settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.6" fill="#FFF5E8"/><circle cx="15" cy="17" r="2.6" fill="#FFF5E8"/></svg>',
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
  bellRing: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/><path d="M3 6l2 1M21 6l-2 1"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  xRed: '<svg viewBox="0 0 24 24" fill="none" stroke="#C42A1E" stroke-width="4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M12 8v6M9 11l3 3 3-3"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M4 21h16"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9a4 4 0 0 1 0 6"/></svg>',
  snooze: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M5 3L2 6M19 3l3 3"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  arrow: '<svg class="side__arrow" viewBox="0 0 40 22" fill="none" stroke="#1D2340" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M38 4C26 2 10 6 4 16"/><path d="M2 9l2 7 7-2"/></svg>',
  balls: '<svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true"><circle cx="11" cy="23" r="8" fill="#FF9A52" stroke="#1D2340" stroke-width="2.5"/><circle cx="25" cy="23" r="8" fill="#7CCBFF" stroke="#1D2340" stroke-width="2.5"/><circle cx="18" cy="11" r="8" fill="#FFD84A" stroke="#1D2340" stroke-width="2.5"/></svg>',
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
const crashHtml = () => `<div class="app"><div class="pg"><h1 class="title">Oops.</h1><p class="sub">This page tripped over. Your data is safe.</p><p style="margin-top:16px"><a class="btn btn--yellow" href="#/today">Back to today</a></p></div></div>`;

const NAV = [['today', 'Today', '#/today'], ['meds', 'My meds', '#/meds'], ['add', 'Add', '#/add'], ['stats', 'Stats', '#/stats'], ['settings', 'Settings', '#/settings']];
function nav(active) {
  return `<nav class="nv" aria-label="Main"><span class="nv__pill" aria-hidden="true"></span>${NAV.map(([id, label, href]) => id === 'add'
    ? `<a class="ad" href="${href}" aria-label="Add a medication" data-tab="add"><span>${I.add}</span>Add</a>`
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
    return { ...d, st };
  });
  const globe = globeOrder(doses.filter(d => OPEN.has(d.st)));
  const target = globe[0] && globe[0].st !== 'missed' ? globe[0] : null;
  return { now, doses, N: doses.length, C: doses.filter(d => d.st !== 'before').length, globe, target, taken: doses.filter(d => d.st === 'taken'), missed: doses.filter(d => d.st === 'missed') };
}
const sigOf = M => M.doses.map(d => d.key + d.st).join() + '/' + core.S.meds.length;

// Module-level so animations survive main.js re-rendering the page after every save.
const T = { lastPos: new Map(), lastStates: new Map(), lastHaul: new Set(), turns: 0, shown: 0, busy: false, landed: null, restored: null, sig: '' };

function whenText(d, now = new Date()) {
  if (d.st === 'due') return 'Due now';
  if (d.st === 'snoozed') { const t = core.S.snooze[d.key]; return t ? `Snoozed until ${core.hm(new Date(t))}` : 'Snoozed'; }
  return `In ${core.until(d.due - now)}`;
}

function sideHtml(M) {
  if (!core.S.meds.length) {
    return `<p class="side__big">Nothing in here yet.</p><p class="side__txt">One medication, one colour, all its doses.</p>
      <a class="btn btn--primary sq" href="#/add">Load your first gumball</a>`;
  }
  if (M.target) {
    const d = M.target;
    return `<p class="eyebrow eyebrow--red">NEXT GUMBALL</p><p class="side__time">${d.time}</p>
      <p class="side__name">${E(d.med.name)}</p>${d.med.dose ? `<p class="side__dose">${E(d.med.dose)}</p>` : ''}
      <p class="side__when" data-countdown>${whenText(d, M.now)}</p>${I.arrow}<p class="side__hint">Twist the knob once it's down the hatch</p>`;
  }
  const nx = core.nextDose(M.now);
  const next = nx ? (dayWord(nx.d.due, M.now) === 'tomorrow' ? `at ${nx.d.time}` : `${dayWord(nx.d.due, M.now)} at ${nx.d.time}`) : '';
  let big, txt;
  const counted = M.doses.filter(d => d.st !== 'before').length;
  if (M.N && counted && M.taken.length === counted) { big = 'Machine empty.'; txt = `Every gumball gulped.${next ? ` Restocks ${next}.` : ''}`; }
  else if (M.N && !M.missed.length) { big = 'Machine empty.'; txt = `All done for today.${next ? ` Restocks ${next}.` : ''}`; }
  else if (M.N) { big = "That's today."; txt = `${plural(M.missed.length, 'dose')} missed. Took one late? Tap it on the receipt.`; }
  else { big = 'Day off.'; txt = 'Nothing to take today.'; }
  const nextLine = nx && !(M.N && !M.missed.length) ? `<p class="side__next">Next: ${E(nx.d.med.name)}, ${dayWord(nx.d.due, M.now)} at ${nx.d.time}</p>` : '';
  return `<p class="side__big">${big}</p><p class="side__txt">${txt}</p>${nextLine}`;
}

function rowHtml(d, M, i, intro) {
  const prev = T.lastStates.get(d.key);
  const stamp = !intro && d.st === 'taken' && prev && prev !== 'taken';
  const isTarget = M.target && M.target.key === d.key;
  const tag = {
    taken: `<span class="tag tag--gulped${stamp ? ' stamp' : ''}">GULPED</span>`,
    skipped: '<span class="tag tag--later">SKIPPED</span>',
    missed: '<span class="tag tag--missed">MISSED</span>',
    before: '<span class="tag tag--later">BEFORE START</span>',
    due: '<span class="tag tag--due">DUE</span>',
    snoozed: '<span class="tag tag--snoozed">SNOOZED</span>',
    upcoming: isTarget ? '<span class="tag tag--due">NEXT</span>' : '<span class="tag tag--later">LATER</span>'
  }[d.st];
  const word = { taken: 'taken', skipped: 'skipped', missed: 'missed', before: 'before you added it', due: 'due now', snoozed: 'snoozed', upcoming: 'later today' }[d.st];
  const act = d.st === 'taken' || d.st === 'skipped' ? 'Tap to undo' : 'Tap to mark taken';
  const sub = [d.med.dose, d.med.note].filter(Boolean).join(', ');
  const done = d.st === 'taken' || d.st === 'skipped';
  return `<button class="rrow${intro ? ' print' : ''}${done ? ' is-done' : ''}" data-act="row" data-key="${E(d.key)}" data-fid="row-${E(d.key)}"
    aria-label="${E(`${d.time} ${d.med.name}${sub ? ' ' + sub : ''}, ${word}. ${act}`)}"${intro ? ` style="animation-delay:${Math.min(i, 12) * 70}ms"` : ''}>
    <span class="gumball gumball--dot" style="--c:${d.st === 'taken' ? E(d.med.color) : '#FFFFFF'}" aria-hidden="true"></span>
    <span class="rrow__time">${d.time}</span>
    <span class="rrow__txt"><span class="rrow__name">${E(d.med.name)}</span>${sub ? `<span class="rrow__dose">${E(sub)}</span>` : ''}</span>${tag}</button>`;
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
  const extra = G && M.globe.length > G.pts.length ? `<span class="globe-more" aria-hidden="true">+${M.globe.length - G.pts.length} more</span>` : '';
  const knobLabel = !core.S.meds.length ? 'Machine is empty, add a medication first'
    : M.target ? `Twist: mark ${M.target.time} ${M.target.med.name} as taken` : 'Nothing due right now';
  const date = M.now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }).toUpperCase();
  const haul = M.taken;
  const receipt = M.N
    ? `<div class="receipt__head eyebrow"><span>RECEIPT - TAP TO MARK</span><span>${plural(M.N, 'ITEM')}</span></div>${M.doses.map((d, i) => rowHtml(d, M, i, intro)).join('')}`
    : core.S.meds.length
      ? `<div class="receipt__head eyebrow"><span>RECEIPT - 0 ITEMS</span></div><p class="receipt__empty">Nothing on the receipt today.</p><p class="muted" style="font-size:14px">Napping meds and days off stay quiet. Check <a href="#/meds">My meds</a> to change that.</p>`
      : `<div class="receipt__head eyebrow"><span>RECEIPT - 0 ITEMS</span></div><p class="receipt__empty">Your day prints here.</p><p class="muted" style="font-size:14px">Add a medication and every dose lines up by time, ready to tap.</p>`;
  return `<div class="app">
  <div class="today${intro ? ' enter' : ''}" data-scroll>
    <header class="hd"><div><p class="eyebrow">${E(date)}</p><h1 class="title">Today</h1></div>
      <button class="bell sq" data-act="bell" data-fid="bell" aria-label="Preview the alarm">${I.bell}</button></header>
    <section class="mrow" aria-label="Gumball machine">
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
    ${M.N ? `<section class="haul" aria-label="The haul: ${M.taken.length} of ${M.C} doses taken today">
      <div class="haul__count" aria-hidden="true"><span class="haul__n">${M.taken.length}/${M.C}</span><span class="haul__k">THE HAUL</span></div>
      <div class="haul__balls" aria-hidden="true">${haul.map((d, i) => {
        const land = intro ? true : !T.lastHaul.has(d.key) && T.landed !== d.key;
        return `<span class="hball gumball gumball--sm${land ? ' haul-land' : ''}" data-key="${E(d.key)}" data-time="${d.time}" style="--c:${E(d.med.color)}${intro ? `;animation-delay:${Math.min(i, 10) * 60}ms` : ''}"></span>`;
      }).join('')}${haul.length ? '' : '<span class="haul__empty">Twist the knob to start your haul.</span>'}</div>
    </section>` : ''}
    <div class="receipt" data-scroll>${receipt}
      <p class="receipt__foot">${I.lock}Receipt kept on this phone. No cloud, no account.</p>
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
    el.innerHTML = todayHtml(M, intro);
    const r = root();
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
    placePill(r, 'today', intro);
    // A14 confetti, once per day
    const today = core.ymd(M.now);
    const counted = M.doses.filter(d => d.st !== 'before').length;
    if (counted && M.taken.length === counted && ui.confetti !== today) {
      ui.confetti = today; saveUi();
      setTimeout(() => confetti(r.querySelector('.mrow')), intro ? 350 : 0);
      say(`All ${plural(counted, 'dose')} taken. Machine empty!`);
    }
  }

  async function take(key) {
    const r = root(); if (!r || T.busy) return;
    const d = M.doses.find(x => x.key === key); if (!d) return;
    const mach = r.querySelector('.machine'), ball = mach.querySelector('.gball' + sel(key)), haul = r.querySelector('.haul__balls');
    T.turns++;
    if (rm() || !ball || !haul) { T.shown = T.turns; say(`${d.med.name} ${d.time} taken.`); core.answer(key, 'taken'); return; }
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
    say(`${d.med.name} ${d.time} taken.`);
    core.answer(key, 'taken');
  }

  async function undo(key) {
    const r = root(); if (!r || T.busy) return;
    const d = M.doses.find(x => x.key === key); if (!d) return;
    const mach = r.querySelector('.machine'), hb = r.querySelector('.hball' + sel(key));
    T.turns--;
    const finish = () => { say(`${d.med.name} ${d.time} put back.`); T.restored = key; core.undo(key); };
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
    if (act === 'bell') { replay(t, 'ding'); core.testAlarm(); }
    else if (act === 'knob') {
      if (M.target) take(M.target.key);
      else { replay(root().querySelector('.machine'), 'jiggle'); replay(t, 'nope'); if (!core.S.meds.length) ctx.toast('Load a gumball first: tap Add.'); else if (M.missed.length) ctx.toast('Nothing due. Took a missed one late? Tap it on the receipt.'); }
    } else if (act === 'ball') take(t.dataset.key);
    else if (act === 'row') {
      const d = M.doses.find(x => x.key === t.dataset.key); if (!d) return;
      if (d.st === 'taken' || d.st === 'skipped') undo(d.key); else take(d.key);
    }
  }
  const onResize = () => layoutHaul(el.querySelector('.haul__balls'));
  addEventListener('resize', onResize);
  draw(!re);
  return {
    tick() {
      if (!alive || T.busy) return;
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
const FORM = { key: '', F: null, returnTo: '#/today', confirmDel: false };
const FORMS_OPTS = () => core.FORMS.map(f => [f, f]);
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
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const REMIND_HELP = { alarm: 'Full gumball drama: sound, buzz and a big screen.', notify: 'A polite tap on the shoulder, your usual notification sound.', silent: 'Just a quiet notification. No sound, no buzz.' };

function newForm(med) {
  if (med) return { ...JSON.parse(JSON.stringify(med)), endOn: !!med.end, sound: core.S.settings.sound };
  const used = new Set(core.S.meds.map(m => m.color));
  return { name: '', dose: '', note: '', form: 'Tablet', color: core.COLORS.find(c => !used.has(c)) || core.COLORS[0], mode: 'times', times: ['08:00'],
    every: { n: 8, unit: 'h' }, from: '08:00', until: '22:00', days: [0, 1, 2, 3, 4, 5, 6], end: '', endOn: false, remind: 'alarm', ringUntil: true, sound: core.S.settings.sound };
}
const intervalTimes = F => toMin(F.until) > toMin(F.from) ? core.timesOf({ mode: 'every', every: F.every, from: F.from, until: F.until }) : [];
function summaryText(F) {
  const sl = intervalTimes(F);
  if (!sl.length) return 'Until has to be later than From.';
  return `${plural(sl.length, 'gumball')} a day: ${sl.length > 6 ? sl.slice(0, 4).join(', ') + ' ... ' + sl[sl.length - 1] : sl.join(', ')}`;
}
const chipsHtml = (times, fresh) => times.map(t => `<button type="button" class="chip sq${t === fresh ? ' is-new' : ''}" data-act="rmtime" data-t="${t}" data-fid="time-${t}" aria-label="Remove ${t}">${t}${I.xRed}</button>`).join('');

function formPage(el, id, re) {
  const key = id ? 'edit:' + id : 'add';
  const med = id ? core.medById(id) : null;
  if (!re || FORM.key !== key) {
    FORM.key = key; FORM.confirmDel = false;
    FORM.returnTo = id ? (lastMain === 'today' ? '#/today' : '#/meds') : (lastMain === 'meds' ? '#/meds' : '#/today');
    FORM.F = newForm(med);
  }
  const F = FORM.F;
  if (id && !med) {
    el.innerHTML = `<div class="app sheet${re ? '' : ' enter'}"><header class="fhd"><a class="xbtn sq" href="#/meds" aria-label="Close">${I.x}</a><h1 class="title">Edit gumball</h1></header>
      <div class="pg fpg"><p class="sub" style="margin-top:12px">That medication isn't in the machine any more.</p><p style="margin-top:16px"><a class="btn btn--yellow" href="#/meds">Back to My meds</a></p></div></div>`;
    return;
  }
  const soundIds = Object.keys(core.SOUNDS);
  const perm = core.notifPermission();
  const today = core.ymd(new Date());
  el.innerHTML = `<div class="app sheet${re ? '' : ' enter'}">
  <header class="fhd"><a class="xbtn sq" href="${FORM.returnTo}" aria-label="Close without saving" data-fid="close">${I.x}</a><h1 class="title">${id ? 'Edit gumball' : 'New gumball'}</h1></header>
  <form class="pg fpg" id="medform" novalidate data-scroll>
    <div class="frow1"><span class="gumball pball" aria-hidden="true" style="--c:${E(F.color)}"></span>
      <div class="grow"><label class="label" for="f-name" style="margin-top:0">Name</label>
        <input id="f-name" class="input" name="name" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="e.g. Amoxicillin" value="${E(F.name)}" data-fid="f-name" aria-describedby="e-name">
        <p class="err" id="e-name" hidden>Give it a name so you know what to gulp.</p></div></div>
    <div class="two">
      <div><label class="label" for="f-dose">Dose</label><input id="f-dose" class="input" name="dose" maxlength="60" autocomplete="off" placeholder="500 mg" value="${E(F.dose)}" data-fid="f-dose"></div>
      <div><label class="label" for="f-note">Note</label><input id="f-note" class="input" name="note" maxlength="120" autocomplete="off" placeholder="With food" value="${E(F.note)}" data-fid="f-note"></div>
    </div>
    <span class="label" id="l-form">Form</span>
    ${segHtml('form', 'Form', FORMS_OPTS(), F.form)}
    <span class="label">Gumball colour</span>
    <div class="colours" role="group" aria-label="Gumball colour">${core.COLORS.map(c => `<button type="button" class="colour" data-act="colour" data-c="${c}" data-fid="col-${c}" aria-label="${COLOUR_NAMES[c] || c}" aria-pressed="${c === F.color}"><span class="gumball" style="--c:${c}"></span></button>`).join('')}</div>
    <span class="label">Reminders</span>
    ${segHtml('mode', 'Reminder mode', [['times', 'Set times'], ['every', 'Every X']], F.mode)}
    <div data-wrap="times"${F.mode === 'times' ? '' : ' hidden'}>
      <div class="chips" data-chips>${chipsHtml(F.times)}<span class="addtime"><button type="button" class="chip chip--add sq" data-act="addtime" data-fid="addtime">+ Add time</button><input type="time" class="addtime__in" tabindex="-1" aria-hidden="true" data-addtime></span></div>
      <div class="addrow" data-addrow hidden><label class="sr-only" for="f-addtime">New time</label><input id="f-addtime" type="time" class="input" value="12:00"><button type="button" class="btn btn--sm btn--yellow" data-act="addconfirm">Add</button></div>
      <p class="err" id="e-times" hidden>Add at least one time.</p>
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
    <span class="label">Repeat on</span>
    <div class="days" role="group" aria-label="Repeat days" data-days>${DAY_ORDER.map(d => `<button type="button" class="day sq" data-act="day" data-d="${d}" data-fid="day-${d}" aria-label="${DAY_FULL[d]}" aria-pressed="${F.days.includes(d)}">${DAY_FULL[d][0]}</button>`).join('')}</div>
    <p class="err" id="e-days" hidden>Pick at least one day.</p>
    <span class="label">Course ends</span>
    ${segHtml('ends', 'Course ends', [['ongoing', 'Ongoing'], ['date', 'On a date']], F.endOn ? 'date' : 'ongoing')}
    <div data-wrap="end"${F.endOn ? '' : ' hidden'}><label class="label" for="f-end">Last day</label><input id="f-end" class="input" type="date" min="${today}" value="${E(F.end)}" data-fid="f-end"><p class="err" id="e-end" hidden>Pick the last day.</p></div>
    <p class="help" data-endhelp>${F.endOn ? 'After the last day the alarms go quiet and it graduates.' : 'Keeps going until you pause or remove it.'}</p>
    <span class="label">How to remind</span>
    ${segHtml('remind', 'How to remind', [['alarm', 'Alarm'], ['notify', 'Notification'], ['silent', 'Silent']], F.remind)}
    <p class="help" data-remindhelp>${REMIND_HELP[F.remind]}</p>
    ${perm !== 'granted' ? `<p class="warn">Notifications are off, so Pillbell can only remind you while it's open. <a href="#/settings">Turn them on in Settings</a>.</p>` : ''}
    <div class="acard" data-wrap="alarm"${F.remind === 'alarm' ? '' : ' hidden'}>
      <div class="acard__row"><span class="acard__lbl">Sound<small>Shared by every alarm</small></span>
        <button type="button" class="chip sq" data-act="sound" data-fid="sound" aria-label="Alarm sound: ${E(core.SOUNDS[F.sound]?.name || '')}. Tap to change and hear it">${I.speaker}<span data-soundname>${E(core.SOUNDS[F.sound]?.name || soundIds[0])}</span></button></div>
      <div class="acard__row"><span class="acard__lbl">Ring until I respond<small>${F.ringUntil ? 'Keeps ringing for 5 minutes' : 'Gives up after 1 minute'}</small></span>
        <button type="button" class="switch" role="switch" data-act="ring" data-fid="ring" aria-checked="${F.ringUntil}" aria-label="Ring until I respond"><span></span></button></div>
    </div>
    ${id ? `<div class="delzone" data-del>${delHtml(F)}</div>` : ''}
  </form>
  <footer class="ffoot"><button type="submit" form="medform" class="btn btn--primary btn--block sq" data-save data-fid="save">${id ? 'Save changes' : 'Load it in'}</button></footer>
</div>`;
  const r = el.querySelector('.app'), form = r.querySelector('form');
  let session = null;   // the chip added by the current time-picker session

  const $ = s => r.querySelector(s);
  const show = (s, on) => { const n = $(s); if (n) n.hidden = !on; };
  const refreshEvery = () => {
    $('[data-ev]').textContent = F.every.n;
    const u = $('[data-unit]'); u.textContent = F.every.unit === 'h' ? (F.every.n === 1 ? 'hour' : 'hours') : 'min';
    u.setAttribute('aria-label', `Switch unit, now ${F.every.unit === 'h' ? 'hours' : 'minutes'}`);
    const bad = F.mode === 'every' && !intervalTimes(F).length, sum = $('[data-summary]');
    sum.textContent = summaryText(F); sum.classList.toggle('is-bad', bad);
    const save = $('[data-save]'); save.disabled = bad;
  };
  const renderChips = fresh => {
    const box = $('[data-chips]'), add = box.querySelector('.addtime');
    box.querySelectorAll('.chip[data-act="rmtime"]').forEach(c => c.remove());
    add.insertAdjacentHTML('beforebegin', chipsHtml(F.times, fresh));
  };
  const addTime = t => {
    if (!/^\d\d:\d\d$/.test(t)) return;
    if (session === t) return;
    if (session) F.times = F.times.filter(x => x !== session);
    if (F.times.includes(t)) { session = null; renderChips(); ctx.toast(`${t} is already on the list`); return; }
    F.times = [...F.times, t].sort(); session = t;
    renderChips(t); show('#e-times', false);
  };
  refreshEvery();

  r.addEventListener('click', e => {
    const segB = e.target.closest('[data-seg] button');
    if (segB) {
      const seg = segB.closest('[data-seg]'), v = segB.dataset.v, name = seg.dataset.seg;
      setSeg(seg, v);
      if (name === 'form') F.form = v;
      if (name === 'mode') { F.mode = v; show('[data-wrap="times"]', v === 'times'); show('[data-wrap="every"]', v === 'every'); refreshEvery(); }
      if (name === 'ends') {
        F.endOn = v === 'date'; show('[data-wrap="end"]', F.endOn);
        $('[data-endhelp]').textContent = F.endOn ? 'After the last day the alarms go quiet and it graduates.' : 'Keeps going until you pause or remove it.';
      }
      if (name === 'remind') { F.remind = v; $('[data-remindhelp]').textContent = REMIND_HELP[v]; show('[data-wrap="alarm"]', v === 'alarm'); }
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
      const done = () => { F.times = F.times.filter(x => x !== v); renderChips(); $('[data-act="addtime"]')?.focus({ preventScroll: true }); };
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
      const [lo, hi, st] = F.every.unit === 'h' ? [1, 12, 1] : [15, 120, 15];
      const n = F.every.n + (act === 'inc' ? st : -st);
      F.every.n = Math.min(hi, Math.max(lo, F.every.unit === 'm' ? Math.round(n / 15) * 15 || 15 : n));
      refreshEvery();
    } else if (act === 'unit') {
      F.every = F.every.unit === 'h' ? { n: 30, unit: 'm' } : { n: 2, unit: 'h' }; refreshEvery();
    } else if (act === 'day') {
      const d = Number(t.dataset.d);
      F.days = F.days.includes(d) ? F.days.filter(x => x !== d) : [...F.days, d].sort();
      t.setAttribute('aria-pressed', String(F.days.includes(d)));
      if (F.days.length) show('#e-days', false);
    } else if (act === 'sound') {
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
      core.removeMed(id); ctx.toast(`${name} is out of the machine.`); ctx.go('#/meds');
    }
  });
  r.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'f-name') { F.name = t.value; if (t.value.trim()) { t.classList.remove('is-bad'); show('#e-name', false); } }
    else if (t.id === 'f-dose') F.dose = t.value;
    else if (t.id === 'f-note') F.note = t.value;
    else if (t.id === 'f-from') { F.from = t.value; refreshEvery(); }
    else if (t.id === 'f-until') { F.until = t.value; refreshEvery(); }
    else if (t.id === 'f-end') { F.end = t.value; t.classList.remove('is-bad'); show('#e-end', false); }
  });
  $('[data-addtime]').addEventListener('change', e => addTime(e.target.value));
  $('#f-addtime').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-act="addconfirm"]').click(); } });

  form.addEventListener('submit', e => {
    e.preventDefault();
    const bad = [];
    const mark = (inputSel, errSel, on) => { if (inputSel) $(inputSel)?.classList.toggle('is-bad', on); show(errSel, on); if (on) bad.push(inputSel || errSel); };
    mark('#f-name', '#e-name', !F.name.trim());
    if (F.mode === 'times') mark(null, '#e-times', !F.times.length); else if (!intervalTimes(F).length) bad.push('[data-summary]');
    mark(null, '#e-days', !F.days.length);
    mark('#f-end', '#e-end', F.endOn && !/^\d{4}-\d\d-\d\d$/.test(F.end));
    if (bad.length) {
      replay($('[data-save]'), 'nope');
      const first = $(bad[0]); first?.scrollIntoView({ block: 'center', behavior: rm() ? 'auto' : 'smooth' });
      if (first?.matches('input')) first.focus({ preventScroll: true });
      ctx.toast('A couple of things are missing.');
      return;
    }
    const data = {
      name: F.name.trim(), dose: F.dose.trim(), note: F.note.trim(), form: F.form, color: F.color, mode: F.mode,
      times: [...F.times], every: { n: F.every.n, unit: F.every.unit }, from: F.from, until: F.until, days: [...F.days],
      end: F.endOn ? F.end : '', remind: F.remind, ringUntil: F.ringUntil
    };
    if (!core.ringing.length) core.stopSound();
    if (F.sound !== core.S.settings.sound && core.SOUNDS[F.sound]) core.setSetting('sound', F.sound);
    core.upsertMed(data, id || undefined);
    FORM.key = '';
    ctx.toast(id ? 'Changes saved.' : `${data.name} is loaded in.`);
    ctx.go(FORM.returnTo);
  });
  return { destroy() { if (!core.ringing.length) core.stopSound(); } };
}
function delHtml(F) {
  if (!FORM.confirmDel) return `<button type="button" class="btn btn--danger-outline btn--block sq" style="font:700 16px var(--font-body);min-height:50px" data-act="askdel" data-fid="askdel">Delete this medication</button>`;
  return `<div class="confirm" role="alert"><p>Delete ${E(F.name || 'this medication')} and all its alarms? Its past doses leave Stats too.</p>
    <div class="btn-row"><button type="button" class="btn btn--sm btn--ghost sq" data-act="keep" data-fid="keep">Keep it</button><button type="button" class="btn btn--sm btn--danger sq" data-act="dodel" data-fid="dodel">Delete</button></div></div>`;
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
      [m.dose, m.form].filter(Boolean).join(' - '),
      core.scheduleText(m) + (m.days.length === 7 ? '' : ` - ${core.daysText(m.days)}`),
      m.note,
      m.end ? `Last day ${fmtDate(m.end)}` : 'Ongoing'
    ].filter(Boolean);
    return `<article class="card mcard${re ? '' : ' rise'}" data-med="${E(m.id)}"${re ? '' : ` style="animation-delay:${Math.min(i, 10) * 60}ms"`}>
      <div class="mcard__top"><span class="gumball mball${m.paused ? ' gumball--napping' : ''}" aria-hidden="true" style="--c:${E(m.color)}">${m.paused ? 'zz' : ''}</span>
        <div class="mcard__body"><div class="mcard__name"><h2>${E(m.name)}</h2><span class="tag ${m.paused ? 'tag--later' : 'tag--ok'}">${m.paused ? 'NAPPING' : 'ACTIVE'}</span></div>
        ${lines.map(l => `<p class="mcard__line">${E(l)}</p>`).join('')}</div></div>
      ${conf ? `<div class="confirm" role="alert"><p>Say goodbye to ${E(m.name)}? Its alarms leave with it, and its past doses leave Stats.</p>
          <div class="btn-row"><button class="ac sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">Keep it</button><button class="ac sq" style="background:var(--red-deep);color:#fff" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">Remove</button></div></div>`
        : `<div class="mcard__acts"><a class="ac sq" href="#/edit/${encodeURIComponent(m.id)}" aria-label="Edit ${E(m.name)}" data-fid="edit-${E(m.id)}">Edit</a>
          <button class="ac sq" data-act="nap" data-id="${E(m.id)}" data-fid="nap-${E(m.id)}" aria-label="${m.paused ? 'Resume' : 'Pause'} ${E(m.name)}">${m.paused ? 'Wake up' : 'Nap'}</button><span class="sp"></span>
          <button class="ac ac--danger sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="Remove ${E(m.name)}">Remove</button></div>`}
    </article>`;
  };
  const gradCard = m => `<div class="grad" data-med="${E(m.id)}"><div class="grad__row">
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="22" r="15" fill="${E(m.color)}" stroke="#1D2340" stroke-width="3"/><path d="M6 12l14-7 14 7-14 7z" fill="#1D2340"/><path d="M30 13v8" stroke="#1D2340" stroke-width="2.5" stroke-linecap="round"/></svg>
      <div style="flex:1;min-width:0"><div class="grad__name">${E(m.name)}</div><div class="mcard__line">Finished ${fmtDate(m.end)}</div></div>
      ${MEDS.confirm === m.id ? '' : `<button class="iconbtn sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="Clear ${E(m.name)} from graduated">${I.trash}</button>`}</div>
      ${MEDS.confirm === m.id ? `<div class="confirm" role="alert"><p>Clear ${E(m.name)}? Its past doses leave Stats too.</p><div class="btn-row"><button class="ac sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">Keep it</button><button class="ac sq" style="background:var(--red-deep);color:#fff" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">Clear</button></div></div>` : ''}</div>`;
  el.innerHTML = `<div class="app">
    <div class="pg${re ? '' : ' enter'}" data-scroll>
      <header class="mhd"><h1 class="title">My meds</h1><p class="eyebrow" style="margin-top:2px">${act.length - nap} IN THE MACHINE - ${nap} NAPPING</p></header>
      ${act.length ? act.map(card).join('') : `<div class="card emptycard${re ? '' : ' rise'}"><h2>No flavours yet.</h2><p>Every medication gets its own gumball colour. Add one and it shows up here.</p></div>`}
      <a class="addcard sq" href="#/add">${I.plus}Add a flavour</a>
      ${grad.length ? `<h2 class="eyebrow" style="margin-top:26px">GRADUATED</h2>${grad.map(gradCard).join('')}<p class="small" style="margin-top:8px">Finished courses graduate here. They still count in Stats until you clear them.</p>` : ''}
    </div>${nav('meds')}</div>`;
  const r = el.querySelector('.app');
  placePill(r, 'meds', !re);
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, m = core.medById(id); if (!m) return;
    const redraw = focusSel => { ctx.go('#/meds'); if (focusSel) el.querySelector(focusSel)?.focus(); };
    if (t.dataset.act === 'nap') {
      core.setPaused(id, !m.paused);
      ctx.toast(m.paused ? `${m.name} is napping. No alarms until you wake it.` : `${m.name} is back in the machine.`);
    } else if (t.dataset.act === 'ask') { MEDS.confirm = id; redraw(`[data-fid="keep-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'keep') { MEDS.confirm = null; redraw(`[data-fid="ask-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'remove') {
      MEDS.confirm = null;
      const cardEl = t.closest('[data-med]');
      const done = () => { core.removeMed(id); ctx.toast(`${m.name} is out of the machine.`); };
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
        return { label: r.date.toLocaleDateString('en-GB', { weekday: 'narrow' }), full: r.date.toLocaleDateString('en-GB', { weekday: 'long' }), taken: r.taken, total: r.total, sched, isToday };
      });
    } else {
      bars = [0, 1, 2, 3].map(w => {
        const rows = R.rows.slice(w * 7, w * 7 + 7), isToday = w === 3;
        const taken = rows.reduce((a, r) => a + r.taken, 0), total = rows.reduce((a, r) => a + r.total, 0);
        const label = rows[0].date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
        return { label, full: `Week of ${label}`, taken, total, sched: total + (isToday ? todayAll - rows[6].total : 0), isToday };
      });
    }
    const rate = R.rate === null ? null : Math.round(R.rate * 100);
    const st = core.streak(now), best = bestStreak(now);
    const per = core.perMed(STATS.days, now);
    const i = wk ? 0 : 1;
    el.innerHTML = `<div class="app"><div class="pg${anim === 'intro' ? ' enter' : ''}" data-scroll>
      <h1 class="title" style="margin:0 2px">Stats</h1>
      <div class="seg" role="group" aria-label="Period" data-seg="period" style="--n:2;--i:${fromI ?? i};margin-top:12px"><span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" data-v="7" data-fid="p7" aria-pressed="${wk}">Last 7 days</button><button type="button" data-v="28" data-fid="p28" aria-pressed="${!wk}">Last 4 weeks</button></div>
      <div class="stat-cards">
        <div class="card card--yellow${anim ? ' rise' : ''}"><p class="eyebrow" style="color:var(--ink)">GULP RATE</p>
          <p class="bignum${anim ? ' numpop' : ''}" data-rate>${rate === null ? '--' : (anim && !rm() ? '0%' : rate + '%')}</p>
          <p class="cap">${R.total ? `${R.taken} of ${R.total} due doses gulped` : 'No doses due yet.'}</p></div>
        <div class="card card--navy${anim ? ' rise' : ''}" style="animation-delay:60ms"><p class="eyebrow" style="color:var(--ink-on-dark)">STREAK</p>
          <p class="streak"><span class="bignum${anim ? ' numpop' : ''}">${st}</span><span style="font-weight:700;font-size:15px">${st === 1 ? 'day' : 'days'}</span></p>
          <p class="cap" style="color:var(--ink-on-dark);font-weight:500">Best so far: ${best}</p></div>
      </div>
      <section class="card chart${anim ? ' rise grow-in' : ''}" style="animation-delay:120ms" aria-label="${wk ? 'Daily' : 'Weekly'} doses chart">
        <div class="chart__hd"><h2>${wk ? 'Gumballs per day' : 'Gumballs per week'}</h2><span class="small">taken of due</span></div>
        <div class="bars${wk ? '' : ' bars--4'}">${bars.map((b, j) => {
          const future = b.isToday && b.total === 0 && b.sched > 0, none = !b.sched;
          const v = b.total ? b.taken / b.total : 0, full = b.total && b.taken === b.total;
          const tip = `${b.full}: ${none ? 'no doses' : future ? 'still to come' : `${b.taken} of ${b.total} taken${b.isToday ? ', today so far' : ''}`}`;
          return `<div class="bar" role="img" aria-label="${E(tip)}"><div class="track${future ? ' track--future' : ''}${none ? ' track--none' : ''}">${v > 0 ? `<div class="fill ${full ? 'fill--full' : 'fill--part'}" style="--v:${v};animation-delay:${j * 70}ms"></div>` : ''}</div>
            <span class="bar__lbl${b.isToday ? ' is-today' : ''}" aria-hidden="true">${E(b.label)}</span><span class="bar__frac" aria-hidden="true">${none || future ? '-' : `${b.taken}/${b.total}`}</span></div>`;
        }).join('')}</div>
        <div class="legend"><span><i style="background:var(--red)"></i>All gulped</span><span><i style="background:var(--g-tangerine)"></i>Some missed</span><span><i style="border-style:dashed;border-color:var(--future)"></i>Still to come</span></div>
      </section>
      <section class="card flav${anim ? ' rise grow-in' : ''}" style="animation-delay:180ms"><h2>By flavour</h2>
        ${per.length ? per.map((p, j) => { const v = p.total ? p.taken / p.total : 0; return `<div class="frow" role="img" aria-label="${E(`${p.med.name}: ${p.taken} of ${p.total} taken`)}">
          <div class="frow__top" aria-hidden="true"><span class="gumball dot" style="--c:${E(p.med.color)}"></span><span class="frow__name">${E(p.med.name)}</span><span class="frow__frac">${p.taken}/${p.total}</span></div>
          <div class="htrack" aria-hidden="true">${v > 0 ? `<div class="hfill${v < 1 ? ' hfill--part' : ''}" style="--v:${v};background:${E(p.med.color)};animation-delay:${300 + j * 80}ms"></div>` : ''}</div></div>`; }).join('')
          : '<p class="help" style="padding-bottom:10px">Nothing counted yet. Doses show up here once they are due.</p>'}
      </section>
      <p class="fine">Counted on this phone only. Nobody else sees your score.</p>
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
const SET = { howOpen: false, confirm: null, file: null, snoozeFrom: null };
function setupState() {
  const perm = core.notifPermission();
  return { perm, notif: perm === 'granted', installed: ctx.standalone() || !!ui.installed, tested: !!ui.tested };
}
function setupHtml() {
  const s = setupState(), n = [s.notif, s.installed, s.tested].filter(Boolean).length;
  let notifBody;
  if (s.perm === 'granted') notifBody = `<p>Done. Your phone and browser still have the final say, so keep Pillbell's notifications allowed.</p>`;
  else if (s.perm === 'default') notifBody = `<p>Your phone and browser have the final say. If they block notifications, Pillbell can only ring while it's open.</p><button class="btn btn--sm btn--yellow sq" style="margin-top:8px" data-act="notif" data-fid="notif">Allow notifications</button>`;
  else if (s.perm === 'denied') notifBody = `<p>Blocked for now, so Pillbell can only ring while it's open. To undo it, open this site's settings in your browser (the icon next to the address bar, or your phone's Settings, then Notifications) and allow notifications.</p>`;
  else notifBody = ctx.isIOS && !ctx.standalone()
    ? `<p>On iPhone, notifications only work once Pillbell is on your home screen. Do step 2 first, then open Pillbell from its icon.</p>`
    : `<p>This browser can't show notifications, so Pillbell can only ring while it's open.</p>`;
  let installBody;
  if (ctx.standalone()) installBody = `<p>Pillbell is on your home screen. Nice.</p>`;
  else {
    const steps = ctx.isIOS
      ? `<li>In Safari, tap the Share button.</li><li>Choose "Add to Home Screen", then Add.</li><li>Open Pillbell from the new icon.</li>`
      : `<li><b>iPhone, Safari:</b> tap Share, then "Add to Home Screen".</li><li><b>Android, Chrome:</b> tap the menu, then "Install app".</li><li>Open Pillbell from the new icon.</li>`;
    installBody = `<p>Works best installed: alarms are more reliable, and on iPhone it's the only way to get notifications.</p>
      <div class="btn-row">${ctx.canInstall() ? `<button class="btn btn--sm btn--yellow sq" data-act="install" data-fid="install">Install Pillbell</button>` : ''}
      <button class="btn btn--sm btn--ghost sq" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}">${SET.howOpen ? 'Hide the steps' : s.installed ? 'Show the steps again' : 'Show me how'}</button></div>
      ${SET.howOpen ? `<ol class="steps">${steps}</ol>${s.installed ? '' : `<button class="btn btn--sm btn--yellow sq" style="margin-top:8px" data-act="didit" data-fid="didit">I've done it</button>`}` : ''}`;
  }
  return `<div class="sethd"><h2 class="eyebrow">GETTING SET UP</h2><span style="font-size:13px;font-weight:700">${n} of 3</span>
      <span class="dots" aria-hidden="true">${[s.notif, s.installed, s.tested].map(d => `<span class="sdot${d ? ' on' : ''}"></span>`).join('')}</span></div>
    <div class="card scard">
      <div class="srow"><span class="ic">${I.bell}</span><div class="srow__body"><h3>Allow reminders${s.notif ? '<span class="tag tag--ok stamp">ON</span>' : ''}</h3>${notifBody}</div></div>
      <div class="srow"><span class="ic">${I.phone}</span><div class="srow__body"><h3>Put Pillbell on your home screen${s.installed ? '<span class="tag tag--ok stamp">DONE</span>' : ''}</h3>${installBody}</div></div>
      <div class="srow"><span class="ic" data-bellic>${I.bellRing}</span><div class="srow__body"><h3>Test the ding${s.tested ? '<span class="tag tag--ok stamp">HEARD IT</span>' : ''}</h3>
        <p>Turn the volume up and check you'd actually hear it.</p>
        <div class="btn-row"><button class="btn btn--sm btn--yellow sq" data-act="ding" data-fid="ding">Ding me now</button><button class="btn btn--sm btn--ghost sq" data-act="fullalarm" data-fid="fullalarm">See the full alarm</button></div></div></div>
    </div>`;
}
async function setupAction(act, t, redraw) {
  if (act === 'notif') {
    const p = await core.askNotify();
    if (p === 'granted') { core.scheduleAhead(); ctx.toast('Reminders are on.'); }
    else if (p === 'denied') ctx.toast('Notifications are blocked. Pillbell rings while it is open.');
    redraw();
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
  if (!re) { SET.confirm = null; SET.file = null; }
  function draw(intro, focusFid) {
    if (!alive) return;
    const S = core.S.settings, theme = ctx.THEMES.find(t => t.id === S.theme) || ctx.THEMES[0];
    const conf = SET.confirm;
    el.innerHTML = `<div class="app"><div class="pg${intro ? ' enter' : ''}" data-scroll>
      <h1 class="title" style="margin:0 2px">Settings</h1>
      ${setupHtml()}
      <h2 class="eyebrow sec">ALARM</h2>
      <div class="card scard">
        <div class="srow"><span class="ic">${I.bellRing}</span><div class="srow__body"><h3>Alarm sound</h3><p>Tap one to hear it.</p>
          <div class="sounds" role="group" aria-label="Alarm sound">${Object.entries(core.SOUNDS).map(([id, s]) => `<button class="chip sq" data-act="sound" data-v="${id}" data-fid="snd-${id}" aria-pressed="${S.sound === id}">${I.speaker}${E(s.name)}</button>`).join('')}</div></div></div>
        <div class="srow"><span class="ic">${I.snooze}</span><div class="srow__body"><h3>Snooze length</h3><p>How long "more minutes" waits before ringing again.</p>
          ${segHtml('snooze', 'Snooze length', [5, 10, 15, 30].map(n => [String(n), `${n} min`]), String(SET.snoozeFrom ?? S.snooze))}</div></div>
      </div>
      <h2 class="eyebrow sec">BACKUP ALARM</h2>
      <div class="card scard"><div class="srow"><span class="ic">${I.cal}</span><div class="srow__body"><h3>Add all doses to your calendar</h3>
        <p>Downloads a .ics file for your calendar app. If the phone ever silences Pillbell, your calendar still rings.</p>
        <button class="btn btn--sm btn--yellow sq" style="margin-top:8px" data-act="ics" data-fid="ics">Get the calendar file</button></div></div></div>
      <h2 class="eyebrow sec">YOUR DATA</h2>
      <div class="card scard">
        <div class="srow"><span class="ic">${I.down}</span><div class="srow__body"><h3>Save a backup file</h3><p>Keep it somewhere safe, or move it to a new phone.</p>
          <button class="btn btn--sm btn--ghost sq" style="margin-top:8px" data-act="export" data-fid="export">Save backup</button></div></div>
        <div class="srow"><span class="ic">${I.up}</span><div class="srow__body"><h3>Restore a backup file</h3><p>Replaces the meds and history on this phone.</p>
          ${conf === 'import' && SET.file ? `<div class="confirm" role="alert"><p>Replace ${plural(core.S.meds.length, 'medication')} and all history on this phone with "${E(SET.file.name)}"? This can't be undone.</p>
            <div class="btn-row"><button class="btn btn--sm btn--ghost sq" data-act="cancel" data-fid="keepmine">Keep mine</button><button class="btn btn--sm btn--danger sq" data-act="doimport" data-fid="doimport">Replace</button></div></div>`
            : `<button class="btn btn--sm btn--ghost sq" style="margin-top:8px" data-act="import" data-fid="import">Restore backup</button>`}
          <input type="file" accept="application/json,.json" data-file hidden></div></div>
        <div class="srow"><span class="ic">${I.trash}</span><div class="srow__body"><h3>Erase everything</h3><p>Removes every medication, the history and these settings from this phone.</p>
          ${conf === 'wipe' ? `<div class="confirm" role="alert"><p>Erase everything Pillbell knows? This can't be undone. Save a backup first if you might want it back.</p>
            <div class="btn-row"><button class="btn btn--sm btn--ghost sq" data-act="cancel" data-fid="keepall">Keep it all</button><button class="btn btn--sm btn--danger sq" data-act="dowipe" data-fid="dowipe">Erase</button></div></div>`
            : `<button class="btn btn--sm btn--danger-outline sq" style="margin-top:8px" data-act="wipe" data-fid="wipe">Erase everything</button>`}</div></div>
      </div>
      <h2 class="eyebrow sec">LOOK</h2>
      <div class="card scard"><a class="linkrow" href="#/themes" data-fid="themes">${I.balls}<div class="srow__body"><h3>Theme</h3><p>${E(theme.name)}. Pick the look you like.</p></div><span class="tag tag--navy">IN USE</span>${I.chev}</a></div>
      <div class="privacy">${I.lock}<div><b>Everything stays on this phone.</b><span>No account, no cloud, no tracking.</span></div></div>
      <p class="fine">Pillbell is a reminder, not medical advice. Follow your prescriber's instructions.</p>
    </div>${nav('settings')}</div>`;
    const r = el.querySelector('.app');
    placePill(r, 'settings', intro);
    if (SET.snoozeFrom !== null) { SET.snoozeFrom = null; const sg = r.querySelector('[data-seg="snooze"]'); nextFrame(() => setSeg(sg, String(core.S.settings.snooze))); }
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.querySelector('[data-file]').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      SET.file = f; SET.confirm = 'import'; draw(false, 'keepmine');
    });
    r.addEventListener('click', async e => {
      const segB = e.target.closest('[data-seg] button');
      if (segB) { if (Number(segB.dataset.v) === S.snooze) return; SET.snoozeFrom = String(S.snooze); setSeg(segB.closest('[data-seg]'), segB.dataset.v); core.setSetting('snooze', Number(segB.dataset.v)); return; }
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, t, f => draw(false, f))) return;
      if (act === 'sound') { core.setSetting('sound', t.dataset.v); if (!core.ringing.length) core.startSound(3, t.dataset.v); }
      else if (act === 'ics') { if (core.exportIcs()) ctx.toast('Calendar file saved. Open it to add the doses.'); else ctx.toast('Nothing to add yet. Load a medication first.'); }
      else if (act === 'export') { core.exportBackup(); ctx.toast('Backup saved to your downloads.'); }
      else if (act === 'import') { const f = r.querySelector('[data-file]'); f.value = ''; f.click(); }
      else if (act === 'cancel') { const was = SET.confirm; SET.confirm = null; SET.file = null; draw(false, was === 'wipe' ? 'wipe' : 'import'); }
      else if (act === 'doimport') {
        const f = SET.file; SET.confirm = null; SET.file = null;
        try {
          await core.importBackup(f);
          core.setSetting('onboarded', true);
          ctx.toast(`Backup restored: ${plural(core.S.meds.length, 'medication')}.`);
          if (core.S.settings.theme !== 'gumball') ctx.setTheme(core.S.settings.theme);
        } catch (err) { ctx.toast("That file isn't a Pillbell backup."); draw(false, 'import'); }
      } else if (act === 'wipe') { SET.confirm = 'wipe'; draw(false, 'keepall'); }
      else if (act === 'dowipe') { SET.confirm = null; ui = {}; saveUi(); core.wipe(); ctx.toast('Everything erased. Fresh machine.'); ctx.go('#/welcome'); }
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
      <h1 class="title" style="margin:0 2px">Quick setup</h1>
      <p class="sub">Three quick taps and the machine is ready to dispense.</p>
      ${setupHtml()}
      <div class="privacy">${I.lock}<div><b>Everything stays on this phone.</b><span>No account, no cloud, no tracking.</span></div></div>
      <p class="fine">Pillbell is a reminder, not medical advice.</p>
    </div>
    <footer class="wfoot"><button class="btn btn--primary btn--block sq" data-act="first" data-fid="first">Load your first gumball</button>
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
  return { destroy() { alive = false; } };
});

// =====================================================================
// THEMES (picked from Settings)
// =====================================================================
const pageThemes = page('themes', (el, arg, re) => {
  const cur = core.S.settings.theme;
  el.innerHTML = `<div class="app"><div class="pg${re ? '' : ' enter'}" data-scroll>
    <div class="backhd"><a class="xbtn sq" href="#/settings" aria-label="Back to Settings" data-fid="back">${I.back}</a><h1 class="title">Themes</h1></div>
    <p class="sub" style="margin-top:10px">Same pills, same alarms, a different look. Your data stays as it is.</p>
    ${ctx.THEMES.map((t, i) => {
      const sw = t.swatch || [], on = t.id === cur || (!ctx.THEMES.some(x => x.id === cur && x.ready) && i === 0);
      return `<article class="card tcard${t.ready ? '' : ' is-soon'}${re ? '' : ' rise'}" style="animation-delay:${i * 60}ms"${on ? ' aria-current="true"' : ''}>
        <div class="tprev" aria-hidden="true" style="background:${E(sw[0] || '#fff')}"><i class="t1" style="background:${E(sw[1] || '#1D2340')}"></i><i class="t2" style="background:${E(sw[2] || '#E63B2E')}"></i>
          <i class="t3" style="background:${E(sw[3] || '#F2B84B')}"></i><i class="t4" style="background:${E(sw[4] || '#7CCBFF')}"></i><i class="t5" style="background:${E(sw[1] || '#1D2340')}"></i></div>
        <div class="tcard__body"><h2>${E(t.name)}</h2><p>${E(t.tagline || '')}</p>
          ${on ? '<span class="tag tag--navy">IN USE</span>' : t.ready
            ? `<button class="btn btn--sm btn--yellow sq" data-act="wear" data-id="${E(t.id)}" data-fid="wear-${E(t.id)}">Wear this one</button>`
            : `<button class="btn btn--sm btn--ghost" disabled aria-disabled="true">Coming soon</button>`}</div>
      </article>`;
    }).join('')}
  </div>${nav('settings')}</div>`;
  const r = el.querySelector('.app');
  placePill(r, 'settings', !re);
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act="wear"]'); if (!t) return;
    ctx.setTheme(t.dataset.id);
    ctx.toast('New look on.');
  });
});

// =====================================================================
// G03 ALARM (inside #ring)
// =====================================================================
let ringObs = null;
function clearResult() { document.querySelectorAll('.al-result').forEach(n => n.remove()); }
function showResult(title, text) {
  clearResult();
  const r = document.createElement('div');
  r.className = 'al-result'; r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-label', title);
  r.innerHTML = `<div class="al-result__in"><p class="al-result__t" role="status">${E(title)}</p><p class="al-result__x">${E(text)}</p>
    <button class="btn btn--cream sq" data-back>Back to today</button></div>`;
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
  const list = (items || []).filter(Boolean);
  if (!list.length) return;
  const n = list.length, test = list.every(i => i.test), first = list[0];
  const snoozeMin = core.S.settings.snooze;
  const colours = list.map(i => i.med.color).concat(['#7CCBFF', '#FFD84A', '#FF9EC4']);
  const shown = list.slice(0, 3);
  setMeta(META_ALARM);
  el.innerHTML = `<div class="al ring">
    <p class="al__eyebrow">PSST... IT'S PILL O'CLOCK</p>
    <p class="al__time">${E(first.time)}</p>
    <div class="al__art" aria-hidden="true"><div class="al__artin">
      <svg class="al__wave" width="240" height="160" viewBox="0 0 240 160" style="left:0;top:0" fill="none" stroke="#FFD84A" stroke-width="5" stroke-linecap="round"><path d="M22 50a70 70 0 0 0 0 60M218 50a70 70 0 0 1 0 60"/></svg>
      <svg class="al__wave al__wave2" width="240" height="160" viewBox="0 0 240 160" style="left:0;top:0" fill="none" stroke="#FFD84A" stroke-width="5" stroke-linecap="round"><path d="M6 36a92 92 0 0 0 0 88M234 36a92 92 0 0 1 0 88"/></svg>
      <svg class="al__mc" width="200" height="214" viewBox="0 0 200 214" style="left:20px;top:0">
        <rect x="90" y="2" width="20" height="10" rx="3" fill="#F2B84B" stroke="#1D2340" stroke-width="3"/>
        <circle cx="100" cy="78" r="66" fill="#E9F6FF" stroke="#1D2340" stroke-width="4"/>
        <path d="M62 42a48 48 0 0 1 28-18" stroke="#fff" stroke-width="8" fill="none" stroke-linecap="round"/>
        <circle cx="78" cy="112" r="19" fill="${E(colours[1])}" stroke="#1D2340" stroke-width="3"/><circle cx="120" cy="110" r="19" fill="${E(colours[2])}" stroke="#1D2340" stroke-width="3"/><circle cx="100" cy="76" r="19" fill="${E(colours[3])}" stroke="#1D2340" stroke-width="3"/>
        <path d="M44 146h112l-10 64H54z" fill="#FFF5E8" stroke="#1D2340" stroke-width="4" stroke-linejoin="round"/>
        <rect x="38" y="140" width="124" height="14" rx="6" fill="#F2B84B" stroke="#1D2340" stroke-width="4"/>
        <circle cx="100" cy="178" r="14" fill="#F2B84B" stroke="#1D2340" stroke-width="3.5"/><rect x="96" y="166" width="8" height="24" rx="4" fill="#1D2340"/>
      </svg>
      <span class="al__drop" style="--c:${E(first.med.color)}"></span>
      <div class="al__floor"></div>
    </div></div>
    <div class="al__cards${n > 1 ? ' multi' : ''}">${shown.map((it, i) => {
      const sub = [it.med.dose, it.med.note].filter(Boolean).join(' - ');
      const H = i === 0 && n === 1 ? 'h1' : 'h2';
      return `<div class="al__card"><span class="gumball" aria-hidden="true" style="--c:${E(it.med.color)}"></span><div style="min-width:0">
        <${H}>${E(it.med.name)}</${H}>${sub || n > 1 ? `<p>${E([sub, n > 1 ? it.time : ''].filter(Boolean).join(' - '))}</p>` : ''}</div></div>`;
    }).join('')}${n > 3 ? `<p class="al__more">+${n - 3} more</p>` : ''}</div>
    <div class="al__sp"></div>
    <div class="al__acts">
      <button class="al__gulp sq" data-act="gulp">${n > 1 ? `Gulped all ${n}` : 'Gulped it'}</button>
      <div class="al__row"><button class="sq" data-act="snooze">${snoozeMin} more minutes</button><button class="sq" data-act="skip">${n > 1 ? 'Skip these' : 'Skip this one'}</button></div>
    </div>
  </div>`;
  el.setAttribute('aria-label', test ? 'Test ding' : `Pill o'clock: ${list.map(i => i.med.name).join(', ')}`);
  ringObs?.disconnect();
  ringObs = new MutationObserver(() => { if (el.hidden) { ringObs.disconnect(); ringObs = null; if (!document.querySelector('.al-result')) setMeta(META); } });
  ringObs.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  const box = el.querySelector('.al');
  box.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    box.classList.remove('ring');
    const what = n > 1 ? plural(n, 'dose') : `${first.med.name} ${first.time}`;
    if (t.dataset.act === 'gulp') {
      const keys = list.map(i => i.key);
      keys.forEach(k => core.answer(k, 'taken'));
      showResult(test ? "That's the ding." : 'Into the haul it goes.', test ? 'Test done. Nothing was logged.' : `${what} marked as taken.`);
    } else if (t.dataset.act === 'snooze') {
      const back = core.hm(new Date(Date.now() + snoozeMin * 60e3));
      core.snooze();
      showResult('Snoozing.', test ? 'Test done. Nothing was logged.' : `Back at ${back} with the same ${n > 1 ? 'gumballs' : 'gumball'}.`);
    } else if (t.dataset.act === 'skip') {
      core.skip();
      showResult('Skipped.', test ? 'Test done. Nothing was logged.' : 'Logged as skipped. No judgement here.');
    }
  });
  requestAnimationFrame(() => el.querySelector('.al__gulp')?.focus({ preventScroll: true }));
}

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
  alarm,
  leave
};
