/**
 * Friday realtor updates. Drafts live in realtor_update_drafts (not on loans).
 * Nothing is sent from the Worker. In-scope: team loans on in_process, loan_setup,
 * construction, or preapprovals boards, minus funded/closed Arive stages.
 */
import { effectiveBoardTab, FUNDED_STAGES, titleCaseStage, formatDateMDY } from './access.js';
import { NOT_DELETED } from './db.js';
import { attachNoRealtor } from './buyer_agent.js';
import { attachCalendarClosings, closeStatus } from './calendar_closings.js';

const IN_SCOPE_TABS = ['in_process', 'loan_setup', 'construction', 'preapprovals'];
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const LOAN_COLS = `id, borrower_name, co_borrower_first_name, co_borrower_last_name, stage, stage_date, board_tab, loan_purpose,
  buyer_agent_name, buyer_agent_email, buyer_agent_phone, buyer_agent_company, buyer_agent_source,
  referral_name, referral_email, referral_phone, referral_company,
  appraisal_ordered_date, appraisal_delivery_date, title_ordered_date, title_received_date,
  hoi_ordered_date, hoi_received_date, initial_cd_sent_date, initial_cd_signed_date, recent_cd_sent_date, recent_cd_signed_date,
  estimated_funding_date, est_closing_date, est_closing_source, preapproval_expiry, arive_loan_id, created_at, ingested_at`;

function s(v) { return v == null ? '' : String(v).trim(); }
function email(v) { const e = s(v).toLowerCase().replace(/^mailto:/, ''); return EMAIL_RE.test(e) ? e : ''; }
function isFunded(stage) { return FUNDED_STAGES.includes(String(stage || '').trim().toUpperCase()); }

function inScopeLoan(row) {
  if (!row || isFunded(row.stage)) return false;
  return IN_SCOPE_TABS.includes(effectiveBoardTab(row));
}

function closeDate(row) {
  const resolved = s(row.resolved_closing_date).slice(0, 10);
  if (resolved) return resolved;
  return s(row.estimated_funding_date).slice(0, 10) || s(row.est_closing_date).slice(0, 10);
}
function realtorClose(row) {
  const official = closeDate(row);
  const cal = s(row.calendar_closing_date).slice(0, 10);
  const today = todayCT();
  const calSt = cal ? closeStatus(cal, today) : '';
  if (calSt === 'today' || calSt === 'past') return { date: cal, status: calSt };
  return { date: official, status: closeStatus(official, today) };
}

function publicLoan(row) {
  return {
    id: row.id,
    borrower_name: row.borrower_name || '',
    co_borrower_first_name: row.co_borrower_first_name || '',
    co_borrower_last_name: row.co_borrower_last_name || '',
    stage: row.stage || '',
    stage_date: row.stage_date || '',
    stage_label: titleCaseStage(row.stage),
    board_tab: effectiveBoardTab(row),
    loan_purpose: row.loan_purpose || '',
    buyer_agent_name: row.buyer_agent_name || '',
    buyer_agent_email: email(row.buyer_agent_email),
    buyer_agent_phone: row.buyer_agent_phone || '',
    buyer_agent_company: row.buyer_agent_company || '',
    buyer_agent_source: row.buyer_agent_source || '',
    referral_name: row.referral_name || '',
    referral_email: email(row.referral_email),
    referral_phone: row.referral_phone || '',
    referral_company: row.referral_company || '',
    initial_cd_sent_date: row.initial_cd_sent_date || '',
    initial_cd_signed_date: row.initial_cd_signed_date || '',
    recent_cd_sent_date: row.recent_cd_sent_date || '',
    recent_cd_signed_date: row.recent_cd_signed_date || '',
    appraisal_ordered_date: row.appraisal_ordered_date || '',
    appraisal_delivery_date: row.appraisal_delivery_date || '',
    title_ordered_date: row.title_ordered_date || '',
    title_received_date: row.title_received_date || '',
    hoi_ordered_date: row.hoi_ordered_date || '',
    hoi_received_date: row.hoi_received_date || '',
    estimated_funding_date: row.estimated_funding_date || '',
    est_closing_date: row.est_closing_date || '',
    est_closing_source: row.est_closing_source || '',
    calendar_closing_date: row.calendar_closing_date || '',
    arive_closing_date: row.arive_closing_date || '',
    resolved_closing_source: row.resolved_closing_source || '',
    closing_mismatch_hint: row.closing_mismatch_hint || '',
    preapproval_expiry: row.preapproval_expiry || '',
    arive_loan_id: row.arive_loan_id || '',
    close_date: realtorClose(row).date,
    close_date_label: realtorClose(row).date ? formatDateMDY(realtorClose(row).date) : '',
    close_status: realtorClose(row).status,
    created_at: ymd(row.created_at) || s(row.created_at).slice(0, 10),
    ingested_at: ymd(row.ingested_at) || s(row.ingested_at).slice(0, 10),
    added_on: '',
    last_checkin_month: '',
    no_realtor: 0,
  };
}

export async function loadInScopeLoans(db) {
  const res = await db.prepare(
    `SELECT ${LOAN_COLS} FROM loans WHERE team_match = 1 AND ${NOT_DELETED}`
  ).all();
  const raw = ((res && res.results) || []).filter(inScopeLoan);
  await attachCalendarClosings(db, raw);
  const loans = raw.map(publicLoan);
  await attachNoRealtor(db, loans);
  return loans;
}

async function loadPartners(db, loans) {
  const names = [...new Set(loans.map((l) => s(l.referral_name).toLowerCase()).filter(Boolean))];
  if (!names.length) return [];
  const res = await db.prepare(
    `SELECT partner_name, company, email, phone FROM partner_contacts
     WHERE lower(trim(partner_name)) IN (SELECT value FROM json_each(?))
        OR lower(trim(partner_name_norm)) IN (SELECT value FROM json_each(?))
     LIMIT 200`
  ).bind(JSON.stringify(names), JSON.stringify(names)).all();
  return ((res && res.results) || []).map((p) => ({
    partner_name: p.partner_name || '',
    company: p.company || '',
    email: email(p.email),
    phone: p.phone || '',
  }));
}

function earliestYmd(...vals) {
  const dates = vals.map((v) => ymd(v) || (s(v).slice(0, 10).match(/^\d{4}-\d{2}-\d{2}$/) ? s(v).slice(0, 10) : '')).filter(Boolean);
  dates.sort();
  return dates[0] || '';
}

const NOTE_TOPIC_RE = {
  letter: /\b(letter|pre-?approv)/i,
  search: /\b(offer|property|home shopping|new home|showing|tour|listing|found a home)\b/i,
  talk: /\b(call|called|met|meeting|talked|spoke|touched base|catch up|checked in)\b/i,
};
const NOTE_FIN_RE = /\b(income|paystub|pay stubs?|w-?2|tax return|credit|fico|asset|assets|bank statement|rate lock|interest rate|apr|loan amount|payment)\b|\$\s*\d/i;

function noteTopics(body) {
  const text = s(body);
  if (!text || NOTE_FIN_RE.test(text)) return [];
  const out = [];
  for (const [k, rx] of Object.entries(NOTE_TOPIC_RE)) if (rx.test(text)) out.push(k);
  return out;
}

async function loadRecentTouches(db, loanIds) {
  const recent = await db.prepare(
    `SELECT occurred_at, subject, match_type, match_id, mailbox, direction
     FROM contact_touches
     WHERE occurred_at >= datetime('now', '-30 days')
     ORDER BY occurred_at DESC
     LIMIT 2000`
  ).all();
  let matched = { results: [] };
  if (loanIds && loanIds.length) {
    matched = await db.prepare(
      `SELECT occurred_at, subject, match_type, match_id, mailbox, direction
       FROM contact_touches
       WHERE occurred_at >= datetime('now', '-30 days')
         AND match_type = 'loan'
         AND match_id IN (SELECT value FROM json_each(?))
       ORDER BY occurred_at DESC
       LIMIT 1500`
    ).bind(JSON.stringify(loanIds.map(String))).all();
  }
  const seen = new Set();
  const out = [];
  for (const t of [...((matched && matched.results) || []), ...((recent && recent.results) || [])]) {
    const row = {
      occurred_at: t.occurred_at || '',
      subject: t.subject || '',
      match_type: t.match_type || '',
      match_id: t.match_id == null ? '' : String(t.match_id),
      mailbox: t.mailbox || '',
      direction: t.direction || '',
    };
    const key = [row.occurred_at, row.subject, row.mailbox, row.match_id].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

async function loadRecentCalendar(db) {
  const res = await db.prepare(
    `SELECT start_at, subject, match_type, match_id, match_name, mailbox
     FROM calendar_events
     WHERE start_at >= datetime('now', '-30 days')
     ORDER BY start_at DESC
     LIMIT 800`
  ).all();
  return ((res && res.results) || []).map((e) => ({
    start_at: e.start_at || '',
    subject: e.subject || '',
    match_type: e.match_type || '',
    match_id: e.match_id == null ? '' : String(e.match_id),
    match_name: e.match_name || '',
    mailbox: e.mailbox || '',
  }));
}

async function loadRecentNotes(db, loanIds) {
  if (!loanIds.length) return [];
  const res = await db.prepare(
    `SELECT loan_id, created_at, body
     FROM loan_notes
     WHERE kind = 'note'
       AND created_at >= datetime('now', '-30 days')
       AND loan_id IN (SELECT value FROM json_each(?))
     ORDER BY created_at DESC
     LIMIT 200`
  ).bind(JSON.stringify(loanIds)).all();
  return ((res && res.results) || []).map((n) => ({
    loan_id: n.loan_id,
    created_at: n.created_at || '',
    topics: noteTopics(n.body),
  })).filter((n) => n.topics.length || n.created_at);
}

async function loadAddedAndCheckins(db, loans) {
  const ids = loans.map((l) => l.id);
  const ariveIds = [...new Set(loans.map((l) => s(l.arive_loan_id)).filter(Boolean))];
  const evP = ids.length
    ? db.prepare(
        `SELECT loan_id, MIN(date(created_at)) AS d FROM loan_events
         WHERE loan_id IN (SELECT value FROM json_each(?)) GROUP BY loan_id`
      ).bind(JSON.stringify(ids)).all()
    : Promise.resolve({ results: [] });
  const whP = ariveIds.length
    ? db.prepare(
        `SELECT arive_loan_id, MIN(date(received_at)) AS d FROM webhook_events
         WHERE arive_loan_id IN (SELECT value FROM json_each(?)) GROUP BY arive_loan_id`
      ).bind(JSON.stringify(ariveIds)).all()
    : Promise.resolve({ results: [] });
  const ckP = ids.length
    ? db.prepare(
        `SELECT loan_id, last_checkin_month, added_on FROM preapproval_realtor_checkins
         WHERE loan_id IN (SELECT value FROM json_each(?))`
      ).bind(JSON.stringify(ids)).all()
    : Promise.resolve({ results: [] });
  const [ev, wh, ck] = await Promise.all([evP, whP, ckP]);
  const evMap = new Map(((ev && ev.results) || []).map((r) => [Number(r.loan_id), r.d]));
  const whMap = new Map(((wh && wh.results) || []).map((r) => [s(r.arive_loan_id), r.d]));
  const ckMap = new Map(((ck && ck.results) || []).map((r) => [Number(r.loan_id), r]));
  for (const loan of loans) {
    const rec = ckMap.get(Number(loan.id));
    loan.added_on = earliestYmd(loan.created_at, loan.ingested_at, evMap.get(Number(loan.id)), whMap.get(s(loan.arive_loan_id)), rec && rec.added_on);
    loan.last_checkin_month = rec ? s(rec.last_checkin_month) : '';
    // Don't send arive_loan_id to the external script payload? It's already not in publicLoan return except we selected it.
    delete loan.arive_loan_id;
  }
  return loans;
}

export async function applyPreapprovalCheckins(db, weekOf, items) {
  let saved = 0;
  for (const it of Array.isArray(items) ? items : []) {
    const loanId = Number(it && it.loan_id);
    const month = s(it && it.month).slice(0, 7);
    if (!loanId || !/^\d{4}-\d{2}$/.test(month)) continue;
    await db.prepare(
      `INSERT INTO preapproval_realtor_checkins (loan_id, last_checkin_month, last_checkin_week_of, added_on, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(loan_id) DO UPDATE SET
         last_checkin_month=excluded.last_checkin_month,
         last_checkin_week_of=excluded.last_checkin_week_of,
         added_on=COALESCE(excluded.added_on, added_on),
         updated_at=datetime('now')`
    ).bind(loanId, month, s(weekOf).slice(0, 10) || null, ymd(it.added_on) || null).run();
    saved += 1;
  }
  return saved;
}

export async function realtorCandidates(env) {
  const db = env.DB;
  const loans = await loadInScopeLoans(db);
  const ids = loans.map((l) => l.id);
  const [partners, touches, milestones, stage_events, calendar_events, notes] = await Promise.all([
    loadPartners(db, loans),
    loadRecentTouches(db, ids),
    loadMilestones(db, ids),
    loadStageEvents(db, ids),
    loadRecentCalendar(db),
    loadRecentNotes(db, ids),
  ]);
  await loadAddedAndCheckins(db, loans);
  return {
    ok: true,
    loans,
    partners,
    touches,
    milestones,
    stage_events,
    calendar_events,
    notes,
    missing_buyer_agents: loans.filter((l) => !l.buyer_agent_email && !Number(l.no_realtor)).map((l) => ({
      id: l.id, borrower_name: l.borrower_name, stage: l.stage, stage_label: l.stage_label, board_tab: l.board_tab,
    })),
  };
}

function cleanDraft(d) {
  const realtor_email = email(d && d.realtor_email);
  if (!realtor_email) return null;
  const loanIds = Array.isArray(d.loan_ids) ? d.loan_ids.map((n) => Number(n)).filter((n) => n > 0) : [];
  const source = s(d.source) === 'buyer_agent' ? 'buyer_agent' : 'referral_partner';
  return {
    realtor_email,
    realtor_name: s(d.realtor_name).slice(0, 160),
    realtor_company: s(d.realtor_company).slice(0, 160),
    source,
    needs_confirm: source === 'referral_partner' || d.needs_confirm ? 1 : 0,
    subject: s(d.subject).slice(0, 240),
    body: s(d.body).slice(0, 20000),
    loan_ids: JSON.stringify(loanIds),
    loan_count: loanIds.length || Number(d.loan_count) || 0,
  };
}

export async function applyRealtorUpdates(env, body = {}) {
  const weekOf = s(body.week_of).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekOf)) return { ok: false, error: 'week_of must be YYYY-MM-DD' };
  const drafts = (Array.isArray(body.drafts) ? body.drafts : []).map(cleanDraft).filter(Boolean);
  if (body.dry_run) {
    const checkins = Array.isArray(body.preapproval_checkins) ? body.preapproval_checkins : [];
    return {
      ok: true, dry_run: true, week_of: weekOf, draft_count: drafts.length,
      buyer_agent: drafts.filter((d) => d.source === 'buyer_agent').length,
      referral_partner: drafts.filter((d) => d.source === 'referral_partner').length,
      preapproval_checkins: checkins.length,
    };
  }
  const db = env.DB;
  let created = 0, updated = 0, skipped_dismissed = 0;
  for (const d of drafts) {
    const existing = await db.prepare(
      `SELECT id, dismissed_at, body FROM realtor_update_drafts WHERE week_of = ? AND realtor_email = ?`
    ).bind(weekOf, d.realtor_email).first();
    if (existing && existing.dismissed_at) { skipped_dismissed += 1; continue; }
    if (existing) {
      const bodyChanged = s(existing.body) !== d.body;
      // Never overwrite personal_note. If the generated body changed, drop a stale personalized version.
      await db.prepare(
        `UPDATE realtor_update_drafts SET realtor_name=?, realtor_company=?, source=?, needs_confirm=?,
           subject=?, body=?, loan_ids=?, loan_count=?, updated_at=datetime('now')` +
        (bodyChanged ? `, personalized_body = NULL, use_personalized = 0, personalized_at = NULL` : '') + `
         WHERE id=?`
      ).bind(d.realtor_name, d.realtor_company, d.source, d.needs_confirm, d.subject, d.body, d.loan_ids, d.loan_count, existing.id).run();
      updated += 1;
    } else {
      await db.prepare(
        `INSERT INTO realtor_update_drafts
           (week_of, realtor_email, realtor_name, realtor_company, source, needs_confirm, subject, body, loan_ids, loan_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
      ).bind(weekOf, d.realtor_email, d.realtor_name, d.realtor_company, d.source, d.needs_confirm, d.subject, d.body, d.loan_ids, d.loan_count).run();
      created += 1;
    }
  }
  const keep = drafts.map((d) => d.realtor_email);
  const pruned = await db.prepare(
    `UPDATE realtor_update_drafts SET dismissed_at = datetime('now')
     WHERE week_of = ? AND dismissed_at IS NULL
       AND lower(trim(realtor_email)) NOT IN (SELECT lower(trim(value)) FROM json_each(?))`
  ).bind(weekOf, JSON.stringify(keep)).run();
  const checkins_saved = await applyPreapprovalCheckins(db, weekOf, body.preapproval_checkins);
  const listed = await listRealtorUpdates(db);
  const missing = await listMissingBuyerAgents(db);
  return {
    ok: true, week_of: weekOf, created, updated, skipped_dismissed,
    pruned: Number(pruned && pruned.meta && pruned.meta.changes) || 0,
    draft_count: listed.length,
    buyer_agent: listed.filter((d) => d.source === 'buyer_agent').length,
    referral_partner: listed.filter((d) => d.source === 'referral_partner').length,
    missing_buyer_agent_count: missing.length,
    checkins_saved,
  };
}

export async function listRealtorUpdates(db) {
  const res = await db.prepare(
    `SELECT id, week_of, realtor_email, realtor_name, realtor_company, source, needs_confirm,
            subject, body, loan_ids, loan_count, created_at, updated_at,
            personal_note, personal_note_updated_at, personalized_body, personalized_at,
            COALESCE(use_personalized, 0) AS use_personalized
     FROM realtor_update_drafts
     WHERE dismissed_at IS NULL
       AND week_of >= date('now', '-6 days')
     ORDER BY needs_confirm DESC, lower(realtor_name), id`
  ).all();
  return ((res && res.results) || []).map((r) => {
    let loan_ids = [];
    try { loan_ids = JSON.parse(r.loan_ids || '[]'); } catch (_) { loan_ids = []; }
    return {
      ...r, loan_ids,
      needs_confirm: Number(r.needs_confirm) ? 1 : 0,
      personal_note: r.personal_note || '',
      personalized_body: r.personalized_body || '',
      use_personalized: Number(r.use_personalized) ? 1 : 0,
      active_body: Number(r.use_personalized) && r.personalized_body ? r.personalized_body : r.body,
    };
  });
}

export async function listMissingBuyerAgents(db) {
  const loans = await loadInScopeLoans(db);
  return loans.filter((l) => !l.buyer_agent_email && !Number(l.no_realtor)).map((l) => ({
    id: l.id,
    borrower_name: l.borrower_name,
    stage: l.stage,
    stage_label: l.stage_label,
    board_tab: l.board_tab,
    referral_name: l.referral_name,
  }));
}

export async function dismissRealtorUpdate(db, id) {
  const n = Number(id);
  if (!n) return { ok: false, error: 'Not found' };
  const r = await db.prepare(
    `UPDATE realtor_update_drafts SET dismissed_at = datetime('now') WHERE id = ? AND dismissed_at IS NULL`
  ).bind(n).run();
  if (!r || !r.meta || !r.meta.changes) return { ok: false, error: 'Not found' };
  return { ok: true, id: n };
}

export { IN_SCOPE_TABS };


const STAGE_DATE_KEYS = [
  'APPLICATION_INTAKE', 'QUALIFICATION', 'PREAPPROVED', 'LOAN_SETUP', 'DISCLOSURE_SENT',
  'UNDERWRITING_SUBMITTED', 'APPROVED_WITH_CONDITION', 'RE_SUBMITTAL', 'CLEAR_TO_CLOSE',
  'DOCS_OUT', 'DOCS_SIGNED', 'LOAN_FUNDED', 'BROKER_CHECK_RECEIVED', 'COMMISSION_PAID', 'SUSPENDED',
];

function ymd(v) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s(v));
  return m ? m[1] : '';
}

/** Pull Arive stage dates + checklist statuses from a Zap/Get Loan Details body. No PII. */
export function extractAriveMilestones(body) {
  if (!body || typeof body !== 'object') return null;
  const flat = Object.create(null);
  const walk = (o, pre) => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return;
    for (const [k, v] of Object.entries(o)) {
      const key = pre ? pre + '_' + k : k;
      if (v != null && typeof v === 'object' && !Array.isArray(v)) walk(v, key);
      else if (v != null && v !== '') flat[String(k).replace(/[^A-Za-z0-9]/g, '').toUpperCase()] = v;
      if (v != null && v !== '' && !flat[String(key).replace(/[^A-Za-z0-9]/g, '').toUpperCase()]) {
        flat[String(key).replace(/[^A-Za-z0-9]/g, '').toUpperCase()] = v;
      }
    }
  };
  walk(body, '');
  const stages = {};
  for (const st of STAGE_DATE_KEYS) {
    const d = ymd(flat[st] || flat[st + 'DATE'] || '');
    if (d) stages[st] = d;
  }
  const pick = (statusKeys, dateKeys) => {
    let status = '', date = '';
    for (const k of statusKeys) { if (flat[k] != null && s(flat[k])) { status = s(flat[k]).toUpperCase(); break; } }
    for (const k of dateKeys) { const d = ymd(flat[k]); if (d) { date = d; break; } }
    return status || date ? { status: status || '', date } : null;
  };
  const checklist = {};
  const ap = pick(['APPRAISALSTATUS'], ['APPRAISALDATE', 'KEYDATESAPPRAISALDELIVERYDATE', 'KEYDATESAPPRAISALORDEREDDATE']);
  const ti = pick(['TITLESTATUS'], ['TITLEDATE', 'KEYDATESTITLERECEIVEDDATE', 'KEYDATESTITLEORDEREDDATE']);
  const ho = pick(['HOISTATUS'], ['HOIDATE', 'KEYDATESHOIRECEIVEDDATE', 'KEYDATESHOIORDEREDDATE']);
  const cd = pick(['CDSTATUS'], ['CDDATE', 'KEYDATESINITIALCDSIGNEDDATE', 'KEYDATESRECENTCDSIGNEDDATE', 'KEYDATESINITIALCDSENTDATE']);
  if (ap) checklist.appraisal = ap;
  if (ti) checklist.title = ti;
  if (ho) checklist.hoi = ho;
  if (cd) checklist.cd = cd;
  const current_status = s(flat.CURRENTLOANSTATUSSTATUS || flat.CURRENTLOANSTATUS || '');
  const current_status_date = ymd(flat.CURRENTLOANSTATUSDATE || '');
  if (!Object.keys(stages).length && !Object.keys(checklist).length && !current_status) return null;
  return { stages, checklist, current_status, current_status_date };
}

export async function upsertLoanMilestones(db, loanId, miles, source = 'arive') {
  if (!db || !loanId || !miles) return 0;
  const stages = JSON.stringify(miles.stages || {});
  const checklist = JSON.stringify(miles.checklist || {});
  const r = await db.prepare(
    `INSERT INTO loan_arive_milestones (loan_id, stages_json, checklist_json, current_status, current_status_date, source, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(loan_id) DO UPDATE SET
       stages_json=excluded.stages_json, checklist_json=excluded.checklist_json,
       current_status=excluded.current_status, current_status_date=excluded.current_status_date,
       source=excluded.source, updated_at=datetime('now')`
  ).bind(Number(loanId), stages, checklist, miles.current_status || null, miles.current_status_date || null, source).run();
  return Number(r && r.meta && r.meta.changes) || 0;
}

export async function applyLoanMilestones(env, body = {}) {
  const items = Array.isArray(body.milestones) ? body.milestones : [];
  let upserted = 0, skipped = 0;
  for (const it of items) {
    const loanId = Number(it.loan_id || it.id);
    if (!loanId) { skipped += 1; continue; }
    const miles = {
      stages: it.stages && typeof it.stages === 'object' ? it.stages : {},
      checklist: it.checklist && typeof it.checklist === 'object' ? it.checklist : {},
      current_status: s(it.current_status),
      current_status_date: ymd(it.current_status_date),
    };
    upserted += await upsertLoanMilestones(env.DB, loanId, miles, s(it.source) || 'arive') ? 1 : 0;
  }
  return { ok: true, upserted, skipped, total: items.length };
}

async function loadMilestones(db, loanIds) {
  if (!loanIds.length) return [];
  const res = await db.prepare(
    `SELECT loan_id, stages_json, checklist_json, current_status, current_status_date
     FROM loan_arive_milestones WHERE loan_id IN (SELECT value FROM json_each(?))`
  ).bind(JSON.stringify(loanIds)).all();
  return ((res && res.results) || []).map((r) => {
    let stages = {}, checklist = {};
    try { stages = JSON.parse(r.stages_json || '{}') || {}; } catch (_) {}
    try { checklist = JSON.parse(r.checklist_json || '{}') || {}; } catch (_) {}
    return {
      loan_id: r.loan_id,
      stages,
      checklist,
      current_status: r.current_status || '',
      current_status_date: r.current_status_date || '',
    };
  });
}

async function loadStageEvents(db, loanIds) {
  if (!loanIds.length) return [];
  const res = await db.prepare(
    `SELECT loan_id, kind, old_value, new_value, created_at
     FROM loan_events
     WHERE kind IN ('stage', 'created', 'board') AND loan_id IN (SELECT value FROM json_each(?))
     ORDER BY created_at ASC`
  ).bind(JSON.stringify(loanIds)).all();
  return ((res && res.results) || []).map((e) => ({
    loan_id: e.loan_id,
    kind: e.kind || '',
    old_value: e.old_value || '',
    new_value: e.new_value || '',
    created_at: e.created_at || '',
  }));
}


const NOTE_MAX = 2000;
const PERSONALIZE_PER_DRAFT = 8;
const PERSONALIZE_PER_USER = 20;

function todayCT() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
}

async function getDraftRow(db, id) {
  const r = await db.prepare(
    `SELECT id, week_of, realtor_email, realtor_name, realtor_company, source, needs_confirm,
            subject, body, loan_ids, loan_count, created_at, updated_at,
            personal_note, personal_note_updated_at, personalized_body, personalized_at,
            COALESCE(use_personalized, 0) AS use_personalized,
            COALESCE(personalize_count, 0) AS personalize_count, personalize_count_on
     FROM realtor_update_drafts WHERE id = ? AND dismissed_at IS NULL`
  ).bind(Number(id)).first();
  if (!r) return null;
  let loan_ids = [];
  try { loan_ids = JSON.parse(r.loan_ids || '[]'); } catch (_) { loan_ids = []; }
  return {
    ...r, loan_ids,
    needs_confirm: Number(r.needs_confirm) ? 1 : 0,
    personal_note: r.personal_note || '',
    personalized_body: r.personalized_body || '',
    use_personalized: Number(r.use_personalized) ? 1 : 0,
    active_body: Number(r.use_personalized) && r.personalized_body ? r.personalized_body : r.body,
  };
}

export async function saveRealtorNote(db, id, note, userEmail) {
  const val = note == null ? '' : String(note).replace(/\r\n?/g, '\n').trim();
  if (val.length > NOTE_MAX) return { ok: false, error: `Personal notes are limited to ${NOTE_MAX} characters` };
  const r = await db.prepare(
    `UPDATE realtor_update_drafts SET personal_note = ?, personal_note_updated_at = datetime('now'),
       personal_note_updated_by = ? WHERE id = ? AND dismissed_at IS NULL`
  ).bind(val || null, userEmail ? String(userEmail).toLowerCase() : null, Number(id)).run();
  if (!r || !r.meta || !r.meta.changes) return { ok: false, error: 'Draft not found' };
  const row = await getDraftRow(db, id);
  return { ok: true, draft: row };
}

export async function setRealtorUsePersonalized(db, id, { use, text }) {
  const row = await getDraftRow(db, id);
  if (!row) return { ok: false, error: 'Draft not found' };
  const on = !!use;
  let body = row.personalized_body;
  if (on) {
    const next = text != null ? String(text).replace(/\r\n?/g, '\n').trim() : row.personalized_body;
    if (!next) return { ok: false, error: 'No personalized draft to use' };
    if (next.length > 20000) return { ok: false, error: 'Personalized draft is too long' };
    body = next;
    await db.prepare(
      `UPDATE realtor_update_drafts SET personalized_body = ?, use_personalized = 1, personalized_at = datetime('now')
       WHERE id = ? AND dismissed_at IS NULL`
    ).bind(body, Number(id)).run();
  } else {
    await db.prepare(
      `UPDATE realtor_update_drafts SET use_personalized = 0 WHERE id = ? AND dismissed_at IS NULL`
    ).bind(Number(id)).run();
  }
  return { ok: true, draft: await getDraftRow(db, id) };
}

export async function bumpRealtorPersonalizeCount(db, id, userEmail) {
  const day = todayCT();
  const row = await getDraftRow(db, id);
  if (!row) return { ok: false, error: 'Draft not found' };
  const draftCount = row.personalize_count_on === day ? Number(row.personalize_count) || 0 : 0;
  if (draftCount >= PERSONALIZE_PER_DRAFT) {
    return { ok: false, error: `You can personalize a draft ${PERSONALIZE_PER_DRAFT} times per day. Try again tomorrow.` };
  }
  const user = userEmail ? String(userEmail).toLowerCase() : '';
  if (user) {
    const u2 = await db.prepare(
      `SELECT COALESCE(SUM(personalize_count), 0) AS n FROM realtor_update_drafts
       WHERE personalize_count_on = ? AND lower(COALESCE(personal_note_updated_by, '')) = ?`
    ).bind(day, user).first();
    if (Number((u2 && u2.n) || 0) >= PERSONALIZE_PER_USER) {
      return { ok: false, error: `Daily personalize limit reached (${PERSONALIZE_PER_USER}). The Workers AI free allocation also resets at 6:00 PM CT.` };
    }
  }
  await db.prepare(
    `UPDATE realtor_update_drafts SET personalize_count = ?, personalize_count_on = ? WHERE id = ?`
  ).bind(draftCount + 1, day, Number(id)).run();
  return { ok: true, draft: await getDraftRow(db, id), remaining: PERSONALIZE_PER_DRAFT - draftCount - 1 };
}

export { getDraftRow, NOTE_MAX, PERSONALIZE_PER_DRAFT };
