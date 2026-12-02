/**
 * Smart refi alerts (rate_refi). An external job you run yourself (not included) parses your lender rate sheets,
 * prices each past client, and posts the result here. The Worker only does small SELECTs/INSERTs:
 * candidates list, de-dup (refi_watch), the daily cap, and the smart-alert upsert. Never sends email.
 */
import { TEAM, sqlStr } from './team.js';
import { todayCT } from './first_payment.js';
import { upsertSmartAlerts } from './smart_alerts.js';
import { effectiveTabCase } from './db.js';

const DEAD_STAGES_IN = ['ADVERSE', 'ADVERSE_ACTION', 'WITHDRAWN', 'DENIED', 'DECLINED', 'CANCELLED', 'CANCELED', 'ARCHIVED'].map((x) => `'${x}'`).join(',');

const DEFAULTS = {
  refi_closing_cost: 4000, refi_default_ltv: 75, refi_default_fico: 740, refi_min_price: 100,
  refi_min_savings: 150, refi_min_seasoning_days: 210, refi_max_breakeven_months: 24,
  refi_daily_cap: 5, refi_realert_drop: 0.25, refi_realert_days: 30,
};
function chunk(arr, n) { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; }
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

export async function refiSettings(db) {
  const keys = Object.keys(DEFAULTS);
  const rows = (await db.prepare(`SELECT key, value FROM sync_meta WHERE key IN (${keys.map(() => '?').join(',')})`).bind(...keys).all()).results || [];
  const s = { ...DEFAULTS };
  for (const r of rows) s[r.key] = num(r.value, DEFAULTS[r.key]);
  return s;
}

/**
 * Everything that external job needs to group loans per PERSON before pricing (11-04 fix: past clients who already
 * refinanced with us were flagged on their older loan). Small SELECTs only; grouping runs in the external job.
 *  - vouchers: every closed voucher (all LOs, so a newer loan with another LO at the company still counts); is_team marks the team LO only.
 *  - voucher_clients: CRM client ids per voucher (via voucher stubs and Arive merges).
 *  - client_merges: merged CRM clients -> survivor.
 *  - pipeline: live (non-stub) pipeline loans with names, emails, address, effective tab, stage, dates, rates, CRM clients, linked voucher.
 */
export async function refiCandidates(env) {
  const settings = await refiSettings(env.DB);
  const vouchers = env.VOUCHERS_DB ? ((await env.VOUCHERS_DB.prepare(
    `SELECT id, borrower, loan_officer, substr(closing_date,1,10) AS close_d, loan_amount, interest_rate,
            loan_type, product_type, purchase_refinance AS purpose, fico,
            CASE WHEN loan_officer LIKE ${sqlStr(TEAM.lo.first + '%')} THEN 1 ELSE 0 END AS is_team
     FROM loans
     WHERE lower(COALESCE(status,'')) = 'closed' AND closing_date IS NOT NULL`
  ).all()).results || []) : [];
  const voucherClients = (await env.DB.prepare(
    `SELECT CAST(substr(l.arive_loan_id, 9) AS INTEGER) AS voucher_id, cl.client_id FROM client_loans cl JOIN loans l ON l.id = cl.loan_id WHERE l.arive_loan_id LIKE 'voucher:%'
     UNION SELECT m.voucher_id, cl.client_id FROM loan_merges m JOIN client_loans cl ON cl.loan_id = m.keep_loan_id WHERE m.kind = 'arive_voucher'`
  ).all()).results || [];
  const clientMerges = (await env.DB.prepare(`SELECT id, merged_into_id FROM clients WHERE merged_into_id IS NOT NULL`).all()).results || [];
  const pipeline = (await env.DB.prepare(
    `SELECT id, borrower_name, co_borrower_first_name AS co_first, co_borrower_last_name AS co_last,
            lower(COALESCE(borrower_email,'')) AS email, lower(COALESCE(co_borrower_email,'')) AS co_email, property_address AS addr,
            ${effectiveTabCase()} AS tab, upper(COALESCE(stage,'')) AS stage, CASE WHEN upper(COALESCE(stage,'')) IN (${DEAD_STAGES_IN}) THEN 1 ELSE 0 END AS dead_stage,
            substr(COALESCE(est_closing_date, estimated_funding_date, ''),1,10) AS close_d, mortgage_type, loan_purpose, base_loan_amount,
            COALESCE(interest_rate_manual, interest_rate_arive) AS rate, team_match,
            (SELECT group_concat(client_id) FROM client_loans cl WHERE cl.loan_id = loans.id) AS clients,
            (SELECT group_concat(voucher_id) FROM loan_merges m WHERE m.kind = 'arive_voucher' AND m.keep_loan_id = loans.id) AS vids
     FROM loans WHERE deleted_at IS NULL AND merged_into_id IS NULL AND COALESCE(arive_loan_id,'') NOT LIKE 'voucher:%'`
  ).all()).results || [];
  const watch = (await env.DB.prepare(`SELECT voucher_id, last_alert_at, last_new_rate, last_sheet_date FROM refi_watch`).all()).results || [];
  return { ok: true, settings, vouchers, voucher_clients: voucherClients, client_merges: clientMerges, pipeline, watch };
}

async function resolveLoans(db, vids) {
  const out = new Map();
  if (!vids.length) return out;
  for (const part of chunk(vids, 50)) {
    const q = part.map(() => '?').join(',');
    const merged = (await db.prepare(`SELECT voucher_id, keep_loan_id FROM loan_merges WHERE kind = 'arive_voucher' AND voucher_id IN (${q})`).bind(...part).all()).results || [];
    for (const r of merged) out.set(Number(r.voucher_id), { loan_id: Number(r.keep_loan_id) });
    const stubs = (await db.prepare(`SELECT id, arive_loan_id FROM loans WHERE arive_loan_id IN (${q})`).bind(...part.map((v) => 'voucher:' + v)).all()).results || [];
    for (const r of stubs) { const v = Number(String(r.arive_loan_id).slice(8)); if (!out.has(v)) out.set(v, { loan_id: Number(r.id) }); }
  }
  const lids = [...new Set([...out.values()].map((x) => x.loan_id))];
  const lmap = new Map();
  for (const part of chunk(lids, 50)) {
    const rows = (await db.prepare(`SELECT id, borrower_name, COALESCE(NULLIF(borrower_email,''), co_borrower_email) AS email FROM loans WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results || [];
    for (const L of rows) lmap.set(Number(L.id), L);
  }
  for (const [v, x] of out) { const L = lmap.get(x.loan_id); if (L) { x.name = L.borrower_name; x.email = String(L.email || '').trim().toLowerCase() || null; } }
  return out;
}

const pct = (r) => Number(r).toFixed(3).replace(/0+$/, '').replace(/\.$/, '.0');
const money = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('en-US');

/**
 * Apply one priced run: store snapshots, de-dup, cap, upsert rate_refi alerts.
 * body: { snapshots:[{sheet_date,lender,received_at,effective_label,par}], alerts:[...], dry_run }
 */
export async function applyRefiRun(env, body = {}) {
  const db = env.DB;
  const s = await refiSettings(db);
  const today = todayCT();
  const snaps = Array.isArray(body.snapshots) ? body.snapshots.slice(0, 4) : [];
  const dry = !!body.dry_run;
  if (!dry) {
    for (const sn of snaps) {
      if (!sn || !/^\d{4}-\d{2}-\d{2}$/.test(String(sn.sheet_date || '')) || !['lender_a', 'lender_b'].includes(sn.lender)) continue;
      await db.prepare(`INSERT INTO rate_snapshots (sheet_date, lender, received_at, effective_label, par_json) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(sheet_date, lender) DO UPDATE SET received_at = excluded.received_at, effective_label = excluded.effective_label, par_json = excluded.par_json, created_at = datetime('now')`)
        .bind(sn.sheet_date, sn.lender, String(sn.received_at || '').slice(0, 40), String(sn.effective_label || '').slice(0, 120), JSON.stringify(sn.par || {}).slice(0, 3000)).run();
    }
  }
  const list = (Array.isArray(body.alerts) ? body.alerts : []).filter((a) => a && Number(a.voucher_id) > 0)
    .sort((a, b) => num(b.savings, 0) - num(a.savings, 0)).slice(0, 60);
  const watch = new Map(((await db.prepare(`SELECT * FROM refi_watch`).all()).results || []).map((r) => [Number(r.voucher_id), r]));
  const openRows = (await db.prepare(`SELECT id, auto_key, alert_category FROM todos WHERE kind='smart_alert' AND done=0 AND dismissed_at IS NULL AND alert_category IN ('rate_refi','refi_checkin')`).all()).results || [];
  const openRate = new Map(); const openCheckin = new Map();
  for (const r of openRows) {
    const m = /^sa:(rrefi|refi):v(\d+)/.exec(r.auto_key || '');
    if (!m) continue;
    (m[1] === 'rrefi' ? openRate : openCheckin).set(Number(m[2]), r);
  }
  const createdToday = Number(((await db.prepare(`SELECT COUNT(*) AS n FROM todos WHERE alert_category='rate_refi' AND created_at >= datetime(?, '+6 hours')`).bind(today).first()) || {}).n) || 0;
  let room = Math.max(0, s.refi_daily_cap - createdToday);
  const loans = await resolveLoans(db, list.map((a) => Number(a.voucher_id)));
  const out = []; const decisions = [];
  for (const a of list) {
    const vid = Number(a.voucher_id);
    const open = openRate.get(vid);
    const w = watch.get(vid);
    let key;
    if (open) key = open.auto_key; // refresh numbers on the open alert, no new row
    else {
      if (w && w.last_alert_at) {
        const days = (Date.parse(today + 'T12:00:00Z') - Date.parse(String(w.last_alert_at).replace(' ', 'T') + 'Z')) / 86400000;
        const drop = num(w.last_new_rate, 99) - num(a.new_rate, 99);
        if (!(days >= s.refi_realert_days && drop >= s.refi_realert_drop - 1e-9)) { decisions.push({ voucher_id: vid, name: a.name, result: 'dedup', days: Math.floor(days), drop: +drop.toFixed(3) }); continue; }
      }
      if (room <= 0) { decisions.push({ voucher_id: vid, name: a.name, result: 'cap' }); continue; }
      key = `sa:rrefi:v${vid}:${String(a.sheet_date || today).slice(0, 10)}`;
      room -= 1;
    }
    const L = loans.get(vid) || {};
    const nm = L.name || a.name || 'Past Client';
    const isTeamLo = new RegExp(TEAM.lo.first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(String(a.loan_officer || ''));
    const pts = num(a.points, 0);
    const text = `${nm} (Past Client) is at ${pct(a.old_rate)}%. Today's sheet has ${pct(a.new_rate)}%` +
      (pts > 0 ? ` with ${pts.toFixed(3)} points` : ` at ${Number(a.price).toFixed(3)}`) +
      `, about ${money(a.savings)}/mo lower` + (a.breakeven_months != null ? `, breakeven ${Math.ceil(a.breakeven_months)} mo` : '') + '.';
    const notes = [
      `Soft rate check-in with ${nm}, a past client${isTeamLo ? ` of ${TEAM.lo.first}’s (mention I work with ${TEAM.lo.first} on their clients)` : ''}.`,
      `Their current rate is about ${pct(a.old_rate)}% and today's pricing looks noticeably better for a ${a.product_label || 'similar'} loan, so a refinance might lower their monthly payment.`,
      'Offer to run real numbers for them if they want, with no pressure. Do not quote a specific new rate, payment or savings, and do not promise anything; pricing depends on their credit, value and the day.',
    ].join(' ');
    out.push({
      auto_key: key, category: 'rate_refi', due_date: today, owner: 'assistant', loan_id: L.loan_id || null,
      text,
      person: { name: nm, role: 'Past Client', email: L.email || null, loan_id: L.loan_id || null },
      data: {
        kind: 'rate_refi', voucher_id: vid, loan_officer: a.loan_officer || null, rule: a.rule, product: a.product_label,
        old_rate: num(a.old_rate, null), new_rate: num(a.new_rate, null), price: num(a.price, null), points: pts,
        points_cost: num(a.points_cost, 0), closing_cost: num(a.closing_cost, s.refi_closing_cost),
        savings: num(a.savings, null), breakeven_months: a.breakeven_months == null ? null : num(a.breakeven_months, null),
        old_pi: num(a.old_pi, null), new_pi: num(a.new_pi, null), balance: num(a.balance, null), close_date: a.close_date || null,
        fico: a.fico, fico_assumed: !!a.fico_assumed, ltv: a.ltv, sheet_date: a.sheet_date, sheet_label: a.sheet_label || null,
        lender: 'Lender A', lender_b_rate: a.lender_b_rate == null ? null : num(a.lender_b_rate, null), min_price: s.refi_min_price, purpose: a.purpose || null,
      },
      draft_notes: notes,
    });
    decisions.push({ voucher_id: vid, name: nm, result: open ? 'refresh' : 'new', key });
  }
  if (dry) return { ok: true, dry_run: true, settings: s, would: decisions, alerts: out };
  const res = await upsertSmartAlerts(db, out, { refresh: true });
  const byKey = new Map([...(res.created || []), ...(res.refreshed || [])].map((x) => [x.auto_key || x.key, x.todo_id]));
  const superseded = [];
  for (const a of out) {
    const vid = a.data.voucher_id; const tid = byKey.get(a.auto_key) || null;
    const isNew = (res.created || []).some((x) => x.auto_key === a.auto_key);
    if (isNew) {
      await db.prepare(`INSERT INTO refi_watch (voucher_id, loan_id, last_alert_at, last_new_rate, last_sheet_date, last_todo_id, updated_at)
        VALUES (?, ?, datetime('now'), ?, ?, ?, datetime('now'))
        ON CONFLICT(voucher_id) DO UPDATE SET loan_id = excluded.loan_id, last_alert_at = excluded.last_alert_at, last_new_rate = excluded.last_new_rate,
          last_sheet_date = excluded.last_sheet_date, last_todo_id = excluded.last_todo_id, updated_at = datetime('now')`)
        .bind(vid, a.loan_id, a.data.new_rate, a.data.sheet_date || today, tid).run();
    }
    const old = openCheckin.get(vid);
    if (old) {
      await db.prepare(`UPDATE todos SET dismissed_at = datetime('now'), done = 1, done_at = datetime('now') WHERE id = ?`).bind(old.id).run();
      superseded.push({ voucher_id: vid, todo_id: old.id });
    }
  }
  return { ok: true, settings: s, decisions, created: res.created, refreshed: res.refreshed, skipped: res.skipped, superseded_refi_checkin: superseded };
}

/** Today's Rates card: latest snapshot per lender (2 tiny rows). */
export async function latestRates(db) {
  const rows = (await db.prepare(
    `SELECT r.sheet_date, r.lender, r.received_at, r.effective_label, r.par_json FROM rate_snapshots r
     JOIN (SELECT lender, MAX(sheet_date) AS d FROM rate_snapshots GROUP BY lender) m ON m.lender = r.lender AND m.d = r.sheet_date`
  ).all()).results || [];
  return rows.map((r) => { let par = {}; try { par = JSON.parse(r.par_json || '{}'); } catch (_) { par = {}; } return { sheet_date: r.sheet_date, lender: r.lender, received_at: r.received_at, effective_label: r.effective_label, par }; });
}
