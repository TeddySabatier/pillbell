// Lidbox: a weekly pill organiser. Every dose is a compartment with a coloured lid that pops open.
// Source of truth for look, copy and motion: the designer's DESIGN-SPEC.md and artboards L01-L07.
// Behaviour mirrors the Gumball reference theme; only the look, copy and motion differ.
// Every visible text is L('English', 'Français'); the language is fixed at start-up.
import { L, lang, locale } from '../../js/i18n.js';

let core, ctx;
const bind = c => { ctx = c; core = c.core; };
const E = s => core.esc(s);
const rm = () => ctx.reduceMotion();
const MAIN = new Set(['today', 'meds', 'stats', 'settings', 'themes']);
const OPEN = new Set(['due', 'upcoming', 'missed']);
const COLOUR_NAMES = L({ '#FF9A52': 'Tangerine', '#FFD84A': 'Lemon', '#7CCBFF': 'Sky', '#B79CFF': 'Lilac', '#FF8FC7': 'Bubblegum', '#7FE0A8': 'Mint', '#FF6B6B': 'Cherry', '#FFFFFF': 'Chalk white' },
  { '#FF9A52': 'Mandarine', '#FFD84A': 'Citron', '#7CCBFF': 'Ciel', '#B79CFF': 'Lilas', '#FF8FC7': 'Barbe à papa', '#7FE0A8': 'Menthe', '#FF6B6B': 'Cerise', '#FFFFFF': 'Blanc craie' });
// Day names from Intl (2024-01-07 was a Sunday), capitalised: Sunday... / Dimanche...
const DAY_FULL = [0, 1, 2, 3, 4, 5, 6].map(i => { const s = new Date(2024, 0, 7 + i).toLocaleDateString(locale(), { weekday: 'long' }); return s[0].toUpperCase() + s.slice(1); });

// Small UI memory that is not app data (box cleared today, best streak, installed...). Never leaves the phone.
const LS = 'pillbell.lidbox.ui';
let ui = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const saveUi = () => { try { localStorage.setItem(LS, JSON.stringify(ui)); } catch (e) { /* private mode */ } };

// ---------- helpers ----------
function replay(el, cls) { if (!el || rm()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(s + 'T00:00').toLocaleDateString(locale(), o);
const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
// English plural or French plural (French: singular for 0 and 1)
const P = (n, w, p, fw, fp) => L(plural(n, w, p), `${n} ${n <= 1 ? fw : fp || fw + 's'}`);
function nextFrame(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); }
const weekday = d => DAY_FULL[d.getDay()];
function dayWord(date, now = new Date()) {
  const a = core.ymd(date), t = core.ymd(now), tm = core.ymd(core.addDays(now, 1));
  if (a === t) return L('today', 'aujourd’hui');
  if (a === tm) return L('tomorrow', 'demain');
  return L(date.toLocaleDateString('en-GB', { weekday: 'short' }), DAY_FULL[date.getDay()].toLowerCase());
}
const andList = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')}${L(' and ', ' et ')}${a[a.length - 1]}`;
let live = null;
function say(msg) {
  if (!live || !live.isConnected) { live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); document.body.append(live); }
  live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30);
}
// Hero names: Bebas, scaled down until the longest word fits, then they wrap.
let measureCanvas = null;
function fitName(el, min = 24) {
  if (!el || !el.isConnected) return;
  const cs = getComputedStyle(el), words = el.textContent.trim().split(/\s+/);
  // the text box, not the padding kept clear for the hero illustration
  const box = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); if (box <= 0) return;
  measureCanvas = measureCanvas || document.createElement('canvas');
  const g = measureCanvas.getContext('2d');
  // start from the design size (44 / 32), even if this runs before the theme sheet has applied
  let size = parseFloat(el.dataset.size) || (el.classList.contains('hero__name--m') ? 32 : 44);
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
const numRaw = n => String(Math.round(n * 1000) / 1000);   // for attributes: always a decimal point
const num = n => L(numRaw(n), numRaw(n).replace('.', ','));   // on screen: decimal comma in French
const unitWord = u => L(COUNTABLE.includes(u) ? u + 's' : u, core.unitLabel(u, 2));
const UNIT_LONG = L({ mg: 'milligrams', mcg: 'micrograms', g: 'grams', ml: 'millilitres', IU: 'international units' },
  { mg: 'milligrammes', mcg: 'microgrammes', g: 'grammes', ml: 'millilitres', IU: 'unités internationales' });
const unitLong = u => UNIT_LONG[u] || unitWord(u);
const amt = (n, u) => core.amountText(n, u);
const limText = m => core.limitText(m).replace(' a day', '/day').replace(' par jour', '/jour');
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
const nothingText = c => L(`Nothing logged. ${hasMax(c) ? 'Room again at' : 'Next one OK from'} ${clockAt(c.nextOk)}.`,
  `Rien de noté. ${hasMax(c) ? 'De la place à' : 'La suivante dès'} ${clockAt(c.nextOk)}.`);
// Any limit that checkTake can trip: max, gap, or a keep-apart rule from either side.
const guarded = m => !!m && (core.hasLimits(m) || core.apartRules(m.id).length > 0);

function holdFacts(c) {
  return c.problems.map(p => {
    const fact = (k, html) => `<div class="hold__fact"><span class="hold__k">${k}</span><span>${html}</span></div>`;
    if (p.type === 'max') return fact('MAX', L(`That would make <b>${E(amt(p.after, c.unit))}</b> in 24 h. Your max is <b>${E(amt(p.max, c.unit))}</b>.`,
      `Ça ferait <b>${E(amt(p.after, c.unit))}</b> sur 24 h. Ton max, c’est <b>${E(amt(p.max, c.unit))}</b>.`));
    if (p.type === 'gap') return fact(L('GAP', 'ÉCART'), L(`Last one was ${isToday(p.last) ? 'at' : 'yesterday at'} <b>${core.hm(new Date(p.last))}</b>. Your gap is <b>${core.gapText(p.gap)}</b>, so next from <b>${clockAt(p.next)}</b>.`,
      `La dernière, c’était ${isToday(p.last) ? 'à' : 'hier à'} <b>${core.hm(new Date(p.last))}</b>. Ton écart est de <b>${core.gapText(p.gap)}</b>, donc la suivante dès <b>${clockAt(p.next)}</b>.`));
    if (p.type === 'apart') return fact(L('APART', 'DUO'), L(`You logged <b>${E(p.other)}</b> ${isToday(p.last) ? 'at' : 'yesterday at'} <b>${core.hm(new Date(p.last))}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart, so next from <b>${clockAt(p.next)}</b>.`,
      `Tu as noté <b>${E(p.other)}</b> ${isToday(p.last) ? 'à' : 'hier à'} <b>${core.hm(new Date(p.last))}</b>. Garde <b>${core.gapText(p.gap)}</b> entre les deux, donc la suivante dès <b>${clockAt(p.next)}</b>.`));
    return '';
  }).join('');
}
const HOLD = { open: null };
const BOX_LOCK = `<svg class="hold__box" width="72" height="66" viewBox="0 0 72 66" aria-hidden="true"><rect x="6" y="28" width="60" height="34" rx="7" fill="#0E1B2C" stroke="#F1E6CF" stroke-width="3"/><path d="M26 30v30M46 30v30" stroke="#2A3D5A" stroke-width="2"/><g class="hold__lid"><rect x="6" y="18" width="60" height="12" rx="4" fill="#F2774E" stroke="#0E1B2C" stroke-width="2.5"/></g><rect x="29" y="24" width="14" height="14" rx="3" fill="#F2B84B" stroke="#0E1B2C" stroke-width="2.5"/><path d="M32 24v-4a4 4 0 0 1 8 0v4" fill="none" stroke="#0E1B2C" stroke-width="2.5"/></svg>`;
// items: [{med, c, time?}] (c = core.checkTake result). Resolves 'primary' | 'secondary' | 'dismiss'.
function holdSheet({ items, inertEl, opener, primary = L('Not now', 'Pas maintenant'), secondary = L('Log it anyway', 'Noter quand même') }) {
  HOLD.open?.cancel();
  return new Promise(done => {
    const many = items.length > 1;
    const html = `<div class="hold" role="alertdialog" aria-modal="true" aria-labelledby="hold-t" aria-describedby="hold-f">
      <div class="hold__scrim" data-act="dismiss"></div>
      <div class="hold__sheet on-cream">
        <div class="hold__hd">${BOX_LOCK}
          <div><p class="hold__eb">${L('OVER YOUR LIMIT', 'AU-DESSUS DE TA LIMITE')}</p><h2 class="hold__t" id="hold-t">${L('Hold that lid.', 'Minute, papillon.')}</h2>
            <p class="hold__sub">${L(`The box is keeping ${many ? 'these' : 'this one'} shut for now.`, `Le pilulier garde ${many ? 'ces cases fermées' : 'cette case fermée'} pour l’instant.`)}</p></div>
        </div>
        <div class="hold__body">
          <div id="hold-f">${items.map(({ med, c, time }) => `<div class="hold__grp"><p class="hold__med"><i class="swatch" style="--c:${E(med.color)}" aria-hidden="true"></i><span>${E([med.name, core.doseText(med)].filter(Boolean).join(' '))}${time ? L(`, due ${E(time)}`, `, prévue à ${E(time)}`) : ''}</span></p>
            ${holdFacts(c)}</div>`).join('')}</div>
          <p class="hold__fine">${L('These are the limits you set from the leaflet or your doctor. If your doctor told you otherwise, you can still log it.', 'Ce sont les limites que tu as notées d’après la notice ou ton médecin. Si ton médecin t’a dit autre chose, tu peux quand même la noter.')}</p>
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
  x: SV('<path d="M6 6l12 12M18 6L6 18"/>'),
  xs: SV('<path d="M6 6l12 12M18 6L6 18"/>', ' class="xs"'),
  back: SV('<path d="M15 5l-7 7 7 7"/>'),
  shield: SV('<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>'),
  lock: SV('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  clock: SV('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  bell: SV('<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>'),
  cal: SV('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  home: SV('<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-5h4v5"/>'),
  down: SV('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  up: SV('<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>'),
  trash: SV('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  box: SV('<rect x="3" y="11" width="18" height="9" rx="2"/><path d="M3 8l17-4"/>'),
  lang: SV('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'),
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
const crashHtml = () => `<div class="app"><div class="pg"><h1 class="ttl">${L('Oops.', 'Oups.')}</h1><p class="sub">${L('This page tripped over. Your data is safe.', 'Cette page a trébuché. Tes données sont à l’abri.')}</p><p style="margin-top:16px"><a class="pb" href="#/today">${L('Back to today', 'Retour à aujourd’hui')}</a></p></div></div>`;

const NAV = [['today', L('Today', 'Aujourd’hui'), '#/today'], ['meds', L('My meds', 'Mes médocs'), '#/meds'], ['add', L('Add', 'Ajouter'), '#/add'], ['stats', 'Stats', '#/stats'], ['settings', L('Settings', 'Réglages'), '#/settings']];
function nav(active, pop) {
  return `<nav class="nv${pop && !rm() ? ' nv--pop' : ''}" aria-label="${L('Main', 'Principal')}">${NAV.map(([id, label, href]) => id === 'add'
    ? `<a class="nv__add sq" href="${href}" aria-label="${L('Add a medication', 'Ajouter un médicament')}" data-fid="nav-add"><span>${I.plus}</span>${label}</a>`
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
    missed: doses.filter(d => d.st === 'missed'),
    allDone: counted.length > 0 && counted.every(d => d.st === 'taken') };
}
function prnModel(m, now) {
  const c = core.checkTake(m.id, { now: +now });
  const list = core.intakes(m.id).filter(x => x.t <= now && now - x.t < 864e5).reverse();   // newest first, rolling 24 h
  const max = m.amount && m.maxDay ? m.maxDay : 0;
  let st = null;
  if (guarded(m)) {
    if (c.ok) st = { k: 'go', text: L('Good to go', 'Feu vert') };
    else if (hasMax(c)) st = { k: 'max', text: L(`${c.used > max + 1e-9 ? 'Over your max' : 'Max reached'}. Room again at ${clockAt(c.nextOk, +now)}`, `${c.used > max + 1e-9 ? 'Au-dessus de ton max' : 'Max atteint'}. De la place à ${clockAt(c.nextOk, +now)}`) };
    else st = { k: 'wait', text: L(`Next one OK from ${clockAt(c.nextOk, +now)}`, `La suivante dès ${clockAt(c.nextOk, +now)}`) };
  }
  return { m, c, list, max, used: c.used, st, sig: [m.id, m.amount, m.unit, m.maxDay, m.minGap, list.map(x => x.t).join(','), st?.text].join('|') };
}
const sigOf = M => M.doses.map(d => d.key + d.st + (d.hold ? 'h' : '')).join() + '/' + core.S.meds.length + '/' + M.prn.map(p => p.sig).join(';') + '/' + (M.target?.key || '') + '/' + ctx.calState();

// Module-level so animations survive main.js re-rendering the page after every save.
const T = { just: null, undo: null, undoTimer: 0, heroKey: null, todayFull: null, sig: '' };

function untilText(d, now) {
  if (d.st === 'due') return L('DUE NOW', 'À PRENDRE');
  return `${d.time} · ${L('IN', 'DANS')} ${core.until(d.due - now).toUpperCase()}`;
}
const nextEb = (d, now) => L('NEXT LID · ', 'PROCHAINE CASE · ') + untilText(d, now);
const LIMIT_NOW = () => L('over your limit right now', 'au-dessus de ta limite pour l’instant');
const poppedText = (n, of) => L(`${n} of ${of} ${of === 1 ? 'lid' : 'lids'} popped`, `${n} sur ${of} ${of <= 1 ? 'case ouverte' : 'cases ouvertes'}`);
function nameClass(name) { return name.length <= 16 ? 'hero__name' : name.length <= 28 ? 'hero__name hero__name--m' : 'hero__name hero__name--long'; }
const subOf = d => [core.doseText(d.med), d.med.note].filter(Boolean).join(', ');

function heroHtml(M, fresh) {
  const box = open => `<svg class="hero__box bob" aria-hidden="true" width="84" height="84" viewBox="0 0 96 96" fill="none" stroke="#0E1B2C" stroke-width="2.4" stroke-linejoin="round"><rect x="14" y="44" width="66" height="40" rx="8" fill="#D04621"/><path class="hero__lid" d="${open ? 'M14 44 L8 10 L74 4 L80 44' : 'M14 44 L22 14 L88 22 L80 44'}" fill="#F1E6CF"/><ellipse cx="47" cy="62" rx="13" ry="6.5" fill="${open ? '#0E1B2C' : '#F1E6CF'}"/></svg>`;
  const msg = (eb, big, txt, extra = '', open = false) => `<section class="hero on-cream" aria-label="${L('Next lid', 'Prochaine case')}"><div class="hero__in${fresh ? ' rise' : ''}">
    <p class="eb eb--cream">${E(eb)}</p><p class="hero__big">${E(big)}</p><p class="hero__txt">${E(txt)}</p>${extra}</div>${box(open)}</section>`;
  if (!core.S.meds.length) return msg(L('NOTHING IN THE BOX', 'PILULIER VIDE'), L('An empty box.', 'Un pilulier vide.'), L('One medication, one colour, all its lids.', 'Un médicament, une couleur, toutes ses cases.'), `<a class="pb sq hero__btn" href="#/add" data-fid="first">${L('Fill your first lid', 'Remplis ta première case')}</a>`);
  if (M.target) {
    const d = M.target, sub = [subOf(d), d.hold ? LIMIT_NOW() : ''].filter(Boolean).join(' - ');
    return `<section class="hero on-cream" aria-label="${L('Next lid', 'Prochaine case')}"><div class="hero__in${fresh ? ' rise' : ''}">
      <p class="eb eb--cream" data-countdown>${nextEb(d, M.now)}</p>
      <p class="${nameClass(d.med.name)}" data-fit>${E(d.med.name)}</p>${sub ? `<p class="hero__txt">${E(sub)}</p>` : ''}
      <div class="hero__acts"><button class="pb sq hero__pop" data-act="pop" data-fid="pop" aria-label="${E(L(`Pop the lid: mark ${d.time} ${d.med.name} as taken${d.hold ? ', over your limit right now' : ''}`, `Ouvrir la case : noter ${d.med.name} de ${d.time} comme pris${d.hold ? ', ' + LIMIT_NOW() : ''}`))}">${L('POP THE LID', 'OUVRE LA CASE')}</button>
        <button class="b sq hero__skip" data-act="skip" data-fid="skip" aria-label="${E(L(`Skip ${d.time} ${d.med.name}`, `Passer ${d.med.name} de ${d.time}`))}">${L('Skip', 'Passer')}</button></div></div>${box(false)}</section>`;
  }
  const nx = core.nextDose(M.now);
  const nxDay = nx ? dayWord(nx.d.due, M.now) : '';
  const nxText = nx ? `${nxDay === L('tomorrow', 'demain') ? '' : nxDay + ' '}${L('at', 'à')} ${nx.d.time}` : '';
  const wd = weekday(M.now).toUpperCase();
  if (M.allDone) return msg(L(`${wd}: CLEARED`, `${wd} : TOUT OUVERT`), L('Every lid popped.', 'Toutes les cases ouvertes.'), L(`Go be fabulous.${nx ? ` The box refills ${nxText}.` : ''}`, `Fonce, tu gères.${nx ? ` Le pilulier se remplit ${nxText}.` : ''}`), '', true);
  if (M.missed.length) return msg(L("THAT'S TODAY", 'BILAN DU JOUR'), L(`${plural(M.missed.length, 'lid')} still shut.`, `${M.missed.length} ${M.missed.length <= 1 ? 'case encore fermée' : 'cases encore fermées'}.`), L('Took it late? Tap it below.', 'Pris en retard ? Touche la case plus bas.'));
  if (M.N) return msg(L(`${wd}: DONE`, `${wd} : FINI`), L('Box done for today.', 'Pilulier bouclé pour aujourd’hui.'), L(`Every lid is handled.${nx ? ` The box refills ${nxText}.` : ''}`, `Chaque case est réglée.${nx ? ` Le pilulier se remplit ${nxText}.` : ''}`), '', true);
  if (M.prn.length) return msg(L('NOTHING SCHEDULED', 'RIEN DE PRÉVU'), L('Pocket day.', 'Journée poche.'), L('Your as-needed meds are in the Side pocket below.', 'Tes médicaments au besoin t’attendent dans la Petite poche, plus bas.'));
  return msg(wd, L('Day off.', 'Jour de repos.'), L(`Box closed today.${nx ? ` Next: ${nx.d.med.name}, ${dayWord(nx.d.due, M.now)} at ${nx.d.time}.` : ''}`, `Pilulier fermé aujourd’hui.${nx ? ` Prochaine : ${nx.d.med.name}, ${dayWord(nx.d.due, M.now)} à ${nx.d.time}.` : ''}`));
}

function weekHtml(M, intro) {
  const now = M.now, mon = core.addDays(now, -((now.getDay() + 6) % 7)), today = core.ymd(now), any = core.S.meds.length > 0;
  const said = [], born = any ? core.ymd(new Date(Math.min(...core.S.meds.map(m => m.created)))) : '';
  const cells = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const d = core.addDays(mon, i), k = core.ymd(d), letter = DAY_FULL[d.getDay()][0], short = DAY_FULL[d.getDay()].slice(0, 3);
    const isT = k === today;
    if (!any) return `<div class="wd${isT ? ' wd--today' : ' wd--future'}"><i></i>${letter}<span></span></div>`;
    if (k > today) { said.push(L(`${short} to come`, `${short} à venir`)); return `<div class="wd wd--future"><i></i>${letter}<span></span></div>`; }
    if (k < born) { said.push(L(`${short} empty`, `${short} vide`)); return `<div class="wd wd--none"><i></i>${letter}<span></span></div>`; }
    let taken, total;
    if (isT) { taken = M.taken.length; total = M.C; } else { const r = core.dayStats(d, now); taken = r.taken; total = r.total; }
    const full = total > 0 && taken === total;
    const cls = isT ? ' wd--today' + (full ? ' wd--full' : '') : !total || !taken ? ' wd--none' : full ? '' : ' wd--partial';
    const pop = !rm() && (intro ? !isT || full : isT && full && T.todayFull === false);
    said.push(isT ? (total ? L(`today ${taken} of ${total}`, `aujourd’hui ${taken} sur ${total}`) : L('today off', 'aujourd’hui repos')) : total ? L(`${short} ${taken} of ${total}`, `${short} ${taken} sur ${total}`) : L(`${short} off`, `${short} repos`));
    return `<div class="wd${cls}${pop ? ' pop' : ''}"${pop && intro ? ` style="--d:${i * 50}ms"` : ''}><i></i>${letter}<span>${total ? `${taken}/${total}` : L('OFF', 'RIEN')}</span></div>`;
  }).join('');
  const label = any ? L(`This week: ${said.join(', ')}`, `Cette semaine : ${said.join(', ')}`) : L('This week: nothing scheduled yet', 'Cette semaine : rien de prévu pour l’instant');
  return `<div class="wk" role="img" aria-label="${E(label)}">${cells}</div>`;
}

function rowHtml(d, M, i, intro) {
  const sub = subOf(d);
  const anim = intro ? ` rise" style="animation-delay:${Math.min(i, 10) * 50}ms` : '';
  if (d.st === 'before') {
    return `<div class="rw rw--before${anim}"><span class="rw__time">${d.time}</span>
      <span class="rw__name"><b>${E(d.med.name)}</b>${sub ? `<i>${E(sub)}</i>` : ''}</span><span class="well">${L('BEFORE START', 'AVANT LE DÉBUT')}</span></div>`;
  }
  const open = d.st === 'taken' || d.st === 'skipped';
  const isNext = M.target?.key === d.key || d.st === 'due';
  const just = T.just?.key === d.key && !rm() ? (T.just.kind === 'open' ? ' just' : ' shut') : '';
  const lidTxt = d.hold ? L('HOLD UP', 'MINUTE') : L({ due: 'POP', upcoming: M.target?.key === d.key ? 'NEXT' : 'LATER', missed: 'MISSED' }, { due: 'HOP', upcoming: M.target?.key === d.key ? 'SUIVANT' : 'PLUS TARD', missed: 'MANQUÉ' })[d.st] || '';
  const inside = L({ taken: 'GULPED', skipped: 'SKIPPED' }, { taken: 'AVALÉ', skipped: 'SAUTÉ' })[d.st] || '';
  const still = L('Still in there', 'Toujours dedans');
  let subShown = sub;
  if (d.hold) subShown = [sub, LIMIT_NOW()].filter(Boolean).join(' - ');
  else if (d.st === 'missed') subShown = sub ? `${core.doseText(d.med) || sub}. ${still}` : still;
  const word = L({ taken: 'taken', skipped: 'skipped', missed: 'missed', due: 'due now', upcoming: 'later today' }, { taken: 'pris', skipped: 'sauté', missed: 'manqué', due: 'à prendre', upcoming: 'plus tard aujourd’hui' })[d.st];
  const label = d.hold
    ? `${d.time} ${d.med.name}${sub ? ', ' + sub : ''}, ${word}, ${L('over your limit right now, tap for details', 'au-dessus de ta limite pour l’instant, touche pour les détails')}`
    : `${d.time} ${d.med.name}${sub ? ', ' + sub : ''}, ${word}. ${open ? L('Tap to close the lid (undo)', 'Touche pour refermer la case (annuler)') : L('Tap to pop the lid (mark taken)', 'Touche pour ouvrir la case (noter comme pris)')}`;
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
    const vt = L(`${num(p.used)} of ${num(p.max)} ${unitLong(m.unit)} in the last 24 hours${ms.over ? ', over your max' : ''}`, `${num(p.used)} sur ${num(p.max)} ${unitLong(m.unit)} ces dernières 24 heures${ms.over ? ', au-dessus de ton max' : ''}`);
    top = `<p class="pk__lbl" id="${mid}"><b${fr ? ' class="stamp"' : ''}>${num(p.used)}</b> ${L('of', 'sur')} ${E(amt(p.max, m.unit))} ${L('in the last 24 h', 'ces dernières 24 h')}${ms.over ? L('. Over your max.', '. Au-dessus de ton max.') : ms.near ? L('. Nearly there.', '. Presque au max.') : ''}</p>
      <div class="meter" role="meter" aria-labelledby="${mid}" aria-valuemin="0" aria-valuemax="${numRaw(p.max)}" aria-valuenow="${numRaw(Math.min(p.used, p.max))}"
        aria-valuetext="${E(vt)}" data-meter="${id}" style="--v:${ms.v}${ms.slots ? `;--slots:${ms.slots}` : ''}"><span class="meter__fill"></span>${ms.slots ? '<span class="meter__wells" aria-hidden="true"></span>' : ''}</div>`;
  } else top = `<p class="pk__lbl pk__lbl--n"><b${fr ? ' class="stamp"' : ''}>${n}</b> ${L('in the last 24 h', 'ces dernières 24 h')}</p>`;
  const all = PN.all.has(m.id);
  const rows = (all ? p.list : p.list.slice(0, 3)).map((x, j) => {
    const lab = (isToday(x.t) ? '' : L('Yest. ', 'Hier ')) + core.hm(new Date(x.t));
    return `<li${fr && j === 0 ? ' class="print"' : ''}><span>${lab}</span><span>${x.a ? E(amt(x.a, m.unit)) : ''}</span>
      <button type="button" class="b sq" data-act="prnundo" data-id="${id}" data-t="${x.t}"${x.key ? ` data-key="${E(x.key)}"` : ''} data-fid="undo-${id}-${x.t}" aria-label="${E(L(`Undo ${m.name} at ${lab}`, `Annuler ${m.name} de ${lab}`))}">${L('Undo', 'Annuler')}</button></li>`;
  }).join('');
  const more = !all && n > 3 ? `<button type="button" class="pk__all" data-act="prnall" data-id="${id}" data-fid="prnall-${id}">${L(`Show ${n - 3} earlier`, n - 3 <= 1 ? 'Voir la précédente' : `Voir les ${n - 3} précédentes`)}</button>` : '';
  return `<article class="pk${ms?.cls ? ' ' + ms.cls : ''}${intro ? ' rise' : ''}" data-prn="${id}" aria-labelledby="${hid}">
    <i class="pk__lid" style="--c:${E(m.color)}" aria-hidden="true"></i>
    <div class="pk__top"><h3 id="${hid}">${E(m.name)}</h3>${core.doseText(m) ? `<span>${E(core.doseText(m))} ${L('each', 'par prise')}</span>` : ''}</div>
    ${top}
    ${!guarded(m) ? `<a class="pk__add" href="#/edit/${encodeURIComponent(m.id)}" data-fid="pkadd-${id}">${L('No limits set. Add them from the leaflet.', 'Aucune limite. Ajoute-les d’après la notice.')}</a>` : ''}
    ${st ? `<span class="pill pill--${st.k}${fr ? ' stamp' : ''}" id="${sid}">${E(st.text)}</span>` : ''}
    <button type="button" class="pb pb--block sq pk__take${go ? '' : ' pb--ghost'}" data-act="prn" data-id="${id}" data-fid="prn-${id}"${st ? ` aria-describedby="${sid}"` : ''}>${L('I took one', 'J’en ai pris un')}</button>
    ${n ? `<p class="pk__count">${ms ? L(`${n} in the last 24 h, newest first`, `${n} ces dernières 24 h, la plus récente en premier`) : L('Newest first', 'La plus récente en premier')}</p><ul class="pk__log">${rows}</ul>${more}` : ''}
  </article>`;
}
function pocketHtml(M, intro) {
  if (!M.prn.length) return '';
  return `<section class="pocket" aria-labelledby="pk-h"><div class="sechd"><h2 class="eb" id="pk-h">${L('SIDE POCKET', 'PETITE POCHE')}</h2><span>${L('As needed', 'Au besoin')}</span></div>
    ${M.prn.map((p, i) => prnHtml(p, i, intro)).join('')}</section>`;
}

// ---------- the phone's calendar does the ringing; this card keeps it in step ----------
// 'none' and 'stale' get a compact card under the hero; 'ok' only a quiet line at the foot; 'empty' nothing.
const CAL_DONE = L('Open the file and add it to a calendar named Pillbell. Steps in Settings.', 'Ouvre le fichier et ajoute-le à un calendrier nommé Pillbell. Les étapes sont dans Réglages.');
const NOTHING_ICS = () => L('Nothing to add yet. Fill a lid first.', 'Rien à ajouter pour l’instant. Remplis d’abord une case.');
function calCardHtml(intro) {
  const st = ctx.calState();   // 'push' while notifications are on: no nagging about the calendar
  if (st !== 'none' && st !== 'stale') return '';
  const stale = st === 'stale';
  return `<section class="calc${stale ? ' calc--stale' : ''}${intro ? ' rise' : ''}" aria-labelledby="calc-t">
    <span class="calc__ic" aria-hidden="true">${I.cal}</span>
    <div class="calc__b">
      <h2 class="calc__t" id="calc-t">${stale ? L('Your meds changed.', 'Tes médicaments ont changé.') : L('Reminders live in your calendar.', 'Les rappels vivent dans ton calendrier.')}</h2>
      <p class="calc__x">${stale ? L('Delete the Pillbell calendar and add the new file.', 'Supprime le calendrier Pillbell et ajoute le nouveau fichier.') : L('It rings even when your phone is locked.', 'Il sonne même quand ton téléphone est verrouillé.')}</p>
      <div class="calc__acts"><button class="b b--pop sq" data-act="ics" data-fid="calc-ics">${stale ? L('Get the new file', 'Récupérer le nouveau fichier') : L('Add to calendar', 'Ajouter au calendrier')}</button>
        <a class="calc__how" href="#/settings" data-act="calsteps" data-fid="calc-how">${L('How it works', 'Comment ça marche')}</a></div>
    </div>
  </section>`;
}

function todayHtml(M, intro, cascade) {
  const date = M.now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'short' }).replace(',', '');
  const heroFresh = !intro && !rm() && T.heroKey !== null && T.heroKey !== (M.target?.key || '');
  const pocketDay = !M.N && M.prn.length;
  let list = '';
  if (M.N) list = M.doses.map((d, i) => rowHtml(d, M, i, intro)).join('');
  else if (!pocketDay) list = `<p class="note">${core.S.meds.length ? L('No lids today. Enjoy the quiet.', 'Aucune case aujourd’hui. Profite du calme.') : L('Your day lines up here, one lid per dose. Tap a lid to pop it.', 'Ta journée s’aligne ici, une case par prise. Touche une case pour l’ouvrir.')}</p>`;
  const head = pocketDay ? '' : `<div class="sechd sechd--box"><h2 class="eb">${L("TODAY'S BOX", 'LE PILULIER DU JOUR')}</h2><span aria-live="polite" data-count>${M.N ? poppedText(M.taken.length, M.C) : ''}</span></div>`;
  const u = T.undo && Date.now() < T.undo.until ? T.undo : null;
  return `<div class="app">
  <div class="td${intro ? ' enter' : ''}" data-scroll>
    <header class="hd"><div><p class="eb">${L("PILL O'CLOCK", 'L’HEURE DU CACHET')}</p><h1 class="ttl">${E(date)}</h1></div></header>
    ${weekHtml(M, intro)}
    ${heroHtml(M, heroFresh)}
    ${calCardHtml(intro)}
    ${head}
    <div class="list${M.N > 8 ? ' list--compact' : ''}${cascade ? ' casc' : ''}" data-scroll>${list}${pocketHtml(M, intro)}
      ${{ ok: `<p class="foot">${I.cal}${L('Reminders ring from your Pillbell calendar.', 'Les rappels sonnent depuis ton calendrier Pillbell.')}</p>`, push: `<p class="foot">${I.bell}${L('Reminders ring as notifications on this phone.', 'Les rappels arrivent en notifications sur ce téléphone.')}</p>` }[ctx.calState()] || ''}
      <p class="foot">${I.lock}${ctx.push.isOn() ? L('Only dose times leave this phone, for notifications.', 'Seules les heures de prise quittent ce téléphone, pour les notifications.') : L('This box lives on this phone only.', 'Ce pilulier vit sur ce téléphone, et nulle part ailleurs.')}</p>
    </div>
  </div>
  ${u ? `<div class="undo-bar${u.fresh && !rm() ? ' up' : ''}" role="status"><span>${u.skip ? L('Skipped', 'Sauté') : L('Lid popped', 'Case ouverte')}${L(': ', ' : ')}${E(u.label)}</span><button class="sq" data-act="undobar" data-fid="undobar">${L('Undo', 'Annuler')}</button></div>` : ''}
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
      say(L(`All ${plural(M.C, 'lid')} popped. Box cleared for today.`, M.C <= 1 ? 'Case ouverte. Pilulier vidé pour aujourd’hui.' : `Les ${M.C} cases sont ouvertes. Pilulier vidé pour aujourd’hui.`));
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
    if (nm && !nm.classList.contains('hero__name--long')) { const lo = nm.classList.contains('hero__name--m') ? 22 : 26; fitName(nm, lo); nextFrame(() => fitName(nm, lo)); document.fonts?.ready.then(() => fitName(nm, lo)); }
  }

  // Before logging any dose of a med with limits: 'go', 'anyway' (Log it anyway) or false (Not now).
  async function gate(med, opener, skipKey, time) {
    if (!guarded(med)) return 'go';
    const c = core.checkTake(med.id, { skipKey });
    if (c.ok) return 'go';
    const v = await holdSheet({ items: [{ med, c, time }], inertEl: root(), opener });
    if (v === 'secondary') return 'anyway';
    ctx.toast(time ? L(`Nothing logged. The ${time} lid stays shut.`, `Rien de noté. La case de ${time} reste fermée.`) : nothingText(c));
    return false;
  }
  const anywayToast = () => ctx.toast(L(`Logged at ${core.hm(new Date())}, over your limit.`, `Noté à ${core.hm(new Date())}, au-dessus de ta limite.`));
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
    if (ui.cleared === cleared) say(`${d.med.name} ${d.time} ${L('taken', 'pris')}. ${poppedText(willBe, M.C)}.`);
  }
  function skip(key) {
    if (!root() || HOLD.open) return;
    const d = M.doses.find(x => x.key === key); if (!d) return;
    T.just = { key, kind: 'open' };
    T.undo = { key, label: `${d.med.name} ${d.time}`, until: Date.now() + 5000, fresh: true, skip: true };
    navigator.vibrate?.(10);
    core.answer(key, 'skipped');   // saves; main.js redraws Today with the lid open on SKIPPED
    armUndo();
    say(L(`${d.med.name} ${d.time} skipped. No judgement here.`, `${d.med.name} ${d.time} sauté. Aucun jugement ici.`));
  }
  function undo(key) {
    const d = M.doses.find(x => x.key === key); if (!d) return;
    T.just = { key, kind: 'shut' };
    if (T.undo?.key === key) { T.undo = null; clearTimeout(T.undoTimer); }
    navigator.vibrate?.([6, 30, 6]);
    core.undo(key);
    say(`${d.med.name} ${d.time}${L(': lid closed.', ' : case refermée.')} ${poppedText(Math.max(0, M.taken.length - (d.st === 'taken' ? 1 : 0)), M.C)}.`);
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
      ctx.toast(L(`${m.name} logged at ${t}. ${m.amount && m.maxDay ? `${num(c.used)} of ${amt(m.maxDay, m.unit)}` : n} in the last 24 h.`, `${m.name} noté à ${t}. ${m.amount && m.maxDay ? `${num(c.used)} sur ${amt(m.maxDay, m.unit)}` : n} ces dernières 24 h.`));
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
      ctx.toast(L(`Undone. ${lab} is off the tally.`, `Annulé. ${lab} sort du compte.`));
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
    if (act === 'pop') { if (M.target) take(M.target.key, t); }
    else if (act === 'skip') { if (M.target) skip(M.target.key); }
    else if (act === 'ics') {
      if (core.exportIcs()) { ctx.toast(CAL_DONE); say(CAL_DONE); }   // saves: the card goes away on the redraw
      else ctx.toast(NOTHING_ICS());
    } else if (act === 'calsteps') SET.calOpen = true;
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
      if (c && M.target) c.textContent = nextEb(M.target, M.now);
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
const END_HELP = L('After the last day its lids stay shut for good and it moves to Emptied.', 'Après le dernier jour, ses cases restent fermées pour de bon et il passe dans Terminés.');
const NONE_SET = L('None set', 'Aucune');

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
  const d = formData(F);
  const parts = [limText({ maxDay: d.maxDay, unit: d.unit, minGap: d.minGap }), ...apartList(F).map(r => L(`${core.gapText(r.gap)} from ${r.name}`, `${core.gapText(r.gap)} d’écart avec ${r.name}`))];
  return parts.filter(Boolean).join(', ') || NONE_SET;
}
// The form's keep-apart rules with live names (a rule whose medication is gone drops out).
const apartList = F => F.apart.map(r => ({ ...r, med: core.medById(r.id) })).filter(r => r.med).map(r => ({ ...r, name: r.med.name }));
// Medications a new rule can point at: every other one, paused and emptied too, minus those already ruled.
const apartChoices = (F, selfId) => core.S.meds.filter(m => m.id !== selfId && !F.apart.some(r => r.id === m.id));
const intervalTimes = F => toMin(F.until) > toMin(F.from) ? core.timesOf({ mode: 'every', every: F.every, from: F.from, until: F.until }) : [];
const planTimes = F => F.mode === 'times' ? [...F.times].sort() : F.mode === 'every' ? intervalTimes(F) : [];
function summaryText(F) {
  const sl = intervalTimes(F);
  if (!sl.length) return L('Until has to be later than From.', '« Jusqu’à » doit être plus tard que « De ».');
  return L(`${plural(sl.length, 'lid')} a day: ${sl.length > 3 ? `${sl[0]}, ${sl[1]} ... until ${F.until}` : sl.join(', ')}`,
    `${P(sl.length, '', '', 'case', 'cases')} par jour : ${sl.length > 3 ? `${sl[0]}, ${sl[1]} ... jusqu’à ${F.until}` : sl.join(', ')}`);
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
    ? L(`<b>${E(p.a)}</b> is only <b>${durText(p.apart)}</b> from ${E(p.other)} at <b>${E(p.b)}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart.`,
      `<b>${E(p.a)}</b> n’est qu’à <b>${durText(p.apart)}</b> de ${E(p.other)} à <b>${E(p.b)}</b>. Garde <b>${core.gapText(p.gap)}</b> entre les deux.`)
    : L(`<b>${E(p.a)}</b> is at the same time as ${E(p.other)}. Keep them <b>${core.gapText(p.gap)}</b> apart.`,
      `<b>${E(p.a)}</b> tombe en même temps que ${E(p.other)}. Garde <b>${core.gapText(p.gap)}</b> entre les deux.`)));
  const mx = probs.find(p => p.type === 'max');
  const oneOver = mx && mx.amount > mx.max + 1e-9;
  if (oneOver) lines.push(L(`One dose is <b>${E(amt(mx.amount, u))}</b>, more than your <b>${E(amt(mx.max, u))} max</b>. Check the amount or the max.`,
    `Une prise fait <b>${E(amt(mx.amount, u))}</b>, plus que ton <b>max de ${E(amt(mx.max, u))}</b>. Vérifie la quantité ou le max.`));
  else if (mx) lines.push(L(`${mx.count} doses &times; ${E(amt(mx.amount, u))} = <b>${E(amt(mx.total, u))}</b>, over your <b>${E(amt(mx.max, u))} max</b>.`,
    `${mx.count} prises &times; ${E(amt(mx.amount, u))} = <b>${E(amt(mx.total, u))}</b>, au-dessus de ton <b>max de ${E(amt(mx.max, u))}</b>.`));
  const gaps = probs.some(p => p.type === 'gap') ? shortGaps(planTimes(F), data.minGap) : [];
  const shownGaps = gaps.slice(0, Math.max(0, 3 - lines.length));
  shownGaps.forEach(g => lines.push(g.wrap
    ? L(`${g.a} tonight and ${g.b} tomorrow are only <b>${durText(g.apart)} apart</b>. Your gap is <b>${core.gapText(data.minGap)}</b>.`,
      `${g.a} ce soir et ${g.b} demain n’ont que <b>${durText(g.apart)} d’écart</b>. Ton écart est de <b>${core.gapText(data.minGap)}</b>.`)
    : L(`${g.a} and ${g.b} are only <b>${durText(g.apart)} apart</b>. Your gap is <b>${core.gapText(data.minGap)}</b>.`,
      `${g.a} et ${g.b} n’ont que <b>${durText(g.apart)} d’écart</b>. Ton écart est de <b>${core.gapText(data.minGap)}</b>.`)));
  const rest = gaps.length - shownGaps.length;
  if (rest) lines.push(L(`+${rest} more ${rest === 1 ? 'gap' : 'gaps'} too short.`, `+${rest} ${rest <= 1 ? 'autre écart trop court' : 'autres écarts trop courts'}.`));
  let sug = null;
  if (!oneOver) {
    const s = F.mode === 'every' && toMin(F.until) > toMin(F.from) ? core.suggestTimes(data, F.from, F.until) : core.suggestTimes(data);
    if (s.length && !core.planCheck({ ...data, mode: 'times', times: s }).length) sug = s;
  }
  return { lines, sug };
}
const unitChip = F => F.every.unit === 'h' ? (F.every.n === 1 ? L('hour', 'heure') : L('hours', 'heures')) : 'min';
const unitAria = F => L(`Unit: ${F.every.unit === 'h' ? 'hours' : 'minutes'}. Tap to switch`, `Unité : ${F.every.unit === 'h' ? 'heures' : 'minutes'}. Touche pour changer`);
const chipsHtml = (times, fresh, stagger) => times.map((t, i) => `<button type="button" class="chip sq${t === fresh || stagger ? ' is-new' : ''}" data-act="rmtime" data-t="${t}" data-fid="time-${t}" aria-label="${L('Remove', 'Retirer')} ${t}"${stagger ? ` style="animation-delay:${i * 60}ms"` : ''}>${t}${I.xs}</button>`).join('');

function limsHtml(F, selfId) {
  return `<section class="lims" data-lims>
    <button type="button" class="lims__hd" aria-expanded="${F.limsOpen}" aria-controls="lims-body" data-act="lims" data-fid="lims">
      <span class="lims__ic">${I.shield}</span>
      <span class="lims__t"><b>${L('Safety limits', 'Limites de sécurité')}</b><small data-limsum>${NONE_SET}</small></span>${I.chev}
    </button>
    <div class="lims__body" id="lims-body"${F.limsOpen ? '' : ' hidden'}>
      <p class="help" style="margin-top:0">${L('Copy these from the leaflet or your doctor. Pillbell never suggests a number.', 'Recopie-les depuis la notice ou ce que dit ton médecin. Pillbell ne suggère jamais de chiffre.')}</p>
      <label class="label" for="f-max">${L('MAX PER DAY', 'MAX PAR JOUR')}</label>
      <div class="lims__max">
        <input id="f-max" class="in" type="text" inputmode="decimal" autocomplete="off" value="${E(F.max)}" data-fid="f-max" aria-describedby="lims-unit h-max e-max e-maxlow">
        <span class="lims__unit" id="lims-unit" data-limunit></span>
      </div>
      <p class="help" id="h-max">${L('Counted over any 24 hours, not just since midnight.', 'Compté sur n’importe quelles 24 heures, pas seulement depuis minuit.')}</p>
      <p class="err" id="e-max" hidden>${L('Numbers only, like 400 or 2.5.', 'Des chiffres seulement, comme 400 ou 2,5.')}</p>
      <p class="err" id="e-maxlow" hidden>${L("That's less than one dose. Double-check the leaflet.", 'C’est moins qu’une prise. Revérifie la notice.')}</p>
      <fieldset class="lims__gap">
        <legend class="label">${L('MIN TIME BETWEEN DOSES', 'ÉCART MINIMUM ENTRE PRISES')}</legend>
        <div class="chips">${core.GAPS.map(g => `<label class="chip chip--radio"><input class="sr-only" type="radio" name="gap" value="${g}" data-fid="gap-${g}"${F.minGap === g ? ' checked' : ''}>${g ? core.gapText(g) : L('None', 'Aucun')}</label>`).join('')}</div>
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
      <button type="button" class="apchip__x" data-act="aprm" data-id="${E(r.id)}" data-fid="aprm-${E(r.id)}" aria-label="${E(L(`Remove the rule: ${r.name}, ${core.gapText(r.gap)} apart`, `Retirer la règle : ${r.name}, ${core.gapText(r.gap)} d’écart`))}">${I.xs}</button></li>`).join('')}</ul>` : '';
  let add = '';
  if (!others) add = `<p class="slip">${L('Add the other medication first, then come back.', 'Ajoute d’abord l’autre médicament, puis reviens.')}</p>`;
  else if (choices.length) {
    const p = F.apPick;
    add = `<div class="apart__add">
      <label class="sr-only" for="ap-med">${L('Keep apart from which medication', 'Espacer de quel médicament')}</label>
      <select id="ap-med" class="in" data-fid="ap-med" aria-describedby="e-apart"><option value="">${L('Pick a medication', 'Choisis un médicament')}</option>${choices.map(m => `<option value="${E(m.id)}"${p.id === m.id ? ' selected' : ''}>${E(m.name)}${m.paused ? L(' (napping)', ' (en pause)') : ''}</option>`).join('')}</select>
      <div class="apart__row"><label class="sr-only" for="ap-gap">${L('How far apart', 'Quel écart')}</label>
        <select id="ap-gap" class="in" data-fid="ap-gap" aria-describedby="e-apart"><option value="">${L('Gap', 'Écart')}</option>${core.APART_GAPS.map(g => `<option value="${g}"${p.gap === g ? ' selected' : ''}>${core.gapText(g)} ${L('apart', 'd’écart')}</option>`).join('')}</select>
        <button type="button" class="b b--on sq" data-act="apadd" data-fid="apadd">${L('Add rule', 'Ajouter la règle')}</button></div>
      <p class="err" id="e-apart" hidden>${L('Pick a medication and a gap first.', 'Choisis d’abord un médicament et un écart.')}</p></div>`;
  }
  return `<span class="label" id="ap-l">${L('KEEP APART FROM', 'ESPACER DE')}</span>
    <p class="help apart__help">${L('Some pairs need space, like a probiotic and an antibiotic. Copy the gap from the leaflet or your doctor. It works both ways.', 'Certains duos ont besoin d’air, comme un probiotique et un antibiotique. Recopie l’écart depuis la notice ou ce que dit ton médecin. Ça marche dans les deux sens.')}</p>
    ${chips}${add}`;
}
const OUT_OF_BOX = n => L(`${n} is out of the box.`, `${n} a quitté le pilulier.`);
const KEEP_IT = () => L('Keep it', 'Je le garde');
function delHtml(F) {
  if (!FORM.confirmDel) return `<button type="button" class="b b--danger b--wide sq" data-act="askdel" data-fid="askdel">${L('Delete this medication', 'Supprimer ce médicament')}</button>`;
  return `<div class="confirm on-cream" role="alert"><p>${L(`Delete ${E(F.name || 'this medication')} and all its lids? Its past doses leave Stats too.`, `Supprimer ${E(F.name || 'ce médicament')} et toutes ses cases ? Ses prises passées quittent aussi les Stats.`)}</p>
    <div class="confirm__acts"><button type="button" class="b sq" data-act="keep" data-fid="keep">${KEEP_IT()}</button><button type="button" class="b b--danger-fill sq" data-act="dodel" data-fid="dodel">${L('Delete', 'Supprimer')}</button></div></div>`;
}

const saveLabel = (failing, id) => failing ? L('Save anyway', 'Enregistrer quand même') : id ? L('Save changes', 'Enregistrer') : L('Fill the lid', 'Remplir la case');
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
    el.innerHTML = `<div class="app sheet${re ? '' : ' enter'}"><header class="fhd"><a class="xbtn sq" href="#/meds" aria-label="${L('Close', 'Fermer')}">${I.x}</a><h1 class="ttl">${L('Edit lid', 'Modifier la case')}</h1></header>
      <div class="pg"><p class="sub">${L("That medication isn't in the box any more.", 'Ce médicament n’est plus dans le pilulier.')}</p><p style="margin-top:16px"><a class="pb sq" href="#/meds">${L('Back to My meds', 'Retour à Mes médicaments')}</a></p></div></div>`;
    return;
  }
  const today = core.ymd(new Date());
  const prn = F.mode === 'asneeded';
  el.innerHTML = `<div class="app sheet${re ? '' : ' enter'}">
  <header class="fhd"><a class="xbtn sq" href="${FORM.returnTo}" aria-label="${L('Close without saving', 'Fermer sans enregistrer')}" data-fid="close">${I.x}</a><h1 class="ttl">${id ? L('Edit lid', 'Modifier la case') : L('New lid', 'Nouvelle case')}</h1>
    <span class="plid-wrap" aria-hidden="true"><span class="plid" style="--c:${E(F.color)}">${id ? '' : L('NEW', 'NEUVE')}</span></span></header>
  <form class="pg fpg" id="medform" novalidate data-scroll>
    <label class="label" for="f-name">${L('NAME', 'NOM')}</label>
    <input id="f-name" class="in" name="name" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="${L('Amoxicillin', 'Amoxicilline')}" value="${E(F.name)}" data-fid="f-name" aria-describedby="e-name">
    <p class="err" id="e-name" hidden>${L('Give it a name. A nickname works too.', 'Donne-lui un nom. Un surnom marche aussi.')}</p>
    <div class="two">
      <div><label class="label" for="f-amt">${L('AMOUNT', 'QUANTITÉ')}</label>
        <input id="f-amt" class="in" name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="400" value="${E(F.amt)}" data-fid="f-amt" aria-describedby="h-amt e-amt"></div>
      <div><label class="label" for="f-unit">${L('UNIT', 'UNITÉ')}</label>
        <select id="f-unit" class="in" name="unit" data-fid="f-unit" aria-describedby="h-amt e-unit">
          <option value="">${L('None', 'Aucune')}</option>${core.UNITS.map(u => `<option value="${u}"${F.unit === u ? ' selected' : ''}>${E(core.unitLabel(u))}</option>`).join('')}
        </select></div>
    </div>
    <p class="help" id="h-amt">${L('Optional. Fill both to use Safety limits.', 'Facultatif. Remplis les deux pour utiliser les Limites de sécurité.')}</p>
    <p class="err" id="e-amt" hidden>${L('Numbers only, like 400 or 2.5.', 'Des chiffres seulement, comme 400 ou 2,5.')}</p>
    <p class="err" id="e-unit" hidden>${L('Pick a unit for that amount.', 'Choisis une unité pour cette quantité.')}</p>
    ${F.legacy ? `<p class="warn">${L(`Your old dose said "${E(F.legacy)}". Pop it into Amount and Unit, or keep it in the Note.`, `Ton ancienne dose disait « ${E(F.legacy)} ». Glisse-la dans Quantité et Unité, ou garde-la dans la Note.`)}</p>` : ''}
    <label class="label" for="f-note">NOTE</label>
    <input id="f-note" class="in" name="note" maxlength="120" autocomplete="off" placeholder="${L('With food', 'Pendant le repas')}" value="${E(F.note)}" data-fid="f-note">
    <span class="label">${L('FORM', 'FORME')}</span>
    ${segHtml('form', L('Form', 'Forme'), core.FORMS.map(f => [f, core.formLabel(f)]), F.form)}
    <span class="label">${L('LID COLOUR', 'COULEUR DU COUVERCLE')}</span>
    <div class="cols" role="group" aria-label="${L('Lid colour', 'Couleur du couvercle')}">${core.COLORS.map(c => `<button type="button" class="col" data-act="colour" data-c="${c}" data-fid="col-${c}" aria-label="${L(`${COLOUR_NAMES[c] || c} lid`, `Couvercle ${COLOUR_NAMES[c] || c}`)}" aria-pressed="${c === F.color}"><i style="--c:${c}"></i></button>`).join('')}</div>
    <span class="label">${L('REMINDERS', 'RAPPELS')}</span>
    ${segHtml('mode', L('Reminder mode', 'Mode de rappel'), [['times', L('Set times', 'Heures fixes')], ['every', L('Every X', 'Toutes les X')], ['asneeded', L('As needed', 'Au besoin')]], F.mode)}
    <div data-wrap="times"${F.mode === 'times' ? '' : ' hidden'}>
      <div class="chips chips--times" data-chips>${chipsHtml(F.times)}<span class="addtime"><button type="button" class="chip chip--add sq" data-act="addtime" data-fid="addtime">${L('+ Add time', '+ Ajouter une heure')}</button><input type="time" class="addtime__in" tabindex="-1" aria-hidden="true" data-addtime></span></div>
      <div class="addrow" data-addrow hidden><label class="sr-only" for="f-addtime">${L('New time', 'Nouvelle heure')}</label><input id="f-addtime" type="time" class="in" value="12:00"><button type="button" class="b b--on sq" data-act="addconfirm">${L('Add', 'Ajouter')}</button></div>
      <p class="err" id="e-times" hidden>${L('Add at least one time, or pick Every X.', 'Ajoute au moins une heure, ou choisis Toutes les X.')}</p>
    </div>
    <div data-wrap="every"${F.mode === 'every' ? '' : ' hidden'}>
      <div class="stepper"><span class="stepper__lbl">${L('Every', 'Toutes les')}</span>
        <button type="button" class="rb sq" data-act="dec" aria-label="${L('Less often', 'Moins souvent')}" data-fid="dec">-</button>
        <span class="stepper__v" aria-live="polite" data-ev>${F.every.n}</span>
        <button type="button" class="rb sq" data-act="inc" aria-label="${L('More often', 'Plus souvent')}" data-fid="inc">+</button>
        <button type="button" class="chip sq" data-act="unit" data-fid="unit" data-unit aria-label="${unitAria(F)}">${unitChip(F)}</button></div>
      <div class="two"><div><label class="label" for="f-from">${L('FROM', 'DE')}</label><input id="f-from" class="in" type="time" value="${F.from}" data-fid="f-from"></div>
        <div><label class="label" for="f-until">${L('UNTIL', 'JUSQU’À')}</label><input id="f-until" class="in" type="time" value="${F.until}" data-fid="f-until"></div></div>
      <p class="slip" aria-live="polite" data-summary>${E(summaryText(F))}</p>
    </div>
    <div data-wrap="prn"${prn ? '' : ' hidden'}>
      <p class="slip">${L('No schedule and no calendar event. It waits in the Side pocket on Today, next to an "I took one" button.', 'Pas d’horaire, pas d’événement dans le calendrier. Il attend dans la Petite poche d’Aujourd’hui, à côté d’un bouton « J’en ai pris un ».')}</p>
    </div>
    <div data-chkbox role="status" aria-live="polite"></div>
    ${limsHtml(F, id)}
    <div data-wrap="days"${prn ? ' hidden' : ''}>
      <span class="label">${L('REPEAT ON', 'JOURS')}</span>
      <div class="days" role="group" aria-label="${L('Repeat days', 'Jours de répétition')}" data-days>${DAY_ORDER.map(d => `<button type="button" class="day sq" data-act="day" data-d="${d}" data-fid="day-${d}" aria-label="${DAY_FULL[d]}" aria-pressed="${F.days.includes(d)}">${DAY_FULL[d][0]}</button>`).join('')}</div>
      <p class="err" id="e-days" hidden>${L('Pick at least one day.', 'Choisis au moins un jour.')}</p>
      <p class="help">${ctx.push.isOn() ? L('Notifications ring for these lids. Pillbell keeps the log.', 'Des notifications sonnent pour ces cases. Pillbell tient le carnet.') : L("These lids go into your phone's calendar, which does the ringing. Pillbell keeps the log.", 'Ces cases vont dans le calendrier de ton téléphone, qui se charge de sonner. Pillbell tient le carnet.')}</p>
    </div>
    <span class="label">${L('COURSE ENDS', 'FIN DU TRAITEMENT')}</span>
    ${segHtml('ends', L('Course ends', 'Fin du traitement'), [['ongoing', L('Ongoing', 'En continu')], ['date', L('On a date', 'À une date')]], F.endOn ? 'date' : 'ongoing')}
    <div data-wrap="end"${F.endOn ? '' : ' hidden'}><label class="label" for="f-end">${L('LAST DAY', 'DERNIER JOUR')}</label><input id="f-end" class="in" type="date" min="${today}" value="${E(F.end)}" data-fid="f-end" aria-describedby="h-end e-end">
      <p class="help" id="h-end">${END_HELP}</p><p class="err" id="e-end" hidden>${L('Pick the last day.', 'Choisis le dernier jour.')}</p></div>
    ${id ? `<div class="delzone" data-del>${delHtml(F)}</div>` : ''}
  </form>
  <footer class="ffoot"><button type="submit" form="medform" class="pb pb--block pb--tall sq" data-save data-fid="save">${saveLabel(false, id)}</button></footer>
</div>`;
  const r = el.querySelector('.app'), form = r.querySelector('form');
  let session = null;   // the chip added by the current time-picker session
  let failing = false;  // the schedule check currently says no

  const $ = s => r.querySelector(s);
  const show = (s, on) => { const n = $(s); if (n) n.hidden = !on; };
  const refreshEvery = () => {
    $('[data-ev]').textContent = F.every.n;
    const u = $('[data-unit]'); u.textContent = unitChip(F);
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
    $('[data-limsum]').textContent = sum + (F.mode === 'asneeded' && sum === NONE_SET ? L('. As-needed meds are where limits earn their keep.', '. C’est pour les médicaments au besoin que les limites servent le plus.') : '');
    const maxIn = $('#f-max');
    maxIn.disabled = !ok;
    $('[data-limunit]').textContent = ok ? `${unitWord(F.unit)} ${L('in 24 h', 'sur 24 h')}` : L('Pick an amount and unit first', 'Choisis d’abord une quantité et une unité');
    show('#h-max', ok);
    if (!ok) { maxIn.classList.remove('is-bad'); show('#e-max', false); }
    show('#e-maxlow', ok && mx > 0 && a > 0 && mx < a - 1e-9);
    r.querySelectorAll('.lims__gap input').forEach(i => { i.checked = Number(i.value) === F.minGap; });
  };
  const refreshFoot = () => {
    const btn = $('[data-save]'), note = $('#save-note');
    if (failing && !note) {
      btn.insertAdjacentHTML('beforebegin', `<p class="ffoot__note" id="save-note">${L('These times break your limits. You can still save.', 'Ces heures dépassent tes limites. Tu peux quand même enregistrer.')}</p>`);
      btn.setAttribute('aria-describedby', 'save-note');
    } else if (!failing && note) { note.remove(); btn.removeAttribute('aria-describedby'); }
    btn.textContent = saveLabel(failing, id);
  };
  const refreshChk = () => {
    const box = $('[data-chkbox]'), model = chkModel(F);
    failing = !!model;
    let html = '';
    if (FORM.chkOk && !model) {
      html = `<div class="chk chk--ok on-cream" data-chk><span class="tag tag--mint stamp">${L('SORTED', 'RÉGLÉ')}</span><p class="chk__ok">${E(FORM.chkOk)}</p>
        <button type="button" class="b sq" data-act="unfix" data-fid="unfix">${L('Put my times back', 'Remettre mes heures')}</button></div>`;
    } else if (model) {
      FORM.chkOk = null;
      html = `<div class="chk on-cream" data-chk><p class="eb eb--cream">${L('SCHEDULE CHECK', 'VÉRIF DES HEURES')}</p><p class="chk__t">${L('These times break your limits.', 'Ces heures dépassent tes limites.')}</p>
        <ul>${model.lines.map(l => `<li>${l}</li>`).join('')}</ul>
        ${model.sug ? `<div class="chk__fix"><button type="button" class="pb pb--sm sq" data-act="fixit" data-fid="fixit" aria-describedby="chk-sug">${L('Fix it for me', 'Arrange-moi ça')}</button>
          <span class="chk__sug" id="chk-sug">${L('Makes it', 'Ce qui donne')} ${model.sug.join(', ')}</span></div>` : ''}</div>`;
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
      say(L(`Rule added: ${other.name}, ${core.gapText(p.gap)} apart. It works both ways.`, `Règle ajoutée : ${other.name}, ${core.gapText(p.gap)} d’écart. Ça marche dans les deux sens.`));
    }
    return true;
  };
  const removeApart = btn => {
    const rid = btn.dataset.id, li = btn.closest('li'), name = core.medById(rid)?.name || L('that medication', 'ce médicament');
    const done = () => {
      F.apart = F.apart.filter(r => r.id !== rid);
      renderApart(); edited();
      ($('#ap-med') || $('.apchip__x') || $('[data-act="lims"]'))?.focus({ preventScroll: true });
      say(L(`Rule removed. ${name} is free to share times again.`, `Règle retirée. ${name} peut de nouveau partager ses horaires.`));
    };
    if (rm() || !li) done(); else { li.classList.add('leaving'); setTimeout(done, 220); }
  };
  const addTime = t => {
    if (!/^\d\d:\d\d$/.test(t)) return;
    if (session === t) return;
    if (session) F.times = F.times.filter(x => x !== session);
    if (F.times.includes(t)) { session = null; renderChips(); ctx.toast(L(`${t} is already on the list.`, `${t} est déjà dans la liste.`)); return; }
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
      FORM.chkOk = `${sug.join(', ')}. ${L('All inside your limits.', 'Tout est dans tes limites.')}`;
    } else {
      const switched = F.mode !== 'times';
      F.mode = 'times'; F.times = [...sug];
      FORM.chkOk = `${switched ? L(`Switched to set times: ${sug.join(', ')}`, `Passé en heures fixes : ${sug.join(', ')}`) : sug.join(', ')}. ${L('All inside your limits.', 'Tout est dans tes limites.')}`;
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
    else if (act === 'askdel') { FORM.confirmDel = true; $('[data-del]').innerHTML = delHtml(F); $('[data-act="keep"]').focus(); }
    else if (act === 'keep') { FORM.confirmDel = false; $('[data-del]').innerHTML = delHtml(F); $('[data-act="askdel"]').focus(); }
    else if (act === 'dodel') {
      const name = med.name; FORM.key = ''; FORM.confirmDel = false;
      core.removeMed(id); ctx.toast(OUT_OF_BOX(name)); ctx.go('#/meds');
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
      ctx.toast(L('A couple of things are missing.', 'Il manque deux ou trois choses.'));
      return;
    }
    const data = formData(F), stillFailing = !!chkModel(F), calWas = ctx.calState();
    core.upsertMed(data, id || undefined);
    FORM.key = '';
    const calNow = ctx.calState(), calLine = calNow === 'stale' && calWas !== 'stale' ? L(' Your calendar needs the new file.', ' Ton calendrier a besoin du nouveau fichier.') : '';
    ctx.toast((stillFailing ? L('Saved. Your limits still say no to these times.', 'Enregistré. Tes limites disent toujours non à ces heures.') : id ? L('Changes saved.', 'Modifications enregistrées.') : L(`${data.name} is in the box.`, `${data.name} est dans le pilulier.`)) + calLine);
    ctx.go(FORM.returnTo);
  });
  r.querySelector('#f-until').addEventListener('input', () => r.querySelector('#f-until').classList.remove('is-bad'));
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
    const tag = m.paused ? [L('NAPPING', 'EN PAUSE'), 'tag--nap'] : prn ? [L('AS NEEDED', 'AU BESOIN'), 'tag--amber'] : [L('ACTIVE', 'ACTIF'), 'tag--mint'];
    const sched = m.paused ? L('Napping. Off the box until you wake it.', 'En pause. Hors du pilulier jusqu’à ce que tu le réactives.') : prn ? L('As needed', 'Au besoin') : `${core.scheduleText(m)} · ${core.daysText(m.days)}`;
    return `<article class="mcard${m.paused ? ' mcard--nap' : ''}${re ? '' : ' rise'}" data-med="${E(m.id)}"${re ? '' : ` style="animation-delay:${Math.min(i, 10) * 60}ms"`}>
      <i class="mcard__lid" style="--c:${E(m.color)}" aria-hidden="true"></i>
      <div class="mcard__in">
        <div class="mcard__top"><h2>${E(m.name)}</h2><span class="tag ${tag[1]}">${tag[0]}</span></div>
        <p class="ln">${E([core.doseText(m), m.form && core.formLabel(m.form)].filter(Boolean).join(' · '))}</p>
        <p class="ln">${I.clock}<span>${E(sched)}</span></p>
        ${guarded(m) ? `<p class="ln ln--lim">${I.shield}<span>${E(core.limitText(m))}</span></p>` : ''}
        ${m.end ? `<p class="ln">${L('Last day', 'Dernier jour :')} ${fmtDate(m.end)}</p>` : ''}
        ${conf ? `<div class="confirm on-cream" role="alert"><p>${L(`Say goodbye to ${E(m.name)}? Its lids leave the box, and its past doses leave Stats.`, `Dire au revoir à ${E(m.name)} ? Ses cases quittent le pilulier, et ses prises passées quittent les Stats.`)}</p>
          <div class="confirm__acts"><button class="b sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">${KEEP_IT()}</button><button class="b b--danger-fill sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">${L('Remove', 'Retirer')}</button></div></div>`
        : `<div class="mcard__acts"><a class="b sq" href="#/edit/${encodeURIComponent(m.id)}" aria-label="${L('Edit', 'Modifier')} ${E(m.name)}" data-fid="edit-${E(m.id)}">${L('Edit', 'Modifier')}</a>
          <button class="b sq" data-act="nap" data-id="${E(m.id)}" data-fid="nap-${E(m.id)}" aria-label="${m.paused ? L('Wake up', 'Réactiver') : L('Nap', 'Mettre en pause')} ${E(m.name)}">${m.paused ? L('Wake up', 'Réactiver') : L('Nap', 'Pause')}</button>
          <button class="b b--danger sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="${L('Remove', 'Retirer')} ${E(m.name)}">${L('Remove', 'Retirer')}</button></div>`}
      </div>
    </article>`;
  };
  const gradCard = m => {
    const days = Math.round((new Date(m.end + 'T00:00') - new Date(core.ymd(new Date(m.created)) + 'T00:00')) / 864e5) + 1;
    const conf = MEDS.confirm === m.id;
    return `<div class="ghost" data-med="${E(m.id)}"><div class="ghost__row"><i class="swatch" style="--c:${E(m.color)}" aria-hidden="true"></i>
      <div class="ghost__t"><b>${E(m.name)}</b><span>${days > 0 ? L(`${days}-day course · `, `traitement de ${P(days, '', '', 'jour')} · `) : ''}${L('emptied', 'terminé le')} ${fmtDate(m.end)}</span></div>
      ${conf ? '' : `<button class="xbtn xbtn--dim sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="${L(`Clear ${E(m.name)} from this list`, `Retirer ${E(m.name)} de cette liste`)}">${I.x}</button>`}</div>
      ${conf ? `<div class="confirm on-cream" role="alert"><p>${L(`Clear ${E(m.name)}? Its past doses leave Stats too.`, `Retirer ${E(m.name)} ? Ses prises passées quittent aussi les Stats.`)}</p><div class="confirm__acts"><button class="b sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">${KEEP_IT()}</button><button class="b b--danger-fill sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">${L('Clear', 'Retirer')}</button></div></div>` : ''}</div>`;
  };
  const summary = act.length ? L(`${plural(act.length - nap, 'LID', 'LIDS')} IN THE BOX · ${nap} NAPPING`, `${P(act.length - nap, '', '', 'CASE', 'CASES')} DANS LE PILULIER · ${nap} EN PAUSE`) : L('NOTHING IN THE BOX', 'PILULIER VIDE');
  el.innerHTML = `<div class="app">
    <div class="pg${re ? '' : ' enter'}" data-scroll>
      <p class="eb">${summary}</p><h1 class="ttl">${L('My meds', 'Mes médicaments')}</h1>
      ${act.length ? `<div class="mlist">${act.map(card).join('')}</div><a class="addlid sq" href="#/add" data-fid="addlid">${L('+ Add a lid', '+ Ajouter une case')}</a>`
        : `<div class="emptybox${re ? '' : ' rise'}"><svg width="120" height="70" viewBox="0 0 120 70" aria-hidden="true"><rect x="8" y="26" width="104" height="38" rx="8" fill="#08111D" stroke="#5B6E8E" stroke-width="2.5"/><path d="M34 28v34M60 28v34M86 28v34" stroke="#2A3D5A" stroke-width="2"/><path d="M8 26 L4 6 L30 4 L34 26" fill="#F2774E" stroke="#0E1B2C" stroke-width="2"/></svg>
          <p class="emptybox__t">${L('Not a single lid yet.', 'Pas encore une seule case.')}</p><p class="emptybox__x">${L('Each medication gets its own lid colour and its own row in the box.', 'Chaque médicament a sa couleur de couvercle et sa rangée dans le pilulier.')}</p>
          <a class="pb pb--block sq" href="#/add" data-fid="first">${L('Fill your first lid', 'Remplis ta première case')}</a></div>`}
      ${grad.length ? `<h2 class="eb sec">${L('EMPTIED', 'TERMINÉS')}</h2><p class="sec__x">${L('Courses that are done. Their lids stay shut for good.', 'Les traitements finis. Leurs cases restent fermées pour de bon.')}</p>${grad.map(gradCard).join('')}<p class="fine">${L('Their history stays in Stats until you clear them.', 'Leur historique reste dans les Stats jusqu’à ce que tu les retires.')}</p>` : ''}
    </div>${nav('meds', !re)}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, m = core.medById(id); if (!m) return;
    const redraw = focusSel => { ctx.go('#/meds'); if (focusSel) el.querySelector(focusSel)?.focus(); };
    if (t.dataset.act === 'nap') {
      core.setPaused(id, !m.paused);
      ctx.toast(m.paused ? L(`${m.name} is napping. Off the box until you wake it.`, `${m.name} fait la sieste. Hors du pilulier jusqu’à ce que tu le réactives.`) : L(`${m.name} is back in the box.`, `${m.name} est de retour dans le pilulier.`));
    } else if (t.dataset.act === 'ask') { MEDS.confirm = id; redraw(`[data-fid="keep-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'keep') { MEDS.confirm = null; redraw(`[data-fid="ask-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'remove') {
      MEDS.confirm = null;
      const cardEl = t.closest('[data-med]');
      const done = () => { core.removeMed(id); ctx.toast(OUT_OF_BOX(m.name)); el.querySelector('[data-fid="addlid"]')?.focus({ preventScroll: true }); };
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
const PCT = L('%', '\u00A0%');   // French: 45 %
function countUp(el, to, ms = 700) {
  if (rm()) { el.textContent = to + PCT; return; }
  const t0 = performance.now();
  const step = t => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e) + PCT; if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step);
  setTimeout(() => { el.textContent = to + PCT; }, ms + 250);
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
        if (fut) return { letter, aria: L(`${full}: still to come`, `${full} : à venir`), fut: true };
        const r = R.rows[i];
        if (isT) return { letter, isT, taken: r.taken, total: todayAll, miss: todayMiss, aria: L(`${full} (today): ${todayAll ? `${r.taken} of ${todayAll} taken so far` : 'no doses'}`, `${full} (aujourd’hui) : ${todayAll ? `${r.taken} sur ${todayAll} pris pour l’instant` : 'aucune prise'}`) };
        return { letter, taken: r.taken, total: r.total, miss: r.taken < r.total, aria: L(`${full}: ${r.total ? `${r.taken} of ${r.total} taken` : 'no doses'}`, `${full} : ${r.total ? `${r.taken} sur ${r.total} pris` : 'aucune prise'}`) };
      });
    } else {
      bars = [0, 1, 2, 3].map(w => {
        const rows = R.rows.slice(w * 7, w * 7 + 7), isT = w === 3;
        const start = core.addDays(mon, (w - 3) * 7), label = start.toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
        const taken = rows.reduce((a, r) => a + r.taken, 0);
        let total = rows.reduce((a, r) => a + r.total, 0);
        const miss = rows.some((r, j) => (isT && j === rows.length - 1) ? todayMiss : r.taken < r.total);
        if (isT) total += todayAll - (rows[rows.length - 1]?.total || 0);
        return { letter: label, wide: true, isT, taken, total, miss, aria: L(`Week of ${label}: ${total ? `${taken} of ${total} taken${isT ? ' so far' : ''}` : 'no doses'}`, `Semaine du ${label} : ${total ? `${taken} sur ${total} pris${isT ? ' pour l’instant' : ''}` : 'aucune prise'}`) };
      });
    }
    const rate = R.rate === null ? null : Math.round(R.rate * 100);
    const later = todayAll > (R.rows[R.rows.length - 1]?.total || 0);
    const st = core.streak(now), best = bestStreak(now);
    const per = core.perMed(R.rows.length, now);
    const prn = core.S.meds.filter(m => m.mode === 'asneeded');
    const i = wk ? 0 : 1;
    el.innerHTML = `<div class="app"><div class="pg${anim === 'intro' ? ' enter' : ''}" data-scroll>
      <p class="eb">${L('HOW THE BOX IS DOING', 'COMMENT VA LE PILULIER')}</p><h1 class="ttl">Stats</h1>
      <div class="seg" role="group" aria-label="${L('Period', 'Période')}" data-seg="period" style="--n:2;--i:${fromI ?? i};margin-top:12px"><span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" data-v="wk" data-fid="pwk" aria-pressed="${wk}">${L('This week', 'Cette semaine')}</button><button type="button" data-v="m" data-fid="pm" aria-pressed="${!wk}">${L('Last 4 weeks', '4 dernières semaines')}</button></div>
      <div class="scards">
        <div class="scard scard--cream on-cream${anim ? ' rise' : ''}"><p class="eb eb--cream">${L('LIDS POPPED', 'CASES OUVERTES')}</p>
          <p class="big" data-rate>${rate === null ? '–' : (anim && !rm() ? '0' + PCT : rate + PCT)}</p>
          <p class="scard__x">${R.total ? L(`${R.taken} of ${R.total} due doses popped.${later ? ' Later today does not count yet.' : ''}`, `${R.taken} ${R.taken <= 1 ? 'case ouverte' : 'cases ouvertes'} sur ${R.total} ${R.total <= 1 ? 'prévue' : 'prévues'} jusqu’ici.${later ? ' La suite de la journée ne compte pas encore.' : ''}`) : L('Your first popped lid starts the score.', 'Ta première case ouverte lance le score.')}</p></div>
        <div class="scard${anim ? ' rise' : ''}" style="animation-delay:60ms"><p class="eb">${L('STREAK', 'SÉRIE')}</p>
          <p class="big">${P(st, 'day', 'days', 'jour')}</p>
          <p class="scard__x scard__x--dk">${L(`Every lid, every day. Best so far: ${best}.`, `Chaque case, chaque jour. Record : ${best}.`)}</p></div>
      </div>
      <section class="chart${anim ? ' rise' : ''}" style="animation-delay:120ms" aria-label="${wk ? L('Doses taken per day this week', 'Prises par jour cette semaine') : L('Doses taken per week, last 4 weeks', 'Prises par semaine, 4 dernières semaines')}">
        <div class="bars">${bars.map((b, j) => {
          const has = !b.fut && b.total > 0, v = has ? Math.min(1, b.taken / b.total) : 0, full = has && b.taken >= b.total;
          return `<div class="barc" role="img" aria-label="${E(b.aria)}">
            <div class="barw">${full ? `<span class="bar__lid${anim && !rm() ? ' pop' : ''}" style="animation-delay:${j * 70 + 600}ms"></span>` : ''}<div class="bar${b.wide ? ' bar--wide' : ''}${b.fut || !b.total ? ' bar--future' : ''}">${v > 0 ? `<span class="bar__fill${b.miss ? ' bar__fill--missed' : ''}${full ? '' : ' bar__fill--part'}${anim && !rm() ? ' grow' : ''}" style="--v:${Math.round(v * 1e4) / 1e4};animation-delay:${j * 70}ms"></span>` : ''}</div></div>
            <span class="bar__d${b.isT ? ' is-today' : ''}" aria-hidden="true">${E(b.letter)}</span><span class="bar__v" aria-hidden="true">${b.fut ? '' : has ? `${b.taken}/${b.total}` : '–'}</span></div>`;
        }).join('')}</div>
        <div class="legend" aria-hidden="true"><span><i></i>${L('All popped', 'Tout ouvert')}</span><span><i class="lg--miss"></i>${L('Some missed', 'Des manquées')}</span><span><i class="lg--fut"></i>${L('Still to come', 'À venir')}</span></div>
      </section>
      <h2 class="eb sec">${L('BY MEDICATION', 'PAR MÉDICAMENT')}</h2>
      ${per.length ? per.map((p, j) => { const v = p.total ? p.taken / p.total : 0; return `<div class="pm">
          <div class="pm__top" aria-hidden="true"><b>${E(p.med.name)}</b><span>${p.taken}/${p.total}</span></div>
          <div class="hbar" role="img" aria-label="${E(L(`${p.med.name}: ${p.taken} of ${p.total} taken`, `${p.med.name} : ${p.taken} sur ${p.total} pris`))}">${v > 0 ? `<span class="hbar__fill${v < 1 ? ' hbar__fill--part' : ''}${anim && !rm() ? ' grow' : ''}" style="--v:${Math.round(v * 1e4) / 1e4};--c:${E(p.med.color)};animation-delay:${300 + j * 80}ms"></span>` : ''}</div></div>`; }).join('')
        : `<p class="help">${L('Nothing counted yet. Doses show up here once they are due.', 'Rien de compté pour l’instant. Les prises apparaissent ici une fois leur heure passée.')}</p>`}
      ${prn.length ? `<p class="prnnote"><i class="swatch" style="--c:${E(prn[0].color)}" aria-hidden="true"></i><span>${L(`<b>${E(andList(prn.map(m => m.name)))} ${prn.length > 1 ? 'are' : 'is'} as needed</b>, so ${prn.length > 1 ? "they aren't" : "it isn't"} scored. Taking fewer is never a miss.`, `<b>${E(andList(prn.map(m => m.name)))} ${prn.length > 1 ? 'sont' : 'est'} au besoin</b>, donc ${prn.length > 1 ? 'ils ne comptent' : 'il ne compte'} pas dans le score. En prendre moins n’est jamais un raté.`)}</span></p>` : ''}
      <p class="fine">${L('Counted on this phone only. Nobody else sees your score.', 'Compté sur ce téléphone uniquement. Personne d’autre ne voit ton score.')}</p>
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
const CAL_TAG = { ok: [L('UP TO DATE', 'À JOUR'), 'tag--mint'], stale: [L('NEEDS UPDATING', 'À METTRE À JOUR'), 'tag--amber'], none: [L('NOT ADDED', 'PAS AJOUTÉ'), 'tag--nap'], empty: [L('NOTHING TO ADD', 'RIEN À AJOUTER'), 'tag--nap'] };
// Notifications: web push from the Pillbell server, shown by the service worker even when the phone is locked.
const PUSH_TAG = { on: [L('ON', 'ACTIVÉES'), 'tag--mint'], error: [L('CHECK', 'À VÉRIFIER'), 'tag--amber'], denied: [L('BLOCKED', 'BLOQUÉES'), 'tag--block'] };
function pushHtml() {
  const p = ctx.push.status(), on = p.state === 'on' || p.state === 'error', can = ['off', 'on', 'error', 'busy'].includes(p.state), tag = PUSH_TAG[p.state];
  return `<div class="card pushcard"><div class="sr"><span class="ic">${I.bell}</span><div class="sr__b">
    <div class="sr__h"><h3 id="push-h">Notifications</h3>${tag ? `<span class="tag ${tag[1]}">${tag[0]}</span>` : ''}
      ${can ? `<button type="button" class="switch" role="switch" aria-checked="${on}" aria-labelledby="push-h" data-act="push" data-fid="push"${p.state === 'busy' ? ' disabled' : ''}><span></span></button>` : ''}</div>
    <p role="status">${E(p.line)}</p>
    ${on ? `<div class="btns"><button class="b sq" data-act="pushtest" data-fid="pushtest">${L('Send a test', 'Envoyer un test')}</button></div>` : ''}
  </div></div></div>`;
}
// The Reminders card: the phone's calendar is the alarm now. Settings shows it first.
function calendarHtml() {
  const st = core.calendarState(), [tag, tcls] = CAL_TAG[st], push = ctx.push.isOn();
  // with notifications on, the calendar is the alternative: drop the "not added" nag, keep ok/stale
  const lead = L({
    ok: 'Every scheduled lid is an event in your Pillbell calendar. It rings even when your phone is locked.',
    stale: 'Your meds changed since the last file. Delete the Pillbell calendar and add the new file.',
    none: 'Reminders live in your calendar. It rings even when your phone is locked. Pillbell keeps the log and checks your limits.',
    empty: 'Reminders live in your calendar. Fill a lid with set times, then add the file here.'
  }, {
    ok: 'Chaque case prévue est un événement de ton calendrier Pillbell. Il sonne même quand ton téléphone est verrouillé.',
    stale: 'Tes médicaments ont changé depuis le dernier fichier. Supprime le calendrier Pillbell et ajoute le nouveau fichier.',
    none: 'Les rappels vivent dans ton calendrier. Il sonne même quand ton téléphone est verrouillé. Pillbell tient le carnet et surveille tes limites.',
    empty: 'Les rappels vivent dans ton calendrier. Remplis une case avec des heures fixes, puis ajoute le fichier ici.'
  })[st];
  const btn = st === 'empty' ? '' : `<div class="btns"><button class="b b--pop sq" data-act="ics" data-fid="ics">${st === 'stale' ? L('Get the new file', 'Récupérer le nouveau fichier') : st === 'ok' ? L('Get the file again', 'Récupérer le fichier à nouveau') : L('Add to calendar', 'Ajouter au calendrier')}</button></div>`;
  return `<div class="card"><div class="sr"><span class="ic">${I.cal}</span><div class="sr__b">
    <div class="sr__h"><h3>${push ? L("Or use your phone's calendar", 'Ou passe par le calendrier du téléphone') : L("Your phone's calendar", 'Le calendrier de ton téléphone')}</h3>${!push || st === 'ok' || st === 'stale' ? `<span class="tag ${tcls}">${tag}</span>` : ''}</div>
    <p>${lead}</p>
    <p class="sr__note">${L('As-needed meds are not in the calendar. Log them in the Side pocket on Today.', 'Les médicaments au besoin ne sont pas dans le calendrier. Note-les dans la Petite poche d’Aujourd’hui.')}</p>
    ${btn}
    <details class="calhelp"${SET.calOpen ? ' open' : ''} data-calhelp>
      <summary data-fid="calhelp"><span>${L('Keep it in its own calendar', 'Le garder dans son propre calendrier')}</span>${I.chev}</summary>
      <div class="calhelp__b">${L(`
        <p>Every event is labelled Pillbell, so one search finds them all.</p>
        <h4>IPHONE</h4>
        <p>In Calendar, tap Calendars, Add Calendar, name it Pillbell. Open the file, tap Add All and choose Pillbell. To remove everything, delete that calendar.</p>
        <h4>ANDROID</h4>
        <p>On calendar.google.com: Settings, Add calendar, Create new calendar named Pillbell. Then Import &amp; export, pick the file and choose Pillbell. Set that calendar's default notification to 0 minutes so each dose alerts you. To remove everything, delete that calendar.</p>
        <p class="calhelp__tip">Changed your meds? Delete the Pillbell calendar and import the new file.</p>`, `
        <p>Chaque événement s’appelle Pillbell : une seule recherche les retrouve tous.</p>
        <h4>IPHONE</h4>
        <p>Dans Calendrier, touche Calendriers, puis Ajouter un calendrier, et nomme-le Pillbell. Ouvre le fichier, touche Tout ajouter et choisis Pillbell. Pour tout retirer, supprime ce calendrier.</p>
        <h4>ANDROID</h4>
        <p>Sur Google Agenda (calendar.google.com) : Paramètres, Ajouter un agenda, Créer un agenda nommé Pillbell. Puis Importer et exporter, choisis le fichier et sélectionne Pillbell. Règle la notification par défaut de cet agenda sur 0 minute pour que chaque prise te prévienne. Pour tout retirer, supprime cet agenda.</p>
        <p class="calhelp__tip">Tes médicaments ont changé ? Supprime le calendrier Pillbell et importe le nouveau fichier.</p>`)}
      </div>
    </details></div></div></div>`;
}
// "Put Pillbell on your home screen": its body, shared by Settings and the first-run card.
function installBits() {
  const installed = ctx.standalone() || !!ui.installed;
  if (ctx.standalone()) return { installed, p: L('Pillbell is on your home screen. Nice.', 'Pillbell est sur ton écran d’accueil. Bien joué.'), steps: '', btns: '' };
  return {
    installed,
    p: L('Opens like an app, one tap from your home screen, even offline.', 'S’ouvre comme une appli, à un geste de ton écran d’accueil, même hors ligne.'),
    steps: SET.howOpen ? L(`<ol class="steps"><li>iPhone: tap Share, then Add to Home Screen.</li><li>Android: tap the browser menu, then Install app.</li></ol>`, `<ol class="steps"><li>iPhone : touche Partager, puis Sur l’écran d’accueil.</li><li>Android : ouvre le menu du navigateur, puis Installer l’application.</li></ol>`) : '',
    btns: `${ctx.canInstall() ? `<button class="b b--pop sq" data-act="install" data-fid="install">${L('Install', 'Installer')}</button>` : ''}
      <button class="b sq" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}">${SET.howOpen ? L('Hide steps', 'Masquer les étapes') : L('Show me how', 'Montre-moi')}</button>
      ${installed ? '' : `<button class="b sq" data-act="didit" data-fid="didit">${L('I did it', 'C’est fait')}</button>`}`
  };
}
const DONE = () => L('DONE', 'FAIT');
const HOME_H = () => L('Put Pillbell on your home screen', 'Mets Pillbell sur ton écran d’accueil');
// First run: how the box works now (fill lids, the calendar rings, home screen).
function setupHtml() {
  const filled = core.S.meds.length > 0, ins = installBits(), p = ctx.push.status(), cal = p.state === 'unsupported' ? core.calendarState() === 'ok' : p.state === 'on';
  const done = [filled, cal, ins.installed], n = done.filter(Boolean).length;
  const step = (no, h, tag, ok, p, extra, btns) => `<div class="step"><span class="step__n" aria-hidden="true">${no}</span><div class="step__b">
    <div class="step__h"><h3>${h}</h3>${ok ? `<span class="tag tag--mint stamp">${tag}</span>` : ''}</div><p>${p}</p>${extra}${btns ? `<div class="btns">${btns}</div>` : ''}</div></div>`;
  return `<section class="setup on-cream" aria-labelledby="su-h">
    <div class="setup__hd"><h2 class="eb eb--cream" id="su-h">${L('HOW THE BOX WORKS', 'COMMENT MARCHE LE PILULIER')}</h2><span class="setup__n">${L(`${n} of 3`, `${n} sur 3`)}</span>
      <span class="minilids" aria-hidden="true">${done.map(d => `<i class="${d ? 'op' : ''}"></i>`).join('')}</span></div>
    ${step(1, L('Fill your lids', 'Remplis tes cases'), DONE(), filled, L('One medication, one colour, all its times. Pillbell logs every dose and checks your limits.', 'Un médicament, une couleur, toutes ses heures. Pillbell note chaque prise et surveille tes limites.'), '', '')}
    ${remindStep(step, p, cal)}
    ${step(3, HOME_H(), DONE(), ins.installed, ins.p, ins.steps, ins.btns)}
  </section>`;
}
// Step 2: notifications when this phone can have them, the calendar file when it can't.
function remindStep(step, p, ok) {
  if (p.state === 'unsupported') return step(2, L('Add them to your calendar', 'Ajoute-les à ton calendrier'), L('ADDED', 'AJOUTÉ'), ok, L("Your phone's calendar does the reminding: it rings even when your phone is locked. Once a lid is filled, tap Add to calendar on Today.", 'Le calendrier de ton téléphone s’occupe des rappels : il sonne même quand ton téléphone est verrouillé. Une fois une case remplie, touche Ajouter au calendrier dans Aujourd’hui.'), '', '');
  const on = p.state === 'on', canBtn = ['off', 'busy', 'error'].includes(p.state);
  const line = on ? L('Each lid pops up on your phone when it is due, even when it is locked. Log it right from the notification.', 'Chaque case surgit sur ton téléphone à son heure, même verrouillé. Note-la directement depuis la notification.')
    : p.state === 'off' || p.state === 'busy' ? L('Each lid pops up when it is due, even when your phone is locked. Only the times go to the Pillbell server.', 'Chaque case surgit à son heure, même quand ton téléphone est verrouillé. Seules les heures partent vers le serveur Pillbell.')
    : E(p.line);
  const btn = canBtn ? `<div class="btns"><button class="b b--pop sq" data-act="wpush" data-fid="wpush"${p.state === 'busy' ? ' disabled' : ''}>${L('Turn on notifications', 'Activer les notifications')}</button></div>` : '';
  const note = on ? '' : `<p class="step__note">${L("Rather not? Your phone's calendar can ring instead: tap Add to calendar on Today.", 'Pas envie ? Le calendrier de ton téléphone peut sonner à la place : touche Ajouter au calendrier dans Aujourd’hui.')}</p>`;
  return step(2, L('Let the box nudge you', 'Laisse le pilulier te faire signe'), L('ON', 'ACTIVÉ'), on, line, btn + note, '');
}
async function setupAction(act, redraw) {
  if (act === 'install') { await ctx.install(); redraw(); }
  else if (act === 'how') { SET.howOpen = !SET.howOpen; redraw('how'); }
  else if (act === 'didit') { ui.installed = true; saveUi(); SET.howOpen = false; redraw('how'); }
  else return false;
  return true;
}
const PRIVACY = () => `<div class="privacy">${I.lock}<div><b>${L('Everything stays on this phone.', 'Tout reste sur ce téléphone.')}</b><span>${ctx.push.isOn() ? L('No account, no tracking. For notifications, only your dose times go to the Pillbell server.', 'Pas de compte, pas de pistage. Pour les notifications, seules tes heures de prise partent vers le serveur Pillbell.') : L('No account, no cloud, no tracking.', 'Pas de compte, rien en ligne, pas de pistage.')}</span></div></div>
  <p class="fine">${L("Pillbell is a planner and a log, not medical advice. Follow your prescriber's instructions.", 'Un planning et un carnet : Pillbell n’est pas un avis médical. Suis les consignes de ton prescripteur.')}</p>`;
// Language picker: chips like the theme's other choices. Choosing reloads the page in that language.
const langHtml = () => {
  const cur = core.S.settings.lang || 'auto';
  return `<div class="card langcard"><div class="sr"><span class="ic">${I.lang}</span><div class="sr__b"><h3 id="lang-h">${L('Language', 'Langue')}</h3>
    <div class="btns" role="group" aria-labelledby="lang-h">${core.LANGS.map(([id, label]) => `<button type="button" class="b sq${id === cur ? ' b--on' : ''}" data-act="lang" data-id="${id}" data-fid="lang-${id}" aria-pressed="${id === cur}"${id === 'en' ? ' lang="en"' : id === 'fr' ? ' lang="fr"' : ''}>${E(label())}</button>`).join('')}</div></div></div></div>`;
};

const IN_USE = () => L('IN USE', 'ACTIF');
const pageSettings = page('settings', (el, arg, re) => {
  let alive = true;
  if (!re) { SET.confirm = null; SET.file = null; }
  function draw(intro, focusFid) {
    if (!alive) return;
    const S = core.S.settings, theme = ctx.THEMES.find(t => t.id === S.theme) || ctx.THEMES[0];
    const conf = SET.confirm, ins = installBits();
    el.innerHTML = `<div class="app"><div class="pg${intro ? ' enter' : ''}" data-scroll>
      <h1 class="ttl">${L('Settings', 'Réglages')}</h1>
      <h2 class="eb sec sec--first">${L('REMINDERS', 'RAPPELS')}</h2>
      ${pushHtml()}
      ${calendarHtml()}
      <h2 class="eb sec">${L('HOME SCREEN', 'ÉCRAN D’ACCUEIL')}</h2>
      <div class="card"><div class="sr"><span class="ic">${I.home}</span><div class="sr__b">
        <div class="sr__h"><h3>${HOME_H()}</h3>${ins.installed ? `<span class="tag tag--mint">${DONE()}</span>` : ''}</div>
        <p>${ins.p}</p>${ins.steps}${ins.btns ? `<div class="btns">${ins.btns}</div>` : ''}</div></div></div>
      <h2 class="eb sec">${L('YOUR DATA', 'TES DONNÉES')}</h2>
      <div class="card">
        <div class="sr"><span class="ic">${I.down}</span><div class="sr__b"><h3>${L('Save a backup file', 'Enregistrer une sauvegarde')}</h3><p>${L('Keep it safe, or carry the box to a new phone.', 'Garde-la au chaud, ou emmène le pilulier sur un nouveau téléphone.')}</p>
          <div class="btns"><button class="b sq" data-act="export" data-fid="export">${L('Save backup', 'Sauvegarder')}</button></div></div></div>
        <div class="sr"><span class="ic">${I.up}</span><div class="sr__b"><h3>${L('Restore a backup file', 'Restaurer une sauvegarde')}</h3><p>${L('Replaces the meds and history on this phone.', 'Remplace les médicaments et l’historique de ce téléphone.')}</p>
          ${conf === 'import' && SET.file ? `<div class="confirm on-cream" role="alert"><p>${L(`Replace ${plural(core.S.meds.length, 'medication')} and all history with "${E(SET.file.name)}"? This can't be undone.`, `Remplacer ${P(core.S.meds.length, '', '', 'médicament')} et tout l’historique par « ${E(SET.file.name)} » ? Impossible de revenir en arrière.`)}</p>
            <div class="confirm__acts"><button class="b sq" data-act="cancel" data-fid="keepmine">${L('Keep mine', 'Garder les miens')}</button><button class="b b--danger-fill sq" data-act="doimport" data-fid="doimport">${L('Replace', 'Remplacer')}</button></div></div>`
            : `<div class="btns"><button class="b sq" data-act="import" data-fid="import">${L('Restore backup', 'Restaurer')}</button></div>`}
          <input type="file" accept="application/json,.json" data-file hidden></div></div>
        <div class="sr"><span class="ic ic--danger">${I.trash}</span><div class="sr__b"><h3>${L('Erase everything', 'Tout effacer')}</h3><p>${L('Every medication, the history and these settings.', 'Chaque médicament, l’historique et ces réglages.')}</p>
          ${conf === 'wipe' ? `<div class="confirm on-cream" role="alert"><p>${L("Empty the whole box? This can't be undone. Save a backup first if you might want it back.", 'Vider tout le pilulier ? Impossible de revenir en arrière. Fais d’abord une sauvegarde si tu risques d’en avoir besoin.')}</p>
            <div class="confirm__acts"><button class="b sq" data-act="cancel" data-fid="keepall">${L('Keep it all', 'Tout garder')}</button><button class="b b--danger-fill sq" data-act="dowipe" data-fid="dowipe">${L('Erase', 'Effacer')}</button></div></div>`
            : `<div class="btns"><button class="b b--danger sq" data-act="wipe" data-fid="wipe">${L('Erase everything', 'Tout effacer')}</button></div>`}</div></div>
      </div>
      <h2 class="eb sec">${L('LOOK', 'APPARENCE')}</h2>
      <a class="card linkrow sq" href="#/themes" data-fid="themes"><span class="ic">${I.box}</span><span class="sr__b"><b>${L('Theme', 'Thème')}</b><span>${E(theme.name)}${L('. Pick the look you like.', '. Choisis le look qui te plaît.')}</span></span><span class="tag tag--pop">${IN_USE()}</span></a>
      ${langHtml()}
      ${PRIVACY()}
    </div>${nav('settings', intro)}</div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    // arriving from Today's "How it works": open the steps and bring the card into view
    if (SET.calOpen && intro) r.querySelector('[data-calhelp]')?.scrollIntoView({ block: 'nearest' });
    r.querySelector('[data-calhelp]').addEventListener('toggle', e => { SET.calOpen = e.target.open; });
    r.querySelector('[data-file]').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      SET.file = f; SET.confirm = 'import'; draw(false, 'keepmine');
    });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, f => draw(false, f))) return;
      if (act === 'push') ctx.toast(await (ctx.push.isOn() ? ctx.push.disable() : ctx.push.enable()));
      else if (act === 'pushtest') ctx.toast(await ctx.push.test());
      else if (act === 'ics') {
        const was = SET.calOpen; SET.calOpen = true;   // exportIcs saves and redraws: open the steps first
        if (core.exportIcs()) { ctx.toast(L('Open the file and add it to a calendar named Pillbell. Steps just below.', 'Ouvre le fichier et ajoute-le à un calendrier nommé Pillbell. Les étapes sont juste en dessous.')); }
        else { SET.calOpen = was; ctx.toast(NOTHING_ICS()); }
      }
      else if (act === 'lang') { const id = t.dataset.id; if (id !== (core.S.settings.lang || 'auto')) ctx.setLang(id); }
      else if (act === 'export') { core.exportBackup(); ctx.toast(L('Backup saved to your downloads.', 'Sauvegarde enregistrée dans tes téléchargements.')); }
      else if (act === 'import') { const f = r.querySelector('[data-file]'); f.value = ''; f.click(); }
      else if (act === 'cancel') { const was = SET.confirm; SET.confirm = null; SET.file = null; draw(false, was === 'wipe' ? 'wipe' : 'import'); }
      else if (act === 'doimport') {
        const f = SET.file; SET.confirm = null; SET.file = null;
        try {
          await core.importBackup(f);
          core.setSetting('onboarded', true);
          ctx.toast(L(`Backup restored: ${plural(core.S.meds.length, 'medication')}.`, `Sauvegarde restaurée : ${P(core.S.meds.length, '', '', 'médicament')}.`));
          if (core.S.settings.theme !== 'lidbox') ctx.setTheme(core.S.settings.theme);
        } catch (err) { ctx.toast(L("That file isn't a Pillbell backup.", 'Ce fichier n’est pas une sauvegarde Pillbell.')); draw(false, 'import'); }
      } else if (act === 'wipe') { SET.confirm = 'wipe'; draw(false, 'keepall'); }
      else if (act === 'dowipe') {
        SET.confirm = null; ui = {}; saveUi(); core.wipe();
        // wipe() resets the theme setting too; keep wearing this box
        core.setSetting('theme', 'lidbox');
        ctx.toast(L('Everything erased. Fresh box.', 'Tout est effacé. Pilulier tout neuf.')); ctx.go('#/welcome');
      }
    });
  }
  draw(!re);
  return { destroy() { alive = false; } };
});

const pageWelcome = page('welcome', (el, arg, re) => {
  let alive = true;
  function draw(intro, focusFid) {
    if (!alive) return;
    el.innerHTML = `<div class="app"><div class="pg${intro ? ' enter' : ''}" data-scroll>
      <h1 class="ttl">${L('Quick setup', 'Mise en route')}</h1>
      <p class="sub">${L('Pillbell keeps the plan and the log, and makes sure you hear about each lid.', 'Pillbell tient le planning et le carnet, et s’assure que chaque case te fasse signe.')}</p>
      ${setupHtml()}
      ${PRIVACY()}
    </div>
    <footer class="wfoot"><a class="pb pb--block sq" href="#/add" data-act="first" data-fid="first">${L('Fill your first lid', 'Remplis ta première case')}</a>
      <button class="skip" data-act="skip" data-fid="skip">${L('Skip for now', 'Passer pour l’instant')}</button></footer></div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, f => draw(false, f))) return;
      if (act === 'wpush') { ctx.toast(await ctx.push.enable()); return; }
      if (act === 'first' || act === 'skip') { e.preventDefault(); core.setSetting('onboarded', true); ctx.go(act === 'first' ? '#/add' : '#/today'); }
    });
  }
  draw(!re);
  return { destroy() { alive = false; } };
});

const pageThemes = page('themes', (el, arg, re) => {
  const cur = core.S.settings.theme;
  el.innerHTML = `<div class="app"><div class="pg${re ? '' : ' enter'}" data-scroll>
    <div class="backhd"><a class="xbtn sq" href="#/settings" aria-label="${L('Back to Settings', 'Retour aux Réglages')}" data-fid="back">${I.back}</a><h1 class="ttl">${L('Themes', 'Thèmes')}</h1></div>
    <p class="sub">${L('Same pills, same plan, a different box. Your data stays as it is.', 'Mêmes cachets, même planning, un autre pilulier. Tes données ne bougent pas.')}</p>
    ${ctx.THEMES.map((t, i) => {
      const sw = t.swatch || [], on = t.id === cur || (!ctx.THEMES.some(x => x.id === cur && x.ready) && i === 0);
      return `<article class="tc${on ? ' tc--cur' : ''}${re ? '' : ' rise'}" style="animation-delay:${i * 60}ms"${on ? ' aria-current="true"' : ''}>
        <div class="tc__ph" aria-hidden="true" style="background:${E(sw[0] || '#fff')}"><i class="t1" style="background:${E(sw[1] || '#000')}"></i><i class="t2" style="background:${E(sw[2] || '#888')}"></i>
          <i class="t3" style="background:${E(sw[3] || '#ccc')}"></i><i class="t4" style="background:${E(sw[4] || '#eee')}"></i></div>
        <div class="tc__b"><h2>${E(t.name)}</h2><p>${E(t.tagline || '')}</p>
          ${on ? `<span class="tag tag--pop">${IN_USE()}</span>` : t.ready
            ? `<button class="b b--pop sq" data-act="wear" data-id="${E(t.id)}" data-fid="wear-${E(t.id)}">${L('Wear this one', 'Enfiler celui-ci')}</button>`
            : `<button class="b b--soon" disabled aria-disabled="true">${L('Coming soon', 'Bientôt')}</button>`}</div>
      </article>`;
    }).join('')}
  </div>${nav('settings', !re)}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act="wear"]'); if (!t) return;
    ctx.setTheme(t.dataset.id);
    ctx.toast(L('New look on.', 'Nouveau look enfilé.'));
  });
});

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
  leave
};
