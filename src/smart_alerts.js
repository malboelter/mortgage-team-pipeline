/**
 * Smart Alerts: secret-protected upsert + dismiss. Classification runs in an external job you run yourself (not included)
 * (morning routine), not in the Worker. Never sends email.
 */
import { TEAM, sqlStr } from './team.js';
import { todayCT, addDays } from './first_payment.js';

const CATEGORIES = new Set([
  'referral_momentum', 'going_cold', 'refi_checkin', 'rate_refi',
  'deferred_ask', 'praise', 'life_event', 'unanswered',
  'calendar_closing',
]);

function shapeAlert(r) {
  return {
    id: r.id,
    text: r.text,
    owner: r.owner,
    due_date: r.due_date || null,
    loan_id: r.loan_id || null,
    client_name: r.client_name || null,
    client_ref: r.client_ref || null,
    kind: 'smart_alert',
    auto_key: r.auto_key || null,
    alert_category: r.alert_category || null,
    alert_draft_notes: r.alert_draft_notes || null,
    alert_weblink: r.alert_weblink || null,
    alert_meta: r.alert_meta ? (typeof r.alert_meta === 'string' ? safeJson(r.alert_meta) : r.alert_meta) : null,
    person: null, source: null, data: null,
    done: !!Number(r.done),
    dismissed_at: r.dismissed_at || null,
    created_at: r.created_at || null,
  };
}
function shapeAlertFull(r) {
  const a = shapeAlert(r);
  const m = a.alert_meta || {};
  a.person = m.person || null; a.source = m.source || null; a.data = m.data || null;
  return a;
}

function safeJson(s) { try { return JSON.parse(s); } catch { return null; } }

const CLOSED_STAGES = new Set(['LOAN_FUNDED', 'BROKER_CHECK_RECEIVED', 'COMMISSION_PAID']);
const internalRe = () => new RegExp('@' + TEAM.internalDomain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');

function chunk(arr, n) { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; }
function lc(s) { return String(s || '').trim().toLowerCase(); }
export function loanRole(L) {
  if (!L) return 'Client';
  if (lc(L.board_tab) === 'closed' || CLOSED_STAGES.has(String(L.stage || '').toUpperCase()) || String(L.arive_loan_id || '').startsWith('voucher:')) return 'Past Client';
  return 'Client';
}
function firstExternal(list) { for (const e of list || []) { const x = lc(e); if (x && x.includes('@') && !internalRe().test(x)) return x; } return ''; }
function parseList(v) { if (Array.isArray(v)) return v; try { const j = JSON.parse(v || '[]'); return Array.isArray(j) ? j : []; } catch (_) { return []; } }

/**
 * Resolve WHO each email-based alert is about from contact_touches (match_type loan / partner / client).
 * Batched: ≤ 4 small SELECTs per 50 alerts. Alerts that cannot be tied to a person get person = null.
 */
export async function resolveEmailAlertPeople(db, alerts) {
  const withSrc = alerts.filter((a) => a && a.source && a.source.outlook_id);
  if (!withSrc.length) return;
  const ids = [...new Set(withSrc.map((a) => String(a.source.outlook_id)))];
  const touches = new Map();
  for (const part of chunk(ids, 50)) {
    const rows = (await db.prepare(
      `SELECT outlook_id, match_type, match_id, match_name, from_email FROM contact_touches
       WHERE outlook_id IN (${part.map(() => '?').join(',')}) AND match_type IS NOT NULL`
    ).bind(...part).all()).results || [];
    for (const r of rows) if (!touches.has(r.outlook_id)) touches.set(r.outlook_id, r);
  }
  const loanIds = new Set(); const voucherIds = new Set(); const partnerNames = new Set();
  for (const r of touches.values()) {
    if (r.match_type === 'loan' && Number(r.match_id)) loanIds.add(Number(r.match_id));
    else if (r.match_type === 'client' && Number(r.match_id)) voucherIds.add(Number(r.match_id));
    else if (r.match_type === 'partner' && r.match_name) partnerNames.add(lc(r.match_name));
  }
  // Past Clients (voucher ids) -> pipeline loan id (linked Arive loan or voucher stub)
  const voucherLoan = new Map();
  if (voucherIds.size) {
    const vids = [...voucherIds];
    for (const part of chunk(vids, 50)) {
      const rows = (await db.prepare(
        `SELECT voucher_id, keep_loan_id FROM loan_merges WHERE kind = 'arive_voucher' AND voucher_id IN (${part.map(() => '?').join(',')})`
      ).bind(...part).all()).results || [];
      for (const r of rows) { voucherLoan.set(Number(r.voucher_id), Number(r.keep_loan_id)); loanIds.add(Number(r.keep_loan_id)); }
    }
  }
  const loans = new Map();
  for (const part of chunk([...loanIds], 50)) {
    const rows = (await db.prepare(
      `SELECT id, borrower_name, borrower_email, co_borrower_email, board_tab, stage, arive_loan_id FROM loans
       WHERE id IN (${part.map(() => '?').join(',')}) AND deleted_at IS NULL`
    ).bind(...part).all()).results || [];
    for (const L of rows) loans.set(Number(L.id), L);
  }
  const partners = new Map();
  if (partnerNames.size) {
    const pn = [...partnerNames];
    for (const part of chunk(pn, 50)) {
      const rows = (await db.prepare(
        `SELECT partner_name, company, email FROM partner_contacts WHERE lower(partner_name) IN (${part.map(() => '?').join(',')})`
      ).bind(...part).all()).results || [];
      for (const P of rows) partners.set(lc(P.partner_name), P);
    }
  }
  for (const a of withSrc) {
    const s = a.source;
    const r = touches.get(String(s.outlook_id));
    const sender = lc(s.from_email);
    const extEmail = (sender && !internalRe().test(sender)) ? sender : firstExternal(s.to);
    a.person = null;
    if (!r) continue;
    if (r.match_type === 'partner') {
      const P = partners.get(lc(r.match_name));
      a.person = { name: r.match_name, role: 'Partner', email: extEmail || lc(P && P.email), partner_name: r.match_name, company: (P && P.company) || null, loan_id: null };
    } else if (r.match_type === 'loan') {
      const L = loans.get(Number(r.match_id));
      a.person = { name: (L && L.borrower_name) || r.match_name, role: loanRole(L), email: extEmail || lc(L && L.borrower_email), loan_id: L ? Number(L.id) : null };
    } else if (r.match_type === 'client') {
      const lid = voucherLoan.get(Number(r.match_id)) || null;
      const L = lid ? loans.get(lid) : null;
      a.person = { name: r.match_name || (L && L.borrower_name), role: 'Past Client', email: extEmail || lc(L && L.borrower_email), loan_id: L ? Number(L.id) : null };
    }
  }
  // Referral loans involved: recent pipeline loans whose referral partner is this partner (≤ 5)
  const refAlerts = withSrc.filter((a) => a.category === 'referral_momentum' && a.person && a.person.role === 'Partner');
  for (const a of refAlerts) {
    const rows = (await db.prepare(
      `SELECT id, borrower_name, substr(COALESCE(ingested_at, updated_at),1,10) AS d FROM loans
       WHERE deleted_at IS NULL AND team_match = 1 AND lower(trim(referral_name)) = ?
         AND date(COALESCE(ingested_at, updated_at)) >= date(?, '-30 days')
       ORDER BY datetime(COALESCE(ingested_at, updated_at)) DESC LIMIT 5`
    ).bind(lc(a.person.partner_name), String(a.source.date || todayCT()).slice(0, 10)).all()).results || [];
    a.data = Object.assign({}, a.data || {}, { loans: rows.map((x) => ({ loan_id: x.id, name: x.borrower_name, date: x.d, label: 'Added' })) });
  }
}

/** Reason line for email-based alerts (always names the person). */
function emailAlertText(a) {
  const p = a.person; const nm = p.name; const role = p.role;
  const due = a.due_date ? String(a.due_date).slice(0, 10) : '';
  const md = due ? due.slice(5, 7) + '-' + due.slice(8, 10) + '-' + due.slice(0, 4) : '';
  switch (a.category) {
    case 'referral_momentum': {
      const n = (a.data && a.data.loans && a.data.loans.length) || 0;
      return `${nm} (${role}) looks to be sending a referral${n ? `; ${n} recent loan${n === 1 ? '' : 's'} from them` : ''}. Send a quick thank-you.`;
    }
    case 'deferred_ask': return `${nm} (${role}) asked to reconnect later. Soft check-in${md ? ' on ' + md : ''}, not a review ask.`;
    case 'praise': return `${nm} (${role}) sent kind words. Send a short thank-you.`;
    case 'life_event': return `${nm} (${role}) mentioned a possible life event. Consider a congratulations note.`;
    default: return a.text || `${nm} (${role})`;
  }
}

/**
 * Upsert a batch of alerts from the morning external job. Idempotent on auto_key.
 * opts.refresh: update context (text, due, person, source) on existing OPEN rows.
 * opts.prune: array of auto_key prefixes; open alerts with those prefixes that were not posted
 *   (or could not be tied to a person) are dismissed. Used once for the 10-28 backfill.
 */
export async function upsertSmartAlerts(db, alerts, opts = {}) {
  const created = []; const skipped = []; const refreshed = []; const dismissed = [];
  const list = (alerts || []).filter(Boolean);
  try { await resolveEmailAlertPeople(db, list); } catch (e) { /* non-fatal: email alerts without a person are skipped */ }
  const keep = new Set();
  const keys = list.map((a) => String(a.auto_key || '').slice(0, 200)).filter(Boolean);
  const existingMap = new Map();
  for (const part of chunk(keys, 80)) {
    const rows = (await db.prepare(`SELECT id, auto_key, dismissed_at, done FROM todos WHERE auto_key IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results || [];
    for (const r of rows) existingMap.set(r.auto_key, r);
  }
  for (const a of list) {
    const key = String(a.auto_key || '').slice(0, 200);
    const cat = String(a.category || '').slice(0, 40);
    if (!key || !CATEGORIES.has(cat)) { skipped.push({ key, reason: 'invalid' }); continue; }
    const isEmail = !!(a.source && a.source.outlook_id);
    if (isEmail && !a.person) { skipped.push({ key, reason: 'no_person' }); continue; }
    if (isEmail && cat === 'referral_momentum' && a.person.role !== 'Partner') { skipped.push({ key, reason: 'not_partner' }); continue; }
    const text = String(isEmail ? emailAlertText(a) : (a.text || a.reason || '')).trim().slice(0, 500);
    if (!text) { skipped.push({ key, reason: 'invalid' }); continue; }
    keep.add(key);
    const person = a.person || null;
    const due = a.due_date ? String(a.due_date).slice(0, 10) : todayCT();
    const lid = (person && person.loan_id) || (a.loan_id != null && Number(a.loan_id) > 0 ? Number(a.loan_id) : null);
    const cname = person ? String(person.name || '').slice(0, 200) : (a.client_name ? String(a.client_name).slice(0, 200) : null);
    const notes = a.draft_notes ? String(a.draft_notes).slice(0, 2000) : null;
    const link = (a.source && a.source.weblink) || a.weblink || null;
    const meta = JSON.stringify({ person, source: a.source || null, data: a.data || null, extra: a.meta || null }).slice(0, 4000);
    const owner = ['assistant', 'officer', 'processor', 'team'].includes(lc(a.owner)) ? lc(a.owner) : 'assistant';
    const ex = existingMap.get(key);
    if (ex) {
      if (ex.dismissed_at || Number(ex.done)) { skipped.push({ key, reason: 'dismissed_or_done' }); continue; }
      if (opts.refresh) {
        await db.prepare(`UPDATE todos SET text = ?, due_date = ?, loan_id = ?, client_name = ?, alert_draft_notes = ?, alert_weblink = ?, alert_meta = ?, owner = ? WHERE id = ?`)
          .bind(text, due, lid, cname, notes, link ? String(link).slice(0, 700) : null, meta, owner, ex.id).run();
        refreshed.push({ key, category: cat, todo_id: ex.id });
      } else skipped.push({ key, reason: 'exists' });
      continue;
    }
    const res = await db.prepare(
      `INSERT OR IGNORE INTO todos (text, owner, due_date, loan_id, client_name, client_ref, done, created_by, auto_key, kind, alert_category, alert_draft_notes, alert_weblink, alert_meta)
       VALUES (?, ?, ?, ?, ?, NULL, 0, 'auto:smart-alert', ?, 'smart_alert', ?, ?, ?, ?)`
    ).bind(text, owner, due, lid, cname, key, cat, notes, link ? String(link).slice(0, 700) : null, meta).run();
    if (res && res.meta && res.meta.changes) created.push({ auto_key: key, category: cat, todo_id: res.meta.last_row_id });
    else skipped.push({ key, reason: 'no_change' });
  }
  if (Array.isArray(opts.prune) && opts.prune.length) {
    const open = (await db.prepare(`SELECT id, auto_key, alert_category FROM todos WHERE kind = 'smart_alert' AND done = 0 AND dismissed_at IS NULL`).all()).results || [];
    for (const r of open) {
      const k = String(r.auto_key || '');
      if (!opts.prune.some((p) => k.startsWith(p))) continue;
      if (keep.has(k)) continue;
      await db.prepare(`UPDATE todos SET dismissed_at = datetime('now'), done = 1, done_at = datetime('now') WHERE id = ?`).bind(r.id).run();
      dismissed.push({ key: k, category: r.alert_category, todo_id: r.id });
    }
  }
  return { created, refreshed, skipped, dismissed };
}

export async function dismissSmartAlert(db, id) {
  const row = await db.prepare(`SELECT id, kind FROM todos WHERE id = ?`).bind(Number(id)).first();
  if (!row) return { ok: false, error: 'Not found' };
  if (row.kind !== 'smart_alert') return { ok: false, error: 'Not a smart alert' };
  await db.prepare(`UPDATE todos SET dismissed_at = datetime('now'), done = 1, done_at = datetime('now') WHERE id = ?`).bind(Number(id)).run();
  return { ok: true };
}

export async function listOpenSmartAlerts(db) {
  const rows = (await db.prepare(
    `SELECT t.*, l.borrower_name AS loan_name FROM todos t
     LEFT JOIN loans l ON l.id = t.loan_id
     WHERE t.kind = 'smart_alert' AND t.done = 0 AND t.dismissed_at IS NULL
       AND (COALESCE(t.alert_category, '') <> 'remind_later' OR t.due_date <= ?)
     ORDER BY t.due_date ASC, t.created_at ASC LIMIT 50`
  ).bind(todayCT()).all()).results || [];
  return rows.map((r) => ({ ...shapeAlertFull(r), loan_name: r.loan_name || null }));
}

/** Apply Outlook birthday contacts + sync birthday todos (called from secret endpoint). */
export async function runBirthdaySync(env, { contacts = [] } = {}) {
  const { applyOutlookBirthdays, syncBirthdayTodos } = await import('./birthday.js');
  const outlook = await applyOutlookBirthdays(env.DB, contacts);
  const todos = await syncBirthdayTodos(env.DB);
  return { outlook, todos };
}


/** CPU-light structured alerts from D1 + vouchers (morning job sets run_structured:true). Each names the person + data. */
export async function buildStructuredSmartAlerts(env, { now = new Date() } = {}) {
  const today = todayCT(now);
  const alerts = [];
  const voucherLoanIds = async (vids) => {
    const m = new Map();
    if (!vids.length) return m;
    for (const part of chunk(vids, 50)) {
      const rows = (await env.DB.prepare(`SELECT voucher_id, keep_loan_id FROM loan_merges WHERE kind = 'arive_voucher' AND voucher_id IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results || [];
      for (const r of rows) m.set(Number(r.voucher_id), Number(r.keep_loan_id));
    }
    return m;
  };
  // --- Referral momentum: 2+ closings in 14 days, or first closing after 90+ quiet days ---
  try {
    if (env.VOUCHERS_DB) {
      const recent = (await env.VOUCHERS_DB.prepare(
        `SELECT id, referral_contact AS partner, borrower, substr(closing_date,1,10) AS close_d
         FROM loans
         WHERE loan_officer LIKE ${sqlStr(TEAM.lo.first + '%')}
           AND lower(COALESCE(status,'')) = 'closed'
           AND referral_contact IS NOT NULL AND trim(referral_contact) != ''
           AND substr(closing_date,1,10) >= date(?, '-14 days')
         ORDER BY closing_date DESC`
      ).bind(today).all()).results || [];
      const groups = new Map();
      for (const r of recent) {
        const name = String(r.partner || '').trim();
        if (!name || /friend|family|past client|self|website|online/i.test(name)) continue;
        const k = lc(name);
        if (!groups.has(k)) groups.set(k, { name, rows: [] });
        groups.get(k).rows.push(r);
      }
      const allVids = [];
      for (const g of groups.values()) for (const r of g.rows) allVids.push(Number(r.id));
      const vmap = await voucherLoanIds(allVids);
      for (const g of groups.values()) {
        const n = g.rows.length;
        const prior = await env.VOUCHERS_DB.prepare(
          `SELECT MAX(substr(closing_date,1,10)) AS last_d, COUNT(*) AS n FROM loans
           WHERE loan_officer LIKE ${sqlStr(TEAM.lo.first + '%')} AND lower(COALESCE(status,''))='closed'
             AND lower(trim(referral_contact)) = ? AND substr(closing_date,1,10) < date(?, '-14 days')`
        ).bind(lc(g.name), today).first();
        const lastPrior = prior && prior.last_d ? String(prior.last_d) : null;
        const quiet90 = !lastPrior || lastPrior < addDays(today, -104);
        if (!(n >= 2 || quiet90)) continue;
        let P = null;
        try { P = await env.DB.prepare(`SELECT partner_name, company, email FROM partner_contacts WHERE lower(partner_name) = ? LIMIT 1`).bind(lc(g.name)).first(); } catch (_) { P = null; }
        const key = `sa:momentum:${lc(g.name).replace(/[^a-z0-9]+/g, '-').slice(0, 60)}:${today.slice(0, 7)}`;
        const loansData = g.rows.slice(0, 6).map((r) => ({ loan_id: vmap.get(Number(r.id)) || null, name: r.borrower, date: r.close_d, label: 'Closed' }));
        const names = loansData.map((x) => x.name).filter(Boolean).slice(0, 3).join(', ');
        const text = n >= 2
          ? `${g.name} (Partner) sent ${n} closings in the last 2 weeks${quiet90 ? ' after a quiet stretch' : ''} (${names}). Send a thank-you.`
          : `${g.name} (Partner) sent their first closing in 90+ days (${names}). Send a thank-you.`;
        alerts.push({
          auto_key: key, category: 'referral_momentum', text, due_date: today, owner: 'assistant',
          person: { name: g.name, role: 'Partner', email: lc(P && P.email) || null, partner_name: g.name, company: (P && P.company) || null, loan_id: null },
          data: { loans: loansData, count_14d: n, last_prior_close: lastPrior },
          draft_notes: `Thank ${g.name} for sending ${n === 1 ? 'the recent referral' : 'the recent referrals'} (${names}). Keep it warm and short. No pressure for more.`,
        });
      }
    }
  } catch (_) { /* non-fatal */ }

  // --- Refi check-in: past clients at about 7%+; one alert per client ever (dismiss = gone), max 3 new per 7 days ---
  try {
    const recentN = Number(((await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM todos WHERE kind='smart_alert' AND alert_category='refi_checkin' AND created_at >= datetime('now','-7 days')`
    ).first()) || {}).n) || 0;
    // 11-04-2026: retired for NEW alerts. Rate-based rate_refi (refi_rates.js, fed by an external job) replaces it;
    // open refi_checkin rows are still refreshed and get dismissed when rate_refi flags the same client.
    let room = 0; void recentN;
    // Refresh context on any open refi alert too (no new rows needed)
    const openRefi = (await env.DB.prepare(`SELECT auto_key FROM todos WHERE kind='smart_alert' AND alert_category='refi_checkin' AND done=0 AND dismissed_at IS NULL`).all()).results || [];
    const openVids = openRefi.map((r) => /^sa:refi:v(\d+)/.exec(r.auto_key || '')).filter(Boolean).map((m) => Number(m[1]));
    const seenKeys = new Set(((await env.DB.prepare(`SELECT auto_key FROM todos WHERE alert_category='refi_checkin'`).all()).results || []).map((r) => r.auto_key));
    if (env.VOUCHERS_DB) {
      const vrows = (await env.VOUCHERS_DB.prepare(
        `SELECT id, borrower, interest_rate AS rate, substr(closing_date,1,10) AS close_d, purchase_refinance AS purpose FROM loans
         WHERE loan_officer LIKE ${sqlStr(TEAM.lo.first + '%')}
           AND lower(COALESCE(status,'')) = 'closed'
           AND interest_rate IS NOT NULL AND interest_rate >= 0.07 AND interest_rate < 0.30
         ORDER BY interest_rate DESC LIMIT 25`
      ).all()).results || [];
      const vmap = await voucherLoanIds(vrows.map((v) => Number(v.id)));
      const lids = [...new Set([...vmap.values()])];
      const lmap = new Map();
      for (const part of chunk(lids, 50)) {
        const rows = (await env.DB.prepare(`SELECT id, borrower_name, COALESCE(NULLIF(borrower_email,''), co_borrower_email) AS borrower_email FROM loans WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results || [];
        for (const L of rows) lmap.set(Number(L.id), L);
      }
      for (const v of vrows) {
        const key = `sa:refi:v${v.id}`;
        const isOpen = openVids.includes(Number(v.id));
        if (!isOpen && seenKeys.has(key)) continue; // dismissed / done before: never again
        if (!isOpen && room <= 0) continue;
        const pct = Number(v.rate) < 1 ? Number(v.rate) * 100 : Number(v.rate);
        if (!(pct >= 7)) continue;
        const lid = vmap.get(Number(v.id)) || null;
        const L = lid ? lmap.get(lid) : null;
        const nm = (L && L.borrower_name) || v.borrower || 'Past Client';
        const cd = v.close_d ? v.close_d.slice(5, 7) + '-' + v.close_d.slice(8, 10) + '-' + v.close_d.slice(0, 4) : '';
        alerts.push({
          auto_key: key, category: 'refi_checkin', due_date: today, owner: 'assistant', loan_id: lid,
          text: `${nm} (Past Client) closed at ${pct.toFixed(3).replace(/0$/, '')}%${cd ? ' on ' + cd : ''}. Soft rate check-in.`,
          person: { name: nm, role: 'Past Client', email: lc(L && L.borrower_email) || null, loan_id: lid },
          data: { rate: pct, close_date: v.close_d || null, purpose: v.purpose || null, voucher_id: v.id },
          draft_notes: `Soft check-in only. They closed at ${pct.toFixed(2)}%${cd ? ' on ' + cd : ''}. Mention rates have moved for some people and offer to take a quick look. No pressure.`,
        });
        if (!isOpen) room -= 1;
      }
    }
  } catch (_) { /* non-fatal */ }
  return alerts;
}

function weekKey(day) {
  // ISO-ish week label YYYY-Www using UTC date math
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const onejan = new Date(Date.UTC(y, 0, 1));
  const week = Math.ceil((((dt - onejan) / 86400000) + onejan.getUTCDay() + 1) / 7);
  return `${y}-W${String(week).padStart(2, '0')}`;
}
