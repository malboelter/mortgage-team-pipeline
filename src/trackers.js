/**
 * Arive Loan Trackers (Loan Center): manual entry in the Open drawer, optional
 * Zapier/Arive fill via the webhook. Manual values always win. Company D1 only.
 */

export const TRACKERS = [
  { name: 'APPRAISAL', label: 'Appraisal' },
  { name: 'HOI', label: 'HOI' },
  { name: 'TITLE', label: 'Title' },
  { name: 'CD', label: 'CD Status' },
  { name: 'FUNDING_WIRE', label: 'Funding Wire' },
  { name: 'SIGNED_DOCS_WITH_LENDER', label: 'Final Loan Docs' },
  { name: 'PAYROLL', label: 'Commissions / Payroll' },
  { name: 'CLIENT_REVIEW', label: 'Client Review' },
];

export const TRACKER_STATUSES = ['Not Started', 'Not Ordered', 'Not Requested', 'Not Sent', 'Not Complete', 'Ordered', 'Requested', 'In Progress', 'Sent', 'Received', 'Signed', 'Reviewed', 'Cleared', 'Funded', 'Approved', 'Complete', 'Completed', 'Done', 'N/A'];

const NAME_SET = new Set(TRACKERS.map((t) => t.name));

function normKey(v) {
  return String(v || '').toUpperCase().replace(/[^A-Z0-9]+/g, '');
}
const ALIAS = (() => {
  const m = Object.create(null);
  for (const t of TRACKERS) {
    m[normKey(t.name)] = t.name;
    m[normKey(t.label)] = t.name;
  }
  m[normKey('CD')] = 'CD';
  m[normKey('Final Loan Docs')] = 'SIGNED_DOCS_WITH_LENDER';
  m[normKey('Commissions')] = 'PAYROLL';
  m[normKey('Comissions/Payroll')] = 'PAYROLL';
  m[normKey('Commissions/Payroll')] = 'PAYROLL';
  m[normKey('Homeowners Insurance')] = 'HOI';
  return m;
})();

export function trackerNameFrom(v) {
  return ALIAS[normKey(v)] || null;
}

/** Done = finished or not applicable (works for our list and free-text Arive values). */
export function isDoneStatus(status) {
  const s = String(status || '').toLowerCase().trim();
  if (!s) return false;
  if (/^not[\s_]|not\s*(started|received|complete|signed|funded|paid|cleared)|pending|incomplete/.test(s)) return false;
  return /complete|received|clear|done|^n\/?a$|not applicable|signed|funded|paid|approved|delivered|reviewed/.test(s);
}

function clean(v, max) {
  const t = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, max) : null;
}

export function normDate(v) {
  const t = clean(v, 40);
  if (!t) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/.exec(t);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  const ms = Date.parse(t);
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
}

export async function ensureTrackersTable(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS loan_trackers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loan_id INTEGER NOT NULL,
      tracker_name TEXT NOT NULL,
      status TEXT,
      tracker_date TEXT,
      notes TEXT,
      source TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_by TEXT,
      UNIQUE (loan_id, tracker_name)
    )`
  ).run();
}

export async function listTrackers(db, loanId) {
  let rows = [];
  try {
    rows = (await db.prepare(`SELECT * FROM loan_trackers WHERE loan_id = ?`).bind(Number(loanId)).all()).results || [];
  } catch (_) {
    rows = [];
  }
  const by = Object.create(null);
  for (const r of rows) by[r.tracker_name] = r;
  const trackers = TRACKERS.map((t) => {
    const r = by[t.name] || {};
    return {
      name: t.name,
      label: t.label,
      status: r.status || null,
      date: r.tracker_date || null,
      notes: r.notes || null,
      source: r.source || null,
      updated_at: r.updated_at || null,
      updated_by: r.updated_by || null,
      done: isDoneStatus(r.status),
    };
  });
  return { trackers, statuses: TRACKER_STATUSES, summary: summarize(trackers) };
}

function summarize(trackers) {
  const started = trackers.filter((t) => t.status).length;
  const done = trackers.filter((t) => t.done).length;
  return { done, started, total: TRACKERS.length };
}

/** Manual save from the drawer. rows: [{name,status,date,notes}]. Empty row clears (Arive may refill). */
export async function saveTrackers(db, loanId, rows, userEmail) {
  await ensureTrackersTable(db);
  const id = Number(loanId);
  const changes = [];
  const current = (await listTrackers(db, id)).trackers;
  const curBy = Object.fromEntries(current.map((t) => [t.name, t]));
  for (const raw of rows || []) {
    const name = trackerNameFrom(raw && raw.name);
    if (!name) continue;
    const status = clean(raw.status, 60);
    const rawDate = clean(raw.date, 40);
    const date = rawDate ? normDate(rawDate) : null;
    if (rawDate && !date) return { ok: false, error: 'Invalid date for ' + name };
    const notes = clean(raw.notes, 500);
    const prev = curBy[name];
    const same = (prev.status || null) === status && (prev.date || null) === date && (prev.notes || null) === notes;
    if (same && (prev.source === 'manual' || (!status && !date && !notes))) continue;
    const label = TRACKERS.find((t) => t.name === name).label;
    if (!status && !date && !notes) {
      await db.prepare(`DELETE FROM loan_trackers WHERE loan_id = ? AND tracker_name = ?`).bind(id, name).run();
      if (prev.status || prev.date) changes.push(label + ' cleared');
      continue;
    }
    await db.prepare(
      `INSERT INTO loan_trackers (loan_id, tracker_name, status, tracker_date, notes, source, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, 'manual', datetime('now'), ?)
       ON CONFLICT(loan_id, tracker_name) DO UPDATE SET status=excluded.status, tracker_date=excluded.tracker_date,
         notes=excluded.notes, source='manual', updated_at=datetime('now'), updated_by=excluded.updated_by`
    ).bind(id, name, status, date, notes, userEmail || null).run();
    if (!same) {
      const fmt = date ? ' (' + date.slice(5, 7) + '-' + date.slice(8, 10) + '-' + date.slice(0, 4) + ')' : '';
      changes.push(label + ': ' + (status || '—') + fmt);
    }
  }
  return { ok: true, changes, ...(await listTrackers(db, id)) };
}

/** Parse loanTrackers from a Zapier payload: array, JSON string, or flattened line-item strings. */
/** Arive codes like NOT_ORDERED -> 'Not Ordered'; other text kept. */
export function normStatus(v) {
  const t = clean(v, 60);
  if (!t) return null;
  if (/^[A-Z0-9_ ]+$/.test(t) && /[A-Z]/.test(t)) return t.toLowerCase().split(/[_\s]+/).filter(Boolean).map((w) => w === 'n/a' ? 'N/A' : w[0].toUpperCase() + w.slice(1)).join(' ');
  return t;
}
function parseMaybeJson(v) {
  if (typeof v === 'string') {
    const t = v.trim();
    if (/^[\[{]/.test(t)) { try { return JSON.parse(t); } catch (_) { return v; } }
  }
  return v;
}
const ST_KEYS = ['status', 'statusName', 'trackerStatus', 'state', 'value', 'statusDisplayName', 'displayName', 'name', 'label'];
const DT_KEYS = ['date', 'statusDate', 'updatedDate', 'completedDate', 'receivedDate', 'orderedDate', 'modifiedDate', 'modifiedDateTime', 'createdDate', 'createDateTime', 'updatedAt', 'createdAt', 'dateTime'];
const firstOf = (o, keys) => { for (const k of keys) if (o && o[k] != null && o[k] !== '') return o[k]; return null; };

/** currentTrackerStatus: array of objects/strings, JSON string, or object -> {status, date} (latest entry). */
function readCurrentStatus(v) {
  v = parseMaybeJson(v);
  if (v == null || v === '') return { status: null, date: null };
  if (typeof v !== 'object') return { status: clean(v, 60), date: null };
  let arr = Array.isArray(v) ? v.map(parseMaybeJson).filter((x) => x != null && x !== '') : [v];
  if (!arr.length) return { status: null, date: null };
  const withDate = arr.map((x, i) => ({ x, i, d: typeof x === 'object' ? normDate(firstOf(x, DT_KEYS)) : null }));
  withDate.sort((a, b) => (a.d || '').localeCompare(b.d || '') || a.i - b.i);
  const last = withDate[withDate.length - 1];
  if (typeof last.x !== 'object') return { status: clean(last.x, 60), date: null };
  return { status: clean(firstOf(last.x, ST_KEYS), 60), date: last.d };
}

function trackerKeyFor(t) {
  const known = trackerNameFrom(t.displayName) || trackerNameFrom(t.name) || trackerNameFrom(t.trackerName) || trackerNameFrom(t.type);
  if (known) return known;
  const raw = normKey(t.name || t.displayName || t.trackerName || t.type);
  return raw ? ('ARIVE_' + raw).slice(0, 80) : null;
}

export function parseZapierTrackers(body) {
  if (!body || typeof body !== 'object') return [];
  let arr = parseMaybeJson(body.loanTrackers ?? body.loan_trackers ?? body.trackers ?? null);
  const keyedToArr = (o) => {
    const vals = Object.entries(o).filter(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) && trackerNameFrom(k) && !('name' in v) && !('displayName' in v));
    return vals.length ? vals.map(([k, v]) => ({ name: k, ...v })) : null;
  };
  if (arr && !Array.isArray(arr) && typeof arr === 'object' && !arr.loanTrackers) { const ka = keyedToArr(arr); if (ka) arr = ka; }
  if (arr == null) {
    // Flat keys: loanTrackers__appraisal__status / loanTrackers.hoi.date (any case)
    const by = Object.create(null);
    for (const [k, v] of Object.entries(body)) {
      const m = /^(?:loan_?trackers)(?:__|\.|_)([A-Za-z0-9]+)(?:__|\.|_)(status|date|statusdate|notes)$/i.exec(k);
      if (!m || !trackerNameFrom(m[1])) continue;
      const o = by[m[1].toLowerCase()] || (by[m[1].toLowerCase()] = { name: m[1] });
      const f = m[2].toLowerCase();
      o[f === 'statusdate' ? 'date' : f] = v;
    }
    if (Object.keys(by).length) arr = Object.values(by);
  }
  if (arr && !Array.isArray(arr) && typeof arr === 'object') arr = arr.loanTrackers ? parseMaybeJson(arr.loanTrackers) : [arr];
  if (arr && !Array.isArray(arr) && typeof arr === 'object') { const ka = keyedToArr(arr); if (ka) arr = ka; }
  if (arr && !Array.isArray(arr) && typeof arr === 'object') arr = [arr];
  if (!Array.isArray(arr)) {
    // Zapier line-item flattening: loanTrackers__name / __displayName / __status / __date (arrays or comma lists)
    const pick = (k) => {
      for (const pre of ['loanTrackers__', 'loanTrackers.', 'loanTrackers_', 'loan_trackers__', 'trackers__']) {
        const v = body[pre + k];
        if (v != null && v !== '') return v;
      }
      return null;
    };
    const names = pick('name');
    const disp = pick('displayName');
    if (names == null && disp == null) return [];
    const toList = (v) => (Array.isArray(v) ? v : v == null ? [] : String(v).split(',').map((x) => x.trim()));
    const n = toList(names), dn = toList(disp);
    const len = Math.max(n.length, dn.length);
    const st = toList(pick('status') ?? pick('statusName') ?? pick('currentTrackerStatus__status') ?? pick('currentTrackerStatus__name') ?? pick('currentTrackerStatus__displayName') ?? pick('value'));
    const cur = pick('currentTrackerStatus');
    const curList = Array.isArray(cur) ? cur : null;
    const dt = toList(pick('date') ?? pick('statusDate') ?? pick('updatedDate') ?? pick('currentTrackerStatus__date') ?? pick('currentTrackerStatus__statusDate') ?? pick('currentTrackerStatus__modifiedDate') ?? pick('currentTrackerStatus__createdDate'));
    arr = [];
    for (let i = 0; i < len; i++) {
      arr.push({ name: n[i], displayName: dn[i], status: st[i], date: dt[i], currentTrackerStatus: curList ? curList[i] : (len === 1 ? cur : null) });
    }
  }
  const out = [];
  for (let t of arr) {
    t = parseMaybeJson(t);
    if (!t || typeof t !== 'object') continue;
    const name = trackerKeyFor(t);
    if (!name) continue;
    const cs = t.currentTrackerStatus != null ? readCurrentStatus(t.currentTrackerStatus) : { status: null, date: null };
    const status = normStatus(t.status ?? t.Status ?? t.statusName ?? t.trackerStatus ?? t.state ?? t.value ?? t.statusDisplayName) || normStatus(cs.status);
    const date = normDate(firstOf(t, DT_KEYS) ?? t.Date) || cs.date;
    const notes = clean(t.notes ?? t.comment ?? t.comments, 500);
    if (!status && !date && !notes) continue;
    out.push({ name, status, date, notes });
  }
  return out;
}

/** Store Arive tracker values unless the tracker was set manually. Blank never wipes. */
export async function applyAriveTrackers(db, loanId, items) {
  if (!items || !items.length || !loanId) return 0;
  try {
    await ensureTrackersTable(db);
  } catch (_) {
    return 0;
  }
  let n = 0;
  for (const t of items) {
    if (!t || !t.name) continue; // unknown Arive trackers are stored (ARIVE_*) but not shown
    const r = await db.prepare(
      `INSERT INTO loan_trackers (loan_id, tracker_name, status, tracker_date, notes, source, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, 'arive', datetime('now'), 'zapier')
       ON CONFLICT(loan_id, tracker_name) DO UPDATE SET
         status = CASE WHEN loan_trackers.source = 'manual' THEN loan_trackers.status ELSE COALESCE(excluded.status, loan_trackers.status) END,
         tracker_date = CASE WHEN loan_trackers.source = 'manual' THEN loan_trackers.tracker_date ELSE COALESCE(excluded.tracker_date, loan_trackers.tracker_date) END,
         notes = CASE WHEN loan_trackers.source = 'manual' THEN loan_trackers.notes ELSE COALESCE(excluded.notes, loan_trackers.notes) END,
         updated_at = CASE WHEN loan_trackers.source = 'manual' THEN loan_trackers.updated_at ELSE datetime('now') END,
         updated_by = CASE WHEN loan_trackers.source = 'manual' THEN loan_trackers.updated_by ELSE 'zapier' END`
    ).bind(Number(loanId), t.name, t.status, t.date, t.notes).run();
    n += Number(r && r.meta && r.meta.changes) || 0;
  }
  return n;
}

/** {loanId: {done, started, total}} for table progress. */
export async function trackerSummaries(db, loanIds) {
  const ids = (loanIds || []).map(Number).filter((x) => Number.isFinite(x) && x > 0);
  const out = Object.create(null);
  if (!ids.length) return out;
  let rows = [];
  try {
    rows = (await db.prepare(
      `SELECT loan_id, tracker_name, status FROM loan_trackers WHERE loan_id IN (${ids.map(() => '?').join(',')})`
    ).bind(...ids).all()).results || [];
  } catch (_) {
    return out;
  }
  for (const r of rows) {
    if (!NAME_SET.has(r.tracker_name)) continue;
    const s = out[r.loan_id] || (out[r.loan_id] = { done: 0, started: 0, total: TRACKERS.length, done_names: [] });
    if (r.status && !/^not[\s_]/i.test(r.status)) s.started++;
    if (isDoneStatus(r.status)) { s.done++; s.done_names.push(r.tracker_name); }
  }
  return out;
}
