/** Microsoft Entra ID OAuth + PKCE + HMAC-signed session cookies (hard email allowlist). */

import { TEAM } from './team.js';

const COOKIE_NAME = 'mp_session';
const PKCE_COOKIE = 'mp_pkce';
const MAX_AGE_SEC = 60 * 60 * 24 * 14; // 14 days
const LOGIN_TICKET_TTL_MS = 600000; // 10 minutes

function b64url(buf) {
  const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : buf;
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export async function createSessionToken(sessionSecret, user) {
  const payload = JSON.stringify({
    email: user.email,
    name: user.name,
    role: user.role || 'user',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SEC,
    v: 1,
  });
  const payloadB64 = b64url(new TextEncoder().encode(payload));
  const key = await hmacKey(sessionSecret);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  return `${payloadB64}.${b64url(sig)}`;
}

export async function verifySessionToken(token, sessionSecret) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  try {
    const key = await hmacKey(sessionSecret);
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      b64urlDecode(sigB64),
      new TextEncoder().encode(payloadB64)
    );
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(payloadB64)));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function sessionCookieHeader(token) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE_SEC}`;
}

export function clearSessionCookieHeader() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function pkceCookieHeader(value, maxAge = 600) {
  return `${PKCE_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function clearPkceCookieHeader() {
  return `${PKCE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function splitCsv(val) {
  if (!val) return [];
  return String(val)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** Hard allowlist from ALLOWED_EMAILS var (comma-separated). */
export function allowedEmail(email, env) {
  if (!email) return false;
  const e = String(email).trim().toLowerCase();
  const list = splitCsv(env.ALLOWED_EMAILS);
  if (list.length) return list.includes(e);
  // Fail closed if ALLOWED_EMAILS missing
  return false;
}

function resolveRole(email, env) {
  const e = String(email || '').toLowerCase();
  // Admins come from ADMIN_EMAILS (comma-separated). If unset, the LOA is the admin; everyone else is a team user.
  const admins = splitCsv(env && env.ADMIN_EMAILS);
  if (admins.length ? admins.includes(e) : e === TEAM.loa.email) return 'admin';
  return 'user';
}

export function resolveUserProfile(env, { email, name }) {
  return {
    email: String(email || '').toLowerCase(),
    name: name || email,
    role: resolveRole(email, env),
  };
}

async function sha256B64Url(text) {
  const dig = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return b64url(dig);
}

function randomVerifier() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return b64url(bytes);
}

export async function getSessionUser(request, env) {
  if (!env.SESSION_SECRET) return null;

  function sessionTokenFromRequest() {
    const auth = request.headers.get('Authorization') || '';
    const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (m && m[1]) return m[1].trim();
    const cookies = parseCookies(request.headers.get('Cookie'));
    return cookies[COOKIE_NAME] || null;
  }

  if (
    env.ENVIRONMENT === 'development' &&
    env.DEV_BYPASS_USER &&
    String(env.DEV_BYPASS_USER).trim()
  ) {
    const real = await verifySessionToken(sessionTokenFromRequest(), env.SESSION_SECRET);
    if (real && real.email) {
      return { email: real.email, name: real.name, role: real.role };
    }
    const [email, name, roleHint] = String(env.DEV_BYPASS_USER)
      .split('|')
      .map((s) => s.trim());
    if (email && allowedEmail(email, env)) {
      const profile = resolveUserProfile(env, { email, name: name || email });
      if (roleHint === 'admin' || roleHint === 'user') profile.role = roleHint;
      return profile;
    }
  }

  // Try the Bearer token first, then the cookie. A stale Bearer token left in
  // browser storage must not mask a valid session cookie.
  let payload = null;
  const auth = request.headers.get('Authorization') || '';
  const bm = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (bm && bm[1]) payload = await verifySessionToken(bm[1].trim(), env.SESSION_SECRET);
  if (!payload) {
    const cookies = parseCookies(request.headers.get('Cookie'));
    payload = await verifySessionToken(cookies[COOKIE_NAME] || null, env.SESSION_SECRET);
  }
  if (!payload || !payload.email) return null;
  if (!allowedEmail(payload.email, env)) return null;
  return { email: payload.email, name: payload.name, role: payload.role };
}

async function storePkceState(env, state, verifier) {
  if (!env.DB || !state) return;
  try {
    const { setMeta } = await import('./db.js');
    await setMeta(
      env.DB,
      'oauth_pkce_' + state,
      JSON.stringify({ verifier, state, purpose: 'login', exp: Date.now() + 600000 })
    );
  } catch (e) {
    console.log('pkce_d1_store_fail', String(e && e.message ? e.message : e).slice(0, 120));
  }
}

async function loadPkceState(env, state) {
  if (!env.DB || !state) return null;
  try {
    const { getMeta } = await import('./db.js');
    const key = 'oauth_pkce_' + state;
    const raw = await getMeta(env.DB, key);
    await env.DB.prepare('DELETE FROM sync_meta WHERE key = ?').bind(key).run();
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.verifier) return null;
    if (parsed.exp != null && Number(parsed.exp) < Date.now()) return null;
    return parsed;
  } catch (e) {
    console.log('pkce_d1_load_fail', String(e && e.message ? e.message : e).slice(0, 120));
    return null;
  }
}

export async function startMicrosoftLogin(request, env) {
  if (!env.AZURE_CLIENT_ID) {
    return Response.json(
      { error: 'Microsoft login not configured. Set AZURE_CLIENT_ID (and secret).' },
      { status: 503 }
    );
  }
  const tenant = env.AZURE_TENANT_ID || 'organizations';
  const url = new URL(request.url);
  const redirectUri = `${url.origin}/api/auth/microsoft/callback`;
  const verifier = randomVerifier();
  const challenge = await sha256B64Url(verifier);
  const state = randomVerifier();

  const authUrl = new URL(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`);
  authUrl.searchParams.set('client_id', env.AZURE_CLIENT_ID);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_mode', 'query');
  authUrl.searchParams.set('scope', 'openid profile email User.Read');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  const pkceObj = { verifier, state, purpose: 'login' };
  await storePkceState(env, state, verifier);
  const pkcePayload = b64url(new TextEncoder().encode(JSON.stringify(pkceObj)));

  return new Response(null, {
    status: 302,
    headers: {
      Location: authUrl.toString(),
      'Set-Cookie': pkceCookieHeader(pkcePayload),
    },
  });
}

export async function handleMicrosoftCallback(request, env) {
  const url = new URL(request.url);

  function authErrorRedirect(message) {
    const short = String(message || 'Login failed').slice(0, 200);
    console.log('auth_callback_error', short);
    return new Response(null, {
      status: 302,
      headers: {
        Location: '/?auth_error=' + encodeURIComponent(short),
        'Set-Cookie': clearPkceCookieHeader(),
      },
    });
  }

  async function successRedirect(sessionToken) {
    const ticketId = randomVerifier();
    if (env.DB && sessionToken) {
      const { setMeta } = await import('./db.js');
      await setMeta(
        env.DB,
        'login_ticket_' + ticketId,
        JSON.stringify({ token: sessionToken, exp: Date.now() + LOGIN_TICKET_TTL_MS })
      );
    }
    const headers = new Headers({
      Location: '/?login_ticket=' + encodeURIComponent(ticketId),
    });
    headers.append('Set-Cookie', clearPkceCookieHeader());
    return new Response(null, { status: 302, headers });
  }

  // "Create Outlook Draft" consent popups reuse this redirect URI; their states live under oauth_draft_<state>.
  // Login states never match, so sign-in below is unchanged.
  try {
    const { maybeHandleDraftCallback } = await import('./graph_draft.js');
    const draftRes = await maybeHandleDraftCallback(request, env);
    if (draftRes) return draftRes;
  } catch (e) {
    console.log('draft_callback_error', String(e && e.message ? e.message : e).slice(0, 160));
  }

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const err = url.searchParams.get('error');
  const errDesc = url.searchParams.get('error_description');
  if (err) return authErrorRedirect(errDesc || err);
  if (!code || !env.AZURE_CLIENT_ID || !env.SESSION_SECRET) {
    return authErrorRedirect('Missing code or server config');
  }

  const cookies = parseCookies(request.headers.get('Cookie'));
  let pkce = null;
  try {
    pkce = JSON.parse(new TextDecoder().decode(b64urlDecode(cookies[PKCE_COOKIE] || '')));
  } catch {
    pkce = null;
  }
  if (!pkce || pkce.state !== state) {
    const fromD1 = await loadPkceState(env, state);
    if (fromD1 && fromD1.state === state) {
      pkce = fromD1;
    } else {
      return authErrorRedirect('Invalid OAuth state — try signing in again');
    }
  } else if (env.DB && state) {
    try {
      await env.DB.prepare('DELETE FROM sync_meta WHERE key = ?')
        .bind('oauth_pkce_' + state)
        .run();
    } catch (_) {}
  }

  const tenant = env.AZURE_TENANT_ID || 'organizations';
  const redirectUri = `${url.origin}/api/auth/microsoft/callback`;
  const body = new URLSearchParams({
    client_id: env.AZURE_CLIENT_ID,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    code_verifier: pkce.verifier,
    scope: 'openid profile email User.Read',
  });
  if (env.AZURE_CLIENT_SECRET) body.set('client_secret', env.AZURE_CLIENT_SECRET);

  const tokenRes = await fetch(
    `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    }
  );
  if (!tokenRes.ok) {
    const t = await tokenRes.text();
    return authErrorRedirect('Token exchange failed: ' + t.slice(0, 120));
  }
  const tokens = await tokenRes.json();
  const access = tokens.access_token;

  const meRes = await fetch('https://graph.microsoft.com/v1.0/me', {
    headers: { Authorization: `Bearer ${access}` },
  });
  if (!meRes.ok) return authErrorRedirect('Failed to fetch Microsoft profile');
  const me = await meRes.json();
  const email = (me.mail || me.userPrincipalName || '').toLowerCase();
  const name = me.displayName || email;

  if (!allowedEmail(email, env)) {
    return authErrorRedirect(
      `Access restricted to the ${TEAM.teamName} (${TEAM.loa.first}, ${TEAM.lo.first}, ${TEAM.processor.first}).`
    );
  }

  const profile = resolveUserProfile(env, { email, name });
  const sessionToken = await createSessionToken(env.SESSION_SECRET, profile);
  return successRedirect(sessionToken);
}

export async function consumeLoginTicket(env, ticket) {
  if (!ticket || typeof ticket !== 'string' || !ticket.length || ticket.length > 128) {
    return null;
  }
  if (!env.DB) return null;
  const { getMeta, setMeta } = await import('./db.js');
  const key = 'login_ticket_' + ticket;
  const usedKey = 'login_ticket_used_' + ticket;
  const raw = await getMeta(env.DB, key);

  function parseTicketRaw(rawVal) {
    let parsed;
    try {
      parsed = JSON.parse(rawVal);
    } catch {
      parsed = { token: rawVal, exp: Date.now() + LOGIN_TICKET_TTL_MS };
    }
    if (!parsed || !parsed.token || (parsed.exp != null && Number(parsed.exp) < Date.now())) {
      return null;
    }
    return parsed;
  }

  if (raw) {
    const parsed = parseTicketRaw(raw);
    if (!parsed) {
      try {
        await env.DB.prepare('DELETE FROM sync_meta WHERE key = ?').bind(key).run();
      } catch (_) {}
      return null;
    }
    try {
      await setMeta(
        env.DB,
        usedKey,
        JSON.stringify({ token: parsed.token, exp: parsed.exp, claimedAt: Date.now() })
      );
    } catch (_) {}
    try {
      await env.DB.prepare('DELETE FROM sync_meta WHERE key = ?').bind(key).run();
    } catch (_) {}
    return parsed.token;
  }

  const usedRaw = await getMeta(env.DB, usedKey);
  if (!usedRaw) return null;
  const usedParsed = parseTicketRaw(usedRaw);
  return usedParsed ? usedParsed.token : null;
}

export async function claimLoginTicket(request, env) {
  const url = new URL(request.url);
  let ticket = url.searchParams.get('ticket');
  if (!ticket && request.method === 'POST') {
    try {
      const body = await request.json();
      if (body && typeof body.ticket === 'string') ticket = body.ticket;
    } catch {
      /* ignore */
    }
  }
  const token = await consumeLoginTicket(env, ticket);
  if (!token) {
    return Response.json({ error: 'Invalid or expired login ticket' }, { status: 400 });
  }
  return new Response(JSON.stringify({ ok: true, token }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Set-Cookie': sessionCookieHeader(token),
    },
  });
}

export async function handleDevBypassLogin(request, env) {
  if (env.ENVIRONMENT !== 'development' || !env.DEV_BYPASS_USER) {
    return Response.json({ error: 'Dev bypass disabled' }, { status: 403 });
  }
  if (!env.SESSION_SECRET) {
    return Response.json({ error: 'SESSION_SECRET not set' }, { status: 500 });
  }
  const [email, name, roleHint] = String(env.DEV_BYPASS_USER)
    .split('|')
    .map((s) => s.trim());
  if (!allowedEmail(email, env)) {
    return Response.json({ error: 'Bypass user not on allowlist' }, { status: 400 });
  }
  const profile = resolveUserProfile(env, { email, name: name || email });
  if (roleHint === 'admin' || roleHint === 'user') profile.role = roleHint;
  const token = await createSessionToken(env.SESSION_SECRET, profile);
  return new Response(JSON.stringify({ ok: true, user: profile }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': sessionCookieHeader(token),
    },
  });
}

export async function establishSessionHtml(request, env, renderAppFn) {
  let token = null;
  const ct = (request.headers.get('Content-Type') || '').toLowerCase();
  try {
    if (ct.includes('application/json')) {
      const body = await request.json();
      if (body && typeof body.token === 'string') token = body.token;
    } else {
      const form = await request.formData();
      const t = form.get('token');
      if (typeof t === 'string') token = t;
    }
  } catch {
    token = null;
  }
  if (!env.SESSION_SECRET) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: '/?auth_error=' + encodeURIComponent('Sign-in is not configured (SESSION_SECRET missing)'),
      },
    });
  }
  const payload = token ? await verifySessionToken(token, env.SESSION_SECRET) : null;
  if (!payload || !payload.email || !allowedEmail(payload.email, env)) {
    // Missing, expired or invalid session (e.g. a stale token left in browser storage):
    // clear it and restart Microsoft sign-in instead of showing a dead-end error.
    console.log('establish_restart_login', token ? 'invalid_or_expired' : 'missing');
    const headers = new Headers({
      Location: '/api/auth/microsoft/start',
      'Cache-Control': 'no-store',
    });
    headers.append('Set-Cookie', clearSessionCookieHeader());
    return new Response(null, { status: 303, headers });
  }
  // 303 so the address bar lands on / and refresh does not re-POST establish
  return new Response(null, {
    status: 303,
    headers: {
      Location: '/',
      'Cache-Control': 'no-store',
      'Set-Cookie': sessionCookieHeader(token),
    },
  });
}

export { COOKIE_NAME, clearPkceCookieHeader };
