/**
 * Send As + email signatures + post-generation cleanup.
 * - Who may write as whom (enforced server-side on every sender-dependent route):
 *     the assistant -> assistant (default) or loan officer; the loan officer -> LO only; the processor -> processor only;
 *     anyone else -> only themselves.
 * - Closing per sender: LO closing is configurable (default "Cheers,"), everyone else "Thank you!". No typed name after it, ever.
 * - Signatures: D1 table email_signatures (sender_email PK, html, text, updated_at, updated_by). A plain generated default
 *   (name, title, company, email) is used until a row exists; users can paste their own in "Edit Signature".
 * CPU: string work only; one small D1 read per call that needs a signature.
 */

import { TEAM } from './team.js';

function mk(p, key) {
  return { key, email: p.email, name: p.name, first: p.first, closing: p.closing, title: p.title };
}

/** Team senders, keyed by role: officer (LO), assistant (LOA), processor. Built lazily from the configured team. */
export const SENDERS = {
  get officer() { return mk(TEAM.lo, 'officer'); },
  get assistant() { return mk(TEAM.loa, 'assistant'); },
  get processor() { return mk(TEAM.processor, 'processor'); },
};
function byEmail(e) {
  return [SENDERS.officer, SENDERS.assistant, SENDERS.processor].find((s) => s.email === e) || null;
}

/** Senders the signed-in user may write as (first = default). */
export function sendersFor(user) {
  const e = String((user && user.email) || '').trim().toLowerCase();
  if (!e) return [];
  if (e === SENDERS.assistant.email) return [SENDERS.assistant, SENDERS.officer];
  const known = byEmail(e);
  if (known) return [known];
  const name = String((user && user.name) || e).trim();
  return [{ key: 'self', email: e, name, first: name.split(/\s+/)[0] || name, closing: 'Thank you!', title: '' }];
}

/** Resolve a requested sender ('officer' | 'assistant' | 'processor' | email). Missing = default. Not allowed = null. */
export function resolveSender(user, requested) {
  const list = sendersFor(user);
  if (!list.length) return null;
  const r = String(requested == null ? '' : requested).trim().toLowerCase();
  if (!r) return list[0];
  return list.find((s) => s.key === r || s.email === r) || null;
}

/* ---------------- Signatures ---------------- */
const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Generic default signature for a team member: plain name / title / company / email. */
function defaultFor(email) {
  const s = byEmail(String(email || '').toLowerCase());
  if (!s) return null;
  const F = 'font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#000000;line-height:1.35;';
  const lines = [s.name, [s.title, TEAM.company].filter(Boolean).join(' | '), s.email];
  const html = `<div style="${F}">` + lines.filter(Boolean).map((l, i) => (i === 0 ? `<b>${esc(l)}</b>` : esc(l))).join('<br>') + '</div>';
  return { html, text: lines.filter(Boolean).join('\n') };
}
export function defaultSignature(email) {
  const d = defaultFor(email);
  return d ? { html: d.html, text: d.text, source: 'default' } : { html: '', text: '', source: 'none' };
}

/** Small allowlist-ish sanitizer: drops scripts/styles/iframes/forms, on* handlers and javascript:/data: URLs. */
export function sanitizeSignatureHtml(html) {
  let s = String(html || '').slice(0, 60000);
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<\s*(script|style|iframe|object|embed|form|textarea|select|button|svg|math|link|meta|base)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  s = s.replace(/<\s*\/?\s*(script|style|iframe|object|embed|form|input|textarea|select|button|svg|math|link|meta|base|html|head|body)\b[^>]*>/gi, '');
  s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/\s(href|src|background|action|formaction|xlink:href)\s*=\s*("|')\s*(javascript|vbscript|data):[^"']*\2/gi, '');
  s = s.replace(/\s(href|src|background)\s*=\s*(javascript|vbscript|data):[^\s>]*/gi, '');
  s = s.replace(/expression\s*\(/gi, '(');
  return s.trim();
}

export async function getSignatures(db, emails) {
  const list = [...new Set((emails || []).map((e) => String(e || '').toLowerCase()).filter(Boolean))];
  const out = {};
  for (const e of list) out[e] = defaultSignature(e);
  if (!db || !list.length) return out;
  try {
    const rows = await db.prepare(`SELECT sender_email, html, text, updated_at, updated_by FROM email_signatures WHERE sender_email IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(list)).all();
    for (const r of (rows && rows.results) || []) out[r.sender_email] = { html: r.html || '', text: r.text || '', source: 'saved', updated_at: r.updated_at, updated_by: r.updated_by };
  } catch (_) { /* table missing: defaults */ }
  return out;
}

export async function saveSignature(db, senderEmail, { html, text, reset }, by) {
  const e = String(senderEmail || '').toLowerCase();
  if (reset) {
    await db.prepare('DELETE FROM email_signatures WHERE sender_email = ?').bind(e).run();
    return { ok: true, signature: defaultSignature(e) };
  }
  const h = sanitizeSignatureHtml(html);
  const t = String(text || '').replace(/\r\n?/g, '\n').trim().slice(0, 2000);
  await db.prepare(
    `INSERT INTO email_signatures (sender_email, html, text, updated_at, updated_by) VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ','now'), ?)
     ON CONFLICT(sender_email) DO UPDATE SET html = excluded.html, text = excluded.text, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
  ).bind(e, h, t, by ? String(by).toLowerCase() : null).run();
  return { ok: true, signature: { html: h, text: t, source: 'saved' } };
}

/* ---------------- Post-generation cleanup ---------------- */
const CLOSING_LINE = /^\s*(cheers|thank you|thank you so much|thanks|thanks so much|thanks again|many thanks|best|best regards|warm regards|warmly|kind regards|regards|sincerely|all the best|talk soon|take care|respectfully|cordially)\s*[,.!]*\s*$/i;
/** A line that is only a team member's name (first or full). Built from the configured team. */
function isNameLine(line) {
  const t = String(line || '').trim().replace(/[,.!]$/, '').toLowerCase();
  if (!t) return false;
  return [TEAM.lo, TEAM.loa, TEAM.processor].some((p) => t === p.first.toLowerCase() || t === p.name.toLowerCase());
}
// Whole stock sentences that get replaced or dropped.
const SENTENCE_RULES = [
  [/^i hope (this|my) (e-?mail|message|note) finds you well[.!]?$/i, 'Hope you’re doing well!'],
  [/^i wanted to take a moment to introduce myself[.!]?$/i, ''],
  [/^we are (delighted|thrilled|happy) to assist you[^.!?]*[.!]?$/i, ''],
  [/^should you have any (questions|concerns)[^.!?]*(hesitate|contact|reach)[^.!?]*[.!]?$/i, 'Let me know if you have any questions!'],
  [/^(please )?(do not|don't|don’t) hesitate to (contact|reach out to) (me|us)[^.!?]*[.!]?$/i, 'Let me know if you have any questions!'],
  [/^congratulations on your new adventure[.!]?$/i, 'Congratulations!'],
];
const PHRASE_RULES = [
  [/\bI hope (this|my) (e-?mail|message|note) finds you well\b/gi, 'Hope you’re doing well'],
  [/\bat your earliest convenience\b/gi, 'when you get a chance'],
  [/\bplease be advised(,| that)?\s*/gi, ''],
  [/\brest assured(,| that)?\s*/gi, ''],
  [/\bI would like to kindly request\b/gi, 'Could you please send'],
  [/\bkindly\s+/gi, ''],
  [/\byour homeownership journey\b/gi, 'your home purchase'],
  [/\bhomeownership journey\b/gi, 'home purchase'],
  [/\bas part of our commitment to providing exceptional service,?\s*/gi, ''],
  [/\bcongratulations on your new adventure\b/gi, 'Congratulations'],
  [/\bplease (do not|don't|don’t) hesitate to (contact|reach out to) (me|us)\b/gi, 'feel free to reach out'],
];
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F900}-\u{1F9FF}\u{FE0F}\u{200D}]/gu;

function fixCase(s) { return s.replace(/(^|[.!?]\s+)([a-z])/g, (m0, a, b) => a + b.toUpperCase()); }

/** Clean one sentence/paragraph of model text (never applied to her verbatim template sentences). */
export function cleanText(s) {
  let t = String(s || '');
  t = t.replace(EMOJI, '');
  // em/en dashes and spaced hyphens used as dashes -> comma; digit ranges -> hyphen
  t = t.replace(/(\d)[–—](\d)/g, '$1-$2');
  t = t.replace(/\s*—\s*/g, ', ').replace(/\s+–\s+/g, ', ').replace(/\s+-\s+(?=\S)/g, ', ');
  t = t.replace(/,\s*,/g, ',').replace(/,\s*([.!?])/g, '$1');
  for (const [re, rep] of PHRASE_RULES) t = t.replace(re, rep);
  t = t.replace(/\*\*/g, '').replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1');
  return fixCase(t.trim());
}

function splitSentences(p) { return String(p).match(/[^.!?]+(?:[.!?]+["”’)]*|$)/g) || [p]; }

/**
 * Model body -> clean body: no greeting, no closing, no trailing typed name, no em dashes / banned phrases / emojis.
 * `keep` = verbatim template sentences that must not be touched (personalize). Bullet lines ("- ") are kept.
 */
export function cleanupBody(body, opts = {}) {
  const keep = opts.keep || null;
  const names = (opts.names || []).map((n) => String(n || '').trim().toLowerCase()).filter(Boolean);
  let lines = String(body || '').replace(/\r\n?/g, '\n').split('\n');
  // trailing closings / names / blank lines
  let changed = true;
  while (changed && lines.length) {
    changed = false;
    const last = lines[lines.length - 1];
    if (!last.trim() || CLOSING_LINE.test(last) || isNameLine(last) || names.includes(last.trim().replace(/[,.!]$/, '').toLowerCase())) { lines.pop(); changed = true; }
  }
  // a closing line followed only by names anywhere near the end (e.g. "Cheers,\nFirst Last\nCompany")
  for (let i = Math.max(0, lines.length - 4); i < lines.length; i++) {
    if (CLOSING_LINE.test(lines[i])) { lines = lines.slice(0, i); break; }
  }
  const paras = lines.join('\n').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const out = [];
  for (const p of paras) {
    if (keep && keep.has(p)) { out.push(p); continue; }
    const pl = p.split('\n');
    const cleanedLines = pl.map((ln) => {
      const bullet = /^\s*[-•*]\s+/.test(ln);
      const raw = ln.replace(/^\s*[-•*]\s+/, '');
      const sents = splitSentences(raw).map((x) => x.trim()).filter(Boolean).map((x) => {
        if (keep && keep.has(x)) return x;
        for (const [re, rep] of SENTENCE_RULES) if (re.test(x)) return rep;
        return cleanText(x);
      }).filter(Boolean);
      const joined = sents.join(' ').trim();
      return joined ? (bullet ? '- ' + joined : joined) : '';
    }).filter(Boolean);
    if (cleanedLines.length) out.push(cleanedLines.join('\n'));
  }
  return out.join('\n\n');
}

/** Same team line wording rule the UI uses for templates (names the other two teammates). */
export function teamNamesFor(senderKey) {
  if (senderKey === 'officer') return [TEAM.loa.first, TEAM.processor.first];
  if (senderKey === 'processor') return [TEAM.lo.first, TEAM.loa.first];
  return [TEAM.lo.first, TEAM.processor.first]; // assistant (and anyone else)
}
function reEsc(x) { return String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
export function senderizeTemplateText(text, senderKey) {
  let t = String(text || '');
  if (senderKey !== 'officer') {
    const [a, b] = teamNamesFor(senderKey);
    const la = reEsc(TEAM.loa.first), pr = reEsc(TEAM.processor.first);
    t = t.replace(new RegExp(`\\b${la}, ${pr}, and I\\b`, 'g'), `${a}, ${b}, and I`).replace(new RegExp(`\\b${la} and ${pr}\\b`, 'g'), `${a} and ${b}`);
  }
  return t;
}
