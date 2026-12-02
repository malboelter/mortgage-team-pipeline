/**
 * "Create Outlook Draft": puts a real draft (HTML body + HTML signature, From = chosen sender) in the
 * chosen mailbox's Drafts folder through Microsoft Graph. NEVER sends: only POST /messages (create draft)
 * and POST /messages/{id}/attachments (inline signature images). There is no send call anywhere in this file.
 *
 * Sign-in is untouched: the normal login still asks only for "openid profile email User.Read".
 * Drafts use a separate, one-off consent popup that asks for delegated Mail.ReadWrite
 * (+ Mail.ReadWrite.Shared when the assistant writes as the loan officer from her own account). The Graph token is used
 * once in the callback and never stored. Reuses the one registered redirect URI (/api/auth/microsoft/callback);
 * the callback hands states saved under "oauth_draft_<state>" to handleDraftCallback().
 *
 * Flow: POST /api/graph-draft (session) stores the draft for 10 minutes and returns a one-time start URL ->
 * popup GET /api/graph-draft/start/<id>?k=<key> -> Microsoft -> callback -> Graph -> small result page.
 * CPU: string work; Graph/token calls are network wait.
 */
import { getMeta, setMeta } from './db.js';
import { resolveSender, getSignatures } from './senders.js';

const TTL_MS = 10 * 60 * 1000;
const EMAIL_RE = /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[A-Za-z]{2,}$/;

function rand(n = 24) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  let s = ''; for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function sha256url(text) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  let s = ''; for (const x of d) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const addrs = (v, max) => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[,;]/)).map((x) => String(x || '').trim()).filter((x) => EMAIL_RE.test(x)).map((x) => x.toLowerCase()))].slice(0, max);
const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** POST /api/graph-draft — store the draft (server adds the sender's signature) and return the popup URL. */
export async function stageGraphDraft(env, user, body) {
  const sender = resolveSender(user, body && body.sender);
  if (!sender) return { status: 403, json: { error: 'You can’t create a draft as that sender' } };
  const to = addrs(body.to, 30), cc = addrs(body.cc, 30), bcc = addrs(body.bcc, 450);
  const subject = String(body.subject || '').replace(/[\r\n]+/g, ' ').slice(0, 250);
  let html = String(body.bodyHtml || '').slice(0, 120000);
  if (!html.trim()) return { status: 400, json: { error: 'The email is empty' } };
  if (/<\s*script/i.test(html)) html = html.replace(/<\s*script[\s\S]*?<\s*\/\s*script\s*>/gi, '');
  if (body.includeSignature !== false) {
    const sigs = await getSignatures(env.DB, [sender.email]);
    const sig = sigs[sender.email];
    if (sig && sig.html) html += '<div><br></div>' + sig.html;
  }
  const id = rand(18), key = rand(24);
  const now = Date.now();
  try { await env.DB.prepare(`DELETE FROM sync_meta WHERE (key LIKE 'gdraft_%' OR key LIKE 'oauth_draft_%') AND CAST(json_extract(value, '$.exp') AS INTEGER) < ?`).bind(now).run(); } catch (_) {}
  await setMeta(env.DB, 'gdraft_' + id, JSON.stringify({
    exp: now + TTL_MS, key, by: String(user.email).toLowerCase(), sender: sender.email, sender_name: sender.name, sender_key: sender.key,
    to, cc, bcc, subject, html, loan_id: body.loanId ? Number(body.loanId) : null,
  }));
  return { status: 200, json: { ok: true, id, start_url: `/api/graph-draft/start/${id}?k=${encodeURIComponent(key)}`, sender: sender.key, cross_mailbox: sender.email !== String(user.email).toLowerCase() } };
}

async function loadStash(env, id) {
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(String(id || ''))) return null;
  const raw = await getMeta(env.DB, 'gdraft_' + id);
  if (!raw) return null;
  try { const s = JSON.parse(raw); return s && s.exp > Date.now() ? s : null; } catch { return null; }
}

/** GET /api/graph-draft/start/<id>?k=…[&as=sender] — capability URL (no session needed), redirects to Microsoft. */
export async function startGraphDraft(request, env, id) {
  const url = new URL(request.url);
  const stash = await loadStash(env, id);
  if (!stash || url.searchParams.get('k') !== stash.key) return resultPage('This Draft Link Expired', 'Go back to the dashboard and click <b>Create Outlook Draft</b> again (links last 10 minutes).', false);
  if (!env.AZURE_CLIENT_ID) return resultPage('Microsoft Sign-In Not Configured', 'AZURE_CLIENT_ID is missing.', false);
  const asSender = url.searchParams.get('as') === 'sender';
  const cross = stash.sender !== stash.by;
  const scope = 'openid profile email User.Read Mail.ReadWrite' + (cross && !asSender ? ' Mail.ReadWrite.Shared' : '');
  const verifier = rand(32), state = rand(24);
  await setMeta(env.DB, 'oauth_draft_' + state, JSON.stringify({ verifier, state, purpose: 'draft', draft_id: id, scope, exp: Date.now() + TTL_MS }));
  const tenant = env.AZURE_TENANT_ID || 'organizations';
  const a = new URL(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`);
  a.searchParams.set('client_id', env.AZURE_CLIENT_ID);
  a.searchParams.set('response_type', 'code');
  a.searchParams.set('redirect_uri', `${url.origin}/api/auth/microsoft/callback`);
  a.searchParams.set('response_mode', 'query');
  a.searchParams.set('scope', scope);
  a.searchParams.set('state', state);
  a.searchParams.set('code_challenge', await sha256url(verifier));
  a.searchParams.set('code_challenge_method', 'S256');
  if (cross) { a.searchParams.set('prompt', 'select_account'); if (asSender) a.searchParams.set('login_hint', stash.sender); }
  else a.searchParams.set('login_hint', stash.by);
  return new Response(null, { status: 302, headers: { Location: a.toString(), 'Cache-Control': 'no-store' } });
}

/** Called by handleMicrosoftCallback before the login logic: returns a Response for draft states, else null. */
export async function maybeHandleDraftCallback(request, env) {
  const url = new URL(request.url);
  const state = url.searchParams.get('state');
  if (!state || !env.DB || !/^[A-Za-z0-9_-]{10,80}$/.test(state)) return null;
  const raw = await getMeta(env.DB, 'oauth_draft_' + state);
  if (!raw) return null;
  try { await env.DB.prepare('DELETE FROM sync_meta WHERE key = ?').bind('oauth_draft_' + state).run(); } catch (_) {}
  try { return await draftCallback(url, env, raw); }
  catch (e) { return resultPage('Draft Not Created', 'Something went wrong talking to Microsoft. Use Copy Email or Open In Outlook instead.<br><br><span class="small">' + escHtml(String((e && e.message) || e).slice(0, 200)) + '</span>', false); }
}

async function draftCallback(url, env, raw) {
  let st; try { st = JSON.parse(raw); } catch { st = null; }
  if (!st || st.exp < Date.now()) return resultPage('Draft Sign-In Expired', 'Go back to the dashboard and click <b>Create Outlook Draft</b> again.', false);
  const stash = await loadStash(env, st.draft_id);
  if (!stash) return resultPage('This Draft Expired', 'Go back to the dashboard and click <b>Create Outlook Draft</b> again.', false);
  const retry = `/api/graph-draft/start/${st.draft_id}?k=${encodeURIComponent(stash.key)}`;
  const err = url.searchParams.get('error');
  if (err) {
    const d = String(url.searchParams.get('error_description') || err).slice(0, 400);
    const consent = /AADSTS65001|AADSTS90094|consent|admin/i.test(d);
    return resultPage('Microsoft Didn’t Allow The Draft', (consent
      ? 'This needs a one-time approval of the <b>Mail.ReadWrite</b> permission' + (/Shared/.test(st.scope) ? ' (and <b>Mail.ReadWrite.Shared</b> for the loan officer’s mailbox)' : '') + ' for the pipeline app. A Microsoft 365 admin can grant it in Entra ID → Enterprise Applications → the pipeline app → Permissions → <b>Grant admin consent</b>. Until then, use <b>Copy Email</b> or <b>Open In Outlook</b>.'
      : 'Use <b>Copy Email</b> or <b>Open In Outlook</b> instead.') + `<br><br><span class="small">${escHtml(d)}</span>`, false, retry);
  }
  const code = url.searchParams.get('code');
  if (!code) return resultPage('Missing Sign-In Code', 'Try again.', false, retry);
  const tenant = env.AZURE_TENANT_ID || 'organizations';
  const form = new URLSearchParams({ client_id: env.AZURE_CLIENT_ID, grant_type: 'authorization_code', code, redirect_uri: `${url.origin}/api/auth/microsoft/callback`, code_verifier: st.verifier, scope: st.scope });
  if (env.AZURE_CLIENT_SECRET) form.set('client_secret', env.AZURE_CLIENT_SECRET);
  const tr = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
  if (!tr.ok) return resultPage('Microsoft Sign-In Failed', escHtml((await tr.text()).slice(0, 300)), false, retry);
  const tok = (await tr.json()).access_token;
  const G = (path, init = {}) => fetch('https://graph.microsoft.com/v1.0' + path, { ...init, headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const meR = await G('/me?$select=mail,userPrincipalName');
  if (!meR.ok) return resultPage('Could Not Read Your Microsoft Profile', 'Try again.', false, retry);
  const me = await meR.json();
  const who = String(me.mail || me.userPrincipalName || '').toLowerCase();
  let base;
  if (who === stash.sender) base = '/me/messages';
  else if (who === stash.by) base = `/users/${encodeURIComponent(stash.sender)}/messages`;
  else return resultPage('Wrong Microsoft Account', `You signed in as <b>${escHtml(who)}</b>. Sign in as <b>${escHtml(stash.by)}</b> or <b>${escHtml(stash.sender)}</b>.`, false, retry);

  const rcp = (list) => list.map((address) => ({ emailAddress: { address } }));
  const msg = { subject: stash.subject, body: { contentType: 'HTML', content: stash.html }, toRecipients: rcp(stash.to), ccRecipients: rcp(stash.cc), bccRecipients: rcp(stash.bcc) };
  const cr = await G(base, { method: 'POST', body: JSON.stringify(msg) });
  if (!cr.ok) {
    const t = (await cr.text()).slice(0, 300);
    const denied = cr.status === 403 || cr.status === 404 || /ErrorAccessDenied|MailboxNotEnabled|ResourceNotFound/i.test(t);
    const crossHelp = base.startsWith('/users/')
      ? `Your account (${escHtml(stash.by)}) doesn’t have access to ${escHtml(stash.sender)}’s mailbox through Microsoft Graph. Either click <b>Sign In As ${escHtml(stash.sender_name.split(' ')[0])}</b> below, or have the Microsoft 365 admin give ${escHtml(stash.by)} <b>Full Access</b> to ${escHtml(stash.sender)}’s mailbox (Exchange admin center → Recipients → Mailboxes → ${escHtml(stash.sender_name)} → Delegation → Read and manage).`
      : 'Use Copy Email or Open In Outlook instead.';
    return resultPage('Draft Not Created', (denied ? crossHelp : 'Microsoft Graph returned an error.') + `<br><br><span class="small">${cr.status} ${escHtml(t)}</span>`, false, base.startsWith('/users/') ? retry + '&as=sender' : retry, base.startsWith('/users/') ? `Sign In As ${stash.sender_name.split(' ')[0]}` : null);
  }
  const created = await cr.json();
  try { await env.DB.prepare('DELETE FROM sync_meta WHERE key = ?').bind('gdraft_' + st.draft_id).run(); } catch (_) {}
  const link = created.webLink ? `<p><a class="btn" href="${escHtml(created.webLink)}" target="_blank" rel="noopener">Open The Draft In Outlook On The Web</a></p>` : '';
  return resultPage('Draft Created In ' + escHtml(stash.sender_name.split(' ')[0]) + '’s Outlook',
    `The email is in the <b>Drafts</b> folder of <b>${escHtml(stash.sender)}</b>. Nothing was sent. Open Outlook, review it, and press Send.${link}`, true, null, null, { sender: stash.sender_key, webLink: created.webLink || null });
}

function resultPage(title, html, ok, retryUrl, retryLabel, payload) {
  const msg = JSON.stringify({ type: 'pipeline-graph-draft', ok: !!ok, title: String(title).replace(/<[^>]+>/g, ''), ...(payload || {}) }).replace(/</g, '\\u003c');
  const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title.replace(/<[^>]+>/g, '')}</title>
<style>body{font-family:'IBM Plex Sans',Arial,sans-serif;background:#F4F8FB;color:#08384F;margin:0;padding:28px}.card{max-width:560px;margin:0 auto;background:#fff;border-top:4px solid ${ok ? '#08384F' : '#B3261E'};border-radius:12px;padding:22px 24px;box-shadow:0 8px 24px rgba(8,56,79,.12)}h1{font-size:20px;margin:0 0 10px}p{line-height:1.5}.btn{display:inline-block;background:#08384F;color:#fff;text-decoration:none;border-radius:8px;padding:8px 14px;margin:6px 8px 0 0;border:0;font:inherit;cursor:pointer}.btn.q{background:#C0E1FC;color:#08384F}.small{font-size:12px;color:#5b6b75;word-break:break-word}</style></head>
<body><div class="card"><h1>${title}</h1><p>${html}</p><p>${retryUrl ? `<a class="btn q" href="${escHtml(retryUrl)}">${escHtml(retryLabel || 'Try Again')}</a>` : ''}<button class="btn q" onclick="window.close()">Close</button></p></div>
<script>try{if(window.opener)window.opener.postMessage(${msg},location.origin)}catch(e){}</script></body></html>`;
  return new Response(page, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
