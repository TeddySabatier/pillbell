// Lidbox: a weekly pill organiser. Every dose is a compartment with a coloured lid that pops open.
// Source of truth for look, copy and motion: the designer's DESIGN-SPEC.md and artboards L01-L07.
// Behaviour mirrors the Gumball reference theme; only the look, copy and motion differ.

let core, ctx;
const bind = c => { ctx = c; core = c.core; };
const E = s => core.esc(s);
const rm = () => ctx.reduceMotion();
const META = '#0E1B2C', META_ALARM = '#B4401C';
const MAIN = new Set(['today', 'meds', 'stats', 'settings', 'themes']);
const OPEN = new Set(['due', 'snoozed', 'upcoming', 'missed']);
const COLOUR_NAMES = { '#FF9A52': 'Tangerine', '#FFD84A': 'Lemon', '#7CCBFF': 'Sky', '#B79CFF': 'Lilac', '#FF8FC7': 'Bubblegum', '#7FE0A8': 'Mint', '#FF6B6B': 'Cherry', '#FFFFFF': 'Chalk white' };
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Small UI memory that is not app data (box cleared today, best streak, test ding heard...). Never leaves the phone.
const LS = 'pillbell.lidbox.ui';
let ui = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const saveUi = () => { try { localStorage.setItem(LS, JSON.stringify(ui)); } catch (e) { /* private mode */ } };

// ---------- helpers ----------
function replay(el, cls) { if (!el || rm()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(s + 'T00:00').toLocaleDateString('en-GB', o);
const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
const setMeta = c => { const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = c; };
function nextFrame(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); }
const weekday = d => DAY_FULL[d.getDay()];
function dayWord(date, now = new Date()) {
  const a = core.ymd(date), t = core.ymd(now), tm = core.ymd(core.addDays(now, 1));
  if (a === t) return 'today';
  if (a === tm) return 'tomorrow';
  return date.toLocaleDateString('en-GB', { weekday: 'short' });
}
const andList = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
let live = null;
function say(msg) {
  if (!live || !live.isConnected) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); document.body.append(live); }
  live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30);
}
// Hero names: Bebas, scaled down until the longest word fits, then they wrap.
let measureCanvas = null;
function fitName(el, min = 24) {
  if (!el || !el.isConnected) return;
  const box = el.clientWidth; if (!box) return;
  const cs = getComputedStyle(el), words = el.textContent.trim().split(/\s+/);
  measureCanvas = measureCanvas || document.createElement('canvas');
  const g = measureCanvas.getContext('2d');
  let size = parseFloat(el.dataset.size || cs.fontSize);
  el.dataset.size = size;
  while (size > min) {
    g.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
    const w = Math.max(...words.map(x => g.measureText(x).width + x.length * size * .02));
    if (w <= box) break;
    size -= 2;
  }
  el.style.fontSize = size + 'px';
}

// ---------- dose amounts, limits, the "Hold that lid." sheet ----------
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
// Any limit that checkTake can trip: max, gap, or a keep-apart rule from either side.
const guarded = m => !!m && (core.hasLimits(m) || core.apartRules(m.id).length > 0);

function holdFacts(c) {
  return c.problems.map(p => {
    const fact = (k, html) => `<div class="hold__fact"><span class="hold__k">${k}</span><span>${html}</span></div>`;
    if (p.type === 'max') return fact('MAX', `That would make <b>${E(amt(p.after, c.unit))}</b> in 24 h. Your max is <b>${E(amt(p.max, c.unit))}</b>.`);
    if (p.type === 'gap') return fact('GAP', `Last one was ${isToday(p.last) ? 'at' : 'yesterday at'} <b>${core.hm(new Date(p.last))}</b>. Your gap is <b>${core.gapText(p.gap)}</b>, so next from <b>${clockAt(p.next)}</b>.`);
    if (p.type === 'apart') return fact('APART', `You logged <b>${E(p.other)}</b> ${isToday(p.last) ? 'at' : 'yesterday at'} <b>${core.hm(new Date(p.last))}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart, so next from <b>${clockAt(p.next)}</b>.`);
    return '';
  }).join('');
}
const HOLD = { open: null };
const BOX_LOCK = `<svg class="hold__box" width="72" height="66" viewBox="0 0 72 66" aria-hidden="true"><rect x="6" y="28" width="60" height="34" rx="7" fill="#0E1B2C" stroke="#F1E6CF" stroke-width="3"/><path d="M26 30v30M46 30v30" stroke="#2A3D5A" stroke-width="2"/><g class="hold__lid"><rect x="6" y="18" width="60" height="12" rx="4" fill="#F2774E" stroke="#0E1B2C" stroke-width="2.5"/></g><rect x="29" y="24" width="14" height="14" rx="3" fill="#F2B84B" stroke="#0E1B2C" stroke-width="2.5"/><path d="M32 24v-4a4 4 0 0 1 8 0v4" fill="none" stroke="#0E1B2C" stroke-width="2.5"/></svg>`;
// items: [{med, c, time?}] (c = core.checkTake result). Resolves 'primary' | 'secondary' | 'dismiss'.
function holdSheet({ items, inertEl, opener, primary = 'Not now', secondary = 'Log it anyway' }) {
  HOLD.open?.cancel();
  return new Promise(done => {
    const many = items.length > 1;
    const html = `<div class="hold" role="alertdialog" aria-modal="true" aria-labelledby="hold-t" aria-describedby="hold-f">
      <div class="hold__scrim" data-act="dismiss"></div>
      <div class="hold__sheet on-cream">
        <div class="hold__hd">${BOX_LOCK}
          <div><p class="hold__eb">OVER YOUR LIMIT</p><h2 class="hold__t" id="hold-t">Hold that lid.</h2>
            <p class="hold__sub">The box is keeping ${many ? 'these' : 'this one'} shut for now.</p></div>
        </div>
        <div class="hold__body">
          <div id="hold-f">${items.map(({ med, c, time }) => `<div class="hold__grp"><p class="hold__med"><i class="swatch" style="--c:${E(med.color)}" aria-hidden="true"></i><span>${E([med.name, core.doseText(med)].filter(Boolean).join(' '))}${time ? `, due ${E(time)}` : ''}</span></p>
            ${holdFacts(c)}</div>`).join('')}</div>
          <p class="hold__fine">These are the limits you set from the leaflet or your doctor. If your doctor told you otherwise, you can still log it.</p>
          <button type="button" class="pb pb--block pb--tall" data-act="primary">${E(primary)}</button>
          <button type="button" class="hold__any" data-act="secondary">${E(secondary)}</button>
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
      if (rm()) end(); else { root.classList.add('leaving'); setTimeout(end, 240); }
    };
    HOLD.open = { cancel: () => close('dismiss') };
    root.addEventListener('click', e => { const a = e.target.closest('[data-act]')?.dataset.act; if (a) close(a); });
    root.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close('dismiss'); }
      if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === no ? ok : no).focus(); }   // two-stop trap
    });
  });
}

// Meter state for a Side pocket card. used/max/amount in the med's unit.
function meterState(used, max, amount) {
  const r = used / max, slots = amount ? max / amount : 0;
  const over = r > 1 + 1e-9, full = !over && Math.abs(r - 1) < 1e-9, near = !over && !full && r >= .8;
  return {
    over, full, near, v: Math.min(1, Math.round(r * 1e4) / 1e4),
    cls: used <= 0 ? 'is-empty' : over ? 'is-max is-over' : full ? 'is-max' : near ? 'is-near' : '',
    slots: Number.isInteger(Math.round(slots * 1e6) / 1e6) && slots >= 2 && slots <= 12 ? Math.round(slots) : 0
  };
}

const SV = (p, a = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${a}>${p}</svg>`;
const I = {
  today: SV('<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M4 7.5l15-3"/>'),
  meds: SV('<rect x="3" y="10" width="5" height="10" rx="1.5"/><rect x="9.5" y="10" width="5" height="10" rx="1.5"/><rect x="16" y="10" width="5" height="10" rx="1.5"/><path d="M3 6.5h5M9.5 6.5h5M16 6.5h5"/>'),
  plus: SV('<path d="M12 5v14M5 12h14"/>'),
  stats: SV('<path d="M5 20V12M12 20V5M19 20v-9M3 21h18"/>'),
  settings: SV('<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.6" fill="#08111D"/><circle cx="15" cy="17" r="2.6" fill="#08111D"/>'),
  bell: SV('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>'),
  x: SV('<path d="M6 6l12 12M18 6L6 18"/>'),
  xs: SV('<path d="M6 6l12 12M18 6L6 18"/>', ' class="xs"'),
  back: SV('<path d="M15 5l-7 7 7 7"/>'),
  shield: SV('<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>'),
  lock: SV('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  clock: SV('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  snooze: SV('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>'),
  cal: SV('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  down: SV('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  up: SV('<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>'),
  trash: SV('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  box: SV('<rect x="3" y="11" width="18" height="9" rx="2"/><path d="M3 8l17-4"/>'),
  chev: SV('<path d="M6 9l6 6 6-6"/>', ' class="chev"'),
  right: SV('<path d="M9 5l7 7-7 7"/>', ' class="chev"')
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
const crashHtml = () => `<div class="app"><div class="pg"><h1 class="ttl">Oops.</h1><p class="sub">This page tripped over. Your data is safe.</p><p style="margin-top:16px"><a class="pb" href="#/today">Back to today</a></p></div></div>`;

const NAV = [['today', 'Today', '#/today'], ['meds', 'My meds', '#/meds'], ['add', 'Add', '#/add'], ['stats', 'Stats', '#/stats'], ['settings', 'Settings', '#/settings']];
function nav(active, pop) {
  return `<nav class="nv${pop && !rm() ? ' nv--pop' : ''}" aria-label="Main">${NAV.map(([id, label, href]) => id === 'add'
    ? `<a class="nv__add sq" href="${href}" aria-label="Add a medication" data-fid="nav-add"><span>${I.plus}</span>Add</a>`
    : `<a href="${href}" data-fid="nav-${id}"${id === active ? ' aria-current="page"' : ''}>${I[id]}${label}</a>`).join('')}</nav>`;
}

// =====================================================================
// L01 TODAY
// =====================================================================
function todayModel(now = new Date()) {
  // A dose that was already over when the medication was added is not "missed": it predates it.
  const doses = core.dosesFor(now).map(d => {
    let st = core.stateOf(d, now);
    if (st === 'missed' && d.due < d.med.created) st = 'before';
    // tapping it now would break a limit: HOLD UP
    const c = OPEN.has(st) && guarded(d.med) ? core.checkTake(d.med.id, { now: +now, skipKey: d.key }) : null;
    return { ...d, st, hold: c && !c.ok ? c : null };
  });
  const target = doses.find(d => d.st === 'due' || d.st === 'upcoming') || null;
  const prn = core.S.meds.filter(m => m.mode === 'asneeded' && core.isActive(m)).map(m => prnModel(m, now));
  const counted = doses.filter(d => d.st !== 'before');
  return { now, doses, prn, N: doses.length, C: counted.length, target, taken: doses.filter(d => d.st === 'taken'),
    missed: doses.filter(d => d.st === 'missed'), snoozed: doses.filter(d => d.st === 'snoozed'),
    allDone: counted.length > 0 && counted.every(d => d.st === 'taken') };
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
  return { m, c, list, max, used: c.used, st, sig: [m.id, m.amount, m.unit, m.maxDay, m.minGap, list.map(x => x.t).join(','), st?.text].join('|') };
}
const sigOf = M => M.doses.map(d => d.key + d.st + (d.hold ? 'h' : '')).join() + '/' + core.S.meds.length + '/' + M.prn.map(p => p.sig).join(';') + '/' + (M.target?.key || '');

// Module-level so animations survive main.js re-rendering the page after every save.
const T = { just: null, undo: null, undoTimer: 0, heroKey: null, todayFull: null, sig: '' };

function untilText(d, now) {
  if (d.st === 'due') return 'DUE NOW';
  return `${d.time} · IN ${core.until(d.due - now).toUpperCase()}`;
}
function nameClass(name) { return name.length <= 16 ? 'hero__name' : name.length <= 28 ? 'hero__name hero__name--m' : 'hero__name hero__name--long'; }
const subOf = d => [core.doseText(d.med), d.med.note].filter(Boolean).join(', ');

function heroHtml(M, fresh) {
  const box = open => `<svg class="hero__box bob" aria-hidden="true" width="84" height="84" viewBox="0 0 96 96" fill="none" stroke="#0E1B2C" stroke-width="2.4" stroke-linejoin="round"><rect x="14" y="44" width="66" height="40" rx="8" fill="#D04621"/><path class="hero__lid" d="${open ? 'M14 44 L8 10 L74 4 L80 44' : 'M14 44 L22 14 L88 22 L80 44'}" fill="#F1E6CF"/><ellipse cx="47" cy="62" rx="13" ry="6.5" fill="${open ? '#0E1B2C' : '#F1E6CF'}"/></svg>`;
  const msg = (eb, big, txt, extra = '', open = false) => `<section class="hero on-cream" aria-label="Next lid"><div class="hero__in${fresh ? ' rise' : ''}">
    <p class="eb eb--cream">${E(eb)}</p><p class="hero__big">${E(big)}</p><p class="hero__txt">${E(txt)}</p>${extra}</div>${box(open)}</section>`;
  if (!core.S.meds.length) return msg('NOTHING IN THE BOX', 'An empty box.', 'One medication, one colour, all its lids.', '<a class="pb sq hero__btn" href="#/add" data-fid="first">Fill your first lid</a>');
  if (M.target) {
    const d = M.target, sub = [subOf(d), d.hold ? 'over your limit right now' : ''].filter(Boolean).join(' - ');
    return `<section class="hero on-cream" aria-label="Next lid"><div class="hero__in${fresh ? ' rise' : ''}">
      <p class="eb eb--cream" data-countdown>NEXT LID · ${untilText(d, M.now)}</p>
      <p class="${nameClass(d.med.name)}" data-fit>${E(d.med.name)}</p>${sub ? `<p class="hero__txt">${E(sub)}</p>` : ''}
      <button class="pb sq hero__btn hero__pop" data-act="pop" data-fid="pop" aria-label="${E(`Pop the lid: mark ${d.time} ${d.med.name} as taken${d.hold ? ', over your limit right now' : ''}`)}">POP THE LID</button></div>${box(false)}</section>`;
  }
  const nx = core.nextDose(M.now);
  const nxText = nx ? `${dayWord(nx.d.due, M.now) === 'tomorrow' ? '' : dayWord(nx.d.due, M.now) + ' '}at ${nx.d.time}` : '';
  const wd = weekday(M.now).toUpperCase();
  if (M.allDone) return msg(`${wd}: CLEARED`, 'Every lid popped.', `Go be fabulous.${nx ? ` The box refills ${nxText}.` : ''}`, '', true);
  if (M.missed.length) return msg("THAT'S TODAY", `${plural(M.missed.length, 'lid')} still shut.`, 'Took it late? Tap it below.');
  if (M.snoozed.length) {
    const t = Math.min(...M.snoozed.map(d => core.S.snooze[d.key] || Infinity));
    return msg('SNOOZING', Number.isFinite(t) ? `Back at ${core.hm(new Date(t))}.` : 'Snoozed.', 'That lid rattles again soon. Took it already? Tap it below.');
  }
  if (M.N) return msg(`${wd}: DONE`, 'Box done for today.', `Every lid is handled.${nx ? ` The box refills ${nxText}.` : ''}`, '', true);
  if (M.prn.length) return msg('NO ALARMS TODAY', 'Pocket day.', 'Your as-needed meds are in the Side pocket below.');
  return msg(wd, 'Day off.', `Box closed today.${nx ? ` Next: ${nx.d.med.name}, ${dayWord(nx.d.due, M.now)} at ${nx.d.time}.` : ''}`);
}

function weekHtml(M, intro) {
  const now = M.now, mon = core.addDays(now, -((now.getDay() + 6) % 7)), today = core.ymd(now), any = core.S.meds.length > 0;
  const said = [], born = any ? core.ymd(new Date(Math.min(...core.S.meds.map(m => m.created)))) : '';
  const cells = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const d = core.addDays(mon, i), k = core.ymd(d), letter = DAY_FULL[d.getDay()][0], short = DAY_FULL[d.getDay()].slice(0, 3);
    const isT = k === today;
    if (!any) return `<div class="wd${isT ? ' wd--today' : ' wd--future'}"><i></i>${letter}<span></span></div>`;
    if (k > today) { said.push(`${short} to come`); return `<div class="wd wd--future"><i></i>${letter}<span></span></div>`; }
    if (k < born) { said.push(`${short} empty`); return `<div class="wd wd--none"><i></i>${letter}<span></span></div>`; }
    let taken, total;
    if (isT) { taken = M.taken.length; total = M.C; } else { const r = core.dayStats(d, now); taken = r.taken; total = r.total; }
    const full = total > 0 && taken === total;
    const cls = isT ? ' wd--today' + (full ? ' wd--full' : '') : !total || !taken ? ' wd--none' : full ? '' : ' wd--partial';
    const pop = !rm() && (intro ? !isT || full : isT && full && T.todayFull === false);
    said.push(isT ? (total ? `today ${taken} of ${total}` : 'today off') : total ? `${short} ${taken} of ${total}` : `${short} off`);
    return `<div class="wd${cls}${pop ? ' pop' : ''}"${pop && intro ? ` style="--d:${i * 50}ms"` : ''}><i></i>${letter}<span>${total ? `${taken}/${total}` : 'OFF'}</span></div>`;
  }).join('');
  const label = any ? `This week: ${said.join(', ')}` : 'This week: nothing scheduled yet';
  return `<div class="wk" role="img" aria-label="${E(label)}">${cells}</div>`;
}

function rowHtml(d, M, i, intro) {
  const sub = subOf(d);
  const anim = intro ? ` rise" style="animation-delay:${Math.min(i, 10) * 50}ms` : '';
  if (d.st === 'before') {
    return `<div class="rw rw--before${anim}"><span class="rw__time">${d.time}</span>
      <span class="rw__name"><b>${E(d.med.name)}</b>${sub ? `<i>${E(sub)}</i>` : ''}</span><span class="well">BEFORE START</span></div>`;
  }
  const open = d.st === 'taken' || d.st === 'skipped';
  const isNext = M.target?.key === d.key || d.st === 'due';
  const just = T.just?.key === d.key && !rm() ? (T.just.kind === 'open' ? ' just' : ' shut') : '';
  const lidTxt = d.hold ? 'HOLD UP' : { due: 'POP', upcoming: M.target?.key === d.key ? 'NEXT' : 'LATER', snoozed: 'SNOOZED', missed: 'MISSED' }[d.st] || '';
  const inside = { taken: 'GULPED', skipped: 'SKIPPED' }[d.st] || '';
  let subShown = sub;
  if (d.hold) subShown = [sub, 'over your limit right now'].filter(Boolean).join(' - ');
  else if (d.st === 'missed') subShown = sub ? `${core.doseText(d.med) || sub}. Still in there` : 'Still in there';
  else if (d.st === 'snoozed') { const t = core.S.snooze[d.key]; subShown = [core.doseText(d.med), t ? `Back at ${core.hm(new Date(t))}` : 'Snoozed'].filter(Boolean).join('. '); }
  const word = { taken: 'taken', skipped: 'skipped', missed: 'missed', due: 'due now', upcoming: 'later today', snoozed: 'snoozed' }[d.st];
  const label = d.hold
    ? `${d.time} ${d.med.name}${sub ? ', ' + sub : ''}, ${word}, over your limit right now, tap for details`
    : `${d.time} ${d.med.name}${sub ? ', ' + sub : ''}, ${word}. ${open ? 'Tap to close the lid (undo)' : 'Tap to pop the lid (mark taken)'}`;
  const cls = ['rw', 'sq', open ? 'is-open' : '', isNext && !open ? 'rw--next' : '', d.st === 'due' && !d.hold ? 'rw--due' : '', d.st === 'missed' && !d.hold ? 'rw--missed' : '', d.hold ? 'rw--hold' : ''].filter(Boolean).join(' ');
  return `<button class="${cls}${just}${anim}" data-act="row" data-key="${E(d.key)}" data-fid="row-${E(d.key)}" aria-label="${E(label)}">
    <span class="rw__time" aria-hidden="true">${d.time}</span>
    <span class="rw__name" aria-hidden="true"><b>${E(d.med.name)}</b>${subShown ? `<i>${E(subShown)}</i>` : ''}</span>
    <span class="well" aria-hidden="true"><span class="pip"></span>${inside}<span class="lid${d.hold ? ' lid--hold' : ''}" style="--c:${E(d.med.color)}">${lidTxt}</span></span></button>`;
}

// ---------- Side pocket (as-needed meds) ----------
const PN = { all: new Set(), fresh: null, prevV: new Map() };
function prnHtml(p, i, intro) {
  const m = p.m, id = E(m.id), fr = !intro && PN.fresh === m.id;
  const hid = `pk-${i}`, mid = `${hid}-m`, sid = `${hid}-s`;
  const ms = p.max ? meterState(p.used, p.max, m.amount) : null;
  const st = p.st, go = !st || st.k === 'go';
  const n = p.list.length;
  let top = '';
  if (ms) {
    const vt = `${num(p.used)} of ${num(p.max)} ${unitLong(m.unit)} in the last 24 hours${ms.over ? ', over your max' : ''}`;
    top = `<p class="pk__lbl" id="${mid}"><b${fr ? ' class="stamp"' : ''}>${num(p.used)}</b> of ${E(amt(p.max, m.unit))} in the last 24 h${ms.over ? '. Over your max.' : ms.near ? '. Nearly there.' : ''}</p>
      <div class="meter" role="meter" aria-labelledby="${mid}" aria-valuemin="0" aria-valuemax="${num(p.max)}" aria-valuenow="${num(Math.min(p.used, p.max))}"
        aria-valuetext="${E(vt)}" data-meter="${id}" style="--v:${ms.v}${ms.slots ? `;--slots:${ms.slots}` : ''}"><span class="meter__fill"></span>${ms.slots ? '<span class="meter__wells" aria-hidden="true"></span>' : ''}</div>`;
  } else top = `<p class="pk__lbl pk__lbl--n"><b${fr ? ' class="stamp"' : ''}>${n}</b> in the last 24 h</p>`;
  const all = PN.all.has(m.id);
  const rows = (all ? p.list : p.list.slice(0, 3)).map((x, j) => {
    const lab = (isToday(x.t) ? '' : 'Yest. ') + core.hm(new Date(x.t));
    return `<li${fr && j === 0 ? ' class="print"' : ''}><span>${lab}</span><span>${x.a ? E(amt(x.a, m.unit)) : ''}</span>
      <button type="button" class="b sq" data-act="prnundo" data-id="${id}" data-t="${x.t}"${x.key ? ` data-key="${E(x.key)}"` : ''} data-fid="undo-${id}-${x.t}" aria-label="${E(`Undo ${m.name} at ${lab}`)}">Undo</button></li>`;
  }).join('');
  const more = !all && n > 3 ? `<button type="button" class="pk__all" data-act="prnall" data-id="${id}" data-fid="prnall-${id}">Show ${n - 3} earlier</button>` : '';
  return `<article class="pk${ms?.cls ? ' ' + ms.cls : ''}${intro ? ' rise' : ''}" data-prn="${id}" aria-labelledby="${hid}">
    <i class="pk__lid" style="--c:${E(m.color)}" aria-hidden="true"></i>
    <div class="pk__top"><h3 id="${hid}">${E(m.name)}</h3>${core.doseText(m) ? `<span>${E(core.doseText(m))} each</span>` : ''}</div>
    ${top}
    ${!guarded(m) ? `<a class="pk__add" href="#/edit/${encodeURIComponent(m.id)}" data-fid="pkadd-${id}">No limits set. Add them from the leaflet.</a>` : ''}
    ${st ? `<span class="pill pill--${st.k}${fr ? ' stamp' : ''}" id="${sid}">${E(st.text)}</span>` : ''}
    <button type="button" class="pb pb--block sq pk__take${go ? '' : ' pb--ghost'}" data-act="prn" data-id="${id}" data-fid="prn-${id}"${st ? ` aria-describedby="${sid}"` : ''}>I took one</button>
    ${n ? `<p class="pk__count">${ms ? `${n} in the last 24 h, newest first` : 'Newest first'}</p><ul class="pk__log">${rows}</ul>${more}` : ''}
  </article>`;
}
function pocketHtml(M, intro) {
  if (!M.prn.length) return '';
  return `<section class="pocket" aria-labelledby="pk-h"><div class="sechd"><h2 class="eb" id="pk-h">SIDE POCKET</h2><span>As needed</span></div>
    ${M.prn.map((p, i) => prnHtml(p, i, intro)).join('')}</section>`;
}

function todayHtml(M, intro, cascade) {
  const date = M.now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }).replace(',', '');
  const heroFresh = !intro && !rm() && T.heroKey !== null && T.heroKey !== (M.target?.key || '');
  const pocketDay = !M.N && M.prn.length;
  let list = '';
  if (M.N) list = M.doses.map((d, i) => rowHtml(d, M, i, intro)).join('');
  else if (!pocketDay) list = `<p class="note">${core.S.meds.length ? 'No lids today. Enjoy the quiet.' : 'Your day lines up here, one lid per dose. Tap a lid to pop it.'}</p>`;
  const head = pocketDay ? '' : `<div class="sechd sechd--box"><h2 class="eb">TODAY'S BOX</h2><span aria-live="polite" data-count>${M.N ? `${M.taken.length} of ${M.C} ${M.C === 1 ? 'lid' : 'lids'} popped` : ''}</span></div>`;
  const u = T.undo && Date.now() < T.undo.until ? T.undo : null;
  return `<div class="app">
  <div class="td${intro ? ' enter' : ''}" data-scroll>
    <header class="hd"><div><p class="eb">PILL O'CLOCK</p><h1 class="ttl">${E(date)}</h1></div>
      <button class="bell sq" data-act="bell" data-fid="bell" aria-label="Preview the alarm">${I.bell}</button></header>
    ${weekHtml(M, intro)}
    ${heroHtml(M, heroFresh)}
    ${head}
    <div class="list${M.N > 8 ? ' list--compact' : ''}${cascade ? ' casc' : ''}" data-scroll>${list}${pocketHtml(M, intro)}
      <p class="foot">${I.lock}This box lives on this phone only.</p>
    </div>
  </div>
  ${u ? `<div class="undo-bar${u.fresh && !rm() ? ' up' : ''}" role="status"><span>Lid popped: ${E(u.label)}</span><button class="sq" data-act="undobar" data-fid="undobar">Undo</button></div>` : ''}
  ${nav('today', intro)}
</div>`;
}

const pageToday = page('today', (el, arg, re) => {
  let alive = true, M = null;
  if (!re) { T.heroKey = null; T.todayFull = null; }
  const root = () => el.querySelector('.app');

  function draw(intro) {
    M = todayModel();
    const sc = [...el.querySelectorAll('[data-scroll]')].map(s => s.scrollTop);
    // A10: the last lid of the day, once a day
    const today = core.ymd(M.now);
    const cascade = M.allDone && ui.cleared !== today;
    if (cascade) { ui.cleared = today; saveUi(); }
    el.innerHTML = todayHtml(M, intro, cascade && !rm());
    const r = root();
    if (!intro) [...r.querySelectorAll('[data-scroll]')].forEach((s, i) => { if (sc[i]) s.scrollTop = sc[i]; });
    r.addEventListener('click', onClick);
    if (cascade) {
      if (!rm()) r.querySelectorAll('.list .lid').forEach((l, i) => { l.style.animationDelay = i * 90 + 'ms'; });
      say(`All ${plural(M.C, 'lid')} popped. Box cleared for today.`);
    }
    if (T.undo) { if (T.undo.fresh) T.undo.fresh = false; }
    T.just = null;
    T.heroKey = M.target?.key || '';
    T.todayFull = M.C > 0 && M.taken.length === M.C;
    T.sig = sigOf(M);
    // Side pocket: meters slide from their previous value to the new one (A15)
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
    const nm = r.querySelector('[data-fit]');
    if (nm && !nm.classList.contains('hero__name--long')) { const lo = nm.classList.contains('hero__name--m') ? 22 : 26; fitName(nm, lo); document.fonts?.ready.then(() => fitName(nm, lo)); }
  }

  // Before logging any dose of a med with limits: 'go', 'anyway' (Log it anyway) or false (Not now).
  async function gate(med, opener, skipKey, time) {
    if (!guarded(med)) return 'go';
    const c = core.checkTake(med.id, { skipKey });
    if (c.ok) return 'go';
    const v = await holdSheet({ items: [{ med, c, time }], inertEl: root(), opener });
    if (v === 'secondary') return 'anyway';
    ctx.toast(time ? `Nothing logged. The ${time} lid stays shut.` : nothingText(c));
    return false;
  }
  const anywayToast = () => ctx.toast(`Logged at ${core.hm(new Date())}, over your limit.`);
  function armUndo() {
    clearTimeout(T.undoTimer);
    T.undoTimer = setTimeout(() => {
      T.undo = null;
      const bar = document.querySelector('.undo-bar');
      if (!bar) return;
      if (rm()) bar.remove(); else { bar.classList.add('out'); setTimeout(() => bar.remove(), 220); }
    }, 5000);
  }

  async function take(key, opener) {
    if (!root() || HOLD.open) return;
    const d = M.doses.find(x => x.key === key); if (!d) return;
    const g = await gate(d.med, opener, key, d.time);
    if (!g) return;
    if (!alive) { core.answer(key, 'taken'); if (g === 'anyway') anywayToast(); return; }
    T.just = { key, kind: 'open' };
    T.undo = { key, label: `${d.med.name} ${d.time}`, until: Date.now() + 5000, fresh: true };
    navigator.vibrate?.(10);
    const willBe = M.taken.length + 1, cleared = ui.cleared;
    core.answer(key, 'taken');   // saves; main.js redraws Today with the lid flipping open
    armUndo();
    if (g === 'anyway') anywayToast();
    if (ui.cleared === cleared) say(`${d.med.name} ${d.time} taken. ${willBe} of ${M.C} lids popped.`);
  }
  function undo(key) {
    const d = M.doses.find(x => x.key === key); if (!d) return;
    T.just = { key, kind: 'shut' };
    if (T.undo?.key === key) { T.undo = null; clearTimeout(T.undoTimer); }
    navigator.vibrate?.([6, 30, 6]);
    core.undo(key);
    say(`${d.med.name} ${d.time}: lid closed. ${Math.max(0, M.taken.length - (d.st === 'taken' ? 1 : 0))} of ${M.C} lids popped.`);
  }

  async function takePrn(id, btn) {
    if (HOLD.open) return;
    const m = core.medById(id); if (!m) return;
    const g = await gate(m, btn); if (!g) return;
    PN.fresh = id;
    core.takeExtra(id);   // saves, main.js re-renders Today
    const c = core.checkTake(id), t = core.hm(new Date());
    navigator.vibrate?.(10);
    if (g === 'anyway') anywayToast();
    else {
      const n = core.intakes(id).filter(x => Date.now() - x.t < 864e5).length;
      ctx.toast(`${m.name} logged at ${t}. ${m.amount && m.maxDay ? `${num(c.used)} of ${amt(m.maxDay, m.unit)}` : n} in the last 24 h.`);
    }
  }
  let busy = false;
  function undoPrn(t) {
    if (busy) return;
    const li = t.closest('li'), id = t.dataset.id, ts = Number(t.dataset.t), key = t.dataset.key;
    const lab = li?.querySelector('span')?.textContent || core.hm(new Date(ts));
    const done = () => {
      busy = false;
      if (key) core.undo(key); else core.undoExtra(id, ts);
      ctx.toast(`Undone. ${lab} is off the tally.`);
      el.querySelector(`[data-fid="prn-${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    };
    if (rm() || !li) return done();
    busy = true;
    const h = li.offsetHeight;
    li.style.overflow = 'hidden';
    li.animate([{ height: h + 'px', minHeight: h + 'px', opacity: 1 }, { height: '0px', minHeight: '0px', opacity: 0, borderTopWidth: '0px', transform: 'scale(.94)' }],
      { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(done, done);
  }

  function onClick(e) {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'bell') { replay(t.querySelector('svg'), 'ding'); core.testAlarm(); }
    else if (act === 'pop') { if (M.target) take(M.target.key, t); }
    else if (act === 'row') {
      const d = M.doses.find(x => x.key === t.dataset.key); if (!d) return;
      if (d.st === 'taken' || d.st === 'skipped') undo(d.key); else take(d.key, t);
    } else if (act === 'undobar') {
      const k = T.undo?.key; if (!k) return;
      const d = M.doses.find(x => x.key === k);
      if (d && core.S.log[k]) { undo(k); el.querySelector(`[data-fid="row-${CSS.escape(k)}"]`)?.focus({ preventScroll: true }); }
    } else if (act === 'prn') takePrn(t.dataset.id, t);
    else if (act === 'prnundo') undoPrn(t);
    else if (act === 'prnall') {
      const id = t.dataset.id; PN.all.add(id); draw(false);
      root()?.querySelector(`[data-prn="${CSS.escape(id)}"] .pk__log li:nth-child(4) .b`)?.focus({ preventScroll: true });
    }
  }
  draw(!re);
  if (T.undo && Date.now() < T.undo.until && !T.undoTimer) armUndo();
  return {
    tick() {
      if (!alive || HOLD.open) return;
      const m = todayModel();
      if (sigOf(m) !== T.sig) { draw(false); return; }
      M = m;
      const c = el.querySelector('[data-countdown]');
      if (c && M.target) c.textContent = `NEXT LID · ${untilText(M.target, M.now)}`;
    },
    destroy() { alive = false; }
  };
});

// =====================================================================
// L02 ADD / EDIT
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
const REMIND_HELP = { alarm: 'The full rattle: sound, buzz and a big screen.', notify: 'A polite tap on the shoulder, your usual notification sound.', silent: 'Just a quiet notification. No sound, no buzz.' };
const END_HELP = 'After the last day its lids stay shut for good and it moves to Emptied.';

function newForm(med) {
  if (med) {
    const F = { ...JSON.parse(JSON.stringify(med)), endOn: !!med.end, sound: core.S.settings.sound };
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
  const d = formData(F);
  const parts = [limText({ maxDay: d.maxDay, unit: d.unit, minGap: d.minGap }), ...apartList(F).map(r => `${core.gapText(r.gap)} from ${r.name}`)];
  return parts.filter(Boolean).join(', ') || 'None set';
}
// The form's keep-apart rules with live names (a rule whose medication is gone drops out).
const apartList = F => F.apart.map(r => ({ ...r, med: core.medById(r.id) })).filter(r => r.med).map(r => ({ ...r, name: r.med.name }));
// Medications a new rule can point at: every other one, paused and emptied too, minus those already ruled.
const apartChoices = (F, selfId) => core.S.meds.filter(m => m.id !== selfId && !F.apart.some(r => r.id === m.id));
const intervalTimes = F => toMin(F.until) > toMin(F.from) ? core.timesOf({ mode: 'every', every: F.every, from: F.from, until: F.until }) : [];
const planTimes = F => F.mode === 'times' ? [...F.times].sort() : F.mode === 'every' ? intervalTimes(F) : [];
function summaryText(F) {
  const sl = intervalTimes(F);
  if (!sl.length) return 'Until has to be later than From.';
  return `${plural(sl.length, 'lid')} a day: ${sl.length > 3 ? `${sl[0]}, ${sl[1]} ... until ${F.until}` : sl.join(', ')}`;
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
  if (!data.maxDay && !data.minGap && !F.apart.length) return null;
  const probs = core.planCheck(data);
  if (!probs.length) return null;
  const u = data.unit, lines = [];
  // keep-apart clashes first: they name the other medication, the most useful line
  probs.filter(p => p.type === 'apart').forEach(p => lines.push(p.apart
    ? `<b>${E(p.a)}</b> is only <b>${durText(p.apart)}</b> from ${E(p.other)} at <b>${E(p.b)}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart.`
    : `<b>${E(p.a)}</b> is at the same time as ${E(p.other)}. Keep them <b>${core.gapText(p.gap)}</b> apart.`));
  const mx = probs.find(p => p.type === 'max');
  const oneOver = mx && mx.amount > mx.max + 1e-9;
  if (oneOver) lines.push(`One dose is <b>${E(amt(mx.amount, u))}</b>, more than your <b>${E(amt(mx.max, u))} max</b>. Check the amount or the max.`);
  else if (mx) lines.push(`${mx.count} doses &times; ${E(amt(mx.amount, u))} = <b>${E(amt(mx.total, u))}</b>, over your <b>${E(amt(mx.max, u))} max</b>.`);
  const gaps = probs.some(p => p.type === 'gap') ? shortGaps(planTimes(F), data.minGap) : [];
  const shownGaps = gaps.slice(0, Math.max(0, 3 - lines.length));
  shownGaps.forEach(g => lines.push(g.wrap
    ? `${g.a} tonight and ${g.b} tomorrow are only <b>${durText(g.apart)} apart</b>. Your gap is <b>${core.gapText(data.minGap)}</b>.`
    : `${g.a} and ${g.b} are only <b>${durText(g.apart)} apart</b>. Your gap is <b>${core.gapText(data.minGap)}</b>.`));
  const rest = gaps.length - shownGaps.length;
  if (rest) lines.push(`+${rest} more ${rest === 1 ? 'gap' : 'gaps'} too short.`);
  let sug = null;
  if (!oneOver) {
    const s = F.mode === 'every' && toMin(F.until) > toMin(F.from) ? core.suggestTimes(data, F.from, F.until) : core.suggestTimes(data);
    if (s.length && !core.planCheck({ ...data, mode: 'times', times: s }).length) sug = s;
  }
  return { lines, sug };
}
const chipsHtml = (times, fresh, stagger) => times.map((t, i) => `<button type="button" class="chip sq${t === fresh || stagger ? ' is-new' : ''}" data-act="rmtime" data-t="${t}" data-fid="time-${t}" aria-label="Remove ${t}"${stagger ? ` style="animation-delay:${i * 60}ms"` : ''}>${t}${I.xs}</button>`).join('');

function limsHtml(F, selfId) {
  return `<section class="lims" data-lims>
    <button type="button" class="lims__hd" aria-expanded="${F.limsOpen}" aria-controls="lims-body" data-act="lims" data-fid="lims">
      <span class="lims__ic">${I.shield}</span>
      <span class="lims__t"><b>Safety limits</b><small data-limsum>None set</small></span>${I.chev}
    </button>
    <div class="lims__body" id="lims-body"${F.limsOpen ? '' : ' hidden'}>
      <p class="help" style="margin-top:0">Copy these from the leaflet or your doctor. Pillbell never suggests a number.</p>
      <label class="label" for="f-max">MAX PER DAY</label>
      <div class="lims__max">
        <input id="f-max" class="in" type="text" inputmode="decimal" autocomplete="off" value="${E(F.max)}" data-fid="f-max" aria-describedby="lims-unit h-max e-max e-maxlow">
        <span class="lims__unit" id="lims-unit" data-limunit></span>
      </div>
      <p class="help" id="h-max">Counted over any 24 hours, not just since midnight.</p>
      <p class="err" id="e-max" hidden>Numbers only, like 400 or 2.5.</p>
      <p class="err" id="e-maxlow" hidden>That's less than one dose. Double-check the leaflet.</p>
      <fieldset class="lims__gap">
        <legend class="label">MIN TIME BETWEEN DOSES</legend>
        <div class="chips">${core.GAPS.map(g => `<label class="chip chip--radio"><input class="sr-only" type="radio" name="gap" value="${g}" data-fid="gap-${g}"${F.minGap === g ? ' checked' : ''}>${g ? core.gapText(g) : 'None'}</label>`).join('')}</div>
      </fieldset>
      <div class="apart" role="group" aria-labelledby="ap-l" data-apart>${apartHtml(F, selfId)}</div>
    </div>
  </section>`;
}
// "Keep apart from": the rules as removable chips, then a picker for one more. fresh = id of a just-added rule.
function apartHtml(F, selfId, fresh) {
  const rules = apartList(F), choices = apartChoices(F, selfId), others = core.S.meds.some(m => m.id !== selfId);
  const chips = rules.length ? `<ul class="aplist">${rules.map(r => `<li class="apchip${r.id === fresh && !rm() ? ' is-new' : ''}" data-rule="${E(r.id)}">
      <i class="apchip__lid" style="--c:${E(r.med.color)}" aria-hidden="true"></i><span class="apchip__t"><b>${E(r.name)}</b> · ${core.gapText(r.gap)}</span>
      <button type="button" class="apchip__x" data-act="aprm" data-id="${E(r.id)}" data-fid="aprm-${E(r.id)}" aria-label="${E(`Remove the rule: ${r.name}, ${core.gapText(r.gap)} apart`)}">${I.xs}</button></li>`).join('')}</ul>` : '';
  let add = '';
  if (!others) add = `<p class="slip">Add the other medication first, then come back.</p>`;
  else if (choices.length) {
    const p = F.apPick;
    add = `<div class="apart__add">
      <label class="sr-only" for="ap-med">Keep apart from which medication</label>
      <select id="ap-med" class="in" data-fid="ap-med" aria-describedby="e-apart"><option value="">Pick a medication</option>${choices.map(m => `<option value="${E(m.id)}"${p.id === m.id ? ' selected' : ''}>${E(m.name)}${m.paused ? ' (napping)' : ''}</option>`).join('')}</select>
      <div class="apart__row"><label class="sr-only" for="ap-gap">How far apart</label>
        <select id="ap-gap" class="in" data-fid="ap-gap" aria-describedby="e-apart"><option value="">Gap</option>${core.APART_GAPS.map(g => `<option value="${g}"${p.gap === g ? ' selected' : ''}>${core.gapText(g)} apart</option>`).join('')}</select>
        <button type="button" class="b b--on sq" data-act="apadd" data-fid="apadd">Add rule</button></div>
      <p class="err" id="e-apart" hidden>Pick a medication and a gap first.</p></div>`;
  }
  return `<span class="label" id="ap-l">KEEP APART FROM</span>
    <p class="help apart__help">Some pairs need space, like a probiotic and an antibiotic. Copy the gap from the leaflet or your doctor. It works both ways.</p>
    ${chips}${add}`;
}
function delHtml(F) {
  if (!FORM.confirmDel) return `<button type="button" class="b b--danger b--wide sq" data-act="askdel" data-fid="askdel">Delete this medication</button>`;
  return `<div class="confirm on-cream" role="alert"><p>Delete ${E(F.name || 'this medication')} and all its lids? Its past doses leave Stats too.</p>
    <div class="confirm__acts"><button type="button" class="b sq" data-act="keep" data-fid="keep">Keep it</button><button type="button" class="b b--danger-fill sq" data-act="dodel" data-fid="dodel">Delete</button></div></div>`;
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
    el.innerHTML = `<div class="app sheet${re ? '' : ' enter'}"><header class="fhd"><a class="xbtn sq" href="#/meds" aria-label="Close">${I.x}</a><h1 class="ttl">Edit lid</h1></header>
      <div class="pg"><p class="sub">That medication isn't in the box any more.</p><p style="margin-top:16px"><a class="pb sq" href="#/meds">Back to My meds</a></p></div></div>`;
    return;
  }
  const soundIds = Object.keys(core.SOUNDS);
  const perm = core.notifPermission();
  const today = core.ymd(new Date());
  const prn = F.mode === 'asneeded';
  el.innerHTML = `<div class="app sheet${re ? '' : ' enter'}">
  <header class="fhd"><a class="xbtn sq" href="${FORM.returnTo}" aria-label="Close without saving" data-fid="close">${I.x}</a><h1 class="ttl">${id ? 'Edit lid' : 'New lid'}</h1>
    <span class="plid-wrap" aria-hidden="true"><span class="plid" style="--c:${E(F.color)}">${id ? '' : 'NEW'}</span></span></header>
  <form class="pg fpg" id="medform" novalidate data-scroll>
    <label class="label" for="f-name">NAME</label>
    <input id="f-name" class="in" name="name" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="Amoxicillin" value="${E(F.name)}" data-fid="f-name" aria-describedby="e-name">
    <p class="err" id="e-name" hidden>Give it a name. A nickname works too.</p>
    <div class="two">
      <div><label class="label" for="f-amt">AMOUNT</label>
        <input id="f-amt" class="in" name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="400" value="${E(F.amt)}" data-fid="f-amt" aria-describedby="h-amt e-amt"></div>
      <div><label class="label" for="f-unit">UNIT</label>
        <select id="f-unit" class="in" name="unit" data-fid="f-unit" aria-describedby="h-amt e-unit">
          <option value="">None</option>${core.UNITS.map(u => `<option value="${u}"${F.unit === u ? ' selected' : ''}>${u}</option>`).join('')}
        </select></div>
    </div>
    <p class="help" id="h-amt">Optional. Fill both to use Safety limits.</p>
    <p class="err" id="e-amt" hidden>Numbers only, like 400 or 2.5.</p>
    <p class="err" id="e-unit" hidden>Pick a unit for that amount.</p>
    ${F.legacy ? `<p class="warn">Your old dose said "${E(F.legacy)}". Pop it into Amount and Unit, or keep it in the Note.</p>` : ''}
    <label class="label" for="f-note">NOTE</label>
    <input id="f-note" class="in" name="note" maxlength="120" autocomplete="off" placeholder="With food" value="${E(F.note)}" data-fid="f-note">
    <span class="label">FORM</span>
    ${segHtml('form', 'Form', core.FORMS.map(f => [f, f]), F.form)}
    <span class="label">LID COLOUR</span>
    <div class="cols" role="group" aria-label="Lid colour">${core.COLORS.map(c => `<button type="button" class="col" data-act="colour" data-c="${c}" data-fid="col-${c}" aria-label="${COLOUR_NAMES[c] || c} lid" aria-pressed="${c === F.color}"><i style="--c:${c}"></i></button>`).join('')}</div>
    <span class="label">REMINDERS</span>
    ${segHtml('mode', 'Reminder mode', [['times', 'Set times'], ['every', 'Every X'], ['asneeded', 'As needed']], F.mode)}
    <div data-wrap="times"${F.mode === 'times' ? '' : ' hidden'}>
      <div class="chips chips--times" data-chips>${chipsHtml(F.times)}<span class="addtime"><button type="button" class="chip chip--add sq" data-act="addtime" data-fid="addtime">+ Add time</button><input type="time" class="addtime__in" tabindex="-1" aria-hidden="true" data-addtime></span></div>
      <div class="addrow" data-addrow hidden><label class="sr-only" for="f-addtime">New time</label><input id="f-addtime" type="time" class="in" value="12:00"><button type="button" class="b b--on sq" data-act="addconfirm">Add</button></div>
      <p class="err" id="e-times" hidden>Add at least one time, or pick Every X.</p>
    </div>
    <div data-wrap="every"${F.mode === 'every' ? '' : ' hidden'}>
      <div class="stepper"><span class="stepper__lbl">Every</span>
        <button type="button" class="rb sq" data-act="dec" aria-label="Less often" data-fid="dec">-</button>
        <span class="stepper__v" aria-live="polite" data-ev>${F.every.n}</span>
        <button type="button" class="rb sq" data-act="inc" aria-label="More often" data-fid="inc">+</button>
        <button type="button" class="chip sq" data-act="unit" data-fid="unit" data-unit aria-label="Unit: ${F.every.unit === 'h' ? 'hours' : 'minutes'}. Tap to switch">${F.every.unit === 'h' ? (F.every.n === 1 ? 'hour' : 'hours') : 'min'}</button></div>
      <div class="two"><div><label class="label" for="f-from">FROM</label><input id="f-from" class="in" type="time" value="${F.from}" data-fid="f-from"></div>
        <div><label class="label" for="f-until">UNTIL</label><input id="f-until" class="in" type="time" value="${F.until}" data-fid="f-until"></div></div>
      <p class="slip" aria-live="polite" data-summary>${E(summaryText(F))}</p>
    </div>
    <div data-wrap="prn"${prn ? '' : ' hidden'}>
      <p class="slip">No alarms, no schedule. It waits in the Side pocket on Today, next to an "I took one" button.</p>
    </div>
    <div data-chkbox role="status" aria-live="polite"></div>
    ${limsHtml(F, id)}
    <div data-wrap="days"${prn ? ' hidden' : ''}>
      <span class="label">REPEAT ON</span>
      <div class="days" role="group" aria-label="Repeat days" data-days>${DAY_ORDER.map(d => `<button type="button" class="day sq" data-act="day" data-d="${d}" data-fid="day-${d}" aria-label="${DAY_FULL[d]}" aria-pressed="${F.days.includes(d)}">${DAY_FULL[d][0]}</button>`).join('')}</div>
      <p class="err" id="e-days" hidden>Pick at least one day.</p>
    </div>
    <span class="label">COURSE ENDS</span>
    ${segHtml('ends', 'Course ends', [['ongoing', 'Ongoing'], ['date', 'On a date']], F.endOn ? 'date' : 'ongoing')}
    <div data-wrap="end"${F.endOn ? '' : ' hidden'}><label class="label" for="f-end">LAST DAY</label><input id="f-end" class="in" type="date" min="${today}" value="${E(F.end)}" data-fid="f-end" aria-describedby="h-end e-end">
      <p class="help" id="h-end">${END_HELP}</p><p class="err" id="e-end" hidden>Pick the last day.</p></div>
    <div data-wrap="remind"${prn ? ' hidden' : ''}>
      <span class="label">HOW TO REMIND</span>
      ${segHtml('remind', 'How to remind', [['alarm', 'Alarm'], ['notify', 'Notification'], ['silent', 'Silent']], F.remind)}
      <p class="help" data-remindhelp>${REMIND_HELP[F.remind]}</p>
      ${perm !== 'granted' ? `<p class="warn">Notifications are off, so Pillbell can only ring while it's open. <a href="#/settings">Turn them on in Settings</a>.</p>` : ''}
      <div class="card acard" data-wrap="alarm"${F.remind === 'alarm' ? '' : ' hidden'}>
        <div class="row"><span class="row__l">Sound</span>
          <button type="button" class="chip sq" data-act="sound" data-fid="sound" aria-label="Alarm sound: ${E(core.SOUNDS[F.sound]?.name || '')}. Tap to hear the next one"><span data-soundname>${E(core.SOUNDS[F.sound]?.name || core.SOUNDS[soundIds[0]].name)}</span></button></div>
        <div class="row"><span class="row__l">Ring until I respond<small data-ringhelp>${F.ringUntil ? 'Keeps ringing for 5 minutes' : 'Gives up after 1 minute'}</small></span>
          <button type="button" class="switch" role="switch" data-act="ring" data-fid="ring" aria-checked="${F.ringUntil}" aria-label="Ring until I respond"><span></span></button></div>
      </div>
    </div>
    ${id ? `<div class="delzone" data-del>${delHtml(F)}</div>` : ''}
  </form>
  <footer class="ffoot"><button type="submit" form="medform" class="pb pb--block pb--tall sq" data-save data-fid="save">${id ? 'Save changes' : 'Fill the lid'}</button></footer>
</div>`;
  const r = el.querySelector('.app'), form = r.querySelector('form');
  let session = null;   // the chip added by the current time-picker session
  let failing = false;  // the schedule check currently says no

  const $ = s => r.querySelector(s);
  const show = (s, on) => { const n = $(s); if (n) n.hidden = !on; };
  const refreshEvery = () => {
    $('[data-ev]').textContent = F.every.n;
    const u = $('[data-unit]'); u.textContent = F.every.unit === 'h' ? (F.every.n === 1 ? 'hour' : 'hours') : 'min';
    u.setAttribute('aria-label', `Unit: ${F.every.unit === 'h' ? 'hours' : 'minutes'}. Tap to switch`);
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
    $('[data-limsum]').textContent = sum + (F.mode === 'asneeded' && sum === 'None set' ? '. As-needed meds are where limits earn their keep.' : '');
    const maxIn = $('#f-max');
    maxIn.disabled = !ok;
    $('[data-limunit]').textContent = ok ? `${unitWord(F.unit)} in 24 h` : 'Pick an amount and unit first';
    show('#h-max', ok);
    if (!ok) { maxIn.classList.remove('is-bad'); show('#e-max', false); }
    show('#e-maxlow', ok && mx > 0 && a > 0 && mx < a - 1e-9);
    r.querySelectorAll('.lims__gap input').forEach(i => { i.checked = Number(i.value) === F.minGap; });
  };
  const refreshFoot = () => {
    const btn = $('[data-save]'), note = $('#save-note');
    if (failing && !note) {
      btn.insertAdjacentHTML('beforebegin', '<p class="ffoot__note" id="save-note">These times break your limits. You can still save.</p>');
      btn.setAttribute('aria-describedby', 'save-note');
    } else if (!failing && note) { note.remove(); btn.removeAttribute('aria-describedby'); }
    btn.textContent = failing ? 'Save anyway' : id ? 'Save changes' : 'Fill the lid';
  };
  const refreshChk = () => {
    const box = $('[data-chkbox]'), model = chkModel(F);
    failing = !!model;
    let html = '';
    if (FORM.chkOk && !model) {
      html = `<div class="chk chk--ok on-cream" data-chk><span class="tag tag--mint stamp">SORTED</span><p class="chk__ok">${E(FORM.chkOk)}</p>
        <button type="button" class="b sq" data-act="unfix" data-fid="unfix">Put my times back</button></div>`;
    } else if (model) {
      FORM.chkOk = null;
      html = `<div class="chk on-cream" data-chk><p class="eb eb--cream">SCHEDULE CHECK</p><p class="chk__t">These times break your limits.</p>
        <ul>${model.lines.map(l => `<li>${l}</li>`).join('')}</ul>
        ${model.sug ? `<div class="chk__fix"><button type="button" class="pb pb--sm sq" data-act="fixit" data-fid="fixit" aria-describedby="chk-sug">Fix it for me</button>
          <span class="chk__sug" id="chk-sug">Makes it ${model.sug.join(', ')}</span></div>` : ''}</div>`;
    }
    if (box.dataset.html !== html) {
      const was = box.dataset.html;
      box.innerHTML = html; box.dataset.html = html;
      if (html && !was) box.firstElementChild.classList.add('rise');
    }
    refreshFoot();
  };
  const refresh = () => { refreshEvery(); refreshLims(); refreshChk(); };
  const edited = () => { FORM.chkOk = null; FORM.undo = null; refresh(); };
  const renderApart = fresh => { $('[data-apart]').innerHTML = apartHtml(F, id, fresh); };
  // returns true when a rule was added
  const addApart = (quiet) => {
    const p = F.apPick, other = core.medById(p.id);
    if (!other || !core.APART_GAPS.includes(p.gap)) {
      if (quiet) return false;
      show('#e-apart', true);
      $(other ? '#ap-gap' : '#ap-med')?.focus();
      return false;
    }
    F.apart = [...F.apart, { id: other.id, gap: p.gap }];
    F.apPick = { id: '', gap: 0 };
    renderApart(other.id); edited();
    if (!quiet) {
      ($('#ap-med') || $(`[data-fid="aprm-${CSS.escape(other.id)}"]`))?.focus({ preventScroll: true });
      say(`Rule added: ${other.name}, ${core.gapText(p.gap)} apart. It works both ways.`);
    }
    return true;
  };
  const removeApart = btn => {
    const rid = btn.dataset.id, li = btn.closest('li'), name = core.medById(rid)?.name || 'that medication';
    const done = () => {
      F.apart = F.apart.filter(r => r.id !== rid);
      renderApart(); edited();
      ($('#ap-med') || $('.apchip__x') || $('[data-act="lims"]'))?.focus({ preventScroll: true });
      say(`Rule removed. ${name} is free to share times again.`);
    };
    if (rm() || !li) done(); else { li.classList.add('leaving'); setTimeout(done, 220); }
  };
  const addTime = t => {
    if (!/^\d\d:\d\d$/.test(t)) return;
    if (session === t) return;
    if (session) F.times = F.times.filter(x => x !== session);
    if (F.times.includes(t)) { session = null; renderChips(); ctx.toast(`${t} is already on the list.`); return; }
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
    say(FORM.chkOk);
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
      if (name === 'ends') { F.endOn = v === 'date'; show('[data-wrap="end"]', F.endOn); }
      if (name === 'remind') { F.remind = v; $('[data-remindhelp]').textContent = REMIND_HELP[v]; show('[data-wrap="alarm"]', v === 'alarm'); }
      return;
    }
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'colour') {
      F.color = t.dataset.c;
      r.querySelectorAll('.col').forEach(b => b.setAttribute('aria-pressed', String(b === t)));
      const p = $('.plid'); p.style.setProperty('--c', F.color); replay(p, 'wob');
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
    else if (act === 'apadd') addApart();
    else if (act === 'aprm') { if (!t.closest('li')?.classList.contains('leaving')) removeApart(t); }
    else if (act === 'fixit') fixIt();
    else if (act === 'unfix') unfix();
    else if (act === 'sound') {
      const ids = Object.keys(core.SOUNDS);
      F.sound = ids[(ids.indexOf(F.sound) + 1) % ids.length];
      $('[data-soundname]').textContent = core.SOUNDS[F.sound].name;
      t.setAttribute('aria-label', `Alarm sound: ${core.SOUNDS[F.sound].name}. Tap to hear the next one`);
      if (!core.ringing.length) core.startSound(3, F.sound);
    } else if (act === 'ring') {
      F.ringUntil = !F.ringUntil; t.setAttribute('aria-checked', String(F.ringUntil));
      $('[data-ringhelp]').textContent = F.ringUntil ? 'Keeps ringing for 5 minutes' : 'Gives up after 1 minute';
    } else if (act === 'askdel') { FORM.confirmDel = true; $('[data-del]').innerHTML = delHtml(F); $('[data-act="keep"]').focus(); }
    else if (act === 'keep') { FORM.confirmDel = false; $('[data-del]').innerHTML = delHtml(F); $('[data-act="askdel"]').focus(); }
    else if (act === 'dodel') {
      const name = med.name; FORM.key = ''; FORM.confirmDel = false;
      core.removeMed(id); ctx.toast(`${name} is out of the box.`); ctx.go('#/meds');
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
  });
  r.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'f-unit' && F.unit !== t.value) { F.unit = t.value; edited(); }
    else if (t.name === 'gap' && F.minGap !== Number(t.value)) { F.minGap = Number(t.value); edited(); }
    else if (t.id === 'ap-med' || t.id === 'ap-gap') {
      F.apPick = { id: $('#ap-med').value, gap: Number($('#ap-gap').value) || 0 };
      if (F.apPick.id && F.apPick.gap) show('#e-apart', false);
    }
  });
  r.addEventListener('focusout', e => {
    if (e.target.id === 'f-amt') checkNum(e.target, '#e-amt');
    else if (e.target.id === 'f-max') checkNum(e.target, '#e-max');
  });
  $('[data-addtime]').addEventListener('change', e => addTime(e.target.value));
  $('#f-addtime').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-act="addconfirm"]').click(); } });

  form.addEventListener('submit', e => {
    e.preventDefault();
    if (F.apPick.id && F.apPick.gap) addApart(true);   // a picked but un-added rule still counts
    const bad = [];
    const mark = (inputSel, errSel, on) => { if (inputSel) $(inputSel)?.classList.toggle('is-bad', on); show(errSel, on); if (on) bad.push(inputSel || errSel); };
    mark('#f-name', '#e-name', !F.name.trim());
    mark('#f-amt', '#e-amt', Number.isNaN(parseAmt(F.amt)));
    mark('#f-unit', '#e-unit', parseAmt(F.amt) > 0 && !F.unit);
    if (amtOk(F)) mark('#f-max', '#e-max', Number.isNaN(parseAmt(F.max)));
    if (F.mode === 'times') mark(null, '#e-times', !F.times.length);
    else if (F.mode === 'every' && !intervalTimes(F).length) { $('#f-until').classList.add('is-bad'); bad.push('#f-until'); }
    if (F.mode !== 'asneeded') mark(null, '#e-days', !F.days.length);
    mark('#f-end', '#e-end', F.endOn && !/^\d{4}-\d\d-\d\d$/.test(F.end));
    if (bad.length) {
      replay($('[data-save]'), 'nope');
      if (bad.includes('#f-max') && !F.limsOpen) setLimsOpen(true);
      const first = $(bad[0]); first?.scrollIntoView({ block: 'center', behavior: rm() ? 'auto' : 'smooth' });
      if (first?.matches('input, select')) first.focus({ preventScroll: true });
      else $('[data-act="addtime"]')?.focus({ preventScroll: true });
      ctx.toast('A couple of things are missing.');
      return;
    }
    const data = formData(F), stillFailing = !!chkModel(F);
    if (!core.ringing.length) core.stopSound();
    if (F.sound !== core.S.settings.sound && core.SOUNDS[F.sound]) core.setSetting('sound', F.sound);
    core.upsertMed(data, id || undefined);
    FORM.key = '';
    ctx.toast(stillFailing ? 'Saved. Your limits still say no to these times.' : id ? 'Changes saved.' : `${data.name} is in the box.`);
    ctx.go(FORM.returnTo);
  });
  r.querySelector('#f-until').addEventListener('input', () => r.querySelector('#f-until').classList.remove('is-bad'));
  return { destroy() { if (!core.ringing.length) core.stopSound(); } };
}

// =====================================================================
// L04 MY MEDS
// =====================================================================
const MEDS = { confirm: null };
const pageMeds = page('meds', (el, arg, re) => {
  if (!re) MEDS.confirm = null;
  const meds = core.S.meds, today = core.ymd(new Date());
  const act = meds.filter(m => !core.isGraduated(m, today)), grad = meds.filter(m => core.isGraduated(m, today));
  const nap = act.filter(m => m.paused).length;
  const card = (m, i) => {
    const conf = MEDS.confirm === m.id, prn = m.mode === 'asneeded';
    const tag = m.paused ? ['NAPPING', 'tag--nap'] : prn ? ['AS NEEDED', 'tag--amber'] : ['ACTIVE', 'tag--mint'];
    const sched = m.paused ? 'Napping. No alarms until you wake it.' : prn ? 'As needed' : `${core.scheduleText(m)} · ${core.daysText(m.days)}`;
    return `<article class="mcard${m.paused ? ' mcard--nap' : ''}${re ? '' : ' rise'}" data-med="${E(m.id)}"${re ? '' : ` style="animation-delay:${Math.min(i, 10) * 60}ms"`}>
      <i class="mcard__lid" style="--c:${E(m.color)}" aria-hidden="true"></i>
      <div class="mcard__in">
        <div class="mcard__top"><h2>${E(m.name)}</h2><span class="tag ${tag[1]}">${tag[0]}</span></div>
        <p class="ln">${E([core.doseText(m), m.form].filter(Boolean).join(' · '))}</p>
        <p class="ln">${I.clock}<span>${E(sched)}</span></p>
        ${guarded(m) ? `<p class="ln ln--lim">${I.shield}<span>${E(core.limitText(m))}</span></p>` : ''}
        ${m.end ? `<p class="ln">Last day ${fmtDate(m.end)}</p>` : ''}
        ${conf ? `<div class="confirm on-cream" role="alert"><p>Say goodbye to ${E(m.name)}? Its lids and alarms leave with it, and its past doses leave Stats.</p>
          <div class="confirm__acts"><button class="b sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">Keep it</button><button class="b b--danger-fill sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">Remove</button></div></div>`
        : `<div class="mcard__acts"><a class="b sq" href="#/edit/${encodeURIComponent(m.id)}" aria-label="Edit ${E(m.name)}" data-fid="edit-${E(m.id)}">Edit</a>
          <button class="b sq" data-act="nap" data-id="${E(m.id)}" data-fid="nap-${E(m.id)}" aria-label="${m.paused ? 'Wake up' : 'Nap'} ${E(m.name)}">${m.paused ? 'Wake up' : 'Nap'}</button>
          <button class="b b--danger sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="Remove ${E(m.name)}">Remove</button></div>`}
      </div>
    </article>`;
  };
  const gradCard = m => {
    const days = Math.round((new Date(m.end + 'T00:00') - new Date(core.ymd(new Date(m.created)) + 'T00:00')) / 864e5) + 1;
    const conf = MEDS.confirm === m.id;
    return `<div class="ghost" data-med="${E(m.id)}"><div class="ghost__row"><i class="swatch" style="--c:${E(m.color)}" aria-hidden="true"></i>
      <div class="ghost__t"><b>${E(m.name)}</b><span>${days > 0 ? `${days}-day course · ` : ''}emptied ${fmtDate(m.end)}</span></div>
      ${conf ? '' : `<button class="xbtn xbtn--dim sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="Clear ${E(m.name)} from this list">${I.x}</button>`}</div>
      ${conf ? `<div class="confirm on-cream" role="alert"><p>Clear ${E(m.name)}? Its past doses leave Stats too.</p><div class="confirm__acts"><button class="b sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">Keep it</button><button class="b b--danger-fill sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">Clear</button></div></div>` : ''}</div>`;
  };
  const summary = act.length ? `${plural(act.length - nap, 'LID', 'LIDS')} IN THE BOX · ${nap} NAPPING` : 'NOTHING IN THE BOX';
  el.innerHTML = `<div class="app">
    <div class="pg${re ? '' : ' enter'}" data-scroll>
      <p class="eb">${summary}</p><h1 class="ttl">My meds</h1>
      ${act.length ? `<div class="mlist">${act.map(card).join('')}</div><a class="addlid sq" href="#/add" data-fid="addlid">+ Add a lid</a>`
        : `<div class="emptybox${re ? '' : ' rise'}"><svg width="120" height="70" viewBox="0 0 120 70" aria-hidden="true"><rect x="8" y="26" width="104" height="38" rx="8" fill="#08111D" stroke="#5B6E8E" stroke-width="2.5"/><path d="M34 28v34M60 28v34M86 28v34" stroke="#2A3D5A" stroke-width="2"/><path d="M8 26 L4 6 L30 4 L34 26" fill="#F2774E" stroke="#0E1B2C" stroke-width="2"/></svg>
          <p class="emptybox__t">Not a single lid yet.</p><p class="emptybox__x">Each medication gets its own lid colour and its own row in the box.</p>
          <a class="pb pb--block sq" href="#/add" data-fid="first">Fill your first lid</a></div>`}
      ${grad.length ? `<h2 class="eb sec">EMPTIED</h2><p class="sec__x">Courses that are done. Their lids stay shut for good.</p>${grad.map(gradCard).join('')}<p class="fine">Their history stays in Stats until you clear them.</p>` : ''}
    </div>${nav('meds', !re)}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, m = core.medById(id); if (!m) return;
    const redraw = focusSel => { ctx.go('#/meds'); if (focusSel) el.querySelector(focusSel)?.focus(); };
    if (t.dataset.act === 'nap') {
      core.setPaused(id, !m.paused);
      ctx.toast(m.paused ? `${m.name} is napping. No alarms until you wake it.` : `${m.name} is back in the box.`);
    } else if (t.dataset.act === 'ask') { MEDS.confirm = id; redraw(`[data-fid="keep-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'keep') { MEDS.confirm = null; redraw(`[data-fid="ask-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'remove') {
      MEDS.confirm = null;
      const cardEl = t.closest('[data-med]');
      const done = () => { core.removeMed(id); ctx.toast(`${m.name} is out of the box.`); el.querySelector('[data-fid="addlid"]')?.focus({ preventScroll: true }); };
      if (rm() || !cardEl) return done();
      const h = cardEl.offsetHeight;
      cardEl.style.overflow = 'hidden';
      cardEl.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0, marginTop: '0px', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px', borderWidth: '0px', transform: 'scale(.92)' }],
        { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(done, done);
    }
  });
});

// =====================================================================
// L05 STATS
// =====================================================================
const STATS = { wk: true, prevI: 0 };
function bestStreak(now = new Date()) {
  let best = 0, run = 0;
  for (let i = 119; i >= 0; i--) {
    const r = core.dayStats(core.addDays(now, -i), now);
    if (!r.total) continue;
    if (r.taken === r.total) { run++; best = Math.max(best, run); } else if (i > 0) run = 0;
  }
  best = Math.max(best, core.streak(now), ui.best || 0);
  if (best !== ui.best) { ui.best = best; saveUi(); }
  return best;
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
    const now = new Date(), wk = STATS.wk, idx = (now.getDay() + 6) % 7, mon = core.addDays(now, -idx);
    const R = core.rangeStats(wk ? idx + 1 : 21 + idx + 1, now);
    const tdoses = todayModel(now), todayAll = tdoses.C, todayMiss = tdoses.doses.some(d => d.st === 'missed' || d.st === 'skipped');
    let bars;
    if (wk) {
      bars = [0, 1, 2, 3, 4, 5, 6].map(i => {
        const date = core.addDays(mon, i), isT = i === idx, fut = i > idx, letter = DAY_FULL[date.getDay()][0], full = DAY_FULL[date.getDay()];
        if (fut) return { letter, aria: `${full}: still to come`, fut: true };
        const r = R.rows[i];
        if (isT) return { letter, isT, taken: r.taken, total: todayAll, miss: todayMiss, aria: `${full} (today): ${todayAll ? `${r.taken} of ${todayAll} taken so far` : 'no doses'}` };
        return { letter, taken: r.taken, total: r.total, miss: r.taken < r.total, aria: `${full}: ${r.total ? `${r.taken} of ${r.total} taken` : 'no doses'}` };
      });
    } else {
      bars = [0, 1, 2, 3].map(w => {
        const rows = R.rows.slice(w * 7, w * 7 + 7), isT = w === 3;
        const start = core.addDays(mon, (w - 3) * 7), label = start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
        const taken = rows.reduce((a, r) => a + r.taken, 0);
        let total = rows.reduce((a, r) => a + r.total, 0);
        const miss = rows.some((r, j) => (isT && j === rows.length - 1) ? todayMiss : r.taken < r.total);
        if (isT) total += todayAll - (rows[rows.length - 1]?.total || 0);
        return { letter: label, wide: true, isT, taken, total, miss, aria: `Week of ${label}: ${total ? `${taken} of ${total} taken${isT ? ' so far' : ''}` : 'no doses'}` };
      });
    }
    const rate = R.rate === null ? null : Math.round(R.rate * 100);
    const later = todayAll > (R.rows[R.rows.length - 1]?.total || 0);
    const st = core.streak(now), best = bestStreak(now);
    const per = core.perMed(R.rows.length, now);
    const prn = core.S.meds.filter(m => m.mode === 'asneeded');
    const i = wk ? 0 : 1;
    el.innerHTML = `<div class="app"><div class="pg${anim === 'intro' ? ' enter' : ''}" data-scroll>
      <p class="eb">HOW THE BOX IS DOING</p><h1 class="ttl">Stats</h1>
      <div class="seg" role="group" aria-label="Period" data-seg="period" style="--n:2;--i:${fromI ?? i};margin-top:12px"><span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" data-v="wk" data-fid="pwk" aria-pressed="${wk}">This week</button><button type="button" data-v="m" data-fid="pm" aria-pressed="${!wk}">Last 4 weeks</button></div>
      <div class="scards">
        <div class="scard scard--cream on-cream${anim ? ' rise' : ''}"><p class="eb eb--cream">LIDS POPPED</p>
          <p class="big" data-rate>${rate === null ? '–' : (anim && !rm() ? '0%' : rate + '%')}</p>
          <p class="scard__x">${R.total ? `${R.taken} of ${R.total} due doses popped.${later ? ' Later today does not count yet.' : ''}` : 'Your first popped lid starts the score.'}</p></div>
        <div class="scard${anim ? ' rise' : ''}" style="animation-delay:60ms"><p class="eb">STREAK</p>
          <p class="big">${plural(st, 'day')}</p>
          <p class="scard__x scard__x--dk">Every lid, every day. Best so far: ${best}.</p></div>
      </div>
      <section class="chart${anim ? ' rise' : ''}" style="animation-delay:120ms" aria-label="${wk ? 'Doses taken per day this week' : 'Doses taken per week, last 4 weeks'}">
        <div class="bars">${bars.map((b, j) => {
          const has = !b.fut && b.total > 0, v = has ? Math.min(1, b.taken / b.total) : 0, full = has && b.taken >= b.total;
          return `<div class="barc" role="img" aria-label="${E(b.aria)}">
            <div class="barw">${full ? `<span class="bar__lid${anim && !rm() ? ' pop' : ''}" style="animation-delay:${j * 70 + 600}ms"></span>` : ''}<div class="bar${b.wide ? ' bar--wide' : ''}${b.fut || !b.total ? ' bar--future' : ''}">${v > 0 ? `<span class="bar__fill${b.miss ? ' bar__fill--missed' : ''}${full ? '' : ' bar__fill--part'}${anim && !rm() ? ' grow' : ''}" style="--v:${Math.round(v * 1e4) / 1e4};animation-delay:${j * 70}ms"></span>` : ''}</div></div>
            <span class="bar__d${b.isT ? ' is-today' : ''}" aria-hidden="true">${E(b.letter)}</span><span class="bar__v" aria-hidden="true">${b.fut ? '' : has ? `${b.taken}/${b.total}` : '–'}</span></div>`;
        }).join('')}</div>
        <div class="legend" aria-hidden="true"><span><i></i>All popped</span><span><i class="lg--miss"></i>Some missed</span><span><i class="lg--fut"></i>Still to come</span></div>
      </section>
      <h2 class="eb sec">BY MEDICATION</h2>
      ${per.length ? per.map((p, j) => { const v = p.total ? p.taken / p.total : 0; return `<div class="pm">
          <div class="pm__top" aria-hidden="true"><b>${E(p.med.name)}</b><span>${p.taken}/${p.total}</span></div>
          <div class="hbar" role="img" aria-label="${E(`${p.med.name}: ${p.taken} of ${p.total} taken`)}">${v > 0 ? `<span class="hbar__fill${v < 1 ? ' hbar__fill--part' : ''}${anim && !rm() ? ' grow' : ''}" style="--v:${Math.round(v * 1e4) / 1e4};--c:${E(p.med.color)};animation-delay:${300 + j * 80}ms"></span>` : ''}</div></div>`; }).join('')
        : '<p class="help">Nothing counted yet. Doses show up here once they are due.</p>'}
      ${prn.length ? `<p class="prnnote"><i class="swatch" style="--c:${E(prn[0].color)}" aria-hidden="true"></i><span><b>${E(andList(prn.map(m => m.name)))} ${prn.length > 1 ? 'are' : 'is'} as needed</b>, so ${prn.length > 1 ? "they aren't" : "it isn't"} scored. Taking fewer is never a miss.</span></p>` : ''}
      <p class="fine">Counted on this phone only. Nobody else sees your score.</p>
    </div>${nav('stats', anim === 'intro')}</div>`;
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
// L06 SETTINGS + first-run WELCOME + THEMES
// =====================================================================
const SET = { howOpen: false, confirm: null, file: null, calOpen: false };
function setupState() {
  const perm = core.notifPermission();
  return { perm, notif: perm === 'granted', installed: ctx.standalone() || !!ui.installed, tested: !!ui.tested };
}
function setupHtml() {
  const s = setupState(), done = [s.notif, s.installed, s.tested], n = done.filter(Boolean).length;
  let p1, b1 = '';
  if (s.perm === 'granted') p1 = 'Reminders are on. Your phone and browser still have the final say, so Pillbell rings loudest while it is open.';
  else if (s.perm === 'default') { p1 = 'Lets the box ring when Pillbell is closed. Honest note: your phone and browser have the final say.'; b1 = `<button class="b b--pop sq" data-act="notif" data-fid="notif">Allow</button>`; }
  else if (s.perm === 'denied') p1 = "Notifications are blocked. Turn them on in your browser's site settings; until then Pillbell rings while it is open.";
  else p1 = ctx.isIOS && !ctx.standalone() ? 'On iPhone, reminders need Pillbell on your home screen. Do step 2 first, then open Pillbell from its icon.' : "This browser can't show notifications, so Pillbell rings while it is open.";
  let p2 = 'Opens like an app and rings more reliably.', b2 = '', steps = '';
  if (ctx.standalone()) p2 = 'Pillbell is on your home screen. Nice.';
  else {
    b2 = `${ctx.canInstall() ? `<button class="b b--pop sq" data-act="install" data-fid="install">Install</button>` : ''}
      <button class="b sq" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}">${SET.howOpen ? 'Hide steps' : 'Show me how'}</button>
      ${s.installed ? '' : `<button class="b sq" data-act="didit" data-fid="didit">I did it</button>`}`;
    if (SET.howOpen) steps = `<ol class="steps"><li>iPhone: tap Share, then Add to Home Screen.</li><li>Android: tap the browser menu, then Install app.</li></ol>`;
  }
  const step = (no, h, tag, ok, p, extra, btns) => `<div class="step"><span class="step__n" aria-hidden="true">${no}</span><div class="step__b">
    <div class="step__h"><h3>${h}</h3>${ok ? `<span class="tag tag--mint stamp">${tag}</span>` : ''}</div><p>${p}</p>${extra}${btns ? `<div class="btns">${btns}</div>` : ''}</div></div>`;
  return `<section class="setup on-cream" aria-labelledby="su-h">
    <div class="setup__hd"><h2 class="eb eb--cream" id="su-h">GETTING SET UP</h2><span class="setup__n">${n} of 3</span>
      <span class="minilids" aria-hidden="true">${done.map(d => `<i class="${d ? 'op' : ''}"></i>`).join('')}</span></div>
    ${step(1, 'Allow reminders', 'ON', s.notif, p1, '', b1)}
    ${step(2, 'Put Pillbell on your home screen', 'DONE', s.installed, p2, steps, b2)}
    ${step(3, 'Test the ding', 'HEARD IT', s.tested, 'Hear it once now, so your next dose is not a surprise.', '',
      `<button class="b sq" data-act="ding" data-fid="ding"><span class="dingic" data-dingic>${I.bell}</span>Ding me now</button><button class="b sq" data-act="fullalarm" data-fid="fullalarm">See the full alarm</button>`)}
  </section>`;
}
async function setupAction(act, redraw) {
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
    const was = ui.tested; ui.tested = true; saveUi();
    if (!was) redraw('ding');
    replay(document.querySelector('[data-dingic]'), 'ding');
  } else if (act === 'fullalarm') { ui.tested = true; saveUi(); core.testAlarm(); }
  else return false;
  return true;
}
const PRIVACY = `<div class="privacy">${I.lock}<div><b>Everything stays on this phone.</b><span>No account, no cloud, no tracking.</span></div></div>
  <p class="fine">Pillbell is a reminder, not medical advice. Follow your prescriber's instructions.</p>`;

const pageSettings = page('settings', (el, arg, re) => {
  let alive = true;
  if (!re) { SET.confirm = null; SET.file = null; }
  function draw(intro, focusFid) {
    if (!alive) return;
    const S = core.S.settings, theme = ctx.THEMES.find(t => t.id === S.theme) || ctx.THEMES[0];
    const conf = SET.confirm;
    el.innerHTML = `<div class="app"><div class="pg${intro ? ' enter' : ''}" data-scroll>
      <h1 class="ttl">Settings</h1>
      ${setupHtml()}
      <h2 class="eb sec">ALARM</h2>
      <div class="card">
        <div class="sr"><span class="ic">${I.bell}</span><div class="sr__b"><h3>Alarm sound</h3><p>Tap one to hear it.</p>
          <div class="btns" role="group" aria-label="Alarm sound">${Object.entries(core.SOUNDS).map(([id, s]) => `<button class="b sq${S.sound === id ? ' b--on' : ''}" data-act="sound" data-v="${id}" data-fid="snd-${id}" aria-pressed="${S.sound === id}">${E(s.name)}</button>`).join('')}</div></div></div>
        <div class="sr"><span class="ic">${I.snooze}</span><div class="sr__b"><h3>Snooze length</h3><p>How long "more minutes" waits.</p>
          <div class="btns btns--even" role="group" aria-label="Snooze length">${[5, 10, 15, 30].map(n => `<button class="b sq${S.snooze === n ? ' b--on' : ''}" data-act="snooze" data-v="${n}" data-fid="snz-${n}" aria-pressed="${S.snooze === n}">${n} min</button>`).join('')}</div></div></div>
      </div>
      <h2 class="eb sec">BACKUP ALARM</h2>
      <div class="card"><div class="sr"><span class="ic">${I.cal}</span><div class="sr__b"><h3>Add all doses to your calendar</h3>
        <p>A .ics file for your calendar app. Calendar alerts still ring when the phone is locked, even when Pillbell's own alarm can't.</p>
        <div class="btns"><button class="b b--pop sq" data-act="ics" data-fid="ics">Get the calendar file</button></div>
        <details class="calhelp"${SET.calOpen ? ' open' : ''} data-calhelp>
          <summary data-fid="calhelp"><span>Keep it in its own calendar</span>${I.chev}</summary>
          <div class="calhelp__b">
            <p>Every event is labelled Pillbell, so one search finds them all.</p>
            <h4>IPHONE</h4>
            <p>In Calendar, tap Calendars, Add Calendar, name it Pillbell. Open the file, tap Add All and choose Pillbell. To remove everything, delete that calendar.</p>
            <h4>ANDROID</h4>
            <p>On calendar.google.com: Settings, Add calendar, Create new calendar named Pillbell. Then Import &amp; export, pick the file and choose Pillbell. Set that calendar's default notification to 0 minutes so each dose alerts you. To remove everything, delete that calendar.</p>
            <p class="calhelp__tip">Changed your meds? Delete the Pillbell calendar and import the new file.</p>
          </div>
        </details></div></div></div>
      <h2 class="eb sec">YOUR DATA</h2>
      <div class="card">
        <div class="sr"><span class="ic">${I.down}</span><div class="sr__b"><h3>Save a backup file</h3><p>Keep it safe, or carry the box to a new phone.</p>
          <div class="btns"><button class="b sq" data-act="export" data-fid="export">Save backup</button></div></div></div>
        <div class="sr"><span class="ic">${I.up}</span><div class="sr__b"><h3>Restore a backup file</h3><p>Replaces the meds and history on this phone.</p>
          ${conf === 'import' && SET.file ? `<div class="confirm on-cream" role="alert"><p>Replace ${plural(core.S.meds.length, 'medication')} and all history with "${E(SET.file.name)}"? This can't be undone.</p>
            <div class="confirm__acts"><button class="b sq" data-act="cancel" data-fid="keepmine">Keep mine</button><button class="b b--danger-fill sq" data-act="doimport" data-fid="doimport">Replace</button></div></div>`
            : `<div class="btns"><button class="b sq" data-act="import" data-fid="import">Restore backup</button></div>`}
          <input type="file" accept="application/json,.json" data-file hidden></div></div>
        <div class="sr"><span class="ic ic--danger">${I.trash}</span><div class="sr__b"><h3>Erase everything</h3><p>Every medication, the history and these settings.</p>
          ${conf === 'wipe' ? `<div class="confirm on-cream" role="alert"><p>Empty the whole box? This can't be undone. Save a backup first if you might want it back.</p>
            <div class="confirm__acts"><button class="b sq" data-act="cancel" data-fid="keepall">Keep it all</button><button class="b b--danger-fill sq" data-act="dowipe" data-fid="dowipe">Erase</button></div></div>`
            : `<div class="btns"><button class="b b--danger sq" data-act="wipe" data-fid="wipe">Erase everything</button></div>`}</div></div>
      </div>
      <h2 class="eb sec">LOOK</h2>
      <a class="card linkrow sq" href="#/themes" data-fid="themes"><span class="ic">${I.box}</span><span class="sr__b"><b>Theme</b><span>${E(theme.name)}. Pick the look you like.</span></span><span class="tag tag--pop">IN USE</span></a>
      ${PRIVACY}
    </div>${nav('settings', intro)}</div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.querySelector('[data-calhelp]').addEventListener('toggle', e => { SET.calOpen = e.target.open; });
    r.querySelector('[data-file]').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      SET.file = f; SET.confirm = 'import'; draw(false, 'keepmine');
    });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, f => draw(false, f))) return;
      if (act === 'sound') { core.setSetting('sound', t.dataset.v); if (!core.ringing.length) core.startSound(3, t.dataset.v); }
      else if (act === 'snooze') core.setSetting('snooze', Number(t.dataset.v));
      else if (act === 'ics') { if (core.exportIcs()) ctx.toast('Calendar file saved. Open it to add the doses.'); else ctx.toast('Nothing to add yet. Fill a lid first.'); }
      else if (act === 'export') { core.exportBackup(); ctx.toast('Backup saved to your downloads.'); }
      else if (act === 'import') { const f = r.querySelector('[data-file]'); f.value = ''; f.click(); }
      else if (act === 'cancel') { const was = SET.confirm; SET.confirm = null; SET.file = null; draw(false, was === 'wipe' ? 'wipe' : 'import'); }
      else if (act === 'doimport') {
        const f = SET.file; SET.confirm = null; SET.file = null;
        try {
          await core.importBackup(f);
          core.setSetting('onboarded', true);
          ctx.toast(`Backup restored: ${plural(core.S.meds.length, 'medication')}.`);
          if (core.S.settings.theme !== 'lidbox') ctx.setTheme(core.S.settings.theme);
        } catch (err) { ctx.toast("That file isn't a Pillbell backup."); draw(false, 'import'); }
      } else if (act === 'wipe') { SET.confirm = 'wipe'; draw(false, 'keepall'); }
      else if (act === 'dowipe') {
        SET.confirm = null; ui = {}; saveUi(); core.wipe();
        // wipe() resets the theme setting too; keep wearing this box
        core.setSetting('theme', 'lidbox');
        ctx.toast('Everything erased. Fresh box.'); ctx.go('#/welcome');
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
      <h1 class="ttl">Quick setup</h1>
      <p class="sub">Three lids to pop and the box is ready to remind you.</p>
      ${setupHtml()}
      ${PRIVACY}
    </div>
    <footer class="wfoot"><a class="pb pb--block sq" href="#/add" data-act="first" data-fid="first">Fill your first lid</a>
      <button class="skip" data-act="skip" data-fid="skip">Skip for now</button></footer></div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, f => draw(false, f))) return;
      if (act === 'first' || act === 'skip') { e.preventDefault(); core.setSetting('onboarded', true); ctx.go(act === 'first' ? '#/add' : '#/today'); }
    });
  }
  draw(!re);
  return { destroy() { alive = false; if (!core.ringing.length) core.stopSound(); } };
});

const pageThemes = page('themes', (el, arg, re) => {
  const cur = core.S.settings.theme;
  el.innerHTML = `<div class="app"><div class="pg${re ? '' : ' enter'}" data-scroll>
    <div class="backhd"><a class="xbtn sq" href="#/settings" aria-label="Back to Settings" data-fid="back">${I.back}</a><h1 class="ttl">Themes</h1></div>
    <p class="sub">Same pills, same alarms, a different box. Your data stays as it is.</p>
    ${ctx.THEMES.map((t, i) => {
      const sw = t.swatch || [], on = t.id === cur || (!ctx.THEMES.some(x => x.id === cur && x.ready) && i === 0);
      return `<article class="tc${on ? ' tc--cur' : ''}${re ? '' : ' rise'}" style="animation-delay:${i * 60}ms"${on ? ' aria-current="true"' : ''}>
        <div class="tc__ph" aria-hidden="true" style="background:${E(sw[0] || '#fff')}"><i class="t1" style="background:${E(sw[1] || '#000')}"></i><i class="t2" style="background:${E(sw[2] || '#888')}"></i>
          <i class="t3" style="background:${E(sw[3] || '#ccc')}"></i><i class="t4" style="background:${E(sw[4] || '#eee')}"></i></div>
        <div class="tc__b"><h2>${E(t.name)}</h2><p>${E(t.tagline || '')}</p>
          ${on ? '<span class="tag tag--pop">IN USE</span>' : t.ready
            ? `<button class="b b--pop sq" data-act="wear" data-id="${E(t.id)}" data-fid="wear-${E(t.id)}">Wear this one</button>`
            : `<button class="b b--soon" disabled aria-disabled="true">Coming soon</button>`}</div>
      </article>`;
    }).join('')}
  </div>${nav('settings', !re)}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act="wear"]'); if (!t) return;
    ctx.setTheme(t.dataset.id);
    ctx.toast('New look on.');
  });
});

// =====================================================================
// L03 ALARM (inside #ring)
// =====================================================================
let ringObs = null;
function clearResult() { document.querySelectorAll('.al-result').forEach(n => n.remove()); }
function showResult(title, text, open) {
  clearResult();
  const r = document.createElement('div');
  r.className = 'al-result'; r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-label', title);
  r.innerHTML = `<div class="al-result__in" role="status">
    <svg width="120" height="92" viewBox="0 0 120 92" aria-hidden="true"><rect x="14" y="40" width="92" height="44" rx="10" fill="#0E1B2C" stroke="#F1E6CF" stroke-width="3"/><path d="${open ? 'M14 40 L4 8 L92 2 L106 40' : 'M14 40 L18 28 L102 28 L106 40'}" fill="#F2774E" stroke="#0E1B2C" stroke-width="2.5"/></svg>
    <p class="al-result__t">${E(title)}</p><p class="al-result__x">${E(text)}</p></div>
    <button class="al-result__back sq" data-back>Back to today</button>`;
  setMeta(META_ALARM);
  let tm;
  const close = goToday => { clearTimeout(tm); r.remove(); setMeta(META); if (goToday) ctx.go('#/today'); };
  r.querySelector('[data-back]').addEventListener('click', () => close(true));
  r.addEventListener('keydown', e => { if (e.key === 'Escape') close(false); });
  document.body.append(r);
  r.querySelector('[data-back]').focus();
  tm = setTimeout(() => { if (r.isConnected) close(false); }, 8000);
}
function alarmBox(color) {
  const day = (new Date().getDay() + 6) % 7;
  const lids = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const x = 28 + i * 24, w = i === 6 ? 20 : 22;
    return i === day ? '' : `<rect x="${x}" y="40" width="${w}" height="12" rx="3"/>`;
  }).join('');
  const lx = 28 + day * 24, lw = day === 6 ? 20 : 22;
  return `<svg class="box" width="220" height="120" viewBox="0 0 220 120" aria-hidden="true">
    <path class="wave" d="M14 40a40 40 0 0 0 0 44M196 40a40 40 0 0 1 0 44" fill="none" stroke="#F1E6CF" stroke-width="3" stroke-linecap="round"/>
    <path class="wave wave2" d="M4 30a56 56 0 0 0 0 64M206 30a56 56 0 0 1 0 64" fill="none" stroke="#F1E6CF" stroke-width="3" stroke-linecap="round"/>
    <rect x="26" y="52" width="168" height="56" rx="10" fill="#0E1B2C" stroke="#F1E6CF" stroke-width="3"/>
    <path d="M50 56v48M74 56v48M98 56v48M122 56v48M146 56v48M170 56v48" stroke="#2A3D5A" stroke-width="2"/>
    <g class="box__pills"><ellipse cx="${lx + 10}" cy="88" rx="8" ry="4.5" fill="${E(color)}"/><ellipse cx="${lx + 12}" cy="78" rx="6" ry="3.5" fill="#F1E6CF"/></g>
    <g fill="#F1E6CF" stroke="#0E1B2C" stroke-width="2">${lids}</g>
    <rect class="box__lid" x="${lx}" y="40" width="${lw}" height="12" rx="3" fill="#F2774E" stroke="#0E1B2C" stroke-width="2" style="transform-origin:${lx + 4}px 44px"/>
  </svg>`;
}
function alarm(el, c, items) {
  bind(c);
  clearResult();
  HOLD.open?.cancel();
  const list = (items || []).filter(Boolean).map(it => {
    // would logging this dose now break a limit? (HOLD UP strip + the sheet on Gulped it)
    const k = !it.test && guarded(it.med) ?core.checkTake(it.med.id, { skipKey: it.key }) : null;
    return { ...it, hold: k && !k.ok ? k : null };
  });
  if (!list.length) return;
  const n = list.length, test = list.every(i => i.test), first = list[0];
  const snoozeMin = core.S.settings.snooze;
  const shown = list.slice(0, 3);
  setMeta(META_ALARM);
  el.innerHTML = `<div class="al ring${first.hold ? ' al--hold' : ''}">
    <p class="al__eb">PSST. IT'S PILL O'CLOCK</p>
    <p class="al__time">${E(first.time)}</p>
    ${alarmBox(first.med.color)}
    <div class="al__cards">${shown.map((it, i) => {
      const sub = [it.test ? it.med.dose : core.doseText(it.med), it.med.note].filter(Boolean).join(', ');
      const H = i === 0 && n === 1 ? 'h1' : 'h2';
      let hold = '';
      if (it.hold) {
        const k = it.hold, mx = k.problems.find(p => p.type === 'max'), gp = k.problems.find(p => p.type === 'gap'), ap = k.problems.find(p => p.type === 'apart');
        const txt = mx ? `That would make ${amt(mx.after, k.unit)} in 24 h, over your ${amt(mx.max, k.unit)} max.`
          : gp ? `Only ${durText(Math.max(1, (Date.now() - gp.last) / 60e3))} since the last one. Your gap is ${core.gapText(gp.gap)}.`
          : ap ? `You logged ${ap.other} at ${core.hm(new Date(ap.last))}. Keep them ${core.gapText(ap.gap)} apart.`
          : 'Over your limit right now.';
        hold = `<p class="al__hold" id="al-hold-${i}"><b>HOLD UP </b>${E(txt)}</p>`;
      }
      return `<div class="al__card on-cream"><i class="swatch" style="--c:${E(it.med.color)}" aria-hidden="true"></i><div class="al__cb">
        <${H} class="al__name${it.med.name.length > 24 ? ' al__name--long' : ''}">${E(it.med.name)}</${H}>${sub || n > 1 ? `<p class="al__sub">${E([sub, n > 1 ? it.time : ''].filter(Boolean).join(' · '))}</p>` : ''}${hold}</div></div>`;
    }).join('')}${n > 3 ? `<p class="al__more">+ ${n - 3} more ${n - 3 === 1 ? 'lid' : 'lids'} in this round</p>` : ''}</div>
    <div class="al__acts">
      <button class="al__gulp sq" data-act="gulp"${shown.some(i => i.hold) ? ` aria-describedby="${shown.map((it, i) => it.hold ? `al-hold-${i}` : '').filter(Boolean).join(' ')}"` : ''}>${n > 1 ? `Gulped all ${n}` : 'Gulped it'}</button>
      <div class="al__row"><button class="sq" data-act="snooze">${snoozeMin} more minutes</button><button class="sq" data-act="skip">${n > 1 ? 'Skip these' : 'Skip this one'}</button></div>
    </div>
  </div>`;
  el.setAttribute('aria-label', test ? 'Test ding' : `Pill o'clock: ${list.map(i => i.med.name).join(', ')}`);
  ringObs?.disconnect();
  ringObs = new MutationObserver(() => { if (el.hidden) { ringObs.disconnect(); ringObs = null; if (!document.querySelector('.al-result')) setMeta(META); } });
  ringObs.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  const box = el.querySelector('.al');
  // Take doses off the ringing list without logging them: they stay on today's box and do not ring again.
  const release = keys => { core.snooze(keys); keys.forEach(k => { delete core.S.snooze[k]; }); core.save(); };
  const one = i => `${i.med.name} ${i.time}`;
  box.addEventListener('click', async e => {
    const t = e.target.closest('[data-act]'); if (!t || HOLD.open) return;
    box.classList.remove('ring');
    if (t.dataset.act === 'gulp') {
      const held = list.filter(i => i.hold), ok = list.filter(i => !i.hold);
      if (!held.length) {
        list.forEach(i => core.answer(i.key, 'taken'));
        if (test) showResult("That's the ding.", 'Test done. Nothing was logged.', true);
        else showResult('Lid popped. Nice.', n > 1 ? `All ${n} lids popped. Back to your day.` : `${one(first)} is in the box as taken.`, true);
        return;
      }
      core.stopSound(); navigator.vibrate?.(0);   // the user has responded
      const mixed = ok.length > 0;
      const v = await holdSheet({ items: held.map(i => ({ med: i.med, c: i.hold })), inertEl: box, opener: t,
        primary: mixed ? `Log the other ${ok.length}` : 'Not now', secondary: n > 1 ? `Log all ${n} anyway` : 'Log it anyway' });
      if (!core.ringing.some(k => list.some(i => i.key === k))) return;   // answered elsewhere meanwhile
      const heldWhat = held.length > 1 ? andList(held.map(one)) : one(held[0]);
      const now = core.hm(new Date());
      if (v === 'secondary') {
        list.forEach(i => core.answer(i.key, 'taken'));
        showResult(`Logged at ${now}.`, "Over your limit, as you chose. It is on today's box.", true);
      } else if (v === 'primary' && mixed) {
        ok.forEach(i => core.answer(i.key, 'taken'));
        release(held.map(i => i.key));
        showResult('Lid popped. Nice.', `${ok.length > 1 ? `${ok.length} lids popped` : `${one(ok[0])} is in the box as taken`}. ${heldWhat} ${held.length > 1 ? 'stay' : 'stays'} on today's box.`, true);
      } else if (!mixed) {
        release(held.map(i => i.key));
        showResult(held.length > 1 ? 'Holding those.' : 'Holding that one.', `${heldWhat} ${held.length > 1 ? 'stay' : 'stays'} on today's box. Nothing was logged.`, false);
      }
      // mixed + Escape / scrim: back on the alarm screen, nothing logged yet
    } else if (t.dataset.act === 'snooze') {
      const back = core.hm(new Date(Date.now() + snoozeMin * 60e3));
      core.snooze();
      showResult('Snoozing.', test ? 'Test done. Nothing was logged.' : `Back at ${back} with the same rattle.`, false);
    } else if (t.dataset.act === 'skip') {
      core.skip();
      showResult('Skipped.', test ? 'Test done. Nothing was logged.' : `No judgement here. ${n > 1 ? 'Those lids stay' : 'The lid stays'} shut on today.`, false);
    }
  });
  requestAnimationFrame(() => el.querySelector('.al__gulp')?.focus({ preventScroll: true }));
}

// ---------- leave animation (main.js awaits it before drawing the next page) ----------
function leave(el, from) {
  if (rm()) return Promise.resolve();
  const sheet = (from === 'add' || from === 'edit') && el.querySelector('.sheet');
  if (sheet) return sheet.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 240, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).finished.catch(() => {});
  const pg = el.querySelector('.app > .pg, .app > .td');
  if (!pg) return Promise.resolve();
  return pg.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
}

export default {
  id: 'lidbox',
  fonts: 'https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@400;500;700&display=swap',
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
