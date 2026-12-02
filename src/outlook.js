import { TEAM, sqlStr } from './team.js';
import {
  loadPartnerExclusionSet,
  isExcludedPartnerName,
  filterExcludedPartners,
} from './partner_exclusions.js';
import { getMeta, setMeta } from './db.js';
import { listPartnerContacts } from './partner_contacts.js';
import { loadPartnerAliases, canonPartner, matchAliasNames } from './partner_aliases.js';
import { loadContactIgnore, emailInDomains } from './contact_ignore.js';
import { partnerActivityMap } from './partner_activity.js';
import { voucherTermFields, effectiveTerms, VOUCHER_TERM_COLUMNS } from './loan_terms.js';
import { normalizeOccupancy } from './occupancy.js';

/**
 * Outlook sync + read helpers.
 * Stores email metadata only (short preview). Calendar table ready for future.
 */

/** Calendar date (YYYY-MM-DD) in America/Chicago. Date-only values are kept as-is. */
const _ctFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
export function ctDayKey(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? _ctFmt.format(v) : null;
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
  return _ctFmt.format(new Date(ms));
}
function dayNum(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}
/** Whole calendar days between v and today, both in America/Chicago. */
export function ctDaysAgo(v, now = new Date()) {
  const k = ctDayKey(v);
  if (!k) return null;
  return Math.round(dayNum(ctDayKey(now)) - dayNum(k));
}
function liveDaysFromIso(iso) {
  return ctDaysAgo(iso);
}

function normName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trunc(s, n = 200) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}

function isInternalEmail(email) {
  const e = String(email || '').toLowerCase();
  return !e || e.endsWith('@' + TEAM.internalDomain) || e.endsWith('@privaterelay.appleid.com');
}

/** Build match indexes from pipeline + vouchers. */
export async function buildMatchIndex(env) {
  const loans = [];
  const clients = [];
  const partners = [];

  if (env.DB) {
    const r = await env.DB.prepare(
      `SELECT id, arive_loan_id, borrower_name, borrower_email, stage, board_tab
       FROM loans WHERE deleted_at IS NULL`
    ).all();
    for (const row of r.results || []) {
      loans.push({
        id: String(row.id),
        name: row.borrower_name,
        email: (row.borrower_email || '').toLowerCase() || null,
        stage: row.stage,
        board_tab: row.board_tab,
      });
    }
  }

  let ignore = { names: [], emails: new Set(), domains: [] };
  try {
    if (env.DB) ignore = await loadContactIgnore(env.DB);
  } catch (_) { /* defaults */ }
  let aliases = { map: Object.create(null), byCanon: Object.create(null) };
  try {
    if (env.DB) aliases = await loadPartnerAliases(env.DB);
  } catch (_) { /* defaults only */ }

  if (env.VOUCHERS_DB) {
    const closed = await env.VOUCHERS_DB.prepare(
      `SELECT id, borrower, closing_date, loan_amount, referral_contact, status,
              purchase_refinance, loan_type, state, investor, occupancy, ${VOUCHER_TERM_COLUMNS}
       FROM loans WHERE loan_officer = ${sqlStr(TEAM.lo.voucherName)} AND lower(COALESCE(status,'')) = 'closed'
       ORDER BY closing_date DESC LIMIT 500`
    ).all();
    for (const row of closed.results || []) {
      clients.push({
        id: String(row.id),
        name: row.borrower,
        closing_date: row.closing_date,
        loan_amount: row.loan_amount,
        referral_contact: canonPartner(row.referral_contact, aliases),
        referral_contact_raw: row.referral_contact,
        // CRM filter fields from the Funding Voucher (read-only)
        loan_purpose: row.purchase_refinance || null,
        mortgage_type: row.loan_type || null,
        lender: row.investor ? String(row.investor).trim().slice(0, 200) || null : null,
        occupancy_type: normalizeOccupancy(row.occupancy),
        ...voucherTermFields(row),
      });
    }
    const parts = await env.VOUCHERS_DB.prepare(
      `SELECT trim(referral_contact) AS partner_name,
              COUNT(*) AS referral_count,
              SUM(CASE WHEN lower(COALESCE(status,''))='closed' THEN 1 ELSE 0 END) AS closed_count,
              SUM(CASE WHEN lower(COALESCE(status,''))='closed' THEN COALESCE(loan_amount, 0) ELSE 0 END) AS closed_volume,
              MAX(closing_date) AS last_closing_date,
              MAX(CASE WHEN lower(COALESCE(status,''))='closed' AND closing_date <= date('now') THEN closing_date END) AS last_past_closing_date
       FROM loans
       WHERE loan_officer = ${sqlStr(TEAM.lo.voucherName)}
         AND referral_contact IS NOT NULL AND trim(referral_contact) != ''
         AND lower(trim(referral_contact)) NOT IN ('n/a','na','none','-')
       GROUP BY trim(referral_contact)`
    ).all();
    // Merge alias spellings into one canonical partner (sum counts/volume, latest dates)
    const merged = Object.create(null);
    const maxStr = (a, b) => (!a ? b || null : !b ? a : String(b) > String(a) ? b : a);
    for (const row of parts.results || []) {
      const cname = canonPartner(row.partner_name, aliases);
      const key = normName(cname);
      let p = merged[key];
      if (!p) {
        p = merged[key] = {
          id: cname,
          name: cname,
          referral_count: 0,
          closed_count: 0,
          closed_volume: 0,
          last_closing_date: null,
          last_past_closing_date: null,
          alias_names: [],
        };
        partners.push(p);
      }
      if (row.partner_name !== cname && !p.alias_names.includes(row.partner_name)) p.alias_names.push(row.partner_name);
      p.referral_count += Number(row.referral_count) || 0;
      p.closed_count += Number(row.closed_count) || 0;
      p.closed_volume += Number(row.closed_volume) || 0;
      p.last_closing_date = maxStr(p.last_closing_date, row.last_closing_date);
      p.last_past_closing_date = maxStr(p.last_past_closing_date, row.last_past_closing_date);
    }
  }

  let exclusionSet = null;
  try {
    if (env.DB) exclusionSet = await loadPartnerExclusionSet(env.DB);
  } catch (_) {
    exclusionSet = new Set();
  }
  // Saved partner contact info (company D1) + manual partners
  let contacts = [];
  try {
    if (env.DB) contacts = await listPartnerContacts(env.DB);
  } catch (_) {
    contacts = [];
  }
  const byNorm = Object.create(null);
  for (const p of partners) byNorm[normName(p.name)] = p;
  // Partners the team explicitly keeps (manual partners + alias targets) are never hidden by exclusions
  const forced = new Set();
  for (const k of Object.keys(aliases.byCanon || {})) forced.add(normName(k));
  for (const c of contacts) {
    const cname = canonPartner(c.name, aliases);
    const key = normName(cname);
    let p = byNorm[key];
    if (!p) {
      p = {
        id: cname,
        name: cname,
        referral_count: 0,
        closed_count: 0,
        closed_volume: 0,
        last_closing_date: null,
        is_manual: true,
        alias_names: [],
      };
      partners.push(p);
      byNorm[key] = p;
    }
    const isAliasRow = normName(c.name) !== key;
    if (isAliasRow && !(p.alias_names || (p.alias_names = [])).includes(c.name)) p.alias_names.push(c.name);
    const emails = (p.emails || []).slice();
    for (const e of c.emails || []) if (!emails.includes(e)) emails.push(e);
    p.emails = emails;
    if (!isAliasRow || !p.email) p.email = (!isAliasRow && c.email) || p.email || c.email || null;
    p.extra_emails = emails.filter((e) => e !== p.email);
    if (!isAliasRow || !p.phone) p.phone = (!isAliasRow && c.phone) || p.phone || c.phone || null;
    if (!isAliasRow || !p.company) p.company = (!isAliasRow && c.company) || p.company || c.company || null;
    if (!isAliasRow) p.is_manual = !!c.is_manual;
    if (!isAliasRow && c.no_follow_up) p.no_follow_up = true;
    if (c.is_manual && !isAliasRow) forced.add(key);
  }
  for (const p of partners) {
    p.match_names = [p.name, ...matchAliasNames(p.name, aliases), ...((p.alias_names || []).filter((n) => String(n).trim().split(/\s+/).length >= 2))]
      .filter((n, i, arr) => arr.indexOf(n) === i);
  }
  const partnersFiltered = partners.filter((p) => forced.has(normName(p.name)) || !isExcludedPartnerName(p.name, exclusionSet));
  // Employees / ignore list never appear as past clients
  const clientsFiltered = clients.filter((c) => !isIgnoredName(c.name, ignore));
  return { loans, clients: clientsFiltered, partners: partnersFiltered, aliases, forced, ignore };
}

/** Flip Outlook "Last, First M" / "Last, First — Company" → "First Last". */
function flipLastFirst(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/^([^,]+),\s*(.+)$/);
  if (!m) return null;
  const last = m[1].trim();
  // Drop company / title suffixes after an em-dash or known realtor labels
  let rest = m[2]
    .replace(/\s*[—–-]\s*.*$/, '')
    .replace(/\s+(Counselor|Realty|Realtor|Team|Group|LLC|Inc|Homes?)\b.*$/i, '')
    .trim();
  const parts = rest.split(/\s+/).filter(Boolean);
  if (!parts.length || !last) return null;
  const first = parts[0];
  // Ignore single-letter middle initials for flip compare
  return `${first} ${last}`;
}

const _tokenMemo = new Map();
function nameTokenSets(raw) {
  const key = String(raw || '');
  const hit = _tokenMemo.get(key);
  if (hit) return hit;
  const val = nameTokenSetsRaw(raw);
  if (_tokenMemo.size > 20000) _tokenMemo.clear();
  _tokenMemo.set(key, val);
  return val;
}

function nameTokenSetsRaw(raw) {
  const variants = [String(raw || '')];
  const flipped = flipLastFirst(raw);
  if (flipped) variants.push(flipped);
  const sets = [];
  for (const v of variants) {
    const n = normName(v);
    if (!n || n.length < 3) continue;
    const tokens = n.split(' ').filter((t) => t.length > 1 && !/^[a-z]$/.test(t));
    // Drop middle initials already filtered; also drop lone 1-char
    sets.push({ norm: n, tokens });
  }
  return sets;
}

function nameMatches(a, b) {
  const setsA = nameTokenSets(a);
  const setsB = nameTokenSets(b);
  if (!setsA.length || !setsB.length) return false;
  for (const A of setsA) {
    for (const B of setsB) {
      if (A.norm === B.norm) return true;
      if (A.norm.includes(B.norm) || B.norm.includes(A.norm)) return true;
      const ta = A.tokens;
      const tb = B.tokens;
      if (ta.length >= 2 && tb.length >= 2) {
        const lastA = ta[ta.length - 1];
        const lastB = tb[tb.length - 1];
        // first+last both present (handles Laura Dummerly vs Dummerly Laura A)
        if (lastA === lastB && ta.some((t) => tb.includes(t) && t !== lastA)) return true;
        const firstA = ta[0];
        const firstB = tb[0];
        if (firstA === lastB && lastA === firstB) return true;
      }
    }
  }
  return false;
}

function parseJsonArray(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Collect person names/emails from a contact_touches row for matching. */
function touchIdentity(row, { withMatchName = true } = {}) {
  const emails = parseJsonArray(row.counterparty_emails).map((e) => String(e || '').toLowerCase().trim()).filter(Boolean);
  const fromEmail = String(row.from_email || '').toLowerCase().trim();
  if (fromEmail) emails.push(fromEmail);
  const names = parseJsonArray(row.counterparty_names).map((n) => String(n || '').trim()).filter(Boolean);
  const fromName = String(row.from_name || '').trim();
  if (fromName) names.push(fromName);
  if (withMatchName && row.match_name) names.push(String(row.match_name));
  return { emails, names };
}

/** True when a touch belongs to this partner (live match, any match_type). */
export function touchMatchesPartner(row, partnerName, partnerEmails) {
  if (!partnerName) return false;
  if (row.match_type === 'partner' && nameMatches(row.match_name, partnerName)) return true;
  const { emails, names } = touchIdentity(row);
  if (partnerEmails && partnerEmails.length) {
    for (const e of emails) {
      if (partnerEmails.includes(e)) return true;
    }
  }
  for (const n of names) {
    if (nameMatches(n, partnerName)) return true;
  }
  return false;
}

/** True when a display name is on the employee / ignore list. */
export function isIgnoredName(name, ignore) {
  if (!ignore || !ignore.names || !ignore.names.length || !name) return false;
  return ignore.names.some((n) => nameMatches(name, n));
}

/**
 * Names that must not match as a client because they are paired with a team /
 * ignored-domain address (from_name+from_email, or same-index counterparty arrays).
 */
export function teamPairedNames(pairs, ignore) {
  const out = [];
  const doms = (ignore && ignore.domains) || [];
  for (const [n, e] of pairs || []) {
    if (!n || !e) continue;
    const em = String(e).toLowerCase().trim();
    if ((ignore && ignore.emails && ignore.emails.has(em)) || emailInDomains(em, doms)) out.push(String(n).trim());
  }
  return out;
}

function zipPairs(names, emails) {
  const a = names || [];
  const b = emails || [];
  if (!a.length || a.length !== b.length) return [];
  return a.map((n, i) => [n, b[i]]);
}

export function matchContact(index, emailsIn, namesIn, opts = {}) {
  const ignore = index.ignore || { names: [], emails: new Set(), domains: [] };
  const emails = (emailsIn || []).filter((e) => !ignore.emails.has(String(e || '').toLowerCase().trim()));
  const names = (namesIn || []).filter((n) => !isIgnoredName(n, ignore));
  const teamNames = new Set(teamPairedNames(opts.pairs, ignore).map((n) => normName(n)));
  const clientNames = names.filter((n) => !teamNames.has(normName(n)));
  const ems = (emails || []).map((e) => String(e || '').toLowerCase()).filter(Boolean);
  for (const e of ems) {
    if (isInternalEmail(e)) continue;
    for (const L of index.loans) {
      if (L.email && L.email === e) return { match_type: 'loan', match_id: L.id, match_name: L.name };
    }
  }
  // Saved partner emails (exact address) beat name matching.
  for (const e of ems) {
    if (isInternalEmail(e)) continue;
    for (const P of index.partners) {
      if (P.emails && P.emails.includes(e)) return { match_type: 'partner', match_id: P.id, match_name: P.name };
    }
  }
  // Loan names before partners (borrowers who also appear as referral contacts stay on loan).
  // Partners still beat clients. Going Cold uses live touchMatchesPartner regardless of match_type.
  for (const n of names || []) {
    for (const L of index.loans) {
      if (nameMatches(n, L.name)) return { match_type: 'loan', match_id: L.id, match_name: L.name };
    }
  }
  for (const n of names || []) {
    for (const P of index.partners) {
      if (nameMatches(n, P.name)) return { match_type: 'partner', match_id: P.id, match_name: P.name };
    }
  }
  for (const n of clientNames) {
    for (const C of index.clients) {
      if (nameMatches(n, C.name)) return { match_type: 'client', match_id: C.id, match_name: C.name };
    }
  }
  return { match_type: null, match_id: null, match_name: null };
}

/**
 * Upsert contact touches. Each item:
 * { outlook_id, mailbox, folder, direction, occurred_at, subject, preview,
 *   from_email, from_name, counterparty_emails[], counterparty_names[] }
 * Matching applied server-side.
 */
export async function upsertContactTouches(env, items) {
  const index = await buildMatchIndex(env);
  let upserted = 0;
  let matched = { loan: 0, client: 0, partner: 0, none: 0 };
  const stmt = env.DB.prepare(
    `INSERT INTO contact_touches (
      outlook_id, mailbox, folder, direction, occurred_at, subject, preview,
      from_email, from_name, counterparty_emails, counterparty_names,
      match_type, match_id, match_name, synced_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(mailbox, outlook_id) DO UPDATE SET
      folder=excluded.folder, direction=excluded.direction, occurred_at=excluded.occurred_at,
      subject=excluded.subject, preview=excluded.preview, from_email=excluded.from_email,
      from_name=excluded.from_name, counterparty_emails=excluded.counterparty_emails,
      counterparty_names=excluded.counterparty_names, match_type=excluded.match_type,
      match_id=excluded.match_id, match_name=excluded.match_name, synced_at=datetime('now')`
  );

  const batch = [];
  for (const it of items || []) {
    if (!it.outlook_id || !it.mailbox || !it.occurred_at) continue;
    const emails = [...(it.counterparty_emails || [])];
    if (it.from_email) emails.push(it.from_email);
    const names = [...(it.counterparty_names || [])];
    if (it.from_name) names.push(it.from_name);
    const pairs = [[it.from_name, it.from_email], ...zipPairs(it.counterparty_names, it.counterparty_emails)];
    const m = matchContact(index, emails, names, { pairs });
    if (m.match_type) matched[m.match_type]++;
    else matched.none++;
    batch.push(
      stmt.bind(
        it.outlook_id,
        it.mailbox,
        it.folder || null,
        it.direction || null,
        it.occurred_at,
        trunc(it.subject, 300),
        trunc(it.preview, 200),
        it.from_email || null,
        trunc(it.from_name, 120),
        JSON.stringify(it.counterparty_emails || []),
        JSON.stringify(it.counterparty_names || []),
        m.match_type,
        m.match_id,
        m.match_name
      )
    );
    if (batch.length >= 40) {
      await env.DB.batch(batch.splice(0, batch.length));
      upserted += 40;
    }
  }
  if (batch.length) {
    await env.DB.batch(batch);
    upserted += batch.length;
  }
  return { upserted, matched, total: (items || []).length };
}

/**
 * All-day events are date-only. Graph returns them as local-date midnight tagged
 * "UTC" (e.g. 2026-10-13T00:00:00 for an event ON 10-13). Store them as
 * YYYY-MM-DDT00:00:00Z with is_all_day=1 and never shift them through a timezone.
 */
function isAllDayItem(it) {
  if (it.is_all_day != null) return it.is_all_day === true || Number(it.is_all_day) === 1;
  if (it.isAllDay != null) return Boolean(it.isAllDay);
  return looksAllDay(it.start_at, it.end_at);
}
export function looksAllDay(start, end) {
  if (!start || !end) return false;
  if (!/T00:00:00/.test(start) || !/T00:00:00/.test(end)) return false;
  const ms = Date.parse(end) - Date.parse(start);
  return ms >= 86400000 - 60000;
}
function dateOnlyIso(v) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || ''));
  return m ? m[1] + 'T00:00:00Z' : v;
}

export async function upsertCalendarEvents(env, items) {
  const index = await buildMatchIndex(env);
  let upserted = 0;
  let matched = { loan: 0, client: 0, partner: 0, none: 0 };
  const stmt = env.DB.prepare(
    `INSERT INTO calendar_events (
      outlook_id, mailbox, subject, start_at, end_at, location, attendees_preview,
      match_type, match_id, match_name, is_online_meeting, is_all_day, attendee_emails, synced_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(mailbox, outlook_id) DO UPDATE SET
      subject=excluded.subject, start_at=excluded.start_at, end_at=excluded.end_at,
      location=excluded.location, attendees_preview=excluded.attendees_preview,
      match_type=excluded.match_type, match_id=excluded.match_id, match_name=excluded.match_name,
      is_online_meeting=excluded.is_online_meeting, is_all_day=excluded.is_all_day,
      attendee_emails=COALESCE(excluded.attendee_emails, calendar_events.attendee_emails), synced_at=datetime('now')`
  );
  const batch = [];
  for (const it of items || []) {
    if (!it.outlook_id || !it.mailbox || !it.start_at) continue;
    const names = it.attendee_names || [];
    const emails = it.attendee_emails || [];
    const m = matchContact(index, emails, names, { pairs: zipPairs(names, emails) });
    if (m.match_type) matched[m.match_type]++;
    else matched.none++;
    const allDay = isAllDayItem(it);
    const startAt = allDay ? dateOnlyIso(it.start_at) : it.start_at;
    const endAt = allDay && it.end_at ? dateOnlyIso(it.end_at) : (it.end_at || null);
    batch.push(
      stmt.bind(
        it.outlook_id,
        it.mailbox,
        trunc(it.subject, 300),
        startAt,
        endAt,
        trunc(it.location, 200),
        trunc(it.attendees_preview || names.join(', '), 300),
        m.match_type,
        m.match_id,
        m.match_name,
        it.is_online_meeting ? 1 : 0,
        allDay ? 1 : 0,
        emails.length
          ? JSON.stringify(emails.map((e) => String(e || '').toLowerCase().trim()).filter((e) => e && !isInternalEmail(e)).slice(0, 40))
          : null
      )
    );
    if (batch.length >= 40) {
      await env.DB.batch(batch.splice(0, batch.length));
      upserted += 40;
    }
  }
  if (batch.length) {
    await env.DB.batch(batch);
    upserted += batch.length;
  }
  return { upserted, matched, total: (items || []).length };
}

/** Today feed: calendar events (if any) + follow-up hints from touches + apps needing reminder. */
export async function getTodayFeed(env) {
  const now = new Date();
  const in14 = new Date(now.getTime() + 14 * 86400000);
  const isoNow = now.toISOString();
  const iso14 = in14.toISOString();

  // All-day events are stored date-only (YYYY-MM-DDT00:00:00Z), so today's
  // all-day items start "before now"; include them by today's CT calendar date.
  const todayCT = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  const todayAllDayIso = todayCT + 'T00:00:00Z';

  let events = [];
  try {
    const r = await env.DB.prepare(
      `SELECT * FROM calendar_events
       WHERE start_at <= ?
         AND (start_at >= ?
              OR (end_at > ? AND (is_all_day = 1
                  OR (start_at LIKE '%T00:00:00%' AND end_at LIKE '%T00:00:00%'
                      AND julianday(end_at) - julianday(start_at) >= 0.999))))
       ORDER BY start_at ASC LIMIT 200`
    )
      .bind(iso14, isoNow, todayAllDayIso)
      .all();
    events = r.results || [];
  } catch {
    try {
      const r = await env.DB.prepare(
        `SELECT * FROM calendar_events
         WHERE start_at >= ? AND start_at <= ?
         ORDER BY start_at ASC LIMIT 200`
      )
        .bind(isoNow, iso14)
        .all();
      events = r.results || [];
    } catch {
      events = [];
    }
  }

  let syncedCalendars = [];
  try {
    const calMailboxes = (
      await env.DB.prepare(`SELECT DISTINCT mailbox FROM calendar_events`).all()
    ).results || [];
    syncedCalendars = calMailboxes.map((r) => r.mailbox);
  } catch {
    syncedCalendars = [];
  }
  const officerPending = !syncedCalendars.includes('officer');

  // Recent matched touches (last 14 days) for activity strip
  const recentTouches = (
    await env.DB.prepare(
      `SELECT mailbox, occurred_at, subject, match_type, match_name, direction, from_name
       FROM contact_touches
       WHERE match_type IS NOT NULL AND occurred_at >= datetime('now', '-14 days')
       ORDER BY occurred_at DESC LIMIT 40`
    ).all()
  ).results || [];

  // Partners / clients with no touch in 30+ days (stale)
  const stalePartners = (
    await env.DB.prepare(
      `SELECT match_name AS name, MAX(occurred_at) AS last_touch, COUNT(*) AS touch_count
       FROM contact_touches WHERE match_type = 'partner' AND match_name IS NOT NULL
       GROUP BY match_name
       HAVING last_touch < datetime('now', '-30 days')
       ORDER BY last_touch ASC LIMIT 15`
    ).all()
  ).results || [];

  const staleClients = (
    await env.DB.prepare(
      `SELECT match_name AS name, MAX(occurred_at) AS last_touch, COUNT(*) AS touch_count
       FROM contact_touches WHERE match_type = 'client' AND match_name IS NOT NULL
       GROUP BY match_name
       HAVING last_touch < datetime('now', '-45 days')
       ORDER BY last_touch ASC LIMIT 15`
    ).all()
  ).results || [];

  // Applications needing reminder
  let appReminders = [];
  try {
    const apps = await env.DB.prepare(
      `SELECT id, borrower_name, stage, updated_at, arive_loan_id
       FROM loans
       WHERE deleted_at IS NULL AND team_match = 1
         AND upper(COALESCE(stage,'')) IN ('APPLICATION_INTAKE','APPLICATION_RECEIVED','SUBMITTED_TO_PROCESSING')
         AND (board_tab IS NULL OR lower(trim(board_tab)) IN ('','applications'))
       ORDER BY updated_at ASC LIMIT 30`
    ).all();
    appReminders = (apps.results || []).map((L) => ({
      kind: 'application',
      loanId: L.id,
      name: L.borrower_name || 'Borrower',
      reason: 'Application Not Completed',
      stage: L.stage || '',
      last_touch: L.updated_at || null,
    }));
  } catch {
    appReminders = [];
  }

  // Prefer voucher-based Going Cold partners when available
  const partnerExclusions = env.DB ? await loadPartnerExclusionSet(env.DB) : new Set();
  let noFollowNorms = new Set();
  try {
    const nf = (await env.DB.prepare(`SELECT partner_name FROM partner_contacts WHERE no_follow_up = 1`).all()).results || [];
    noFollowNorms = new Set(nf.map((r) => normName(r.partner_name)));
  } catch (_) { /* column may not exist yet */ }
  let coldPartners = (stalePartners || []).filter((p) => !isExcludedPartnerName(p.match_name || p.name, partnerExclusions)
    && !noFollowNorms.has(normName(p.match_name || p.name)));
  try {
    const pp = await getPartnersWithTouches(env, { limit: 200 });
    const going = (pp.partners || []).filter((x) => x.status === 'Going Cold' && !x.no_follow_up).slice(0, 15);
    if (going.length) {
      coldPartners = going.map((x) => {
        const last = x.last_touch || null;
        const days = last ? ctDaysAgo(last) : null;
        return {
          name: x.name,
          last_touch: last,
          touch_count: x.email_touch_count || 0,
          referral_count: x.referral_count || 0,
          closed_count: x.closed_count || 0,
          closed_volume: x.closed_volume || 0,
          days_since: days,
          last_touch_source: x.last_touch_source || null,
          email: x.email || null,
          phone: x.phone || null,
        };
      });
    }
  } catch {
    /* keep touch-based stale list */
  }

  const partnerFollowUps = coldPartners.map((p) => {
    const days = p.days_since != null ? p.days_since : liveDaysFromIso(p.last_touch);
    return {
      kind: 'partner',
      name: p.name,
      reason: days != null ? ('No Contact In ' + days + ' Days') : 'No Contact In 45+ Days',
      last_touch: p.last_touch || null,
      touch_count: p.touch_count || 0,
      referral_count: p.referral_count || 0,
      closed_count: p.closed_count || 0,
      closed_volume: p.closed_volume || 0,
      days_since: days,
      last_touch_source: p.last_touch_source || null,
      reason_detail: p.last_touch_source ? 'Last Touch: ' + p.last_touch_source : null,
    };
  });

  // Follow-Ups Due = applications needing reminders + partners going cold (same lists as the stat cards)
  const followUps = [...appReminders, ...partnerFollowUps];

  // Group email activity by contact (latest subject + count + mailboxes)
  const emailRaw = (
    await env.DB.prepare(
      `SELECT match_name, match_type, mailbox, occurred_at, subject, direction, match_id
       FROM contact_touches
       WHERE match_type IS NOT NULL AND match_name IS NOT NULL
         AND occurred_at >= datetime('now', '-90 days')
       ORDER BY occurred_at DESC LIMIT 500`
    ).all()
  ).results || [];
  const emailMap = new Map();
  for (const row of emailRaw) {
    const key = (row.match_type || '') + '|' + normName(row.match_name);
    let g = emailMap.get(key);
    if (!g) {
      g = {
        name: row.match_name,
        match_type: row.match_type,
        match_id: row.match_id,
        last_subject: row.subject,
        last_at: row.occurred_at,
        last_direction: row.direction,
        count: 0,
        mailboxes: new Set(),
      };
      emailMap.set(key, g);
    }
    g.count += 1;
    if (row.mailbox) g.mailboxes.add(row.mailbox);
  }
  const email_activity = [...emailMap.values()]
    .map((g) => ({
      name: g.name,
      match_type: g.match_type,
      match_id: g.match_id,
      last_subject: g.last_subject,
      last_at: g.last_at,
      last_direction: g.last_direction,
      count: g.count,
      mailboxes: [...g.mailboxes],
    }))
    .sort((a, b) => (b.last_at || '').localeCompare(a.last_at || ''));

  const touchStats = (
    await env.DB.prepare(
      `SELECT mailbox, COUNT(*) AS n FROM contact_touches GROUP BY mailbox`
    ).all()
  ).results || [];

  return {
    calendar_available: events.length > 0 || syncedCalendars.length > 0,
    calendar_mailboxes: syncedCalendars,
    officer_calendar_pending: officerPending,
    calendar_note: null,
    calendar_blocked_reason: null,
    events,
    recent_touches: recentTouches,
    email_activity,
    stale_partners: coldPartners || stalePartners,
    stale_clients: staleClients,
    app_reminders: appReminders,
    follow_ups: followUps,
    touch_stats: touchStats,
  };
}

export async function getPastClientsWithTouches(env, { q = '', limit = 500 } = {}) {
  const index = await buildMatchIndex(env);
  const touchMap = {};
  const touches = (
    await env.DB.prepare(
      `SELECT match_name, MAX(occurred_at) AS last_touch, COUNT(*) AS touch_count
       FROM contact_touches WHERE match_type = 'client' AND match_name IS NOT NULL
       GROUP BY match_name`
    ).all()
  ).results || [];
  for (const t of touches) touchMap[normName(t.match_name)] = t;

  // Text Client: phone for Past Clients from the linked Arive loan (loan_merges arive_voucher), else a unique name match.
  const phoneByVoucher = Object.create(null);
  const phoneByName = Object.create(null);
  try {
    const pr = (await env.DB.prepare(
      `SELECT l.id, l.borrower_name, l.borrower_phone, l.co_borrower_first_name, l.co_borrower_last_name, l.co_borrower_phone,
              l.borrower_email, l.co_borrower_email, l.board_tab, l.property_city, l.property_state,
              l.interest_rate_manual, l.fico_manual, l.construction_manual, l.doctor_manual,
              (SELECT m.voucher_id FROM loan_merges m WHERE m.kind = 'arive_voucher' AND m.keep_loan_id = l.id LIMIT 1) AS voucher_id
       FROM loans l
       WHERE (l.deleted_at IS NULL OR trim(l.deleted_at) = '')
         AND (COALESCE(l.borrower_phone,'') <> '' OR COALESCE(l.co_borrower_phone,'') <> '' OR COALESCE(l.borrower_email,'') <> '' OR COALESCE(l.co_borrower_email,'') <> '')`
    ).all()).results || [];
    for (const r of pr) {
      const v = { loan_id: r.id, phone: r.borrower_phone || null, co_phone: r.co_borrower_phone || null, co_first: r.co_borrower_first_name || null, co_last: r.co_borrower_last_name || null, loan_name: r.borrower_name || null,
        email: r.borrower_email || null, co_email: r.co_borrower_email || null, property_city: r.property_city || null, row: r };
      if (r.voucher_id != null) phoneByVoucher[String(r.voucher_id)] = v;
      const k = normName(r.borrower_name);
      if (k) phoneByName[k] = phoneByName[k] === undefined ? v : null; // null = ambiguous
    }
  } catch (_) { /* phones optional */ }
  let list = index.clients.map((c) => {
    const t = touchMap[normName(c.name)] || {};
    return {
      id: c.id,
      name: c.name,
      closing_date: c.closing_date,
      loan_amount: c.loan_amount,
      referral_contact: c.referral_contact,
      last_email_touch: t.last_touch || null,
      email_touch_count: t.touch_count || 0,
      source: 'voucher',
      loan_purpose: c.loan_purpose, mortgage_type: c.mortgage_type, lender: c.lender, occupancy_type: c.occupancy_type,
      product_type: c.product_type,
      ...(function () {
        const linked = phoneByVoucher[String(c.id)] || null;
        const p = linked || phoneByName[normName(c.name)] || null;
        // Terms: manual drawer edits on the LINKED pipeline loan win over the voucher; otherwise voucher values
        const terms = linked ? effectiveTerms(linked.row, c) : effectiveTerms({}, c);
        return {
          ...terms,
          ...(p ? { loan_id: p.loan_id, phone: p.phone, co_phone: p.co_phone, co_first: p.co_first, co_last: p.co_last, phone_source: linked ? 'linked' : 'name',
            email: p.email, co_email: p.co_email, email_source: linked ? 'linked' : 'name', property_city: p.property_city } : {}),
        };
      })(),
    };
  });
  const qq = String(q || '').trim().toLowerCase();
  if (qq) list = list.filter((c) => (c.name || '').toLowerCase().includes(qq));
  list.sort((a, b) => {
    const da = a.last_email_touch || '';
    const db = b.last_email_touch || '';
    if (da && db) return db < da ? -1 : db > da ? 1 : 0;
    if (da) return -1;
    if (db) return 1;
    return (b.closing_date || '') < (a.closing_date || '') ? -1 : 1;
  });
  return { clients: list.slice(0, limit), count: list.length };
}

/**
 * Build last-touch map for partners by live-matching all contact_touches
 * (not only match_type=partner). Handles Outlook "Last, First" vs voucher "First Last".
 */
async function buildPartnerTouchMap(env, partners) {
  const touchMap = Object.create(null);
  for (const p of partners || []) {
    touchMap[normName(p.name)] = { last_touch: null, touch_count: 0 };
  }
  if (!env.DB || !(partners || []).length) return touchMap;
  const rows =
    (
      await env.DB.prepare(
        `SELECT id, mailbox, folder, direction, occurred_at, subject,
                from_email, from_name, counterparty_emails, counterparty_names,
                match_type, match_id, match_name
         FROM contact_touches
         ORDER BY occurred_at DESC
         LIMIT 2500`
      ).all()
    ).results || [];
  for (const row of rows) {
    for (const p of partners) {
      if (!touchMatchesAnyName(row, p)) continue;
      const key = normName(p.name);
      const slot = touchMap[key];
      if (!slot) continue;
      slot.touch_count += 1;
      if (!slot.last_touch || String(row.occurred_at) > String(slot.last_touch)) {
        slot.last_touch = row.occurred_at;
      }
      break;
    }
  }
  return touchMap;
}

function touchMatchesAnyName(row, p) {
  const names = p.match_names && p.match_names.length ? p.match_names : [p.name];
  for (const n of names) if (touchMatchesPartner(row, n, p.emails)) return true;
  return false;
}

/** True when a calendar event involves this partner (match label, attendee email, or attendee name). */
function eventMatchesPartner(row, partnerName, partnerEmails) {
  if (row.match_type === 'partner' && nameMatches(row.match_name, partnerName)) return true;
  if (partnerEmails && partnerEmails.length) {
    const ae = parseJsonArray(row.attendee_emails).map((e) => String(e || '').toLowerCase().trim());
    for (const e of ae) if (partnerEmails.includes(e)) return true;
  }
  const names = String(row.attendees_preview || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  for (const n of names) if (nameMatches(n, partnerName)) return true;
  return false;
}

/** Last past meeting per partner from calendar_events (both calendars). */
async function buildPartnerMeetingMap(env, partners) {
  const map = Object.create(null);
  if (!env.DB || !(partners || []).length) return map;
  let rows = [];
  try {
    rows =
      (
        await env.DB.prepare(
          `SELECT id, mailbox, subject, start_at, attendees_preview, attendee_emails, match_type, match_name
           FROM calendar_events
           WHERE start_at <= ? AND COALESCE(is_all_day,0) = 0
           ORDER BY start_at DESC LIMIT 2000`
        ).bind(new Date().toISOString()).all()
      ).results || [];
  } catch (_) {
    rows = [];
  }
  for (const row of rows) {
    for (const p of partners) {
      if (!(p.match_names || [p.name]).some((n) => eventMatchesPartner(row, n, p.emails))) continue;
      const key = normName(p.name);
      const slot = map[key] || (map[key] = { last_meeting: null, meeting_count: 0, last_meeting_subject: null });
      slot.meeting_count += 1;
      if (!slot.last_meeting || String(row.start_at) > String(slot.last_meeting)) {
        slot.last_meeting = row.start_at;
        slot.last_meeting_subject = row.subject || null;
      }
      break;
    }
  }
  return map;
}

/** Last Touch = max(last email, last meeting, last close) with its source label. */
function pickLastTouch(email, meeting, close, activity) {
  const cands = [];
  // Logged call/text (date only): treat as noon Central so it ranks against same-day email/meeting
  if (activity && activity.last_on) cands.push({ at: String(activity.last_on).slice(0, 10) + 'T17:00:00Z', source: activity.kind === 'text' ? 'Text' : activity.kind === 'email' ? 'Email Started' : activity.kind === 'meeting' ? 'Meeting' : activity.kind === 'card' ? 'Thank You Card' : activity.kind === 'tracker' ? 'Weekly Tracker' : 'Call', raw: String(activity.last_on).slice(0, 10) });
  if (email) cands.push({ at: email, source: 'Email' });
  if (meeting) cands.push({ at: meeting, source: 'Meeting' });
  if (close) cands.push({ at: String(close).slice(0, 10) + 'T12:00:00Z', source: 'Close', raw: close });
  let best = null;
  for (const c of cands) {
    const ms = Date.parse(c.at);
    if (!Number.isFinite(ms)) continue;
    if (!best || ms > best.ms) best = { ...c, ms };
  }
  if (!best) return { last_touch: null, last_touch_source: null };
  return { last_touch: best.raw && best.source !== 'Email' && best.source !== 'Meeting' ? best.raw : best.at, last_touch_source: best.source, ms: best.ms };
}

export async function getPartnersWithTouches(env, { q = '', limit = 150 } = {}) {
  // One-time backfill of match labels after Last-First name fix
  try {
    const flag = await getMeta(env.DB, 'touches_rematched_v2');
    if (!flag) {
      await rematchContactTouches(env);
      await setMeta(env.DB, 'touches_rematched_v2', new Date().toISOString());
    }
  } catch (_) { /* non-fatal */ }
  const index = await buildMatchIndex(env);
  const touchMap = await buildPartnerTouchMap(env, index.partners);
  const meetMap = await buildPartnerMeetingMap(env, index.partners);
  const actMap = env.DB ? await partnerActivityMap(env.DB) : {};

  let list = index.partners.map((p) => {
    const t = touchMap[normName(p.name)] || {};
    const mt = meetMap[normName(p.name)] || {};
    const act = actMap[normName(p.name)] || null;
    const lastRef = p.last_closing_date || null;
    // Close counts as a touch only once it has happened (vouchers can hold scheduled future closings)
    const pastClose = p.last_past_closing_date !== undefined ? p.last_past_closing_date : (lastRef && String(lastRef).slice(0, 10) <= ctDayKey(new Date()) ? lastRef : null);
    const lt = pickLastTouch(t.last_touch || null, mt.last_meeting || null, pastClose, act);
    // Going Cold on the corrected last touch: >60 days since last email/meeting,
    // or >90 days when the most recent touch is a closing.
    let status = 'Active';
    if (!lt.last_touch) status = 'New Prospect';
    else {
      const days = ctDaysAgo(lt.last_touch);
      if (days != null && days > (lt.last_touch_source === 'Close' ? 90 : 60)) status = 'Going Cold';
    }
    // Per-partner flag: never Going Cold / Today follow-ups (counts + volume still shown)
    const touchStatus = status;
    if (p.no_follow_up) status = 'No Follow-Up';
    return {
      id: p.id,
      name: p.name,
      referral_count: p.referral_count,
      closed_count: p.closed_count,
      closed_volume: Number(p.closed_volume) || 0,
      last_closing_date: lastRef,
      last_past_closing_date: pastClose || null,
      last_email_touch: t.last_touch || null,
      email_touch_count: t.touch_count || 0,
      last_meeting: mt.last_meeting || null,
      last_meeting_subject: mt.last_meeting_subject || null,
      meeting_count: mt.meeting_count || 0,
      last_call_text: act ? act.last_on : null,
      last_call_text_kind: act ? act.kind : null,
      call_text_count: act ? act.count : 0,
      last_touch: lt.last_touch,
      last_touch_source: lt.last_touch_source,
      email: p.email || null,
      emails: p.emails || [],
      extra_emails: p.extra_emails || [],
      phone: p.phone || null,
      company: p.company || null,
      is_manual: !!p.is_manual,
      no_follow_up: !!p.no_follow_up,
      touch_status: touchStatus,
      alias_names: p.alias_names || [],
      status,
      source: p.is_manual ? 'manual' : 'voucher+outlook',
    };
  });
  // Exclusions already applied in buildMatchIndex; re-check for safety
  const exclusionSet = await loadPartnerExclusionSet(env.DB);
  const forced = index.forced || new Set();
  list = list.filter((p) => forced.has(normName(p.name)) || !isExcludedPartnerName(p.name, exclusionSet));
  const qq = String(q || '').trim().toLowerCase();
  if (qq) list = list.filter((p) => [p.name, p.company, p.email, p.phone].join(' ').toLowerCase().includes(qq));
  const rank = { 'Going Cold': 0, 'New Prospect': 1, Active: 2, 'No Follow-Up': 3 };
  list.sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || (b.closed_volume || 0) - (a.closed_volume || 0) || (b.closed_count || 0) - (a.closed_count || 0));
  return { partners: list.slice(0, limit), count: list.length };
}

/**
 * Recent email correspondence for a loan from synced contact_touches.
 * Match: (1) match_type=loan + match_id, (2) borrower email vs from/counterparties,
 * (3) normalized borrower name vs match_name / from_name / counterparties.
 * Both the assistant and loan officer mailboxes. Metadata only — no bodies.
 */
export async function getLoanEmails(env, loanId, { limit = 10, offset = 0 } = {}) {
  const id = Number(loanId);
  if (!Number.isFinite(id) || id <= 0) return { error: 'Invalid loan id' };
  const loanRow = await env.DB.prepare(
    `SELECT id, borrower_name, borrower_email FROM loans WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first();
  if (!loanRow) return { error: 'Loan not found' };

  const lim = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const off = Math.max(Number(offset) || 0, 0);
  const email = String(loanRow.borrower_email || '')
    .toLowerCase()
    .trim();
  const skipEmail = !email || isInternalEmail(email);
  const borrowerName = loanRow.borrower_name || '';

  const r = await env.DB.prepare(
    `SELECT id, mailbox, folder, direction, occurred_at, subject,
            from_email, from_name, counterparty_emails, counterparty_names,
            match_type, match_id, match_name
     FROM contact_touches
     ORDER BY occurred_at DESC
     LIMIT 800`
  ).all();

  const matched = [];
  const seen = new Set();
  for (const row of r.results || []) {
    if (!rowTouchesLoan(row, id, email, skipEmail, borrowerName)) continue;
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    matched.push(shapeLoanEmail(row));
  }

  return {
    loan_id: id,
    borrower_name: loanRow.borrower_name,
    borrower_email: loanRow.borrower_email || null,
    total: matched.length,
    emails: matched.slice(off, off + lim),
    has_more: off + lim < matched.length,
  };
}


function rowTouchesLoan(row, loanId, email, skipEmail, borrowerName) {
  if (row.match_type === 'loan' && String(row.match_id) === String(loanId)) return true;

  if (!skipEmail) {
    const from = String(row.from_email || '').toLowerCase().trim();
    if (from && from === email) return true;
    const cps = parseJsonArray(row.counterparty_emails).map((e) => String(e || '').toLowerCase().trim());
    if (cps.includes(email)) return true;
  }

  if (borrowerName && normName(borrowerName).length >= 3) {
    if (nameMatches(borrowerName, row.match_name)) return true;
    if (nameMatches(borrowerName, row.from_name)) return true;
    for (const n of parseJsonArray(row.counterparty_names)) {
      if (nameMatches(borrowerName, n)) return true;
    }
  }
  return false;
}

function shapeLoanEmail(row) {
  const dir = String(row.direction || '').toLowerCase();
  let direction_label = 'Email';
  if (dir === 'in' || row.folder === 'inbox') direction_label = 'Received';
  else if (dir === 'out' || row.folder === 'sentitems') direction_label = 'Sent';
  const mailbox = String(row.mailbox || '').toLowerCase();
  return {
    id: row.id,
    subject: row.subject || '(No Subject)',
    occurred_at: row.occurred_at,
    direction: dir || null,
    direction_label,
    mailbox,
    mailbox_label: mailbox === 'officer' ? TEAM.lo.first : mailbox === 'assistant' ? TEAM.loa.first : mailbox || '—',
    from_email: row.from_email || null,
    from_name: row.from_name || null,
    match_type: row.match_type || null,
  };
}


/**
 * Re-label contact_touches with improved name matching (Last, First → First Last).
 * Does not delete rows. Safe to re-run.
 */
export async function rematchContactTouches(env) {
  const index = await buildMatchIndex(env);
  const rows =
    (
      await env.DB.prepare(
        `SELECT id, from_email, from_name, counterparty_emails, counterparty_names,
                match_type, match_id, match_name
         FROM contact_touches`
      ).all()
    ).results || [];
  let updated = 0;
  let partnerHits = 0;
  const counts = { loan: 0, client: 0, partner: 0, none: 0 };
  const batch = [];
  for (const row of rows) {
    const { emails, names } = touchIdentity(row);
    const pairs = [[row.from_name, row.from_email], ...zipPairs(parseJsonArray(row.counterparty_names), parseJsonArray(row.counterparty_emails))];
    const m = matchContact(index, emails, names, { pairs });
    if (m.match_type) counts[m.match_type]++;
    else counts.none++;
    if (m.match_type === 'partner') partnerHits++;
    const same =
      (m.match_type || null) === (row.match_type || null) &&
      String(m.match_id || '') === String(row.match_id || '') &&
      String(m.match_name || '') === String(row.match_name || '');
    if (same) continue;
    batch.push(
      env.DB.prepare(
        `UPDATE contact_touches SET match_type = ?, match_id = ?, match_name = ? WHERE id = ?`
      ).bind(m.match_type, m.match_id, m.match_name, row.id)
    );
    updated++;
    if (batch.length >= 40) {
      await env.DB.batch(batch.splice(0, batch.length));
    }
  }
  if (batch.length) await env.DB.batch(batch);
  return { ok: true, total: rows.length, updated, partner_matches: partnerHits, counts };
}

/** Recent emails for a referral partner (live name match across mailboxes). */
export async function getPartnerEmails(env, partnerName, { limit = 10, offset = 0 } = {}) {
  const name = String(partnerName || '').trim();
  if (!name) return { error: 'Partner name required' };
  const lim = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const off = Math.max(Number(offset) || 0, 0);
  const rows =
    (
      await env.DB.prepare(
        `SELECT id, mailbox, folder, direction, occurred_at, subject,
                from_email, from_name, counterparty_emails, counterparty_names,
                match_type, match_id, match_name
         FROM contact_touches
         ORDER BY occurred_at DESC
         LIMIT 2500`
      ).all()
    ).results || [];
  let partnerEmails = [];
  let aliases = null;
  try { aliases = await loadPartnerAliases(env.DB); } catch (_) { aliases = null; }
  const cname = canonPartner(name, aliases);
  const names = [cname, ...matchAliasNames(cname, aliases)];
  try {
    const all = await listPartnerContacts(env.DB);
    for (const c of all) {
      if (normName(canonPartner(c.name, aliases)) !== normName(cname)) continue;
      for (const e of c.emails || []) if (!partnerEmails.includes(e)) partnerEmails.push(e);
    }
  } catch (_) { /* none */ }
  const matched = [];
  const pseudo = { name: cname, emails: partnerEmails, match_names: names };
  for (const row of rows) {
    if (!touchMatchesAnyName(row, pseudo)) continue;
    matched.push(shapeLoanEmail(row));
  }
  return {
    partner_name: cname,
    total: matched.length,
    emails: matched.slice(off, off + lim),
    has_more: off + lim < matched.length,
    last_email_touch: matched[0] ? matched[0].occurred_at : null,
  };
}
