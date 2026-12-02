/** D1 helpers for the team pipeline. */

import {
  TAB_STAGES,
  stagesForTab,
  isValidBoardTab,
  stageToTab,
  BOARD_TAB_LABELS,
  isTeamMatch,
  PIPELINE_STAGES,
  PIPELINE_STAGE_KEYS,
  isValidPipelineStage,
  effectivePipelineStage,
  autoPipelineStage,
} from './access.js';
import { TEAM } from './team.js';
import { dedupeClosedBoardLoans, normalizeAriveLoanId } from './closed_board.js';

/** D1 bind() rejects undefined — coerce to null. */
function d1Val(v) {
  return v === undefined ? null : v;
}

export const NOT_DELETED = `(deleted_at IS NULL OR trim(deleted_at) = '')`;
const NO_MANUAL = `(board_tab IS NULL OR trim(board_tab) = '')`;

/** SQL CASE that maps stage → auto tab (when board_tab is unset). */
function autoTabCaseExpr(stageCol = 'stage') {
  const inList = (arr) => arr.map((s) => `'${s}'`).join(',');
  return `CASE
    WHEN upper(COALESCE(${stageCol},'')) LIKE 'LOAN_SETUP%' THEN 'loan_setup'
    WHEN upper(COALESCE(${stageCol},'')) IN (${inList(TAB_STAGES.preapprovals)}) THEN 'preapprovals'
    WHEN upper(COALESCE(${stageCol},'')) IN (${inList(TAB_STAGES.in_process)}) THEN 'in_process'
    WHEN upper(COALESCE(${stageCol},'')) IN (${inList(TAB_STAGES.closed)}) THEN 'closed'
    ELSE 'applications'
  END`;
}

/** Effective tab: board_tab if set, else Arive stage mapping. */
export function effectiveTabCase() {
  return `CASE
    WHEN board_tab IS NOT NULL AND trim(board_tab) != '' THEN lower(trim(board_tab))
    ELSE ${autoTabCaseExpr('stage')}
  END`;
}

export async function getMeta(db, key) {
  if (!db || !key) return null;
  const row = await db.prepare('SELECT value FROM sync_meta WHERE key = ?').bind(key).first();
  return row ? row.value : null;
}

export async function setMeta(db, key, value) {
  if (!db || !key) return;
  await db
    .prepare(
      `INSERT INTO sync_meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .bind(key, value == null ? null : String(value))
    .run();
}

function likeEscape(s) {
  return String(s || '').replace(/[%_\\]/g, '\\$&');
}


/**
 * Short label + timestamp for the main board "Last Action" columns.
 * Prefer latest loan_notes row; fall back to Synced from Arive via updated_at.
 */
export function deriveLastAction(latestNoteBody, latestNoteAt, updatedAt) {
  const noteAt = latestNoteAt || null;
  const body = latestNoteBody != null ? String(latestNoteBody).trim() : '';
  if (body) {
    const lower = body.toLowerCase();
    let label;
    if (
      lower.startsWith('reminder drafted') ||
      lower.startsWith('application reminder') ||
      lower.includes('reminder drafted via mailto')
    ) {
      label = 'Application Reminder';
    } else if (lower.startsWith('text started')) {
      label = 'Text Started';
    } else if (lower.startsWith('broadcast email started')) {
      label = 'Broadcast Started';
    } else if (lower.startsWith('email started')) {
      label = 'Email Started';
    } else if (lower.startsWith('moved to ')) {
      label = body.length > 48 ? body.slice(0, 45) + '…' : body;
    } else if (lower.startsWith('manually added')) {
      label = 'Manual Add Loan';
    } else if (lower.startsWith('manually re-added') || lower.startsWith('manually undeleted')) {
      label = 'Undeleted / Re-Added';
    } else {
      const t = body.replace(/\s+/g, ' ');
      label = t.length > 40 ? t.slice(0, 37) + '…' : t;
    }
    return { last_action: label, last_action_at: noteAt };
  }
  if (updatedAt) {
    return { last_action: 'Synced from Arive', last_action_at: updatedAt };
  }
  return { last_action: null, last_action_at: null };
}


/** Tab counts for team-matched, non-deleted loans (board_tab overrides stage). */
export async function getSummary(db) {
  const empty = {
    referrals: 0,
    applications: 0,
    loan_setup: 0,
    hold: 0,
    refi: 0,
    preapprovals: 0,
    construction: 0,
    in_process: 0,
    closed: 0,
    dead: 0,
    other: 0,
    total: 0,
    lastWebhookAt: null,
  };
  if (!db) return empty;

  const rows = await db
    .prepare(
      `SELECT ${effectiveTabCase()} AS tab, COUNT(*) AS n
       FROM loans
       WHERE team_match = 1 AND ${NOT_DELETED}
       GROUP BY tab`
    )
    .all();

  const out = { ...empty };
  for (const r of rows.results || []) {
    const tab = String(r.tab || '').toLowerCase();
    const n = Number(r.n) || 0;
    out.total += n;
    if (tab === 'applications') out.applications += n;
    else if (tab === 'loan_setup') out.loan_setup += n;
    else if (tab === 'hold') out.hold += n;
    else if (tab === 'refi') out.refi += n;
    else if (tab === 'preapprovals') out.preapprovals += n;
    else if (tab === 'construction') out.construction += n;
    else if (tab === 'in_process') out.in_process += n;
    else if (tab === 'closed') out.closed += n;
    else if (tab === 'dead') out.dead += n;
    else {
      out.other += n;
      out.applications += n;
    }
  }

  out.lastWebhookAt = await getMeta(db, 'last_webhook_at');
  // Closed badge = board rows after hiding stubs that duplicate a real Arive closing.
  // Stubs themselves stay in D1 for Past Clients / anniversary / Action Items.
  try {
    const closed = await getLoans(db, { tab: 'closed', limit: 500 });
    const links = await listLoanVoucherLinks(db);
    const d = dedupeClosedBoardLoans(closed.loans || [], links);
    const hidden = Number(d.hidden_count) || 0;
    if (hidden > 0 && out.closed >= hidden) {
      out.closed = d.total;
      out.total = Math.max(0, (Number(out.total) || 0) - hidden);
    }
  } catch (_) { /* keep raw tab counts */ }
  return out;
}

/**
 * Search team loans across ALL tabs (borrower name, email, phone digits, property address/city, Arive ID).
 * Returns each loan with its effective_tab. Merged/deleted rows are excluded.
 */
export async function searchAllLoans(db, q, { limit = 60 } = {}) {
  const search = String(q || '').trim();
  if (!db || search.length < 2) return { loans: [], q: search };
  const like = '%' + likeEscape(search.toLowerCase()) + '%';
  const digits = search.replace(/\D+/g, '');
  const conds = [
    `lower(COALESCE(borrower_name,'')) LIKE ? ESCAPE '\\'`,
    `lower(COALESCE(borrower_email,'')) LIKE ? ESCAPE '\\'`,
    `lower(COALESCE(property_address,'') || ' ' || COALESCE(property_city,'') || ' ' || COALESCE(property_state,'') || ' ' || COALESCE(property_postal,'')) LIKE ? ESCAPE '\\'`,
    `lower(COALESCE(arive_loan_id,'')) LIKE ? ESCAPE '\\'`,
  ];
  const binds = [like, like, like, like];
  if (digits.length >= 3) {
    conds.push(`replace(replace(replace(replace(replace(replace(COALESCE(borrower_phone,''),'-',''),' ',''),'(',''),')',''),'.',''),'+','') LIKE ?`);
    binds.push('%' + digits + '%');
  }
  const sql = `SELECT loans.*, ${effectiveTabCase()} AS effective_tab
    FROM loans
    WHERE team_match = 1 AND ${NOT_DELETED} AND (${conds.join(' OR ')})
    ORDER BY datetime(COALESCE(updated_at, ingested_at)) DESC LIMIT ?`;
  binds.push(Math.min(Math.max(Number(limit) || 60, 1), 200));
  const rows = (await db.prepare(sql).bind(...binds).all()).results || [];
  return { loans: rows, q: search };
}

/** Saved Arive↔voucher links (loan_merges kind arive_voucher). */
export async function listLoanVoucherLinks(db) {
  try {
    return (await db.prepare(`SELECT keep_loan_id, voucher_id FROM loan_merges WHERE kind = 'arive_voucher'`).all()).results || [];
  } catch (_) {
    return [];
  }
}

/**
 * List team-matched loans for a tab.
 * board_tab overrides Arive stage when set. Hold/Refi/Dead/Construction are manual-only.
 * @param {string} tab applications|hold|refi|preapprovals|construction|loan_setup|in_process|closed|dead|referrals
 * @param {string} [q] borrower search
 */
export async function getLoans(db, { tab = 'applications', q = '', limit = 200 } = {}) {
  if (!db) return { loans: [], tab };
  const t = String(tab || '').toLowerCase();
  if (t === 'referrals') return { loans: [], tab: 'referrals' };

  const lim = Math.min(Math.max(Number(limit) || 200, 1), 500);
  const search = String(q || '').trim();

  let sql;
  const binds = [];

  if (t === 'loan_setup') {
    sql = `SELECT loans.*
           FROM loans
           WHERE team_match = 1 AND ${NOT_DELETED} AND (
             lower(trim(COALESCE(board_tab,''))) = ?
             OR (
               ${NO_MANUAL}
               AND upper(COALESCE(stage,'')) LIKE 'LOAN_SETUP%'
             )
           )`;
    binds.push(t);
  } else if (t === 'hold' || t === 'refi' || t === 'dead' || t === 'construction') {
    sql = `SELECT loans.*
           FROM loans
           WHERE team_match = 1 AND ${NOT_DELETED}
             AND lower(trim(board_tab)) = ?`;
    binds.push(t);
  } else if (t === 'applications') {
    const knownOther = [
      ...TAB_STAGES.preapprovals,
      ...TAB_STAGES.in_process,
      ...TAB_STAGES.closed,
    ];
    const placeholders = knownOther.map(() => '?').join(',');
    sql = `SELECT loans.*
           FROM loans
           WHERE team_match = 1 AND ${NOT_DELETED} AND (
             lower(trim(COALESCE(board_tab,''))) = 'applications'
             OR (
               ${NO_MANUAL}
               AND (
                 stage IN ('APPLICATION_INTAKE','QUALIFICATION')
                 OR stage IS NULL OR trim(stage) = ''
                 OR (
                  upper(stage) NOT LIKE 'LOAN_SETUP%'
                  AND upper(stage) NOT IN (${placeholders})
                )
               )
             )
           )`;
    binds.push(...knownOther.map((s) => s.toUpperCase()));
  } else {
    const stages = stagesForTab(t);
    if (!stages || !stages.length) return { loans: [], tab: t };
    const placeholders = stages.map(() => '?').join(',');
    sql = `SELECT loans.*
           FROM loans
           WHERE team_match = 1 AND ${NOT_DELETED} AND (
             lower(trim(COALESCE(board_tab,''))) = ?
             OR (
               ${NO_MANUAL}
               AND upper(COALESCE(stage,'')) IN (${placeholders})
             )
           )`;
    binds.push(t, ...stages.map((s) => s.toUpperCase()));
  }

  if (search) {
    sql += ` AND lower(COALESCE(borrower_name,'')) LIKE ? ESCAPE '\\'`;
    binds.push('%' + likeEscape(search.toLowerCase()) + '%');
  }

  sql += ` ORDER BY datetime(COALESCE(updated_at, ingested_at)) DESC LIMIT ?`;
  binds.push(lim);

  const res = await db.prepare(sql).bind(...binds).all();
  // loans is at 99 of D1's 100 result columns: latest note comes from a second query, never as extra columns on loans.*
  await attachLatestNotes(db, res.results || []);
  const loans = (res.results || []).map((row) => {
    const derived = deriveLastAction(row.latest_note, row.latest_note_at, row.updated_at || row.ingested_at);
    return {
      ...row,
      last_action: derived.last_action,
      last_action_at: derived.last_action_at,
    };
  });
  return { loans, tab: t };
}

const ARIVE_LOOKUP_COLS = 'id, arive_loan_id, team_match, deleted_at, board_tab, lo_email, loa_email, processor_email';

export async function findLoanByAriveId(db, ariveLoanId) {
  if (!db || !ariveLoanId) return null;
  const raw = String(ariveLoanId).trim();
  if (!raw) return null;
  let row = await db.prepare(`SELECT ${ARIVE_LOOKUP_COLS} FROM loans WHERE arive_loan_id = ?`).bind(raw).first();
  if (row) return row;
  const norm = normalizeAriveLoanId(raw);
  if (norm && norm !== raw) {
    row = await db.prepare(`SELECT ${ARIVE_LOOKUP_COLS} FROM loans WHERE arive_loan_id = ?`).bind(norm).first();
    if (row) return row;
  }
  // Same loan number stored with spaces or dashes (backfill vs Status Updated zap).
  if (norm && /^\d+$/.test(norm)) {
    row = await db
      .prepare(
        `SELECT ${ARIVE_LOOKUP_COLS} FROM loans
         WHERE arive_loan_id NOT LIKE 'voucher:%' AND arive_loan_id NOT LIKE 'import:%'
           AND replace(replace(trim(arive_loan_id), ' ', ''), '-', '') = ?`
      )
      .bind(norm)
      .first();
    if (row) return row;
  }
  return null;
}

export async function getLoanById(db, id) {
  if (!db || id == null) return null;
  const loan = await db
    .prepare(`SELECT * FROM loans WHERE id = ? AND ${NOT_DELETED}`)
    .bind(Number(id))
    .first();
  return loan || null;
}


/** Audit-note body for a board_tab move. */
export function boardMoveNoteBody(boardTab) {
  if (boardTab == null || String(boardTab).trim() === '') {
    return 'Moved to Auto (Arive Stage)';
  }
  const t = String(boardTab).trim().toLowerCase();
  const label = BOARD_TAB_LABELS[t] || t;
  return `Moved to ${label}`;
}

export async function setBoardTab(db, id, boardTab) {
  if (!db || id == null) return { ok: false, error: 'Missing id' };
  let value = null;
  if (boardTab != null && String(boardTab).trim() !== '') {
    const t = String(boardTab).trim().toLowerCase();
    if (!isValidBoardTab(t)) return { ok: false, error: 'Invalid board_tab' };
    value = t;
  }
  const now = new Date().toISOString();
  const result = await db
    .prepare(
      `UPDATE loans SET board_tab = ?, updated_at = ?
       WHERE id = ? AND ${NOT_DELETED}`
    )
    .bind(value, now, Number(id))
    .run();
  if (!result.meta?.changes) return { ok: false, error: 'Loan not found' };
  const loan = await getLoanById(db, id);
  return { ok: true, loan, board_tab: value, effective_tab: loan ? (value || stageToTab(loan.stage)) : value };
}

export async function setPipelineStage(db, id, pipelineStage) {
  const loan = await getLoanById(db, id);
  if (!loan) return { ok: false, error: 'Loan not found' };
  let value = null;
  if (pipelineStage != null && String(pipelineStage).trim() !== '') {
    let t = String(pipelineStage).trim().toLowerCase();
    // Legacy aliases
    if (t === 'underwriting' || t === 'processing_handoff' || t === 'processing') {
      t = 'processing_underwriting';
    }
    if (!isValidPipelineStage(t) || t === '') {
      return { ok: false, error: 'Invalid pipeline_stage' };
    }
    value = t;
  }
  const now = new Date().toISOString();
  await db
    .prepare(`UPDATE loans SET pipeline_stage = ?, updated_at = ? WHERE id = ? AND ${NOT_DELETED}`)
    .bind(value, now, id)
    .run();
  const updated = await getLoanById(db, id);
  const effTab = updated
    ? (updated.board_tab && String(updated.board_tab).trim()
        ? String(updated.board_tab).trim().toLowerCase()
        : stageToTab(updated.stage))
    : null;
  const effective = updated
    ? effectivePipelineStage(updated.pipeline_stage, effTab, updated.stage, updated.estimated_funding_date)
    : null;
  return {
    ok: true,
    loan: updated,
    pipeline_stage: value,
    effective_pipeline_stage: effective,
  };
}

export function pipelineMoveNoteBody(pipelineStage) {
  if (pipelineStage == null || pipelineStage === '') return 'Moved Pipeline Stage To Auto';
  const found = PIPELINE_STAGES.find((s) => s.key === pipelineStage);
  const label = found ? found.label : pipelineStage;
  return 'Moved Pipeline Stage To ' + label;
}

/** All team loans for the Pipeline board, with effective_pipeline_stage computed. */
export async function getPipelineBoard(db, { q = '', limit = 400 } = {}) {
  if (!db) return { stages: PIPELINE_STAGES, columns: {}, loans: [], total: 0 };
  const like = q ? `%${likeEscape(q)}%` : null;
  let sql = `SELECT * FROM loans
    WHERE team_match = 1 AND ${NOT_DELETED}`;
  const binds = [];
  if (like) {
    sql += ` AND (
      borrower_name LIKE ? ESCAPE '\\' OR arive_loan_id LIKE ? ESCAPE '\\'
      OR property_city LIKE ? ESCAPE '\\' OR property_address LIKE ? ESCAPE '\\'
    )`;
    binds.push(like, like, like, like);
  }
  sql += ` ORDER BY updated_at DESC LIMIT ?`;
  binds.push(Math.min(Number(limit) || 400, 500));
  const rows = (await db.prepare(sql).bind(...binds).all()).results || [];

  const columns = {};
  for (const s of PIPELINE_STAGES) columns[s.key] = [];
  const offFlow = [];
  const loans = [];

  for (const L of rows) {
    const boardTab =
      L.board_tab && String(L.board_tab).trim()
        ? String(L.board_tab).trim().toLowerCase()
        : stageToTab(L.stage);
    const eff = effectivePipelineStage(L.pipeline_stage, boardTab, L.stage, L.estimated_funding_date);
    const enriched = {
      ...L,
      effective_tab: boardTab,
      effective_pipeline_stage: eff,
      pipeline_stage_manual: !!(L.pipeline_stage && String(L.pipeline_stage).trim()),
    };
    loans.push(enriched);
    if (!eff) {
      // Hold / Refi / Dead / already Closed (funded) stay off the Kanban
      offFlow.push(enriched);
      continue;
    }
    if (columns[eff]) columns[eff].push(enriched);
    else columns.application.push(enriched);
  }

  return {
    stages: PIPELINE_STAGES,
    columns,
    off_flow: offFlow,
    loans,
    total: loans.length,
  };
}


export async function softDeleteLoan(db, id) {
  if (!db || id == null) return { ok: false, error: 'Missing id' };
  const now = new Date().toISOString();
  const result = await db
    .prepare(
      `UPDATE loans SET deleted_at = ?, updated_at = ?
       WHERE id = ? AND ${NOT_DELETED}`
    )
    .bind(now, now, Number(id))
    .run();
  if (!result.meta?.changes) return { ok: false, error: 'Loan not found' };
  return { ok: true, deleted_at: now };
}

export async function listNotes(db, loanId) {
  if (!db || loanId == null) return [];
  const res = await db
    .prepare(
      `SELECT id, loan_id, arive_loan_id, body, author_email, created_at
       FROM loan_notes WHERE loan_id = ?
       ORDER BY datetime(created_at) DESC LIMIT 100`
    )
    .bind(Number(loanId))
    .all();
  return res.results || [];
}

export async function addNote(db, { loanId, body, authorEmail, kind = 'edit' }) {
  if (!db || loanId == null) return { ok: false, error: 'Missing loan id' };
  const text = String(body || '').trim();
  if (!text) return { ok: false, error: 'Note body required' };
  if (text.length > 4000) return { ok: false, error: 'Note too long (max 4000)' };

  const loan = await getLoanById(db, loanId);
  if (!loan) return { ok: false, error: 'Loan not found' };

  const now = new Date().toISOString();
  const result = await db
    .prepare(
      `INSERT INTO loan_notes (loan_id, arive_loan_id, body, author_email, created_at, kind)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(
      Number(loanId),
      loan.arive_loan_id || null,
      text,
      authorEmail ? String(authorEmail).toLowerCase() : null,
      now,
      ['note', 'edit', 'email', 'move', 'tracker', 'system'].includes(kind) ? kind : 'edit'
    )
    .run();

  return {
    ok: true,
    note: {
      id: result.meta?.last_row_id || null,
      loan_id: Number(loanId),
      arive_loan_id: loan.arive_loan_id || null,
      body: text,
      author_email: authorEmail ? String(authorEmail).toLowerCase() : null,
      created_at: now,
    },
  };
}

export async function upsertLoan(db, loan) {
  const existing = await findLoanByAriveId(db, loan.arive_loan_id);
  const now = new Date().toISOString();
  const v = (x) => {
    if (x === undefined || x === null) return null;
    if (typeof x === 'string' && !x.trim()) return null;
    return x;
  };
  const incomingId = String(loan.arive_loan_id);
  const row = {
    // Keep the stored id on an existing row so a later zap with a different
    // format does not fork a duplicate; new rows store the normalized id.
    arive_loan_id: existing && existing.arive_loan_id ? existing.arive_loan_id : (normalizeAriveLoanId(incomingId) || incomingId),
    sys_guid: v(loan.sys_guid),
    borrower_name: v(loan.borrower_name),
    borrower_email: v(loan.borrower_email),
    borrower_phone: v(loan.borrower_phone),
    stage: v(loan.stage),
    stage_date: v(loan.stage_date),
    loan_purpose: v(loan.loan_purpose),
    mortgage_type: v(loan.mortgage_type),
    base_loan_amount: v(loan.base_loan_amount),
    purchase_price: v(loan.purchase_price),
    property_address: v(loan.property_address),
    property_city: v(loan.property_city),
    property_state: v(loan.property_state),
    property_postal: v(loan.property_postal),
    lo_email: v(loan.lo_email),
    loa_email: v(loan.loa_email),
    processor_email: v(loan.processor_email),
    lo_name: v(loan.lo_name),
    loa_name: v(loan.loa_name),
    processor_name: v(loan.processor_name),
    referral_name: v(loan.referral_name),
    referral_email: v(loan.referral_email),
    referral_phone: v(loan.referral_phone),
    referral_company: v(loan.referral_company),
    deep_link_url: v(loan.deep_link_url),
    preapproval_expiry: v(loan.preapproval_expiry),
    estimated_funding_date: v(loan.estimated_funding_date),
    team_match: loan.team_match ? 1 : 0,
    event_type: v(loan.event_type),
    created_at: v(loan.created_at) || now,
    updated_at: v(loan.updated_at) || now,
  };

  if (existing) {
    // Zap payloads often omit LOA/processor — COALESCE keeps stored emails.
    // Recompute team_match from the emails that will actually land, not the sparse payload.
    const effLo = row.lo_email || existing.lo_email;
    const effLoa = row.loa_email || existing.loa_email;
    const effProc = row.processor_email || existing.processor_email;
    row.team_match = isTeamMatch(effLo, effLoa, effProc) ? 1 : 0;
    // Preserve board_tab (incl. dead/hold/refi) — never overwrite it on Zap upsert.
    // Clear deleted_at for legacy soft-deletes; dead loans stay on Dead via board_tab.
    const merged = await mergeBorrowerContact(db, existing.id, row, !!(loan && loan.__contactSource === 'arive'));
    row.borrower_name = merged.borrower_name;
    row.borrower_email = merged.borrower_email;
    row.borrower_phone = merged.borrower_phone;
    const args = [
      row.sys_guid,
      row.borrower_name,
      row.borrower_email,
      row.borrower_phone,
      row.stage,
      row.stage_date,
      row.loan_purpose,
      row.mortgage_type,
      row.base_loan_amount,
      row.purchase_price,
      row.property_address,
      row.property_city,
      row.property_state,
      row.property_postal,
      row.lo_email,
      row.loa_email,
      row.processor_email,
      row.lo_name,
      row.loa_name,
      row.processor_name,
      row.referral_name,
      row.referral_email,
      row.referral_phone,
      row.referral_company,
      row.deep_link_url,
      row.preapproval_expiry,
      row.estimated_funding_date,
      row.team_match,
      row.event_type,
      row.created_at,
      row.updated_at,
      now,
      row.arive_loan_id,
    ].map(v);
    await db
      .prepare(
        `UPDATE loans SET
          sys_guid = COALESCE(?, sys_guid),
          borrower_name = ?,
          borrower_email = ?,
          borrower_phone = ?,
          stage = COALESCE(?, stage),
          stage_date = COALESCE(?, stage_date),
          loan_purpose = COALESCE(?, loan_purpose),
          mortgage_type = COALESCE(?, mortgage_type),
          base_loan_amount = COALESCE(?, base_loan_amount),
          purchase_price = COALESCE(?, purchase_price),
          property_address = COALESCE(?, property_address),
          property_city = COALESCE(?, property_city),
          property_state = COALESCE(?, property_state),
          property_postal = COALESCE(?, property_postal),
          lo_email = COALESCE(?, lo_email),
          loa_email = COALESCE(?, loa_email),
          processor_email = COALESCE(?, processor_email),
          lo_name = COALESCE(?, lo_name),
          loa_name = COALESCE(?, loa_name),
          processor_name = COALESCE(?, processor_name),
          referral_name = COALESCE(?, referral_name), -- blank Arive never wipes stored
          referral_email = COALESCE(?, referral_email),
          referral_phone = COALESCE(?, referral_phone),
          referral_company = COALESCE(?, referral_company),
          deep_link_url = COALESCE(?, deep_link_url),
          preapproval_expiry = COALESCE(?, preapproval_expiry),
          estimated_funding_date = COALESCE(?, estimated_funding_date),
          team_match = ?,
          event_type = COALESCE(?, event_type),
          created_at = COALESCE(?, created_at),
          updated_at = COALESCE(?, ?),
          deleted_at = CASE WHEN merged_into_id IS NOT NULL THEN deleted_at ELSE NULL END
        WHERE arive_loan_id = ?`
      )
      .bind(...args)
      .run();
    await applyClosingLender(db, row.arive_loan_id, loan);
    await setBorrowerSources(db, existing.id, merged.sources);
    if (row.stage && String(row.stage).toUpperCase() !== String(existing.stage || '').toUpperCase() && String(row.event_type || '') !== 'backfill') {
      await recordLoanEvent(db, { loanId: existing.id, kind: 'stage', oldValue: existing.stage || null, newValue: row.stage, source: 'arive', actor: 'Arive' });
    }
    return { action: 'updated', id: existing.id };
  }

  const insertArgs = [
    row.arive_loan_id,
    row.sys_guid,
    row.borrower_name,
    row.borrower_email,
    row.borrower_phone,
    row.stage,
    row.stage_date,
    row.loan_purpose,
    row.mortgage_type,
    row.base_loan_amount,
    row.purchase_price,
    row.property_address,
    row.property_city,
    row.property_state,
    row.property_postal,
    row.lo_email,
    row.loa_email,
    row.processor_email,
    row.lo_name,
    row.loa_name,
    row.processor_name,
    row.referral_name,
    row.referral_email,
    row.referral_phone,
    row.referral_company,
    row.deep_link_url,
    row.preapproval_expiry,
    row.estimated_funding_date,
    row.team_match,
    row.event_type,
    row.created_at,
    row.updated_at,
    now,
  ].map(v);

  const result = await db
    .prepare(
      `INSERT INTO loans (
        arive_loan_id, sys_guid, borrower_name, borrower_email, borrower_phone,
        stage, stage_date, loan_purpose, mortgage_type, base_loan_amount, purchase_price,
        property_address, property_city, property_state, property_postal,
        lo_email, loa_email, processor_email, lo_name, loa_name, processor_name,
        referral_name, referral_email, referral_phone, referral_company,
        deep_link_url, preapproval_expiry, estimated_funding_date,
        team_match, event_type, created_at, updated_at, ingested_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .bind(...insertArgs)
    .run();

  await applyClosingLender(db, row.arive_loan_id, loan);
  if (loan && loan.__contactSource === 'arive' && result.meta?.last_row_id) {
    await setBorrowerSources(db, result.meta.last_row_id, {
      name: row.borrower_name ? 'arive' : undefined,
      email: row.borrower_email ? 'arive' : undefined,
      phone: row.borrower_phone ? 'arive' : undefined,
    });
  }
  if (result.meta?.last_row_id && String(row.event_type || '') !== 'backfill') {
    await recordLoanEvent(db, { loanId: result.meta.last_row_id, kind: 'created', newValue: row.stage || null, source: 'arive', actor: 'Arive' });
  }
  return { action: 'inserted', id: result.meta?.last_row_id || null };
}

/** Loan Updates history (stage changes, new loans, manual board moves). Never throws. */
export async function recordLoanEvent(db, { loanId, kind, oldValue = null, newValue = null, source = null, actor = null }) {
  if (!db || !loanId) return;
  try {
    await db.prepare(`INSERT INTO loan_events (loan_id, kind, old_value, new_value, source, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(Number(loanId), String(kind), oldValue != null ? String(oldValue).slice(0, 80) : null, newValue != null ? String(newValue).slice(0, 80) : null, source, actor ? String(actor).toLowerCase().slice(0, 120) : null, new Date().toISOString()).run();
  } catch (_) { /* history only */ }
}

function nameTokens(n) {
  return String(n || '').toLowerCase().replace(/&/g, ' ').split(/\s+/).filter(Boolean);
}

/**
 * Borrower contact merge for Zapier/Arive upserts.
 * - manual (drawer-edited) values always win
 * - blank incoming never wipes
 * - a first-name-only (or shorter, subset) stored name is upgraded to Arive's fuller name,
 *   and a fuller stored name is never downgraded to a subset (e.g. "Mark Samplestad" vs "Mark & Abigail Samplestad")
 */
export function mergeBorrowerFields(cur, row, fromArive) {
  cur = cur || {};
  const blank = (x) => x == null || (typeof x === 'string' && !x.trim());
  const out = { sources: {} };
  // name
  const curName = blank(cur.borrower_name) ? null : String(cur.borrower_name).trim();
  const inName = blank(row.borrower_name) ? null : String(row.borrower_name).trim();
  if (cur.borrower_name_source === 'manual' || !inName) out.borrower_name = curName;
  else if (!curName) out.borrower_name = inName;
  else {
    const ct = nameTokens(curName), it = nameTokens(inName);
    const inIsSubset = it.length < ct.length && it.every((t) => ct.includes(t));
    out.borrower_name = inIsSubset ? curName : inName;
  }
  if (fromArive && inName && cur.borrower_name_source !== 'manual' && out.borrower_name === inName) out.sources.name = 'arive';
  for (const f of ['email', 'phone']) {
    const k = 'borrower_' + f;
    const c = blank(cur[k]) ? null : cur[k];
    const n = blank(row[k]) ? null : row[k];
    if (cur[k + '_source'] === 'manual' || !n) out[k] = c;
    else {
      out[k] = n;
      if (fromArive) out.sources[f] = 'arive';
    }
  }
  return out;
}

async function mergeBorrowerContact(db, loanId, row, fromArive) {
  let cur = null;
  try {
    cur = await db
      .prepare('SELECT borrower_name, borrower_email, borrower_phone, borrower_name_source, borrower_email_source, borrower_phone_source FROM loans WHERE id = ?')
      .bind(loanId)
      .first();
  } catch (_) {
    cur = await db.prepare('SELECT borrower_name, borrower_email, borrower_phone FROM loans WHERE id = ?').bind(loanId).first();
  }
  return mergeBorrowerFields(cur, row, fromArive);
}

async function setBorrowerSources(db, loanId, src) {
  if (!src || loanId == null) return;
  const sets = [];
  const binds = [];
  for (const f of ['name', 'email', 'phone']) {
    if (src[f]) { sets.push(`borrower_${f}_source = CASE WHEN COALESCE(borrower_${f}_source,'') = 'manual' THEN 'manual' ELSE ? END`); binds.push(src[f]); }
  }
  if (!sets.length) return;
  try {
    await db.prepare(`UPDATE loans SET ${sets.join(', ')} WHERE id = ?`).bind(...binds, loanId).run();
  } catch (_) {
    /* columns missing before migration 013 */
  }
}

/**
 * Zapier/Arive Est. Closing + Lender. Manual values (set in the Open drawer) always win;
 * blank payload values never wipe what is stored.
 */
async function applyClosingLender(db, ariveLoanId, loan) {
  const d = loan && loan.est_closing_date ? String(loan.est_closing_date).slice(0, 10) : null;
  const l = loan && loan.lender ? String(loan.lender).trim().slice(0, 200) || null : null;
  if (!d && !l) return;
  try {
    await db
      .prepare(
        `UPDATE loans SET
          est_closing_date = CASE WHEN COALESCE(est_closing_source,'') = 'manual' THEN est_closing_date ELSE COALESCE(?1, est_closing_date) END,
          est_closing_source = CASE WHEN COALESCE(est_closing_source,'') = 'manual' THEN 'manual' WHEN ?1 IS NOT NULL THEN 'arive' ELSE est_closing_source END,
          lender = CASE WHEN COALESCE(lender_source,'') = 'manual' THEN lender ELSE COALESCE(?2, lender) END,
          lender_source = CASE WHEN COALESCE(lender_source,'') = 'manual' THEN 'manual' WHEN ?2 IS NOT NULL THEN 'arive' ELSE lender_source END
        WHERE arive_loan_id = ?3`
      )
      .bind(d, l, String(ariveLoanId))
      .run();
  } catch (_) {
    /* columns missing before migration 011 — ignore */
  }
}


/** Arive deep link base: https://<ARIVE_SUBDOMAIN>.myarive.com/app/loans (subdomain from config). */
function ariveDeepLinkBase() {
  return `https://${TEAM.arive}.myarive.com/app/loans`;
}

/**
 * Manually add / undelete a loan by Arive ID for the board.
 * Defaults team contacts so team_match=1. Does not call Arive API
 * (Zapier Get Loan Details was Forbidden; enrich later via webhooks).
 */
export async function addManualLoan(db, { ariveLoanId, borrowerName, borrowerEmail } = {}) {
  const id = String(ariveLoanId || '').trim();
  if (!id) return { ok: false, error: 'Arive Loan ID required' };
  if (id.length > 64) return { ok: false, error: 'Arive Loan ID too long' };

  const name = borrowerName != null && String(borrowerName).trim() ? String(borrowerName).trim() : null;
  const emailRaw = borrowerEmail != null && String(borrowerEmail).trim() ? String(borrowerEmail).trim() : null;
  if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
    return { ok: false, error: 'Invalid borrower email' };
  }

  const existing = await findLoanByAriveId(db, id);
  const deepLink = `${ariveDeepLinkBase()}/${encodeURIComponent(id)}`;
  const result = await upsertLoan(db, {
    arive_loan_id: id,
    borrower_name: name,
    borrower_email: emailRaw ? emailRaw.toLowerCase() : null,
    // Only set Application Intake for brand-new stubs; preserve stage on existing
    stage: existing ? null : 'APPLICATION_INTAKE',
    deep_link_url: deepLink,
    lo_email: TEAM.lo.email,
    loa_email: TEAM.loa.email,
    processor_email: TEAM.processor.email,
    lo_name: TEAM.lo.name,
    loa_name: TEAM.loa.name,
    processor_name: TEAM.processor.name,
    team_match: 1,
    event_type: 'manual_add',
  });

  // Force team_match=1 + deep link + clear deleted even if COALESCE left older values odd
  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE loans SET
         team_match = 1,
         deep_link_url = COALESCE(deep_link_url, ?),
         lo_email = COALESCE(lo_email, ?),
         loa_email = COALESCE(loa_email, ?),
         processor_email = COALESCE(processor_email, ?),
         lo_name = COALESCE(lo_name, ?),
         loa_name = COALESCE(loa_name, ?),
         processor_name = COALESCE(processor_name, ?),
         deleted_at = NULL,
         updated_at = ?
       WHERE arive_loan_id = ?`
    )
    .bind(deepLink, TEAM.lo.email, TEAM.loa.email, TEAM.processor.email, TEAM.lo.name, TEAM.loa.name, TEAM.processor.name, now, id)
    .run();

  if (name || emailRaw) {
    await db
      .prepare(
        `UPDATE loans SET
           borrower_name = COALESCE(?, borrower_name),
           borrower_email = COALESCE(?, borrower_email),
           updated_at = ?
         WHERE arive_loan_id = ?`
      )
      .bind(name, emailRaw ? emailRaw.toLowerCase() : null, now, id)
      .run();
  }

  const loanId = result.id;
  const loan = loanId
    ? await getLoanById(db, loanId)
    : await db.prepare('SELECT * FROM loans WHERE arive_loan_id = ?').bind(id).first();

  return {
    ok: true,
    action: result.action,
    loan,
    enrichment: 'stub',
    note:
      'Arive Direct / Zapier Get Loan Details enrichment is unavailable (Forbidden). Stub created; webhooks can enrich later.',
  };
}

/** Update borrower contact fields (detail edit + reminder email prompt). */
export async function updateLoanBorrower(
  db,
  loanId,
  { borrowerEmail, borrowerName, borrowerPhone, referralName, estClosingDate, lender } = {}
) {
  if (!db || loanId == null) return { ok: false, error: 'Missing loan id' };
  const loan = await getLoanById(db, loanId);
  if (!loan) return { ok: false, error: 'Loan not found' };

  const sets = [];
  const binds = [];
  const changes = [];

  if (borrowerName !== undefined) {
    const n = String(borrowerName || '').trim() || null;
    const prev = loan.borrower_name || null;
    if (n !== prev) {
      sets.push('borrower_name = ?', 'borrower_name_source = ?');
      binds.push(n, n ? 'manual' : null);
      changes.push(
        prev
          ? 'Borrower name updated from "' + prev + '" to "' + (n || '(cleared)') + '"'
          : 'Borrower name set to "' + n + '"'
      );
    }
  }
  if (borrowerEmail !== undefined) {
    const e = String(borrowerEmail || '').trim();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
      return { ok: false, error: 'Invalid borrower email' };
    }
    const next = e ? e.toLowerCase() : null;
    const prev = loan.borrower_email || null;
    if (next !== prev) {
      sets.push('borrower_email = ?', 'borrower_email_source = ?');
      binds.push(next, next ? 'manual' : null);
      changes.push(next ? 'Borrower email updated' : 'Borrower email cleared');
    }
  }
  if (borrowerPhone !== undefined) {
    const p = String(borrowerPhone || '').trim() || null;
    const prev = loan.borrower_phone || null;
    if (p !== prev) {
      sets.push('borrower_phone = ?', 'borrower_phone_source = ?');
      binds.push(p, p ? 'manual' : null);
      changes.push(p ? 'Borrower phone updated' : 'Borrower phone cleared');
    }
  }
  if (referralName !== undefined) {
    const n = String(referralName || '').trim() || null;
    if (n && n.length > 200) return { ok: false, error: 'Referral name too long' };
    const prev = loan.referral_name || null;
    if (n !== prev) {
      sets.push('referral_name = ?');
      binds.push(n);
      changes.push(
        prev
          ? 'Referral partner updated from "' + prev + '" to "' + (n || '(cleared)') + '"'
          : 'Referral partner set to "' + n + '"'
      );
    }
  }
  if (estClosingDate !== undefined) {
    const raw = String(estClosingDate || '').trim();
    let d = null;
    if (raw) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw) || null;
      const m2 = m ? null : /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(raw);
      if (m) d = raw;
      else if (m2) d = m2[3] + '-' + m2[1].padStart(2, '0') + '-' + m2[2].padStart(2, '0');
      else return { ok: false, error: 'Invalid Est. Closing Date (use MM-DD-YYYY)' };
      const mo = Number(d.slice(5, 7)), dy = Number(d.slice(8, 10));
      if (mo < 1 || mo > 12 || dy < 1 || dy > 31) return { ok: false, error: 'Invalid Est. Closing Date (use MM-DD-YYYY)' };
    }
    const prev = loan.est_closing_date || null;
    if (d !== prev || (d && loan.est_closing_source !== 'manual')) {
      sets.push('est_closing_date = ?', 'est_closing_source = ?');
      binds.push(d, d ? 'manual' : null);
      const fmt = (x) => x.slice(5, 7) + '-' + x.slice(8, 10) + '-' + x.slice(0, 4);
      if (d !== prev) changes.push(d ? 'Est. closing date set to ' + fmt(d) : 'Est. closing date cleared');
    }
  }
  if (lender !== undefined) {
    const n = String(lender || '').trim() || null;
    if (n && n.length > 200) return { ok: false, error: 'Lender name too long' };
    const prev = loan.lender || null;
    if (n !== prev || (n && loan.lender_source !== 'manual')) {
      sets.push('lender = ?', 'lender_source = ?');
      binds.push(n, n ? 'manual' : null);
      if (n !== prev) changes.push(n ? 'Lender set to "' + n + '"' : 'Lender cleared');
    }
  }
  if (!sets.length) {
    return { ok: true, loan, unchanged: true, changes: [] };
  }

  const now = new Date().toISOString();
  sets.push('updated_at = ?');
  binds.push(now, Number(loanId));
  await db
    .prepare(`UPDATE loans SET ${sets.join(', ')} WHERE id = ? AND ${NOT_DELETED}`)
    .bind(...binds)
    .run();

  const updated = await getLoanById(db, loanId);
  return { ok: true, loan: updated, changes };
}

/**
 * Incomplete-application reminder. Written in the assistant's voice; the sender only swaps what has to change:
 * Assistant (default): text as written. Loan officer: first person from the LO (no "I work with <LO>", "my application link").
 * Processor / others: "I'm <First> with <Company>, and I work with <LO>." Closing follows the sender, no typed name.
 * `sender` = { key, first, name, closing } from senders.js (older callers may pass a display name string).
 */
export function buildReminderTemplate(loan, sender) {
  const rawName = String(loan?.borrower_name || '').trim();
  let first = 'there';
  if (rawName) {
    first = rawName.split(/\s+/)[0];
    first = first.charAt(0).toUpperCase() + first.slice(1);
  }
  const snd = sender && typeof sender === 'object' ? sender : { key: 'assistant', first: TEAM.loa.first, name: sender || TEAM.loa.name, closing: 'Thank you!' };
  // The loan officer's online-application (POS) link, from the APPLY_URL setting.
  const appLink = TEAM.applyUrl;
  const subject = `Your loan application with ${TEAM.company}`;
  let body;
  if (snd.key === 'officer') {
    body =
      `Hi ${first},\n\n` +
      `I wanted to reach out because it looks like your loan application hasn't been completed yet.\n\n` +
      `If you're ready to finish it, you can use my application link below:\n\n` +
      `${appLink}\n\n` +
      `If you have any questions along the way or aren't sure what information is needed, just reply to this email. ` +
      `I'd be happy to help.\n\n` +
      snd.closing;
  } else {
    body =
      `Hi ${first},\n\n` +
      `I'm ${snd.first || TEAM.loa.first} with ${TEAM.company}, and I work with ${TEAM.lo.name}. ` +
      `I wanted to reach out because it looks like your loan application hasn't been completed yet.\n\n` +
      `If you're ready to finish it, you can use ${TEAM.lo.first}'s application link below:\n\n` +
      `${appLink}\n\n` +
      `If you have any questions along the way or aren't sure what information is needed, just reply to this email. ` +
      `${TEAM.lo.first} or I would be happy to help.\n\n` +
      snd.closing;
  }
  const to = String(loan?.borrower_email || '').trim().toLowerCase();
  const mailto =
    to &&
    `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return { to, subject, body, mailto_url: mailto || null, sender: snd.name, sender_key: snd.key, closing: snd.closing, app_link: appLink };
}

export async function logWebhookEvent(db, evt) {
  if (!db) return;
  await db
    .prepare(
      `INSERT INTO webhook_events (event_type, arive_loan_id, team_match, action, raw_hash, payload_preview)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(
      evt.event_type != null ? evt.event_type : null,
      evt.arive_loan_id != null ? evt.arive_loan_id : null,
      evt.team_match ? 1 : 0,
      evt.action != null ? evt.action : null,
      evt.raw_hash != null ? evt.raw_hash : null,
      evt.payload_preview != null ? evt.payload_preview : null
    )
    .run()
    .then(async (r) => {
      const id = r && r.meta && r.meta.last_row_id;
      if (id && (evt.payload_keys || evt.tracker_raw)) {
        try {
          await db.prepare('UPDATE webhook_events SET payload_keys = ?, tracker_raw = ? WHERE id = ?')
            .bind(evt.payload_keys || null, evt.tracker_raw || null, id).run();
        } catch (_) { /* diagnostics only */ }
      }
    });
  await setMeta(db, 'last_webhook_at', new Date().toISOString());
  try {
    const countRow = await db.prepare('SELECT COUNT(*) AS n FROM webhook_events').first();
    await setMeta(db, 'webhook_event_count', String((countRow && countRow.n) || 0));
  } catch (_) {}
}

/** Effective board tab for one loan (board_tab override, else Arive stage). */
export async function getLoanEffectiveTab(db, id) {
  const r = await db.prepare(`SELECT ${effectiveTabCase()} AS t FROM loans WHERE id = ?`).bind(Number(id)).first();
  return r ? r.t : null;
}

/**
 * Adds latest_note / latest_note_at to loan rows with ONE query (window function over loan_notes for these ids).
 * Needed because loans has 99 columns and D1 caps a result set at 100, so loans.* + 2 subquery columns fails.
 */
export async function attachLatestNotes(db, rows) {
  if (!db || !rows || !rows.length) return rows;
  const ids = rows.map((r) => Number(r.id)).filter(Boolean);
  for (const r of rows) { r.latest_note = null; r.latest_note_at = null; }
  if (!ids.length) return rows;
  const res = await db.prepare(
    `SELECT loan_id, body, created_at FROM (
       SELECT loan_id, body, created_at,
              ROW_NUMBER() OVER (PARTITION BY loan_id ORDER BY datetime(created_at) DESC, id DESC) AS rn
       FROM loan_notes WHERE loan_id IN (SELECT value FROM json_each(?))
     ) WHERE rn = 1`
  ).bind(JSON.stringify(ids)).all();
  const by = new Map(((res && res.results) || []).map((n) => [Number(n.loan_id), n]));
  for (const r of rows) { const n = by.get(Number(r.id)); if (n) { r.latest_note = n.body; r.latest_note_at = n.created_at; } }
  return rows;
}
