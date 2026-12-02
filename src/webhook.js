/**
 * Zapier → Worker webhook: flexible field alias mapping + team filter + upsert.
 * CPU-tiny: no deep recursion, truncate audit payload.
 */

import { TEAM } from './team.js';
import { isTeamMatch, normEmail } from './access.js';
import { upsertLoan, logWebhookEvent } from './db.js';
import { applyAriveFirstPayment } from './first_payment.js';
import { setLoanBirthday, parseBirthday } from './birthday.js';
import { parseZapierTrackers, applyAriveTrackers } from './trackers.js';
import { extractKeyDates, applyKeyDates, keyDateTrackers } from './keydates.js';
import { extractCoBorrower, applyCoBorrower } from './coborrower.js';
import { extractBuyerAgent, applyAriveBuyerAgent } from './buyer_agent.js';
import { extractAriveMilestones, upsertLoanMilestones } from './realtor_updates.js';
import { extractOccupancy, applyAriveOccupancy } from './occupancy.js';
import { extractAriveTerms, applyAriveTerms } from './loan_terms.js';

/** Documented aliases (also returned by GET /api/webhooks/zapier). */
export const FIELD_ALIASES = {
  arive_loan_id: [
    'arive_loan_id',
    'ariveLoanId',
    'AriveLoanId',
    'Loan ID',
    'Loan Id',
    'loanId',
    'loan_id',
    'Display Loan Id',
    'Display Loan ID',
    'displayLoanId',
    'id',
  ],
  sys_guid: ['sys_guid', 'sysGUID', 'sysGuid', 'System GUID', 'systemGuid'],
  borrower_name: [
    'borrower_name',
    'borrowerName',
    'Borrower Name',
    'Borrower',
    'borrower',
  ],
  borrower_first: [
    'borrower_first',
    'borrowerFirstName',
    'firstName',
    'Borrower First Name',
  ],
  borrower_last: [
    'borrower_last',
    'borrowerLastName',
    'lastName',
    'Borrower Last Name',
  ],
  borrower_email: [
    'borrower_email',
    'borrowerEmail',
    'Borrower Email',
    'emailAddressText',
    'borrowerEmailAddress',
  ],
  borrower_phone: [
    'borrower_phone',
    'borrowerPhone',
    'Borrower Phone',
    'borrowerCellPhone',
    'borrowerMobilePhone',
    'borrowerMobile',
    'cellPhone',
    'mobilePhone10digit',
    'mobilePhone',
    'workPhone',
    'homePhone',
    'phone',
  ],
  stage: [
    'stage',
    'Stage',
    'status',
    'Status',
    'currentLoanStatus.status',
    'loanStatus',
    'Loan Status',
  ],
  stage_date: [
    'stage_date',
    'stageDate',
    'Stage Date',
    'currentLoanStatus.date',
    'statusDate',
  ],
  loan_purpose: ['loan_purpose', 'loanPurpose', 'Loan Purpose', 'Purpose'],
  mortgage_type: ['mortgage_type', 'mortgageType', 'Mortgage Type', 'Loan Type'],
  base_loan_amount: [
    'base_loan_amount',
    'baseLoanAmount',
    'Base Loan Amount',
    'loanAmount',
    'Loan Amount',
  ],
  purchase_price: [
    'purchase_price',
    'purchasePrice',
    'purchasePriceOrEstimatedValue',
    'Purchase Price',
  ],
  property_address: [
    'property_address',
    'propertyAddress',
    'addressLineText',
    'subjectProperty.addressLineText',
    'Address',
  ],
  property_city: [
    'property_city',
    'propertyCity',
    'city',
    'subjectProperty.city',
    'City',
  ],
  property_state: [
    'property_state',
    'propertyState',
    'state',
    'subjectProperty.state',
    'State',
  ],
  property_postal: [
    'property_postal',
    'propertyPostal',
    'postalCode',
    'subjectProperty.postalCode',
    'Zip',
    'ZIP',
  ],
  lo_email: [
    'lo_email',
    'loEmail',
    'loanOriginatorEmail',
    'originatorEmail',
    'Loan Originator Email',
    'LO Email',
  ],
  loa_email: [
    'loa_email',
    'loaEmail',
    'loanOfficerAssistantEmail',
    'Loan Officer Assistant Email',
    'LOA Email',
  ],
  processor_email: [
    'processor_email',
    'processorEmail',
    'loanProcessorEmail',
    'Loan Processor Email',
    'Processor Email',
  ],
  lo_name: ['lo_name', 'loName', 'loanOriginatorName', 'Loan Originator Name'],
  loa_name: [
    'loa_name',
    'loaName',
    'loanOfficerAssistantName',
    'Loan Officer Assistant Name',
  ],
  processor_name: [
    'processor_name',
    'processorName',
    'loanProcessorName',
    'Loan Processor Name',
  ],
  referral_name: [
    'referral_name',
    'referralName',
    'referralContactSourceName',
    'Referral Name',
  ],
  referral_email: [
    'referral_email',
    'referralEmail',
    'referralContactSourceEmail',
    'Referral Email',
  ],
  referral_phone: [
    'referral_phone',
    'referralPhone',
    'referralContactSourcePhone',
    'Referral Phone',
  ],
  referral_company: [
    'referral_company',
    'referralCompany',
    'referralContactSourceCompanyName',
    'Referral Company',
  ],
  deep_link_url: [
    'deep_link_url',
    'deepLinkURL',
    'deepLinkUrl',
    'Deep Link URL',
    'Arive Link',
  ],
  preapproval_expiry: [
    'preapproval_expiry',
    'preApprovalExpiryDate',
    'keyDates.preApprovalExpiryDate',
    'Preapproval Expiry',
  ],
  estimated_funding_date: [
    'estimated_funding_date',
    'estimatedFundingDate',
    'keyDates.estimatedFundingDate',
    'keyDates__estimatedFundingDate',
    'Estimated Funding Date',
  ],
  est_closing_date: [
    'est_closing_date',
    'estClosingDate',
    'estimatedClosingDate',
    'Est Closing Date',
    'Estimated Closing Date',
  ],
  first_payment_date: [
    'first_payment_date',
    'firstPaymentDate',
    'keyDates.firstPaymentDate',
    'keyDates__firstPaymentDate',
    'First Payment Date',
  ],
  earliest_closing_date: [
    'earliest_closing_date',
    'earliestClosingDate',
    'keyDates.earliestClosingDate',
    'keyDates__earliestClosingDate',
    'Earliest Closing Date',
  ],
  lender: [
    'lender',
    'lenderName',
    'lender_name',
    'investorName',
    'Lender',
    'Lender Name',
  ],
  created_at: ['created_at', 'createDateTime', 'Created At', 'createdAt'],
  updated_at: [
    'updated_at',
    'modifiedDateTime',
    'Updated At',
    'updatedAt',
    'modifiedAt',
  ],
  event_type: [
    'event_type',
    'eventType',
    'Event',
    'event',
    'Event Type',
  ],
};

function dig(obj, path) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (!path.includes('.')) {
    if (Object.prototype.hasOwnProperty.call(obj, path)) return obj[path];
    return undefined;
  }
  const parts = path.split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[p];
  }
  return cur;
}

function firstDefined(body, aliases) {
  for (const a of aliases) {
    let v;
    if (a.includes('.')) {
      // literal flattened key first (Zapier may send "keyDates.estimatedFundingDate" as a flat key)
      v = Object.prototype.hasOwnProperty.call(body, a) ? body[a] : dig(body, a);
    }
    else if (Object.prototype.hasOwnProperty.call(body, a)) v = body[a];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return null;
}

function asString(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return String(v).trim() || null;
}

function asNumber(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeRoleKey(role) {
  return String(role || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

/** Classify loanTeam member role → lo | loa | processor | null */
function classifyTeamRole(roleRaw) {
  const role = normalizeRoleKey(roleRaw);
  if (!role) return null;
  if (role.includes('assistant') || role === 'loa' || role.includes('loanofficerassistant')) {
    return 'loa';
  }
  if (role.includes('processor')) return 'processor';
  if (role.includes('originator') || role === 'lo' || role.includes('loanofficer')) {
    return 'lo';
  }
  return null;
}

function pickFromLoanTeam(body, want) {
  const team = body.loanTeam || body.loan_team || body['Loan Team'];
  if (!Array.isArray(team)) return { email: null, name: null };
  for (const member of team) {
    if (!member || typeof member !== 'object') continue;
    const kind = classifyTeamRole(member.loanRole || member.role || member.Role);
    if (kind !== want) continue;
    const email = asString(
      member.emailAddressText || member.email || member.Email || member.emailAddress
    );
    const first = asString(member.firstName || member.FirstName || '');
    const last = asString(member.lastName || member.LastName || '');
    const name =
      asString(member.name || member.Name) ||
      [first, last].filter(Boolean).join(' ') ||
      null;
    return { email: email ? normEmail(email) : null, name };
  }
  return { email: null, name: null };
}

function parseBorrowerList(body) {
  let list = body.loanBorrowers ?? body.loan_borrowers ?? body.borrowers;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch (_) { list = null; }
  }
  if (list && !Array.isArray(list) && typeof list === 'object') list = [list];
  if (Array.isArray(list) && list.length) return list.filter((b) => b && typeof b === 'object');
  // Zapier line-item flattening: loanBorrowers__firstName etc. as arrays or comma lists
  const keys = ['firstName', 'lastName', 'nickName', 'emailAddressText', 'mobilePhone10digit', 'workPhone', 'homePhone', 'applicantType'];
  const pick = (k) => body['loanBorrowers__' + k] ?? body['loanBorrowers.' + k] ?? body['loanBorrowers_' + k];
  const toList = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : String(v).split(','));
  const cols = {};
  let n = 0;
  for (const k of keys) {
    cols[k] = toList(pick(k)).map((x) => (x == null ? '' : String(x).trim()));
    n = Math.max(n, cols[k].length);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const b = {};
    for (const k of keys) b[k] = cols[k][i] || '';
    out.push(b);
  }
  return out;
}

function borrowerParts(b) {
  if (!b) return null;
  const first = asString(b.firstName || b.FirstName);
  const last = asString(b.lastName || b.LastName);
  const nick = asString(b.nickName || b.nickname || b.NickName);
  return {
    first: first || nick,
    last,
    email: asString(b.emailAddressText || b.email || b.emailAddress),
    phone: asString(b.mobilePhone10digit || b.mobilePhone || b.workPhone || b.homePhone || b.phone),
  };
}

function pickBorrowerFromList(body) {
  const list = parseBorrowerList(body);
  if (!list.length) return {};
  const isPrimary = (b) => b.isPrimaryBorrower === true || String(b.applicantType || b.ApplicantType || '').toLowerCase() === 'borrower';
  const isCo = (b) => /co.?borrower/i.test(String(b.applicantType || b.ApplicantType || ''));
  // First borrower is primary unless another is explicitly flagged primary
  let primary = list.find((b) => b.isPrimaryBorrower === true) || (isCo(list[0]) && list.find(isPrimary)) || list[0];
  const co = list.find((b) => b !== primary && (isCo(b) || true));
  const p = borrowerParts(primary);
  const c = borrowerParts(co);
  if (!p) return {};
  let name = [p.first, p.last].filter(Boolean).join(' ') || null;
  if (name && c && c.first) {
    if (!c.last || (p.last && c.last.toLowerCase() === p.last.toLowerCase())) {
      name = p.last ? `${p.first} & ${c.first} ${p.last}` : `${p.first} & ${c.first}`;
    } else {
      name = `${name} & ${[c.first, c.last].filter(Boolean).join(' ')}`;
    }
  }
  return {
    name,
    email: p.email || (c && c.email) || null,
    phone: p.phone || (c && c.phone) || null,
    hasCo: !!(c && c.first),
  };
}

function nameWords(n) {
  return String(n || '').toLowerCase().replace(/&/g, ' ').split(/\s+/).filter(Boolean);
}

export function pickFullestName(cands) {
  let best = null;
  for (const c of cands) {
    if (!c) continue;
    if (!best) { best = c; continue; }
    const bw = nameWords(best), cw = nameWords(c);
    if (bw.length === 1 && cw.length > 1) best = c;
    else if (cw.length > bw.length && bw.every((w) => cw.includes(w))) best = c;
  }
  return best;
}

function normalizeStage(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'object' && v.status != null) v = v.status;
  return String(v)
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
}

export function mapZapierPayload(body) {
  if (!body || typeof body !== 'object') body = {};
  // Unwrap common Zapier wrappers
  if (body.data && typeof body.data === 'object' && !body.ariveLoanId && !body.arive_loan_id) {
    body = { ...body.data, ...body };
  }

  const fromBorrowers = pickBorrowerFromList(body);
  const loTeam = pickFromLoanTeam(body, 'lo');
  const loaTeam = pickFromLoanTeam(body, 'loa');
  const procTeam = pickFromLoanTeam(body, 'processor');

  // Borrower name: pick the fullest candidate. Combined co-borrower name from loanBorrowers first,
  // then borrowerName, first+last, loanBorrowers primary. A later candidate replaces the current one
  // when the current is first-name-only and the candidate is multi-word, or the candidate is a strict
  // superset of the current words (e.g. borrowerName 'Tim' + first/last 'Tim Bazworth' -> 'Tim Bazworth').
  const flFirst = asString(firstDefined(body, FIELD_ALIASES.borrower_first));
  const flLast = asString(firstDefined(body, FIELD_ALIASES.borrower_last));
  const nameCandidates = [
    fromBorrowers.hasCo ? fromBorrowers.name : null,
    asString(firstDefined(body, FIELD_ALIASES.borrower_name)),
    [flFirst, flLast].filter(Boolean).join(' ') || null,
    fromBorrowers.name || null,
  ];
  let borrowerName = pickFullestName(nameCandidates);

  // Referral name from first+last pieces if needed
  let referralName = asString(firstDefined(body, FIELD_ALIASES.referral_name));
  if (!referralName) {
    const rf = asString(
      body.referralContactSourceFirstName || body.referral_first || body.referralFirstName
    );
    const rl = asString(
      body.referralContactSourceLastName || body.referral_last || body.referralLastName
    );
    referralName = [rf, rl].filter(Boolean).join(' ') || null;
  }

  // Nested currentLoanStatus
  let stage = normalizeStage(firstDefined(body, FIELD_ALIASES.stage));
  let stageDate = asString(firstDefined(body, FIELD_ALIASES.stage_date));
  if ((!stage || !stageDate) && body.currentLoanStatus && typeof body.currentLoanStatus === 'object') {
    if (!stage) stage = normalizeStage(body.currentLoanStatus.status);
    if (!stageDate) stageDate = asString(body.currentLoanStatus.date);
  }

  // Nested subjectProperty
  const sp = body.subjectProperty && typeof body.subjectProperty === 'object' ? body.subjectProperty : null;
  // Nested keyDates
  const kd = body.keyDates && typeof body.keyDates === 'object' ? body.keyDates : null;

  const loEmail =
    normEmail(firstDefined(body, FIELD_ALIASES.lo_email)) || loTeam.email || null;
  const loaEmail =
    normEmail(firstDefined(body, FIELD_ALIASES.loa_email)) || loaTeam.email || null;
  const processorEmail =
    normEmail(firstDefined(body, FIELD_ALIASES.processor_email)) || procTeam.email || null;

  const ariveLoanId = asString(firstDefined(body, FIELD_ALIASES.arive_loan_id));

  return {
    arive_loan_id: ariveLoanId,
    sys_guid: asString(firstDefined(body, FIELD_ALIASES.sys_guid)),
    borrower_name: borrowerName,
    borrower_email:
      asString(firstDefined(body, FIELD_ALIASES.borrower_email)) ||
      fromBorrowers.email ||
      null,
    borrower_phone:
      asString(firstDefined(body, FIELD_ALIASES.borrower_phone)) ||
      fromBorrowers.phone ||
      null,
    stage,
    stage_date: stageDate,
    loan_purpose: asString(firstDefined(body, FIELD_ALIASES.loan_purpose)),
    mortgage_type: asString(firstDefined(body, FIELD_ALIASES.mortgage_type)),
    base_loan_amount: asNumber(firstDefined(body, FIELD_ALIASES.base_loan_amount)),
    purchase_price: asNumber(firstDefined(body, FIELD_ALIASES.purchase_price)),
    property_address:
      asString(firstDefined(body, FIELD_ALIASES.property_address)) ||
      (sp ? asString(sp.addressLineText) : null),
    property_city:
      asString(firstDefined(body, FIELD_ALIASES.property_city)) ||
      (sp ? asString(sp.city) : null),
    property_state:
      asString(firstDefined(body, FIELD_ALIASES.property_state)) ||
      (sp ? asString(sp.state) : null),
    property_postal:
      asString(firstDefined(body, FIELD_ALIASES.property_postal)) ||
      (sp ? asString(sp.postalCode) : null),
    lo_email: loEmail,
    loa_email: loaEmail,
    processor_email: processorEmail,
    lo_name: asString(firstDefined(body, FIELD_ALIASES.lo_name)) || loTeam.name,
    loa_name: asString(firstDefined(body, FIELD_ALIASES.loa_name)) || loaTeam.name,
    processor_name:
      asString(firstDefined(body, FIELD_ALIASES.processor_name)) || procTeam.name,
    referral_name: referralName,
    referral_email: asString(firstDefined(body, FIELD_ALIASES.referral_email)),
    referral_phone: asString(firstDefined(body, FIELD_ALIASES.referral_phone)),
    referral_company: asString(firstDefined(body, FIELD_ALIASES.referral_company)),
    deep_link_url: asString(firstDefined(body, FIELD_ALIASES.deep_link_url)),
    preapproval_expiry:
      asString(firstDefined(body, FIELD_ALIASES.preapproval_expiry)) ||
      (kd ? asString(kd.preApprovalExpiryDate) : null),
    estimated_funding_date:
      asString(firstDefined(body, FIELD_ALIASES.estimated_funding_date)) ||
      (kd ? asString(kd.estimatedFundingDate) : null),
    // Est. Closing: explicit closing date > Estimated Funding Date > Earliest Closing Date
    est_closing_date:
      normDateOnly(firstDefined(body, FIELD_ALIASES.est_closing_date)) ||
      normDateOnly(firstDefined(body, FIELD_ALIASES.estimated_funding_date)) ||
      (kd ? normDateOnly(kd.estimatedFundingDate) : null) ||
      normDateOnly(firstDefined(body, FIELD_ALIASES.earliest_closing_date)),
    // Arive first payment date (stored separately; manual drawer override still wins)
    arive_first_payment_date:
      normDateOnly(firstDefined(body, FIELD_ALIASES.first_payment_date)) ||
      (kd ? normDateOnly(kd.firstPaymentDate) : null),
    lender: (() => {
      const l = asString(firstDefined(body, FIELD_ALIASES.lender));
      return l ? l.slice(0, 200) : null;
    })(),
    created_at: asString(firstDefined(body, FIELD_ALIASES.created_at)),
    updated_at: asString(firstDefined(body, FIELD_ALIASES.updated_at)),
    event_type: asString(firstDefined(body, FIELD_ALIASES.event_type)),
  };
}

/** Normalize Zapier date strings (YYYY-MM-DD, ISO datetime, MM/DD/YYYY, MM-DD-YYYY) to YYYY-MM-DD. */
export function normDateOnly(v) {
  const t = asString(v);
  if (!t) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/.exec(t);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  const ms = Date.parse(t);
  if (Number.isFinite(ms)) return new Date(ms).toISOString().slice(0, 10);
  return null;
}

async function sha256Hex(text) {
  const dig = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const bytes = new Uint8Array(dig);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}

export function verifyWebhookSecret(request, env) {
  const secret = env.ZAPIER_WEBHOOK_SECRET;
  if (!secret) return false;
  const headerSecret = request.headers.get('X-Webhook-Secret') || '';
  if (headerSecret && headerSecret === secret) return true;
  const auth = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (m && m[1] === secret) return true;
  return false;
}

export function mappingGuideHtml() {
  const rows = Object.entries(FIELD_ALIASES)
    .map(
      ([col, aliases]) =>
        `<tr><td><code>${col}</code></td><td>${aliases
          .map((a) => `<code>${a}</code>`)
          .join(', ')}</td></tr>`
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/>
<title>Zapier Field Mapping — Pipeline</title>
<style>
body{font-family:system-ui,sans-serif;max-width:900px;margin:32px auto;padding:0 16px;color:#0f2430}
h1{color:#08384F} table{border-collapse:collapse;width:100%}
th,td{border:1px solid #d5e0ea;padding:8px 10px;text-align:left;font-size:.9rem}
th{background:#08384F;color:#fff} code{background:#eef3f7;padding:1px 5px;border-radius:4px}
.note{background:#C0E1FC33;border:1px solid #7EB6D9;padding:12px;border-radius:8px;margin:16px 0}
</style></head><body>
<h1>Zapier → Pipeline Field Mapping</h1>
<p>POST JSON to <code>/api/webhooks/zapier</code> with header
<code>X-Webhook-Secret</code> (or <code>Authorization: Bearer …</code>).</p>
<div class="note">
<strong>Team filter:</strong> LO email must be <code>${TEAM.lo.email}</code>,
LOA <code>${TEAM.loa.email}</code>, Processor <code>${TEAM.processor.email}</code>
(case-insensitive). Non-matching loans are stored with <code>team_match=0</code> and hidden from dashboard tabs.
</div>
<p><strong>Required for upsert:</strong> <code>arive_loan_id</code> (any alias below).</p>
<table>
<thead><tr><th>Tracker Column</th><th>Accepted Aliases</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
<p>Also accepts nested Arive shapes: <code>currentLoanStatus.status</code>,
<code>subjectProperty.*</code>, <code>keyDates.*</code>, <code>loanBorrowers[]</code>,
<code>loanTeam[]</code> (by <code>loanRole</code>).</p>
</body></html>`;
}


function pickBirthday(body, keys) {
  if (!body || typeof body !== 'object') return null;
  for (const k of keys) {
    if (body[k] != null && String(body[k]).trim()) {
      const p = parseBirthday(body[k]);
      if (p) return p;
    }
    if (body.data && body.data[k] != null && String(body.data[k]).trim()) {
      const p = parseBirthday(body.data[k]);
      if (p) return p;
    }
  }
  return null;
}

export async function handleZapierWebhook(request, env) {
  if (!verifyWebhookSecret(request, env)) {
    return Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!env.DB) {
    return Response.json({ ok: false, error: 'DB not configured' }, { status: 500 });
  }

  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
    }

    const mapped = mapZapierPayload(body);
    if (!mapped.arive_loan_id) {
      return Response.json(
        { ok: false, error: 'Missing arive_loan_id (or alias)' },
        { status: 400 }
      );
    }

    // Trackers-only Zap (eventType=trackers_updated): never upsert loan fields (payload lacks LO/team data)
    if (String(mapped.event_type || '').toLowerCase().replace(/[^a-z]/g, '') === 'trackersupdated') {
      const src = body && body.data && typeof body.data === 'object' ? { ...body.data, ...body } : body;
      const row = await env.DB.prepare('SELECT id, team_match FROM loans WHERE arive_loan_id = ?').bind(String(mapped.arive_loan_id)).first();
      let applied = 0, keyDates = 0, items = [];
      try { items = parseZapierTrackers(src); } catch (_) { items = []; }
      if (row) {
        try {
          const kd = extractKeyDates(src);
          keyDates = await applyKeyDates(env.DB, row.id, kd);
          const derived = keyDateTrackers(kd).filter((d) => !items.some((t) => t.name === d.name));
          applied = await applyAriveTrackers(env.DB, row.id, derived.concat(items));
        } catch (_) {}
      }
      let pk = null, tr = null, rh = null, pv = null;
      try {
        const raw = JSON.stringify(body); rh = await sha256Hex(raw); pv = raw.length > 400 ? raw.slice(0, 400) + '…' : raw;
        pk = Object.keys(src).sort().join(',').slice(0, 4000);
        const hit = {}; for (const k of Object.keys(src)) if (/track|milestone|appraisal|hoi|titl|wire|payroll|commission|review|cd|lock/i.test(k)) hit[k] = src[k];
        tr = JSON.stringify(hit).slice(0, 4000);
      } catch (_) {}
      await logWebhookEvent(env.DB, { event_type: 'trackers_updated', arive_loan_id: mapped.arive_loan_id, team_match: row ? row.team_match : 0, action: row ? 'trackers' : 'no_loan', raw_hash: rh, payload_preview: pv, payload_keys: pk, tracker_raw: tr });
      return Response.json({ ok: true, loanId: mapped.arive_loan_id, action: row ? 'trackers' : 'no_loan', trackersParsed: items.length, trackers: applied, keyDates });
    }

    const teamMatch = isTeamMatch(mapped.lo_email, mapped.loa_email, mapped.processor_email);
    mapped.team_match = teamMatch ? 1 : 0;

    const result = await upsertLoan(env.DB, { ...mapped, __contactSource: 'arive' });

    // Optional Arive loanTrackers (manual values in the drawer always win)
    let trackersApplied = 0;
    try {
      const tsrc = body && body.data && typeof body.data === 'object' ? { ...body.data, ...body } : body;
      let items = parseZapierTrackers(tsrc);
      try {
        const co = extractCoBorrower(tsrc);
        if (co) {
          let clid = result && result.id;
          if (!clid) { const row = await env.DB.prepare('SELECT id FROM loans WHERE arive_loan_id = ?').bind(String(mapped.arive_loan_id)).first(); clid = row && row.id; }
          if (clid) await applyCoBorrower(env.DB, clid, co);
        }
      } catch (_) { /* never fail the webhook on co-borrower */ }
      try {
        const ba = extractBuyerAgent(tsrc);
        if (ba) {
          let blid = result && result.id;
          if (!blid) { const row = await env.DB.prepare('SELECT id FROM loans WHERE arive_loan_id = ?').bind(String(mapped.arive_loan_id)).first(); blid = row && row.id; }
          if (blid) await applyAriveBuyerAgent(env.DB, blid, ba);
        }
      } catch (_) { /* never fail the webhook on buyer's agent (columns from migration 025) */ }
      try {
        const miles = extractAriveMilestones(tsrc);
        if (miles) {
          let mlid = result && result.id;
          if (!mlid) { const row = await env.DB.prepare('SELECT id FROM loans WHERE arive_loan_id = ?').bind(String(mapped.arive_loan_id)).first(); mlid = row && row.id; }
          if (mlid) await upsertLoanMilestones(env.DB, mlid, miles, 'webhook');
        }
      } catch (_) { /* never fail the webhook on stage dates */ }
      try {
        const occ = extractOccupancy(tsrc);
        if (occ) {
          let olid = result && result.id;
          if (!olid) { const row = await env.DB.prepare('SELECT id FROM loans WHERE arive_loan_id = ?').bind(String(mapped.arive_loan_id)).first(); olid = row && row.id; }
          if (olid) await applyAriveOccupancy(env.DB, olid, occ);
        }
      } catch (_) { /* never fail the webhook on occupancy */ }
      try {
        // Note rate / estimated FICO (Zap keys noteRate / estimatedFICO; not sent by the Zaps as of 10-23-2026)
        const terms = extractAriveTerms(tsrc);
        if (terms.rate != null || terms.fico != null) {
          let tlid = result && result.id;
          if (!tlid) { const row = await env.DB.prepare('SELECT id FROM loans WHERE arive_loan_id = ?').bind(String(mapped.arive_loan_id)).first(); tlid = row && row.id; }
          if (tlid) await applyAriveTerms(env.DB, tlid, terms);
        }
      } catch (_) { /* never fail the webhook on loan terms */ }
      const kd = extractKeyDates(tsrc);
      if (Object.keys(kd).length) {
        let klid = result && result.id;
        if (!klid) {
          const row = await env.DB.prepare('SELECT id FROM loans WHERE arive_loan_id = ?').bind(String(mapped.arive_loan_id)).first();
          klid = row && row.id;
        }
        if (klid) await applyKeyDates(env.DB, klid, kd);
        items = keyDateTrackers(kd).filter((d) => !items.some((t) => t.name === d.name)).concat(items);
      }
      let lid = result && result.id;
      if (items.length && !lid) {
        const row = await env.DB.prepare('SELECT id FROM loans WHERE arive_loan_id = ?').bind(String(mapped.arive_loan_id)).first();
        lid = row && row.id;
      }
      if (items.length && lid) trackersApplied = await applyAriveTrackers(env.DB, lid, items);
    } catch (_) { /* never fail the webhook on trackers */ }

    // Optional Arive first payment date -> loans.first_payment_arive (+ move First Payment Email to-do)
    let firstPayment = null;
    if (mapped.arive_first_payment_date) {
      try {
        let lid = result && result.id;
        if (!lid) {
          const row = await env.DB.prepare('SELECT id FROM loans WHERE arive_loan_id = ?').bind(String(mapped.arive_loan_id)).first();
          lid = row && row.id;
        }
        if (lid) firstPayment = await applyAriveFirstPayment(env, lid, mapped.arive_first_payment_date);
      } catch (_) { /* never fail the webhook on first payment */ }
    }

    // Optional borrower / co-borrower birthdays from Zap (borrowerBirthDate / coBorrowerBirthDate)
    let birthdays = null;
    try {
      let lid = result && result.id;
      if (!lid) {
        const row = await env.DB.prepare('SELECT id FROM loans WHERE arive_loan_id = ?').bind(String(mapped.arive_loan_id)).first();
        lid = row && row.id;
      }
      if (lid) {
        const bday = pickBirthday(body, ['borrowerBirthDate', 'borrower_birth_date', 'birthDate', 'loanBorrowers__birthDate']);
        const cday = pickBirthday(body, ['coBorrowerBirthDate', 'co_borrower_birth_date', 'coBorrowerBirthDate']);
        // Also from loanBorrowers[0]/[1]
        let lb0 = null, lb1 = null;
        try {
          const lbs = body.loanBorrowers || (body.data && body.data.loanBorrowers);
          if (Array.isArray(lbs)) { lb0 = lbs[0]; lb1 = lbs[1]; }
        } catch (_) {}
        const fromLb0 = lb0 && parseBirthday(lb0.birthDate);
        const fromLb1 = lb1 && parseBirthday(lb1.birthDate);
        birthdays = {};
        if (bday || fromLb0) birthdays.borrower = await setLoanBirthday(env.DB, lid, 'borrower', bday || fromLb0, 'arive');
        if (cday || fromLb1) birthdays.co_borrower = await setLoanBirthday(env.DB, lid, 'co_borrower', cday || fromLb1, 'arive');
      }
    } catch (_) { birthdays = null; }

    let rawHash = null;
    let preview = null;
    try {
      const raw = JSON.stringify(body);
      rawHash = await sha256Hex(raw);
      preview = raw.length > 400 ? raw.slice(0, 400) + '…' : raw;
    } catch (_) {}
    // Diagnostics: every top-level key name (values not stored) + any tracker/milestone-like fields
    let payloadKeys = null;
    let trackerRaw = null;
    try {
      const src = body && body.data && typeof body.data === 'object' ? { ...body.data, ...body } : body || {};
      payloadKeys = Object.keys(src).sort().join(',').slice(0, 4000);
      const hit = {};
      for (const k of Object.keys(src)) {
        if (/track|milestone|appraisal|\bhoi\b|hazard|insurance|titl|funding_?wire|wire|payroll|commission|review|condition|cd|lock/i.test(k)) hit[k] = src[k];
      }
      if (Object.keys(hit).length) trackerRaw = JSON.stringify(hit).slice(0, 4000);
    } catch (_) {}

    await logWebhookEvent(env.DB, {
      event_type: mapped.event_type,
      arive_loan_id: mapped.arive_loan_id,
      team_match: teamMatch,
      action: result.action,
      raw_hash: rawHash,
      payload_preview: preview,
      payload_keys: payloadKeys,
      tracker_raw: trackerRaw,
    });

    return Response.json({
      ok: true,
      loanId: mapped.arive_loan_id,
      teamMatch,
      action: result.action,
      trackers: trackersApplied,
      firstPaymentDate: mapped.arive_first_payment_date || null,
      firstPaymentChanged: !!(firstPayment && firstPayment.changed),
      birthdays,
    });
  } catch (err) {
    const message = err && err.message ? String(err.message) : String(err);
    const cause = err && err.cause ? String(err.cause.message || err.cause) : '';
    return Response.json(
      { ok: false, error: 'Webhook handler failed', message, cause },
      { status: 500 }
    );
  }
}
