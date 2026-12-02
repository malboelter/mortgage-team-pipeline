/** Servicer directory (company D1). Closed loans default servicer fields from it by lender; per-loan edits win. */
export function lenderKey(s) {
  return String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
}

const FIELDS = { lender_name: 160, aliases: 500, servicer_name: 160, website: 300, phone: 60, email: 200, mailing_address: 300, notes: 1000 };

function shape(r) {
  return { id: r.id, lender_key: r.lender_key, lender_name: r.lender_name, aliases: r.aliases || '', servicer_name: r.servicer_name || null,
    website: r.website || null, phone: r.phone || null, email: r.email || null, mailing_address: r.mailing_address || null, notes: r.notes || null,
    updated_by: r.updated_by || null, updated_at: r.updated_at || null };
}

export async function listServicers(db) {
  try {
    return ((await db.prepare(`SELECT * FROM servicers ORDER BY lender_name COLLATE NOCASE`).all()).results || []).map(shape);
  } catch (_) { return []; }
}

/** Find the directory entry for a lender name (case-insensitive; aliases; "X Bank" ~ "X"). */
export function findServicer(list, lender) {
  const k = lenderKey(lender);
  if (!k) return null;
  const strip = (x) => x.replace(/(bank|mortgage|financial|creditunion|llc|inc|na)+$/g, '') || x;
  for (const s of list || []) {
    const keys = [s.lender_key, lenderKey(s.lender_name), ...String(s.aliases || '').split(',').map(lenderKey)].filter(Boolean);
    if (keys.includes(k)) return s;
  }
  for (const s of list || []) {
    const keys = [s.lender_key, lenderKey(s.lender_name), ...String(s.aliases || '').split(',').map(lenderKey)].filter(Boolean).map(strip);
    if (keys.includes(strip(k))) return s;
  }
  return null;
}

/** Effective servicer fields: per-loan manual value > directory value. */
export function effectiveServicer(loan, dir) {
  const pick = (manual, d) => {
    const m = manual != null && String(manual).trim() ? String(manual).trim() : null;
    if (m) return { v: m, src: 'manual' };
    if (d) return { v: d, src: 'directory' };
    return { v: null, src: null };
  };
  const f = {
    servicer_name: pick(loan.servicer_name, dir && dir.servicer_name),
    servicer_website: pick(loan.servicer_website, dir && dir.website),
    servicer_phone: pick(loan.servicer_phone, dir && dir.phone),
    servicer_email: pick(loan.servicer_email, dir && dir.email),
    servicer_address: pick(loan.servicer_address, dir && dir.mailing_address),
  };
  const out = { servicer_directory: dir || null, servicer_sources: {} };
  for (const [k, x] of Object.entries(f)) { out[k] = x.v; out.servicer_sources[k] = x.src; }
  return out;
}

export async function upsertServicer(db, body, userEmail) {
  const name = String(body.lender_name || '').trim();
  if (!name) return { ok: false, error: 'Lender name is required' };
  const vals = {};
  for (const [k, max] of Object.entries(FIELDS)) {
    if (body[k] === undefined) continue;
    const t = String(body[k] == null ? '' : body[k]).trim();
    vals[k] = t ? t.slice(0, max) : null;
  }
  vals.lender_name = name.slice(0, 160);
  if (vals.website && !/^https?:\/\//i.test(vals.website)) vals.website = 'https://' + vals.website;
  if (vals.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(vals.email)) return { ok: false, error: 'Invalid email' };
  const key = lenderKey(name);
  const id = body.id ? Number(body.id) : null;
  if (id) {
    const clash = await db.prepare(`SELECT id FROM servicers WHERE lender_key = ? AND id != ?`).bind(key, id).first();
    if (clash) return { ok: false, error: 'Another servicer already uses that lender name' };
    const cols = Object.keys(vals);
    await db.prepare(`UPDATE servicers SET lender_key = ?, ${cols.map((c) => c + ' = ?').join(', ')}, updated_by = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(key, ...cols.map((c) => vals[c]), userEmail || null, id).run();
    return { ok: true, id };
  }
  const exists = await db.prepare(`SELECT id FROM servicers WHERE lender_key = ?`).bind(key).first();
  if (exists) return upsertServicer(db, { ...body, id: exists.id }, userEmail);
  const cols = Object.keys(vals);
  const r = await db.prepare(`INSERT INTO servicers (lender_key, ${cols.join(', ')}, updated_by) VALUES (?, ${cols.map(() => '?').join(', ')}, ?)`)
    .bind(key, ...cols.map((c) => vals[c]), userEmail || null).run();
  return { ok: true, id: r.meta && r.meta.last_row_id };
}

export async function deleteServicer(db, id) {
  await db.prepare(`DELETE FROM servicers WHERE id = ?`).bind(Number(id)).run();
  return { ok: true };
}
