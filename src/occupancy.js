/**
 * Occupancy Type (Primary Residence / Second Home / Investment).
 * Precedence: manual drawer edit > linked Funding Voucher > Arive (Zapier, fill-blank-only).
 * Columns: loans.occupancy_type (display label), loans.occupancy_source ('manual'|'voucher'|'arive').
 */
const nk = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
export const OCCUPANCY_LABELS = ['Primary Residence', 'Second Home', 'Investment'];

/** PrimaryResidence / Primary / PRIMARY_RESIDENCE / owner occupied -> 'Primary Residence', etc. null if unknown. */
export function normalizeOccupancy(v) {
  const s = String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!s) return null;
  if (/^(primary|primaryresidence|principalresidence|owneroccupied)/.test(s)) return 'Primary Residence';
  if (/^(second|secondhome|2ndhome|secondary|vacation)/.test(s)) return 'Second Home';
  if (/^(invest|investment|investor|nonowner|noo|rental)/.test(s)) return 'Investment';
  return null;
}

const KEYS = ['occupancyType', 'occupancy_type', 'occupancy', 'propertyUsageType', 'property_usage_type', 'propertyUsage',
  'loanOccupancy', 'loan_occupancy', 'subjectPropertyOccupancy', 'usageType'].map(nk);

/** Occupancy from a webhook body (flat keys, any separator/case, plus nested subjectProperty/loan). */
export function extractOccupancy(body) {
  if (!body || typeof body !== 'object') return null;
  const tryObj = (o) => {
    if (!o || typeof o !== 'object') return null;
    const flat = Object.create(null);
    for (const [k, v] of Object.entries(o)) if (v != null && v !== '' && typeof v !== 'object') flat[nk(k)] = v;
    for (const k of KEYS) if (flat[k] != null) { const n = normalizeOccupancy(flat[k]); if (n) return n; }
    // Any other key mentioning occupancy / usage type (e.g. loan__propertyUsageType)
    for (const [k, v] of Object.entries(flat)) if (/occup|usagetype/.test(k)) { const n = normalizeOccupancy(v); if (n) return n; }
    return null;
  };
  return tryObj(body) || tryObj(body.data) || tryObj(body.loan) || tryObj(body.subjectProperty) || null;
}

/** Arive fill: only when blank. */
export async function applyAriveOccupancy(db, loanId, occ) {
  if (!db || !loanId || !occ) return 0;
  const r = await db.prepare(
    `UPDATE loans SET occupancy_type = ?, occupancy_source = 'arive' WHERE id = ? AND COALESCE(occupancy_type,'') = ''`
  ).bind(occ, Number(loanId)).run();
  return Number(r && r.meta && r.meta.changes) || 0;
}

/** Voucher fill: overrides Arive / blank, never manual. */
export async function applyVoucherOccupancy(db, loanId, rawVoucherOcc) {
  const occ = normalizeOccupancy(rawVoucherOcc);
  if (!db || !loanId || !occ) return 0;
  const r = await db.prepare(
    `UPDATE loans SET occupancy_type = ?, occupancy_source = 'voucher'
     WHERE id = ? AND COALESCE(occupancy_source,'') != 'manual'
       AND NOT (COALESCE(occupancy_type,'') = ? AND COALESCE(occupancy_source,'') = 'voucher')`
  ).bind(occ, Number(loanId), occ).run();
  return Number(r && r.meta && r.meta.changes) || 0;
}

/** Manual drawer save (occupancy_type / occupancyType in body). Empty clears manual so voucher/Arive can fill again. */
export async function updateOccupancyManual(db, loanId, body) {
  const key = ['occupancy_type', 'occupancyType'].find((k) => body && k in body);
  if (!key) return { touched: false, changes: [] };
  const raw = String(body[key] == null ? '' : body[key]).trim();
  const val = raw ? normalizeOccupancy(raw) : null;
  if (raw && !val) return { touched: true, error: 'Invalid occupancy type', changes: [] };
  const cur = await db.prepare('SELECT occupancy_type, occupancy_source FROM loans WHERE id = ?').bind(Number(loanId)).first();
  if (!cur) return { touched: true, error: 'Loan not found', changes: [] };
  if (val && cur.occupancy_type === val && cur.occupancy_source === 'manual') return { touched: true, changes: [] };
  if (!val && !cur.occupancy_type) return { touched: true, changes: [] };
  await db.prepare(`UPDATE loans SET occupancy_type = ?, occupancy_source = ?, updated_at = datetime('now') WHERE id = ?`)
    .bind(val, val ? 'manual' : null, Number(loanId)).run();
  return { touched: true, changes: [`Occupancy Type: ${val || '(cleared)'}`] };
}
