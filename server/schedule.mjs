// Which devices need a push in a given minute.
//
// The server's own clock is UTC; "08:00" means 08:00 where the phone is. Each device stores its IANA
// time zone ("Europe/Paris"), and Intl.DateTimeFormat turns a moment into that zone's wall clock,
// daylight saving time included. So nothing here ever does "+1 h" by hand.
const fmts = new Map();   // one formatter per canonical zone name: a bounded set (~430), see canonTz
const fmt = tz => {
  if (!fmts.has(tz)) fmts.set(tz, new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }));
  return fmts.get(tz);
};
const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export const validTz = tz => { try { fmt(tz); return true; } catch { return false; } };

// The zone's canonical name ("europe/PARIS" -> "Europe/Paris"), or null. Requests are checked with this
// and only the canonical name is stored or cached: Intl accepts any letter case, so caching raw input
// would let anyone grow memory without limit with "eUrope/paris", "EUrope/paris"... Offsets like
// "+05:30" are refused: the app always sends an IANA name.
export function canonTz(tz) {
  if (typeof tz !== 'string' || tz.length > 64 || !/^[A-Za-z]/.test(tz)) return null;
  try { return new Intl.DateTimeFormat('en', { timeZone: tz }).resolvedOptions().timeZone; } catch { return null; }
}

// A moment as the wall clock of a time zone: { date: '2026-12-13', hm: '08:00', day: 0..6 (Sunday = 0) }
export function local(ms, tz) {
  const p = Object.fromEntries(fmt(tz).formatToParts(ms).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}`, day: WD[p.weekday] };
}

// Slots as the app sends them: [{ t: '08:00', days: [0..6], end?: 'YYYY-MM-DD' }]. Bad entries are dropped.
export function cleanSlots(slots) {
  if (!Array.isArray(slots)) return null;
  const out = [], seen = new Set();
  for (const s of slots.slice(0, 400)) {
    if (!s || typeof s.t !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.t)) continue;
    const days = [...new Set((Array.isArray(s.days) ? s.days : []).map(Number).filter(d => Number.isInteger(d) && d >= 0 && d < 7))].sort();
    if (!days.length) continue;
    const end = typeof s.end === 'string' && /^\d{4}-\d\d-\d\d$/.test(s.end) ? s.end : undefined;
    const k = `${s.t}|${days}|${end || ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(end ? { t: s.t, days, end } : { t: s.t, days });
  }
  return out;
}

// Can any slot still fire? (false = every slot has an end date in the past, in the device's zone)
export const hasFuture = (slots, tz, now = Date.now()) => { const today = local(now, tz).date; return slots.some(s => !s.end || s.end >= today); };

// Is any of this device's slots at this exact local minute?
export function slotDue(dev, minuteMs) {
  const l = local(minuteMs, dev.tz);
  return dev.slots.some(s => s.t === l.hm && s.days.includes(l.day) && (!s.end || l.date <= s.end));
}
