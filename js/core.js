// Pillbell core: everything that is not drawing. Storage, schedule, limits, calendar file, backups.
// All data lives in this browser's localStorage, with a copy in IndexedDB for the service worker
// (sw.js imports this same file to work out which doses are due when a push wakes it).
// With notifications on, only the dose times go to the push server (pushSlots, sent by js/push.js).
// Texts come in English and French through L() from js/i18n.js.
import * as idb from './idb.js';
import { L, lang } from './i18n.js';
export { L, lang, locale, LANGS } from './i18n.js';

const KEY = 'pillbell.v2';
const OLD_KEY = 'pillbell.v1';
const LS = typeof localStorage !== 'undefined' ? localStorage : null;   // null inside the service worker
export const WINDOW = 2 * 3600e3;   // a dose counts as due for 2 h after its time, then as missed
export const COLORS = ['#FF9A52', '#FFD84A', '#7CCBFF', '#B79CFF', '#FF8FC7', '#7FE0A8', '#FF6B6B', '#FFFFFF'];
export const DAYS = L(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']);
export const FORMS = ['Tablet', 'Capsule', 'Liquid', 'Drops'];
export const UNITS = ['mg', 'mcg', 'g', 'ml', 'IU', 'tablet', 'capsule', 'drop', 'puff'];   // stored values; show them with unitLabel
// What forms and units are called on screen (the stored values above stay English).
export const formLabel = f => L(f, { Tablet: 'Comprimé', Capsule: 'Gélule', Liquid: 'Liquide', Drops: 'Gouttes' }[f] || f);
export const unitLabel = (u, n = 1) => {
  if (lang === 'fr') {
    const w = { mcg: 'µg', IU: 'UI', tablet: 'comprimé', capsule: 'gélule', drop: 'goutte', puff: 'bouffée' }[u] || u;
    return ['tablet', 'capsule', 'drop', 'puff'].includes(u) && n >= 2 ? w + 's' : w;
  }
  return ['tablet', 'capsule', 'drop', 'puff'].includes(u) && n !== 1 ? u + 's' : u;
};
export const GAPS = [0, 120, 180, 240, 360, 480, 720, 1440];   // minimum minutes between doses
export const APART_GAPS = [30, 60, 90, 120, 180, 240, 360];   // minutes to keep two medications apart

export const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const at = (date, hm) => { const [h, m] = hm.split(':').map(Number); const d = new Date(date); d.setHours(h, m, 0, 0); return d; };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = () => Math.random().toString(36).slice(2, 10);
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const fromMin = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

// ---------- state ----------
const fresh = () => ({ meds: [], log: {}, extra: [], settings: { theme: 'gumball', cal: '', lang: 'auto' } });

export function normalizeMed(m) {
  const days = Array.isArray(m.days) ? m.days.map(Number).filter(d => d >= 0 && d < 7) : [0, 1, 2, 3, 4, 5, 6];
  const times = Array.isArray(m.times) ? m.times.filter(t => /^\d\d:\d\d$/.test(t)) : ['08:00'];
  // amount + unit; older meds only had free text like "500 mg", so read the number out of it
  let amount = Number(m.amount) > 0 ? Number(m.amount) : 0, unit = UNITS.includes(m.unit) ? m.unit : '';
  if (!amount && !m.unit) {
    const g = String(m.dose || '').match(/^\s*(\d+(?:[.,]\d+)?)\s*(mg|mcg|g|ml|IU|tablets?|capsules?|drops?|puffs?)\s*$/i);
    if (g) { amount = Number(g[1].replace(',', '.')); unit = UNITS.find(u => g[2].toLowerCase().startsWith(u.toLowerCase())) || ''; }
  }
  return {
    id: String(m.id || uid()),
    name: String(m.name || '').slice(0, 60),
    dose: amount ? amountText(amount, unit || 'mg') : String(m.dose || '').slice(0, 60),
    note: String(m.note ?? m.notes ?? '').slice(0, 120),
    form: FORMS.includes(m.form) ? m.form : 'Tablet',
    color: /^#[0-9a-f]{6}$/i.test(m.color) ? m.color.toUpperCase() : COLORS[0],
    amount: Math.round(amount * 1000) / 1000,
    unit: unit || 'mg',
    maxDay: Number(m.maxDay) > 0 ? Number(m.maxDay) : 0,
    minGap: GAPS.includes(Number(m.minGap)) ? Number(m.minGap) : 0,
    mode: ['every', 'asneeded'].includes(m.mode) ? m.mode : 'times',
    times: times.length ? [...new Set(times)].sort() : ['08:00'],
    every: { n: Math.max(1, Number(m.every?.n) || 4), unit: m.every?.unit === 'm' ? 'm' : 'h' },
    from: /^\d\d:\d\d$/.test(m.from) ? m.from : '08:00',
    until: /^\d\d:\d\d$/.test(m.until) ? m.until : '22:00',
    days: days.length ? [...new Set(days)].sort() : [0, 1, 2, 3, 4, 5, 6],
    end: /^\d{4}-\d\d-\d\d$/.test(m.end || '') ? m.end : '',
    paused: !!m.paused,
    apart: cleanApart(m.apart, m.id),
    created: Number(m.created) || Date.now()
  };
}

function load() {
  try { return parse(JSON.parse(LS.getItem(KEY) || LS.getItem(OLD_KEY))); } catch (e) { return fresh(); }
}
function parse(s) {
  try {
    if (s && Array.isArray(s.meds)) {
      const f = fresh();
      const st = s.settings || {};   // older versions also kept alarm sound, snooze and ring state: dropped
      return { ...f, meds: s.meds.map(normalizeMed), log: migrateLog(s.log || {}), extra: cleanExtra(s.extra), settings: { theme: String(st.theme || f.settings.theme), cal: typeof st.cal === 'string' ? st.cal : '', lang: ['en', 'fr'].includes(st.lang) ? st.lang : 'auto', ...(st.onboarded ? { onboarded: true } : {}) } };
    }
  } catch (e) { /* start fresh */ }
  return fresh();
}
const cleanExtra = x => (Array.isArray(x) ? x : []).filter(e => e && typeof e.id === 'string' && Number(e.t) > 0)
  .map(e => ({ id: e.id, t: Number(e.t), a: Number(e.a) > 0 ? Number(e.a) : 0 }));
// v1 stored {key: {s, t}} with the same key format; keep as is.
const migrateLog = log => log;

export let S = load();
const listeners = new Set();
export const onChange = fn => listeners.add(fn);
// The service worker's copy: meds, log, extras, and the language its notifications should speak.
export const mirror = () => idb.set('state', { meds: S.meds, log: S.log, extra: S.extra, lang: S.settings.lang }).catch(() => {});
export function save() {
  LS?.setItem(KEY, JSON.stringify(S));
  mirror();
  listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
}
// Service worker only: use the copy read from IndexedDB as the data.
export function adopt(copy) { S = parse(copy); }
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

if (LS) (function prune() {
  const cut = ymd(addDays(new Date(), -120));
  for (const k of Object.keys(S.log)) if (k.slice(0, 10) < cut) delete S.log[k];
  S.extra = S.extra.filter(e => ymd(new Date(e.t)) >= cut);
  LS.setItem(KEY, JSON.stringify(S));
  mirror();
})();

// ---------- schedule ----------
export const medById = id => S.meds.find(m => m.id === id);
export function timesOf(m) {
  if (m.mode === 'asneeded') return [];
  if (m.mode !== 'every') return m.times;
  const step = m.every.unit === 'h' ? m.every.n * 60 : m.every.n;
  const out = [];
  for (let t = toMin(m.from); t <= toMin(m.until) && out.length < 288; t += Math.max(5, step)) out.push(fromMin(t));
  return out;
}
export const isGraduated = (m, today = ymd(new Date())) => !!m.end && m.end < today;
export const isActive = m => !m.paused && !isGraduated(m);

export function dosesFor(date) {
  const day = date.getDay(), d0 = ymd(date), out = [];
  for (const m of S.meds) {
    if (m.paused || !m.days.includes(day)) continue;
    if (m.end && d0 > m.end) continue;
    const born = ymd(new Date(m.created));
    if (born > d0) continue;
    for (const t of timesOf(m)) {
      const due = at(date, t);
      // on the day a medication is added, doses before that moment never existed
      if (born === d0 && due < m.created - 60e3) continue;
      out.push({ key: `${d0}|${m.id}|${t}`, med: m, time: t, due });
    }
  }
  return out.sort((a, b) => a.due - b.due || a.med.name.localeCompare(b.med.name));
}
export function info(key) {
  const [d, id, t] = String(key).split('|');
  const med = medById(id);
  return med ? { key, med, time: t, due: at(new Date(d + 'T00:00'), t) } : null;
}
export function stateOf(d, now = new Date()) {
  const l = S.log[d.key];
  if (l) return l.s;                       // taken | skipped
  if (now < d.due) return 'upcoming';
  return now - d.due < WINDOW ? 'due' : 'missed';
}
export function nextDose(now = new Date()) {
  for (let i = 0; i < 8; i++) {
    for (const d of dosesFor(addDays(now, i))) {
      const st = stateOf(d, now);
      if (st === 'due' || st === 'upcoming') return { d, st };
    }
  }
  return null;
}
export const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export function until(ms) {
  const m = Math.round(Math.abs(ms) / 60000);
  if (m < 1) return L('now', 'maintenant');
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} h${r ? ` ${r} min` : ''}` : `${r} min`;
}
export function daysText(days) {
  if (days.length === 7) return L('Every day', 'Tous les jours');
  if (days.join() === '1,2,3,4,5') return L('Weekdays', 'En semaine');
  if (days.join() === '0,6') return L('Weekends', 'Le week-end');
  return [1, 2, 3, 4, 5, 6, 0].filter(d => days.includes(d)).map(d => DAYS[d]).join(', ');
}
export function scheduleText(m) {
  if (m.mode === 'asneeded') return L('As needed', 'Au besoin');
  if (m.mode === 'every') {
    const u = m.every.unit === 'h' ? (m.every.n === 1 ? L('hour', 'heure') : L(`${m.every.n} hours`, `${m.every.n} heures`)) : `${m.every.n} min`;
    return L(`Every ${u}, ${m.from} to ${m.until}`, `${m.every.n === 1 && m.every.unit === 'h' ? 'Toutes les heures' : `Toutes les ${u}`}, de ${m.from} à ${m.until}`);
  }
  return m.times.join(', ');
}

// ---------- stats ----------
export function dayStats(date, now = new Date()) {
  const ds = dosesFor(date).filter(d => d.due <= now || S.log[d.key]);
  const taken = ds.filter(d => S.log[d.key]?.s === 'taken').length;
  return { date, taken, total: ds.length };
}
export function rangeStats(days, now = new Date()) {
  const rows = [];
  for (let i = days - 1; i >= 0; i--) rows.push(dayStats(addDays(now, -i), now));
  const taken = rows.reduce((a, r) => a + r.taken, 0), total = rows.reduce((a, r) => a + r.total, 0);
  return { rows, taken, total, rate: total ? taken / total : null };
}
export function perMed(days, now = new Date()) {
  const map = new Map();
  for (let i = 0; i < days; i++) {
    for (const d of dosesFor(addDays(now, -i))) {
      if (d.due > now && !S.log[d.key]) continue;
      const r = map.get(d.med.id) || { med: d.med, taken: 0, total: 0 };
      r.total++; if (S.log[d.key]?.s === 'taken') r.taken++;
      map.set(d.med.id, r);
    }
  }
  return [...map.values()].sort((a, b) => a.med.name.localeCompare(b.med.name));
}
export function streak(now = new Date()) {
  let n = 0;
  for (let i = 0; i < 365; i++) {
    const r = dayStats(addDays(now, -i), now);
    if (i === 0 && r.taken < r.total) continue;   // today still in progress
    if (!r.total) { if (i > 0 && !S.meds.length) break; continue; }
    if (r.taken === r.total) n++; else break;
  }
  return n;
}

// ---------- amounts and limits ----------
// function declarations: normalizeMed uses amountText while the saved data loads
function num(n) { const s = String(Math.round(n * 1000) / 1000); return lang === 'fr' ? s.replace('.', ',') : s; }
export function amountText(n, u) { return `${num(n)} ${unitLabel(u, n)}`; }
// Always show a dose through doseText: m.dose is stored text, in the language it was saved in.
export const doseText = m => (m.amount ? amountText(m.amount, m.unit) : m.dose);
export const hasLimits = m => !!(m.maxDay || m.minGap || (m.id && apartRules(m.id).length));
export const gapText = min => (min % 60 ? `${min} min` : `${min / 60} h`);
export function limitText(m) {
  const p = [];
  if (m.maxDay) p.push(L(`Max ${amountText(m.maxDay, m.unit)} a day`, `Max ${amountText(m.maxDay, m.unit)} par jour`));
  if (m.minGap) p.push(L(`${gapText(m.minGap)} apart`, `${gapText(m.minGap)} d’écart`));
  if (m.id) for (const r of apartRules(m.id)) p.push(L(`${gapText(r.gap)} from ${r.name}`, `${gapText(r.gap)} d’écart avec ${r.name}`));
  return p.join(', ');
}

// ---------- keep apart: "take X at least 2 h away from Y" ----------
// Stored on one side as med.apart = [{id, gap}]; it always works both ways.
function cleanApart(list, self) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.map(r => ({ id: String(r?.id || ''), gap: Number(r?.gap) }))
    .filter(r => r.id && r.id !== String(self) && APART_GAPS.includes(r.gap) && !seen.has(r.id) && seen.add(r.id));
}
// Every rule that touches a medication, from either side: [{id, gap, name, med}]. A rule stored on
// both sides keeps the longer gap.
export function apartRules(id, own) {
  const out = new Map(), add = (oid, gap) => {
    const o = medById(oid); if (!o || oid === id) return;
    const r = out.get(oid); if (!r || gap > r.gap) out.set(oid, { id: oid, gap, name: o.name, med: o });
  };
  for (const r of own ?? medById(id)?.apart ?? []) add(r.id, r.gap);
  if (own === undefined) for (const m of S.meds) for (const r of m.apart || []) if (r.id === id) add(m.id, r.gap);
  return [...out.values()];
}
const circ = (a, b) => { const d = Math.abs(a - b) % 1440; return Math.min(d, 1440 - d); };
// Planned clashes for form data: [{type:'apart', otherId, other, a, b, apart, gap}], worst per other medication.
function apartClashes(m, times) {
  const out = [];
  for (const r of m.apart || []) {
    const o = medById(r.id);
    if (!o || !isActive(o) || o.mode === 'asneeded' || !o.days.some(d => m.days.includes(d))) continue;
    let worst = null;
    for (const t of times) for (const u of timesOf(o).map(toMin)) {
      const g = circ(t, u);
      if (g < r.gap && (!worst || g < worst.apart)) worst = { type: 'apart', otherId: o.id, other: o.name, a: fromMin(t), b: fromMin(u), apart: g, gap: r.gap };
    }
    if (worst) out.push(worst);
  }
  return out;
}
// Moves times as little as possible so they keep clear of the other medications (whole schedule first,
// so the spacing stays the same; one time at a time if that cannot work).
function keepApart(m, times) {
  if (!(m.apart || []).length || !times.length) return times;
  const others = m.apart.map(r => ({ r, o: medById(r.id) })).filter(x => x.o && isActive(x.o) && x.o.mode !== 'asneeded' && x.o.days.some(d => m.days.includes(d)))
    .map(x => ({ gap: x.r.gap, t: timesOf(x.o).map(toMin) }));
  if (!others.length) return times;
  const clear = t => others.every(x => x.t.every(u => circ(t, u) >= x.gap));
  const mins = times.map(toMin);
  for (let k = 0; k <= 720; k += 5) for (const sgn of k ? [1, -1] : [1]) {
    const sh = mins.map(t => t + sgn * k);
    if (sh.every(t => t >= 0 && t <= 1435) && sh.every(clear)) return sh.map(fromMin);
  }
  const done = [];
  for (const t of mins) {
    let pick = t;
    for (let k = 0; k <= 720; k += 5) {
      const c = [t + k, t - k].find(x => x >= 0 && x <= 1435 && clear(x) && done.every(d => !m.minGap || circ(d, x) >= Math.min(m.minGap, 720)));
      if (c !== undefined) { pick = c; break; }
    }
    done.push(pick);
  }
  return [...new Set(done.sort((a, b) => a - b))].map(fromMin);
}
// Everything actually taken of a medication: scheduled doses marked taken (at the moment they were
// marked) plus as-needed takes. Each entry is {t, a, key?, extra?}.
export function intakes(id) {
  const m = medById(id), out = [];
  for (const [k, v] of Object.entries(S.log)) if (v.s === 'taken' && k.split('|')[1] === id) out.push({ t: v.t || +info(k)?.due || 0, a: m?.amount || 0, key: k });
  for (const e of S.extra) if (e.id === id) out.push({ t: e.t, a: e.a, extra: true });
  return out.sort((x, y) => x.t - y.t);
}
// What taking one more dose now would mean. ok is false when it breaks max-per-day (rolling 24 h)
// or the minimum gap; nextOk is when one more dose fits both again.
export function checkTake(id, { now = Date.now(), amt, skipKey } = {}) {
  const m = medById(id);
  if (!m) return { ok: true, problems: [] };
  amt = amt ?? m.amount;
  const list = intakes(id).filter(x => (!skipKey || x.key !== skipKey) && x.t <= now);
  const day = list.filter(x => now - x.t < 864e5), used = day.reduce((s, x) => s + x.a, 0), last = list[list.length - 1] || null;
  const problems = []; let nextOk = now;
  if (m.maxDay && m.amount) {
    const after = used + amt;
    if (after > m.maxDay + 1e-9) {
      problems.push({ type: 'max', used, after, max: m.maxDay });
      let left = after;   // drop the oldest takes until the new one fits
      for (const x of day) { left -= x.a; if (left <= m.maxDay + 1e-9) { nextOk = Math.max(nextOk, x.t + 864e5); break; } }
    }
  }
  if (m.minGap && last && now - last.t < m.minGap * 60e3) {
    problems.push({ type: 'gap', last: last.t, gap: m.minGap, next: last.t + m.minGap * 60e3 });
    nextOk = Math.max(nextOk, last.t + m.minGap * 60e3);
  }
  for (const r of apartRules(id)) {
    const near = intakes(r.id).filter(x => x.t <= now && now - x.t < r.gap * 60e3).pop();
    if (near) {
      problems.push({ type: 'apart', otherId: r.id, other: r.name, last: near.t, gap: r.gap, next: near.t + r.gap * 60e3 });
      nextOk = Math.max(nextOk, near.t + r.gap * 60e3);
    }
  }
  return { ok: !problems.length, problems, used, max: m.maxDay, amount: amt, unit: m.unit, last: last?.t || null, nextOk: problems.length ? nextOk : now };
}
// Does a planned schedule fit the limits? Works on form data before saving.
export function planCheck(data) {
  const m = withApart(data), times = timesOf(m).map(toMin).sort((a, b) => a - b), out = [];
  if (!times.length) return out;
  if (m.maxDay && m.amount && times.length * m.amount > m.maxDay + 1e-9)
    out.push({ type: 'max', count: times.length, amount: m.amount, total: times.length * m.amount, max: m.maxDay, unit: m.unit });
  if (m.minGap) {
    let worst = null;
    times.forEach((t, i) => {
      const nx = i + 1 < times.length ? times[i + 1] : times[0] + 1440;
      if (times.length === 1 && m.minGap <= 1440) return;
      const g = nx - t;
      if (g < m.minGap && (!worst || g < worst.g)) worst = { g, a: fromMin(t), b: fromMin(nx % 1440) };
    });
    if (worst) out.push({ type: 'gap', from: worst.a, to: worst.b, apart: worst.g, gap: m.minGap });
  }
  out.push(...apartClashes(m, times));
  return out;
}
// Form data as a medication, with its keep-apart rules from both sides when the form has none of its own.
function withApart(data) {
  const m = normalizeMed(data);
  m.apart = Array.isArray(data.apart) ? cleanApart(data.apart, data.id) : data.id ? apartRules(data.id).map(r => ({ id: r.id, gap: r.gap })) : [];
  return m;
}
// A schedule that respects the limits, spread across the day between from and until (waking hours).
export function suggestTimes(data, from = '08:00', until = '22:00') {
  const m = withApart(data), a = toMin(from), b = Math.max(a, toMin(until)), span = b - a;
  let n = m.mode === 'times' ? m.times.length : timesOf(m).length;
  if (m.maxDay && m.amount) n = Math.min(n, Math.floor(m.maxDay / m.amount + 1e-9));
  if (m.minGap) {
    n = Math.min(n, Math.floor(span / m.minGap) + 1);
    if (n > 1 && 1440 - span < m.minGap) n = Math.min(n, Math.floor(1440 / m.minGap));   // overnight gap too
  }
  n = Math.max(1, n);
  if (n === 1) return keepApart(m, [fromMin(a)]);
  const step = span / (n - 1);
  return keepApart(m, [...new Set(Array.from({ length: n }, (_, i) => fromMin(Math.round((a + i * step) / 5) * 5)))]);
}
export function takeExtra(id, amt) {
  const m = medById(id); if (!m) return;
  S.extra.push({ id, t: Date.now(), a: amt ?? m.amount });
  save();
}
export function undoExtra(id, t) { S.extra = S.extra.filter(e => !(e.id === id && e.t === t)); save(); }

// ---------- actions ----------
export function answer(key, s) { S.log[key] = { s, t: Date.now() }; save(); }
export function undo(key) { delete S.log[key]; save(); }
export function toggleTaken(key) { if (S.log[key]) undo(key); else answer(key, 'taken'); }

export function upsertMed(data, id) {
  if (Array.isArray(data.apart) && id) for (const o of S.meds) if (o.id !== id) o.apart = (o.apart || []).filter(r => r.id !== id);
  if (id && medById(id)) {
    Object.assign(medById(id), normalizeMed({ ...medById(id), ...data, id }));
  } else {
    const m = normalizeMed({ ...data, id: uid(), created: Date.now() });
    S.meds.push(m);
    id = m.id;
  }
  save();
  return id;
}
export function removeMed(id) {
  S.meds = S.meds.filter(m => m.id !== id);
  for (const o of S.meds) o.apart = (o.apart || []).filter(r => r.id !== id);
  S.extra = S.extra.filter(e => e.id !== id);
  save();
}
export function setPaused(id, paused) { const m = medById(id); if (m) { m.paused = paused; save(); } }
export function setSetting(k, v) { S.settings[k] = v; save(); }
export function wipe() { const theme = S.settings.theme; S = fresh(); S.settings.theme = theme; save(); }   // keeps the chosen look

// ---------- calendar ----------
// The alternative to notifications: reminders in the phone's own calendar (it rings even when the phone is locked).
// calSig is a fingerprint of everything the calendar file contains, so the app can tell when
// the imported calendar no longer matches the medications.
export function calSig() {
  return JSON.stringify(S.meds.filter(m => isActive(m) && timesOf(m).length).map(m => [m.id, m.name, m.dose, m.note, timesOf(m), m.days, m.end]).sort());
}
// What the push server gets: one entry per dose time with its days and end date. No names, no doses.
export function pushSlots() {
  const map = new Map();
  for (const m of S.meds) {
    if (!isActive(m)) continue;
    for (const t of timesOf(m)) {
      const k = `${t}|${m.days}|${m.end}`;
      if (!map.has(k)) map.set(k, m.end ? { t, days: m.days, end: m.end } : { t, days: m.days });
    }
  }
  return [...map.values()].sort((a, b) => a.t.localeCompare(b.t));
}
export const hasScheduled = () => S.meds.some(m => isActive(m) && timesOf(m).length);
// 'empty' nothing to put in a calendar · 'none' never added · 'stale' meds changed since · 'ok'
export function calendarState() {
  if (!hasScheduled()) return 'empty';
  if (!S.settings.cal) return 'none';
  return S.settings.cal === calSig() ? 'ok' : 'stale';
}

// ---------- files ----------
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function exportIcs() {
  const meds = S.meds.filter(m => isActive(m) && timesOf(m).length);
  if (!meds.length) return false;
  const BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], d0 = ymd(new Date()).replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const clean = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pillbell//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'NAME:Pillbell', 'X-WR-CALNAME:Pillbell', `X-WR-CALDESC:${L('Medication reminders from Pillbell', 'Rappels de médicaments Pillbell')}`, 'COLOR:tomato', 'X-APPLE-CALENDAR-COLOR:#E63B2E'];
  for (const m of meds) for (const t of timesOf(m)) {
    let rule = m.days.length === 7 ? 'FREQ=DAILY' : `FREQ=WEEKLY;BYDAY=${m.days.map(d => BY[d]).join(',')}`;
    if (m.end) rule += `;UNTIL=${m.end.replace(/-/g, '')}T235959`;
    out.push('BEGIN:VEVENT', `UID:${m.id}-${t.replace(':', '')}@pillbell`, `DTSTAMP:${stamp}`,
      `DTSTART:${d0}T${t.replace(':', '')}00`, 'DURATION:PT10M', `RRULE:${rule}`,
      `SUMMARY:${clean(`Pillbell · ${m.name}${doseText(m) ? ` (${doseText(m)})` : ''}`)}`, 'CATEGORIES:Pillbell', 'TRANSP:TRANSPARENT',
      ...(m.note ? [`DESCRIPTION:${clean(m.note)}`] : []),
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${clean(L(`Take ${m.name}`, `Prendre ${m.name}`))}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  }
  out.push('END:VCALENDAR');
  download('pillbell-schedule.ics', out.join('\r\n'), 'text/calendar');
  S.settings.cal = calSig(); save();
  return true;
}
export function exportBackup() {
  download(`pillbell-backup-${ymd(new Date())}.json`, JSON.stringify({ app: 'pillbell', v: 2, meds: S.meds, log: S.log, extra: S.extra, settings: S.settings }, null, 2), 'application/json');
}
export async function importBackup(file) {
  const s = JSON.parse(await file.text());
  if (!s || !Array.isArray(s.meds) || !s.meds.every(m => m && typeof m.name === 'string')) throw new Error('not a backup');
  const log = {};
  if (s.log && typeof s.log === 'object') {
    for (const [k, v] of Object.entries(s.log)) if (/^\d{4}-\d\d-\d\d\|[\w-]+\|\d\d:\d\d$/.test(k) && v && ['taken', 'skipped'].includes(v.s)) log[k] = { s: v.s, t: Number(v.t) || 0 };
  }
  S = { ...fresh(), meds: s.meds.map(normalizeMed), log, extra: cleanExtra(s.extra), settings: { ...fresh().settings, theme: String(s.settings?.theme || S.settings.theme || 'gumball'), lang: S.settings.lang, onboarded: true } };
  save();
}
