// Pillbell core: everything that is not drawing. Storage, schedule, ringing, notifications, files.
// All data lives in this browser's localStorage. Nothing is sent anywhere.

const KEY = 'pillbell.v2';
const OLD_KEY = 'pillbell.v1';
export const WINDOW = 2 * 3600e3;   // a dose can still ring up to 2 h after its time
export const COLORS = ['#FF9A52', '#FFD84A', '#7CCBFF', '#B79CFF', '#FF8FC7', '#7FE0A8', '#FF6B6B', '#FFFFFF'];
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const FORMS = ['Tablet', 'Capsule', 'Liquid', 'Drops'];
export const UNITS = ['mg', 'mcg', 'g', 'ml', 'IU', 'tablet', 'capsule', 'drop', 'puff'];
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
const fresh = () => ({ meds: [], log: {}, extra: [], snooze: {}, rung: {}, settings: { theme: 'gumball', sound: 'chime', snooze: 10 } });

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
    remind: ['alarm', 'notify', 'silent'].includes(m.remind) ? m.remind : 'alarm',
    ringUntil: m.ringUntil !== false,
    paused: !!m.paused,
    apart: cleanApart(m.apart, m.id),
    created: Number(m.created) || Date.now()
  };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY));
    if (s && Array.isArray(s.meds)) {
      const f = fresh();
      return { ...f, ...s, meds: s.meds.map(normalizeMed), log: migrateLog(s.log || {}), extra: cleanExtra(s.extra), settings: { ...f.settings, ...(s.settings || {}) } };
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
export function save() {
  localStorage.setItem(KEY, JSON.stringify(S));
  listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
}
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

(function prune() {
  const cut = ymd(addDays(new Date(), -120)), keep = ymd(addDays(new Date(), -1));
  for (const k of Object.keys(S.log)) if (k.slice(0, 10) < cut) delete S.log[k];
  S.extra = S.extra.filter(e => ymd(new Date(e.t)) >= cut);
  for (const o of [S.rung, S.snooze]) for (const k of Object.keys(o)) if (k.slice(0, 10) < keep) delete o[k];
  localStorage.setItem(KEY, JSON.stringify(S));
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
  if (key === 'test') return { key, time: hm(new Date()), test: true, med: { name: 'Test ding', dose: 'This is how Pillbell rings', color: COLORS[1], remind: 'alarm' } };
  const [d, id, t] = String(key).split('|');
  const med = medById(id);
  return med ? { key, med, time: t, due: at(new Date(d + 'T00:00'), t) } : null;
}
export let ringing = [];
export function stateOf(d, now = new Date()) {
  const l = S.log[d.key];
  if (l) return l.s;                       // taken | skipped
  if (ringing.includes(d.key)) return 'due';
  if (S.snooze[d.key]) return 'snoozed';
  if (now < d.due) return 'upcoming';
  return now - d.due < WINDOW ? 'due' : 'missed';
}
export function nextDose(now = new Date()) {
  for (let i = 0; i < 8; i++) {
    for (const d of dosesFor(addDays(now, i))) {
      const st = stateOf(d, now);
      if (st === 'due' || st === 'snoozed' || st === 'upcoming') return { d, st };
    }
  }
  return null;
}
export const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export function until(ms) {
  const m = Math.round(Math.abs(ms) / 60000);
  if (m < 1) return 'now';
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} h${r ? ` ${r} min` : ''}` : `${r} min`;
}
export function daysText(days) {
  if (days.length === 7) return 'Every day';
  if (days.join() === '1,2,3,4,5') return 'Weekdays';
  if (days.join() === '0,6') return 'Weekends';
  return [1, 2, 3, 4, 5, 6, 0].filter(d => days.includes(d)).map(d => DAYS[d]).join(', ');
}
export function scheduleText(m) {
  if (m.mode === 'asneeded') return 'As needed';
  if (m.mode === 'every') {
    const u = m.every.unit === 'h' ? (m.every.n === 1 ? 'hour' : `${m.every.n} hours`) : `${m.every.n} min`;
    return `Every ${u}, ${m.from} to ${m.until}`;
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
function num(n) { return String(Math.round(n * 1000) / 1000); }
function plural(n, u) { return ['tablet', 'capsule', 'drop', 'puff'].includes(u) && n !== 1 ? u + 's' : u; }
export function amountText(n, u) { return `${num(n)} ${plural(n, u)}`; }
export const doseText = m => (m.amount ? amountText(m.amount, m.unit) : m.dose);
export const hasLimits = m => !!(m.maxDay || m.minGap || (m.id && apartRules(m.id).length));
export const gapText = min => (min % 60 ? `${min} min` : `${min / 60} h`);
export function limitText(m) {
  const p = [];
  if (m.maxDay) p.push(`Max ${amountText(m.maxDay, m.unit)} a day`);
  if (m.minGap) p.push(`${gapText(m.minGap)} apart`);
  if (m.id) for (const r of apartRules(m.id)) p.push(`${gapText(r.gap)} from ${r.name}`);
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
export function answer(key, s) {
  if (key !== 'test') S.log[key] = { s, t: Date.now() };
  delete S.snooze[key];
  ringing = ringing.filter(k => k !== key);
  closeNotif(key);
  if (!ringing.length) stopRing();
  save();
}
export function undo(key) { delete S.log[key]; S.rung[key] = 1; save(); }
export function toggleTaken(key) { if (S.log[key]) undo(key); else answer(key, 'taken'); }
export function snooze(keys = ringing) {
  const t = Date.now() + S.settings.snooze * 60e3;
  for (const k of keys) { if (k !== 'test') S.snooze[k] = t; closeNotif(k); }
  ringing = ringing.filter(k => !keys.includes(k));
  if (!ringing.length) stopRing();
  save();
}
export function skip(keys = ringing) { for (const k of [...keys]) answer(k, 'skipped'); }

export function upsertMed(data, id) {
  const now = new Date();
  if (Array.isArray(data.apart) && id) for (const o of S.meds) if (o.id !== id) o.apart = (o.apart || []).filter(r => r.id !== id);
  if (id && medById(id)) {
    Object.assign(medById(id), normalizeMed({ ...medById(id), ...data, id }));
  } else {
    const m = normalizeMed({ ...data, id: uid(), created: Date.now() });
    S.meds.push(m);
    // doses already past today do not ring for a brand-new medication
    for (const d of dosesFor(now)) if (d.med === m && d.due <= now) S.rung[d.key] = 1;
    id = m.id;
  }
  save();
  return id;
}
export function removeMed(id) {
  S.meds = S.meds.filter(m => m.id !== id);
  for (const o of S.meds) o.apart = (o.apart || []).filter(r => r.id !== id);
  S.extra = S.extra.filter(e => e.id !== id);
  ringing = ringing.filter(k => !k.includes(`|${id}|`));
  if (!ringing.length) stopRing();
  save();
}
export function setPaused(id, paused) { const m = medById(id); if (m) { m.paused = paused; save(); } }
export function setSetting(k, v) { S.settings[k] = v; save(); }
export function wipe() { const theme = S.settings.theme; S = fresh(); S.settings.theme = theme; ringing = []; stopRing(); save(); }   // keeps the chosen look

// ---------- sound ----------
let ac = null, master = null;
export const audioReady = () => !!ac && ac.state === 'running';
export function unlock() {
  const A = window.AudioContext || window.webkitAudioContext;
  if (!A) return;
  if (!ac) ac = new A();
  if (ac.state !== 'running') ac.resume().catch(() => {});
}
['pointerdown', 'keydown', 'touchend'].forEach(e => document.addEventListener(e, unlock, { capture: true, passive: true }));
function tone(t, f, dur, type, vol) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}
export const SOUNDS = {
  chime: { name: 'Soft chime', period: 2, play: t => { tone(t, 1046.5, 1.2, 'sine', .5); tone(t + .25, 784, 1.3, 'sine', .45); tone(t + .5, 1318.5, 1.5, 'sine', .4); } },
  gumball: { name: 'Gumball clunk', period: 1.6, play: t => { tone(t, 220, .18, 'triangle', .6); tone(t + .12, 660, .25, 'sine', .4); [880, 988, 1175].forEach((f, i) => tone(t + .4 + i * .12, f, .3, 'sine', .35)); } },
  beeper: { name: 'Beeper', period: 1.2, play: t => { for (let i = 0; i < 3; i++) tone(t + i * .18, 1760, .1, 'square', .16); } },
  gentle: { name: 'Gentle', period: 3, play: t => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(t + i * .22, f, 1.1, 'triangle', .45)) }
};
export function startSound(seconds, sound = S.settings.sound) {
  unlock();
  if (!ac) return;
  stopSound();
  master = ac.createGain();
  const t0 = ac.currentTime + .05;
  master.gain.setValueAtTime(.35, t0);
  master.gain.linearRampToValueAtTime(1, t0 + Math.min(30, seconds));
  master.connect(ac.destination);
  const s = SOUNDS[sound] || SOUNDS.chime;
  for (let t = 0; t < seconds; t += s.period) s.play(t0 + t);
}
export function stopSound() { if (master) { try { master.disconnect(); } catch (e) { /* gone */ } master = null; } stopBuzz(); }

// ---------- vibration: buzzes in pulses for as long as the alarm rings ----------
const BUZZ = [700, 300, 700, 300, 700];
let buzzTimer = null;
const canBuzz = () => 'vibrate' in navigator && navigator.userActivation?.hasBeenActive !== false;   // browsers refuse before a first tap
function startBuzz(seconds) {
  stopBuzz();
  if (!canBuzz()) return;
  const end = Date.now() + seconds * 1000;
  const pulse = () => { if (Date.now() > end) return stopBuzz(); if (!document.hidden) navigator.vibrate(BUZZ); };
  pulse(); buzzTimer = setInterval(pulse, 4000);
}
function stopBuzz() { if (buzzTimer) { clearInterval(buzzTimer); buzzTimer = null; if (canBuzz()) navigator.vibrate(0); } }

// ---------- ringing ----------
let ringStart = 0, ringSeconds = 120, blink = null;
const baseTitle = document.title;
const ringHooks = { show: () => {}, hide: () => {}, soft: () => {} };
export const setRingHooks = h => Object.assign(ringHooks, h);

function ring(keys, { test = false } = {}) {
  const items = keys.map(info).filter(Boolean);
  const loud = items.filter(d => (d.med.remind || 'alarm') === 'alarm');
  const quiet = items.filter(d => d.med.remind !== 'alarm');
  for (const k of keys) { if (k !== 'test') S.rung[k] = 1; delete S.snooze[k]; }
  save();
  if (quiet.length) {
    notify(quiet.map(d => d.key), { silent: quiet.every(d => d.med.remind === 'silent') });
    ringHooks.soft(quiet);
  }
  if (!loud.length) return;
  ringing = [...new Set([...ringing, ...loud.map(d => d.key)])];
  ringStart = Date.now();
  ringSeconds = test ? 8 : loud.some(d => d.med.ringUntil !== false) ? 300 : 60;
  startSound(ringSeconds);
  startBuzz(ringSeconds);
  notify(loud.map(d => d.key), { silent: false });
  clearInterval(blink);
  blink = setInterval(() => { document.title = document.title === baseTitle ? "It's pill o'clock" : baseTitle; }, 1000);
  ringHooks.show(ringing.map(info).filter(Boolean));
  save();
}
export function stopRing() {
  stopSound();
  clearInterval(blink); document.title = baseTitle;
  stopBuzz();
  ringHooks.hide();
}
export function testAlarm() { unlock(); ring(['test'], { test: true }); }

// ---------- notifications ----------
export const notifSupported = () => 'Notification' in window;
export const notifPermission = () => notifSupported() ? Notification.permission : 'unsupported';
export async function askNotify() {
  if (!notifSupported()) return 'unsupported';
  const p = await Notification.requestPermission();
  save();
  return p;
}
async function notify(keys, { silent }) {
  if (notifPermission() !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration();
  for (const k of keys) {
    const d = info(k); if (!d) continue;
    const title = d.test ? 'Test ding' : `Pill o'clock: ${d.med.name}`;
    const opts = {
      body: [d.med.dose, d.time].filter(Boolean).join(' · '), tag: k, renotify: true, requireInteraction: !silent,
      silent, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: { key: k },
      ...(silent ? {} : { vibrate: [700, 300, 700, 300, 700, 300, 700, 300, 700] }),
      actions: [{ action: 'taken', title: 'Gulped it' }, { action: 'snooze', title: `${S.settings.snooze} more min` }]
    };
    try { if (reg) await reg.showNotification(title, opts); else new Notification(title, opts); } catch (e) { /* ignore */ }
  }
}
async function closeNotif(key) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    (await reg?.getNotifications({ tag: key }) || []).forEach(n => n.close());
  } catch (e) { /* ignore */ }
}
// Where the browser supports scheduled notifications (Notification Triggers), queue the next 24 h
// so reminders arrive even when the app is closed. Elsewhere this does nothing.
export async function scheduleAhead() {
  if (notifPermission() !== 'granted' || !('TimestampTrigger' in window)) return;
  const reg = await navigator.serviceWorker?.getRegistration(); if (!reg) return;
  const now = new Date();
  for (const d of [...dosesFor(now), ...dosesFor(addDays(now, 1))]) {
    if (d.due <= now || d.due - now > 864e5 || S.log[d.key]) continue;
    try {
      await reg.showNotification(`Pill o'clock: ${d.med.name}`, {
        tag: d.key, body: [d.med.dose, d.time].filter(Boolean).join(' · '), data: { key: d.key },
        showTrigger: new window.TimestampTrigger(+d.due), silent: d.med.remind === 'silent',
        icon: 'icons/icon-192.png', badge: 'icons/badge-96.png',
        actions: [{ action: 'taken', title: 'Gulped it' }, { action: 'snooze', title: `${S.settings.snooze} more min` }]
      });
    } catch (e) { return; }
  }
}

// ---------- clock ----------
export function tick() {
  const now = new Date(), fire = [];
  for (const d of dosesFor(now)) {
    if (S.log[d.key] || ringing.includes(d.key)) continue;
    const sn = S.snooze[d.key];
    if (sn) { if (now >= sn) fire.push(d.key); }
    else if (!S.rung[d.key] && now >= d.due && now - d.due < WINDOW) fire.push(d.key);
  }
  if (fire.length) { ring(fire); return true; }
  if (ringing.length && Date.now() - ringStart > ringSeconds * 1000) {
    const test = ringing.length === 1 && ringing[0] === 'test';
    if (test) { ringing = []; stopRing(); }
    else snooze([...ringing]);
    return true;
  }
  return false;
}

// ---------- files ----------
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function exportIcs() {
  const meds = S.meds.filter(isActive);
  if (!meds.length) return false;
  const BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], d0 = ymd(new Date()).replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const clean = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pillbell//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'NAME:Pillbell', 'X-WR-CALNAME:Pillbell', 'X-WR-CALDESC:Medication reminders from Pillbell', 'COLOR:tomato', 'X-APPLE-CALENDAR-COLOR:#E63B2E'];
  for (const m of meds) for (const t of timesOf(m)) {
    let rule = m.days.length === 7 ? 'FREQ=DAILY' : `FREQ=WEEKLY;BYDAY=${m.days.map(d => BY[d]).join(',')}`;
    if (m.end) rule += `;UNTIL=${m.end.replace(/-/g, '')}T235959`;
    L.push('BEGIN:VEVENT', `UID:${m.id}-${t.replace(':', '')}@pillbell`, `DTSTAMP:${stamp}`,
      `DTSTART:${d0}T${t.replace(':', '')}00`, 'DURATION:PT10M', `RRULE:${rule}`,
      `SUMMARY:${clean(`Pillbell · ${m.name}${m.dose ? ` (${m.dose})` : ''}`)}`, 'CATEGORIES:Pillbell', 'TRANSP:TRANSPARENT',
      ...(m.note ? [`DESCRIPTION:${clean(m.note)}`] : []),
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${clean(`Take ${m.name}`)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  download('pillbell-schedule.ics', L.join('\r\n'), 'text/calendar');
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
  S = { ...fresh(), meds: s.meds.map(normalizeMed), log, extra: cleanExtra(s.extra), settings: { ...fresh().settings, ...(s.settings && typeof s.settings === 'object' ? { theme: String(s.settings.theme || 'gumball'), sound: SOUNDS[s.settings.sound] ? s.settings.sound : 'chime', snooze: [5, 10, 15, 30].includes(+s.settings.snooze) ? +s.settings.snooze : 10 } : {}) } };
  save();
}

// ---------- service worker messages / URL actions ----------
const validKey = k => /^\d{4}-\d\d-\d\d\|[\w-]+\|\d\d:\d\d$/.test(k || '') && info(k);
// "Gulped it" from a notification: log it, unless it breaks the dose limits; then show the alarm
// screen (which explains the limit) so the person decides with the facts in front of them.
function takeFromOutside(key) {
  const i = info(key);
  if (i && hasLimits(i.med) && !checkTake(i.med.id).ok) { if (!ringing.includes(key)) ring([key]); return; }
  answer(key, 'taken');
}
export function handleIncoming() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', e => {
      const { type, key } = e.data || {};
      if (!validKey(key)) return;
      if (type === 'taken') takeFromOutside(key);
      else if (type === 'snooze') snooze([key]);
    });
  }
  const q = new URLSearchParams(location.search);
  if (validKey(q.get('taken'))) takeFromOutside(q.get('taken'));
  if (validKey(q.get('snooze'))) { S.snooze[q.get('snooze')] = Date.now() + S.settings.snooze * 60e3; save(); }
  if ([...q.keys()].length) history.replaceState(null, '', location.pathname + location.hash);
}
