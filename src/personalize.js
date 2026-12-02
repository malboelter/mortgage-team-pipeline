/**
 * Personal Client Notes + AI-personalized post-close emails (Workers AI, env.AI).
 * - loans.personal_notes is manual-only (drawer). The Zapier webhook never writes it.
 * - personalizeEmailText() never sends anything; it returns text for the preview pane.
 * CPU: only small string work; the AI call is network wait.
 */

import { TEAM, mentionsLO } from './team.js';
import { SENDERS, cleanupBody } from './senders.js';
import { BANNED_PHRASES } from './voice.js';

export const PERSONALIZE_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const PERSONALIZE_FALLBACK_MODEL = '@cf/meta/llama-3.1-8b-instruct-fp8-fast';
export const PERSONAL_NOTES_MAX = 4000;

// Post-close emails that may be personalized.
export const PERSONALIZE_TEMPLATE_KEYS = [
  'day_after_purchase', 'day_after_refinance',
  'six_month_purchase', 'six_month_refinance', 'six_month_construction',
  'anniversary_purchase', 'anniversary_refinance', 'anniversary',
  'anniversary_y2_purchase', 'anniversary_y2_refinance',
  'anniversary_y3_purchase', 'anniversary_y3_refinance',
  'anniversary_y4_purchase', 'anniversary_y4_refinance',
  'anniversary_y5a_purchase', 'anniversary_y5a_refinance',
  'anniversary_y5b_purchase', 'anniversary_y5b_refinance',
  'anniversary_y5c_purchase', 'anniversary_y5c_refinance',
  'birthday',
];

export const REVIEW_LITERAL = '[CLICK HERE TO LEAVE A GOOGLE REVIEW]';
const TOK_REVIEW = '{{REVIEW_LINK}}';
const TOK_TEAM = '{{TEAM_PARAGRAPH}}';
// Locked team line: "<Assistant> and <Processor> are still here…" or "<Assistant>, <Processor>, and I are all still here…"
// Sender-aware: the LO sends "<Assistant> and <Processor>…", the assistant sends "<LO> and <Processor>…", the processor sends "<LO> and <Assistant>…".
function teamRe() {
  const e = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const f = [TEAM.lo.first, TEAM.loa.first, TEAM.processor.first].map(e);
  return new RegExp('\\b(?:' + f[1] + '|' + f[0] + ')(?:,| and) (?:' + f[2] + '|' + f[1] + ')\\b');
}
const CLOSING_TAIL_RE = /^\s*(Cheers,|Thank you!|Thank you,|Thanks!|Thanks,)\s*$/;

export async function getPersonalNotes(db, loanId) {
  return db.prepare(`SELECT id, loan_purpose, personal_notes, personal_notes_updated_at, personal_notes_updated_by FROM loans WHERE id = ? AND (deleted_at IS NULL OR trim(deleted_at) = '')`).bind(Number(loanId)).first();
}

/** Manual save from the drawer. Blank clears. Never called by the webhook. */
export async function savePersonalNotes(db, loanId, notes, userEmail) {
  const val = notes == null ? '' : String(notes).replace(/\r\n?/g, '\n').trim();
  if (val.length > PERSONAL_NOTES_MAX) return { ok: false, error: `Personal notes are limited to ${PERSONAL_NOTES_MAX} characters` };
  const r = await db.prepare(
    `UPDATE loans SET personal_notes = ?, personal_notes_updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now'), personal_notes_updated_by = ? WHERE id = ? AND (deleted_at IS NULL OR trim(deleted_at) = '')`
  ).bind(val || null, userEmail || null, Number(loanId)).run();
  if (!r.meta || !r.meta.changes) return { ok: false, error: 'Loan not found' };
  const row = await getPersonalNotes(db, loanId);
  return { ok: true, personal_notes: row ? row.personal_notes : null, personal_notes_updated_at: row && row.personal_notes_updated_at, personal_notes_updated_by: row && row.personal_notes_updated_by };
}

/** Split a filled email into greeting / body paragraphs / sign-off tail (from "Cheers,"). */
export function splitEmail(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n');
  let start = 0;
  while (start < lines.length && !lines[start].trim()) start++;
  const greeting = lines[start] || '';
  let tailIdx = -1;
  for (let i = lines.length - 1; i > start; i--) if (CLOSING_TAIL_RE.test(lines[i])) { tailIdx = i; break; }
  if (tailIdx < 0) return null;
  const body = lines.slice(start + 1, tailIdx).join('\n').trim();
  const tail = lines.slice(tailIdx).join('\n');
  const paras = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return { greeting, paras, tail };
}

export function stripPreamble(out) {
  let s = String(out || '').replace(/\r\n?/g, '\n').trim();
  s = s.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '').trim();
  // "Here is the rewritten email:" style first line
  const first = s.split('\n')[0];
  if (/^(here('|’)?s|here is|sure|certainly|below is|rewritten|personalized)\b.*:\s*$/i.test(first)) s = s.split('\n').slice(1).join('\n').trim();
  if (/^".*"$/s.test(s)) s = s.slice(1, -1).trim();
  return s;
}

const SENT_RE = /[^.!?]+(?:[.!?]+["”’)]*|$)/g;
const normS = (x) => String(x).replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
const words = (x) => new Set(normS(x).replace(/[^a-z0-9' ]/g, ' ').split(' ').filter((w) => w.length > 2));
function overlap(a, b) { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size); }
/**
 * The template sentences must stay word for word. If the model edited one (instead of adding a new sentence), put the
 * original paragraph back and keep only the genuinely new sentences (not rewrites of the originals), placed after the original text.
 */
export function restoreVerbatim(paras, orig) {
  // the model sometimes joins paragraphs with a single line break
  if (paras.length < orig.length) { const flat = paras.flatMap((p) => p.split(/\n+/).map((x) => x.trim()).filter(Boolean)); if (flat.length === orig.length) paras = flat; }
  if (paras.length !== orig.length) return paras;
  return paras.map((p, i) => {
    const o = orig[i];
    if (p === o || p.startsWith('{{') || o.startsWith('{{')) return p;
    const O = (o.match(SENT_RE) || []).map((x) => x.trim()).filter(Boolean);
    const P = (p.match(SENT_RE) || []).map((x) => x.trim()).filter(Boolean);
    const oSet = new Set(O.map(normS));
    const missing = O.filter((x) => !P.some((y) => normS(y) === normS(x)));
    if (!missing.length) return p;
    const added = P.filter((y) => !oSet.has(normS(y)) && !O.some((x) => overlap(x, y) >= 0.6));
    return [o.trim(), ...added].join(' ');
  });
}

/** Keep at most 2 added sentences in total, each short (no long speculative run-ons). */
export function limitAdded(paras, orig) {
  if (paras.length !== orig.length) return paras;
  let budget = 2;
  return paras.map((p, i) => {
    const o = orig[i];
    if (p === o || p.startsWith('{{')) return p;
    const oSet = new Set((o.match(SENT_RE) || []).map(normS));
    return (p.match(SENT_RE) || []).map((x) => x.trim()).filter(Boolean).filter((x) => {
      if (oSet.has(normS(x))) return true;
      const n = x.split(/\s+/).length;
      if (n > 28 || budget <= 0) return false;
      budget--; return true;
    }).join(' ');
  });
}

function countOf(hay, needle) { return hay.split(needle).length - 1; }

/**
 * Turn the model output (body only, with tokens) back into paragraphs. Re-inserts locked
 * paragraphs if the model dropped a token, drops a duplicated token, removes any greeting/sign-off it added.
 */
function rebuildBody(raw, orig, greeting) {
  let s = stripPreamble(raw);
  const lines = s.split('\n');
  if (lines.length && greeting && lines[0].trim().replace(/\s+/g, ' ') === greeting.trim().replace(/\s+/g, ' ')) lines.shift();
  else if (lines.length && /^(hi|hello|dear|hey)\b[^.!?]{0,60}[,–—-]?\s*$/i.test(lines[0].trim())) lines.shift();
  s = lines.join('\n');
  const cut = s.search(/^\s*(Cheers|Best|Warmly|Sincerely|Thanks|Thank you),?\s*$/im);
  if (cut >= 0) s = s.slice(0, cut);
  // Tokens the model may have reformatted
  s = s.replace(/\{\{\s*REVIEW[_ ]LINK\s*\}\}/gi, TOK_REVIEW).replace(/\{\{\s*TEAM[_ ]PARAGRAPH\s*\}\}/gi, TOK_TEAM);
  s = s.split(REVIEW_LITERAL).join(TOK_REVIEW);
  let paras = s.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  // A token must sit alone in its own paragraph
  const out = [];
  for (const p of paras) {
    let rest = p;
    for (const tok of [TOK_REVIEW, TOK_TEAM]) {
      if (rest.includes(tok) && rest !== tok) {
        const parts = rest.split(tok);
        const before = parts.shift().trim();
        if (before) out.push(before);
        out.push(tok);
        rest = parts.join(' ').trim();
      }
    }
    if (rest) out.push(rest);
  }
  paras = out;
  for (const tok of [TOK_TEAM, TOK_REVIEW]) {
    const want = orig.includes(tok) ? 1 : 0;
    let seen = 0;
    paras = paras.filter((p) => (p === tok ? (++seen <= want) : true));
    if (want && !seen) {
      // put it back at the same distance from the end as in the original
      const fromEnd = orig.length - 1 - orig.indexOf(tok);
      const at = Math.max(0, paras.length - fromEnd);
      paras.splice(at, 0, tok);
    }
  }
  return paras;
}

export function buildPrompt({ bodyWithTokens, notes, firstNames, purpose, templateKey, sender }) {
  const snd = sender || SENDERS.assistant;
  const kind = /^day_after/.test(templateKey) ? 'the day after closing (thank-you / review request)'
    : /^six_month/.test(templateKey) ? 'six months after closing (check-in)'
      : /^anniversary/.test(templateKey) ? 'a home loan anniversary check-in' : (/^birthday/.test(templateKey) ? 'a birthday note' : 'after closing');
  const system = [
    'You lightly personalize a mortgage loan officer\'s client email. Output ONLY the rewritten email body as plain text: no preamble, no explanations, no quotes, no markdown, no subject line.',
    'Rules:',
    '1. Keep the writer\'s voice, tone, length, paragraph structure and paragraph order. Change as little as possible.',
    `2. Copy the tokens ${TOK_TEAM} and ${TOK_REVIEW} exactly, each alone on its own line, in the same position. Never remove, rename or reword them.`,
    '3. Weave the personal notes in naturally with ONE or TWO short, warm sentences total, kept together and placed where they fit best (usually inside the first paragraph, or the paragraph the note relates to). Keep every existing sentence word for word, including its punctuation and exclamation points; do not split, shorten, extend or reorder them. Your sentences must be NEW, separate sentences: never attach words or clauses to an existing sentence.',
    '4. Never invent facts, names, places, dates, numbers or details that are not in the personal notes or the email. Do not mention that you have notes. If a note does not fit this email, use it lightly or not at all.',
    '5. Match the timing of the email: a day-after email can welcome or congratulate; a six-month email can hope something went smoothly or is working out; a one-year anniversary email can look back on the first year.',
    '6. Do not add a greeting or a sign-off; those are added separately. Do not insert the borrower\'s name into the body (the greeting already has it).',
    '7. Do not name a state, city or region unless a personal note names it.',
    `8. The email is from ${snd.name}, written in the first person. Your added sentences must sound like ${snd.first}: conversational, warm without being cheesy, short, natural contractions, no emojis, no em dashes or en dashes (use commas or periods), no sales language, one simple fact per added sentence, never guess how they feel or what they will do, and none of these phrases: ` + BANNED_PHRASES.map((x) => '"' + x + '"').join('; ') + '.',
    'Examples: notes "Moved here from California" in a day-after email -> e.g. "Welcome to the neighborhood! What a big move from California, and I hope the new house already feels like home." Notes "After closing she asked about a recast and went through the recast process" in a six-month email -> e.g. "I hope the recast went smoothly and that the lower payment has been helpful!"',
  ].join('\n');
  const user = [
    `Email timing: ${kind}`,
    `Loan purpose: ${purpose || 'unknown'}`,
    `Borrower first name(s): ${firstNames || 'unknown'}`,
    `Personal notes (facts you may use; nothing else): ${notes}`,
    '',
    'Email body to personalize (between the markers):',
    '<<<',
    bodyWithTokens,
    '>>>',
  ].join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

export function aiText(res) {
  if (res == null) return '';
  if (typeof res === 'string') return res;
  if (typeof res.response === 'string') return res.response;
  if (res.response && typeof res.response === 'object') return JSON.stringify(res.response);
  if (res.choices && res.choices[0]) return (res.choices[0].message && res.choices[0].message.content) || res.choices[0].text || '';
  if (res.result) return aiText(res.result);
  return '';
}

export function withTimeout(p, ms) {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('AI request timed out')), ms); })]).finally(() => clearTimeout(t));
}

/**
 * Core: personalize a filled email (greeting + body + "Cheers," + signature).
 * Greeting, the team paragraph, the review-link line, "Cheers," and the signature are
 * locked (tokens / re-attached verbatim). Returns { ok, text, model } or { ok:false, error }.
 */
export async function personalizeEmailText(ai, { text, notes, firstNames, purpose, templateKey, sender }) {
  const snd = sender || SENDERS.assistant;
  if (!ai || typeof ai.run !== 'function') return { ok: false, error: 'Workers AI binding (AI) is not configured' };
  const notesClean = String(notes || '').trim();
  if (!notesClean) return { ok: false, error: 'This loan has no personal notes' };
  const parts = splitEmail(text);
  if (!parts || !parts.paras.length) return { ok: false, error: 'Could not read the email template (no "Thank you!" / "Cheers," closing found)' };
  // The closing always follows the sender (no typed name after it); anything the client sent after the closing is dropped.
  parts.tail = snd.closing;
  // Template sentences stay word for word; only sentences the model adds get cleaned up.
  const keep = new Set();
  for (const p of parts.paras) { keep.add(p); for (const x of (p.match(/[^.!?]+(?:[.!?]+["”’)]*|$)/g) || [])) if (x.trim()) keep.add(x.trim()); }
  const origParas = parts.paras.map((p) => {
    if (p.includes(REVIEW_LITERAL) && p.trim() === REVIEW_LITERAL) return TOK_REVIEW;
    if (teamRe().test(p)) return TOK_TEAM;
    return p.split(REVIEW_LITERAL).join(TOK_REVIEW);
  });
  const teamPara = parts.paras.find((p) => teamRe().test(p)) || null;
  const bodyWithTokens = origParas.join('\n\n');
  const messages = buildPrompt({ bodyWithTokens, notes: notesClean.slice(0, PERSONAL_NOTES_MAX), firstNames, purpose, templateKey, sender: snd });
  const origLen = bodyWithTokens.length;
  let lastErr = null;
  // A second 70B try only when the first one edited her sentences instead of adding new ones (nothing personal survived).
  const tries = [[PERSONALIZE_MODEL, 0.3], [PERSONALIZE_MODEL, 0.6], [PERSONALIZE_FALLBACK_MODEL, 0.3]];
  for (let ti = 0; ti < tries.length; ti++) {
    const [model, temperature] = tries[ti];
    if (ti === 1 && !(lastErr && lastErr.nochange)) continue;
    try {
      const res = await withTimeout(ai.run(model, { messages, max_tokens: 1200, temperature }), 45000);
      const raw = aiText(res);
      if (!raw.trim()) throw new Error('Empty AI response');
      const paras = limitAdded(restoreVerbatim(rebuildBody(raw, origParas, parts.greeting), origParas), origParas);
      if (paras.join('\n\n') === origParas.join('\n\n')) { const e = new Error('The AI didn’t add a personal touch this time. Click Personalize again.'); e.nochange = true; throw e; }
      const bodyLen = paras.join('\n\n').length;
      if (bodyLen < origLen * 0.7 || bodyLen > origLen * 1.8 + 400) throw new Error('AI output length looked wrong (' + bodyLen + ' vs ' + origLen + ' chars)');
      const body0 = paras.map((p) => (p === TOK_REVIEW ? REVIEW_LITERAL : p === TOK_TEAM ? teamPara : p.split(TOK_REVIEW).join(REVIEW_LITERAL))).join('\n\n');
      keep.add(REVIEW_LITERAL); if (teamPara) keep.add(teamPara);
      const body = cleanupBody(body0, { keep, names: [snd.name, snd.first, TEAM.loa.name, TEAM.lo.name, TEAM.processor.name] });
      return { ok: true, text: parts.greeting + '\n\n' + body + '\n\n' + parts.tail, model, closing: snd.closing, sender: snd.key };
    } catch (e) {
      lastErr = e;
    }
  }
  const msg = String((lastErr && lastErr.message) || lastErr || 'AI failed');
  return { ok: false, error: /4006|neuron|daily|limit/i.test(msg) ? 'Workers AI daily free limit reached (10,000 neurons; resets 7 PM CT / 00:00 UTC). ' + msg : msg };
}

/** True when a Workers AI error means the free daily allocation is used up. */
export function isAiQuotaError(msg) { return /4006|neuron|daily|limit|quota|capacity/i.test(String(msg || '')); }

/** Friday realtor updates: lighter 8B-fast model first (Workers Free neuron budget), 70B fallback. */
export const REALTOR_PERSONALIZE_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';
export const REALTOR_PERSONALIZE_FALLBACK = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

const DATE_RE = /\b\d{1,2}-\d{2}-\d{4}\b/g;
const ISO_DATE_RE = /\b\d{4}-\d{2}-\d{2}\b/g;
const EM_DASH_RE = /[\u2014\u2015\u2212]/g;
const FIN_RE = /\b(income|paystubs?|pay stubs?|w-?2|tax returns?|fico|assets?|interest rate|\brate\b|apr|loan amount|payment)\b|\$\s*\d/i;
// Any US state name: the AI must not add state wording that is not in the original.
const STATE_RE = /\b(Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)\b/i;

export function extractDates(text) {
  const s = String(text || '');
  const out = new Set();
  for (const m of s.matchAll(DATE_RE)) out.add(m[0]);
  for (const m of s.matchAll(ISO_DATE_RE)) out.add(m[0]);
  return [...out];
}

function sentences(text) {
  return String(text || '').split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
}

/**
 * Post-process AI output: strip em dashes, drop new financial/state sentences,
 * re-attach locked greeting/closing. Returns { ok, text, warning } or { ok:false, error }.
 */
export function validateRealtorPersonalize(raw, original) {
  let t = stripPreamble(raw).replace(/\r\n?/g, '\n').trim();
  if (!t) return { ok: false, error: 'Empty AI response' };
  const hadEm = EM_DASH_RE.test(t);
  t = t.replace(EM_DASH_RE, '-');
  const parts = splitEmail(original);
  const greeting = parts && parts.greeting ? parts.greeting : '';
  const tail = 'Thank you!';
  // Drop a greeting/sign-off the model added; we'll put the original back.
  const lines = t.split('\n');
  let start = 0, end = lines.length;
  while (start < end && !lines[start].trim()) start++;
  if (/^hi\b/i.test(lines[start] || '')) start++;
  while (end > start && !lines[end - 1].trim()) end--;
  if (/^(thank you!?|thanks!?|cheers,?)\s*$/i.test(lines[end - 1] || '') || /^(thank you!?|thanks!?|cheers,?)\s*$/i.test((lines[end - 1] || '').trim())) {
    end--;
    if (end > start && isTeamFirstName((lines[end - 1] || '').trim())) end--;
  }
  let body = lines.slice(start, end).join('\n').trim();
  // Drop sentences that introduce financial details or state wording not in the original.
  const origLow = String(original || '').toLowerCase();
  body = body.split(/\n\s*\n/).map((para) => sentences(para).filter((sen) => {
    if (FIN_RE.test(sen) && !FIN_RE.test(origLow)) return false;
    if (STATE_RE.test(sen) && !STATE_RE.test(original)) return false;
    return true;
  }).join(' ')).filter(Boolean).join('\n\n');
  body = body.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
  if (!body) return { ok: false, error: 'The AI output could not be used (it lost the update). Your original draft is unchanged.' };
  const origBody = parts && parts.paras ? parts.paras.join('\n\n') : String(original || '');
  if (body.length < origBody.length * 0.7) return { ok: false, error: 'The AI shortened the update too much, so your original draft is unchanged. You can try again.' };
  if (body.length > origBody.length * 1.8 + 400) return { ok: false, error: 'The AI wrote more than a short note should, so your original draft is unchanged. You can try again.' };
  const text = (greeting ? greeting + '\n\n' : '') + body + '\n\n' + tail;
  const missing = extractDates(original).filter((d) => !text.includes(d));
  if (missing.length) {
    return { ok: false, error: 'The AI dropped a date from the original, so your generated draft is unchanged. You can try again.' };
  }
  if (FIN_RE.test(text) && !FIN_RE.test(origLow)) {
    return { ok: false, error: 'The AI added financial details, so your original draft is unchanged. You can try again.' };
  }
  // The loan officer mention must stay if the original had one
  if (mentionsLO(original) && !mentionsLO(text)) {
    return { ok: false, error: `The AI dropped the ${TEAM.lo.first} mention, so your original draft is unchanged. You can try again.` };
  }
  return { ok: true, text, warning: hadEm ? 'Removed an em dash from the AI draft.' : null };
}

export function buildRealtorPrompt({ body, notes, realtorFirst }) {
  const system = [
    'You lightly personalize a mortgage loan officer\'s Friday email to a realtor. Output ONLY the rewritten email body as plain text: no preamble, no explanations, no quotes, no markdown, no subject line, no greeting, no sign-off.',
    `The writer is ${TEAM.loa.first} at ${TEAM.company}. They are conversational, warm without being cheesy, direct, and uses natural contractions. No emojis. No em dashes or en dashes in the body (use commas or periods). No sales language.`,
    'Rules:',
    '1. Keep every factual milestone, date, closing-on-track statement, and any check-in or interaction sentence EXACTLY as written (same dates, same events: underwriting submitted, appraisal inspected/waived/received, title, insurance, CD, clear to close, docs, home shopping check-in). Do not drop, change, or reorder those facts.',
    '2. Weave the personal note in naturally with one or two short sentences. Do not invent facts, names, dates, places, or numbers that are not in the note or the email.',
    '3. Never mention income, credit, assets, FICO, interest rate, points, loan amount, or dollar figures. Never add state or city wording.',
    `4. Keep it short. Do not add a greeting or "Thank you!" — those are added separately. It is fine that the email already mentions working with ${TEAM.lo.first}; do not remove that.`,
    '5. Do not mention that you have notes or that this was personalized.',
  ].join('\n');
  const user = [
    `Realtor first name (for context only, do not add a greeting): ${realtorFirst || 'unknown'}`,
    `${TEAM.loa.first}'s personal note to weave in (facts you may use; nothing else): ${notes}`,
    '',
    'Email body to personalize (between the markers):',
    '<<<',
    body,
    '>>>',
  ].join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** Workers AI personalize for a Friday realtor draft. Never sends email. I/O-bound (env.AI.run). */
export async function personalizeRealtorEmail(ai, { text, notes, realtorFirst }) {
  if (!ai || typeof ai.run !== 'function') return { ok: false, error: 'Workers AI binding (AI) is not configured' };
  const notesClean = String(notes || '').trim();
  if (!notesClean) return { ok: false, error: 'Add a personal note first, then click Personalize.' };
  const parts = splitEmail(text);
  if (!parts || !parts.paras.length) return { ok: false, error: 'Could not read the generated email (no "Thank you!" closing found)' };
  const body = parts.paras.join('\n\n');
  const messages = buildRealtorPrompt({ body, notes: notesClean.slice(0, PERSONAL_NOTES_MAX), realtorFirst });
  let lastErr = null;
  const tries = [
    [REALTOR_PERSONALIZE_MODEL, 0.3],
    [REALTOR_PERSONALIZE_FALLBACK, 0.3],
  ];
  for (const [model, temperature] of tries) {
    try {
      const res = await withTimeout(ai.run(model, { messages, max_tokens: 900, temperature }), 45000);
      const raw = aiText(res);
      const checked = validateRealtorPersonalize(raw, text);
      if (!checked.ok) { lastErr = new Error(checked.error); continue; }
      if (checked.text.replace(/\s+/g, ' ') === String(text).replace(/\s+/g, ' ')) {
        lastErr = new Error('The AI didn’t add a personal touch this time. Click Personalize again.');
        continue;
      }
      return { ok: true, text: checked.text, model, warning: checked.warning || null };
    } catch (e) {
      lastErr = e;
    }
  }
  const msg = String((lastErr && lastErr.message) || lastErr || 'AI failed');
  return { ok: false, error: isAiQuotaError(msg) ? 'Workers AI daily free limit reached (10,000 neurons; resets 6:00 PM CT / 00:00 UTC). ' + msg : msg };
}


function isTeamFirstName(line) {
  const t = String(line || '').trim().toLowerCase().replace(/[,.!]$/, '');
  return [TEAM.lo, TEAM.loa, TEAM.processor].some((p) => t === p.first.toLowerCase() || t === p.name.toLowerCase());
}
