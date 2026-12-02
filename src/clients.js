/**
 * CRM tab (10-31-2026): clients (people) linked to many loans. Side tables only (clients, client_keys,
 * client_loans, client_dupes, client_merges, client_notes, client_imports); the loans table is never altered
 * (99 columns, D1 caps a result at 100). Every handler does a few small queries / one db.batch so CPU stays tiny.
 * Loans are never merged or deleted here; client merges only happen when a user clicks Merge.
 */
import { loanPeople, personKeys, decideMatch, scorePair, DUPE_MIN_SCORE, titleName, normEmail, normPhone, normName, normAddr } from './client_match.js';
import { parseBirthday, setLoanBirthday } from './birthday.js';
import { loadPartnerAliases, canonPartner } from './partner_aliases.js';

const J = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const NOT_DEL = `(l.deleted_at IS NULL OR trim(l.deleted_at) = '')`;
const LIVE_LOAN = `${NOT_DEL} AND l.merged_into_id IS NULL`;
const EDIT_FIELDS = ['first_name', 'last_name', 'email', 'phone', 'address', 'city', 'state', 'postal', 'birthday', 'tags'];
const SYNC_BATCH = 20;
const SCAN_BATCH = 40;
const IMPORT_BATCH = 25;
const LOAN_COLS = `l.id, l.arive_loan_id, l.borrower_name, l.borrower_email, l.borrower_phone, l.co_borrower_first_name, l.co_borrower_last_name,
  l.co_borrower_email, l.co_borrower_phone, l.property_address, l.property_city, l.property_state, l.property_postal, l.referral_name,
  l.borrower_birthday, l.co_borrower_birthday`;

function loanStatus(L) {
  const t = String(L.board_tab || '');
  if (t === 'dead') return 'dead';
  if (t === 'closed' || /^(voucher|import):/.test(String(L.arive_loan_id || ''))) return 'closed';
  return 'active';
}
function ids(a) { return JSON.stringify([...new Set((a || []).map(Number).filter((n) => n > 0))]); }
function cleanState(s) { const t = String(s || '').trim(); return t.length === 2 ? t.toUpperCase() : titleName(t); }

/** Client rows -> matcher shape { id, first_norm, last_norm, name_norm, keys:Set, loanIds:Set }. */
async function loadMatchers(db, clientIds) {
  if (!clientIds.length) return new Map();
  const j = ids(clientIds);
  const [cr, kr, lr] = await db.batch([
    db.prepare(`SELECT id, first_name, last_name, name_norm, full_name, email, phone, address, city, state, birthday, merged_into_id FROM clients WHERE id IN (SELECT value FROM json_each(?1))`).bind(j),
    db.prepare(`SELECT client_id, kind, value FROM client_keys WHERE client_id IN (SELECT value FROM json_each(?1))`).bind(j),
    db.prepare(`SELECT client_id, loan_id FROM client_loans WHERE client_id IN (SELECT value FROM json_each(?1))`).bind(j),
  ]);
  const m = new Map();
  for (const c of cr.results || []) {
    if (c.merged_into_id) continue;
    m.set(c.id, { id: c.id, row: c, first_norm: normName(c.first_name).split(' ')[0] || '', last_norm: normName(c.last_name), name_norm: c.name_norm || normName(c.full_name), keys: new Set(), loanIds: new Set() });
  }
  for (const k of kr.results || []) { const c = m.get(k.client_id); if (c) c.keys.add(k.kind + ':' + k.value); }
  for (const l of lr.results || []) { const c = m.get(l.client_id); if (c) c.loanIds.add(l.loan_id); }
  return m;
}

/** Existing clients that share an email, phone or exact name with any of these people. */
async function candidateIds(db, people) {
  const em = [], ph = [], nm = [];
  for (const p of people) { if (p.email_norm) em.push(p.email_norm); if (p.phone_norm) ph.push(p.phone_norm); if (p.name_norm) nm.push(p.name_norm); }
  if (!em.length && !ph.length && !nm.length) return [];
  const r = await db.prepare(
    `SELECT DISTINCT client_id FROM client_keys WHERE (kind = 'email' AND value IN (SELECT value FROM json_each(?1)))
       OR (kind = 'phone' AND value IN (SELECT value FROM json_each(?2))) OR (kind = 'name' AND value IN (SELECT value FROM json_each(?3))) LIMIT 400`
  ).bind(JSON.stringify(em), JSON.stringify(ph), JSON.stringify(nm)).all();
  return (r.results || []).map((x) => x.client_id);
}

function personRow(p, L) {
  return {
    first: titleName(p.first), last: titleName(p.last), name_norm: p.name_norm,
    email: p.email_norm || '', phone: p.phone_norm || '',
    address: p.role === 'borrower' ? (L.property_address || '') : '', city: p.role === 'borrower' ? (L.property_city || '') : '',
    state: L.property_state || '', postal: p.role === 'borrower' ? (L.property_postal || '') : '', birthday: parseBirthday(p.birthday) || null,
  };
}

/**
 * Link people on loans to clients (match email -> phone -> exact name + another signal; else new client).
 * plan: [{ L, people, forced?: {borrower: clientId|'new'} }]. Returns { created:[ids], linked, touched:[ids] }.
 */
async function linkPeople(db, plan, source, actor) {
  const all = plan.flatMap((x) => x.people);
  const forcedIds = plan.flatMap((x) => Object.values(x.forced || {})).filter((v) => typeof v === 'number' && v > 0);
  const cand = await loadMatchers(db, [...new Set([...(await candidateIds(db, all)), ...forcedIds])]);
  const pool = [...cand.values()];
  const temps = []; // new clients: { tmp, data, keys:Set }
  const links = []; // [clientRef, loanId, role]
  const keyAdds = []; // [clientRef, kind, value]
  const contactUpd = new Map(); // existing id -> fields to fill if blank
  for (const item of plan) {
    const onLoan = new Set();
    for (const p of item.people) {
      let ref = null;
      const forced = item.forced && item.forced[p.role];
      if (forced && forced !== 'new' && cand.has(Number(forced))) ref = Number(forced);
      else if (forced !== 'new') { const m = decideMatch(p, pool, onLoan); if (m) ref = m.id; }
      const data = personRow(p, item.L);
      if (ref == null) {
        const t = { id: 't' + temps.length, tmp: true, data, first_norm: p.first_norm, last_norm: p.last_norm, name_norm: p.name_norm, keys: new Set(), loanIds: new Set() };
        temps.push(t); pool.push(t); ref = t.id;
      } else if (typeof ref === 'string') {
        const t = temps.find((x) => x.id === ref);
        // newer loan wins for contact info on a client created in this batch (loans arrive oldest first)
        if (t) {
          for (const f of ['email', 'phone', 'birthday']) if (data[f] && (!t.data[f] || (f !== 'birthday' && !(f === 'email' && p.shared_email) && !(f === 'phone' && p.shared_phone)))) t.data[f] = data[f];
          if (data.address) { t.data.address = data.address; t.data.city = data.city; t.data.postal = data.postal; if (data.state) t.data.state = data.state; } // address moves as one group
          else if (data.state && !t.data.state) t.data.state = data.state;
        }
      } else if (typeof ref === 'number') {
        const prev = contactUpd.get(ref) || {};
        for (const f of ['email', 'phone', 'birthday', 'state']) if (data[f] && !prev[f]) prev[f] = data[f];
        if (data.address && !prev.address) { prev.address = data.address; prev.city = data.city; prev.postal = data.postal; }
        contactUpd.set(ref, prev);
      }
      const c = pool.find((x) => x.id === ref);
      for (const [k, v] of personKeys(p)) { if (c && !c.keys.has(k + ':' + v)) { c.keys.add(k + ':' + v); keyAdds.push([ref, k, v]); } }
      if (item.L.id) { links.push([ref, item.L.id, p.role]); if (c) c.loanIds.add(item.L.id); }
      onLoan.add(ref); p.client_ref = ref;
    }
  }
  const idOf = new Map();
  if (temps.length) {
    const res = await db.batch(temps.map((t) => db.prepare(
      `INSERT INTO clients (first_name, last_name, full_name, name_norm, email, phone, address, city, state, postal, birthday, source, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
    ).bind(t.data.first || null, t.data.last || null, [t.data.first, t.data.last].filter(Boolean).join(' ') || null, t.data.name_norm || null,
      t.data.email || null, t.data.phone || null, t.data.address || null, t.data.city || null, cleanState(t.data.state) || null, t.data.postal || null,
      t.data.birthday, source, actor || source)));
    temps.forEach((t, i) => idOf.set(t.id, res[i].results[0].id));
  }
  const real = (r) => (typeof r === 'number' ? r : idOf.get(r));
  for (const item of plan) for (const p of item.people) p.client_id = real(p.client_ref);
  const stmts = [];
  for (const [r, k, v] of keyAdds) stmts.push(db.prepare(`INSERT OR IGNORE INTO client_keys (client_id, kind, value) VALUES (?, ?, ?)`).bind(real(r), k, v));
  for (const [r, lid, role] of links) stmts.push(db.prepare(`INSERT OR IGNORE INTO client_loans (client_id, loan_id, role, link_source) VALUES (?, ?, ?, ?)`).bind(real(r), lid, role, source));
  for (const [cid, f] of contactUpd) {
    const simple = Object.keys(f).filter((k) => !['address', 'city', 'postal'].includes(k) && f[k]);
    const sets = simple.map((k) => `${k} = COALESCE(NULLIF(${k}, ''), ?)`);
    if (sets.length) stmts.push(db.prepare(`UPDATE clients SET ${sets.join(', ')} WHERE id = ?`).bind(...simple.map((k) => (k === 'state' ? cleanState(f[k]) : f[k])), cid));
    if (f.address) stmts.push(db.prepare(`UPDATE clients SET address = ?, city = ?, postal = ? WHERE id = ? AND trim(COALESCE(address, '')) = ''`).bind(f.address, f.city || null, f.postal || null, cid));
  }
  if (stmts.length) await db.batch(stmts);
  const touched = [...new Set([...idOf.values(), ...contactUpd.keys()])];
  return { created: [...idOf.values()], linked: links.length, touched };
}

/** Incremental: link team loans that have no client yet (new Arive loans, new voucher stubs). Small batch per call. */
export async function syncUnlinkedLoans(db, limit = SYNC_BATCH) {
  const rows = (await db.prepare(
    `SELECT ${LOAN_COLS} FROM loans l WHERE l.team_match = 1 AND ${LIVE_LOAN}
       AND NOT EXISTS (SELECT 1 FROM client_loans cl WHERE cl.loan_id = l.id) ORDER BY l.id LIMIT ?`
  ).bind(limit).all()).results || [];
  if (!rows.length) return { synced: 0, created: [] };
  const plan = rows.map((L) => ({ L, people: loanPeople(L) })).filter((x) => x.people.length);
  const r = await linkPeople(db, plan, 'sync', 'sync');
  if (r.touched.length) await scanDupesFor(db, r.touched);
  return { synced: rows.length, created: r.created };
}

/** Score these clients against everyone sharing a blocking key; upsert candidates (never touches decided pairs). */
export async function scanDupesFor(db, clientIds) {
  if (!clientIds.length) return { pairs: 0 };
  const j = ids(clientIds);
  const pr = (await db.prepare(
    `SELECT DISTINCT k1.client_id a, k2.client_id b FROM client_keys k1
       JOIN client_keys k2 ON k2.kind = k1.kind AND k2.value = k1.value AND k2.client_id <> k1.client_id
      WHERE k1.client_id IN (SELECT value FROM json_each(?1)) AND k1.kind IN ('email','phone','name','last','toks','addr','coname') LIMIT 3000`
  ).bind(j).all()).results || [];
  if (!pr.length) return { pairs: 0 };
  const m = await loadMatchers(db, [...new Set(pr.flatMap((x) => [x.a, x.b]))]);
  const seen = new Set(); const stmts = [];
  for (const { a, b } of pr) {
    const lo = Math.min(a, b), hi = Math.max(a, b), key = lo + '-' + hi;
    if (seen.has(key)) continue; seen.add(key);
    const A = m.get(lo), B = m.get(hi); if (!A || !B) continue;
    const s = scorePair(A, B);
    if (s.score < DUPE_MIN_SCORE) continue;
    stmts.push(db.prepare(
      `INSERT INTO client_dupes (a_id, b_id, score, reasons) VALUES (?, ?, ?, ?)
       ON CONFLICT(a_id, b_id) DO UPDATE SET score = excluded.score, reasons = excluded.reasons, computed_at = datetime('now')
       WHERE client_dupes.status IN ('open', 'later')`
    ).bind(lo, hi, s.score, JSON.stringify(s.reasons)));
  }
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return { pairs: stmts.length };
}

async function listClients(env) {
  const db = env.DB;
  let sync = { synced: 0 };
  try { sync = await syncUnlinkedLoans(db); } catch (e) { sync = { error: String(e && e.message || e) }; }
  const [cr, dr] = await db.batch([
    db.prepare(
      `SELECT c.id, c.first_name, c.last_name, c.full_name, c.email, c.phone, c.city, c.state, c.tags, c.source, c.birthday,
              COUNT(l.id) n_loans,
              SUM(CASE WHEN l.board_tab = 'closed' OR l.arive_loan_id LIKE 'voucher:%' OR l.arive_loan_id LIKE 'import:%' THEN 1 ELSE 0 END) n_closed,
              SUM(CASE WHEN l.id IS NOT NULL AND COALESCE(l.board_tab,'') NOT IN ('closed','dead') AND l.arive_loan_id NOT LIKE 'voucher:%' AND l.arive_loan_id NOT LIKE 'import:%' THEN 1 ELSE 0 END) n_active,
              MAX(CASE WHEN l.board_tab = 'closed' OR l.arive_loan_id LIKE 'voucher:%' OR l.arive_loan_id LIKE 'import:%' THEN substr(l.est_closing_date, 1, 10) END) last_closed,
              (SELECT l2.referral_name FROM client_loans x JOIN loans l2 ON l2.id = x.loan_id
                 WHERE x.client_id = c.id AND trim(COALESCE(l2.referral_name, '')) <> '' AND lower(trim(l2.referral_name)) <> 'past client'
                 ORDER BY COALESCE(l2.est_closing_date, l2.created_at) DESC LIMIT 1) partner
         FROM clients c
         LEFT JOIN client_loans cl ON cl.client_id = c.id
         LEFT JOIN loans l ON l.id = cl.loan_id AND ${LIVE_LOAN}
        WHERE c.merged_into_id IS NULL GROUP BY c.id`
    ),
    db.prepare(`SELECT COUNT(*) n FROM client_dupes d JOIN clients a ON a.id = d.a_id AND a.merged_into_id IS NULL JOIN clients b ON b.id = d.b_id AND b.merged_into_id IS NULL WHERE d.status = 'open'`),
  ]);
  const aliases = await loadPartnerAliases(db);
  const clients = (cr.results || []).map((c) => {
    const tags = autoTags(c);
    return { ...c, partner: c.partner ? canonPartner(c.partner, aliases) : null, tag_list: tags };
  });
  return { clients, open_dupes: (dr.results || [])[0]?.n || 0, sync };
}
function autoTags(c) {
  const t = [];
  if (c.n_loans >= 2) t.push('Repeat Client');
  if (c.n_closed >= 1) t.push('Past Client');
  if (c.n_active >= 1) t.push('Active Loan');
  if (c.source === 'import') t.push('Imported');
  for (const x of String(c.tags || '').split(',').map((s) => s.trim()).filter(Boolean)) if (!t.includes(x)) t.push(x);
  return t;
}

async function vouchersFor(env, loanIds, client) {
  const db = env.DB;
  const linkRows = loanIds.length ? ((await db.prepare(
    `SELECT keep_loan_id, voucher_id FROM loan_merges WHERE kind = 'arive_voucher' AND keep_loan_id IN (SELECT value FROM json_each(?1))`
  ).bind(ids(loanIds)).all()).results || []) : [];
  const out = { linked: [], unlinked: [] };
  if (!env.VOUCHERS_DB) return out;
  const vids = [...new Set(linkRows.map((r) => Number(r.voucher_id)))];
  const cols = `id, borrower, loan_amount, closing_date, status, referral_contact, purchase_refinance, loan_type, state, investor, interest_rate, loan_officer`;
  try {
    if (vids.length) {
      const vr = (await env.VOUCHERS_DB.prepare(`SELECT ${cols} FROM loans WHERE id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(vids)).all()).results || [];
      const byId = new Map(vr.map((v) => [Number(v.id), v]));
      for (const r of linkRows) { const v = byId.get(Number(r.voucher_id)); if (v) out.linked.push({ ...v, loan_id: r.keep_loan_id }); }
    }
    // Same-name vouchers not linked to any loan (read-only suggestion)
    const last = String(client.last_name || '').trim();
    if (last.length >= 2) {
      const cand = (await env.VOUCHERS_DB.prepare(`SELECT ${cols} FROM loans WHERE borrower LIKE ?1 ORDER BY closing_date DESC LIMIT 25`).bind('%' + last + '%').all()).results || [];
      const fn = normName(client.first_name).split(' ')[0], ln = normName(last);
      const hits = cand.filter((v) => { const n = normName(v.borrower); return !vids.includes(Number(v.id)) && n.includes(ln) && (!fn || n.split(/\s+/).some((w) => w === fn || (w.length >= 3 && fn.startsWith(w)) || (fn.length >= 3 && w.startsWith(fn)))); });
      if (hits.length) {
        const anyLinked = new Set(((await db.prepare(`SELECT voucher_id FROM loan_merges WHERE kind = 'arive_voucher' AND voucher_id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(hits.map((h) => h.id))).all()).results || []).map((r) => Number(r.voucher_id)));
        out.unlinked = hits.filter((h) => !anyLinked.has(Number(h.id))).slice(0, 10);
      }
    }
  } catch (e) { out.error = String(e && e.message || e); }
  return out;
}

async function clientDetail(env, id) {
  const db = env.DB;
  let c = await db.prepare(`SELECT * FROM clients WHERE id = ?`).bind(id).first();
  if (!c) return J({ error: 'Client not found' }, 404);
  if (c.merged_into_id) return J({ redirect: c.merged_into_id, merged: true });
  const loans = (await db.prepare(
    `SELECT l.id, l.arive_loan_id, l.borrower_name, l.co_borrower_first_name, l.co_borrower_last_name, l.stage, l.board_tab, l.loan_purpose, l.lender,
            l.est_closing_date, l.base_loan_amount, l.property_address, l.property_city, l.property_state, l.referral_name, l.created_at, cl.role
       FROM client_loans cl JOIN loans l ON l.id = cl.loan_id AND ${LIVE_LOAN}
      WHERE cl.client_id = ? ORDER BY COALESCE(l.est_closing_date, l.created_at) DESC`
  ).bind(id).all()).results || [];
  const aliases = await loadPartnerAliases(db);
  for (const L of loans) { L.status = loanStatus(L); if (L.referral_name) L.referral_name = canonPartner(L.referral_name, aliases); }
  const lids = loans.map((L) => L.id);
  const j = ids(lids);
  const [tr, nr, er, cn, dr] = await db.batch([
    db.prepare(`SELECT id, text, due_date, done, done_at, kind, alert_category, loan_id, client_name, alert_meta FROM todos
                 WHERE loan_id IN (SELECT value FROM json_each(?1)) AND dismissed_at IS NULL
                   AND (kind IN ('day_after','first_payment','six_month','anniversary','birthday') OR alert_category = 'remind_later')
                 ORDER BY done, due_date LIMIT 60`).bind(j),
    db.prepare(`SELECT id, loan_id, kind, body, author_email, created_at FROM loan_notes WHERE loan_id IN (SELECT value FROM json_each(?1)) ORDER BY created_at DESC LIMIT 80`).bind(j),
    db.prepare(`SELECT id, loan_id, kind, old_value, new_value, actor, created_at FROM loan_events WHERE loan_id IN (SELECT value FROM json_each(?1)) ORDER BY created_at DESC LIMIT 60`).bind(j),
    db.prepare(`SELECT id, kind, body, author_email, created_at FROM client_notes WHERE client_id = ? ORDER BY created_at DESC LIMIT 60`).bind(id),
    db.prepare(`SELECT d.id, d.score, d.reasons, d.status, CASE WHEN d.a_id = ?1 THEN d.b_id ELSE d.a_id END other_id, o.full_name other_name
                  FROM client_dupes d JOIN clients o ON o.id = (CASE WHEN d.a_id = ?1 THEN d.b_id ELSE d.a_id END) AND o.merged_into_id IS NULL
                 WHERE (d.a_id = ?1 OR d.b_id = ?1) AND d.status IN ('open','later') ORDER BY d.score DESC LIMIT 5`).bind(id),
  ]);
  const lname = new Map(loans.map((L) => [L.id, L.borrower_name]));
  const timeline = [
    ...(nr.results || []).map((n) => ({ at: n.created_at, type: n.kind || 'note', body: n.body, by: n.author_email, loan_id: n.loan_id, loan: lname.get(n.loan_id) })),
    ...(er.results || []).map((e) => ({ at: e.created_at, type: 'event:' + e.kind, old: e.old_value, new: e.new_value, by: e.actor, loan_id: e.loan_id, loan: lname.get(e.loan_id) })),
    ...(cn.results || []).map((n) => ({ at: n.created_at, type: 'client:' + n.kind, body: n.body, by: n.author_email })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 120);
  const vouchers = await vouchersFor(env, lids, c);
  const nClosed = loans.filter((L) => L.status === 'closed').length;
  c.tag_list = autoTags({ ...c, n_loans: loans.length, n_closed: nClosed, n_active: loans.filter((L) => L.status === 'active').length });
  return J({ client: c, loans, vouchers, todos: tr.results || [], timeline, dupes: (dr.results || []).map((d) => ({ ...d, reasons: safeJson(d.reasons, []) })) });
}
function safeJson(s, d) { try { return JSON.parse(s); } catch (_) { return d; } }

function cleanField(f, v) {
  const s = v == null ? '' : String(v).trim();
  if (f === 'email') { if (s && !normEmail(s)) throw new Error('Invalid email'); return normEmail(s) || null; }
  if (f === 'phone') { if (s && !normPhone(s)) throw new Error('Phone must have 10 digits'); return normPhone(s) || null; }
  if (f === 'birthday') { if (!s) return null; const b = parseBirthday(s); if (!b) throw new Error('Birthday must be MM-DD-YYYY'); return b; }
  if (f === 'state') return cleanState(s) || null;
  if (f === 'tags') return s.split(',').map((x) => titleName(x.trim())).filter(Boolean).join(', ') || null;
  if (f === 'first_name' || f === 'last_name') return titleName(s).slice(0, 80) || null;
  return s.slice(0, 200) || null;
}
function keysForClient(c) {
  const p = { first_norm: normName(c.first_name).split(' ')[0] || '', last_norm: normName(c.last_name), email_norm: normEmail(c.email), phone_norm: normPhone(c.phone), addr: normAddr(c.address), state: String(c.state || '').trim().toLowerCase() };
  p.name_norm = normName([c.first_name, c.last_name].filter(Boolean).join(' '));
  return personKeys(p);
}

async function patchClient(env, user, id, body) {
  const db = env.DB;
  const c = await db.prepare(`SELECT * FROM clients WHERE id = ? AND merged_into_id IS NULL`).bind(id).first();
  if (!c) return J({ error: 'Client not found' }, 404);
  const upd = {}; const changes = [];
  try {
    for (const f of EDIT_FIELDS) if (Object.prototype.hasOwnProperty.call(body, f)) {
      const v = cleanField(f, body[f]);
      if ((v || null) !== (c[f] || null)) { upd[f] = v; changes.push(f); }
    }
  } catch (e) { return J({ error: e.message }, 400); }
  if (!changes.length) return J({ ok: true, unchanged: true });
  const next = { ...c, ...upd };
  next.full_name = [next.first_name, next.last_name].filter(Boolean).join(' ');
  next.name_norm = normName(next.full_name);
  const manual = new Set(safeJson(c.manual_fields, [])); changes.forEach((f) => manual.add(f));
  const sets = Object.keys(upd).map((k) => `${k} = ?`);
  const stmts = [db.prepare(`UPDATE clients SET ${sets.join(', ')}, full_name = ?, name_norm = ?, manual_fields = ?, updated_at = datetime('now') WHERE id = ?`)
    .bind(...Object.values(upd), next.full_name, next.name_norm, JSON.stringify([...manual]), id)];
  for (const [k, v] of keysForClient(next)) stmts.push(db.prepare(`INSERT OR IGNORE INTO client_keys (client_id, kind, value) VALUES (?, ?, ?)`).bind(id, k, v));
  const label = { first_name: 'First Name', last_name: 'Last Name', email: 'Email', phone: 'Phone', address: 'Address', city: 'City', state: 'State', postal: 'Zip', birthday: 'Birthday', tags: 'Tags' };
  stmts.push(db.prepare(`INSERT INTO client_notes (client_id, kind, body, author_email) VALUES (?, 'edit', ?, ?)`).bind(id, 'Updated ' + changes.map((f) => label[f]).join(', '), user.email || null));
  await db.batch(stmts);
  let birthdayLoans = 0;
  if (changes.includes('birthday')) {
    const links = (await db.prepare(`SELECT loan_id, role FROM client_loans WHERE client_id = ?`).bind(id).all()).results || [];
    for (const l of links.slice(0, 15)) { const r = await setLoanBirthday(db, l.loan_id, l.role === 'co_borrower' ? 'co_borrower' : 'borrower', upd.birthday || null, 'manual'); if (r.ok) birthdayLoans++; }
  }
  if (changes.some((f) => ['first_name', 'last_name', 'email', 'phone', 'address'].includes(f))) await scanDupesFor(db, [id]);
  return J({ ok: true, changed: changes, birthday_loans: birthdayLoans });
}

async function listDupes(env, url) {
  const db = env.DB;
  const status = url.searchParams.get('status') === 'later' ? 'later' : 'open';
  const rows = (await db.prepare(
    `SELECT d.id, d.a_id, d.b_id, d.score, d.reasons, d.status FROM client_dupes d
       JOIN clients a ON a.id = d.a_id AND a.merged_into_id IS NULL JOIN clients b ON b.id = d.b_id AND b.merged_into_id IS NULL
      WHERE d.status = ? ORDER BY d.score DESC, d.id LIMIT 60`
  ).bind(status).all()).results || [];
  const cids = [...new Set(rows.flatMap((r) => [r.a_id, r.b_id]))];
  const cmap = await clientCards(db, cids);
  return J({ dupes: rows.map((r) => ({ ...r, reasons: safeJson(r.reasons, []), a: cmap.get(r.a_id), b: cmap.get(r.b_id) })) });
}
async function clientCards(db, cids) {
  if (!cids.length) return new Map();
  const j = ids(cids);
  const [cr, lr] = await db.batch([
    db.prepare(`SELECT id, first_name, last_name, full_name, email, phone, address, city, state, postal, birthday, tags, manual_fields, source, created_at FROM clients WHERE id IN (SELECT value FROM json_each(?1))`).bind(j),
    db.prepare(`SELECT cl.client_id, cl.role, l.id, l.arive_loan_id, l.borrower_name, l.stage, l.board_tab, l.loan_purpose, l.est_closing_date, l.property_address
                  FROM client_loans cl JOIN loans l ON l.id = cl.loan_id AND ${LIVE_LOAN} WHERE cl.client_id IN (SELECT value FROM json_each(?1)) ORDER BY l.est_closing_date DESC`).bind(j),
  ]);
  const m = new Map((cr.results || []).map((c) => [c.id, { ...c, manual_fields: safeJson(c.manual_fields, []), loans: [] }]));
  for (const L of lr.results || []) { const c = m.get(L.client_id); if (c) c.loans.push({ ...L, status: loanStatus(L) }); }
  return m;
}

async function decideDupe(env, user, id, body) {
  const d = String(body.decision || '');
  if (!['not_dupe', 'later', 'open'].includes(d)) return J({ error: 'decision must be not_dupe, later or open' }, 400);
  const r = await env.DB.prepare(`UPDATE client_dupes SET status = ?, decided_by = ?, decided_at = datetime('now') WHERE id = ? AND status <> 'merged'`).bind(d, user.email || null, id).run();
  return J({ ok: !!(r.meta && r.meta.changes) });
}

async function scanBatch(env, body) {
  const db = env.DB;
  const after = Math.max(0, Number(body.after_id) || 0);
  const rows = (await db.prepare(`SELECT id FROM clients WHERE merged_into_id IS NULL AND id > ? ORDER BY id LIMIT ?`).bind(after, SCAN_BATCH).all()).results || [];
  const list = rows.map((r) => r.id);
  const s = await scanDupesFor(db, list);
  return J({ ok: true, scanned: list.length, pairs: s.pairs, next_after_id: list.length === SCAN_BATCH ? list[list.length - 1] : null });
}

async function mergeClients(env, user, body) {
  const db = env.DB;
  const S = Number(body.survivor_id), M = Number(body.merged_id);
  if (!S || !M || S === M) return J({ error: 'survivor_id and merged_id required' }, 400);
  const cm = await clientCards(db, [S, M]);
  const s = cm.get(S), m = cm.get(M);
  if (!s || !m) return J({ error: 'Client not found' }, 404);
  const full = await db.prepare(`SELECT id, merged_into_id FROM clients WHERE id IN (?, ?)`).bind(S, M).all();
  if ((full.results || []).some((r) => r.merged_into_id)) return J({ error: 'One of these clients was already merged' }, 409);
  const choices = body.choices || {};
  const sMan = new Set(s.manual_fields), mMan = new Set(m.manual_fields);
  const final = {}; const picked = {};
  for (const f of EDIT_FIELDS) {
    let from;
    if (choices[f] === 'merged' || choices[f] === 'survivor') from = choices[f];
    else if (!s[f] && m[f]) from = 'merged';
    else if (m[f] && mMan.has(f) && !sMan.has(f)) from = 'merged'; // manual first
    else from = 'survivor';
    if (f === 'tags' && choices[f] !== 'survivor' && choices[f] !== 'merged') {
      final.tags = [...new Set([s.tags, m.tags].flatMap((t) => String(t || '').split(',')).map((x) => x.trim()).filter(Boolean))].join(', ') || null;
      picked.tags = 'both'; continue;
    }
    final[f] = (from === 'merged' ? m[f] : s[f]) || null; picked[f] = from;
  }
  final.full_name = [final.first_name, final.last_name].filter(Boolean).join(' ');
  final.name_norm = normName(final.full_name);
  const manual = [...new Set([...sMan, ...mMan])];
  const counts = (await db.batch([
    db.prepare(`SELECT COUNT(*) n FROM client_loans WHERE client_id = ?`).bind(M),
    db.prepare(`SELECT COUNT(*) n FROM client_notes WHERE client_id = ?`).bind(M),
    db.prepare(`SELECT COUNT(*) n FROM loan_merges WHERE kind = 'arive_voucher' AND keep_loan_id IN (SELECT loan_id FROM client_loans WHERE client_id = ?)`).bind(M),
    db.prepare(`SELECT COUNT(*) n FROM todos WHERE dismissed_at IS NULL AND loan_id IN (SELECT loan_id FROM client_loans WHERE client_id = ?)`).bind(M),
  ])).map((r) => (r.results || [])[0]?.n || 0);
  const moved = { loans: counts[0], notes: counts[1], vouchers: counts[2], todos: counts[3] };
  const snapshot = JSON.stringify({ survivor: s, merged: m });
  const fields = Object.keys(final);
  const stmts = [
    db.prepare(`UPDATE clients SET ${fields.map((f) => f + ' = ?').join(', ')}, manual_fields = ?, updated_at = datetime('now') WHERE id = ?`).bind(...fields.map((f) => final[f]), JSON.stringify(manual), S),
    db.prepare(`INSERT OR IGNORE INTO client_loans (client_id, loan_id, role, link_source) SELECT ?, loan_id, role, 'merge' FROM client_loans WHERE client_id = ?`).bind(S, M),
    db.prepare(`DELETE FROM client_loans WHERE client_id = ?`).bind(M),
    db.prepare(`INSERT OR IGNORE INTO client_keys (client_id, kind, value) SELECT ?, kind, value FROM client_keys WHERE client_id = ?`).bind(S, M),
    db.prepare(`DELETE FROM client_keys WHERE client_id = ?`).bind(M),
    db.prepare(`UPDATE client_notes SET client_id = ? WHERE client_id = ?`).bind(S, M),
    db.prepare(`UPDATE clients SET merged_into_id = ?, merged_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).bind(S, M),
    db.prepare(`UPDATE client_dupes SET status = 'merged', decided_by = ?, decided_at = datetime('now') WHERE a_id = ? AND b_id = ?`).bind(user.email || null, Math.min(S, M), Math.max(S, M)),
    db.prepare(`UPDATE client_dupes SET status = 'merged', decided_at = datetime('now') WHERE (a_id = ? OR b_id = ?) AND status IN ('open','later')`).bind(M, M),
    db.prepare(`INSERT INTO client_merges (survivor_id, merged_id, choices, snapshot, moved, actor) VALUES (?, ?, ?, ?, ?, ?)`).bind(S, M, JSON.stringify(picked), snapshot, JSON.stringify(moved), user.email || null),
    db.prepare(`INSERT INTO client_notes (client_id, kind, body, author_email) VALUES (?, 'merge', ?, ?)`).bind(S,
      `Merged ${m.full_name || 'client #' + M} into this client (${moved.loans} loan${moved.loans === 1 ? '' : 's'}, ${moved.vouchers} voucher link${moved.vouchers === 1 ? '' : 's'}, ${moved.todos} to-do${moved.todos === 1 ? '' : 's'}, ${moved.notes} note${moved.notes === 1 ? '' : 's'})`, user.email || null),
  ];
  await db.batch(stmts);
  if (final.birthday && final.birthday !== s.birthday) {
    const links = (await db.prepare(`SELECT loan_id, role FROM client_loans WHERE client_id = ?`).bind(S).all()).results || [];
    for (const l of links.slice(0, 15)) await setLoanBirthday(db, l.loan_id, l.role === 'co_borrower' ? 'co_borrower' : 'borrower', final.birthday, 'manual');
  }
  await scanDupesFor(db, [S]);
  return J({ ok: true, survivor_id: S, merged_id: M, moved, picked });
}

/* ---------------- Import ---------------- */
function importPeople(row) {
  const name = String(row.name || '').trim();
  const first = String(row.first_name || '').trim(), last = String(row.last_name || '').trim();
  const borrower = name || [first, last].filter(Boolean).join(' ');
  const coName = String(row.co_borrower || '').trim();
  const coParts = coName.split(/\s+/).filter(Boolean);
  const L = {
    borrower_name: borrower, borrower_email: row.email || '', borrower_phone: row.phone || '',
    co_borrower_first_name: coParts[0] || '', co_borrower_last_name: coParts.slice(1).join(' '),
    co_borrower_email: row.co_borrower_email || '', co_borrower_phone: row.co_borrower_phone || '',
    property_address: row.address || '', property_city: row.city || '', property_state: row.state || '', property_postal: row.postal || '',
    referral_name: row.partner || '', borrower_birthday: parseBirthday(row.birthday) || null, co_borrower_birthday: parseBirthday(row.co_borrower_birthday) || null,
  };
  if (first && last && !name) { L.borrower_name = first + ' ' + last; }
  const people = loanPeople(L);
  if (first && last && !name && people[0]) { people[0].first = first; people[0].last = last; people[0].full = first + ' ' + last; people[0].name_norm = normName(people[0].full); people[0].first_norm = normName(first).split(' ')[0]; people[0].last_norm = normName(last); }
  return { L, people };
}
function parseMoney(v) { const n = Number(String(v || '').replace(/[$,\s]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n) : null; }
function parseClose(v) {
  const iso = parseCloseRaw(v);
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return y >= 1950 && y <= 2100 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? iso : null;
}
function parseCloseRaw(v) {
  const s = String(v || '').trim(); if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s)) { const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000); return d.toISOString().slice(0, 10); }
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})$/);
  if (m) { const y = m[3].length === 2 ? (Number(m[3]) > 50 ? '19' : '20') + m[3] : m[3]; return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; }
  m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return null;
}
function rowHasLoan(row) { return !!(parseClose(row.closing_date) || parseMoney(row.loan_amount) || String(row.lender || '').trim() || String(row.purpose || '').trim()); }

async function importCheck(env, body) {
  const db = env.DB;
  const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, IMPORT_BATCH);
  const prepared = rows.map((r) => ({ r, ...importPeople(r.data || {}) }));
  const all = prepared.flatMap((x) => x.people);
  const cand = await loadMatchers(db, await candidateIds(db, all));
  // also block on last name + toks + address for fuzzy candidates
  const extra = [];
  const lastVals = [...new Set(all.map((p) => p.last_norm).filter(Boolean))];
  const addrVals = [...new Set(all.map((p) => p.addr).filter(Boolean))];
  if (lastVals.length || addrVals.length) {
    const r = await db.prepare(`SELECT DISTINCT client_id FROM client_keys WHERE (kind = 'last' AND value IN (SELECT value FROM json_each(?1))) OR (kind = 'addr' AND value IN (SELECT value FROM json_each(?2))) LIMIT 400`).bind(JSON.stringify(lastVals), JSON.stringify(addrVals)).all();
    for (const x of r.results || []) if (!cand.has(x.client_id)) extra.push(x.client_id);
  }
  if (extra.length) for (const [k, v] of await loadMatchers(db, extra)) cand.set(k, v);
  const pool = [...cand.values()];
  const cards = await clientCards(db, pool.map((c) => c.id).slice(0, 200));
  const out = prepared.map(({ r, L, people }) => {
    const data = r.data || {};
    const close = parseClose(data.closing_date);
    const res = { idx: r.idx, people: [], has_loan: rowHasLoan(data), closing_date: close, warnings: [] };
    if (!people.length) res.warnings.push('No Name');
    if (data.closing_date && !close) res.warnings.push('Closing Date Not Recognized');
    if (close && close > new Date().toISOString().slice(0, 10)) res.warnings.push('Closing Date Is In The Future');
    if (data.birthday && !parseBirthday(data.birthday)) res.warnings.push('Birthday Not Recognized');
    for (const p of people) {
      const me = { id: 'new', first_norm: p.first_norm, last_norm: p.last_norm, name_norm: p.name_norm, keys: new Set(personKeys(p).map(([k, v]) => k + ':' + v)), loanIds: new Set() };
      const auto = decideMatch(p, pool, new Set());
      const scored = pool.map((c) => ({ c, s: scorePair(me, c) })).filter((x) => x.s.score >= DUPE_MIN_SCORE || (auto && x.c.id === auto.id))
        .sort((a, b) => b.s.score - a.s.score).slice(0, 3);
      const matches = scored.map(({ c, s }) => {
        const card = cards.get(c.id) || {};
        const sameLoan = close && (card.loans || []).find((L) => L.est_closing_date && Math.abs((Date.parse(L.est_closing_date.slice(0, 10)) - Date.parse(close)) / 86400000) <= 5);
        return { client_id: c.id, name: card.full_name, email: card.email, phone: card.phone, n_loans: (card.loans || []).length, score: s.score, reasons: s.reasons,
          auto: !!(auto && auto.id === c.id), auto_how: auto && auto.id === c.id ? auto.how : null, same_loan: sameLoan ? { id: sameLoan.id, closing_date: sameLoan.est_closing_date } : null };
      });
      res.people.push({ role: p.role, name: titleName(p.full), email: p.email_norm, phone: p.phone_norm, matches, suggestion: auto ? 'link:' + auto.id : 'new' });
    }
    const b = res.people[0];
    const am = b && b.matches.find((m) => m.auto);
    if (am && am.same_loan) { const d = am.same_loan.closing_date.slice(0, 10).split('-'); res.warnings.push('Loan Already On File (Closed ' + d[1] + '-' + d[2] + '-' + d[0] + ')'); }
    res.suggest_loan = res.has_loan && !(am && am.same_loan);
    return res;
  });
  return J({ rows: out });
}

async function importStart(env, user, body) {
  const r = await env.DB.prepare(`INSERT INTO client_imports (filename, row_count, created_by) VALUES (?, ?, ?) RETURNING id`)
    .bind(String(body.filename || 'import').slice(0, 120), Number(body.row_count) || 0, user.email || null).first();
  return J({ ok: true, import_id: r.id });
}

async function importCommit(env, user, body) {
  const db = env.DB;
  const impId = Number(body.import_id);
  const imp = impId ? await db.prepare(`SELECT id FROM client_imports WHERE id = ?`).bind(impId).first() : null;
  if (!imp) return J({ error: 'import_id required (POST /api/crm/import/start first)' }, 400);
  const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, IMPORT_BATCH).filter((r) => r && r.action !== 'skip');
  const stubs = []; const plan = []; const results = [];
  for (const r of rows) {
    const data = r.data || {};
    const { L, people } = importPeople(data);
    if (!people.length) { results.push({ idx: r.idx, error: 'No Name' }); continue; }
    const forced = { borrower: r.action && String(r.action).startsWith('link:') ? Number(String(r.action).slice(5)) : (r.action === 'auto' ? undefined : 'new') };
    if (r.co_action) forced.co_borrower = String(r.co_action).startsWith('link:') ? Number(String(r.co_action).slice(5)) : (r.co_action === 'new' ? 'new' : undefined);
    const wantLoan = r.create_loan !== false && rowHasLoan(data);
    const item = { L: { ...L, id: null }, people, forced, r, wantLoan };
    if (wantLoan) {
      const close = parseClose(data.closing_date);
      const purpose = /refi/i.test(data.purpose || '') ? 'Refinance' : (/purch/i.test(data.purpose || '') ? 'Purchase' : (String(data.purpose || '').trim() || null));
      const co = people.find((p) => p.role === 'co_borrower');
      stubs.push({ item, stmt: db.prepare(
        `INSERT INTO loans (arive_loan_id, borrower_name, borrower_email, borrower_email_source, borrower_phone, borrower_phone_source,
            co_borrower_first_name, co_borrower_last_name, co_borrower_email, co_borrower_phone, co_borrower_source,
            property_address, property_city, property_state, property_postal, base_loan_amount, lender, lender_source, loan_purpose, referral_name,
            est_closing_date, est_closing_source, stage, board_tab, team_match, borrower_birthday, borrower_birthday_source, co_borrower_birthday, co_borrower_birthday_source,
            ingested_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMMISSION_PAID', 'closed', 1, ?, ?, ?, ?, datetime('now'), datetime('now')) RETURNING id`
      ).bind('import:' + impId + '-' + (Number(r.idx) + 1), titleName(L.borrower_name) || 'Borrower',
        normEmail(L.borrower_email) || null, normEmail(L.borrower_email) ? 'manual' : null, normPhone(L.borrower_phone) || null, normPhone(L.borrower_phone) ? 'manual' : null,
        co ? titleName(co.first) || null : null, co ? titleName(co.last) || null : null, co ? normEmail(L.co_borrower_email) || null : null, co ? normPhone(L.co_borrower_phone) || null : null, co ? 'manual' : null,
        L.property_address || null, L.property_city || null, cleanState(L.property_state) || null, L.property_postal || null,
        parseMoney(data.loan_amount), String(data.lender || '').trim() || null, String(data.lender || '').trim() ? 'manual' : null, purpose, String(data.partner || '').trim() || null,
        close, close ? 'manual' : null, L.borrower_birthday, L.borrower_birthday ? 'manual' : null, L.co_borrower_birthday, L.co_borrower_birthday ? 'manual' : null) });
    }
    plan.push(item);
  }
  if (stubs.length) {
    const res = await db.batch(stubs.map((s) => s.stmt));
    stubs.forEach((s, i) => { s.item.L.id = res[i].results[0].id; });
  }
  const linked = plan.length ? await linkPeople(db, plan, 'import', 'import-' + impId) : { created: [], touched: [] };
  const notes = [];
  for (const item of plan) {
    const b = item.people[0];
    const txt = String(item.r.data.notes || '').trim();
    if (txt) notes.push(db.prepare(`INSERT INTO client_notes (client_id, kind, body, author_email) VALUES (?, 'note', ?, ?)`).bind(b.client_id, txt.slice(0, 4000), user.email || null));
    notes.push(db.prepare(`INSERT INTO client_notes (client_id, kind, body, author_email) VALUES (?, 'import', ?, ?)`).bind(b.client_id,
      'Imported from ' + (body.filename || 'file') + ' (row ' + (Number(item.r.idx) + 2) + ')' + (item.L.id ? ', closed loan added' : ''), user.email || null));
    // client fields the loan row does not carry
    const tags = String(item.r.data.tags || '').split(',').map((x) => titleName(x.trim())).filter(Boolean).join(', ');
    if (tags) notes.push(db.prepare(`UPDATE clients SET tags = TRIM(COALESCE(tags || ', ', '') || ?) WHERE id = ?`).bind(tags, b.client_id));
    if (!item.L.id) {
      const bd = parseBirthday(item.r.data.birthday);
      if (bd) notes.push(db.prepare(`UPDATE clients SET birthday = COALESCE(birthday, ?) WHERE id = ?`).bind(bd, b.client_id));
    }
    results.push({ idx: item.r.idx, client_id: b.client_id, co_client_id: item.people[1] ? item.people[1].client_id : null, loan_id: item.L.id });
  }
  const nNew = linked.created.length, nLoans = stubs.length;
  notes.push(db.prepare(`UPDATE client_imports SET client_count = client_count + ?, loan_count = loan_count + ? WHERE id = ?`).bind(nNew, nLoans, impId));
  await db.batch(notes);
  if (linked.touched.length) await scanDupesFor(db, linked.touched);
  return J({ ok: true, results, clients_created: nNew, loans_created: nLoans });
}

async function addNote(env, user, id, body) {
  const txt = String(body.body || '').trim();
  if (!txt) return J({ error: 'Note is empty' }, 400);
  const c = await env.DB.prepare(`SELECT id FROM clients WHERE id = ? AND merged_into_id IS NULL`).bind(id).first();
  if (!c) return J({ error: 'Client not found' }, 404);
  await env.DB.prepare(`INSERT INTO client_notes (client_id, kind, body, author_email) VALUES (?, 'note', ?, ?)`).bind(id, txt.slice(0, 4000), user.email || null).run();
  return J({ ok: true });
}

const CRM_ROUTE = /^\/api\/crm\/(clients(\/\d+(\/notes)?)?|dupes(\/(\d+|scan))?|merge|import\/(check|start|commit))$/;
/** Router. Returns null when the path is not a CRM client route (so /api/crm/broadcast-started etc. keep working). */
export async function handleCrm(request, env, user, url, path) {
  if (!CRM_ROUTE.test(path)) return null; // never read the body of other /api/crm/* routes
  const method = request.method;
  const body = method === 'POST' || method === 'PATCH' ? await request.json().catch(() => ({})) : {};
  let m;
  try {
    if (path === '/api/crm/clients' && method === 'GET') return J(await listClients(env));
    if ((m = path.match(/^\/api\/crm\/clients\/(\d+)$/))) {
      if (method === 'GET') return await clientDetail(env, Number(m[1]));
      if (method === 'PATCH') return await patchClient(env, user, Number(m[1]), body);
    }
    if ((m = path.match(/^\/api\/crm\/clients\/(\d+)\/notes$/)) && method === 'POST') return await addNote(env, user, Number(m[1]), body);
    if (path === '/api/crm/dupes' && method === 'GET') return await listDupes(env, url);
    if (path === '/api/crm/dupes/scan' && method === 'POST') return await scanBatch(env, body);
    if ((m = path.match(/^\/api\/crm\/dupes\/(\d+)$/)) && method === 'POST') return await decideDupe(env, user, Number(m[1]), body);
    if (path === '/api/crm/merge' && method === 'POST') return await mergeClients(env, user, body);
    if (path === '/api/crm/import/check' && method === 'POST') return await importCheck(env, body);
    if (path === '/api/crm/import/start' && method === 'POST') return await importStart(env, user, body);
    if (path === '/api/crm/import/commit' && method === 'POST') return await importCommit(env, user, body);
  } catch (e) {
    return J({ error: String(e && e.message || e) }, 500);
  }
  return null;
}
export const CRM_LIMITS = { SYNC_BATCH, SCAN_BATCH, IMPORT_BATCH };
