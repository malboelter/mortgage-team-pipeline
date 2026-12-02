import { TEAM } from './team.js';
/**
 * Partner contact info (email / phone / company) + manual partners.
 * Company D1 only — the Funding Vouchers DB is read-only and never written.
 * Keyed by normalized partner name (same key as partner_notes / exclusions).
 */

export function partnerNorm(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

export function normEmail(v) {
  const e = String(v || '').trim().toLowerCase().replace(/^mailto:/, '');
  return EMAIL_RE.test(e) ? e : null;
}

function isTeamEmail(e) {
  return String(e || '').toLowerCase().endsWith('@' + TEAM.internalDomain);
}

function clean(v, max) {
  const t = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, max) : null;
}

function parseList(v) {
  if (Array.isArray(v)) return v;
  if (v == null || v === '') return [];
  try {
    const j = JSON.parse(v);
    if (Array.isArray(j)) return j;
  } catch (_) { /* comma list */ }
  return String(v).split(/[,;\s]+/);
}

export async function ensurePartnerContactsTable(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS partner_contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      partner_name TEXT NOT NULL,
      partner_name_norm TEXT NOT NULL UNIQUE,
      company TEXT,
      email TEXT,
      extra_emails TEXT NOT NULL DEFAULT '[]',
      phone TEXT,
      is_manual INTEGER NOT NULL DEFAULT 0,
      no_follow_up INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`
  ).run();
}

export function shapeContact(r) {
  if (!r) return null;
  const extra = parseList(r.extra_emails).map(normEmail).filter(Boolean);
  const primary = normEmail(r.email);
  const emails = [];
  if (primary) emails.push(primary);
  for (const e of extra) if (!emails.includes(e)) emails.push(e);
  return {
    id: r.id,
    name: r.partner_name,
    norm: r.partner_name_norm,
    company: r.company || null,
    email: primary,
    extra_emails: extra.filter((e) => e !== primary),
    emails,
    phone: r.phone || null,
    is_manual: !!Number(r.is_manual),
    no_follow_up: !!Number(r.no_follow_up || 0),
    updated_at: r.updated_at || null,
  };
}

export async function listPartnerContacts(db) {
  try {
    const rows = (await db.prepare(`SELECT * FROM partner_contacts ORDER BY partner_name`).all()).results || [];
    return rows.map(shapeContact);
  } catch (_) {
    return [];
  }
}

export async function getPartnerContact(db, name) {
  const key = partnerNorm(name);
  if (!key) return null;
  try {
    return shapeContact(await db.prepare(`SELECT * FROM partner_contacts WHERE partner_name_norm = ?`).bind(key).first());
  } catch (_) {
    return null;
  }
}

function validateContactInput(body) {
  const errors = [];
  const rawEmail = clean(body.email, 200);
  const email = rawEmail ? normEmail(rawEmail) : null;
  if (rawEmail && !email) errors.push('Invalid Email: ' + rawEmail);
  if (email && isTeamEmail(email)) errors.push('Use The Partner\'s Own Email (Not A Team Address): ' + email);
  const extras = [];
  for (const raw of parseList(body.extra_emails)) {
    const t = String(raw || '').trim();
    if (!t) continue;
    const e = normEmail(t);
    if (!e) { errors.push('Invalid Email: ' + t); continue; }
    if (isTeamEmail(e)) { errors.push('Use The Partner\'s Own Email (Not A Team Address): ' + e); continue; }
    if (e !== email && !extras.includes(e)) extras.push(e);
  }
  const phone = clean(body.phone, 40);
  const company = body.company !== undefined ? clean(body.company, 160) : undefined;
  return { errors, email, extras: extras.slice(0, 10), phone, company };
}

/** Save email/phone (and company) for any partner (voucher or manual). */
export async function savePartnerContact(db, body, userEmail) {
  await ensurePartnerContactsTable(db);
  const name = clean(body.name || body.partner_name, 160);
  if (!name) return { ok: false, error: 'Partner name required' };
  const v = validateContactInput(body);
  if (v.errors.length) return { ok: false, error: v.errors.join('; ') };
  const key = partnerNorm(name);
  const existing = await db.prepare(`SELECT * FROM partner_contacts WHERE partner_name_norm = ?`).bind(key).first();
  if (existing) {
    await db.prepare(
      `UPDATE partner_contacts SET email = ?, extra_emails = ?, phone = ?, company = COALESCE(?, company),
         updated_by = ?, updated_at = datetime('now') WHERE id = ?`
    ).bind(v.email, JSON.stringify(v.extras), v.phone, v.company === undefined ? null : v.company, userEmail || null, existing.id).run();
  } else {
    await db.prepare(
      `INSERT INTO partner_contacts (partner_name, partner_name_norm, company, email, extra_emails, phone, is_manual, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
    ).bind(name, key, v.company || null, v.email, JSON.stringify(v.extras), v.phone, userEmail || null, userEmail || null).run();
  }
  return { ok: true, contact: await getPartnerContact(db, name) };
}

/** Manual partner (not on vouchers). existingNames: Set of normalized names already listed. */
export async function createManualPartner(db, body, userEmail, existingNorms) {
  await ensurePartnerContactsTable(db);
  const name = clean(body.name, 160);
  if (!name) return { ok: false, error: 'Name is required' };
  const key = partnerNorm(name);
  if (!key) return { ok: false, error: 'Name is required' };
  const v = validateContactInput(body);
  if (v.errors.length) return { ok: false, error: v.errors.join('; ') };
  const existing = await db.prepare(`SELECT * FROM partner_contacts WHERE partner_name_norm = ?`).bind(key).first();
  if (existing && Number(existing.is_manual)) return { ok: false, error: 'A partner named ' + existing.partner_name + ' already exists' };
  const onVouchers = existingNorms && existingNorms.has(key);
  if (existing) {
    // Voucher partner that already has a contact row: just update contact info
    await db.prepare(
      `UPDATE partner_contacts SET email = COALESCE(?, email), extra_emails = ?, phone = COALESCE(?, phone),
         company = COALESCE(?, company), updated_by = ?, updated_at = datetime('now') WHERE id = ?`
    ).bind(v.email, JSON.stringify(v.extras), v.phone, v.company || null, userEmail || null, existing.id).run();
  } else {
    await db.prepare(
      `INSERT INTO partner_contacts (partner_name, partner_name_norm, company, email, extra_emails, phone, is_manual, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(name, key, v.company || null, v.email, JSON.stringify(v.extras), v.phone, onVouchers ? 0 : 1, userEmail || null, userEmail || null).run();
  }
  return { ok: true, contact: await getPartnerContact(db, name), matched_voucher: !!onVouchers };
}

/** Rename / change company of a manual partner. Moves its notes to the new name. */
export async function updateManualPartner(db, body, userEmail, existingNorms) {
  await ensurePartnerContactsTable(db);
  const oldName = clean(body.old_name, 160);
  const newName = clean(body.name, 160) || oldName;
  if (!oldName) return { ok: false, error: 'old_name required' };
  const row = await db.prepare(`SELECT * FROM partner_contacts WHERE partner_name_norm = ?`).bind(partnerNorm(oldName)).first();
  if (!row) return { ok: false, error: 'Partner not found' };
  if (!Number(row.is_manual)) return { ok: false, error: 'Only manually added partners can be renamed' };
  const newKey = partnerNorm(newName);
  if (!newKey) return { ok: false, error: 'Name is required' };
  if (newKey !== row.partner_name_norm) {
    const clash = await db.prepare(`SELECT id FROM partner_contacts WHERE partner_name_norm = ?`).bind(newKey).first();
    if (clash || (existingNorms && existingNorms.has(newKey))) return { ok: false, error: 'A partner with that name already exists' };
  }
  const company = body.company !== undefined ? clean(body.company, 160) : row.company;
  await db.prepare(
    `UPDATE partner_contacts SET partner_name = ?, partner_name_norm = ?, company = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
  ).bind(newName, newKey, company, userEmail || null, row.id).run();
  if (newKey !== row.partner_name_norm) {
    try {
      await db.prepare(`UPDATE partner_notes SET partner_name = ?, partner_name_norm = ? WHERE partner_name_norm = ?`)
        .bind(newName, newKey, row.partner_name_norm).run();
    } catch (_) { /* notes table may not exist yet */ }
    try {
      await db.prepare(`UPDATE contact_touches SET match_name = ?, match_id = ? WHERE match_type = 'partner' AND match_name = ?`)
        .bind(newName, newName, row.partner_name).run();
      await db.prepare(`UPDATE calendar_events SET match_name = ?, match_id = ? WHERE match_type = 'partner' AND match_name = ?`)
        .bind(newName, newName, row.partner_name).run();
    } catch (_) { /* non-fatal */ }
  }
  return { ok: true, contact: await getPartnerContact(db, newName) };
}

/**
 * After saving emails: label existing synced emails / calendar events that involve
 * any of the partner's emails (from / to / cc / attendees). Loan matches are kept.
 */
export async function matchPartnerHistory(db, partnerName, emails) {
  const list = (emails || []).map(normEmail).filter(Boolean);
  let touches = 0;
  let events = 0;
  let touchesTotal = 0;
  let eventsTotal = 0;
  for (const e of list) {
    const like = '%"' + e.replace(/[%_"]/g, '') + '"%';
    try {
      const c = await db.prepare(
        `SELECT COUNT(*) AS n FROM contact_touches
         WHERE lower(COALESCE(from_email,'')) = ? OR lower(COALESCE(counterparty_emails,'')) LIKE ?`
      ).bind(e, like).first();
      touchesTotal += Number(c && c.n) || 0;
      const r = await db.prepare(
        `UPDATE contact_touches SET match_type = 'partner', match_id = ?, match_name = ?
         WHERE (lower(COALESCE(from_email,'')) = ? OR lower(COALESCE(counterparty_emails,'')) LIKE ?)
           AND COALESCE(match_type,'') != 'loan'`
      ).bind(partnerName, partnerName, e, like).run();
      touches += Number(r && r.meta && r.meta.changes) || 0;
    } catch (_) { /* table missing */ }
    try {
      const c = await db.prepare(
        `SELECT COUNT(*) AS n FROM calendar_events WHERE lower(COALESCE(attendee_emails,'')) LIKE ?`
      ).bind(like).first();
      eventsTotal += Number(c && c.n) || 0;
      const r = await db.prepare(
        `UPDATE calendar_events SET match_type = 'partner', match_id = ?, match_name = ?
         WHERE lower(COALESCE(attendee_emails,'')) LIKE ? AND COALESCE(match_type,'') != 'loan'`
      ).bind(partnerName, partnerName, like).run();
      events += Number(r && r.meta && r.meta.changes) || 0;
    } catch (_) { /* column missing */ }
  }
  return { emails: list, touches_found: touchesTotal, touches_relabeled: touches, events_found: eventsTotal, events_relabeled: events };
}

/** Turn follow-ups (Going Cold / Today) off or on for one partner. Creates a contact row if needed. */
export async function setPartnerNoFollowUp(db, name, noFollowUp, userEmail) {
  await ensurePartnerContactsTable(db);
  try { await db.prepare(`ALTER TABLE partner_contacts ADD COLUMN no_follow_up INTEGER NOT NULL DEFAULT 0`).run(); } catch (_) { /* exists */ }
  const nm = clean(name, 160);
  const key = partnerNorm(nm);
  if (!key) return { ok: false, error: 'Partner name required' };
  const flag = noFollowUp ? 1 : 0;
  const existing = await db.prepare(`SELECT id FROM partner_contacts WHERE partner_name_norm = ?`).bind(key).first();
  if (existing) {
    await db.prepare(`UPDATE partner_contacts SET no_follow_up = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(flag, userEmail || null, existing.id).run();
  } else {
    await db.prepare(
      `INSERT INTO partner_contacts (partner_name, partner_name_norm, extra_emails, is_manual, no_follow_up, created_by, updated_by)
       VALUES (?, ?, '[]', 0, ?, ?, ?)`
    ).bind(nm, key, flag, userEmail || null, userEmail || null).run();
  }
  return { ok: true, contact: await getPartnerContact(db, nm) };
}
