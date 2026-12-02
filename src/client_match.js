/**
 * CRM client matching + duplicate scoring (pure functions, no I/O). Shared by the Worker (clients.js)
 * and the one-time backfill script (scripts/crm_backfill.mjs). Keep it cheap: string work only.
 */

const NICK_GROUPS = [
  ['robert', 'rob', 'bob', 'bobby', 'robbie', 'bert'], ['william', 'will', 'bill', 'billy', 'liam', 'willy'],
  ['richard', 'rich', 'rick', 'ricky', 'dick'], ['james', 'jim', 'jimmy', 'jamie'], ['john', 'jon', 'johnny', 'jack', 'johnathon', 'jonathan', 'johnathan'],
  ['joseph', 'joe', 'joey'], ['michael', 'mike', 'mikey', 'mick'], ['thomas', 'tom', 'tommy'], ['christopher', 'chris', 'kit'],
  ['christina', 'christine', 'chris', 'tina', 'kristina', 'kristin'], ['daniel', 'dan', 'danny'], ['danielle', 'dani'],
  ['matthew', 'matt'], ['anthony', 'tony'], ['andrew', 'andy', 'drew'], ['steven', 'stephen', 'steve'], ['edward', 'ed', 'eddie', 'ted', 'ned'],
  ['benjamin', 'ben', 'benny'], ['samuel', 'sam', 'sammy'], ['samantha', 'sam', 'sammy'], ['alexander', 'alex', 'xander'], ['alexandra', 'alex', 'lexi', 'alexa'],
  ['nicholas', 'nick', 'nicky'], ['nicole', 'nikki', 'nicki'], ['jennifer', 'jen', 'jenny', 'jenn'], ['elizabeth', 'liz', 'beth', 'betsy', 'lizzie', 'eliza', 'libby'],
  ['katherine', 'catherine', 'kathryn', 'kate', 'katie', 'kathy', 'cathy', 'kat'], ['margaret', 'maggie', 'meg', 'peggy'], ['patricia', 'pat', 'patty', 'trish'],
  ['patrick', 'pat', 'paddy'], ['rebecca', 'becky', 'becca'], ['deborah', 'debra', 'deb', 'debbie'], ['susan', 'sue', 'susie'], ['jessica', 'jess', 'jessie'],
  ['timothy', 'tim', 'timmy'], ['gregory', 'greg'], ['jeffrey', 'jeff', 'geoffrey'], ['kenneth', 'ken', 'kenny'], ['ronald', 'ron', 'ronnie'], ['donald', 'don', 'donnie'],
  ['douglas', 'doug'], ['zachary', 'zach', 'zack'], ['joshua', 'josh'], ['jacob', 'jake'], ['nathaniel', 'nathan', 'nate'], ['abigail', 'abby', 'abbie'],
  ['amanda', 'mandy'], ['victoria', 'vicky', 'tori'], ['kimberly', 'kim'], ['pamela', 'pam'], ['cynthia', 'cindy'], ['theodore', 'ted', 'teddy', 'theo'],
  ['frederick', 'fred', 'freddie'], ['charles', 'charlie', 'chuck'], ['lawrence', 'larry'], ['raymond', 'ray'], ['gerald', 'jerry'], ['peter', 'pete'],
  ['philip', 'phillip', 'phil'], ['bradley', 'brad'], ['jonathon', 'jon', 'john'], ['madeline', 'madeleine', 'maddie'], ['allison', 'alison', 'allie', 'ali'],
];
const NICK = new Map();
NICK_GROUPS.forEach((g, i) => g.forEach((n) => { if (!NICK.has(n)) NICK.set(n, new Set()); NICK.get(n).add(i); }));

export function normEmail(e) {
  const s = String(e || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : '';
}
export function normPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  const t = d.length === 11 && d[0] === '1' ? d.slice(1) : d;
  return t.length === 10 ? t : '';
}
export function normName(s) {
  return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9&\s'-]/g, ' ').replace(/['’]/g, '').replace(/-/g, ' ')
    .replace(/\b(jr|sr|ii|iii|iv)\b/g, ' ').replace(/\s+/g, ' ').trim();
}
const ADDR_ABBR = { street: 'st', avenue: 'ave', av: 'ave', drive: 'dr', road: 'rd', lane: 'ln', court: 'ct', circle: 'cir', boulevard: 'blvd', place: 'pl', parkway: 'pkwy', terrace: 'ter', trail: 'trl', highway: 'hwy', north: 'n', south: 's', east: 'e', west: 'w', northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw', apartment: 'apt', suite: 'ste', unit: 'unit' };
export function normAddr(a) {
  const s = String(a || '').toLowerCase().replace(/[.,#]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/^\d+\s+\S+/.test(s)) return '';
  return s.split(' ').map((w) => ADDR_ABBR[w] || w).join(' ');
}

/** Split a borrower string / co-borrower fields into people. */
export function loanPeople(L) {
  const raw = String(L.borrower_name || '').trim();
  const coF = String(L.co_borrower_first_name || '').trim(), coL = String(L.co_borrower_last_name || '').trim();
  const out = [];
  const parts = raw.split(/\s*(?:&|\+|\band\b)\s*/i).map((x) => x.trim()).filter(Boolean);
  const nm = (s) => { const w = s.split(/\s+/); return { first: w[0] || '', last: w.length > 1 ? w.slice(1).join(' ') : '' }; };
  let b = parts.length ? nm(parts[0]) : { first: '', last: '' };
  let second = parts.length > 1 ? nm(parts[parts.length - 1]) : null;
  if (second && !b.last && second.last) b.last = second.last; // "Steven & Jessica Dummel"
  if (b.first || b.last) out.push({ role: 'borrower', first: b.first, last: b.last, email: L.borrower_email || '', phone: L.borrower_phone || '', birthday: L.borrower_birthday || null });
  let co = null;
  if (coF || coL) co = { first: coF, last: coL || (second && second.last) || b.last };
  else if (second) co = { first: second.first, last: second.last || b.last };
  if (co && (co.first || co.last)) out.push({ role: 'co_borrower', first: co.first, last: co.last, email: L.co_borrower_email || '', phone: L.co_borrower_phone || '', birthday: L.co_borrower_birthday || null });
  const addr = normAddr(L.property_address);
  const ref = normName(L.referral_name);
  const st = String(L.property_state || '').trim().toLowerCase();
  out.forEach((p) => {
    p.full = [p.first, p.last].filter(Boolean).join(' ');
    p.name_norm = normName(p.full);
    p.first_norm = normName(p.first).split(' ')[0] || '';
    p.last_norm = normName(p.last);
    p.email_norm = normEmail(p.email);
    p.phone_norm = normPhone(p.phone);
    p.addr = addr; p.ref = ref && ref !== 'past client' ? ref : ''; p.state = st;
    const other = out.find((o) => o !== p);
    p.coname = other ? normName([other.first, other.last].filter(Boolean).join(' ')) : '';
  });
  // a borrower/co-borrower pair that shares an email or phone: keep it on the borrower only
  if (out.length === 2) {
    if (out[1].email_norm && out[1].email_norm === out[0].email_norm) out[1].shared_email = true;
    if (out[1].phone_norm && out[1].phone_norm === out[0].phone_norm) out[1].shared_phone = true;
  }
  return out;
}

/** Keys stored in client_keys for matching / duplicate blocking. */
export function personKeys(p) {
  const k = [];
  if (p.email_norm && !p.shared_email) k.push(['email', p.email_norm]);
  if (p.phone_norm && !p.shared_phone) k.push(['phone', p.phone_norm]);
  if (p.name_norm) k.push(['name', p.name_norm]);
  if (p.last_norm) k.push(['last', p.last_norm]);
  if (p.first_norm && p.last_norm) k.push(['toks', [p.first_norm, p.last_norm.split(' ').pop()].sort().join(' ')]);
  if (p.addr) k.push(['addr', p.addr]);
  if (p.coname) k.push(['coname', p.coname]);
  if (p.ref) k.push(['ref', p.ref]);
  if (p.state) k.push(['state', p.state]);
  return k;
}

function lev1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}
export function nicknameMatch(a, b) {
  if (!a || !b || a === b) return false;
  const A = NICK.get(a), B = NICK.get(b);
  if (A && B) for (const g of A) if (B.has(g)) return true;
  return false;
}
/** First names that can be the same person: equal, nickname, initial, prefix (Chris / Christopher), or one typo. */
export function firstCompatible(a, b) {
  if (!a || !b) return true;
  if (a === b || nicknameMatch(a, b)) return true;
  if ((a.length === 1 && b[0] === a) || (b.length === 1 && a[0] === b)) return true;
  if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) return true;
  return a.length >= 4 && b.length >= 4 && lev1(a, b);
}
function lastCompatible(a, b) {
  if (!a || !b) return true;
  if (a === b) return true;
  const ta = a.split(' '), tb = b.split(' ');
  return ta.some((x) => tb.includes(x)); // "hughes mockenbach" vs "mockenbach"
}

/**
 * Pick the existing client a new person belongs to, in order: email, phone, exact name + another signal.
 * candidates: [{ id, first_norm, last_norm, name_norm, keys: Set('kind:value') }]. Never returns a client in excludeIds.
 */
export function decideMatch(p, candidates, excludeIds = new Set()) {
  const ok = (c) => !excludeIds.has(c.id) && firstCompatible(p.first_norm, c.first_norm) && lastCompatible(p.last_norm, c.last_norm);
  const has = (c, k, v) => v && c.keys.has(k + ':' + v);
  if (p.email_norm && !p.shared_email) { const c = candidates.find((c) => has(c, 'email', p.email_norm) && ok(c)); if (c) return { id: c.id, how: 'email' }; }
  if (p.phone_norm && !p.shared_phone) { const c = candidates.find((c) => has(c, 'phone', p.phone_norm) && ok(c)); if (c) return { id: c.id, how: 'phone' }; }
  if (p.name_norm && p.first_norm && p.last_norm) {
    const c = candidates.find((c) => !excludeIds.has(c.id) && c.name_norm === p.name_norm &&
      (has(c, 'addr', p.addr) || has(c, 'coname', p.coname) || has(c, 'ref', p.ref) || has(c, 'state', p.state)) &&
      !conflict(p, c));
    if (c) return { id: c.id, how: 'name+' + (has(c, 'addr', p.addr) ? 'address' : has(c, 'coname', p.coname) ? 'co-borrower' : has(c, 'ref', p.ref) ? 'referral' : 'state') };
  }
  return null;
}
function conflict(p, c) {
  // both have an email and a phone and neither matches: treat as different people
  const ce = [...c.keys].some((k) => k.startsWith('email:')), cp = [...c.keys].some((k) => k.startsWith('phone:'));
  return !!(p.email_norm && ce && !c.keys.has('email:' + p.email_norm) && p.phone_norm && cp && !c.keys.has('phone:' + p.phone_norm));
}

/** Duplicate score for two client records. a/b: { id, first_norm, last_norm, name_norm, keys:Set, loanIds:Set }. */
export function scorePair(a, b) {
  if (a.loanIds && b.loanIds) for (const x of a.loanIds) if (b.loanIds.has(x)) return { score: 0, reasons: [] }; // two people on the same loan
  const reasons = [];
  let s = 0;
  const shared = (kind) => { for (const k of a.keys) if (k.startsWith(kind + ':') && b.keys.has(k)) return k.slice(kind.length + 1); return ''; };
  const firstOk = firstCompatible(a.first_norm, b.first_norm), lastOk = lastCompatible(a.last_norm, b.last_norm);
  const em = shared('email'), ph = shared('phone'), ad = shared('addr'), co = shared('coname');
  if (a.name_norm && a.name_norm === b.name_norm) { s += 50; reasons.push('Same Name'); }
  else if (a.first_norm && b.first_norm && a.first_norm === b.last_norm.split(' ').pop() && b.first_norm === a.last_norm.split(' ').pop()) { s += 35; reasons.push('First And Last Name Swapped'); }
  else if (lastOk && a.last_norm && b.last_norm && nicknameMatch(a.first_norm, b.first_norm)) { s += 35; reasons.push('Nickname (' + cap(a.first_norm) + ' / ' + cap(b.first_norm) + ')'); }
  else if (lastOk && a.last_norm && b.last_norm && firstOk && a.first_norm && b.first_norm) { s += 25; reasons.push('Similar Name'); }
  if (em) { s += firstOk && lastOk ? 45 : 15; reasons.push('Same Email' + (firstOk ? '' : ' (Different First Names)')); }
  if (ph) { s += firstOk && lastOk ? 40 : 10; reasons.push('Same Phone' + (firstOk ? '' : ' (Different First Names)')); }
  if (ad) { s += firstOk && lastOk ? 25 : 5; reasons.push('Same Property Address'); }
  if (co && lastOk) { s += 20; reasons.push('Same Co-Borrower (' + co.split(' ').map(cap).join(' ') + ')'); }
  return { score: Math.min(100, s), reasons };
}
export const DUPE_MIN_SCORE = 50;
function cap(w) { return w ? w[0].toUpperCase() + w.slice(1) : w; }
export function titleName(s) { return String(s || '').trim().split(/\s+/).map((w) => (w === w.toLowerCase() || w === w.toUpperCase()) ? w.split('-').map((x) => x ? x[0].toUpperCase() + x.slice(1).toLowerCase() : x).join('-') : w).join(' '); }
