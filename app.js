{
'use strict';
const KEY = 'pillbell.v1';
const WINDOW = 2 * 3600e3;      // a dose can still ring up to 2 h after its time
const RING_MS = 120e3;          // ring for 2 minutes, then auto-snooze
const COLORS = ['#ff6b57', '#ffcc33', '#3fb6ff', '#b07cff', '#ff8fc7', '#ffffff'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (date, hm) => { const [h, m] = hm.split(':').map(Number); const d = new Date(date); d.setHours(h, m, 0, 0); return d; };
const dayStart = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const uid = () => Math.random().toString(36).slice(2, 10);
const fmtDate = d => d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

const fresh = () => ({ meds: [], log: {}, snooze: {}, rung: {}, settings: { sound: 'chime', snooze: 10 } });
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.meds)) return { ...fresh(), ...s, settings: { ...fresh().settings, ...(s.settings || {}) } };
  } catch (e) { /* fall through */ }
  return fresh();
}
let S = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

// keep the log short and drop stale ring/snooze marks
(function prune() {
  const cut = ymd(addDays(new Date(), -60)), keep = ymd(addDays(new Date(), -1));
  for (const k of Object.keys(S.log)) if (k.slice(0, 10) < cut) delete S.log[k];
  for (const o of [S.rung, S.snooze]) for (const k of Object.keys(o)) if (k.slice(0, 10) < keep) delete o[k];
  save();
})();

// ---------- schedule ----------
const medById = id => S.meds.find(m => m.id === id);
function dosesFor(date) {
  const day = date.getDay(), d0 = ymd(date), out = [];
  for (const m of S.meds) {
    if (!m.days.includes(day)) continue;
    if (m.created && dayStart(new Date(m.created)) > dayStart(date)) continue;
    for (const t of m.times) out.push({ key: `${d0}|${m.id}|${t}`, med: m, time: t, due: at(date, t) });
  }
  return out.sort((a, b) => a.due - b.due || a.med.name.localeCompare(b.med.name));
}
function info(key) {
  if (key === 'test') return { key, time: '', med: { name: 'Test alarm', dose: 'This is how Pillbell rings', color: COLORS[1] } };
  const [d, id, t] = key.split('|');
  const med = medById(id);
  return med ? { key, med, time: t, due: at(new Date(d + 'T00:00'), t) } : null;
}
function stateOf(d, now = new Date()) {
  const l = S.log[d.key];
  if (l) return l.s;
  if (ringing.includes(d.key)) return 'due';
  if (S.snooze[d.key]) return 'snoozed';
  if (now < d.due) return 'upcoming';
  return now - d.due < WINDOW ? 'due' : 'missed';
}
const hm = d => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
function until(ms) {
  const m = Math.round(Math.abs(ms) / 60000);
  if (m < 1) return 'now';
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} h${r ? ` ${r} min` : ''}` : `${r} min`;
}
const daysText = days => days.length === 7 ? 'Every day'
  : days.join() === '1,2,3,4,5' ? 'Weekdays'
  : days.join() === '0,6' ? 'Weekends'
  : days.map(d => DAYS[d]).join(', ');

// ---------- drawing ----------
function capsule(color, x, y, s = 1) {
  return `<g transform="translate(${x} ${y}) rotate(-32) scale(${s})">
    <rect x="-24" y="-6" width="52" height="24" rx="12" fill="#0b1650" opacity=".18"/>
    <rect x="-26" y="-11" width="52" height="22" rx="11" fill="#fff"/>
    <path d="M0 -11H-15A11 11 0 0 0 -15 11H0Z" fill="${color}"/>
    <path d="M0 -11H-15A11 11 0 0 0 -15 11H0Z" fill="#000" opacity="${color === '#ffffff' ? .06 : 0}"/>
    <rect x="-20" y="-7" width="36" height="4" rx="2" fill="#fff" opacity=".55"/>
    <rect x="-26" y="-11" width="52" height="22" rx="11" fill="none" stroke="#0b1650" stroke-opacity=".12"/>
  </g>`;
}
function packSVG(doses, now) {
  const n = Math.max(doses.length, 4), cols = n <= 4 ? n : n <= 6 ? 3 : 4, rows = Math.ceil(n / cols);
  const cw = 118, ch = 120, W = cols * cw + 48, H = rows * ch + 40;
  let slots = '';
  for (let i = 0; i < n; i++) {
    const d = doses[i], cx = 24 + cw * (i % cols) + cw / 2, cy = 20 + ch * Math.floor(i / cols) + 50;
    const st = d ? stateOf(d, now) : 'none';
    const ring = st === 'due' || st === 'snoozed' ? `<rect class="slot-due" x="${cx - 48}" y="${cy - 36}" width="96" height="72" rx="34" fill="none" stroke="#ffcc33" stroke-width="5"/>` : '';
    const miss = st === 'missed' ? `<rect x="${cx - 46}" y="${cy - 34}" width="92" height="68" rx="32" fill="none" stroke="#e5484d" stroke-width="3" stroke-dasharray="6 6"/>` : '';
    let inner;
    if (st === 'taken' || st === 'skipped') {
      inner = `<rect x="${cx - 40}" y="${cy - 28}" width="80" height="56" rx="26" fill="#7d88ad"/>
        <rect x="${cx - 40}" y="${cy - 28}" width="80" height="22" rx="11" fill="#5f6a92"/>
        <path d="M${cx - 34} ${cy + 22}l10 -14 8 10 9 -16 10 14 8 -9 9 15z" fill="#dfe4f3"/>`;
    } else {
      inner = `<rect x="${cx - 40}" y="${cy - 28}" width="80" height="56" rx="26" fill="url(#bub)"/>
        ${d ? capsule(d.med.color, cx, cy) : ''}
        <path d="M${cx - 30} ${cy - 18}q14 -10 34 -8" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".8"/>`;
    }
    const label = d ? `<text x="${cx}" y="${cy + 54}" text-anchor="middle" font-size="16" font-weight="800" fill="#2a3566" font-family="Figtree,system-ui,sans-serif">${esc(d.time)}</text>` : '';
    slots += `<rect x="${cx - 44}" y="${cy - 30}" width="88" height="64" rx="30" fill="#9aa5c8" opacity=".55"/>${inner}${ring}${miss}${label}`;
  }
  return `<svg viewBox="0 0 ${W + 16} ${H + 18}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="foil" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6fc"/><stop offset="1" stop-color="#c3cbe2"/></linearGradient>
      <radialGradient id="bub" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset="1" stop-color="#dfe5f7" stop-opacity=".9"/></radialGradient>
    </defs>
    <rect x="16" y="18" width="${W}" height="${H}" rx="26" fill="#0f1f8f" opacity=".45"/>
    <rect x="0" y="0" width="${W}" height="${H}" rx="26" fill="url(#foil)"/>
    <rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="23" fill="none" stroke="#fff" stroke-width="2" opacity=".9"/>
    ${slots}
  </svg>`;
}

// ---------- rendering ----------
function render() { renderHero(); renderDoses(); renderMeds(); renderWeek(); renderSetup(); }

function nextDose(now) {
  for (let i = 0; i < 8; i++) {
    const day = addDays(now, i);
    for (const d of dosesFor(day)) {
      const st = stateOf(d, now);
      if (st === 'due' || st === 'snoozed' || st === 'upcoming') return { d, st };
    }
  }
  return null;
}
function renderHero() {
  const now = new Date(), today = dosesFor(now);
  $('#today-date').textContent = fmtDate(now);
  $('#pack').innerHTML = packSVG(today, now);
  const lbl = $('#next-lbl'), title = $('#next-title'), when = $('#next-when');
  lbl.classList.remove('now');
  if (!S.meds.length) {
    lbl.textContent = 'Welcome';
    title.textContent = 'Never miss a dose';
    when.textContent = 'Add your medications and Pillbell rings when it is time.';
    return;
  }
  const nx = nextDose(now);
  if (!nx) { lbl.textContent = 'Next dose'; title.textContent = 'Nothing scheduled'; when.textContent = 'No doses in the coming week.'; return; }
  const { d, st } = nx, same = ymd(d.due) === ymd(now);
  title.textContent = d.med.name;
  const dose = d.med.dose ? `${d.med.dose} · ` : '';
  if (st === 'due') {
    lbl.textContent = 'Due now'; lbl.classList.add('now');
    when.textContent = `${dose}was due at ${d.time}`;
  } else if (st === 'snoozed') {
    lbl.textContent = 'Snoozed'; lbl.classList.add('now');
    when.textContent = `${dose}rings again in ${until(S.snooze[d.key] - now)}`;
  } else {
    lbl.textContent = same ? 'Next dose' : `Next dose · ${d.due.toLocaleDateString(undefined, { weekday: 'long' })}`;
    when.textContent = `${dose}at ${d.time} · in ${until(d.due - now)}`;
  }
}

function renderDoses() {
  const now = new Date(), list = dosesFor(now), el = $('#doses');
  if (!S.meds.length) {
    el.innerHTML = `<li class="empty"><h3>No medications yet</h3><p>Add each medication with the times you take it. Pillbell builds your day from that list.</p><button class="primary" data-act="add">Add your first medication</button></li>`;
    return;
  }
  if (!list.length) { el.innerHTML = `<li class="empty"><p>No doses scheduled today.</p></li>`; return; }
  el.innerHTML = list.map(d => {
    const st = stateOf(d, now), l = S.log[d.key];
    const k = esc(d.key);
    let s, acts;
    if (st === 'taken') { s = `Taken at ${hm(new Date(l.t))}`; acts = `<button class="link" data-act="undo" data-k="${k}">Undo</button>`; }
    else if (st === 'skipped') { s = 'Skipped'; acts = `<button class="link" data-act="undo" data-k="${k}">Undo</button>`; }
    else if (st === 'missed') { s = 'Missed'; acts = `<button class="primary small" data-act="taken" data-k="${k}">Taken</button>`; }
    else if (st === 'due' || st === 'snoozed') {
      s = st === 'snoozed' ? `Snoozed, rings in ${until(S.snooze[d.key] - now)}` : 'Due now';
      acts = `<button class="primary small" data-act="taken" data-k="${k}">Taken</button><button class="ghost small" data-act="skipped" data-k="${k}">Skip</button>`;
    } else { s = `In ${until(d.due - now)}`; acts = `<button class="ghost small" data-act="taken" data-k="${k}">Take early</button>`; }
    const cls = st === 'taken' || st === 'skipped' ? 'done' : st === 'due' || st === 'snoozed' ? 'due' : st;
    return `<li class="dose ${cls}">
      <span class="t">${esc(d.time)}</span>
      <svg viewBox="-28 -28 56 56" width="36" height="36" aria-hidden="true">${capsule(d.med.color, 0, 0, .9)}</svg>
      <div><div class="n">${esc(d.med.name)}</div><div class="d">${esc(d.med.dose)}${d.med.dose ? ' · ' : ''}<span class="s">${s}</span></div></div>
      <div class="acts">${acts}</div></li>`;
  }).join('');
}

function renderMeds() {
  const el = $('#meds');
  if (!S.meds.length) { el.innerHTML = `<p style="margin:0;color:var(--mute)">Your list is empty. Use Add medication to start.</p>`; return; }
  el.innerHTML = S.meds.map(m => `<article class="med">
      <div class="med-top"><svg viewBox="-28 -28 56 56" width="48" height="48" aria-hidden="true">${capsule(m.color, 0, 0, .95)}</svg>
        <div><h3>${esc(m.name)}</h3>${m.dose ? `<div class="d">${esc(m.dose)}</div>` : ''}</div></div>
      <div class="chips">${m.times.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>
      <div class="d" style="color:var(--mute);font-size:15px">${daysText(m.days)}</div>
      ${m.notes ? `<p class="notes">${esc(m.notes)}</p>` : ''}
      <div><button class="ghost small" data-act="edit" data-id="${esc(m.id)}">Edit</button></div>
    </article>`).join('');
}

function renderWeek() {
  const now = new Date(), rows = [];
  for (let i = 6; i >= 0; i--) {
    const day = addDays(now, -i);
    const ds = dosesFor(day).filter(d => d.due <= now || S.log[d.key]);
    const taken = ds.filter(d => S.log[d.key]?.s === 'taken').length;
    rows.push({ day, taken, total: ds.length });
  }
  $('#week').innerHTML = rows.map(r => {
    const pct = r.total ? Math.round(100 * r.taken / r.total) : 0;
    const name = ymd(r.day) === ymd(now) ? 'Today' : r.day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
    return `<div class="wk"><span>${esc(name)}</span><div class="bar ${r.total && pct === 100 ? 'full' : ''}"><i style="width:${pct}%"></i></div><b>${r.total ? `${r.taken}/${r.total}` : '–'}</b></div>`;
  }).join('');
}

let installEvt = null;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function renderSetup() {
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const b = [];
  if (!S.meds.length) b.push(`<button class="primary" data-act="add">Add medication</button>`);
  if (perm === 'default') b.push(`<button class="${S.meds.length ? 'primary' : 'ghost'}" data-act="notify">Allow notifications</button>`);
  if (installEvt) b.push(`<button class="ghost" data-act="install">Install app</button>`);
  if (S.meds.length) b.push(`<button class="ghost" data-act="test">Test the alarm</button>`);
  $('#setup').innerHTML = b.join('');
  let hint = '';
  if (isIOS && !standalone) hint = 'On iPhone, tap Share then Add to Home Screen. Notifications only work from the installed app.';
  else if (perm === 'denied') hint = 'Notifications are blocked for this site. The alarm still rings while Pillbell is open.';
  else if (S.meds.length && !audioReady()) hint = 'Tap anywhere once so Pillbell is allowed to play sound.';
  $('#hint').textContent = hint;
  const nb = $('#notif-btn');
  nb.hidden = perm !== 'default';
}

// ---------- actions ----------
function answer(key, s) {
  if (key !== 'test') S.log[key] = { s, t: Date.now() };
  delete S.snooze[key];
  ringing = ringing.filter(k => k !== key);
  closeNotif(key);
  if (!ringing.length) stopRing();
  else showRing();
  save(); render();
}
function undo(key) { delete S.log[key]; S.rung[key] = 1; save(); render(); }
function snoozeAll() {
  const until = Date.now() + S.settings.snooze * 60e3;
  for (const k of ringing) { if (k !== 'test') S.snooze[k] = until; closeNotif(k); }
  ringing = []; stopRing(); save(); render();
  toast(`Snoozed for ${S.settings.snooze} min`);
}
function skipAll() { for (const k of [...ringing]) answer(k, 'skipped'); }

// ---------- sound ----------
let ac = null, master = null;
const audioReady = () => ac && ac.state === 'running';
function unlock() {
  const A = window.AudioContext || window.webkitAudioContext;
  if (!A) return;
  if (!ac) ac = new A();
  if (ac.state !== 'running') ac.resume().then(renderSetup).catch(() => {});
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
const SOUNDS = {
  chime: { period: 2, play: t => { tone(t, 1046.5, 1.2, 'sine', .5); tone(t + .25, 784, 1.3, 'sine', .45); tone(t + .5, 1318.5, 1.5, 'sine', .4); } },
  beeper: { period: 1.2, play: t => { for (let i = 0; i < 3; i++) tone(t + i * .18, 1760, .1, 'square', .16); } },
  gentle: { period: 3, play: t => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(t + i * .22, f, 1.1, 'triangle', .45)) }
};
function startSound(seconds) {
  unlock();
  if (!ac) return;
  stopSound();
  master = ac.createGain();
  const t0 = ac.currentTime + .05;
  master.gain.setValueAtTime(.35, t0);
  master.gain.linearRampToValueAtTime(1, t0 + Math.min(30, seconds));
  master.connect(ac.destination);
  const s = SOUNDS[S.settings.sound] || SOUNDS.chime;
  for (let t = 0; t < seconds; t += s.period) s.play(t0 + t);
}
function stopSound() { if (master) { try { master.disconnect(); } catch (e) {} master = null; } }

// ---------- ringing ----------
let ringing = [], ringStart = 0, baseTitle = document.title, blink = null;
function ring(keys, seconds = RING_MS / 1000) {
  for (const k of keys) { if (k !== 'test') S.rung[k] = 1; delete S.snooze[k]; }
  ringing = [...new Set([...ringing, ...keys])];
  ringStart = Date.now();
  save();
  showRing();
  startSound(seconds);
  navigator.vibrate?.([400, 200, 400, 200, 800]);
  notify(keys);
  clearInterval(blink);
  blink = setInterval(() => { document.title = document.title === baseTitle ? 'Time for your medication' : baseTitle; }, 1000);
  render();
}
function showRing() {
  const items = ringing.map(info).filter(Boolean);
  $('#ring-title').textContent = items.length > 1 ? 'Time for your medications' : 'Time for your medication';
  $('#ring-list').innerHTML = items.map(d => `<li>
      <svg viewBox="-28 -28 56 56" width="44" height="44" aria-hidden="true">${capsule(d.med.color, 0, 0, .95)}</svg>
      <div class="grow"><div class="n">${esc(d.med.name)}</div><div class="d">${esc(d.med.dose)}${d.time ? ` · ${esc(d.time)}` : ''}</div></div>
      <button class="primary" data-act="taken" data-k="${esc(d.key)}">${d.key === 'test' ? 'Stop' : 'Taken'}</button></li>`).join('');
  $('#r-snooze').textContent = `Snooze ${S.settings.snooze} min`;
  const ov = $('#ring');
  if (ov.hidden) { ov.hidden = false; ov.querySelector('.primary')?.focus(); }
}
function stopRing() {
  stopSound();
  $('#ring').hidden = true;
  clearInterval(blink); document.title = baseTitle;
  navigator.vibrate?.(0);
}

// ---------- notifications ----------
async function notify(keys) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration();
  for (const k of keys) {
    const d = info(k); if (!d) continue;
    const title = `Time for ${d.med.name}`;
    const opts = {
      body: [d.med.dose, d.time].filter(Boolean).join(' · '), tag: k, renotify: true, requireInteraction: true,
      icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', vibrate: [400, 200, 400, 200, 800], data: { key: k },
      actions: [{ action: 'taken', title: 'Taken' }, { action: 'snooze', title: `Snooze ${S.settings.snooze} min` }]
    };
    try { if (reg) await reg.showNotification(title, opts); else new Notification(title, opts); } catch (e) { /* ignore */ }
  }
}
async function closeNotif(key) {
  const reg = await navigator.serviceWorker?.getRegistration();
  (await reg?.getNotifications({ tag: key }) || []).forEach(n => n.close());
}
async function askNotify() {
  if (!('Notification' in window)) { toast('This browser has no notifications'); return; }
  const p = await Notification.requestPermission();
  toast(p === 'granted' ? 'Notifications are on' : 'Notifications are off');
  render();
}

// ---------- clock ----------
function tick() {
  const now = new Date(), fire = [];
  for (const d of dosesFor(now)) {
    if (S.log[d.key] || ringing.includes(d.key)) continue;
    const sn = S.snooze[d.key];
    if (sn) { if (now >= sn) fire.push(d.key); }
    else if (!S.rung[d.key] && now >= d.due && now - d.due < WINDOW) fire.push(d.key);
  }
  if (fire.length) { ring(fire); return; }
  if (ringing.length && Date.now() - ringStart > RING_MS && !(ringing.length === 1 && ringing[0] === 'test')) {
    const until = Date.now() + S.settings.snooze * 60e3;
    for (const k of ringing) if (k !== 'test') S.snooze[k] = until;
    ringing = []; stopRing(); save();
  }
  renderHero(); renderDoses();
}
setInterval(tick, 10e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); renderWeek(); renderSetup(); } });

// ---------- editor ----------
const dlg = $('#dlg');
let editing = null;
function timeRow(v) {
  return `<div class="trow"><input type="time" required value="${esc(v)}" aria-label="Time"><button type="button" class="ghost small" data-act="deltime" aria-label="Remove time">Remove</button></div>`;
}
function openEditor(id) {
  const m = id ? medById(id) : null;
  editing = m ? m.id : null;
  $('#dlg-title').textContent = m ? 'Edit medication' : 'Add medication';
  $('#f-name').value = m?.name || '';
  $('#f-dose').value = m?.dose || '';
  $('#f-notes').value = m?.notes || '';
  $('#f-times').innerHTML = (m?.times || ['08:00']).map(timeRow).join('');
  const days = m?.days || [0, 1, 2, 3, 4, 5, 6];
  $('#f-days').innerHTML = [1, 2, 3, 4, 5, 6, 0].map(d => `<label><input type="checkbox" id="f-day-${d}" value="${d}" ${days.includes(d) ? 'checked' : ''}><span>${DAYS[d]}</span></label>`).join('');
  const col = m?.color || COLORS[S.meds.length % COLORS.length];
  $('#f-colors').innerHTML = COLORS.map((c, i) => `<label><input type="radio" name="color" id="f-color-${i}" value="${c}" ${c === col ? 'checked' : ''} aria-label="Colour ${i + 1}"><span style="background:${c}"></span></label>`).join('');
  $('#f-del').hidden = !m;
  dlg.showModal();
  if (!m) $('#f-name').focus();
}
$('#form').addEventListener('submit', e => {
  e.preventDefault();
  const times = [...new Set([...$('#f-times').querySelectorAll('input')].map(i => i.value).filter(Boolean))].sort();
  const days = [...$('#f-days').querySelectorAll('input:checked')].map(i => +i.value).sort();
  if (!times.length) { toast('Add at least one time'); return; }
  if (!days.length) { toast('Pick at least one day'); return; }
  const data = {
    name: $('#f-name').value.trim(), dose: $('#f-dose').value.trim(), notes: $('#f-notes').value.trim(),
    times, days, color: $('#f-colors').querySelector('input:checked')?.value || COLORS[0]
  };
  if (!data.name) return;
  if (editing) Object.assign(medById(editing), data);
  else {
    // doses already past today don't ring for a new medication
    const m = { id: uid(), created: Date.now(), ...data };
    S.meds.push(m);
    const now = new Date();
    for (const d of dosesFor(now)) if (d.med === m && d.due <= now) S.rung[d.key] = 1;
  }
  save(); dlg.close(); render();
  if ('Notification' in window && Notification.permission === 'default') toast('Allow notifications so Pillbell can reach you');
});
$('#f-addtime').onclick = () => {
  $('#f-times').insertAdjacentHTML('beforeend', timeRow('20:00'));
  $('#f-times').lastElementChild.querySelector('input').focus();
};
$('#f-cancel').onclick = () => dlg.close();
$('#f-del').onclick = () => {
  const m = medById(editing);
  if (!m || !confirm(`Delete ${m.name}?`)) return;
  S.meds = S.meds.filter(x => x.id !== editing);
  ringing = ringing.filter(k => !k.includes(`|${editing}|`)); if (!ringing.length) stopRing();
  save(); dlg.close(); render();
};

// ---------- files ----------
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function ics() {
  if (!S.meds.length) { toast('Add a medication first'); return; }
  const BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], d0 = ymd(new Date()).replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const clean = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pillbell//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Pillbell'];
  for (const m of S.meds) for (const t of m.times) {
    const rule = m.days.length === 7 ? 'FREQ=DAILY' : `FREQ=WEEKLY;BYDAY=${m.days.map(d => BY[d]).join(',')}`;
    L.push('BEGIN:VEVENT', `UID:${m.id}-${t.replace(':', '')}@pillbell`, `DTSTAMP:${stamp}`,
      `DTSTART:${d0}T${t.replace(':', '')}00`, 'DURATION:PT10M', `RRULE:${rule}`,
      `SUMMARY:${clean(`Take ${m.name}${m.dose ? ` (${m.dose})` : ''}`)}`,
      ...(m.notes ? [`DESCRIPTION:${clean(m.notes)}`] : []),
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${clean(`Take ${m.name}`)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  download('pillbell-schedule.ics', L.join('\r\n'), 'text/calendar');
}
function exportData() { download(`pillbell-backup-${ymd(new Date())}.json`, JSON.stringify({ app: 'pillbell', v: 1, ...S }, null, 2), 'application/json'); }
$('#import').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const s = JSON.parse(await f.text());
    if (!Array.isArray(s.meds)) throw 0;
    const ok = s.meds.every(m => m && typeof m.name === 'string' && Array.isArray(m.times) && m.times.every(t => /^\d\d:\d\d$/.test(t)) && Array.isArray(m.days));
    if (!ok) throw 0;
    if (!confirm('Replace everything on this device with this backup?')) return;
    S = { ...fresh(), meds: s.meds.map(m => ({ id: String(m.id || uid()), name: m.name, dose: String(m.dose || ''), notes: String(m.notes || ''), times: m.times, days: m.days.map(Number).filter(d => d >= 0 && d < 7), color: COLORS.includes(m.color) ? m.color : COLORS[0], created: Number(m.created) || 0 })), log: s.log && typeof s.log === 'object' ? s.log : {}, settings: { ...fresh().settings, ...(s.settings || {}) } };
    save(); render(); toast('Backup restored');
  } catch (err) { toast('That file is not a Pillbell backup'); }
});

// ---------- wiring ----------
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3200); }

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const { act, k, id } = b.dataset;
  if (act === 'add') openEditor();
  else if (act === 'edit') openEditor(id);
  else if (act === 'taken' || act === 'skipped') answer(k, act);
  else if (act === 'undo') undo(k);
  else if (act === 'notify') askNotify();
  else if (act === 'test') testAlarm();
  else if (act === 'install' && installEvt) { installEvt.prompt(); installEvt = null; renderSetup(); }
  else if (act === 'deltime') { if ($('#f-times').children.length > 1) b.parentElement.remove(); }
});
function testAlarm() { unlock(); ring(['test'], 8); }
$('#add').onclick = () => openEditor();
$('#test').onclick = testAlarm;
$('#notif-btn').onclick = askNotify;
$('#r-snooze').onclick = snoozeAll;
$('#r-skip').onclick = skipAll;
$('#ics').onclick = ics;
$('#export').onclick = exportData;
$('#import-btn').onclick = () => $('#import').click();
$('#wipe').onclick = () => {
  if (!confirm('Erase all medications and history from this device? This cannot be undone.')) return;
  S = fresh(); ringing = []; stopRing(); save(); render();
};
const sSound = $('#s-sound'), sSnooze = $('#s-snooze');
sSound.value = S.settings.sound; sSnooze.value = String(S.settings.snooze);
sSound.onchange = () => { S.settings.sound = sSound.value; save(); unlock(); if (!ringing.length) { startSound(4); setTimeout(() => { if (!ringing.length) stopSound(); }, 4000); } };
sSnooze.onchange = () => { S.settings.snooze = +sSnooze.value; save(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ringing.length) { e.preventDefault(); snoozeAll(); } });

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; renderSetup(); });
window.addEventListener('appinstalled', () => { installEvt = null; renderSetup(); toast('Pillbell is installed'); });

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', e => {
    const { type, key } = e.data || {};
    if (!key) return;
    if (type === 'taken') answer(key, 'taken');
    else if (type === 'snooze') { if (!ringing.includes(key)) ringing.push(key); snoozeAll(); }
  });
}
// actions from a notification tapped while the app was closed
const q = new URLSearchParams(location.search);
const validKey = k => /^\d{4}-\d\d-\d\d\|[a-z0-9]+\|\d\d:\d\d$/.test(k || '') && info(k);
if (validKey(q.get('taken'))) answer(q.get('taken'), 'taken');
if (validKey(q.get('snooze'))) { S.snooze[q.get('snooze')] = Date.now() + S.settings.snooze * 60e3; save(); }
if (q.size) history.replaceState(null, '', location.pathname);

render();
tick();
}
