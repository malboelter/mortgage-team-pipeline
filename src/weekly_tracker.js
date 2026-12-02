/**
 * Shared team Weekly Tracker. Entries are rows (day, category, optional
 * referral partner, note). Counts are derived. Applications / pre-approvals
 * are auto-counted from pipeline loans. Calendar and done-todo items are
 * one-click suggestions, never auto-added. Calendar suggestions come only
 * from the loan officer's mailbox; the assistant's calendar and closing/signing/CTC/funding
 * events are excluded (closing-date derivation is unchanged and still uses
 * both calendars). Phone calls stay manual.
 * Nothing is written to loans or Loan Updates.
 */
import { partnerNorm } from './partner_contacts.js';
import { addPartnerActivity, deletePartnerActivity, todayCT } from './partner_activity.js';
import { NOT_DELETED, effectiveTabCase } from './db.js';
import { loadPartnerAliases, canonPartner } from './partner_aliases.js';
import { buildMatchIndex } from './outlook.js';

export const PHONE_TYPES = ['leads', 'referral_partners', 'past_clients', 'current_clients', 'vips', 'whales'];
export const PHONE_TYPE_LABEL = {
  leads: 'Leads',
  referral_partners: 'Referral Partners',
  past_clients: 'Past Clients',
  current_clients: 'Current Clients',
  vips: 'VIPs',
  whales: 'Whales',
};

export const EMAIL_TYPES = ['leads', 'referral_partners', 'past_clients', 'current_clients'];

export const THEME_DAYS = {
  mon: 'Called 10 Of Top 40 VIPs',
  tue: 'Called Status Updates',
  wed: 'Called Hot & Old Leads',
  thu: 'Called Past Clients',
  fri: 'Called 10 New Whales',
};

export const CATEGORY_LABEL = {
  face_to_face: 'Face To Face',
  break_bread: 'Break Bread',
  phone_call: 'Great Phone Calls',
  email: 'Great Emails',
  asked_business: 'Must Ask For Business Or 1 Referral',
  event: 'Events',
  video: 'Videos',
  theme_day: 'Theme Day Calls',
  thank_you_card: 'Thank You Cards',
  warm_lead: 'Warm Non-Internet Leads',
  application: 'Applications',
  preapproval: 'Pre-Approvals',
};

/** Manual categories that support +/- entry rows. */
export const MANUAL_CATEGORIES = [
  'face_to_face', 'break_bread', 'phone_call', 'email', 'event', 'video',
  'thank_you_card', 'warm_lead',
];

export const DEFAULT_GOALS = {
  face_to_face: { min: 10, max: null },
  break_bread: { min: 4, max: null },
  phone_calls: { min: 75, max: null },
  emails: { min: 0, max: null }, // no default goal: set one under Goals if you want it in the Greatness Score
  events: { min: 2, max: null },
  videos: { min: 3, max: null },
  thank_you_cards: { min: 20, max: null },
  warm_leads: { min: 5, max: 10 },
  applications: { min: 0, max: null },
  preapprovals: { min: 0, max: null },
};

const MEAL_RE = /\b(lunch|lunches|coffee|dinner|breakfast|brunch)\b/i;
const THANK_YOU_CARD_RE = /thank\s*you\s*card/i;
const CLOSING_SUGGEST_RE = /\b(closings?|closed?|signings?|ctc|funding)\b/i;
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'weekend'];

export function ymd(v) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || '').trim());
  return m ? m[1] : '';
}

export function dateCT(v) {
  if (v == null || v === '') return '';
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = s instanceof Date ? s : new Date(s);
  if (Number.isNaN(d.getTime())) return ymd(s);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

export function formatMDY(v) {
  const d = ymd(v);
  return d ? d.slice(5, 7) + '-' + d.slice(8, 10) + '-' + d.slice(0, 4) : '';
}

/** Monday (YYYY-MM-DD) of the CT week containing `day`. */
export function weekStartMonday(day) {
  const d = ymd(day) || todayCT();
  const [y, m, dd] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, dd, 12));
  const dow = dt.getUTCDay(); // 0=Sun
  const back = dow === 0 ? 6 : dow - 1;
  dt.setUTCDate(dt.getUTCDate() - back);
  return dt.toISOString().slice(0, 10);
}

export function addDays(day, n) {
  const d = ymd(day);
  const [y, m, dd] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, dd, 12));
  dt.setUTCDate(dt.getUTCDate() + Number(n));
  return dt.toISOString().slice(0, 10);
}

/** Mon..Sun dates for a week starting on Monday. */
export function weekDates(start) {
  const mon = weekStartMonday(start);
  const out = [];
  for (let i = 0; i < 7; i++) out.push(addDays(mon, i));
  return out;
}

export function dayKey(day, weekMon) {
  const dates = weekDates(weekMon || day);
  const i = dates.indexOf(ymd(day));
  if (i < 0) return '';
  if (i >= 5) return 'weekend';
  return DAY_KEYS[i];
}

export function looksBreakBread(subject, location) {
  return MEAL_RE.test([subject, location].filter(Boolean).join(' '));
}

/** Closing/signing/CTC/funding titles are not Weekly Tracker suggestions.
 *  Closing-date derivation (looksClosing + loan_calendar_closings) is unchanged.
 */
export function looksSuggestionClosing(...parts) {
  const text = parts.filter(Boolean).map((p) => String(p)).join(' ');
  if (!text.trim()) return false;
  return CLOSING_SUGGEST_RE.test(text);
}

export function calendarMailboxOk(mailbox) {
  return String(mailbox || '').trim().toLowerCase() === 'officer';
}

export function parseSuggestionKey(key) {
  const m = /^(cal|todo):(.+)$/i.exec(String(key || '').trim());
  if (!m || !String(m[2]).trim()) return null;
  const kind = m[1].toLowerCase();
  const source_id = String(m[2]).trim();
  return {
    source: kind === 'cal' ? 'calendar' : 'todo',
    source_id,
    suggestion_key: kind + ':' + source_id,
  };
}

export function denialKey(sourceId, category) {
  return String(sourceId || '') + '::' + String(category || '');
}

export function isSuggestionDenied(denied, key, category) {
  if (!denied || !denied.has) return false;
  const parsed = parseSuggestionKey(key);
  if (!parsed || !category) return false;
  return denied.has(denialKey(parsed.source_id, category)) || denied.has(denialKey(parsed.suggestion_key, category));
}


function isStub(L) {
  const aid = String((L && L.arive_loan_id) || '');
  return aid.startsWith('voucher:') || aid.startsWith('import:');
}

function isPreapproval(L) {
  if (!L) return false;
  if (String(L.board_tab || '').toLowerCase() === 'preapprovals') return true;
  if (String(L.effective_tab || '').toLowerCase() === 'preapprovals') return true;
  return String(L.stage || '').toUpperCase() === 'PREAPPROVED';
}

function loanEventDate(L) {
  return dateCT(L.created_at) || dateCT(L.ingested_at) || dateCT(L.stage_date) || '';
}

export function tallyEntries(entries, weekMon) {
  const dates = weekDates(weekMon);
  const emptyDay = () => ({ mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, weekend: 0, total: 0 });
  const counts = {
    face_to_face: emptyDay(),
    break_bread: emptyDay(),
    phone_call: emptyDay(),
    email: emptyDay(),
    asked_business: emptyDay(),
    event: emptyDay(),
    video: emptyDay(),
    thank_you_card: emptyDay(),
    warm_lead: emptyDay(),
    phone_types: {},
    email_types: {},
    theme_day: { mon: null, tue: null, wed: null, thu: null, fri: null, weekend: null },
  };
  for (const t of PHONE_TYPES) counts.phone_types[t] = emptyDay();
  for (const t of EMAIL_TYPES) counts.email_types[t] = emptyDay();
  for (const e of entries || []) {
    const k = dayKey(e.day, weekMon);
    if (!k) continue;
    if (e.category === 'theme_day') {
      if (k !== 'weekend') counts.theme_day[k] = Number(e.theme_yes) === 1;
      continue;
    }
    if (e.category === 'phone_call') {
      counts.phone_call[k] += 1;
      counts.phone_call.total += 1;
      const pt = PHONE_TYPES.includes(e.phone_type) ? e.phone_type : null;
      if (pt) {
        counts.phone_types[pt][k] += 1;
        counts.phone_types[pt].total += 1;
      }
      if (Number(e.asked) === 1) {
        counts.asked_business[k] += 1;
        counts.asked_business.total += 1;
      }
      continue;
    }
    if (e.category === 'email') {
      counts.email[k] += 1;
      counts.email.total += 1;
      if (EMAIL_TYPES.includes(e.phone_type)) {
        counts.email_types[e.phone_type][k] += 1;
        counts.email_types[e.phone_type].total += 1;
      }
      continue;
    }
    const bucket = counts[e.category];
    if (!bucket || bucket.total == null) continue;
    bucket[k] += 1;
    bucket.total += 1;
  }
  return { dates, counts, week_start: dates[0], week_end: dates[6] };
}

export function mergeGoals(rows) {
  const out = {};
  for (const [k, def] of Object.entries(DEFAULT_GOALS)) {
    out[k] = { metric: k, goal_min: def.min, goal_max: def.max };
  }
  for (const r of rows || []) {
    if (!out[r.metric]) continue;
    const min = Number(r.goal_min);
    const max = r.goal_max == null || r.goal_max === '' ? null : Number(r.goal_max);
    if (Number.isFinite(min) && min >= 0) out[r.metric].goal_min = min;
    out[r.metric].goal_max = Number.isFinite(max) && max >= 0 ? max : null;
  }
  return out;
}

export async function loadGoals(db) {
  try {
    const rows = (await db.prepare(`SELECT metric, goal_min, goal_max FROM weekly_tracker_goals`).all()).results || [];
    return mergeGoals(rows);
  } catch (_) {
    return mergeGoals([]);
  }
}

export async function loadEntries(db, start, end) {
  try {
    return (await db.prepare(
      `SELECT id, day, category, phone_type, asked, theme_yes, note, partner_name, source, suggestion_key, created_at, created_by
       FROM weekly_tracker_entries
       WHERE day >= ? AND day <= ?
       ORDER BY day, id`
    ).bind(start, end).all()).results || [];
  } catch (_) {
    return [];
  }
}

function publicLoan(L) {
  return {
    id: L.id,
    borrower_name: L.borrower_name || '',
    referral_name: L.referral_name || '',
    stage: L.stage || '',
    day: loanEventDate(L),
  };
}

export function classifyPipelineLoan(L) {
  if (!L || isStub(L)) return null;
  const day = loanEventDate(L);
  if (!day) return null;
  return isPreapproval(L) ? { kind: 'preapproval', day, loan: L } : { kind: 'application', day, loan: L };
}

async function loadPipelineAuto(db, start, end) {
  const padStart = addDays(start, -1);
  const padEnd = addDays(end, 1);
  let rows = [];
  try {
    rows = (await db.prepare(
      `SELECT id, borrower_name, referral_name, stage, board_tab, created_at, ingested_at, stage_date, arive_loan_id,
              ${effectiveTabCase()} AS effective_tab
       FROM loans
       WHERE team_match = 1 AND ${NOT_DELETED}
         AND datetime(COALESCE(created_at, ingested_at, stage_date)) >= ?
         AND datetime(COALESCE(created_at, ingested_at, stage_date)) <= ?`
    ).bind(padStart + 'T00:00:00', padEnd + 'T23:59:59').all()).results || [];
  } catch (_) {
    rows = [];
  }
  const applications = { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, weekend: 0, total: 0, items: [] };
  const preapprovals = { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, weekend: 0, total: 0, items: [] };
  for (const L of rows) {
    const hit = classifyPipelineLoan(L);
    if (!hit) continue;
    if (hit.day < start || hit.day > end) continue;
    const k = dayKey(hit.day, start);
    if (!k) continue;
    const bucket = hit.kind === 'preapproval' ? preapprovals : applications;
    bucket[k] += 1;
    bucket.total += 1;
    bucket.items.push(publicLoan(L));
  }
  return { applications, preapprovals };
}

async function loadAcceptedKeys(db) {
  try {
    const rows = (await db.prepare(
      `SELECT suggestion_key FROM weekly_tracker_entries WHERE suggestion_key IS NOT NULL`
    ).all()).results || [];
    return new Set(rows.map((r) => r.suggestion_key).filter(Boolean));
  } catch (_) {
    return new Set();
  }
}

export function suggestionFromEvent(ev, referralByLoan, excludedIds) {
  if (!ev) return null;
  if (!calendarMailboxOk(ev.mailbox)) return null;
  if (looksSuggestionClosing(ev.subject, ev.location)) return null;
  if (excludedIds && (excludedIds.has(Number(ev.id)) || (ev.outlook_id && excludedIds.has(String(ev.outlook_id))))) return null;
  const day = Number(ev.is_all_day) === 1 || ev.is_all_day === true ? ymd(ev.start_at) : dateCT(ev.start_at);
  if (!day) return null;
  const meal = looksBreakBread(ev.subject, ev.location);
  const matched = ev.match_type === 'partner' || ev.match_type === 'client' || ev.match_type === 'loan';
  if (!meal && !matched) return null;
  const category = meal ? 'break_bread' : 'face_to_face';
  let partner_name = '';
  if (ev.match_type === 'partner' && ev.match_name) partner_name = ev.match_name;
  else if (ev.match_type === 'loan' && ev.match_id && referralByLoan) {
    partner_name = referralByLoan.get(String(ev.match_id)) || '';
  }
  return {
    key: 'cal:' + ev.id,
    category,
    day,
    label: ev.subject || (category === 'break_bread' ? 'Meal' : 'Meeting'),
    partner_name: partner_name || '',
    match_type: ev.match_type || null,
    match_name: ev.match_name || null,
    mailbox: ev.mailbox || null,
    start_at: ev.start_at || null,
    source: 'calendar',
  };
}

async function loadDeniedPairs(db) {
  try {
    const rows = (await db.prepare(
      `SELECT source_id, category, suggestion_key FROM weekly_tracker_denied`
    ).all()).results || [];
    const denied = new Set();
    for (const r of rows) {
      if (r.source_id && r.category) denied.add(denialKey(r.source_id, r.category));
      if (r.suggestion_key && r.category) denied.add(denialKey(r.suggestion_key, r.category));
    }
    return denied;
  } catch (_) {
    return new Set();
  }
}

async function loadSuggestions(db, start, end, accepted, denied) {
  const padStart = addDays(start, -1) + 'T00:00:00Z';
  const padEnd = addDays(end, 1) + 'T23:59:59Z';
  let events = [];
  try {
    events = (await db.prepare(
      `SELECT id, mailbox, subject, location, start_at, is_all_day, match_type, match_id, match_name, outlook_id
       FROM calendar_events
       WHERE start_at >= ? AND start_at <= ?
         AND lower(mailbox) = 'officer'`
    ).bind(padStart, padEnd).all()).results || [];
  } catch (_) { events = []; }

  const excludedIds = new Set();
  try {
    const closes = (await db.prepare(
      `SELECT event_id, outlook_id FROM loan_calendar_closings
       WHERE event_id IS NOT NULL OR (outlook_id IS NOT NULL AND outlook_id != '')`
    ).all()).results || [];
    for (const r of closes) {
      if (r.event_id != null && r.event_id !== '') excludedIds.add(Number(r.event_id));
      if (r.outlook_id) excludedIds.add(String(r.outlook_id));
    }
  } catch (_) { /* table may be empty; derivation path is unchanged */ }

  const loanIds = [...new Set(events.filter((e) => e.match_type === 'loan' && e.match_id).map((e) => Number(e.match_id)).filter((n) => n > 0))];
  const referralByLoan = new Map();
  if (loanIds.length) {
    try {
      const rows = (await db.prepare(
        `SELECT id, referral_name FROM loans WHERE id IN (${loanIds.map(() => '?').join(',')})`
      ).bind(...loanIds).all()).results || [];
      for (const r of rows) if (r.referral_name) referralByLoan.set(String(r.id), r.referral_name);
    } catch (_) { /* ignore */ }
  }

  const out = [];
  const seen = new Set();
  for (const ev of events) {
    const s = suggestionFromEvent(ev, referralByLoan, excludedIds);
    if (!s) continue;
    if (s.day < start || s.day > end) continue;
    if (accepted.has(s.key) || seen.has(s.key) || isSuggestionDenied(denied, s.key, s.category)) continue;
    seen.add(s.key);
    out.push(s);
  }

  let todos = [];
  try {
    todos = (await db.prepare(
      `SELECT id, kind, text, done, done_at, due_date, loan_id, client_name, owner
       FROM todos
       WHERE done = 1 AND done_at IS NOT NULL AND done_at != ''
         AND done_at >= ? AND done_at <= ?`
    ).bind(start + 'T00:00:00', end + 'T23:59:59').all()).results || [];
  } catch (_) { todos = []; }
  for (const t of todos) {
    const kind = String(t.kind || '');
    const text = String(t.text || '');
    if (kind !== 'birthday' && !THANK_YOU_CARD_RE.test(text) && kind !== 'thank_you_card' && kind !== 'thank_you') continue;
    const day = dateCT(t.done_at) || ymd(t.done_at);
    if (!day || day < start || day > end) continue;
    const key = 'todo:' + t.id;
    if (accepted.has(key) || isSuggestionDenied(denied, key, 'thank_you_card')) continue;
    const isBday = kind === 'birthday';
    out.push({
      key,
      category: 'thank_you_card',
      day,
      label: text || (isBday ? 'Birthday Card' : 'Thank You Card'),
      partner_name: '',
      client_name: t.client_name || '',
      loan_id: t.loan_id || null,
      source: isBday ? 'birthday_todo' : 'thank_you_todo',
    });
  }
  out.sort((a, b) => String(a.day).localeCompare(String(b.day)) || String(a.label).localeCompare(String(b.label)));
  return out;
}

async function monthEventCount(db, monthStart, throughDay) {
  try {
    const r = await db.prepare(
      `SELECT COUNT(*) AS n FROM weekly_tracker_entries
       WHERE category = 'event' AND day >= ? AND day <= ?`
    ).bind(monthStart, throughDay).first();
    return Number(r && r.n) || 0;
  } catch (_) {
    return 0;
  }
}

async function partnerNames(env) {
  try {
    const idx = await buildMatchIndex(env);
    const names = (idx.partners || []).map((p) => p.name).filter(Boolean);
    names.sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
    return names;
  } catch (_) {
    return [];
  }
}

/* ---------- Past-client check-ins auto-logged as Great Emails (Past Clients) ---------- */
export const POSTCLOSE_SOURCE = 'postclose_todo';
export const POSTCLOSE_KINDS = ['six_month', 'anniversary'];
const POSTCLOSE_FROM = '2026-11-16';

export function postcloseLabel(kind, autoKey) {
  if (kind === 'six_month') return '6 Month Check-In';
  const m = /:y(\d+)/.exec(String(autoKey || ''));
  const n = m ? Number(m[1]) : 1;
  return n + ' Year Anniversary';
}

/**
 * Keep one Past Clients phone-call entry per completed post-close check-in to-do
 * (6 month and every anniversary year; team_match=1 closed loans; not retired/dismissed).
 * Idempotent: unique suggestion_key 'postclose:<todo id>' means a to-do can never count twice;
 * unmarking done (or deleting the to-do) removes the entry on the next sync.
 */
export async function syncPostcloseEntries(db, { from = POSTCLOSE_FROM } = {}) {
  try {
    const kinds = POSTCLOSE_KINDS.map((k) => `'${k}'`).join(',');
    const todos = (await db.prepare(
      `SELECT t.id, t.kind, t.auto_key, t.done_at, COALESCE(l.borrower_name, t.client_name, '') AS name
         FROM todos t JOIN loans l ON l.id = t.loan_id
        WHERE t.kind IN (${kinds}) AND t.done = 1 AND t.dismissed_at IS NULL
          AND t.done_at IS NOT NULL AND t.done_at >= ?
          AND l.team_match = 1 AND (l.deleted_at IS NULL OR trim(l.deleted_at) = '')`
    ).bind(addDays(from, -1)).all()).results || [];
    const removedRows = (await db.prepare(`SELECT todo_id FROM weekly_tracker_postclose_removed`).all().catch(() => ({ results: [] }))).results || [];
    const removed = new Set(removedRows.map((r) => Number(r.todo_id)));
    const want = new Map();
    for (const t of todos) {
      if (removed.has(Number(t.id))) continue;
      const day = dateCT(String(t.done_at).includes('T') || String(t.done_at).endsWith('Z') ? t.done_at : String(t.done_at).replace(' ', 'T') + 'Z');
      if (!day || day < from) continue;
      const label = postcloseLabel(t.kind, t.auto_key);
      want.set('postclose:' + t.id, { day, note: ('Auto-Added From ' + label + (t.name ? ' — ' + t.name : '')).slice(0, 500), todo_id: t.id });
    }
    const have = (await db.prepare(
      `SELECT id, suggestion_key, day, note, category, phone_type FROM weekly_tracker_entries WHERE source = ?`
    ).bind(POSTCLOSE_SOURCE).all()).results || [];
    const haveKeys = new Map(have.map((r) => [r.suggestion_key, r]));
    const ops = [];
    for (const [key, w] of want) {
      const h = haveKeys.get(key);
      if (!h) {
        ops.push(db.prepare(
          `INSERT OR IGNORE INTO weekly_tracker_entries (day, category, phone_type, asked, note, source, suggestion_key, created_by)
           VALUES (?, 'email', 'past_clients', 0, ?, ?, ?, 'system')`
        ).bind(w.day, w.note, POSTCLOSE_SOURCE, key));
      } else if (h.day !== w.day || h.note !== w.note || h.category !== 'email' || h.phone_type !== 'past_clients') {
        ops.push(db.prepare(`UPDATE weekly_tracker_entries SET day = ?, note = ?, category = 'email', phone_type = 'past_clients' WHERE id = ?`).bind(w.day, w.note, h.id));
      }
    }
    for (const h of have) if (!want.has(h.suggestion_key)) ops.push(db.prepare(`DELETE FROM weekly_tracker_entries WHERE id = ?`).bind(h.id));
    if (ops.length) await db.batch(ops);
    return { ok: true, added: ops.length ? ops.length : 0, wanted: want.size };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

export async function getWeeklyTracker(env, { week } = {}) {
  const db = env.DB;
  const mon = weekStartMonday(week || todayCT());
  const dates = weekDates(mon);
  const start = dates[0];
  const end = dates[6];
  await syncPostcloseEntries(db);
  const [goals, entries, auto, accepted, denied, partners] = await Promise.all([
    loadGoals(db),
    loadEntries(db, start, end),
    loadPipelineAuto(db, start, end),
    loadAcceptedKeys(db),
    loadDeniedPairs(db),
    partnerNames(env),
  ]);
  const tallied = tallyEntries(entries, mon);
  const suggestions = await loadSuggestions(db, start, end, accepted, denied);
  const monthStart = start.slice(0, 7) + '-01';
  const today = todayCT();
  const through = end < today ? end : (start.slice(0, 7) === today.slice(0, 7) ? today : end);
  const events_mtd = await monthEventCount(db, monthStart, through);
  return {
    week_start: start,
    week_end: end,
    dates,
    today,
    goals,
    entries,
    counts: tallied.counts,
    auto,
    suggestions,
    events_mtd,
    events_month: start.slice(0, 7),
    partners,
    call_data: false,
    call_note: 'Phone calls are entered by hand — we do not have call data to suggest them.',
  };
}

export async function getWeeklyHistory(env, { weeks = 12, end } = {}) {
  const db = env.DB;
  const n = Math.min(Math.max(Number(weeks) || 12, 1), 26);
  const endMon = weekStartMonday(end || todayCT());
  const start = addDays(endMon, -((n - 1) * 7));
  const histEnd = addDays(endMon, 6);
  await syncPostcloseEntries(db);
  const [goals, entries, auto] = await Promise.all([
    loadGoals(db),
    loadEntries(db, start, histEnd),
    loadPipelineAuto(db, start, histEnd),
  ]);
  const months = new Set();
  const list = [];
  for (let i = 0; i < n; i++) {
    const mon = addDays(start, i * 7);
    months.add(mon.slice(0, 7));
    const dates = weekDates(mon);
    const weekEntries = entries.filter((e) => e.day >= dates[0] && e.day <= dates[6]);
    const t = tallyEntries(weekEntries, mon);
    const apps = { total: 0 };
    const pres = { total: 0 };
    for (const it of auto.applications.items) if (it.day >= dates[0] && it.day <= dates[6]) apps.total += 1;
    for (const it of auto.preapprovals.items) if (it.day >= dates[0] && it.day <= dates[6]) pres.total += 1;
    const monthStart = mon.slice(0, 7) + '-01';
    const monthEnd = addDays(weekStartMonday(addDays(monthStart, 32)), -1);
    const through = dates[6] < monthEnd ? dates[6] : monthEnd;
    list.push({
      week_start: dates[0],
      week_end: dates[6],
      face_to_face: t.counts.face_to_face.total,
      break_bread: t.counts.break_bread.total,
      phone_calls: t.counts.phone_call.total,
      emails: t.counts.email.total,
      asked_business: t.counts.asked_business.total,
      events_week: t.counts.event.total,
      events_mtd: 0,
      events_month: mon.slice(0, 7),
      videos: t.counts.video.total,
      thank_you_cards: t.counts.thank_you_card.total,
      warm_leads: t.counts.warm_lead.total,
      applications: apps.total,
      preapprovals: pres.total,
      _monthStart: monthStart,
      _through: through,
    });
  }
  const mtdByMonthThrough = new Map();
  try {
    const evRows = (await db.prepare(
      `SELECT day FROM weekly_tracker_entries WHERE category = 'event' AND day >= ? AND day <= ?`
    ).bind(start.slice(0, 7) + '-01', histEnd).all()).results || [];
    for (const row of list) {
      row.events_mtd = evRows.filter((e) => e.day >= row._monthStart && e.day <= row._through).length;
      delete row._monthStart;
      delete row._through;
    }
  } catch (_) {
    for (const row of list) { delete row._monthStart; delete row._through; }
  }
  return { weeks: list, goals, today: todayCT() };
}

function validCategory(c) {
  return MANUAL_CATEGORIES.includes(c) || c === 'theme_day';
}

function validDay(d) {
  return /^\d{4}-\d{2}-\d{2}$/.test(d);
}

function activityKindFor(category) {
  if (category === 'phone_call') return 'call';
  if (category === 'email') return 'email';
  if (category === 'thank_you_card') return 'card';
  if (category === 'face_to_face' || category === 'break_bread' || category === 'event') return 'meeting';
  return 'tracker';
}

async function resolvePartnerName(env, raw) {
  const name = String(raw || '').trim().slice(0, 160);
  if (!name) return { name: '', norm: '' };
  try {
    const aliases = await loadPartnerAliases(env.DB);
    const canon = canonPartner(name, aliases) || name;
    return { name: canon, norm: partnerNorm(canon) };
  } catch (_) {
    return { name, norm: partnerNorm(name) };
  }
}

export async function addWeeklyEntry(env, body, user) {
  const db = env.DB;
  const day = ymd(body && body.day) || todayCT();
  if (!validDay(day)) return { ok: false, error: 'Invalid date' };
  if (day > todayCT()) return { ok: false, error: 'Date cannot be in the future' };
  const category = String((body && body.category) || '').trim();
  if (!validCategory(category)) return { ok: false, error: 'Unknown category' };

  if (category === 'theme_day') {
    const key = dayKey(day, weekStartMonday(day));
    if (!THEME_DAYS[key]) return { ok: false, error: 'Theme Day Is Monday–Friday' };
    const yes = body.theme_yes === false || body.theme_yes === 0 || body.theme_yes === '0' ? 0 : 1;
    const existing = await db.prepare(
      `SELECT id FROM weekly_tracker_entries WHERE category = 'theme_day' AND day = ?`
    ).bind(day).first();
    if (existing) {
      await db.prepare(`UPDATE weekly_tracker_entries SET theme_yes = ?, created_by = ? WHERE id = ?`)
        .bind(yes, (user && user.email) || null, existing.id).run();
      return { ok: true, entry: await getEntry(db, existing.id), upserted: true };
    }
    const ins = await db.prepare(
      `INSERT INTO weekly_tracker_entries (day, category, theme_yes, source, created_by)
       VALUES (?, 'theme_day', ?, 'manual', ?)`
    ).bind(day, yes, (user && user.email) || null).run();
    return { ok: true, entry: await getEntry(db, ins.meta.last_row_id) };
  }

  const suggestionKey = body && body.suggestion_key ? String(body.suggestion_key).slice(0, 80) : null;
  if (suggestionKey) {
    const dup = await db.prepare(`SELECT id FROM weekly_tracker_entries WHERE suggestion_key = ?`).bind(suggestionKey).first();
    if (dup) return { ok: false, error: 'Suggestion already accepted', status: 409, entry: await getEntry(db, dup.id) };
  }

  const phoneType = (category === 'phone_call' && PHONE_TYPES.includes(body.phone_type)) || (category === 'email' && EMAIL_TYPES.includes(body.phone_type)) ? body.phone_type : null;
  const asked = category === 'phone_call' && (body.asked === true || body.asked === 1 || body.asked === '1') ? 1 : 0;
  const note = String((body && body.note) || '').trim().slice(0, 1000) || null;
  const partner = await resolvePartnerName(env, body && (body.partner_name || body.partner));
  const source = suggestionKey ? 'suggestion' : 'manual';

  let activityId = null;
  if (partner.name) {
    const label = CATEGORY_LABEL[category] || 'Weekly Tracker';
    const actNote = [label, note].filter(Boolean).join(' · ').slice(0, 1000);
    try {
      const act = await addPartnerActivity(db, {
        partnerName: partner.name,
        kind: activityKindFor(category),
        date: day,
        note: actNote,
        source: 'weekly_tracker',
      }, user && user.email);
      if (act && act.ok && act.id) activityId = act.id;
    } catch (_) { /* Last Touch is a bonus; do not fail the entry */ }
  }

  const ins = await db.prepare(
    `INSERT INTO weekly_tracker_entries
      (day, category, phone_type, asked, note, partner_name, partner_name_norm, partner_activity_id, source, suggestion_key, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    day, category, phoneType, asked, note,
    partner.name || null, partner.norm || null, activityId,
    source, suggestionKey, (user && user.email) || null
  ).run();
  return { ok: true, entry: await getEntry(db, ins.meta.last_row_id) };
}

async function getEntry(db, id) {
  return db.prepare(
    `SELECT id, day, category, phone_type, asked, theme_yes, note, partner_name, source, suggestion_key, created_at, created_by
     FROM weekly_tracker_entries WHERE id = ?`
  ).bind(Number(id) || 0).first();
}

export async function updateWeeklyEntry(env, id, body, user) {
  const db = env.DB;
  const row = await db.prepare(`SELECT * FROM weekly_tracker_entries WHERE id = ?`).bind(Number(id) || 0).first();
  if (!row) return { ok: false, error: 'Entry not found', status: 404 };
  if (row.source === POSTCLOSE_SOURCE) return { ok: false, error: 'This Was Added Automatically From A Check-In To-Do', status: 400 };
  if (row.category === 'theme_day') {
    if ('theme_yes' in (body || {})) {
      const yes = body.theme_yes === false || body.theme_yes === 0 || body.theme_yes === '0' ? 0 : 1;
      await db.prepare(`UPDATE weekly_tracker_entries SET theme_yes = ? WHERE id = ?`).bind(yes, row.id).run();
    }
    return { ok: true, entry: await getEntry(db, row.id) };
  }
  const note = body && 'note' in body ? (String(body.note || '').trim().slice(0, 1000) || null) : row.note;
  let partnerName = row.partner_name;
  let partnerNormV = row.partner_name_norm;
  let activityId = row.partner_activity_id;
  if (body && ('partner_name' in body || 'partner' in body)) {
    const partner = await resolvePartnerName(env, body.partner_name || body.partner);
    if (partner.name !== (row.partner_name || '')) {
      if (row.partner_activity_id) {
        try { await deletePartnerActivity(db, row.partner_activity_id); } catch (_) { /* ignore */ }
        activityId = null;
      }
      partnerName = partner.name || null;
      partnerNormV = partner.norm || null;
      if (partner.name) {
        const label = CATEGORY_LABEL[row.category] || 'Weekly Tracker';
        const actNote = [label, note].filter(Boolean).join(' · ').slice(0, 1000);
        try {
          const act = await addPartnerActivity(db, {
            partnerName: partner.name,
            kind: activityKindFor(row.category),
            date: row.day,
            note: actNote,
            source: 'weekly_tracker',
          }, user && user.email);
          if (act && act.ok && act.id) activityId = act.id;
        } catch (_) { /* ignore */ }
      }
    }
  }
  const phoneType = (row.category === 'phone_call' || row.category === 'email') && body && 'phone_type' in body
    ? ((row.category === 'email' ? EMAIL_TYPES : PHONE_TYPES).includes(body.phone_type) ? body.phone_type : null)
    : row.phone_type;
  const asked = row.category === 'phone_call' && body && 'asked' in body
    ? ((body.asked === true || body.asked === 1 || body.asked === '1') ? 1 : 0)
    : row.asked;
  await db.prepare(
    `UPDATE weekly_tracker_entries
     SET note = ?, partner_name = ?, partner_name_norm = ?, partner_activity_id = ?, phone_type = ?, asked = ?
     WHERE id = ?`
  ).bind(note, partnerName, partnerNormV, activityId, phoneType, asked, row.id).run();
  return { ok: true, entry: await getEntry(db, row.id) };
}

export async function deleteWeeklyEntry(env, id, user) {
  const db = env.DB;
  const row = await db.prepare(`SELECT id, partner_activity_id, source, suggestion_key FROM weekly_tracker_entries WHERE id = ?`).bind(Number(id) || 0).first();
  if (!row) return { ok: false, error: 'Entry not found', status: 404 };
  if (row.source === POSTCLOSE_SOURCE) {
    // Remove only this tracker entry. Remember the to-do id so it never comes back; the to-do stays done.
    const m = /^postclose:(\d+)$/.exec(String(row.suggestion_key || ''));
    if (m) {
      await db.batch([
        db.prepare(`INSERT OR IGNORE INTO weekly_tracker_postclose_removed (todo_id, removed_by) VALUES (?, ?)`).bind(Number(m[1]), (user && user.email) || null),
        db.prepare(`DELETE FROM weekly_tracker_entries WHERE id = ?`).bind(row.id),
      ]);
      return { ok: true, deleted: 1, suppressed: Number(m[1]) };
    }
  }
  if (row.partner_activity_id) {
    try { await deletePartnerActivity(db, row.partner_activity_id); } catch (_) { /* ignore */ }
  }
  await db.prepare(`DELETE FROM weekly_tracker_entries WHERE id = ?`).bind(row.id).run();
  return { ok: true, deleted: 1 };
}

/** Remove the most recent manual/suggestion entry in a day+category cell. */
export async function decrementWeeklyCell(env, { day, category, phone_type } = {}) {
  const d = ymd(day);
  const c = String(category || '').trim();
  if (!validDay(d) || !validCategory(c) || c === 'theme_day') return { ok: false, error: 'Nothing to remove' };
  let sql = `SELECT id FROM weekly_tracker_entries WHERE day = ? AND category = ? AND COALESCE(source, 'manual') != 'postclose_todo'`;
  const binds = [d, c];
  if ((c === 'phone_call' && PHONE_TYPES.includes(phone_type)) || (c === 'email' && EMAIL_TYPES.includes(phone_type))) {
    sql += ` AND phone_type IS ?`;
    binds.push(phone_type);
  }
  sql += ` ORDER BY id DESC LIMIT 1`;
  const row = await env.DB.prepare(sql).bind(...binds).first();
  if (!row) return { ok: false, error: 'Nothing to remove', status: 404 };
  return deleteWeeklyEntry(env, row.id);
}

export async function saveWeeklyGoals(env, body, user) {
  const incoming = (body && body.goals) || body || {};
  const list = Array.isArray(incoming) ? incoming : Object.keys(incoming).map((k) => ({ metric: k, ...incoming[k] }));
  const current = await loadGoals(env.DB);
  for (const g of list) {
    const metric = String(g.metric || '').trim();
    if (!DEFAULT_GOALS[metric]) continue;
    let min = Number(g.goal_min != null ? g.goal_min : (g.min != null ? g.min : current[metric].goal_min));
    let max = g.goal_max != null ? g.goal_max : (g.max != null ? g.max : current[metric].goal_max);
    if (!Number.isFinite(min) || min < 0) min = DEFAULT_GOALS[metric].min;
    max = max == null || max === '' ? null : Number(max);
    if (max != null && (!Number.isFinite(max) || max < min)) max = null;
    await env.DB.prepare(
      `INSERT INTO weekly_tracker_goals (metric, goal_min, goal_max, updated_at, updated_by)
       VALUES (?, ?, ?, datetime('now'), ?)
       ON CONFLICT(metric) DO UPDATE SET
         goal_min = excluded.goal_min, goal_max = excluded.goal_max,
         updated_at = datetime('now'), updated_by = excluded.updated_by`
    ).bind(metric, min, max, (user && user.email) || null).run();
  }
  return { ok: true, goals: await loadGoals(env.DB) };
}

export async function denyWeeklySuggestion(env, body, user) {
  const parsed = parseSuggestionKey(body && body.key);
  const category = String((body && body.category) || '').trim();
  if (!parsed) return { ok: false, error: 'Invalid suggestion' };
  if (!validCategory(category) || category === 'theme_day') return { ok: false, error: 'Unknown category' };
  try {
    await env.DB.prepare(
      `INSERT INTO weekly_tracker_denied (source_id, category, suggestion_key, source, denied_at, denied_by)
       VALUES (?, ?, ?, ?, datetime('now'), ?)
       ON CONFLICT(source_id, category) DO UPDATE SET
         suggestion_key = excluded.suggestion_key,
         source = excluded.source,
         denied_at = datetime('now'),
         denied_by = excluded.denied_by`
    ).bind(parsed.source_id, category, parsed.suggestion_key, parsed.source, (user && user.email) || null).run();
  } catch (e) {
    return { ok: false, error: (e && e.message) || 'Could not deny suggestion' };
  }
  return { ok: true, denied: { source_id: parsed.source_id, category, suggestion_key: parsed.suggestion_key } };
}

export async function undenyWeeklySuggestion(env, body) {
  const parsed = parseSuggestionKey(body && body.key);
  const category = String((body && body.category) || '').trim();
  if (!parsed) return { ok: false, error: 'Invalid suggestion' };
  if (!category) return { ok: false, error: 'Unknown category' };
  try {
    const res = await env.DB.prepare(
      `DELETE FROM weekly_tracker_denied WHERE source_id = ? AND category = ?`
    ).bind(parsed.source_id, category).run();
    const n = (res && res.meta && res.meta.changes) || 0;
    return { ok: true, deleted: n };
  } catch (e) {
    return { ok: false, error: (e && e.message) || 'Could not undo denial' };
  }
}
