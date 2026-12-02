/**
 * Calendar-derived closing dates from the synced assistant + loan officer Outlook events.
 * Side table loan_calendar_closings (loans stays at 99 columns). Never writes
 * loan_notes / Loan Updates. Outlook is read-only (events already in D1).
 */
import { TEAM } from './team.js';
import { householdPeople } from './voucher_link.js';
import { upsertSmartAlerts } from './smart_alerts.js';

const NAME_SKIP = new Set([
  'closing', 'closings', 'close', 'closed', 'signing', 'signings', 'sign',
  'appointment', 'meeting', 'title', 'escrow', 'company', 'funding', 'loan',
  'mortgage', 'realty', 'realtor', 'group', 'team', 'llc', 'inc',
  'conference', 'call', 'zoom', 'teams', 'office', 'bank', 'credit', 'union',
  'notary', 'docs', 'documents', 'review', 'walkthrough', 'inspection',
  'appraisal', 'underwriting', 'processor', 'officer', 'assistant',
  'home', 'house', 'buyer', 'borrower',
  'client', 'update', 'zoom', 'virtual', 'in', 'person', 'am', 'pm',
]);
/** Words never treated as a client surname: generic calendar words plus the configured team's own names. */
function nameSkip(w) {
  if (NAME_SKIP.has(w)) return true;
  return [TEAM.lo, TEAM.loa, TEAM.processor].some((p) => w === p.first.toLowerCase() || (p.last && w === p.last.toLowerCase()))
    || w === TEAM.company.toLowerCase().split(/\s+/)[0];
}
const STREET_SKIP = new Set([
  'st', 'street', 'ave', 'avenue', 'rd', 'road', 'dr', 'drive', 'ln', 'lane',
  'blvd', 'boulevard', 'court', 'ct', 'cir', 'circle', 'way', 'pl', 'place',
  'hwy', 'highway', 'n', 's', 'e', 'w', 'north', 'south', 'east', 'west',
  'apt', 'unit', 'suite', 'ste', 'po', 'box',
]);
const CLOSED_STAGES = new Set(['LOAN_FUNDED', 'BROKER_CHECK_RECEIVED', 'COMMISSION_PAID']);
const WINDOW_BACK = 21;
const WINDOW_FWD = 45;
const HINT_DAYS = 30;

export function ymd(v) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || '').trim());
  return m ? m[1] : '';
}

export function formatMDY(v) {
  const d = ymd(v);
  return d ? d.slice(5, 7) + '-' + d.slice(8, 10) + '-' + d.slice(0, 4) : '';
}

export function dateCT(v) {
  if (v == null || v === '') return '';
  const s = String(v);
  const already = ymd(s);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = s instanceof Date ? s : new Date(s);
  if (Number.isNaN(d.getTime())) return already;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function todayCT(now = new Date()) {
  return dateCT(now);
}


/** All-day events are date-only (no TZ shift). Timed events use America/Chicago. */
export function eventClosingDate(row) {
  if (!row) return '';
  if (Number(row.is_all_day) === 1 || row.is_all_day === true) return ymd(row.start_at);
  return dateCT(row.start_at);
}

export function looksClosing(...parts) {
  const text = parts.filter(Boolean).map((p) => String(p)).join(' ');
  if (!text.trim()) return false;
  return /\b(closings?|close|signings?)\b/i.test(text);
}

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hayOf(...parts) {
  return (' ' + norm(parts.filter(Boolean).join(' ')) + ' ');
}

function peopleOf(loan) {
  const out = [];
  for (const p of householdPeople(loan.borrower_name) || []) {
    if (p && p.last && p.last.length >= 2 && !nameSkip(p.last)) out.push(p);
  }
  const cl = norm(loan.co_borrower_last_name);
  if (cl && cl.length >= 2 && !nameSkip(cl)) {
    const cf = norm(loan.co_borrower_first_name);
    out.push({ first: cf ? cf.split(' ').filter(Boolean) : [], last: cl });
  }
  return out;
}

function streetKey(addr) {
  const n = norm(addr);
  if (!n) return null;
  const m = n.match(/\b(\d{1,6})\s+([a-z0-9]+(?:\s+[a-z0-9]+){0,3})/);
  if (!m) return null;
  const words = m[2].split(' ').filter((w) => w.length >= 2 && !STREET_SKIP.has(w));
  if (!words.length) return null;
  return { num: m[1], words };
}

function addressInHay(key, hay) {
  if (!key || !hay.includes(' ' + key.num + ' ')) return false;
  return key.words.some((w) => w.length >= 3 && hay.includes(' ' + w + ' '));
}

function hasWord(hay, w) {
  return !!(w && hay.includes(' ' + w + ' '));
}

export function ariveClosingDate(loan) {
  if (!loan) return '';
  const fund = ymd(loan.estimated_funding_date);
  if (fund) return fund;
  if (String(loan.est_closing_source || '') !== 'manual') return ymd(loan.est_closing_date);
  return '';
}

export function voucherCountsAsClose(v) {
  if (!v) return false;
  const st = String(v.status || v.voucher_status || '').trim().toLowerCase();
  return st === 'closed' || st === 'funded' || st === 'paid' || st === 'commission paid';
}

export function mismatchHint(calendarDate, ariveDate) {
  const c = formatMDY(calendarDate);
  const a = formatMDY(ariveDate);
  if (!c || !a || ymd(calendarDate) === ymd(ariveDate)) return '';
  return 'Calendar shows closing ' + c + ' (Arive: ' + a + ')';
}

export function withinDays(date, today, n = HINT_DAYS) {
  const d = Date.parse(ymd(date) + 'T12:00:00Z');
  const t = Date.parse(ymd(today) + 'T12:00:00Z');
  if (!Number.isFinite(d) || !Number.isFinite(t)) return false;
  return Math.abs(d - t) <= n * 86400000;
}

export function showMismatchHint(calendarDate, ariveDate, today) {
  if (!mismatchHint(calendarDate, ariveDate)) return false;
  const t = ymd(today) || todayCT();
  return withinDays(calendarDate, t, HINT_DAYS) || withinDays(ariveDate, t, HINT_DAYS);
}

/**
 * manual > closed funding voucher > calendar > Arive.
 * A stored manual value is never written over. Official resolved date is always
 * manual > closed voucher > calendar > Arive. If the manual edit is older than
 * a differing newer calendar event, keep the manual date and set manual_stale
 * so the drawer / Today can show a mismatch hint.
 */
export function resolveClosing(input = {}) {
  const manual = ymd(input.manualDate);
  const voucher = ymd(input.voucherDate);
  const calendar = ymd(input.calendarDate);
  const arive = ymd(input.ariveDate);
  const manualSetAt = input.manualSetAt ? String(input.manualSetAt) : '';
  const calendarAt = input.calendarAt ? String(input.calendarAt) : '';

  const manualStaleVsCal = !!(manual && calendar && manual !== calendar && (!manualSetAt || (calendarAt && calendarAt > manualSetAt)));
  if (manual) return { date: manual, source: 'manual', manual_stale: manualStaleVsCal };
  if (voucher) return { date: voucher, source: 'voucher', manual_stale: false };
  if (calendar) return { date: calendar, source: 'calendar', manual_stale: false };
  if (arive) return { date: arive, source: 'arive', manual_stale: false };
  return { date: '', source: null, manual_stale: false };
}

export function closeStatus(date, today) {
  const d = ymd(date);
  const t = ymd(today) || todayCT();
  if (!d) return '';
  if (d === t) return 'today';
  if (d < t) return 'past';
  return 'upcoming';
}


function nearEvent(loan, eventDate) {
  const close = ymd(loan && loan.est_closing_date) || ymd(loan && loan.estimated_funding_date) || '';
  return !!(close && eventDate && withinDays(close, eventDate, 45));
}

/** When two files share a name, prefer the one actually closing near the event. */
function pickNearEvent(cands, eventDate) {
  if (!cands || !cands.length) return null;
  const near = cands.filter((c) => nearEvent(c.loan, eventDate));
  if (near.length === 1) return near[0];
  return null;
}

function isFarClosed(loan, eventDate) {
  const stage = String(loan.stage || '').toUpperCase();
  const tab = String(loan.board_tab || '').toLowerCase();
  const closed = CLOSED_STAGES.has(stage) || tab === 'closed';
  if (!closed) return false;
  const close = ymd(loan.est_closing_date) || ymd(loan.estimated_funding_date) || '';
  if (!close || !eventDate) return false;
  return !withinDays(close, eventDate, 45);
}

/**
 * Match a closing event's subject/location/body to a loan by last name,
 * co-borrower, or address. Last-name-only matches must be unique.
 */
export function matchClosingText(text, loans, eventDate) {
  const hay = hayOf(text);
  if (hay === '  ') return null;
  const strong = [];
  const weak = [];
  for (const loan of loans || []) {
    if (!loan || loan.id == null) continue;
    const people = peopleOf(loan);
    const street = streetKey(loan.property_address);
    const addrHit = addressInHay(street, hay);
    let lastHit = false;
    let firstHit = false;
    let via = '';
    for (const p of people) {
      if (!hasWord(hay, p.last)) continue;
      lastHit = true;
      if ((p.first || []).some((f) => f.length >= 2 && hasWord(hay, f))) firstHit = true;
    }
    if (addrHit && lastHit) via = 'address+name';
    else if (addrHit) via = 'address';
    else if (firstHit) via = 'name';
    else if (lastHit) via = 'last_name';
    else continue;
    const rec = { loan, via, id: String(loan.id), name: loan.borrower_name || '' };
    if (via === 'last_name') weak.push(rec);
    else strong.push(rec);
  }
  if (strong.length === 1) return strong[0];
  if (strong.length > 1) return pickNearEvent(strong, eventDate);
  const usable = weak.filter((w) => !isFarClosed(w.loan, eventDate));
  if (usable.length === 1) return usable[0];
  const nearWeak = pickNearEvent(usable, eventDate);
  if (nearWeak && usable.filter((w) => nearEvent(w.loan, eventDate)).length === 1) return nearWeak;
  if (usable.length > 1) {
    const byLast = new Map();
    for (const w of usable) {
      const lasts = peopleOf(w.loan).map((p) => p.last);
      for (const last of lasts) {
        if (!hasWord(hay, last)) continue;
        if (!byLast.has(last)) byLast.set(last, []);
        byLast.get(last).push(w);
      }
    }
    const unique = [];
    for (const arr of byLast.values()) {
      const ids = [...new Set(arr.map((x) => x.id))];
      if (ids.length === 1) unique.push(arr[0]);
    }
    const uniqIds = [...new Set(unique.map((x) => x.id))];
    if (uniqIds.length === 1) return unique[0];
  }
  return null;
}

function pickLoanDate(cands, today) {
  if (!cands.length) return null;
  const byDate = new Map();
  for (const c of cands) {
    const d = c.date;
    if (!d) continue;
    if (!byDate.has(d)) byDate.set(d, []);
    byDate.get(d).push(c);
  }
  let best = null;
  let bestScore = -1;
  for (const [date, arr] of byDate) {
    const mailboxes = new Set(arr.map((c) => c.mailbox).filter(Boolean));
    let score = arr.length * 10 + mailboxes.size * 5;
    if (date >= today) score += 3;
    if (date === today) score += 8;
    if (score > bestScore) {
      bestScore = score;
      best = arr.slice().sort((a, b) => String(b.start_at || '').localeCompare(String(a.start_at || '')))[0];
    }
  }
  return best;
}

async function loadClosingLoans(db) {
  const r = await db.prepare(
    `SELECT id, borrower_name, co_borrower_first_name, co_borrower_last_name,
            property_address, est_closing_date, est_closing_source, estimated_funding_date,
            stage, board_tab
     FROM loans WHERE deleted_at IS NULL`
  ).all();
  return r.results || [];
}

async function loadManualSetAt(db, ids) {
  const map = new Map();
  if (!ids.length) return map;
  for (let i = 0; i < ids.length; i += 80) {
    const part = ids.slice(i, i + 80);
    const rows = (await db.prepare(
      `SELECT loan_id, MAX(created_at) AS at
       FROM loan_notes
       WHERE kind = 'edit' AND body LIKE 'Est. closing date set to %'
         AND loan_id IN (${part.map(() => '?').join(',')})
       GROUP BY loan_id`
    ).bind(...part).all()).results || [];
    for (const r of rows) map.set(Number(r.loan_id), r.at);
  }
  return map;
}

function applyResolved(loan, cal, manualSetAt, voucherDate) {
  const calendarDate = cal && cal.closing_date ? ymd(cal.closing_date) : '';
  const resolved = resolveClosing({
    manualDate: loan.est_closing_source === 'manual' ? loan.est_closing_date : null,
    manualSetAt: manualSetAt || '',
    voucherDate: voucherDate || '',
    calendarDate,
    calendarAt: (cal && (cal.event_start_at || cal.derived_at)) || '',
    ariveDate: ariveClosingDate(loan),
  });
  const arive = ariveClosingDate(loan);
  const today = todayCT();
  const hint = showMismatchHint(calendarDate, arive, today)
    ? mismatchHint(calendarDate, arive)
    : (resolved.manual_stale && calendarDate && ymd(loan.est_closing_date) !== calendarDate
      ? (arive && arive !== calendarDate ? mismatchHint(calendarDate, arive) : ('Calendar shows closing ' + formatMDY(calendarDate) + (loan.est_closing_date ? ' (manual: ' + formatMDY(loan.est_closing_date) + ')' : '')))
      : '');
  loan.calendar_closing_date = calendarDate || null;
  loan.calendar_closing_event_id = cal && cal.event_id != null ? cal.event_id : null;
  loan.calendar_matched_via = cal && cal.matched_via ? cal.matched_via : null;
  loan.calendar_event_start_at = cal && (cal.event_start_at || cal.start_at) ? (cal.event_start_at || cal.start_at) : null;
  loan.calendar_derived_at = cal && cal.derived_at ? cal.derived_at : null;
  loan.manual_closing_set_at = manualSetAt || null;
  loan.arive_closing_date = arive || null;
  loan.resolved_closing_date = resolved.date || null;
  loan.resolved_closing_source = resolved.source || null;
  loan.closing_mismatch_hint = hint || null;
  loan.manual_closing_stale = !!resolved.manual_stale;
  return loan;
}

/** Attach derived calendar / resolved closing fields onto loan objects. */
export async function attachCalendarClosings(db, loans, { voucherByLoan } = {}) {
  const list = Array.isArray(loans) ? loans : (loans ? [loans] : []);
  if (!list.length) return loans;
  const ids = list.map((L) => Number(L.id)).filter((n) => n > 0);
  const map = new Map();
  if (ids.length) {
    for (let i = 0; i < ids.length; i += 80) {
      const part = ids.slice(i, i + 80);
      const rows = (await db.prepare(
        `SELECT loan_id, closing_date, event_id, outlook_id, mailbox, event_start_at, matched_via, derived_at
         FROM loan_calendar_closings WHERE loan_id IN (${part.map(() => '?').join(',')})`
      ).bind(...part).all()).results || [];
      for (const r of rows) map.set(Number(r.loan_id), r);
    }
  }
  const manual = await loadManualSetAt(db, ids);
  for (const L of list) {
    const id = Number(L.id);
    const v = voucherByLoan && voucherByLoan.get(id);
    const vDate = voucherCountsAsClose(v) ? ymd(v.closing_date || v.voucher_closing_date) : '';
    applyResolved(L, map.get(id) || null, manual.get(id) || '', vDate);
  }
  return loans;
}

/**
 * Scan a tight window of synced calendar events, match closing-titled ones to
 * loans, upsert loan_calendar_closings, optionally stamp calendar_events match,
 * and upsert Today mismatch alerts. Cheap: keyword-prefiltered SQL + in-memory match.
 */
export async function deriveCalendarClosings(env) {
  if (!env || !env.DB) return { derived: 0, alerts: null };
  const db = env.DB;
  const today = todayCT();
  const start = addYmd(today, -WINDOW_BACK) + 'T00:00:00Z';
  const end = addYmd(today, WINDOW_FWD) + 'T23:59:59Z';
  const evRows = (await db.prepare(
    `SELECT id, outlook_id, mailbox, subject, location, start_at, end_at, is_all_day,
            match_type, match_id, match_name, attendees_preview, attendee_emails, synced_at
     FROM calendar_events
     WHERE start_at >= ? AND start_at <= ?
       AND (
         lower(COALESCE(subject,'') || ' ' || COALESCE(location,'')) LIKE '%clos%'
         OR lower(COALESCE(subject,'') || ' ' || COALESCE(location,'')) LIKE '%sign%'
       )`
  ).bind(start, end).all()).results || [];

  const events = evRows.filter((e) => looksClosing(e.subject, e.location));
  const loans = await loadClosingLoans(db);
  const loansById = new Map(loans.map((L) => [String(L.id), L]));
  const byLoan = new Map();
  const matchUpdates = [];

  for (const ev of events) {
    const date = eventClosingDate(ev);
    if (!date) continue;
    const hay = [ev.subject, ev.location].filter(Boolean).join(' ');
    let rec = matchClosingText(hay, loans, date);
    if (!rec && ev.match_type === 'loan' && ev.match_id && loansById.has(String(ev.match_id))) {
      rec = { loan: loansById.get(String(ev.match_id)), via: 'attendee', id: String(ev.match_id), name: ev.match_name || '' };
    }
    if (!rec) continue;
    const cand = {
      loan_id: Number(rec.id),
      date,
      event_id: ev.id,
      outlook_id: ev.outlook_id,
      mailbox: ev.mailbox,
      start_at: ev.start_at,
      matched_via: rec.via,
      name: rec.name,
    };
    if (!byLoan.has(cand.loan_id)) byLoan.set(cand.loan_id, []);
    byLoan.get(cand.loan_id).push(cand);
    if (ev.match_type !== 'loan' || String(ev.match_id) !== String(rec.id)) {
      matchUpdates.push({ id: ev.id, match_type: 'loan', match_id: String(rec.id), match_name: rec.name || ev.match_name || '' });
    }
  }

  const chosen = [];
  for (const [loanId, cands] of byLoan) {
    const pick = pickLoanDate(cands, today);
    if (!pick) continue;
    chosen.push({
      loan_id: loanId,
      closing_date: pick.date,
      event_id: pick.event_id,
      outlook_id: pick.outlook_id || null,
      mailbox: pick.mailbox || null,
      event_start_at: pick.start_at || null,
      matched_via: pick.matched_via || null,
    });
  }

  const keepIds = chosen.map((c) => c.loan_id);
  const existing = (await db.prepare(`SELECT loan_id FROM loan_calendar_closings`).all()).results || [];
  const stmts = [];
  const upsert = db.prepare(
    `INSERT INTO loan_calendar_closings (
       loan_id, closing_date, event_id, outlook_id, mailbox, event_start_at, matched_via, derived_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
     ON CONFLICT(loan_id) DO UPDATE SET
       closing_date=excluded.closing_date, event_id=excluded.event_id, outlook_id=excluded.outlook_id,
       mailbox=excluded.mailbox, event_start_at=excluded.event_start_at, matched_via=excluded.matched_via,
       derived_at=datetime('now'), updated_at=datetime('now')`
  );
  for (const c of chosen) {
    stmts.push(upsert.bind(c.loan_id, c.closing_date, c.event_id, c.outlook_id, c.mailbox, c.event_start_at, c.matched_via));
  }
  const drop = existing.filter((r) => !keepIds.includes(Number(r.loan_id)));
  for (const r of drop) {
    stmts.push(db.prepare(`DELETE FROM loan_calendar_closings WHERE loan_id = ?`).bind(Number(r.loan_id)));
  }
  const stamp = db.prepare(`UPDATE calendar_events SET match_type = ?, match_id = ?, match_name = ? WHERE id = ?`);
  for (const u of matchUpdates) {
    stmts.push(stamp.bind(u.match_type, u.match_id, u.match_name, u.id));
  }
  for (let i = 0; i < stmts.length; i += 40) {
    await db.batch(stmts.slice(i, i + 40));
  }

  const alerts = [];
  const loanMap = new Map(loans.map((L) => [Number(L.id), L]));
  const manual = await loadManualSetAt(db, keepIds);
  for (const c of chosen) {
    const loan = loanMap.get(c.loan_id);
    if (!loan) continue;
    applyResolved(loan, c, manual.get(c.loan_id) || '', '');
    if (!loan.closing_mismatch_hint) continue;
    alerts.push({
      auto_key: 'sa:calclose:' + c.loan_id,
      category: 'calendar_closing',
      text: loan.closing_mismatch_hint,
      due_date: today,
      owner: 'assistant',
      loan_id: c.loan_id,
      client_name: loan.borrower_name || null,
    });
  }
  let alertResult = null;
  try {
    alertResult = await upsertSmartAlerts(db, alerts, { refresh: true, prune: ['sa:calclose:'] });
  } catch (e) {
    alertResult = { error: e && e.message };
  }
  return {
    events_scanned: evRows.length,
    closing_events: events.length,
    derived: chosen.length,
    unmatched_closing: events.length - [...byLoan.values()].reduce((n, a) => n + a.length, 0),
    dropped: drop.length,
    match_stamped: matchUpdates.length,
    alerts: alertResult,
  };
}

function addYmd(date, days) {
  const d = ymd(date);
  const t = new Date(d + 'T12:00:00Z');
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}
