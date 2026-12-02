/**
 * Weekly Scorecard: tracker activity (% to goal + Greatness Score) next to
 * business outcomes, by Mon–Sun week (America/Chicago).
 *
 * Correlation, not proof. Outcomes come from real sources only:
 *  - closings / volume / partner closings / new partners: funding vouchers (the team loan officer)
 *  - applications / pre-approvals / moved to processing: loan_events on
 *    team_match = 1 pipeline loans (history only exists since the events were
 *    first captured; earlier weeks are shown as "Not Captured", never as zero)
 * Tracker activity is read live. Outcome aggregates are cached in
 * weekly_scorecard_cache (separate table; nothing is written to loans).
 */
import { TEAM, sqlStr } from './team.js';
import { partnerNorm } from './partner_contacts.js';
import { loadPartnerAliases, canonPartner } from './partner_aliases.js';
import { loadPartnerExclusionSet, isExcludedPartnerName } from './partner_exclusions.js';
import { NOT_DELETED } from './db.js';
import { TAB_STAGES } from './access.js';
import {
  addDays, weekStartMonday, weekDates, tallyEntries, mergeGoals, dateCT, syncPostcloseEntries,
} from './weekly_tracker.js';
import { todayCT } from './partner_activity.js';

export const TRACKER_START = '2026-11-16';
export const BASELINE_WEEKS = 12;
export const SHOW_COMPLETED_WEEKS = 12;
export const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_KEY = 'outcomes:v2';
// A voucher counts as a closing when it is marked closed, or when it is still marked projected
// but its closing date has already passed (the status is flipped later). Bind param: today (YYYY-MM-DD).
const CLOSED_VOUCHER_SQL = `(lower(COALESCE(status,'')) = 'closed' OR (lower(COALESCE(status,'')) = 'projected' AND closing_date <= ?))`;

const PROCESSING_STAGES = new Set([...TAB_STAGES.loan_setup, ...TAB_STAGES.in_process].filter((s) => s !== 'SUSPENDED'));
const GOAL_ROWS = [
  ['face_to_face', 'Face To Face'],
  ['break_bread', 'Break Bread'],
  ['phone_calls', 'Phone Calls'],
  ['emails', 'Great Emails'],
  ['events', 'Events (Month To Date)'],
  ['videos', 'Videos'],
  ['thank_you_cards', 'Thank You Cards'],
  ['warm_leads', 'Warm Leads'],
];
export const OUTCOME_METRICS = [
  ['apps', 'New Applications', 'events'],
  ['preapps', 'Pre-Approvals', 'stage'],
  ['processing', 'Moved To Processing', 'stage'],
  ['closings', 'Closings', 'vouchers'],
  ['volume', 'Closed Volume', 'vouchers'],
  ['new_partners', 'New Referral Partners', 'vouchers'],
  ['partner_apps', 'Applications From Partners', 'events'],
  ['partner_closings', 'Closings From Partners', 'vouchers'],
];

function round1(n) { return Math.round(n * 10) / 10; }
function mean(list) {
  const v = list.filter((x) => x != null && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function weekIndex(day, mondays) {
  const d = String(day || '').slice(0, 10);
  if (!d) return -1;
  const mon = weekStartMonday(d);
  return mondays.indexOf(mon);
}

/** Activity block for one week: % to goal per goal row (capped at 100) and the Greatness Score. */
export function activityForWeek({ weekMon, entries, goals, eventsMtd }) {
  const t = tallyEntries(entries, weekMon);
  const actual = {
    face_to_face: t.counts.face_to_face.total,
    break_bread: t.counts.break_bread.total,
    phone_calls: t.counts.phone_call.total,
    emails: t.counts.email.total,
    events: eventsMtd,
    videos: t.counts.video.total,
    thank_you_cards: t.counts.thank_you_card.total,
    warm_leads: t.counts.warm_lead.total,
  };
  const rows = [];
  for (const [key, label] of GOAL_ROWS) {
    const g = goals[key] || {};
    const goal = Number(g.goal_min) || 0;
    if (goal <= 0) continue;
    const n = Number(actual[key]) || 0;
    rows.push({ key, label, actual: n, goal, pct: Math.min(n / goal, 1) });
  }
  const score = rows.length ? Math.round((rows.reduce((a, r) => a + r.pct, 0) / rows.length) * 100) : null;
  const total = Object.values(actual).reduce((a, b) => a + (Number(b) || 0), 0);
  return { rows, score, logged: total, emails: Number(actual.emails) || 0 };
}

export function monthToDateEvents(eventDays, weekMon) {
  const monthStart = weekMon.slice(0, 7) + '-01';
  const through = addDays(weekMon, 6);
  // a week that straddles months counts toward the month of its Monday (same as History)
  let monthEnd = addDays(weekStartMonday(addDays(monthStart, 32)), -1);
  const end = through < monthEnd ? through : monthEnd;
  return eventDays.filter((d) => d >= monthStart && d <= end).length;
}

export function trendOf(base, since, tol = 0.1) {
  if (base == null || since == null) return 'na';
  if (base === 0) return since > 0 ? 'up' : 'flat';
  const ch = (since - base) / base;
  if (ch > tol) return 'up';
  if (ch < -tol) return 'down';
  return 'flat';
}

/**
 * Pure builder. Inputs are already-loaded rows so it can be unit tested.
 *  events: [{ loan_id, kind, new_value, day, referral }]  (team_match=1, non-stub)
 *  vouchers: [{ day, amount, referral }]  closed, team LO
 *  partnerFirst: Map(norm -> first YYYY-MM-DD) from vouchers/manual partners
 */
export function buildOutcomes({ today, events, vouchers, partnerFirst, isPartner, canonNorm }) {
  const curMon = weekStartMonday(today);
  const trackerStart = TRACKER_START;
  const firstShown = addDays(curMon, -7 * SHOW_COMPLETED_WEEKS);
  const mondays = [];
  for (let m = firstShown; m <= curMon; m = addDays(m, 7)) mondays.push(m);
  const baseStart = addDays(trackerStart, -7 * BASELINE_WEEKS);
  const allMon = [];
  for (let m = baseStart < firstShown ? baseStart : firstShown; m <= curMon; m = addDays(m, 7)) allMon.push(m);

  const blank = () => ({ apps: 0, preapps: 0, processing: 0, closings: 0, volume: 0, new_partners: 0, partner_apps: 0, partner_closings: 0 });
  const byWeek = new Map(allMon.map((m) => [m, blank()]));
  const bump = (day, key, n = 1) => {
    const w = byWeek.get(weekStartMonday(day));
    if (w) w[key] += n;
  };

  // capture start per event kind
  let createdStart = '';
  let stageStart = '';
  const firstPre = new Map();
  const firstProc = new Map();
  const createdOnce = new Map();
  for (const e of events) {
    if (!e.day) continue;
    if (e.kind === 'created') {
      if (!createdStart || e.day < createdStart) createdStart = e.day;
      if (!createdOnce.has(e.loan_id) || e.day < createdOnce.get(e.loan_id).day) createdOnce.set(e.loan_id, e);
    }
    if (e.kind === 'stage') {
      if (!stageStart || e.day < stageStart) stageStart = e.day;
    }
    const v = String(e.new_value || '').toUpperCase();
    if (v === 'PREAPPROVED' && (!firstPre.has(e.loan_id) || e.day < firstPre.get(e.loan_id))) firstPre.set(e.loan_id, e.day);
    if (e.kind === 'stage' && PROCESSING_STAGES.has(v) && (!firstProc.has(e.loan_id) || e.day < firstProc.get(e.loan_id))) firstProc.set(e.loan_id, e.day);
  }
  for (const e of createdOnce.values()) {
    bump(e.day, 'apps');
    if (e.referral && isPartner(e.referral)) bump(e.day, 'partner_apps');
  }
  for (const d of firstPre.values()) bump(d, 'preapps');
  for (const d of firstProc.values()) bump(d, 'processing');
  for (const v of vouchers) {
    if (!v.day) continue;
    bump(v.day, 'closings');
    bump(v.day, 'volume', Number(v.amount) || 0);
    if (v.referral && isPartner(v.referral)) bump(v.day, 'partner_closings');
  }
  for (const [, d] of partnerFirst) bump(d, 'new_partners');

  // a week is "captured" for events metrics only when the whole week is after the first captured event
  const capt = {
    apps: createdStart && createdStart <= curMon ? (m) => m >= createdStart : () => false,
    preapps: stageStart ? (m) => m >= stageStart : () => false,
    processing: stageStart ? (m) => m >= stageStart : () => false,
    partner_apps: createdStart ? (m) => m >= createdStart : () => false,
  };
  const weeks = {};
  for (const [m, o] of byWeek) {
    const row = { ...o, volume: Math.round(o.volume), captured: {} };
    for (const [k] of OUTCOME_METRICS) {
      const fn = capt[k];
      const ok = fn ? fn(m) : true;
      row.captured[k] = ok;
      if (!ok) row[k] = null;
    }
    weeks[m] = row;
  }
  return {
    today, current_week: curMon, tracker_start: trackerStart,
    capture: { applications_from: createdStart || null, stages_from: stageStart || null },
    weeks,
  };
}

function avgOf(weeksObj, mondays, key) {
  return mean(mondays.map((m) => (weeksObj[m] ? weeksObj[m][key] : null)));
}

/** Combine live activity with cached outcomes. */
export function buildScorecard({ outcomes, goals, entries, trackerStart }) {
  const curMon = outcomes.current_week;
  const start = trackerStart || outcomes.tracker_start;
  const eventDays = entries.filter((e) => e.category === 'event').map((e) => e.day);
  const shown = [];
  for (let i = -SHOW_COMPLETED_WEEKS; i <= 0; i++) shown.push(addDays(curMon, i * 7));
  const weeks = shown.map((mon) => {
    const dates = weekDates(mon);
    const wEntries = entries.filter((e) => e.day >= dates[0] && e.day <= dates[6]);
    const isTracker = mon >= start;
    const act = activityForWeek({ weekMon: mon, entries: wEntries, goals, eventsMtd: monthToDateEvents(eventDays, mon) });
    return {
      week_start: mon, week_end: dates[6],
      is_current: mon === curMon,
      is_tracker_week: isTracker,
      activity: isTracker ? act : null,
      outcomes: outcomes.weeks[mon],
    };
  });
  const completed = weeks.filter((w) => !w.is_current);
  const roll = (n) => {
    const set = completed.slice(-n);
    const out = { weeks: set.length, outcomes: {}, score: null };
    for (const [k] of OUTCOME_METRICS) out.outcomes[k] = round1Maybe(avgOf(outcomes.weeks, set.map((w) => w.week_start), k));
    out.score = round1Maybe(mean(set.filter((w) => w.activity && w.activity.score != null).map((w) => w.activity.score)));
    out.tracker_weeks = set.filter((w) => w.is_tracker_week).length;
    return out;
  };

  // Before vs since
  const baseMons = [];
  for (let i = BASELINE_WEEKS; i >= 1; i--) baseMons.push(addDays(start, -7 * i));
  const sinceMons = [];
  for (let m = start; m <= curMon; m = addDays(m, 7)) sinceMons.push(m);
  const sinceDone = sinceMons.filter((m) => m < curMon);
  const compare = [];
  for (const [k, label] of OUTCOME_METRICS) {
    const baseUse = baseMons.filter((m) => outcomes.weeks[m] && outcomes.weeks[m].captured[k]);
    const base = avgOf(outcomes.weeks, baseUse, k);
    const sinceAvg = sinceDone.length ? avgOf(outcomes.weeks, sinceDone, k) : null;
    const cw = outcomes.weeks[curMon];
    const soFar = cw && cw.captured[k] ? cw[k] : null;
    const basis = sinceAvg != null ? sinceAvg : soFar;
    compare.push({
      key: k, label,
      baseline_avg: round1Maybe(base), baseline_weeks: baseUse.length,
      since_avg: round1Maybe(sinceAvg), since_weeks: sinceDone.length,
      this_week: soFar,
      trend: trendOf(base, basis),
      too_early: sinceDone.length < 2,
    });
  }
  const sinceScores = sinceMons.map((m) => {
    const w = weeks.find((x) => x.week_start === m);
    return w && w.activity ? w.activity.score : null;
  });
  return {
    generated_for: outcomes.today,
    current_week: curMon,
    tracker_start: start,
    goals,
    weeks,
    rolling: { four: roll(4), twelve: roll(12) },
    compare,
    baseline_window: { from: baseMons[0], to: addDays(start, -1), weeks: baseMons.length },
    tracker_weeks_completed: sinceDone.length,
    tracker_weeks_total: sinceMons.length,
    this_week_score: sinceScores.length ? sinceScores[sinceScores.length - 1] : null,
    capture: outcomes.capture,
  };
}

function round1Maybe(n) { return n == null ? null : round1(n); }

/* ---------------- Partner view ---------------- */

export function buildPartnerView({ touches, partnerEvents, partnerVouchers, openByPartner, today }) {
  const out = [];
  for (const [norm, t] of touches) {
    const first = t.first;
    const before90From = addDays(first, -90);
    const closBefore = partnerVouchers.filter((v) => v.norm === norm && v.day >= before90From && v.day < first);
    const closAfter = partnerVouchers.filter((v) => v.norm === norm && v.day >= first);
    const appsAfter = partnerEvents.filter((e) => e.norm === norm && e.day >= first);
    out.push({
      partner: t.name, norm,
      touches: t.count, first_touch: first, last_touch: t.last,
      categories: t.cats,
      closings_90d_before: closBefore.length,
      closings_since: closAfter.length,
      volume_since: Math.round(closAfter.reduce((a, v) => a + (Number(v.amount) || 0), 0)),
      applications_since: appsAfter.length,
      open_loans_now: openByPartner.get(norm) || 0,
      days_since_first_touch: Math.max(0, Math.round((Date.parse(today) - Date.parse(first)) / 86400000)),
    });
  }
  out.sort((a, b) => b.touches - a.touches || a.partner.localeCompare(b.partner));
  return out;
}

/* ---------------- Loaders ---------------- */

async function loadOutcomeInputs(env) {
  const db = env.DB;
  const today = todayCT();
  const curMon = weekStartMonday(today);
  const baseStart = addDays(TRACKER_START, -7 * BASELINE_WEEKS - 14);
  const voucherFrom = baseStart < addDays(curMon, -7 * SHOW_COMPLETED_WEEKS) ? baseStart : addDays(curMon, -7 * SHOW_COMPLETED_WEEKS);
  const [aliases, exSet] = await Promise.all([
    loadPartnerAliases(db).catch(() => null),
    loadPartnerExclusionSet(db).catch(() => new Set()),
  ]);
  const canon = (n) => partnerNorm(canonPartner(n, aliases) || n);
  const isPartner = (name) => !!partnerNorm(name) && !isExcludedPartnerName(canonPartner(name, aliases) || name, exSet) && !isExcludedPartnerName(name, exSet);

  const evRows = (await db.prepare(
    `SELECT e.loan_id, e.kind, e.new_value, e.created_at, l.referral_name, l.arive_loan_id
       FROM loan_events e JOIN loans l ON l.id = e.loan_id
      WHERE l.team_match = 1 AND ${NOT_DELETED} AND e.kind IN ('created','stage')
      ORDER BY e.created_at`
  ).all()).results || [];
  const events = evRows
    .filter((r) => { const a = String(r.arive_loan_id || ''); return !a.startsWith('voucher:') && !a.startsWith('import:'); })
    .map((r) => ({ loan_id: r.loan_id, kind: r.kind, new_value: r.new_value, day: dateCT(r.created_at), referral: r.referral_name || '' }));

  let vouchers = [];
  let firstRows = [];
  if (env.VOUCHERS_DB) {
    vouchers = ((await env.VOUCHERS_DB.prepare(
      `SELECT closing_date, loan_amount, referral_contact FROM loans
        WHERE loan_officer = ${sqlStr(TEAM.lo.voucherName)} AND closing_date >= ? AND ${CLOSED_VOUCHER_SQL}`
    ).bind(voucherFrom, today).all()).results || []).map((r) => ({
      day: String(r.closing_date || '').slice(0, 10), amount: r.loan_amount, referral: String(r.referral_contact || '').trim(),
    }));
    firstRows = (await env.VOUCHERS_DB.prepare(
      `SELECT referral_contact, MIN(closing_date) AS first_day FROM loans
        WHERE loan_officer = ${sqlStr(TEAM.lo.voucherName)} AND TRIM(COALESCE(referral_contact,'')) <> '' AND closing_date IS NOT NULL
        GROUP BY referral_contact`
    ).all()).results || [];
  }
  const manual = (await db.prepare(`SELECT partner_name, created_at FROM partner_contacts WHERE is_manual = 1`).all().catch(() => ({ results: [] }))).results || [];

  // new partner = earliest date a partner ever shows up (closing, pipeline application, or added by hand)
  const partnerFirst = new Map();
  const note = (name, day) => {
    if (!name || !day || !isPartner(name)) return;
    const k = canon(name);
    if (!k) return;
    if (!partnerFirst.has(k) || day < partnerFirst.get(k)) partnerFirst.set(k, day);
  };
  for (const r of firstRows) note(r.referral_contact, String(r.first_day || '').slice(0, 10));
  for (const m of manual) note(m.partner_name, dateCT(m.created_at));
  for (const e of events) if (e.kind === 'created') note(e.referral, e.day);

  return { today, events, vouchers, partnerFirst, isPartner, canon, aliases };
}

export async function loadOutcomes(env, { refresh = false } = {}) {
  const db = env.DB;
  const today = todayCT();
  if (!refresh) {
    try {
      const row = await db.prepare(`SELECT payload, computed_at FROM weekly_scorecard_cache WHERE cache_key = ?`).bind(CACHE_KEY).first();
      if (row) {
        const age = Date.now() - Date.parse(String(row.computed_at).replace(' ', 'T') + 'Z');
        const p = JSON.parse(row.payload);
        if (age >= 0 && age < CACHE_TTL_MS && p.today === today) return { ...p, cached_at: row.computed_at };
      }
    } catch (_) { /* table missing or bad JSON: recompute */ }
  }
  const inp = await loadOutcomeInputs(env);
  const out = buildOutcomes({
    today: inp.today, events: inp.events, vouchers: inp.vouchers,
    partnerFirst: inp.partnerFirst, isPartner: inp.isPartner,
  });
  try {
    await db.prepare(
      `INSERT INTO weekly_scorecard_cache (cache_key, payload, computed_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, computed_at = excluded.computed_at`
    ).bind(CACHE_KEY, JSON.stringify(out)).run();
  } catch (_) { /* cache is best-effort */ }
  return out;
}

async function loadPartnerTouches(env, inp) {
  const db = env.DB;
  const touches = new Map();
  const add = (name, day, cat) => {
    if (!name || !day || day < TRACKER_START) return;
    const k = inp.canon(name);
    if (!k) return;
    const cur = touches.get(k) || { name: canonPartner(name, inp.aliases) || name, count: 0, first: day, last: day, cats: {} };
    cur.count += 1;
    if (day < cur.first) cur.first = day;
    if (day > cur.last) cur.last = day;
    cur.cats[cat] = (cur.cats[cat] || 0) + 1;
    touches.set(k, cur);
  };
  const ent = (await db.prepare(
    `SELECT day, category, partner_name FROM weekly_tracker_entries WHERE TRIM(COALESCE(partner_name,'')) <> '' AND day >= ?`
  ).bind(TRACKER_START).all().catch(() => ({ results: [] }))).results || [];
  for (const e of ent) add(e.partner_name, e.day, e.category);
  const act = (await db.prepare(
    `SELECT id, partner_name, occurred_on, kind FROM partner_activity WHERE occurred_on >= ?`
  ).bind(TRACKER_START).all().catch(() => ({ results: [] }))).results || [];
  // partner_activity rows made by the tracker are already counted via entries (partner_activity_id)
  const linkedRows = (await db.prepare(`SELECT partner_activity_id AS id FROM weekly_tracker_entries WHERE partner_activity_id IS NOT NULL`).all().catch(() => ({ results: [] }))).results || [];
  const linked = new Set(linkedRows.map((r) => r.id));
  for (const a of act) if (!linked.has(a.id)) add(a.partner_name, String(a.occurred_on).slice(0, 10), 'partner_' + a.kind);
  return touches;
}

export async function getWeeklyScorecard(env, { refresh = false } = {}) {
  const db = env.DB;
  await syncPostcloseEntries(db);
  const outcomes = await loadOutcomes(env, { refresh });
  const curMon = outcomes.current_week;
  const from = addDays(curMon, -7 * SHOW_COMPLETED_WEEKS - 31);
  const [goalRows, entries] = await Promise.all([
    db.prepare(`SELECT metric, goal_min, goal_max FROM weekly_tracker_goals`).all().then((r) => r.results || []).catch(() => []),
    db.prepare(
      `SELECT id, day, category, phone_type, asked, theme_yes FROM weekly_tracker_entries WHERE day >= ? AND day <= ?`
    ).bind(from, addDays(curMon, 6)).all().then((r) => r.results || []).catch(() => []),
  ]);
  const card = buildScorecard({ outcomes, goals: mergeGoals(goalRows), entries });
  card.cached_at = outcomes.cached_at || null;

  // Partner view (only when someone logged partner activity)
  let partners = [];
  try {
    const hasAny = await db.prepare(
      `SELECT (SELECT COUNT(*) FROM weekly_tracker_entries WHERE TRIM(COALESCE(partner_name,'')) <> '' AND day >= ?) +
              (SELECT COUNT(*) FROM partner_activity WHERE occurred_on >= ?) AS n`
    ).bind(TRACKER_START, TRACKER_START).first();
    if (hasAny && Number(hasAny.n) > 0) {
      const inp = await loadOutcomeInputs(env);
      const touches = await loadPartnerTouches(env, inp);
      const vRows = env.VOUCHERS_DB ? ((await env.VOUCHERS_DB.prepare(
        `SELECT closing_date, loan_amount, referral_contact FROM loans
          WHERE loan_officer = ${sqlStr(TEAM.lo.voucherName)} AND TRIM(COALESCE(referral_contact,'')) <> '' AND closing_date >= ? AND ${CLOSED_VOUCHER_SQL}`
      ).bind(addDays(TRACKER_START, -100), outcomes.today).all()).results || []) : [];
      const partnerVouchers = vRows.map((r) => ({ norm: inp.canon(r.referral_contact), day: String(r.closing_date).slice(0, 10), amount: r.loan_amount }));
      const partnerEvents = inp.events.filter((e) => e.kind === 'created' && e.referral).map((e) => ({ norm: inp.canon(e.referral), day: e.day }));
      const open = new Map();
      const openRows = (await db.prepare(
        `SELECT referral_name FROM loans WHERE team_match = 1 AND ${NOT_DELETED} AND TRIM(COALESCE(referral_name,'')) <> ''
            AND arive_loan_id NOT LIKE 'voucher:%' AND arive_loan_id NOT LIKE 'import:%'
            AND upper(COALESCE(stage,'')) NOT IN ('LOAN_FUNDED','BROKER_CHECK_RECEIVED','COMMISSION_PAID')`
      ).all()).results || [];
      for (const r of openRows) { const k = inp.canon(r.referral_name); open.set(k, (open.get(k) || 0) + 1); }
      partners = buildPartnerView({ touches, partnerEvents, partnerVouchers, openByPartner: open, today: outcomes.today });
    }
  } catch (_) { partners = []; }
  card.partners = partners;
  return card;
}
