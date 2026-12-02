/**
 * Team + company configuration.
 *
 * Nothing about a specific company or person is hard-coded. Everything here comes from Worker
 * vars / secrets (see wrangler.example.jsonc and .dev.vars.example). The defaults are fictional
 * placeholders so a fresh checkout runs; set real values before you deploy.
 *
 * The "team" is one loan officer (LO), one loan officer assistant (LOA) and one processor.
 * A loan belongs to the team when its Arive LO / LOA / Processor emails match these three.
 */

const DEFAULTS = {
  COMPANY_NAME: 'Example Mortgage Co.',
  TEAM_NAME: 'Sample Team',
  APP_TITLE: 'Sample Team Pipeline',
  PUBLIC_ORIGIN: 'https://pipeline.example.com',
  INTERNAL_EMAIL_DOMAIN: 'example.com',
  LO_EMAIL: 'lo@example.com',
  LO_NAME: 'Alex Morgan',
  LO_TITLE: 'Loan Officer',
  LOA_EMAIL: 'loa@example.com',
  LOA_NAME: 'Sam Rivera',
  LOA_TITLE: 'Loan Officer Assistant',
  PROCESSOR_EMAIL: 'processor@example.com',
  PROCESSOR_NAME: 'Pat Kim',
  PROCESSOR_TITLE: 'Loan Processor',
  ARIVE_SUBDOMAIN: 'your-company',
  APPLY_URL: 'https://apply.example.com',
  BOOKING_URL: 'https://calendar.example.com/book',
  GOOGLE_REVIEW_URL: 'https://reviews.example.com/google',
  ZILLOW_REVIEW_URL: 'https://reviews.example.com/zillow',
  FACEBOOK_REVIEW_URL: 'https://reviews.example.com/facebook',
  // Name as it appears in the (optional) funding-vouchers database loan_officer column.
  LO_VOUCHER_NAME: '',
  SENDERS_CLOSING_LO: 'Cheers,',
};

function first(name) {
  return String(name || '').trim().split(/\s+/)[0] || '';
}
function last(name) {
  const p = String(name || '').trim().split(/\s+/);
  return p.length > 1 ? p[p.length - 1] : '';
}

function person(key, email, name, title, closing) {
  return { key, email: String(email).trim().toLowerCase(), name, first: first(name), last: last(name), title, closing };
}

export const TEAM = {};

function build(vars) {
  const v = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) {
    const x = vars && vars[k];
    if (x != null && String(x).trim() !== '') v[k] = String(x).trim();
  }
  const lo = person('lo', v.LO_EMAIL, v.LO_NAME, v.LO_TITLE, v.SENDERS_CLOSING_LO);
  lo.voucherName = v.LO_VOUCHER_NAME || v.LO_NAME;
  const loa = person('loa', v.LOA_EMAIL, v.LOA_NAME, v.LOA_TITLE, 'Thank you!');
  const processor = person('processor', v.PROCESSOR_EMAIL, v.PROCESSOR_NAME, v.PROCESSOR_TITLE, 'Thank you!');
  const domain = v.INTERNAL_EMAIL_DOMAIN.replace(/^@/, '').toLowerCase();
  Object.assign(TEAM, {
    company: v.COMPANY_NAME,
    teamName: v.TEAM_NAME,
    appTitle: v.APP_TITLE,
    origin: v.PUBLIC_ORIGIN.replace(/\/+$/, ''),
    internalDomain: domain,
    arive: v.ARIVE_SUBDOMAIN,
    applyUrl: v.APPLY_URL,
    bookingUrl: v.BOOKING_URL,
    reviewUrls: { google: v.GOOGLE_REVIEW_URL, zillow: v.ZILLOW_REVIEW_URL, facebook: v.FACEBOOK_REVIEW_URL },
    lo, loa, processor,
  });
  return TEAM;
}
build({});

let _key = '';
/** Call once per request / cron run with the Worker env. Cheap: only rebuilds when a var changed. */
export function configureTeam(env) {
  const vars = {};
  for (const k of Object.keys(DEFAULTS)) vars[k] = env && env[k];
  const key = JSON.stringify(vars);
  if (key !== _key) { _key = key; build(vars); }
  return TEAM;
}

/** SQL string literal (single quotes doubled) for a config value. */
export function sqlStr(v) {
  return "'" + String(v == null ? '' : v).replace(/'/g, "''") + "'";
}

/** True when the text mentions the team loan officer by first name (case-insensitive, whole word). */
export function mentionsLO(text) {
  const f = TEAM.lo.first;
  if (!f) return false;
  return new RegExp('\\b' + reSafe(f) + '\\b', 'i').test(String(text || ''));
}

export function isInternalEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  return !!e && e.endsWith('@' + TEAM.internalDomain);
}

function jsSafe(s) {
  return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/`/g, '\\`').replace(/<\//g, '<\\/');
}
function reSafe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function tokenMap() {
  const t = TEAM;
  return {
    COMPANY: t.company, COMPANY_RE: reSafe(t.company), LO_CLOSING: t.lo.closing, TEAM_NAME: t.teamName, APP_TITLE: t.appTitle, PUBLIC_ORIGIN: t.origin,
    INTERNAL_DOMAIN: t.internalDomain, INTERNAL_DOMAIN_RE: reSafe(t.internalDomain),
    ARIVE_SUBDOMAIN: t.arive, APPLY_URL: t.applyUrl, BOOKING_URL: t.bookingUrl,
    GOOGLE_REVIEW_URL: t.reviewUrls.google, ZILLOW_REVIEW_URL: t.reviewUrls.zillow, FACEBOOK_REVIEW_URL: t.reviewUrls.facebook,
    LO_NAME: t.lo.name, LO_FIRST: t.lo.first, LO_LAST: t.lo.last, LO_EMAIL: t.lo.email, LO_TITLE: t.lo.title,
    LOA_NAME: t.loa.name, LOA_FIRST: t.loa.first, LOA_LAST: t.loa.last, LOA_EMAIL: t.loa.email, LOA_TITLE: t.loa.title,
    PROC_NAME: t.processor.name, PROC_FIRST: t.processor.first, PROC_LAST: t.processor.last, PROC_EMAIL: t.processor.email, PROC_TITLE: t.processor.title,
  };
}

/**
 * Replace {{TOKENS}} (COMPANY, TEAM_NAME, LO_FIRST, LOA_EMAIL, PROC_NAME, ...) with the configured values.
 * Values are backslash-escaped for quotes so the result is safe inside JS string literals.
 */
export function fillTeam(text) {
  const map = tokenMap();
  return String(text == null ? '' : text).replace(/\{\{([A-Z_]+)\}\}/g, (m0, k) => (k in map ? jsSafe(map[k]) : m0));
}

/** Same as fillTeam but without JS escaping (plain text for emails, notes, API fields). */
export function fillTeamText(text) {
  const map = tokenMap();
  return String(text == null ? '' : text).replace(/\{\{([A-Z_]+)\}\}/g, (m0, k) => (k in map ? String(map[k]) : m0));
}
