/**
 * Loan Updates (Today card): last 7 days of stage changes, manual board moves, new loans and loan notes
 * on team loans. Dead loans (and moves into Dead) are left out. Personal Notes are never read here
 * (they live on loans.personal_notes, not loan_notes).
 * CPU: one indexed range query on loan_notes(created_at) + loan_events(created_at), capped.
 */

const DEAD_STAGES = ['ADVERSE', 'ADVERSE_ACTION', 'WITHDRAWN', 'DENIED', 'DECLINED', 'CANCELLED', 'CANCELED', 'ARCHIVED'];
const DEAD_IN = DEAD_STAGES.map((s) => `'${s}'`).join(',');
const IS_DEAD_LOAN = `(lower(trim(COALESCE(l.board_tab,''))) = 'dead' OR ((l.board_tab IS NULL OR trim(l.board_tab) = '') AND upper(COALESCE(l.stage,'')) IN (${DEAD_IN})))`;
const MOVE_NOTE = `(f.src = 'note' AND (f.k = 'move' OR (f.k IS NULL AND (f.a LIKE 'Moved to %' OR f.a LIKE 'Moved Pipeline Stage To %'))))`;
const EMAIL_NOTE = `(f.src = 'note' AND (f.k = 'email' OR (f.k IS NULL AND (f.a LIKE 'Email Started%' OR f.a LIKE 'Text Started%' OR f.a LIKE 'Application Reminder drafted%'))))`;
const STAGE_ROW = `((f.src = 'event' AND f.a IN ('stage','board')) OR ${MOVE_NOTE})`;
const INTO_DEAD = `((f.src = 'event' AND (lower(COALESCE(f.c,'')) = 'dead' OR upper(COALESCE(f.c,'')) IN (${DEAD_IN}))) OR (f.src = 'note' AND f.a = 'Moved to Dead'))`;
const NOTE_MAX = 500;
/**
 * Automatic field-edit logs are hidden from Loan Updates (toggles, referral partner, contact info,
 * then "interest rate, FICO or lender" too → every field edit). Every loan_notes row with kind 'edit' is left out.
 * Legacy rows with NULL kind are left out when every '; '-separated segment is a known field-edit label (none exist
 * today; kept as a guard). The notes are still written to loan_notes and show in the loan's own notes/history.
 * Typed notes (kind 'note'), moves, emails/texts, trackers, system rows and loan_events are unaffected.
 */
const HIDDEN_PREFIXES = [
  'Occupancy Type:', 'Construction Loan:', 'Doctor Loan:',
  'Referral partner set to ', 'Referral partner updated from ', 'Referral partner changed to ',
  'Borrower name updated from ', 'Borrower name set to ',
  'Co-Borrower First Name:', 'Co-Borrower Last Name:', 'Co-Borrower Email:', 'Co-Borrower Phone:',
  'Buyer’s Agent ', "Buyer's Agent ",
  'Lender set to ', 'Est. closing date set to ', 'Interest Rate:', 'FICO:',
];
const HIDDEN_EXACT = ['Borrower email updated', 'Borrower email cleared', 'Borrower phone updated', 'Borrower phone cleared', 'Lender cleared', 'Est. closing date cleared'];
const sq = (x) => "'" + x.replace(/'/g, "''") + "'";
const esc = (x) => x.replace(/[\\%_]/g, (c) => '\\' + c);
const SEG_HIDDEN_SQL = (v) => '(' + HIDDEN_PREFIXES.map((p) => `${v} LIKE ${sq(esc(p) + '%')} ESCAPE '\\'`)
  .concat(HIDDEN_EXACT.map((e) => `lower(${v}) = ${sq(e.toLowerCase())}`)).join(' OR ') + ')';
/** SQL: true for every kind 'edit' row; for legacy NULL-kind rows, when the body is made only of field-edit segments (json_each split; invalid JSON → shown). */
function hiddenEditSql(srcCond, kindCol, bodyCol) {
  const clean = `replace(replace(replace(rtrim(trim(COALESCE(${bodyCol},'')), '.'), char(13), ' '), char(10), ' '), char(9), ' ')`;
  const arr = `('["' || replace(replace(replace(${clean}, '\\', '\\\\'), '"', '\\"'), '; ', '","') || '"]')`;
  return `(${srcCond}(${kindCol} = 'edit' OR (${kindCol} IS NULL AND trim(COALESCE(${bodyCol},'')) <> '' AND json_valid(${arr})
    AND NOT EXISTS (SELECT 1 FROM json_each(${arr}) s WHERE NOT ${SEG_HIDDEN_SQL('trim(s.value)')}))))`;
}
const HIDDEN_EDIT = hiddenEditSql("f.src = 'note' AND ", 'f.k', 'f.a');
const HIDDEN_EDIT_N = hiddenEditSql('', 'n.kind', 'n.body');
const segHidden = (x) => { const t = x.trim().toLowerCase(); return HIDDEN_PREFIXES.some((p) => t.startsWith(p.toLowerCase())) || HIDDEN_EXACT.some((e) => e.toLowerCase() === t); };
/** Drop hidden segments from an edit note body before it is described (pure string work). */
function stripHiddenEditSegments(body) {
  const b = String(body || '').trim().replace(/\.$/, '');
  const kept = b.split(/;\s/).filter((x) => x.trim() && !segHidden(x));
  return kept.length ? kept.join('; ') + '.' : '';
}
const LOAN_OK = `l.team_match = 1 AND (l.deleted_at IS NULL OR trim(l.deleted_at) = '') AND NOT ${IS_DEAD_LOAN}`;

/** Readable label for an automatic note (field edits, email/text logs, tracker changes). Pure string work, no queries. */
export function describeAutoNote(kind, body) {
  const b = String(body || '').trim();
  let m;
  if ((m = /^Email Started \(([^)]*)\):\s*To ([^·(]+?)(?:\s*·\s*“([^”]+)”)?(?:\s*·\s*(AI Draft))?(?:\s*·\s*as ([^(]+?))?\s*\(send not confirmed\)\.?$/i.exec(b))) {
    return { title: 'Email Started' + (m[3] ? ' – ' + m[3] : ''), detail: 'To ' + m[2].trim() + (m[4] ? ' · AI Draft' : '') + (m[5] ? ' · As ' + m[5].trim() : '') + ' · Send Not Confirmed' };
  }
  if ((m = /^Broadcast Email Started \(([^)]*)\)/i.exec(b))) return { title: 'Broadcast Email Started', detail: m[1] };
  if ((m = /^Text Started In Messages:\s*([^·(]+?)(?:\s*·\s*([^(]+?))?\s*\(send not confirmed\)\.?$/i.exec(b))) return { title: 'Text Started' + (m[2] ? ' – ' + m[2].trim() : ''), detail: 'To ' + m[1].trim() + ' · Send Not Confirmed' };
  if ((m = /^Application Reminder drafted (.+?) to (\S+)(?: as (.+?))? \(subject: (.+?)\)/i.exec(b))) return { title: 'Email Started – Application Reminder', detail: 'To ' + m[2] + (m[3] ? ' · As ' + m[3] : '') + ' · Send Not Confirmed' };
  if ((m = /^Loan trackers updated:\s*(.+?)\.?$/i.exec(b))) return { title: 'Trackers Updated', detail: m[1].replace(/;\s*/g, ' · ') };
  if ((m = /^Referral partner (?:set to|changed to) "?(.+?)"?\.?$/i.exec(b))) return { title: 'Referral Partner Set', detail: m[1] };
  if (kind === 'edit' || kind === 'tracker') {
    const parts = b.replace(/\.$/, '').split(/;\s*/).map((x) => { const i = x.indexOf(':'); return i > 0 ? x.slice(0, i).trim() + ' → ' + x.slice(i + 1).trim() : x.trim(); });
    return { title: 'Loan Details Updated', detail: parts.join(' · ') };
  }
  if (kind === 'system') return { title: 'Added Manually', detail: b };
  return { title: '', detail: b };
}

export async function listLoanUpdates(db, { days = 7, limit = 30, offset = 0, filter = 'all' } = {}) {
  const lim = Math.max(1, Math.min(60, Number(limit) || 30));
  const off = Math.max(0, Math.min(1000, Number(offset) || 0));
  const since = new Date(Date.now() - Math.max(1, Math.min(14, Number(days) || 7)) * 86400000).toISOString();
  const fsql = filter === 'stage' ? `AND ${STAGE_ROW}`
    : filter === 'notes' ? `AND f.src = 'note' AND COALESCE(f.k, 'note') = 'note' AND NOT ${MOVE_NOTE} AND NOT ${EMAIL_NOTE}`
    : filter === 'needs' ? `AND f.src = 'event' AND f.a = 'needs_list_sent'`
    : filter === 'emails' ? `AND ${EMAIL_NOTE}`
    : `AND NOT ${EMAIL_NOTE}`;
  const base = `WITH f AS (
      SELECT 'note' AS src, n.id AS id, n.loan_id AS loan_id, n.body AS a, n.kind AS k, NULL AS b, NULL AS c, n.author_email AS actor, n.created_at AS at
        FROM loan_notes n WHERE n.created_at >= ?1
      UNION ALL
      SELECT 'event', e.id, e.loan_id, e.kind, NULL, e.old_value, e.new_value, e.actor, e.created_at
        FROM loan_events e WHERE e.created_at >= ?1 AND e.kind <> 'needs_list_cleared'
    )
    SELECT %COLS% FROM f JOIN loans l ON l.id = f.loan_id
    WHERE ${LOAN_OK} AND NOT ${INTO_DEAD} AND NOT ${HIDDEN_EDIT} ${fsql}`;
  const rows = (await db.prepare(base.replace('%COLS%', `f.src, f.id, f.loan_id, substr(f.a, 1, ${NOTE_MAX}) AS a, length(f.a) AS alen, f.k, f.b, f.c, f.actor, f.at,
      l.borrower_name, l.co_borrower_first_name, l.co_borrower_last_name, l.stage, l.board_tab, l.loan_purpose, l.referral_name, l.referral_company`) + ` ORDER BY f.at DESC LIMIT ?2 OFFSET ?3`)
    .bind(since, lim + 1, off).all()).results || [];
  const totalRow = off === 0 ? await db.prepare(base.replace('%COLS%', 'COUNT(*) AS n')).bind(since).first() : null;
  const more = rows.length > lim;
  const list = rows.slice(0, lim);
  const isMove = (r) => r.src === 'note' && (r.k === 'move' || (!r.k && /^Moved (to |Pipeline Stage To )/.test(r.a || '')));
  // A manual board move writes both an audit note and a loan_event (with the old tab); show the event only.
  const ev = list.filter((r) => r.src === 'event' && r.a === 'board');
  const out = list.filter((r) => !(isMove(r) && /^Moved to /.test(r.a || '') && ev.some((e) => e.loan_id === r.loan_id && Math.abs(Date.parse(e.at) - Date.parse(r.at)) < 15000)));
  const needs_followups = off === 0 && filter !== 'notes' && filter !== 'emails' ? await needsListFollowups(db) : [];
  return {
    since,
    needs_followups,
    total: totalRow ? Number(totalRow.n || 0) : null,
    more,
    next_offset: off + lim,
    updates: out.map((r) => {
      const mv = isMove(r);
      const kind = r.src === 'note' ? (mv ? 'move' : (r.k || 'note')) : r.a;
      const type = r.src === 'event' ? (r.a === 'created' ? 'new_loan' : r.a === 'needs_list_sent' ? 'needs_list' : 'stage') : mv ? 'stage' : kind === 'note' ? 'note' : kind === 'email' ? 'email' : 'auto';
      const auto = type === 'email' || type === 'auto' ? describeAutoNote(kind, kind === 'edit' ? stripHiddenEditSegments(r.a) : r.a) : null;
      return {
        key: r.src + ':' + r.id,
        id: r.id,
        src: r.src,
        type,
        event_kind: r.src === 'event' ? r.a : mv ? 'manual_move' : null,
        loan_id: r.loan_id,
        borrower_name: r.borrower_name || '',
        co_first: r.co_borrower_first_name || '',
        co_last: r.co_borrower_last_name || '',
        old_value: r.src === 'event' ? r.b : null,
        new_value: r.src === 'event' ? r.c : mv ? String(r.a).replace(/^Moved (to |Pipeline Stage To )/, '') : null,
        body: type === 'note' ? r.a : null,
        truncated: type === 'note' && Number(r.alen || 0) > NOTE_MAX,
        auto_title: auto ? auto.title : null,
        auto_detail: auto ? auto.detail : null,
        actor: r.actor || null,
        at: r.at,
        current_stage: r.stage || null,
        board_tab: r.board_tab || null,
        loan_purpose: type === 'new_loan' ? (r.loan_purpose || null) : null,
        referral: type === 'new_loan' ? (r.referral_name || r.referral_company || null) : null,
      };
    }),
  };
}

/** Full text of one loan note for Show More (team, non-dead loans only; never personal notes). */
export async function getLoanUpdateNote(db, id) {
  const r = await db.prepare(`SELECT n.id, n.body FROM loan_notes n JOIN loans l ON l.id = n.loan_id WHERE n.id = ? AND ${LOAN_OK}`).bind(Number(id)).first();
  return r ? { ok: true, id: r.id, body: r.body } : { ok: false, error: 'Not found' };
}

/**
 * "Needs List sent 5+ days ago, no update": active (not closed / dead) team loans whose Needs List date is 5+ days old
 * and that have no loan note and no stage / board event since that date. Only loans where the team set the date, so it stays quiet.
 */
export async function needsListFollowups(db) {
  try {
    const cutoff = new Date(Date.now() - 5 * 86400000 - 6 * 3600000).toISOString().slice(0, 10);
    const rows = (await db.prepare(`SELECT l.id, l.borrower_name, l.co_borrower_first_name, l.co_borrower_last_name, l.needs_list_sent_date
        FROM loans l
        WHERE l.needs_list_sent_date IS NOT NULL AND l.needs_list_sent_date <= ?1
          AND l.team_match = 1 AND (l.deleted_at IS NULL OR trim(l.deleted_at) = '')
          AND lower(trim(COALESCE(l.board_tab,''))) NOT IN ('closed','dead')
          AND ((l.board_tab IS NOT NULL AND trim(l.board_tab) <> '') OR upper(COALESCE(l.stage,'')) NOT IN ('LOAN_FUNDED','BROKER_CHECK_RECEIVED','COMMISSION_PAID',${DEAD_IN}))
          AND NOT EXISTS (SELECT 1 FROM loan_notes n WHERE n.loan_id = l.id AND n.created_at > l.needs_list_sent_date || 'T23:59' AND NOT ${HIDDEN_EDIT_N})
          AND NOT EXISTS (SELECT 1 FROM loan_events e WHERE e.loan_id = l.id AND e.kind IN ('stage','board') AND e.created_at > l.needs_list_sent_date || 'T23:59')
        ORDER BY l.needs_list_sent_date ASC LIMIT 8`).bind(cutoff).all()).results || [];
    return rows.map((r) => ({ loan_id: r.id, borrower_name: r.borrower_name || '', co_first: r.co_borrower_first_name || '', co_last: r.co_borrower_last_name || '', needs_list_sent_date: r.needs_list_sent_date }));
  } catch (_) { return []; }
}
