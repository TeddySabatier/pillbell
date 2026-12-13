// The Daily Dose: your doses, printed as a front-page newspaper.
// Source of truth for look, copy and motion: the designer's DESIGN-SPEC.md and artboards D01-D07.
// Behaviour mirrors the Gumball reference theme; all data and logic come from js/core.js.

import { L, locale, LANGS } from '../../js/i18n.js';

let core, ctx;
const bind = c => { ctx = c; core = c.core; };
const E = s => core.esc(s);
const rm = () => ctx.reduceMotion();
const MAIN = new Set(['today', 'meds', 'stats', 'settings', 'themes']);
const OPEN = new Set(['due', 'upcoming', 'missed']);
const INK_NAMES = { '#FF9A52': ['Tangerine', 'mandarine'], '#FFD84A': ['Lemon', 'citron'], '#7CCBFF': ['Sky', 'ciel'], '#B79CFF': ['Lilac', 'lilas'], '#FF8FC7': ['Pink', 'rose'], '#7FE0A8': ['Mint', 'menthe'], '#FF6B6B': ['Coral', 'corail'], '#FFFFFF': ['Plain white', 'blanche'] };
const inkName = c => { const n = INK_NAMES[c]; return n ? L(`${n[0]} ink`, `Encre ${n[1]}`) : c; };
// Day names in the app's language (2024-01-07 was a Sunday); en-GB gives Sunday, Monday...
const dayFull = d => { const s = new Date(2024, 0, 7 + d).toLocaleDateString(locale(), { weekday: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); };

// Small UI memory that is not app data (headline show seen today, home-screen step done...). Never leaves the phone.
const LS = 'pillbell.dailydose.ui';
let ui = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const saveUi = () => { try { localStorage.setItem(LS, JSON.stringify(ui)); } catch (e) { /* private mode */ } };

// ---------- helpers ----------
function replay(el, cls) { if (!el || rm()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const wait = ms => new Promise(r => setTimeout(r, ms));
const fmtDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(s + 'T00:00').toLocaleDateString(locale(), o);
const plural = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;
// French: singular for 0 and 1
const pluralFr = (n, w, p = w + 's') => `${n} ${n <= 1 ? w : p}`;

function nextFrame(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); }
const sel = k => `[data-key="${CSS.escape(k)}"]`;
const ink = (c, cls = '') => `<span class="ink${cls ? ' ' + cls : ''}" style="--c:${E(c)}" aria-hidden="true"></span>`;
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const fromMin = m => `${core.pad(Math.floor(m / 60))}:${core.pad(m % 60)}`;
function dayWord(date, now = new Date()) {
  const a = core.ymd(date), t = core.ymd(now), tm = core.ymd(core.addDays(now, 1));
  if (a === t) return L('today', 'aujourd’hui');
  if (a === tm) return L('tomorrow', 'demain');
  return date.toLocaleDateString(locale(), { weekday: 'short' });
}
// "Presses roll again ___": tomorrow is implied, so it only says the time.
function nextAtText(nx, now) {
  const a = core.ymd(nx.d.due), t = core.ymd(now), tm = core.ymd(core.addDays(now, 1));
  const pre = a === tm ? '' : a === t ? L('today ', 'aujourd’hui ') : dayWord(nx.d.due, now) + ' ';
  return `${pre}${L('at', 'à')} ${nx.d.time}`;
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
  slipEl.innerHTML = `<span class="dd-toast__t">${E(msg)}</span>${undo ? `<button type="button" class="dd-toast__u sq">${L('Undo', 'Annuler')}</button>` : ''}`;
  slipEl.classList.toggle('is-high', !document.querySelector('#app .nv'));
  slipEl.hidden = false; replay(slipEl, 'is-in');
  clearTimeout(slipT); slipT = setTimeout(hideSlip, undo ? 4000 : 3200);
  if (undo) slipEl.querySelector('button').addEventListener('click', () => { hideSlip(); undo(); });
}

// ---------- amounts, limits ----------
const COUNTABLE = ['tablet', 'capsule', 'drop', 'puff'];
const num = n => String(Math.round(n * 1000) / 1000);   // machine form (aria values)
const numL = n => L(num(n), num(n).replace('.', ','));   // on screen: decimal comma in French
const unitWord = u => core.unitLabel(u, 2);
const UNIT_LONG = { mg: ['milligrams', 'milligrammes'], mcg: ['micrograms', 'microgrammes'], g: ['grams', 'grammes'], ml: ['millilitres', 'millilitres'], IU: ['international units', 'unités internationales'] };
const unitLong = u => UNIT_LONG[u] ? L(...UNIT_LONG[u]) : unitWord(u);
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
// Max/gap on the med itself, or a keep-apart rule from either side: worth a checkTake before logging.
const guarded = m => !!m && (core.hasLimits(m) || core.apartRules(m.id).length > 0);
const whenAt = t => `${isToday(t) ? L('at', 'à') : L('yesterday at', 'hier à')} <b>${core.hm(new Date(t))}</b>`;
const apartHtml = p => L(`You logged <b>${E(p.other)}</b> ${whenAt(p.last)}. Keep them <b>${core.gapText(p.gap)}</b> apart, so next from <b>${clockAt(p.next)}</b>.`,
  `Tu as noté <b>${E(p.other)}</b> ${whenAt(p.last)}. Garde <b>${core.gapText(p.gap)}</b> d’écart entre les deux, donc prochain dès <b>${clockAt(p.next)}</b>.`);
const nothingText = c => L(`Nothing logged. ${hasMax(c) ? 'Room again at' : 'Next one OK from'} ${clockAt(c.nextOk)}.`,
  `Rien de noté. ${hasMax(c) ? 'De nouveau possible à' : 'Prochain possible dès'} ${clockAt(c.nextOk)}.`);
const anywayText = () => L(`Logged at ${core.hm(new Date())}, over your limit.`, `Noté à ${core.hm(new Date())}, au-dessus de ta limite.`);

// ---------- "Hold the presses." (the over-limit sheet) ----------
function holdFacts(c) {
  return c.problems.map(p => p.type === 'max'
    ? `<p class="fact"><b class="k">Max</b><span>${L(`That would make <b>${E(amt(p.after, c.unit))}</b> in 24 h. Your max is <b>${E(amt(p.max, c.unit))}</b>.`,
      `Ça ferait <b>${E(amt(p.after, c.unit))}</b> en 24 h. Ton max est de <b>${E(amt(p.max, c.unit))}</b>.`)}</span></p>`
    : p.type === 'gap'
    ? `<p class="fact"><b class="k">${L('Gap', 'Écart')}</b><span>${L(`Last one was ${whenAt(p.last)}. Your gap is <b>${core.gapText(p.gap)}</b>, so next from <b>${clockAt(p.next)}</b>.`,
      `Dernière prise ${whenAt(p.last)}. Ton écart est de <b>${core.gapText(p.gap)}</b>, donc prochaine dès <b>${clockAt(p.next)}</b>.`)}</span></p>`
    : p.type === 'apart'
    ? `<p class="fact"><b class="k">${L('Apart', 'Espacer')}</b><span>${apartHtml(p)}</span></p>`
    : '').join('');
}
const HOLD = { open: null };
// items: [{med, c, time?}]. Resolves 'primary' | 'secondary' | 'dismiss'.
function hold({ items, inertEl, opener, primary = L('Not now', 'Pas maintenant'), secondary = L('Log it anyway', 'Le noter quand même') }) {
  HOLD.open?.cancel();
  return new Promise(done => {
    let fi = 0;
    const groups = items.map(({ med, c, time }) => `<div class="hold__grp"><p class="hold__med">${ink(med.color)}<span>${E([med.name, core.doseText(med)].filter(Boolean).join(' ') + (time ? `, ${time}` : ''))}</span></p>
      <div class="hold__facts">${holdFacts(c).replace(/<p class="fact">/g, () => `<p class="fact" style="animation-delay:${200 + 60 * fi++}ms">`)}</div></div>`).join('');
    const html = `<div class="hold" role="alertdialog" aria-modal="true" aria-labelledby="hold-t" aria-describedby="hold-facts">
      <div class="hold__scrim" data-act="dismiss"></div>
      <div class="hold__sheet">
        <div class="hold__hd"><p class="k">${items.every(i => i.c.problems.every(p => p.type === 'apart')) ? L("Editor's note: too close", 'Note de la rédaction : trop rapproché') : L("Editor's note: over your limit", 'Note de la rédaction : au-dessus de ta limite')}</p><h2 class="hold__t pd no" id="hold-t">${L('Hold the presses.', 'Minute, papillon.')}</h2>
          <p class="hold__sub">${L(`We're not running ${items.length > 1 ? 'these' : 'this one'} yet.`, `On ne publie pas ${items.length > 1 ? 'ceux-là' : 'celui-ci'} tout de suite.`)}</p></div>
        <div class="hold__body">
          <div id="hold-facts">${groups}</div>
          <p class="hold__fine">${L('These are the limits you set from the leaflet or your doctor. If your doctor told you otherwise, you can still log it.', 'Ce sont les limites que tu as notées d’après la notice ou ton médecin. Si ton médecin t’a dit autre chose, tu peux quand même le noter.')}</p>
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
  bell: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 16v-5a6 6 0 0112 0v5l2 2H4zM10 21h4"/></svg>',
  cal: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"/></svg>'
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
const crashHtml = () => `<div class="app"><header class="sec"><div class="sec__mast"><span class="mast">The Daily Dose</span><span class="k">${L('Errata', 'Erratum')}</span></div><h1 class="sec__t pd">${L('Misprint.', 'Coquille.')}</h1>
  <p class="deck">${L('This page came off the press crooked. Your data is safe.', 'Cette page est sortie de travers des rotatives. Tes données sont en sécurité.')}</p></header><div class="page"><a class="btn btn--ink sq" href="#/today">${L('Back to today', 'Retour à la une')}</a></div></div>`;

// French "Today" is the front page: "À la une" fits the 64 px column where "Aujourd'hui" cannot.
const NAV = [['today', 'A', L('Today', 'À la une')], ['meds', 'B', L('My meds', 'Mes médocs')], ['add', '+', L('Add', 'Ajouter')], ['stats', 'C', 'Stats'], ['settings', 'D', L('Settings', 'Réglages')]];
const nav = active => `<nav class="nv" aria-label="${L('Main', 'Principal')}">${NAV.map(([id, l, label]) => id === 'add'
  ? `<a class="ad sq" href="#/add" aria-label="${L('Add a medication', 'Ajouter un médicament')}" data-fid="nav-add"><b aria-hidden="true">${l}</b><span>${label}</span></a>`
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
const DECKS = L(['Sources confirm a glass of water is standing by.', 'Toast reportedly supportive.', 'Dessert remains under negotiation.', 'Our correspondent reports no queue at the tap.'],
  ['Selon nos sources, un verre d’eau se tient prêt.', 'La tartine apporterait son soutien.', 'Le dessert reste en cours de négociation.', 'Notre envoyé spécial signale zéro file d’attente au robinet.']);
function todayModel(now = new Date()) {
  // A dose that was already over when the medication was added is not "missed": it predates it.
  const doses = core.dosesFor(now).map(d => {
    let st = core.stateOf(d, now);
    if (st === 'missed' && d.due < d.med.created) st = 'before';
    const c = (OPEN.has(st) || st === 'before') && guarded(d.med) ? core.checkTake(d.med.id, { now: +now, skipKey: d.key }) : null;
    return { ...d, st, hold: c && !c.ok ? c : null };
  });
  const open = doses.filter(d => OPEN.has(d.st));
  const target = open.find(d => d.st === 'due') || open.find(d => d.st === 'upcoming') || null;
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
    if (c.ok) st = { k: 'go', text: L('Good to go', 'Feu vert') };
    else if (hasMax(c)) st = { k: 'max', text: L(`${c.used > max + 1e-9 ? 'Over your max' : 'Max reached'}. Room again at ${clockAt(c.nextOk, +now)}`, `${c.used > max + 1e-9 ? 'Au-dessus de ton max' : 'Max atteint'}. De nouveau possible à ${clockAt(c.nextOk, +now)}`) };
    else st = { k: 'wait', text: L(`Next one OK from ${clockAt(c.nextOk, +now)}`, `Prochain possible dès ${clockAt(c.nextOk, +now)}`) };
  }
  return { m, c, list, max, used: c.used, st, sig: [m.id, m.name, m.color, m.amount, m.unit, m.maxDay, m.minGap, list.map(x => x.t).join(','), st?.text].join('|') };
}
const sigOf = M => M.doses.map(d => d.key + d.st + (d.hold ? 'h' : '')).join() + '/' + core.S.meds.length + '/' + M.prn.map(p => p.sig).join(';') + '/' + (M.target ? M.target.key : '');

// Module-level so animations survive main.js re-rendering the page after every save.
const T = { busy: false, sig: '' };
const PN = { closed: new Set(), all: new Set(), fresh: null, prevV: new Map() };

function kickerOf(d, now = new Date()) {
  if (d.st === 'due') return L(`Due now, ${d.time}`, `À prendre, ${d.time}`);
  return L(`Next up, ${d.time}, in ${core.until(d.due - now)}`, `À suivre, ${d.time}, dans ${core.until(d.due - now)}`);
}
const words = (txt, redN = 0) => txt.split(' ').map((w, i) => `<span class="w${i < redN ? ' w--red' : ''}">${E(w)}</span>`).join(' ');

function leadHtml(M) {
  const t = M.target;
  if (t) {
    const sub = [core.doseText(t.med), t.med.note].filter(Boolean).join(', ');
    const label = L(`I took it: ${[t.med.name, core.doseText(t.med)].filter(Boolean).join(' ')}, ${t.time}${t.hold ? ', over your limit right now' : ''}`,
      `Je l’ai pris : ${[t.med.name, core.doseText(t.med)].filter(Boolean).join(' ')}, ${t.time}${t.hold ? ', au-dessus de ta limite pour l’instant' : ''}`);
    return `<p class="k lead__k${t.st === 'due' ? ' is-due' : ''}" data-countdown>${E(kickerOf(t, M.now))}</p>
      <h2 class="lead__h pd${t.med.name.length > 22 ? ' is-long' : ''}" id="lead">${E(t.med.name)}</h2>
      ${sub ? `<p class="lead__dose">${E(sub)}</p>` : ''}
      <p class="lead__deck">${E(DECKS[toMin(t.time) % 4])}</p>
      <div class="lead__acts"><button type="button" class="btn btn--ink take sq" data-act="lead" data-key="${E(t.key)}" data-fid="lead" aria-label="${E(label)}"><span class="k">${L('Stop the presses', 'Arrêtez les rotatives')}</span><span>${L('I TOOK IT', 'JE L’AI PRIS')}</span></button>
        <button type="button" class="btn btn--out lead__skip sq" data-act="skipdose" data-key="${E(t.key)}" data-fid="skipdose" aria-label="${E(L(`Skip ${t.med.name}, ${t.time}`, `Passer ${t.med.name}, ${t.time}`))}">${L('Skip', 'Passer')}</button></div>`;
  }
  const nx = core.nextDose(M.now);
  const nextAt = nx ? nextAtText(nx, M.now) : '';
  let k, h, deck, extra = '', red = 0, long = false;
  if (!core.S.meds.length) {
    k = L('Stop press', 'Dernière minute'); h = L('Nothing to report. Yet.', 'Rien à signaler. Pour l’instant.'); deck = L('This paper runs on medications, and it has none on file.', 'Ce journal carbure aux médicaments, et il n’en a aucun en stock.');
    extra = `<a class="btn btn--red sq lead__cta" href="#/add" data-fid="first">${L('Place your first listing', 'Publie ta première annonce')}</a>`;
  } else if (M.N && M.C && M.taken.length === M.C) {
    k = L('Late city final', 'Dernière édition'); red = 2;
    // the first two words print red: "Extra\u202F!" keeps each "!" glued to its word
    h = L(`Extra! Extra! ${M.C === 1 ? "Today's dose is down" : `All ${M.C} doses down`}`, `Extra\u202F! Extra\u202F! ${M.C === 1 ? 'Prise du jour avalée' : `Les ${M.C} prises avalées`}`);
    deck = L(`Officials confirm nothing left to swallow today.${nx ? ` Presses roll again ${nextAt}.` : ''}`, `C’est officiel : plus rien à avaler aujourd’hui.${nx ? ` Les rotatives repartent ${nextAt}.` : ''}`);
  } else if (M.N && M.missed.length) {
    k = L("That's today's edition", 'L’édition du jour est bouclée'); h = L(`${plural(M.missed.length, 'dose')} missed`, `${pluralFr(M.missed.length, 'prise manquée', 'prises manquées')}`); long = true;
    deck = L('Took one late? Tap it in the listings. No scolding in this paper.', 'Pris en retard ? Touche-le dans les annonces. Ici, on ne gronde personne.');
  } else if (M.N) {
    k = L("That's today's edition", 'L’édition du jour est bouclée'); h = L('All filed for today', 'Tout est classé pour aujourd’hui'); long = true;
    deck = L(`Every listing has its answer.${nx ? ` Presses roll again ${nextAt}.` : ''}`, `Chaque annonce a sa réponse.${nx ? ` Les rotatives repartent ${nextAt}.` : ''}`);
  } else if (M.prn.length && !core.S.meds.some(m => m.mode !== 'asneeded' && core.isActive(m))) {
    k = L('Scheduled doses: none', 'Prises prévues : aucune'); h = L('Nothing on the clock', 'Rien à l’horaire'); deck = L('Your as-needed meds are in the Sidebar, below.', 'Tes médicaments au besoin sont dans l’encadré, plus bas.');
  } else {
    const wd = M.now.toLocaleDateString(locale(), { weekday: 'long' });
    k = L(`${wd} edition`, `Édition du ${wd}`); h = L('Slow news day', 'Calme plat');
    deck = L(`Nothing to take today.${nx ? ` Next edition: ${dayWord(nx.d.due, M.now)} at ${nx.d.time}, ${nx.d.med.name}.` : ''}`,
      `Rien à prendre aujourd’hui.${nx ? ` Prochaine édition : ${dayWord(nx.d.due, M.now)} à ${nx.d.time}, ${nx.d.med.name}.` : ''}`);
  }
  return `<p class="k lead__k">${E(k)}</p><h2 class="lead__h pd${long ? ' is-long' : ''}" id="lead" data-headline>${words(h, red)}</h2>
    <p class="lead__deck">${E(deck)}</p>${extra}`;
}

function rowHtml(d, M, i, intro) {
  const isTarget = M.target && M.target.key === d.key;
  const tag = d.hold ? `<span class="tag tag--hold">${L('Hold up', 'Minute')}</span>` : {
    taken: `<span class="stamp">${L('TAKEN', 'PRIS')}</span>`,
    skipped: `<span class="tag tag--soft">${L('skipped', 'sauté')}</span>`,
    missed: `<span class="tag tag--missed">${L('MISSED', 'MANQUÉ')}</span>`,
    before: `<span class="tag tag--soft">${L('before you added it', 'avant son ajout')}</span>`,
    due: `<span class="tag tag--due">${L('DUE NOW', 'À PRENDRE')}</span>`,
    upcoming: isTarget ? `<span class="tag tag--soft tag--next">${L('next up', 'à suivre')}</span>` : `<span class="tag tag--soft">${L('later', 'plus tard')}</span>`
  }[d.st];
  const word = L({ taken: 'taken', skipped: 'skipped', missed: 'missed', before: 'before you added it', due: 'due now', upcoming: 'later today' },
    { taken: 'pris', skipped: 'sauté', missed: 'manqué', before: 'avant son ajout', due: 'à prendre', upcoming: 'plus tard aujourd’hui' })[d.st];
  const act = d.st === 'taken' || d.st === 'skipped' ? L('Tap to undo', 'Touche pour annuler') : L('Tap to mark taken', 'Touche pour marquer pris');
  const sub = [core.doseText(d.med), d.med.note].filter(Boolean).join(', ');
  const who = `${d.time} ${d.med.name}${sub ? ' ' + sub : ''}`;
  const label = d.hold ? L(`${who}, ${word}, over your limit right now, tap for details`, `${who}, ${word}, au-dessus de ta limite pour l’instant, touche pour les détails`) : `${who}, ${word}. ${act}`;
  const quiet = d.st === 'skipped' || d.st === 'before';
  return `<button type="button" class="row${intro ? ' press' : ''}${quiet ? ' row--quiet' : ''}" data-act="row" data-key="${E(d.key)}" data-fid="row-${E(d.key)}"
    aria-label="${E(label)}"${intro ? ` style="animation-delay:${Math.min(i, 10) * 60}ms"` : ''}>
    <span class="row__time pd">${d.time}</span>${ink(d.med.color, 'row__ink')}
    <span class="row__txt"><b>${E(d.med.name)}</b>${sub ? ' ' + E(sub) : ''}${d.hold ? `<i class="row__hold">${L('over your limit right now', 'au-dessus de ta limite pour l’instant')}</i>` : ''}</span>
    <span class="row__st">${tag}</span></button>`;
}

// ---------- Sidebar (as-needed meds) ----------
function prnHtml(p, i, intro) {
  const m = p.m, id = E(m.id), fr = !intro && PN.fresh === m.id;
  const hid = `pn-${i}`, mid = `${hid}-m`, sid = `${hid}-s`, lid = `${hid}-log`;
  const ms = p.max ? meterState(p.used, p.max, m.amount) : null;
  let lbl, meter = '';
  if (ms) {
    lbl = L(`<b class="pd">${num(p.used)}</b> of ${E(amt(p.max, m.unit))} in the last 24 h${ms.over ? '. Over your max.' : ms.near ? '. Nearly there.' : ''}`,
      `<b class="pd">${numL(p.used)}</b> sur ${E(amt(p.max, m.unit))} ces dernières 24 h${ms.over ? '. Au-dessus de ton max.' : ms.near ? '. Presque au max.' : ''}`);
    const vt = L(`${num(p.used)} of ${num(p.max)} ${unitLong(m.unit)} in the last 24 hours${ms.over ? ', over your max' : ''}`,
      `${numL(p.used)} sur ${numL(p.max)} ${unitLong(m.unit)} ces dernières 24 heures${ms.over ? ', au-dessus de ton max' : ''}`);
    meter = `<div class="meter" role="meter" aria-labelledby="${mid}" aria-valuemin="0" aria-valuemax="${num(p.max)}" aria-valuenow="${num(Math.min(p.used, p.max))}"
      aria-valuetext="${E(vt)}" data-meter="${id}" style="--v:${ms.v}${ms.slots ? `;--slots:${ms.slots}` : ''}"><span class="meter__fill${ms.v > 0 && ms.v < 1 ? ' part' : ''}"></span>${ms.slots ? '<span class="meter__ticks" aria-hidden="true"></span>' : ''}</div>`;
  } else lbl = `<b class="pd">${p.list.length}</b> ${L('in the last 24 h', 'ces dernières 24 h')}`;
  const st = p.st, go = !st || st.k === 'go';
  const open = p.list.length > 0 && !PN.closed.has(m.id), all = PN.all.has(m.id);
  const rows = (all ? p.list : p.list.slice(0, 3)).map((x, j) => {
    const lab = (isToday(x.t) ? '' : L('Yest. ', 'Hier ')) + core.hm(new Date(x.t));
    return `<li class="lg${fr && j === 0 ? ' press' : ''}"><b class="lg__t pd">${lab}</b><span class="lg__d">${x.a ? E(amt(x.a, m.unit)) : ''}</span>
      <button type="button" class="ub sq" data-act="prnundo" data-id="${id}" data-t="${x.t}"${x.key ? ` data-key="${E(x.key)}"` : ''} data-fid="undo-${id}-${x.t}" aria-label="${E(L(`Undo ${m.name} at ${lab}`, `Annuler ${m.name} de ${lab}`))}">${L('Undo', 'Annuler')}</button></li>`;
  }).join('');
  const more = !all && p.list.length > 3 ? `<li class="lg lg--more"><button type="button" class="lg__all" data-act="prnall" data-id="${id}" data-fid="prnall-${id}">${L(`Show ${p.list.length - 3} earlier`, p.list.length - 3 === 1 ? 'Voir la précédente' : `Voir les ${p.list.length - 3} précédentes`)}</button></li>` : '';
  return `<article class="pn${ms?.cls ? ' ' + ms.cls : ''}" data-prn="${id}" aria-labelledby="${hid}">
    <div class="pn__top">${ink(m.color)}<h3 class="pn__name pd" id="${hid}">${E(m.name)}</h3>${core.doseText(m) ? `<b class="pn__amt">${E(core.doseText(m))}</b>` : ''}</div>
    <p class="pn__lbl" id="${mid}">${lbl}</p>${meter}
    ${!guarded(m) ? `<a class="pn__add" href="#/edit/${encodeURIComponent(m.id)}" data-fid="pnadd-${id}">${L('No limits set. Add them from the leaflet.', 'Aucune limite. Ajoute celles de la notice.')}</a>` : ''}
    ${st ? `<p class="pn__st pn__st--${st.k}${fr ? ' is-new' : ''}" id="${sid}">${E(st.text)}</p>` : ''}
    <button type="button" class="btn ${go ? 'btn--ink' : 'btn--out'} pn__take sq" data-act="prn" data-id="${id}" data-fid="prn-${id}"${st ? ` aria-describedby="${sid}"` : ''}>${L('I took one', 'J’en ai pris un')}</button>
    ${p.list.length ? `<button type="button" class="pn__more" aria-expanded="${open}" aria-controls="${lid}" data-act="prnlog" data-id="${id}" data-fid="prnlog-${id}">${p.list.length} ${L('in the last 24 h', 'ces dernières 24 h')}${I.down}</button>
    <ul class="pn__log" id="${lid}"${open ? '' : ' hidden'}>${rows}${more}</ul>` : ''}
  </article>`;
}
function sidebarHtml(M, intro) {
  if (!M.prn.length) return '';
  return `<section class="sidebar" aria-labelledby="sb-h"><div class="sidebar__hd k"><span id="sb-h">${L('Sidebar', 'Encadré')}</span><span>${L('As needed', 'Au besoin')}</span></div>
    ${M.prn.map((p, i) => prnHtml(p, i, intro)).join('')}</section>`;
}

// ---------- Notice to readers: the phone's calendar is the reminder ----------
// 'none' / 'stale' get a compact boxed notice at the top of the listings; 'ok' / 'empty' get nothing,
// except a quiet next-step line right after the file was handed over on this page.
const CAL = { added: false };
function calNoteHtml() {
  const st = ctx.calState();   // 'push' while notifications are on: no notice
  if (st === 'none' || st === 'stale') {
    const none = st === 'none';
    return `<aside class="cnote${none ? '' : ' cnote--stale'}" aria-labelledby="cn-t">
      <p class="k cnote__k">${none ? L('Notice to readers', 'Avis aux lecteurs') : L('Correction', 'Rectificatif')}</p>
      <p class="cnote__t" id="cn-t">${none ? L('Reminders live in your calendar. It rings even when your phone is locked.', 'Les rappels vivent dans ton calendrier. Il sonne même quand ton téléphone est verrouillé.') : L('Your meds changed. Delete the Pillbell calendar and add the new file.', 'Tes médicaments ont changé. Supprime le calendrier Pillbell et ajoute le nouveau fichier.')}</p>
      <div class="cnote__row"><button type="button" class="btn btn--sm btn--ink sq" data-act="cal" data-fid="cal">${I.cal}${none ? L('Add to calendar', 'Ajouter au calendrier') : L('Get the new file', 'Récupérer le nouveau fichier')}</button>
        <a class="cnote__a" href="#/settings" data-fid="calsteps">${none ? L('How it works', 'Comment ça marche') : L('Steps', 'Étapes')}</a></div>
    </aside>`;
  }
  if (CAL.added && st === 'ok') return L(`<p class="cnote__done" role="status"><b class="k">Filed</b> Open the file and add it to a calendar named Pillbell. <a href="#/settings" data-fid="calsteps">Steps in Settings</a>.</p>`,
    `<p class="cnote__done" role="status"><b class="k">Classé</b> Ouvre le fichier et ajoute-le à un calendrier nommé Pillbell. <a href="#/settings" data-fid="calsteps">Étapes dans les Réglages</a>.</p>`);
  return '';
}

function todayHtml(M, intro) {
  const now = M.now;
  const date = now.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  let prog = M.N ? L(`${M.taken.length} of ${M.C} taken`, `${M.taken.length} sur ${M.C} pris`) : L('No doses today', 'Aucune prise');
  if (prog.length > 12) prog = L(`${M.taken.length}/${M.C} taken`, `${M.taken.length}/${M.C} pris`);
  const ed = now.getHours() < 12 ? L('Early ed.', 'Éd. du matin') : L('Late ed.', 'Éd. du soir');
  const tally = M.N ? `<span class="tally" role="img" aria-label="${L(`${M.taken.length} of ${M.C} taken`, `${M.taken.length} sur ${M.C} pris`)}">${M.doses.map(d => `<i class="${d.st === 'taken' ? 'on' : d.st === 'before' ? 'before' : ''}"></i>`).join('')}</span>` : '';
  const empty = M.N ? '' : `<p class="empty">${!core.S.meds.length ? L('Your listings print here.', 'Tes annonces s’impriment ici.') : M.prn.length && !core.S.meds.some(m => m.mode !== 'asneeded' && core.isActive(m)) ? L('No scheduled listings today.', 'Aucune annonce prévue aujourd’hui.') : L('No listings today. Enjoy the quiet.', 'Aucune annonce aujourd’hui. Profite du calme.')}</p>`;
  return `<div class="app">
  <div class="today turn${intro ? ' turn-in' : ''}" data-scroll>
    <header class="mh">
      <div class="mh__strip k"><span>Vol. XII</span><span>${E(date)}</span><span>${L('Price: 1 sip', 'Prix : 1 gorgée')}</span></div>
      <p class="mh__title mast">The Daily Dose</p>
      <div class="mh__strip mh__strip--2 k"><span>${ed}</span><span>${E(prog)}</span><span>${L('On this phone', 'Sur ce tél.')}</span></div>
    </header>
    <h1 class="sr-only">${L('Today', 'Aujourd’hui')}</h1>
    <article class="lead" aria-labelledby="lead">${leadHtml(M)}</article>
    <div class="lhead"><h2 class="lhead__t pd">${L("TODAY'S LISTINGS", 'LES ANNONCES DU JOUR')}</h2>${tally}</div>
    <div class="list" data-scroll>
      ${calNoteHtml()}${M.doses.map((d, i) => rowHtml(d, M, i, intro)).join('')}${empty}
      ${sidebarHtml(M, intro)}
      <p class="foot">${ctx.push.isOn() ? L('Printed and kept on this phone. Only the dose times go out, for notifications.', 'Imprimé et gardé sur ce téléphone. Seules les heures des prises sortent, pour les notifications.') : L('Printed and kept on this phone. No server. No subscription.', 'Imprimé et gardé sur ce téléphone. Pas de serveur. Pas d’abonnement.')}</p>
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
  say(L(`Extra! All ${plural(n, 'dose')} taken today.`, `Extra ! ${n === 1 ? 'La prise du jour est faite' : `Les ${n} prises du jour sont faites`}.`));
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

const backText = d => L(`Correction: ${d.time} ${d.med.name} is back on the listings.`, `Rectificatif : ${d.time} ${d.med.name} revient dans les annonces.`);
const NOTHING_ICS = () => L('Nothing to add yet. Place a listing with set times first.', 'Rien à ajouter pour l’instant. Publie d’abord une annonce à heures fixes.');
const pageToday = page('today', (el, arg, re) => {
  let alive = true, M = null;
  if (!re) CAL.added = false;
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
      row.querySelector('.row__st').innerHTML = `<span class="stamp is-new">${L('TAKEN', 'PRIS')}</span>`;
      replay(row, 'thunk');
      if (opener?.classList.contains('take')) replay(opener, 'thunk');
      navigator.vibrate?.(12);
      await wait(400);
      T.busy = false;
    }
    say(L(`${d.med.name} ${d.time} taken.`, `${d.med.name} ${d.time} pris.`));
    core.answer(key, 'taken');
    toast(g === 'anyway' ? anywayText() : L(`Filed: ${d.time} ${d.med.name}, taken.`, `Classé : ${d.time} ${d.med.name}, pris.`), () => {
      if (core.S.log[key]?.s !== 'taken') return;
      core.undo(key); toast(backText(d));
    });
  }
  function skipDose(key) {
    if (T.busy || HOLD.open) return;
    const d = M.doses.find(x => x.key === key); if (!d) return;
    say(L(`${d.med.name} ${d.time} skipped.`, `${d.med.name} ${d.time} sauté.`));
    core.answer(key, 'skipped');
    toast(L(`Spiked: ${d.time} ${d.med.name}, skipped.`, `Au panier : ${d.time} ${d.med.name}, sauté.`), () => {
      if (core.S.log[key]?.s !== 'skipped') return;
      core.undo(key); toast(backText(d));
    });
  }
  function addCal() {
    const stale = ctx.calState() === 'stale';
    CAL.added = true;
    if (!core.exportIcs()) { CAL.added = false; toast(NOTHING_ICS()); return; }
    say(stale ? L('New calendar file saved.', 'Nouveau fichier calendrier enregistré.') : L('Calendar file saved.', 'Fichier calendrier enregistré.'));
    // core.save() re-rendered Today: the notice is gone, the next-step line took its place
    el.querySelector('[data-fid="calsteps"]')?.focus({ preventScroll: true });
  }
  function undo(key) {
    if (T.busy) return;
    const d = M.doses.find(x => x.key === key); if (!d) return;
    say(L(`${d.med.name} ${d.time} put back.`, `${d.med.name} ${d.time} remis.`));
    core.undo(key);
    toast(backText(d));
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
    toast(L(`${m.name} logged at ${t}. ${m.amount && m.maxDay ? `${num(c.used)} of ${amt(m.maxDay, m.unit)}` : n} in the last 24 h.`,
      `${m.name} noté à ${t}. ${m.amount && m.maxDay ? `${numL(c.used)} sur ${amt(m.maxDay, m.unit)}` : n} ces dernières 24 h.`));
  }
  function undoPrn(t) {
    if (T.busy) return;
    const li = t.closest('li'), id = t.dataset.id, ts = Number(t.dataset.t), key = t.dataset.key;
    const lab = li?.querySelector('.lg__t')?.textContent || core.hm(new Date(ts));
    const done = () => {
      T.busy = false;
      if (key) core.undo(key); else core.undoExtra(id, ts);
      toast(L(`Undone. ${lab} is off the tally.`, `Annulé. ${lab} est retiré du compte.`));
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
    else if (act === 'skipdose') skipDose(t.dataset.key);
    else if (act === 'cal') addCal();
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
const ENDS_HELP = on => on ? L('After the last day it drops off the listings and moves to the Archive.', 'Après le dernier jour, il quitte les annonces et rejoint les archives.') : L('Keeps running until you pause or remove it.', 'Continue jusqu’à ce que tu le mettes en pause ou le retires.');

function newForm(med) {
  if (med) {
    const F = { ...JSON.parse(JSON.stringify(med)), endOn: !!med.end };
    F.amt = med.amount ? numL(med.amount) : '';
    F.unit = med.amount ? med.unit : '';
    F.max = med.maxDay ? numL(med.maxDay) : '';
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
    every: { n: 8, unit: 'h' }, from: '08:00', until: '22:00', days: [0, 1, 2, 3, 4, 5, 6], end: '', endOn: false, apart: [], apPick: '', apGap: 120 };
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
    end: F.endOn ? F.end : '',
    apart: F.apart.map(r => ({ ...r }))
  };
}
function limSum(F) {
  const d = formData(F);
  const own = limText({ maxDay: d.maxDay, unit: d.unit, minGap: d.minGap });
  return [own, ...apartLive(F).map(r => L(`${core.gapText(r.gap)} from ${r.name}`, `${core.gapText(r.gap)} d’écart avec ${r.name}`))].filter(Boolean).join(', ') || L('None set', 'Aucune');
}
// The form's keep-apart rules with names, skipping medications that no longer exist.
const apartLive = F => F.apart.map(r => ({ ...r, med: core.medById(r.id) })).filter(r => r.med).map(r => ({ ...r, name: r.med.name }));
const intervalTimes = F => toMin(F.until) > toMin(F.from) ? core.timesOf({ mode: 'every', every: F.every, from: F.from, until: F.until }) : [];
const planTimes = F => F.mode === 'times' ? [...F.times].sort() : F.mode === 'every' ? intervalTimes(F) : [];
const shortList = sl => sl.length > 5 ? `${sl.slice(0, 4).join(', ')}, \u2026, ${sl[sl.length - 1]}` : sl.join(', ');
function summaryText(F) {
  const sl = intervalTimes(F);
  if (!sl.length) return L('Until has to be later than From.', '« Jusqu’à » doit venir après « De ».');
  return L(`${plural(sl.length, 'edition')} a day: ${shortList(sl)}`, `${pluralFr(sl.length, 'édition')} par jour : ${shortList(sl)}`);
}
function proofLine(F) {
  const d = formData(F);
  const when = F.mode === 'asneeded' ? L('As needed', 'Au besoin') : shortList(planTimes(F));
  return [d.amount ? amt(d.amount, d.unit) : F.legacy && !F.note ? F.legacy : '', core.formLabel(F.form), when].filter(Boolean).join(' \u00b7 ');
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
  if (oneOver) lines.push(L(`One dose is <b>${E(amt(mx.amount, u))}</b>, more than your <b>${E(amt(mx.max, u))}</b> max. Check the amount or the max.`,
    `Une prise fait <b>${E(amt(mx.amount, u))}</b>, plus que ton max de <b>${E(amt(mx.max, u))}</b>. Vérifie la quantité ou le max.`));
  else if (mx) lines.push(L(`${mx.count} doses &times; ${E(amt(mx.amount, u))} = <b>${E(amt(mx.total, u))}</b>, over your <b>${E(amt(mx.max, u))}</b> max.`,
    `${mx.count} prises &times; ${E(amt(mx.amount, u))} = <b>${E(amt(mx.total, u))}</b>, au-dessus de ton max de <b>${E(amt(mx.max, u))}</b>.`));
  const gaps = probs.some(p => p.type === 'gap') ? shortGaps(planTimes(F), data.minGap) : [];
  const more = [...gaps.map(g => g.wrap
    ? L(`<b>${g.a}</b> tonight and <b>${g.b}</b> tomorrow are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`,
      `<b>${g.a}</b> ce soir et <b>${g.b}</b> demain n’ont que <b>${durText(g.apart)}</b> d’écart. Ton écart est de <b>${core.gapText(data.minGap)}</b>.`)
    : L(`<b>${g.a}</b> and <b>${g.b}</b> are only <b>${durText(g.apart)}</b> apart. Your gap is <b>${core.gapText(data.minGap)}</b>.`,
      `<b>${g.a}</b> et <b>${g.b}</b> n’ont que <b>${durText(g.apart)}</b> d’écart. Ton écart est de <b>${core.gapText(data.minGap)}</b>.`)),
    ...probs.filter(p => p.type === 'apart').map(p => p.apart === 0
    ? L(`<b>${p.a}</b> is at the same time as ${E(p.other)} at <b>${p.b}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart.`,
      `<b>${p.a}</b> tombe en même temps que ${E(p.other)} à <b>${p.b}</b>. Garde <b>${core.gapText(p.gap)}</b> d’écart entre les deux.`)
    : L(`<b>${p.a}</b> is only <b>${durText(p.apart)}</b> from ${E(p.other)} at <b>${p.b}</b>. Keep them <b>${core.gapText(p.gap)}</b> apart.`,
      `<b>${p.a}</b> n’est qu’à <b>${durText(p.apart)}</b> de ${E(p.other)} à <b>${p.b}</b>. Garde <b>${core.gapText(p.gap)}</b> d’écart entre les deux.`))];
  const room = more.length + lines.length > 3 ? 2 - lines.length : 3 - lines.length;   // at most 3 fact lines, the last may be "+N more"
  lines.push(...more.slice(0, Math.max(0, room)));
  const rest = more.length - Math.max(0, room);
  if (rest > 0) lines.push(L(`+${rest} more ${rest === 1 ? 'clash' : 'clashes'}`, `+${rest} ${rest === 1 ? 'autre conflit' : 'autres conflits'}`));
  const onlyApart = probs.every(p => p.type === 'apart');
  let sug = null;
  if (!oneOver) {
    const s = F.mode === 'every' && toMin(F.until) > toMin(F.from) ? core.suggestTimes(data, F.from, F.until) : core.suggestTimes(data);
    if (s.length && !core.planCheck({ ...data, mode: 'times', times: s }).length) sug = s;
  }
  return { lines, sug, onlyApart };
}
const chipsHtml = (times, fresh, stagger) => times.map((t, i) => `<button type="button" class="chip sq${t === fresh || stagger ? ' is-new' : ''}" data-act="rmtime" data-t="${t}" data-fid="time-${t}" aria-label="${L('Remove', 'Retirer')} ${t}"${stagger ? ` style="animation-delay:${i * 60}ms"` : ''}><span class="pd">${t}</span>${I.xRed}</button>`).join('');

const NUM_ERR = () => L('Numbers only, like 400 or 2.5.', 'Des chiffres seulement, comme 400 ou 2,5.');
const EDNOTE = () => L("Editor's note", 'Note de la rédaction');
function limsHtml(F, selfId) {
  return `<section class="lims" data-lims>
    <button type="button" class="lims__hd" aria-expanded="${F.limsOpen}" aria-controls="lims-body" data-act="lims" data-fid="lims">
      ${I.shieldL}<span class="lims__t"><b class="pd">${L('Safety limits', 'Limites de sécurité')}</b><span data-limsum>${L('None set', 'Aucune')}</span></span>${I.down}
    </button>
    <div class="lims__body" id="lims-body"${F.limsOpen ? '' : ' hidden'}>
      <p class="help">${L('Copy these from the leaflet or from your doctor. Pillbell never suggests a number.', 'Recopie-les de la notice ou des consignes de ton médecin. Pillbell ne suggère jamais de chiffre.')}</p>
      <label class="label" for="f-max">${L('Max per day', 'Max par jour')}</label>
      <div class="lims__max">
        <input id="f-max" class="input" type="text" inputmode="decimal" autocomplete="off" value="${E(F.max)}" data-fid="f-max" aria-describedby="lims-unit h-max e-max e-maxlow">
        <span class="lims__unit" id="lims-unit" data-limunit></span>
      </div>
      <p class="help" id="h-max">${L('Counted over any 24 hours, not just since midnight.', 'Compté sur 24 heures glissantes, pas seulement depuis minuit.')}</p>
      <p class="err" id="e-max" hidden>${NUM_ERR()}</p>
      <p class="err" id="e-maxlow" hidden>${L("That's less than one dose. Double-check the leaflet.", 'C’est moins qu’une prise. Revérifie la notice.')}</p>
      <span class="label" id="gap-l">${L('Min time between doses', 'Écart minimum entre les prises')}</span>
      <div class="chips" role="radiogroup" aria-labelledby="gap-l">${core.GAPS.map(g => `<label class="chip chip--radio sq"><input class="sr-only" type="radio" name="gap" value="${g}" data-fid="gap-${g}"${F.minGap === g ? ' checked' : ''}>${g ? core.gapText(g) : L('None', 'Aucun')}</label>`).join('')}</div>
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
      <button type="button" class="xbtn apart__x sq" data-act="aprm" data-id="${E(r.id)}" data-fid="aprm-${E(r.id)}" aria-label="${E(L(`Remove the rule: ${core.gapText(r.gap)} from ${r.name}`, `Supprimer la règle : ${core.gapText(r.gap)} d’écart avec ${r.name}`))}">${I.xRed}</button></li>`).join('')}</ul>` : '';
  const add = others.length ? `<div class="apart__add">
      <label class="sr-only" for="f-apmed">${L('Medication to keep apart from', 'Médicament à espacer')}</label>
      <select id="f-apmed" class="input select" data-fid="f-apmed">${others.map(m => `<option value="${E(m.id)}"${m.id === pick ? ' selected' : ''}>${E(m.name)}${m.paused ? L(' (napping)', ' (en pause)') : ''}</option>`).join('')}</select>
      <div class="apart__row"><label class="sr-only" for="f-apgap">${L('Time apart', 'Écart')}</label>
        <select id="f-apgap" class="input select" data-fid="f-apgap">${core.APART_GAPS.map(g => `<option value="${g}"${g === F.apGap ? ' selected' : ''}>${L(`${core.gapText(g)} apart`, `${core.gapText(g)} d’écart`)}</option>`).join('')}</select>
        <button type="button" class="btn btn--sm btn--ink sq" data-act="apadd" data-fid="apadd">${L('Add rule', 'Ajouter la règle')}</button></div></div>`
    : `<p class="note"><b class="k">${EDNOTE()}</b> ${rules.length ? L('Every other med already has a rule.', 'Tous les autres médicaments ont déjà une règle.') : L('Add the other medication first, then come back.', 'Ajoute d’abord l’autre médicament, puis reviens ici.')}</p>`;
  return `<span class="label" id="ap-l">${L('Keep apart from', 'Espacer de')}</span>
    <p class="help" id="h-ap">${L('Some pairs need space, like a probiotic and an antibiotic. Copy the gap from the leaflet or your doctor. It works both ways.', 'Certaines paires ont besoin d’espace, comme un probiotique et un antibiotique. Recopie l’écart de la notice ou des consignes de ton médecin. Ça marche dans les deux sens.')}</p>
    ${list}${add}`;
}

const PULLED = name => L(`${name} is pulled from the paper.`, `${name} est retiré du journal.`);
const KEEP = () => L('Keep it', 'Le garder');
const INSIDE = () => L('All inside your limits.', 'Tout est dans tes limites.');
const SAVE_CH = () => L('Save changes', 'Enregistrer');
const RUN = () => L('Run the listing', 'Publier l’annonce');
const DESK = () => L('Corrections desk', 'Service des corrections');
function formPage(el, id, re) {
  const key = id ? 'edit:' + id : 'add';
  const med = id ? core.medById(id) : null;
  if (!re || FORM.key !== key) {
    FORM.key = key; FORM.confirmDel = false; FORM.chkOk = null; FORM.undo = null; FORM.autoLims = false;
    FORM.returnTo = id ? (lastMain === 'today' ? '#/today' : '#/meds') : (lastMain === 'meds' ? '#/meds' : '#/today');
    FORM.F = newForm(med);
  }
  const F = FORM.F;
  const head = title => `<header class="fhd"><a class="xbtn sq" href="${id ? '#/meds' : FORM.returnTo}" aria-label="${L('Close without saving', 'Fermer sans enregistrer')}" data-fid="close">${I.x}</a>
    <div><p class="mast fhd__mast">The Daily Dose</p><h1 class="fhd__t pd">${title}</h1></div></header>`;
  if (id && !med) {
    el.innerHTML = `<div class="app">${head(DESK())}<div class="page turn${re ? '' : ' turn-in'}"><p class="empty">${L("That medication isn't on file any more.", 'Ce médicament n’est plus dans nos archives.')}</p>
      <a class="btn btn--ink sq" href="#/meds">${L('Back to My meds', 'Retour à Mes médicaments')}</a></div></div>`;
    return;
  }
  const today = core.ymd(new Date());
  const prn = F.mode === 'asneeded';
  el.innerHTML = `<div class="app">
  ${head(id ? DESK() : L('Wanted: a new med', 'Cherche nouveau médoc'))}
  <form class="page fpage turn${re ? '' : ' turn-in'}" id="medform" novalidate data-scroll>
    <div class="proof" aria-live="polite" data-proof>${ink(F.color, 'proof__ink')}<div class="proof__txt"><span class="k">${L('Proof', 'Épreuve')}</span><b class="pd" data-proofname></b> <span data-proofline></span></div></div>
    <label class="label" for="f-name">${L('Name', 'Nom')}</label>
    <input id="f-name" class="input" name="name" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="${L('e.g. Amoxicillin', 'ex. Amoxicilline')}" value="${E(F.name)}" data-fid="f-name" aria-describedby="e-name">
    <p class="err" id="e-name" hidden>${L('Every story needs a headline. Give it a name.', 'Pas d’article sans titre. Donne-lui un nom.')}</p>
    <div class="two">
      <div><label class="label" for="f-amt">${L('Amount', 'Quantité')}</label>
        <input id="f-amt" class="input" name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="400" value="${E(F.amt)}" data-fid="f-amt" aria-describedby="h-amt e-amt"></div>
      <div><label class="label" for="f-unit">${L('Unit', 'Unité')}</label>
        <select id="f-unit" class="input select" name="unit" data-fid="f-unit" aria-describedby="h-amt e-unit">
          <option value="">${L('None', 'Aucune')}</option>${core.UNITS.map(u => `<option value="${u}"${F.unit === u ? ' selected' : ''}>${E(core.unitLabel(u))}</option>`).join('')}
        </select></div>
    </div>
    <p class="help" id="h-amt">${L('Optional. Fill both to use Safety limits.', 'Facultatif. Remplis les deux pour utiliser les limites de sécurité.')}</p>
    <p class="err" id="e-amt" hidden>${NUM_ERR()}</p>
    <p class="err" id="e-unit" hidden>${L('Pick a unit for that amount.', 'Choisis une unité pour cette quantité.')}</p>
    ${F.legacy ? `<p class="note"><b class="k">${EDNOTE()}</b> ${L(`Your old dose said "${E(F.legacy)}". Set it in Amount and Unit, or keep it in the Note.`, `Ton ancienne dose disait « ${E(F.legacy)} ». Mets-la dans Quantité et Unité, ou garde-la dans la Note.`)}</p>` : ''}
    <label class="label" for="f-note">Note</label>
    <input id="f-note" class="input" name="note" maxlength="120" autocomplete="off" placeholder="${L('With food', 'Pendant le repas')}" value="${E(F.note)}" data-fid="f-note">
    <span class="label">${L('Form', 'Forme')}</span>
    ${segHtml('form', L('Form', 'Forme'), core.FORMS.map(f => [f, core.formLabel(f)]), F.form)}
    <span class="label">${L('Ink colour', 'Couleur d’encre')}</span>
    <div class="inkpick" role="group" aria-label="${L('Ink colour', 'Couleur d’encre')}">${core.COLORS.map(c => `<button type="button" class="sq" data-act="colour" data-c="${c}" data-fid="col-${c}" aria-label="${E(inkName(c))}" aria-pressed="${c === F.color}"><span style="--c:${c}"></span></button>`).join('')}</div>
    <span class="label">${L('Schedule', 'Horaire')}</span>
    ${segHtml('mode', L('Schedule', 'Horaire'), [['times', L('Set times', 'Heures fixes')], ['every', L('Every X', 'Toutes les X')], ['asneeded', L('As needed', 'Au besoin')]], F.mode)}
    <div data-wrap="times"${F.mode === 'times' ? '' : ' hidden'}>
      <div class="chips" data-chips>${chipsHtml(F.times)}<span class="addtime"><button type="button" class="chip chip--ink sq" data-act="addtime" data-fid="addtime">${L('+ Add time', '+ Ajouter une heure')}</button><input type="time" class="addtime__in" tabindex="-1" aria-hidden="true" data-addtime></span></div>
      <div class="addrow" data-addrow hidden><label class="sr-only" for="f-addtime">${L('New time', 'Nouvelle heure')}</label><input id="f-addtime" type="time" class="input" value="12:00"><button type="button" class="btn btn--sm btn--ink" data-act="addconfirm">${L('Add', 'Ajouter')}</button></div>
      <p class="err" id="e-times" hidden>${L('No times, no edition. Add at least one.', 'Pas d’heure, pas d’édition. Ajoutes-en au moins une.')}</p>
    </div>
    <div data-wrap="every"${F.mode === 'every' ? '' : ' hidden'}>
      <div class="stepper"><b>${L('Every', 'Toutes les')}</b>
        <button type="button" class="rb sq" data-act="dec" aria-label="${L('Shorter gap', 'Diminuer')}" data-fid="dec">-</button>
        <span class="stepper__v pd" aria-live="polite" data-ev>${F.every.n}</span>
        <button type="button" class="rb sq" data-act="inc" aria-label="${L('Longer gap', 'Augmenter')}" data-fid="inc">+</button>
        <button type="button" class="chip sq" data-act="unit" data-fid="unit" data-unit></button></div>
      <div class="two"><div><label class="label" for="f-from">${L('From', 'De')}</label><input id="f-from" class="input" type="time" value="${F.from}" data-fid="f-from"></div>
        <div><label class="label" for="f-until">${L('Until', 'Jusqu’à')}</label><input id="f-until" class="input" type="time" value="${F.until}" data-fid="f-until"></div></div>
      <p class="slip" aria-live="polite" data-summary></p>
    </div>
    <div data-wrap="prn"${prn ? '' : ' hidden'}>
      <p class="slip">${L('No set times, so it stays out of your calendar. It waits in the Sidebar on Today, next to an "I took one" button.', 'Pas d’heure fixe, donc il reste hors de ton calendrier. Il attend dans l’encadré de la une, à côté d’un bouton « J’en ai pris un ».')}</p>
    </div>
    <div data-chkbox role="status" aria-live="polite"></div>
    ${limsHtml(F, id)}
    <div data-wrap="days"${prn ? ' hidden' : ''}>
      <span class="label">${L('Repeat on', 'Jours')}</span>
      <div class="days" role="group" aria-label="${L('Repeat days', 'Jours de prise')}" data-days>${DAY_ORDER.map(d => `<button type="button" class="day sq" data-act="day" data-d="${d}" data-fid="day-${d}" aria-label="${dayFull(d)}" aria-pressed="${F.days.includes(d)}">${dayFull(d)[0]}</button>`).join('')}</div>
      <p class="err" id="e-days" hidden>${L('Pick at least one day.', 'Choisis au moins un jour.')}</p>
    </div>
    <span class="label">${L('Course ends', 'Fin du traitement')}</span>
    ${segHtml('ends', L('Course ends', 'Fin du traitement'), [['ongoing', L('Ongoing', 'En continu')], ['date', L('On a date', 'À une date')]], F.endOn ? 'date' : 'ongoing')}
    <div data-wrap="end"${F.endOn ? '' : ' hidden'}><label class="label" for="f-end">${L('Last day', 'Dernier jour')}</label><input id="f-end" class="input" type="date" min="${today}" value="${E(F.end)}" data-fid="f-end"><p class="err" id="e-end" hidden>${L('Pick the last day.', 'Choisis le dernier jour.')}</p></div>
    <p class="help" data-endhelp>${ENDS_HELP(F.endOn)}</p>
    ${id ? `<div class="delzone" data-del>${delHtml(F)}</div>` : ''}
  </form>
  <footer class="ffoot foot-cta"><button type="submit" form="medform" class="btn btn--red save sq" data-save data-fid="save">${id ? SAVE_CH() : RUN()}</button></footer>
</div>`;
  const r = el.querySelector('.app'), form = r.querySelector('form');
  let session = null;   // the chip added by the current time-picker session
  let failing = false;  // the Fact check currently says no

  const $ = s => r.querySelector(s);
  const show = (s, on) => { const n = $(s); if (n) n.hidden = !on; };
  const refreshProof = () => {
    $('[data-proofname]').textContent = F.name.trim() || L('Your headline here', 'Ton titre ici');
    $('[data-proofline]').textContent = proofLine(F);
  };
  const refreshEvery = () => {
    $('[data-ev]').textContent = F.every.n;
    const u = $('[data-unit]'), uw = F.every.unit === 'h' ? (F.every.n === 1 ? L('hour', 'heure') : L('hours', 'heures')) : 'min';
    u.textContent = uw; u.setAttribute('aria-label', L(`Unit: ${F.every.unit === 'h' ? 'hours' : 'minutes'}. Tap to switch`, `Unité : ${F.every.unit === 'h' ? 'heures' : 'minutes'}. Touche pour changer`));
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
    show('[data-wrap="days"]', v !== 'asneeded');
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
    $('[data-limunit]').textContent = ok ? L(`${unitWord(F.unit)} in 24 h`, `${unitWord(F.unit)} en 24 h`) : L('Pick an amount and unit first', 'Choisis d’abord une quantité et une unité');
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
      btn.insertAdjacentHTML('beforebegin', `<p class="ffoot__note" id="save-note">${L('These times break your limits. You can still save.', 'Ces heures dépassent tes limites. Tu peux quand même enregistrer.')}</p>`);
      btn.setAttribute('aria-describedby', 'save-note');
    } else if (!failing && note) { note.remove(); btn.removeAttribute('aria-describedby'); }
    btn.textContent = failing ? L('Save anyway', 'Enregistrer quand même') : id ? SAVE_CH() : RUN();
  };
  const refreshChk = () => {
    const box = $('[data-chkbox]'), model = chkModel(F);
    failing = !!model;
    let html = '', fresh = false;
    if (FORM.chkOk && !model) {
      html = `<div class="chk chk--ok" data-chk><span class="stamp stamp--v is-new">${L('VERIFIED', 'VÉRIFIÉ')}</span><p class="chk__okt">${E(FORM.chkOk)}</p>
        <button type="button" class="chip sq" data-act="unfix" data-fid="unfix">${L('Put my times back', 'Remettre mes heures')}</button></div>`;
    } else if (model) {
      FORM.chkOk = null;
      html = `<div class="chk" data-chk><span class="k chk__k">${L('Fact check', 'Vérification')}</span><p class="chk__t pd">${model.onlyApart ? L('These times crowd another med.', 'Ces heures collent trop un autre médicament.') : L('These times break your limits.', 'Ces heures dépassent tes limites.')}</p>
        ${model.lines.map(l => `<p class="chk__f">${l}</p>`).join('')}
        ${model.sug ? `<div class="chk__fix"><button type="button" class="chip chip--ink sq" data-act="fixit" data-fid="fixit" aria-describedby="chk-sug">${L('Fix it for me', 'Arrange-moi ça')}</button>
          <span class="help" id="chk-sug">${L('Makes it', 'Ça donne')} ${model.sug.join(', ')}</span></div>` : ''}</div>`;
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
      FORM.chkOk = `${sug.join(', ')}. ${INSIDE()}`;
    } else {
      const switched = F.mode !== 'times';
      F.mode = 'times'; F.times = [...sug];
      FORM.chkOk = `${switched ? L(`Switched to set times: ${sug.join(', ')}`, `Passé en heures fixes : ${sug.join(', ')}`) : sug.join(', ')}. ${INSIDE()}`;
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
      say(L(`Rule added: ${core.gapText(g)} from ${core.medById(oid)?.name || 'that med'}.`, `Règle ajoutée : ${core.gapText(g)} d’écart avec ${core.medById(oid)?.name || 'ce médicament'}.`));
      edited();
    } else if (act === 'aprm') {
      const oid = t.dataset.id, nm = core.medById(oid)?.name || L('that med', 'ce médicament');
      F.apart = F.apart.filter(x => x.id !== oid);
      refreshApart('#f-apmed'); say(L(`Rule removed: ${nm}.`, `Règle supprimée : ${nm}.`));
      edited();
    }
    else if (act === 'fixit') fixIt();
    else if (act === 'unfix') unfix();
    else if (act === 'askdel') { FORM.confirmDel = true; $('[data-del]').innerHTML = delHtml(F); $('[data-act="keep"]').focus(); }
    else if (act === 'keep') { FORM.confirmDel = false; $('[data-del]').innerHTML = delHtml(F); $('[data-act="askdel"]').focus(); }
    else if (act === 'dodel') {
      const name = med.name; FORM.key = ''; FORM.confirmDel = false;
      core.removeMed(id); ctx.go('#/meds'); toast(PULLED(name));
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
    core.upsertMed(data, id || undefined);
    FORM.key = '';
    ctx.go(FORM.returnTo);
    toast(stillFailing ? L('Saved. Your limits still say no to these times.', 'Enregistré. Tes limites disent toujours non à ces heures.') : id ? L('Corrections filed.', 'Corrections publiées.') : L(`${data.name} is on the listings.`, `${data.name} est dans les annonces.`));
  });
}
function delHtml(F) {
  if (!FORM.confirmDel) return `<button type="button" class="btn btn--danger sq" data-act="askdel" data-fid="askdel">${L('Delete this medication', 'Supprimer ce médicament')}</button>`;
  return `<div class="confirm" role="alert"><p>${L(`Pull <b>${E(F.name || 'this medication')}</b> from the paper? Its past doses leave Stats too.`, `Retirer <b>${E(F.name || 'ce médicament')}</b> du journal ? Ses prises passées quittent aussi les Stats.`)}</p>
    <div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="keep" data-fid="keep">${KEEP()}</button><button type="button" class="btn btn--sm btn--redfill sq" data-act="dodel" data-fid="dodel">${L('Delete', 'Supprimer')}</button></div></div>`;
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
    const dose = [core.doseText(m), core.formLabel(m.form)].filter(Boolean).join(' \u00b7 ');
    const sched = m.mode === 'asneeded' ? L('As needed', 'Au besoin') : `${core.scheduleText(m)} \u00b7 ${core.daysText(m.days)}`;
    return `<article class="card mcard${m.paused ? ' card--nap' : ''}${re ? '' : ' press'}" data-med="${E(m.id)}" aria-labelledby="${hid}"${re ? '' : ` style="animation-delay:${Math.min(i, 10) * 60}ms"`}>
      <div class="mcard__top">${ink(m.color, 'mcard__ink')}<h2 class="mcard__name pd" id="${hid}">${E(m.name)}</h2><span class="tg ${m.paused ? 'tg--nap' : 'tg--on'}">${m.paused ? L('Napping', 'En pause') : L('Active', 'Actif')}</span></div>
      ${dose ? `<p class="ln"><b>${E(dose)}</b></p>` : ''}
      <p class="ln">${I.clock}<span>${E(sched)}</span></p>
      ${limText(m) ? `<p class="ln">${I.shield}<span>${E(limText(m))}</span></p>` : ''}
      ${m.note ? `<p class="ln ln--i">${E(m.note)}</p>` : ''}
      ${m.end ? `<p class="ln ln--soft">${L('Last day:', 'Dernier jour :')} ${E(fmtDate(m.end))}</p>` : ''}
      ${conf ? `<div class="confirm mcard__conf" role="alert"><p>${L(`Say goodbye to <b>${E(m.name)}</b>? Its past doses leave Stats too.`, `Dire au revoir à <b>${E(m.name)}</b> ? Ses prises passées quittent aussi les Stats.`)}</p>
          <div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">${KEEP()}</button><button type="button" class="btn btn--sm btn--redfill sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">${L('Remove', 'Retirer')}</button></div></div>`
        : `<div class="strip"><a class="ac sq" href="#/edit/${encodeURIComponent(m.id)}" aria-label="${L('Edit', 'Modifier')} ${E(m.name)}" data-fid="edit-${E(m.id)}">${L('Edit', 'Modifier')}</a>
          <button type="button" class="ac sq" data-act="nap" data-id="${E(m.id)}" data-fid="nap-${E(m.id)}" aria-label="${m.paused ? L('Wake up', 'Réactiver') : L('Nap', 'Mettre en pause')} ${E(m.name)}">${m.paused ? L('Wake up', 'Réactiver') : L('Nap', 'Pause')}</button>
          <button type="button" class="ac ac--red sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="${L('Remove', 'Retirer')} ${E(m.name)}">${L('Remove', 'Retirer')}</button></div>`}
    </article>`;
  };
  const archRow = m => `<div class="arch" data-med="${E(m.id)}"><div class="arch__row"><span class="arch__sq" aria-hidden="true"></span>
      <div class="arch__txt"><b class="pd">${E(m.name)}</b><span>${E([core.doseText(m), L(`Finished ${fmtDate(m.end)}`, `Terminé le ${fmtDate(m.end)}`)].filter(Boolean).join(' \u00b7 '))}</span></div>
      ${MEDS.confirm === m.id ? '' : `<button type="button" class="xbtn sq" data-act="ask" data-id="${E(m.id)}" data-fid="ask-${E(m.id)}" aria-label="${E(L(`Clear ${m.name} from the archive`, `Effacer ${m.name} des archives`))}">${I.x}</button>`}</div>
      ${MEDS.confirm === m.id ? `<div class="confirm" role="alert"><p>${L(`Clear <b>${E(m.name)}</b> from the archive? Its past doses leave Stats too.`, `Effacer <b>${E(m.name)}</b> des archives ? Ses prises passées quittent aussi les Stats.`)}</p><div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="keep" data-id="${E(m.id)}" data-fid="keep-${E(m.id)}">${KEEP()}</button><button type="button" class="btn btn--sm btn--redfill sq" data-act="remove" data-id="${E(m.id)}" data-fid="rm-${E(m.id)}">${L('Clear', 'Effacer')}</button></div></div>` : ''}</div>`;
  el.innerHTML = `<div class="app">
    ${secHead({ section: L('Section B', 'Cahier B'), title: L('My meds', 'Mes médicaments') })}
    <div class="page turn${re ? '' : ' turn-in'}" data-scroll>
      ${act.length ? `<p class="k sum">${L(`${act.length - nap} running \u00b7 ${nap} napping`, `${act.length - nap} en cours \u00b7 ${nap} en pause`)}</p>${act.map(card).join('')}`
        : `<div class="emptybox"><p class="pd emptybox__t">${L('No listings on file.', 'Aucune annonce en stock.')}</p><p class="deck">${L('The classifieds are empty. Place your first med and it runs here.', 'Les petites annonces sont vides. Publie ton premier médicament et il paraîtra ici.')}</p></div>`}
      <a class="wanted sq" href="#/add" data-fid="wanted">${L('<b class="k">Wanted:</b> place a new listing', '<b class="k">Cherche :</b> nouveau médicament')}</a>
      ${grad.length ? `<div class="k rulehd"><span>${L('The archive', 'Les archives')}</span><span>${L('Graduated', 'Terminés')}</span></div>${grad.map(archRow).join('')}<p class="fine">${L('Their history stays in Stats until you clear them.', 'Leur historique reste dans les Stats jusqu’à ce que tu les effaces.')}</p>` : ''}
    </div>${nav('meds')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, m = core.medById(id); if (!m) return;
    const redraw = focusSel => { ctx.go('#/meds'); if (focusSel) el.querySelector(focusSel)?.focus(); };
    if (t.dataset.act === 'nap') {
      core.setPaused(id, !m.paused);
      toast(m.paused ? L(`${m.name} is napping. Off the listings until you wake it.`, `${m.name} est en pause. Hors des annonces jusqu’à ce que tu le réactives.`) : L(`${m.name} is back on the listings.`, `${m.name} revient dans les annonces.`));
    } else if (t.dataset.act === 'ask') { MEDS.confirm = id; redraw(`[data-fid="keep-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'keep') { MEDS.confirm = null; redraw(`[data-fid="ask-${CSS.escape(id)}"]`); }
    else if (t.dataset.act === 'remove') {
      MEDS.confirm = null;
      const node = t.closest('[data-med]');
      const done = () => { core.removeMed(id); toast(core.isGraduated(m) ? L(`${m.name} is cleared from the archive.`, `${m.name} est effacé des archives.`) : PULLED(m.name)); el.querySelector('[data-fid="wanted"]')?.focus({ preventScroll: true }); };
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
        return { label: r.date.toLocaleDateString(locale(), { weekday: 'narrow' }), full: r.date.toLocaleDateString(locale(), { weekday: 'long' }), taken: r.taken, total: r.total, sched: isToday ? todayAll : r.total, isToday };
      });
    } else {
      bars = [0, 1, 2, 3].map(w => {
        const rows = R.rows.slice(w * 7, w * 7 + 7), isToday = w === 3;
        const taken = rows.reduce((a, r) => a + r.taken, 0), total = rows.reduce((a, r) => a + r.total, 0);
        return { label: L(`W${w + 1}`, `S${w + 1}`), full: isToday ? L('This week', 'Cette semaine') : L(`Week of ${rows[0].date.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}`, `Semaine du ${rows[0].date.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}`), taken, total, sched: total + (isToday ? todayAll - rows[6].total : 0), isToday };
      });
    }
    const rate = R.rate === null ? null : Math.round(R.rate * 100);
    const st = core.streak(now), best = bestStreak(now);
    const per = core.perMed(STATS.days, now);
    const i = wk ? 0 : 1;
    el.innerHTML = `<div class="app">
      ${secHead({ section: L('Section C', 'Cahier C'), title: L('The figures', 'Les chiffres') })}
      <div class="page turn${anim === 'intro' ? ' turn-in' : ''}" data-scroll>
      <div class="seg" role="group" aria-label="${L('Period', 'Période')}" data-seg="period" style="--n:2;--i:${fromI ?? i}"><span class="seg__thumb" aria-hidden="true"></span>
        <button type="button" data-v="7" data-fid="p7" aria-pressed="${wk}">${L('This week', 'Cette semaine')}</button><button type="button" data-v="28" data-fid="p28" aria-pressed="${!wk}">${L('Last 4 weeks', '4 dernières semaines')}</button></div>
      <div class="figs">
        <div class="figs__rate"><p class="k">${L('Taken rate', 'Taux de prise')}</p><p class="big pd" data-rate>${rate === null ? '--' : (anim && !rm() ? '0%' : rate + '%')}</p>
          <p class="cap">${R.total ? L(`${R.taken} of ${R.total} due doses taken. Later today is not counted as missed.`, `${R.taken} prises faites sur ${R.total} prévues. Ce qui reste aujourd’hui ne compte pas comme manqué.`) : L('No doses due yet. Later today is not counted as missed.', 'Aucune prise due pour l’instant. Ce qui reste aujourd’hui ne compte pas comme manqué.')}</p></div>
        <div class="inverse figs__streak"><p class="k">${L('Streak', 'Série')}</p><p class="pd figs__n">${st}</p><p class="cap">${L(`${st === 1 ? 'day' : 'days'} running.<br>Best so far: ${best}.`, `${st <= 1 ? 'jour' : 'jours'} d’affilée.<br>Record : ${best}.`)}</p></div>
      </div>
      <p class="k chart__t">${wk ? L('Day by day', 'Jour par jour') : L('Week by week', 'Semaine par semaine')}</p>
      <div class="bars${wk ? '' : ' bars--4'}">${bars.map((b, j) => {
        const future = b.isToday && b.total === 0 && b.sched > 0, none = !b.sched && !b.total;
        const v = b.total ? b.taken / b.total : 0, full = b.total && b.taken === b.total;
        const tip = L(`${b.full}: ${none ? 'no doses' : future ? 'still to come' : `${b.taken} of ${b.total} taken${b.isToday && wk ? ', today so far' : ''}`}`,
          `${b.full} : ${none ? 'aucune prise' : future ? 'encore à venir' : `${b.taken} sur ${b.total} pris${b.isToday && wk ? ', aujourd’hui jusqu’ici' : ''}`}`);
        return `<div class="bar"><div class="track${future ? ' track--future' : ''}" role="img" aria-label="${E(tip)}">${v > 0 ? `<span class="fill ${full ? 'fill--full' : 'fill--part'}${anim ? ' grow' : ''}" style="--v:${v};animation-delay:${j * 70}ms"></span>` : ''}</div>
          <span class="bar__lbl pd${b.isToday ? ' is-today' : ''}" aria-hidden="true">${E(b.label)}</span><span class="bar__n" aria-hidden="true">${none || future ? '-' : `${b.taken}/${b.total}`}</span></div>`;
      }).join('')}</div>
      <div class="legend"><span><i class="lg1"></i>${L('All taken', 'Tout pris')}</span><span><i class="lg2"></i>${L('Some missed', 'Des manqués')}</span><span><i class="lg3"></i>${L('Still to come', 'Encore à venir')}</span></div>
      <p class="k rulehd">${L('By medication', 'Par médicament')}</p>
      ${per.length ? per.map((p, j) => { const v = p.total ? p.taken / p.total : 0; return `<div class="pm">
          <div class="pm__top">${ink(p.med.color)}<b class="pm__name">${E(p.med.name)}</b><span class="pm__n">${p.taken} ${L('of', 'sur')} ${p.total}</span></div>
          <div class="track htrack" role="img" aria-label="${E(L(`${p.med.name}: ${p.taken} of ${p.total} taken`, `${p.med.name} : ${p.taken} sur ${p.total} pris`))}">${v > 0 ? `<span class="hfill ${v >= 1 ? 'fill--full' : 'hfill--part'}${anim ? ' grow' : ''}" style="--v:${v};animation-delay:${300 + j * 70}ms"></span>` : ''}</div></div>`; }).join('')
        : `<p class="help">${L('Nothing counted yet. Doses show up here once they are due.', 'Rien de compté pour l’instant. Les prises apparaissent ici une fois dues.')}</p>`}
      ${core.S.meds.some(m => m.mode === 'asneeded') ? `<p class="fine">${L("As-needed meds aren't scored. They have no schedule to keep.", 'Les médicaments au besoin ne sont pas notés. Ils n’ont pas d’horaire à tenir.')}</p>` : ''}
      <p class="fine fine--c">${L('Counted on this phone only. Nobody else reads this column.', 'Compté sur ce téléphone uniquement. Personne d’autre ne lit cette rubrique.')}</p>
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
const SET = { calOpen: false, howOpen: false, confirm: null, file: null, seen: null };
const CAL_STATE = {
  ok: [L('UP TO DATE', 'À JOUR'), 'stamp', L('Your calendar matches your meds.', 'Ton calendrier correspond à tes médicaments.')],
  stale: [L('NEEDS UPDATING', 'À METTRE À JOUR'), 'tag tag--due', L('Your meds changed since the last file. Delete the Pillbell calendar and add the new one.', 'Tes médicaments ont changé depuis le dernier fichier. Supprime le calendrier Pillbell et ajoute le nouveau.')],
  none: [L('NOT ADDED', 'PAS AJOUTÉ'), 'tag tag--missed', L("Not in your calendar yet, so nothing rings.", 'Pas encore dans ton calendrier, donc rien ne sonne.')],
  empty: ['', '', L('Nothing scheduled yet. Once a med has set times, its doses can go in.', 'Rien de prévu pour l’instant. Dès qu’un médicament a des heures fixes, ses prises peuvent y entrer.')]
};
// Settings, first card: notifications (web push from the Pillbell server, shown even when the phone is locked).
const PUSH_TAG = { on: `<span class="stamp">${L('ON', 'ACTIVÉ')}</span>`, error: `<span class="tag tag--hold">${L('Check', 'À vérifier')}</span>`, denied: `<span class="tag tag--missed">${L('BLOCKED', 'BLOQUÉ')}</span>` };
function pushCardHtml() {
  const p = ctx.push.status(), on = p.state === 'on' || p.state === 'error', can = ['off', 'on', 'error', 'busy'].includes(p.state);
  return `<section class="setup pushcard" aria-labelledby="push-h"><div class="setup__hd">${I.bell}<h3 class="k" id="push-h">Notifications</h3>${PUSH_TAG[p.state] || ''}
      ${can ? `<button type="button" class="switch sq" role="switch" aria-checked="${on}" aria-labelledby="push-h" data-act="push" data-fid="push"${p.state === 'busy' ? ' disabled' : ''}><span></span></button>` : ''}</div>
    <div class="rw rw--last"><p class="pushcard__st" role="status">${E(p.line)}</p>
      ${on ? `<div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="pushtest" data-fid="pushtest">${I.bell}${L('Send a test', 'Envoyer un test')}</button></div>` : ''}</div>
  </section>`;
}
// Settings, second card: the phone's calendar, the other way to ring.
function calCardHtml() {
  const st = core.calendarState(), push = ctx.push.isOn(), [lbl, cls, l0] = CAL_STATE[st];
  const line = push && st === 'none' ? L('Not in your calendar. Notifications ring for now; add it too if you like a calendar alert.', 'Pas dans ton calendrier. Les notifications sonnent pour l’instant ; ajoute-le aussi si tu aimes les alertes du calendrier.') : l0;
  const was = SET.seen; SET.seen = st;
  const btn = st === 'empty' ? ''
    : `<div class="btn-row"><button type="button" class="btn btn--sm${st === 'ok' ? '' : ' btn--inks'} sq" data-act="ics" data-fid="ics">${I.cal}${st === 'none' ? L('Add to calendar', 'Ajouter au calendrier') : st === 'stale' ? L('Get the new file', 'Récupérer le nouveau fichier') : L('Download again', 'Télécharger à nouveau')}</button></div>`;
  return `<section class="setup calcard" aria-labelledby="cal-h"><div class="setup__hd"><h3 class="k" id="cal-h">${push ? L('Or let your calendar ring', 'Ou laisse ton calendrier sonner') : L('Your calendar rings', 'Ton calendrier sonne')}</h3>${lbl && (!push || st === 'ok' || st === 'stale') ? `<span class="${cls}${cls === 'stamp' && was && was !== 'ok' ? ' is-new' : ''}">${lbl}</span>` : ''}</div>
    <div class="rw rw--last"><p>${push ? L('Your phone\'s calendar can ring too: every scheduled dose goes in as an event with an alert. Pillbell keeps the record and checks your limits.', 'Le calendrier de ton téléphone peut sonner aussi : chaque prise prévue y entre comme un événement avec une alerte. Pillbell tient le registre et vérifie tes limites.') : L('A web app can\'t ring a locked phone. Your phone\'s calendar can, so every scheduled dose goes in as an event with an alert. Pillbell keeps the record and checks your limits.', 'Une appli web ne peut pas faire sonner un téléphone verrouillé. Le calendrier de ton téléphone, si : chaque prise prévue y entre comme un événement avec une alerte. Pillbell tient le registre et vérifie tes limites.')}</p>
      <p class="calcard__st" role="status">${E(line)}</p>
      ${btn}
      <details class="cal"${SET.calOpen ? ' open' : ''} data-cal><summary class="cal__s" data-fid="calhelp"><span>${L('Keep it in its own calendar', 'Le garder dans son propre calendrier')}</span>${I.down}</summary>
        <div class="cal__b">${L(`
          <p>Every event is labelled Pillbell, so one search finds them all.</p>
          <p><b class="k">iPhone</b> In Calendar, tap Calendars, Add Calendar, name it Pillbell. Open the file, tap Add All and choose Pillbell. To remove everything, delete that calendar.</p>
          <p><b class="k">Android</b> On calendar.google.com: Settings, Add calendar, Create new calendar named Pillbell. Then Import &amp; export, pick the file and choose Pillbell. Set that calendar's default notification to 0 minutes so each dose alerts you. To remove everything, delete that calendar.</p>
          <p class="cal__x">Changed your meds? Delete the Pillbell calendar and import the new file.</p>`, `
          <p>Chaque événement porte le nom Pillbell : une seule recherche les retrouve tous.</p>
          <p><b class="k">iPhone</b> Dans Calendrier, touche Calendriers, puis Ajouter un calendrier, et nomme-le Pillbell. Ouvre le fichier, touche Tout ajouter et choisis Pillbell. Pour tout retirer, supprime ce calendrier.</p>
          <p><b class="k">Android</b> Dans Google Agenda, sur calendar.google.com : Paramètres, Ajouter un agenda, Créer un agenda nommé Pillbell. Puis Importer et exporter, choisis le fichier et sélectionne Pillbell. Règle la notification par défaut de cet agenda sur 0 minute pour que chaque prise te prévienne. Pour tout retirer, supprime cet agenda.</p>
          <p class="cal__x">Tes médicaments ont changé ? Supprime le calendrier Pillbell et importe le nouveau fichier.</p>`)}
        </div></details>
      <p class="fine">${L('As-needed meds stay out of the calendar. Log them in the Sidebar on Today.', 'Les médicaments au besoin restent hors du calendrier. Note-les dans l’encadré de la une.')}</p></div>
  </section>`;
}
// The home-screen step (Settings and first run).
function installHtml(num) {
  const done = ctx.standalone() || !!ui.installed;
  let body;
  if (ctx.standalone()) body = `<p>${L("Pillbell is on your home screen. One tap and today's paper is open.", 'Pillbell est sur ton écran d’accueil. Une touche et le journal du jour s’ouvre.')}</p>`;
  else {
    body = `<p>${L('One tap from your home screen, full screen, like an app.', 'À une touche de ton écran d’accueil, en plein écran, comme une appli.')}</p>
      <div class="btn-row">${ctx.canInstall() ? `<button type="button" class="btn btn--sm btn--inks sq" data-act="install" data-fid="install">${L('Install Pillbell', 'Installer Pillbell')}</button>` : ''}
      <button type="button" class="btn btn--sm${done || ctx.canInstall() ? '' : ' btn--inks'} sq" data-act="how" data-fid="how" aria-expanded="${SET.howOpen}" aria-controls="how-steps">${SET.howOpen ? L('Hide the steps', 'Masquer les étapes') : L('Show me how', 'Montre-moi')}</button></div>
      <div id="how-steps"${SET.howOpen ? '' : ' hidden'}><p class="howto">${L('iPhone: tap Share, then Add to Home Screen.<br>Android: tap the menu, then Install app.', 'iPhone : touche Partager, puis Sur l’écran d’accueil.<br>Android : touche le menu, puis Installer l’application.')}</p>
      ${done ? '' : `<div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="didit" data-fid="didit">${L("I've done it", 'C’est fait')}</button></div>`}</div>`;
  }
  return `<div class="rw rw--last"><div class="rw__hd">${num ? `<b class="pd">${num}</b>` : ''}<h3>${L('Put Pillbell on your home screen', 'Mets Pillbell sur ton écran d’accueil')}</h3>${done ? `<span class="stamp">${L('DONE', 'FAIT')}</span>` : ''}</div>${body}</div>`;
}
async function setupAction(act, redraw) {
  if (act === 'install') { await ctx.install(); redraw(); }
  else if (act === 'how') { SET.howOpen = !SET.howOpen; redraw('how'); }
  else if (act === 'didit') { ui.installed = true; saveUi(); SET.howOpen = false; redraw('how'); }
  else return false;
  return true;
}
const PRIVACY = () => `<div class="inverse privacy"><b class="pd">${L('Everything stays on this phone.', 'Tout reste sur ce téléphone.')}</b><p>${ctx.push.isOn() ? L('No account, no tracking. For notifications, only your dose times go to the Pillbell server.', 'Pas de compte, pas de pistage. Pour les notifications, seules tes heures de prise vont au serveur Pillbell.') : L('No account, no cloud, no tracking.', 'Pas de compte, pas de cloud, pas de pistage.')}</p></div>
  <p class="fine">${L("Pillbell is a planner and a log, not medical advice. Follow your prescriber's instructions.", 'Pillbell est un planning et un carnet. Pillbell n’est pas un avis médical : suis les consignes de ton prescripteur.')}</p>`;

// Language: radio chips like the gap picker. Choosing one saves and reloads the app.
const langHtml = cur => `<div class="rw langrow"><h3 id="lang-l">${L('Language', 'Langue')}</h3>
  <div class="chips" role="radiogroup" aria-labelledby="lang-l">${LANGS.map(([id, label]) => `<label class="chip chip--radio sq"><input class="sr-only" type="radio" name="lang" value="${id}" data-fid="lang-${id}"${id === cur ? ' checked' : ''}>${E(label())}</label>`).join('')}</div></div>`;
const pageSettings = page('settings', (el, arg, re) => {
  let alive = true;
  if (!re) { SET.confirm = null; SET.file = null; SET.seen = null; if (core.calendarState() === 'none') SET.calOpen = false; }
  function draw(intro, focusFid) {
    if (!alive) return;
    const S = core.S.settings, theme = ctx.THEMES.find(t => t.id === S.theme) || ctx.THEMES[0];
    const conf = SET.confirm;
    el.innerHTML = `<div class="app">
      ${secHead({ section: L('Section D', 'Cahier D'), title: L('Settings', 'Réglages'), deck: L("The editor's desk.", 'Le bureau de la rédaction.') })}
      <div class="page turn${intro ? ' turn-in' : ''}" data-scroll>
      <h2 class="k sh sh--first">${L('Reminders', 'Rappels')}</h2>
      ${pushCardHtml()}
      ${calCardHtml()}
      <h2 class="k sh">${L('On your phone', 'Sur ton téléphone')}</h2>
      ${installHtml('')}
      <h2 class="k sh">${L('Your data', 'Tes données')}</h2>
      <div class="rw"><h3>${L('Save a backup file', 'Enregistrer une sauvegarde')}</h3><p>${L('Keep it somewhere safe, or move it to a new phone.', 'Garde-la en lieu sûr, ou passe-la sur un nouveau téléphone.')}</p>
        <div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="export" data-fid="export">${L('Save backup', 'Enregistrer')}</button></div></div>
      <div class="rw"><h3>${L('Restore a backup file', 'Restaurer une sauvegarde')}</h3><p>${L('Replaces the meds and history on this phone.', 'Remplace les médicaments et l’historique de ce téléphone.')}</p>
        ${conf === 'import' && SET.file ? `<div class="confirm" role="alert"><p>${L(`Replace ${plural(core.S.meds.length, 'medication')} and all history on this phone with "${E(SET.file.name)}"? This can't be undone.`, `Remplacer ${pluralFr(core.S.meds.length, 'médicament')} et tout l’historique de ce téléphone par « ${E(SET.file.name)} » ? Impossible de revenir en arrière.`)}</p>
          <div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="cancel" data-fid="keepmine">${L('Keep mine', 'Garder les miens')}</button><button type="button" class="btn btn--sm btn--redfill sq" data-act="doimport" data-fid="doimport">${L('Replace', 'Remplacer')}</button></div></div>`
          : `<div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="import" data-fid="import">${L('Choose a file', 'Choisir un fichier')}</button></div>`}
        <input type="file" accept="application/json,.json" data-file hidden></div>
      <div class="rw"><h3>${L('Erase everything', 'Tout effacer')}</h3><p>${L('Removes every medication, the history and these settings from this phone.', 'Supprime tous les médicaments, l’historique et ces réglages de ce téléphone.')}</p>
        ${conf === 'wipe' ? `<div class="confirm" role="alert"><p>${L("Erase everything Pillbell knows? This can't be undone. Save a backup first if you might want it back.", 'Effacer tout ce que Pillbell sait ? Impossible de revenir en arrière. Fais d’abord une sauvegarde si tu risques d’en avoir besoin.')}</p>
          <div class="btn-row"><button type="button" class="btn btn--sm sq" data-act="cancel" data-fid="keepall">${L('Keep it all', 'Tout garder')}</button><button type="button" class="btn btn--sm btn--redfill sq" data-act="dowipe" data-fid="dowipe">${L('Erase', 'Effacer')}</button></div></div>`
          : `<div class="btn-row"><button type="button" class="btn btn--sm btn--danger sq" data-act="wipe" data-fid="wipe">${L('Erase everything', 'Tout effacer')}</button></div>`}</div>
      <h2 class="k sh">${L('Look', 'Apparence')}</h2>
      <a class="linkrow sq" href="#/themes" data-fid="themes"><span><b class="pd">${L('Theme:', 'Thème :')} ${E(theme.name)}</b><span>${L('Pick the look you like.', 'Choisis le style qui te plaît.')}</span></span>${I.chev}</a>
      ${langHtml(S.lang || 'auto')}
      ${PRIVACY()}
    </div>${nav('settings')}</div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.querySelector('[data-cal]').addEventListener('toggle', e => { SET.calOpen = e.target.open; });
    r.querySelectorAll('input[name="lang"]').forEach(i => i.addEventListener('change', () => { if (i.checked && i.value !== (core.S.settings.lang || 'auto')) ctx.setLang(i.value); }));
    r.querySelector('[data-file]').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      SET.file = f; SET.confirm = 'import'; draw(false, 'keepmine');
    });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, f => draw(false, f))) return;
      if (act === 'push') toast(await (ctx.push.isOn() ? ctx.push.disable() : ctx.push.enable()));
      else if (act === 'pushtest') toast(await ctx.push.test());
      else if (act === 'ics') {
        SET.calOpen = true;   // the steps open with the file
        if (core.exportIcs()) toast(L('Calendar file saved. Open it and add it to a calendar named Pillbell.', 'Fichier calendrier enregistré. Ouvre-le et ajoute-le à un calendrier nommé Pillbell.'));
        else toast(NOTHING_ICS());
        draw(false, 'ics');
      }
      else if (act === 'export') { core.exportBackup(); toast(L('Backup saved to your downloads.', 'Sauvegarde enregistrée dans tes téléchargements.')); }
      else if (act === 'import') { const f = r.querySelector('[data-file]'); f.value = ''; f.click(); }
      else if (act === 'cancel') { const was = SET.confirm; SET.confirm = null; SET.file = null; draw(false, was === 'wipe' ? 'wipe' : 'import'); }
      else if (act === 'doimport') {
        const f = SET.file; SET.confirm = null; SET.file = null;
        try {
          await core.importBackup(f);
          core.setSetting('onboarded', true);
          toast(L(`Backup restored: ${plural(core.S.meds.length, 'medication')}.`, `Sauvegarde restaurée : ${pluralFr(core.S.meds.length, 'médicament')}.`));
          if (core.S.settings.theme !== 'dailydose') ctx.setTheme(core.S.settings.theme);
        } catch (err) { toast(L("That file isn't a Pillbell backup.", 'Ce fichier n’est pas une sauvegarde Pillbell.')); draw(false, 'import'); }
      } else if (act === 'wipe') { SET.confirm = 'wipe'; draw(false, 'keepall'); }
      else if (act === 'dowipe') {
        SET.confirm = null; ui = {}; saveUi(); core.wipe();
        // a fresh start keeps the paper the person picked
        if (core.S.settings.theme !== 'dailydose') core.setSetting('theme', 'dailydose');
        ctx.go('#/welcome'); toast(L('Everything erased. Fresh edition.', 'Tout est effacé. Nouvelle édition.'));
      }
    });
  }
  draw(!re);
  return { destroy() { alive = false; } };
});

// First run, step 1: notifications when this phone can have them, the calendar file when it can't.
function welcomeRemindHtml(num) {
  const p = ctx.push.status(), keep = `<p>${L('Pillbell keeps the record: what you took, what you skipped, and your safety limits.', 'Pillbell tient le registre : ce que tu as pris, ce que tu as sauté, et tes limites de sécurité.')}</p>`;
  if (p.state === 'unsupported') return `<div class="rw"><div class="rw__hd"><b class="pd">${num}</b><h3>${L('Your calendar does the ringing', 'Ton calendrier se charge de sonner')}</h3></div>
            <p>${L("A web app can't ring a locked phone. Your phone's calendar can. Once your meds are on file, Today hands you a calendar file with every scheduled dose.", 'Une appli web ne peut pas faire sonner un téléphone verrouillé. Le calendrier de ton téléphone, si. Une fois tes médicaments enregistrés, la une te donne un fichier calendrier avec chaque prise prévue.')}</p>
            ${keep}</div>`;
  const on = p.state === 'on', btn = ['off', 'busy', 'error'].includes(p.state);
  return `<div class="rw wpush"><div class="rw__hd"><b class="pd">${num}</b><h3>${L('Stop the presses: your dose is due', 'Arrêtez les rotatives : c’est l’heure de ta prise')}</h3>${on ? `<span class="stamp">${L('ON', 'ACTIVÉ')}</span>` : ''}</div>
            <p>${on ? L('Each dose pops up when it is due, even when your phone is locked. Log it right from the notification.', 'Chaque prise s’affiche à son heure, même quand ton téléphone est verrouillé. Note-la directement depuis la notification.')
              : p.state === 'off' || p.state === 'busy' ? L('Turn on notifications and each dose pops up when it is due, even when your phone is locked. Only the times go to the Pillbell server.', 'Active les notifications et chaque prise s’affiche à son heure, même quand ton téléphone est verrouillé. Seules les heures vont au serveur Pillbell.')
              : E(p.line)}</p>
            ${btn ? `<div class="btn-row"><button type="button" class="btn btn--sm btn--inks sq" data-act="wpush" data-fid="wpush"${p.state === 'busy' ? ' disabled' : ''}>${I.bell}${L('Turn on notifications', 'Activer les notifications')}</button></div>` : ''}
            ${on ? '' : `<p class="wpush__alt">${L("Rather not? Your phone's calendar can ring instead: Add to calendar on Today.", 'Pas envie ? Le calendrier de ton téléphone peut sonner à la place : Ajouter au calendrier, sur la une.')}</p>`}
            ${keep.replace('<p>', '<p class="wpush__keep">')}</div>`;
}
const pageWelcome = page('welcome', (el, arg, re) => {
  let alive = true;
  function draw(intro, focusFid) {
    if (!alive) return;
    el.innerHTML = `<div class="app">
      ${secHead({ section: L('First edition', 'Premier numéro'), title: L('Quick setup', 'Mise en route'), deck: L('Two things to know, then the presses roll.', 'Deux choses à savoir, et les rotatives tournent.') })}
      <div class="page turn${intro ? ' turn-in' : ''}" data-scroll>
        <section class="setup" aria-labelledby="setup-h"><div class="setup__hd"><h2 class="k" id="setup-h">${L('Getting set up', 'Pour bien démarrer')}</h2></div>
          ${welcomeRemindHtml('1.')}
          ${installHtml('2.')}
        </section>${PRIVACY()}</div>
      <footer class="wfoot foot-cta"><button type="button" class="btn btn--red sq" data-act="first" data-fid="first">${L('Place your first listing', 'Publie ta première annonce')}</button>
        <button type="button" class="skip sq" data-act="skip" data-fid="skip">${L('Skip for now', 'Plus tard')}</button></footer></div>`;
    const r = el.querySelector('.app');
    if (focusFid) r.querySelector(`[data-fid="${focusFid}"]`)?.focus({ preventScroll: true });
    r.addEventListener('click', async e => {
      const t = e.target.closest('[data-act]'); if (!t) return;
      const act = t.dataset.act;
      if (await setupAction(act, f => draw(false, f))) return;
      if (act === 'wpush') { toast(await ctx.push.enable()); return; }
      if (act === 'first' || act === 'skip') { core.setSetting('onboarded', true); ctx.go(act === 'first' ? '#/add' : '#/today'); }
    });
  }
  draw(!re);
  return { destroy() { alive = false; } };
});

const pageThemes = page('themes', (el, arg, re) => {
  const cur = core.S.settings.theme;
  el.innerHTML = `<div class="app">
    ${secHead({ section: L('Section D', 'Cahier D'), title: L('Themes', 'Thèmes'), deck: L('Same pills, same records, a different paper. Your data stays put.', 'Mêmes pilules, mêmes registres, un autre journal. Tes données ne bougent pas.'), back: ['#/settings', L('Back to Settings', 'Retour aux Réglages')] })}
    <div class="page turn${re ? '' : ' turn-in'}" data-scroll>
    ${ctx.THEMES.map((t, i) => {
      const sw = t.swatch || [], on = t.id === cur || (!ctx.THEMES.some(x => x.id === cur && x.ready) && i === 0);
      return `<article class="tcard${on ? ' is-cur' : ''}${re ? '' : ' press'}" style="animation-delay:${Math.min(i, 10) * 60}ms"${on ? ' aria-current="true"' : ''}>
        <div class="tprev" aria-hidden="true" style="background:${E(sw[0] || '#fff')}"><i class="t1" style="background:${E(sw[1] || '#1A1A1A')}"></i><i class="t2" style="background:${E(sw[2] || '#B3261E')}"></i>
          <i class="t3" style="background:${E(sw[3] || '#2945A0')}"></i><i class="t4" style="background:${E(sw[4] || '#F4D35E')}"></i></div>
        <div class="tcard__b"><h2 class="pd">${E(t.name)}</h2><p>${E(t.tagline || '')}</p>
          ${on ? `<span class="k inprint">${L('In print', 'En kiosque')}</span>` : t.ready
            ? `<button type="button" class="btn btn--sm btn--inks sq" data-act="wear" data-id="${E(t.id)}" data-fid="wear-${E(t.id)}">${L('Wear this one', 'Choisir celui-ci')}</button>`
            : `<button type="button" class="btn btn--sm btn--soon" disabled>${L('Coming soon', 'Bientôt')}</button>`}</div>
      </article>`;
    }).join('')}
  </div>${nav('settings')}</div>`;
  const r = el.querySelector('.app');
  r.addEventListener('click', e => {
    const t = e.target.closest('[data-act="wear"]'); if (!t) return;
    hideSlip(); slipEl?.remove(); slipEl = null; live?.remove(); live = null;
    ctx.setTheme(t.dataset.id);
    ctx.toast(L('New look on. Same news.', 'Nouveau look. Mêmes nouvelles.'));
  });
});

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
  leave
};
