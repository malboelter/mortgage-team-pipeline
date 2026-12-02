/** Arive key dates (Zapier Status Updated) -> loans columns + derived Loan Tracker values. Blank never wipes. */
import { normDate } from './trackers.js';

export const KEY_DATES = {
  appraisal_ordered_date: 'appraisalOrderedDate',
  appraisal_delivery_date: 'appraisalDeliveryDate',
  title_ordered_date: 'titleOrderedDate',
  title_received_date: 'titleReceivedDate',
  hoi_ordered_date: 'hoiOrderedDate',
  hoi_received_date: 'hoiReceivedDate',
  initial_cd_sent_date: 'initialCDSentDate',
  initial_cd_signed_date: 'initialCDSignedDate',
  recent_cd_sent_date: 'mostRecentCDSentDate',
  recent_cd_signed_date: 'mostRecentCDSignedDate',
  lock_date: 'lockDate',
  lock_expiration_date: 'lockExpirationDate',
};

const nk = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');

/** Find each key in body / body.keyDates / flattened "keyDates.x" / "keyDates__x" / snake_case (case-insensitive). */
export function extractKeyDates(body) {
  const out = {};
  if (!body || typeof body !== 'object') return out;
  const flat = Object.create(null);
  const add = (obj) => { if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) { const key = nk(String(k).replace(/^keydates(\.|__)/i, '')); if (flat[key] == null || flat[key] === '') flat[key] = v; } };
  add(body);
  if (body.data && typeof body.data === 'object') add(body.data);
  if (body.keyDates && typeof body.keyDates === 'object') add(body.keyDates);
  for (const [col, camel] of Object.entries(KEY_DATES)) {
    const v = flat[nk(camel)] ?? flat[nk(col)];
    const d = v == null || v === '' ? null : normDate(v);
    if (d) out[col] = d;
  }
  return out;
}

export async function applyKeyDates(db, loanId, kd) {
  const cols = Object.keys(kd || {});
  if (!loanId || !cols.length) return 0;
  const r = await db.prepare(
    `UPDATE loans SET ${cols.map((c) => `${c} = COALESCE(?, ${c})`).join(', ')}, key_dates_at = datetime('now') WHERE id = ?`
  ).bind(...cols.map((c) => kd[c]), Number(loanId)).run();
  return Number(r && r.meta && r.meta.changes) || 0;
}

/** Derived tracker items (manual rows still win in applyAriveTrackers). */
export function keyDateTrackers(kd) {
  const out = [];
  const pair = (name, ordered, received) => {
    if (received) out.push({ name, status: 'Received', date: received, notes: null });
    else if (ordered) out.push({ name, status: 'Ordered', date: ordered, notes: null });
  };
  pair('APPRAISAL', kd.appraisal_ordered_date, kd.appraisal_delivery_date);
  pair('TITLE', kd.title_ordered_date, kd.title_received_date);
  pair('HOI', kd.hoi_ordered_date, kd.hoi_received_date);
  const useRecent = kd.recent_cd_sent_date || kd.recent_cd_signed_date;
  const sent = useRecent ? kd.recent_cd_sent_date : kd.initial_cd_sent_date;
  const signed = useRecent ? kd.recent_cd_signed_date : kd.initial_cd_signed_date;
  if (signed && (!sent || signed >= sent)) out.push({ name: 'CD', status: 'Signed', date: signed, notes: null });
  else if (sent) out.push({ name: 'CD', status: 'Sent', date: sent, notes: null });
  return out;
}
