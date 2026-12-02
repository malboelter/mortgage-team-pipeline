import { listServicers, findServicer, effectiveServicer, upsertServicer, deleteServicer } from './servicers.js';
import { syncFirstPaymentTodos, firstPaymentInfo, updateServicing, POST_CLOSE_STEPS, closedRowsWithTruth, ensureVoucherClosedLoans, anniversaryLabel, anniversaryTemplateVariant, nextAnniversaryYear } from './first_payment.js';
import { refiCandidates, applyRefiRun, latestRates } from './refi_rates.js';
import { realtorCandidates, applyRealtorUpdates, applyLoanMilestones, listRealtorUpdates, listMissingBuyerAgents, dismissRealtorUpdate, saveRealtorNote, setRealtorUsePersonalized, bumpRealtorPersonalizeCount, getDraftRow } from './realtor_updates.js';
import { upsertSmartAlerts, dismissSmartAlert, listOpenSmartAlerts, runBirthdaySync, buildStructuredSmartAlerts } from './smart_alerts.js';
import { deriveCalendarClosings, attachCalendarClosings } from './calendar_closings.js';
import { syncPostcloseEntries, getWeeklyTracker, getWeeklyHistory, addWeeklyEntry, updateWeeklyEntry, deleteWeeklyEntry, decrementWeeklyCell, saveWeeklyGoals, denyWeeklySuggestion, undenyWeeklySuggestion } from './weekly_tracker.js';
import { getWeeklyScorecard } from './weekly_scorecard.js';
import { dedupeClosedBoardLoans } from './closed_board.js';
import { setLoanBirthday, displayBirthday, syncBirthdayTodos } from './birthday.js';
import { listPartnerActivity, addPartnerActivity, deletePartnerActivity } from './partner_activity.js';
import { listTeamVouchersAll, autoLinkClosedLoans, rankCandidates, loadVoucherLinkState, setManualVoucherLink, removeVoucherLink, applyVoucherTruth, ariveCloseDate } from './voucher_link.js';
import { savePersonalNotes, getPersonalNotes, personalizeEmailText, personalizeRealtorEmail, PERSONALIZE_TEMPLATE_KEYS } from './personalize.js';
import { effectiveTerms, updateTermsManual, isConstructionLoan } from './loan_terms.js';
import { composeEmailDraft, safeLoanContext } from './compose_email.js';
import { sendersFor, resolveSender, getSignatures, saveSignature } from './senders.js';
import { stageGraphDraft, startGraphDraft } from './graph_draft.js';
import { logBroadcastStarted, logEmailStarted } from './crm.js';
import { handleCrm } from './clients.js';
import { listContactIgnore, addContactIgnore, removeContactIgnore } from './contact_ignore.js';
import { configureTeam, fillTeam } from './team.js';
import { renderApp as renderAppRaw } from './ui.js';
import { renderClassicApp as renderClassicRaw } from './classic-ui.js';
import {
  getSessionUser,
  startMicrosoftLogin,
  handleMicrosoftCallback,
  handleDevBypassLogin,
  claimLoginTicket,
  clearSessionCookieHeader,
  sessionCookieHeader,
  createSessionToken,
  establishSessionHtml,
} from './auth.js';
import {
  getSummary,
  getLoans,
  getLoanById,
  setBoardTab,
  setPipelineStage,
  getPipelineBoard,
  softDeleteLoan,
  listNotes,
  addNote,
  addManualLoan,
  updateLoanBorrower,
  buildReminderTemplate,
  boardMoveNoteBody,
  pipelineMoveNoteBody,
  searchAllLoans,
  listLoanVoucherLinks,
  getLoanEffectiveTab,
  setMeta,
  getMeta,
  recordLoanEvent,
} from './db.js';
import { loadPartnerAliases, canonPartner } from './partner_aliases.js';
import { effectiveBoardTab } from './access.js';
import { listLoanUpdates, getLoanUpdateNote } from './loan_updates.js';
import { setNeedsListSent, needsListInfo } from './needs_list.js';
import { createReminder, updateReminder, deleteReminder } from './reminders.js';
import { getPartnerLoans } from './partner_loans.js';
import { handleZapierWebhook, mappingGuideHtml } from './webhook.js';
import {
  listTeamClosedVoucherLoans,
  listTeamReferralPartners,
  mergeClosedLoans,
  getTeamVoucherYtd,
} from './vouchers.js';
import {
  upsertContactTouches,
  upsertCalendarEvents,
  getTodayFeed,
  getLoanEmails,
  getPartnerEmails,
  rematchContactTouches,
  getPastClientsWithTouches,
  getPartnersWithTouches,
  buildMatchIndex,
} from './outlook.js';
import {
  ensurePartnerContactsTable,
  getPartnerContact,
  savePartnerContact,
  createManualPartner,
  updateManualPartner,
  matchPartnerHistory,
  partnerNorm,
  setPartnerNoFollowUp,
} from './partner_contacts.js';
import { listTrackers, saveTrackers, trackerSummaries } from './trackers.js';
import { updateCoBorrowerManual } from './coborrower.js';
import { updateBuyerAgentManual, buyerAgentInfo, logAgentPartnerTouch, setNoRealtor, getNoRealtor } from './buyer_agent.js';
import { updateOccupancyManual, applyVoucherOccupancy } from './occupancy.js';
import {
  listPartnerExclusions,
  addPartnerExclusion,
  deletePartnerExclusion,
  loadPartnerExclusionSet,
  filterExcludedPartners,
  seedDefaultPartnerExclusions,
} from './partner_exclusions.js';
import {
  listPartnerNotes,
  addPartnerNote,
  ensurePartnerNotesTable,
} from './partner_notes.js';
import {
  listTodos,
  createTodo,
  updateTodo,
  deleteTodo,
  toggleTodo,
  searchClients,
} from './todos.js';

let _appHtml = null;
function appHtml() {
  if (_appHtml === null) _appHtml = fillTeam(renderAppRaw());
  return _appHtml;
}
const renderApp = appHtml;

let _classicHtml = null;
function classicHtml() {
  if (_classicHtml === null) _classicHtml = fillTeam(renderClassicRaw());
  return _classicHtml;
}

function json(data, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set('Content-Type', 'application/json');
  headers.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { ...init, headers });
}

function requireUser(user) {
  if (!user) return json({ error: 'Unauthorized' }, { status: 401 });
  return null;
}

/** Tiny claim page for OAuth login_ticket (same-site cookie establish). */
function renderLoginTicketClaimPage(ticket) {
  const ticketJson = JSON.stringify(ticket);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Signing in…</title>
<style>
  body{font-family:system-ui,-apple-system,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;background:#08384F;color:#e2e8f0}
  .box{text-align:center;padding:2rem;max-width:28rem}
  .err{color:#f87171;margin-top:1rem;white-space:pre-wrap}
  .btn{display:inline-block;margin-top:1.25rem;padding:.7rem 1.25rem;border-radius:.5rem;border:0;background:#C0E1FC;color:#08384F;font-weight:600;font-size:1rem;cursor:pointer}
  .btn[hidden]{display:none}
</style>
</head>
<body>
<div class="box">
  <p id="msg">Signing you in…</p>
  <p id="err" class="err" hidden></p>
  <form method="POST" action="/api/auth/establish" id="establishForm">
    <input type="hidden" name="token" id="tokenField" value="">
    <button type="submit" class="btn" id="continueBtn" hidden>Continue to dashboard</button>
  </form>
</div>
<script>
(function () {
  var ticket = ${ticketJson};
  var msg = document.getElementById('msg');
  var errEl = document.getElementById('err');
  var continueBtn = document.getElementById('continueBtn');
  var tokenField = document.getElementById('tokenField');
  var SESSION_KEY = 'mp_session';
  function clearStored() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }
  function succeed(token) {
    tokenField.value = token;
    try { sessionStorage.setItem(SESSION_KEY, token); } catch (e) {}
    try { localStorage.setItem(SESSION_KEY, token); } catch (e) {}
    msg.textContent = 'Signed in. Continue to the dashboard.';
    continueBtn.hidden = false;
    errEl.hidden = true;
    // Go straight to the dashboard; the button stays as a fallback.
    try { document.getElementById('establishForm').submit(); } catch (e) {}
  }
  function fail(t) {
    // Never fall back to a token already in storage: it may be expired.
    clearStored();
    msg.textContent = 'Sign-in failed';
    errEl.hidden = false;
    errEl.textContent = (t || 'Login ticket invalid or expired') + ' \u2014 restarting Microsoft sign-in\u2026';
    continueBtn.hidden = true;
    // Auto-restart once; if it already failed in the last 2 minutes, offer a link instead of looping.
    var last = 0;
    try { last = Number(sessionStorage.getItem('mp_restart') || 0); } catch (e) {}
    if (Date.now() - last > 120000) {
      try { sessionStorage.setItem('mp_restart', String(Date.now())); } catch (e) {}
      setTimeout(function () { location.href = '/api/auth/microsoft/start'; }, 1500);
    } else {
      errEl.textContent = (t || 'Login ticket invalid or expired');
      var a = document.createElement('a');
      a.href = '/api/auth/microsoft/start'; a.className = 'btn'; a.textContent = 'Sign in with Microsoft again';
      errEl.parentNode.appendChild(a);
    }
  }
  // Always claim the fresh ticket from this sign-in (it replaces any stored token).
  fetch('/api/auth/claim', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticket: ticket })
  }).then(function (r) {
    return r.json().then(function (j) {
      if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
      if (!j || !j.token) { fail('No session token returned'); return; }
      succeed(j.token);
    });
  }).catch(function (e) {
    fail(e && e.message ? e.message : String(e));
  });
})();
</script>
</body>
</html>`;
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch (_) {
    return null;
  }
}

/** Daily cron + page load: link team Closed Loans to vouchers created since the last run. */
/** Post-close to-dos (First Payment Email); throttled when called from page loads. */
async function runPostCloseTodos(env, { throttleMinutes = 0 } = {}) {
  if (throttleMinutes > 0) {
    try {
      const last = await getMeta(env.DB, 'post_close_todos_last');
      if (last && Date.now() - Date.parse(last) < throttleMinutes * 60000) return { skipped: true };
    } catch (_) { /* run */ }
  }
  try { await ensureVoucherClosedLoans(env); } catch (_) { /* non-fatal */ }
  const { rows } = await closedRowsWithTruth(env);
  const r = await syncFirstPaymentTodos(env.DB, rows);
  try { await setMeta(env.DB, 'post_close_todos_last', new Date().toISOString()); } catch (_) { /* non-fatal */ }
  return r;
}

async function runVoucherAutoLink(env) {
  if (!env.DB || !env.VOUCHERS_DB) return { ok: false, error: 'bindings missing' };
  let stubs = null;
  try { stubs = await ensureVoucherClosedLoans(env); } catch (e) { stubs = { error: e && e.message }; }
  const { closed, rows, auto: r } = await closedRowsWithTruth(env);
  let todos = null;
  try { todos = await syncFirstPaymentTodos(env.DB, rows); } catch (e) { todos = { error: e && e.message }; }
  const vals = Object.values(r.status);
  const summary = {
    at: new Date().toISOString(),
    closed: closed.length,
    linked: vals.filter((x) => x.status === 'linked').length,
    unlinked: vals.filter((x) => x.status !== 'linked').length,
    created: r.created.length,
    first_payment_todos_created: todos && todos.created ? todos.created.length : 0,
    voucher_stubs: stubs,
  };
  try { await setMeta(env.DB, 'voucher_autolink_last', JSON.stringify(summary)); } catch (_) { /* non-fatal */ }
  return { ok: true, ...summary };
}

export default {
  async scheduled(event, env, ctx) {
    configureTeam(env);
    ctx.waitUntil(runVoucherAutoLink(env).catch((e) => console.log('voucher autolink cron failed', e && e.message)));
  },

  async fetch(request, env) {
    configureTeam(env);
    const url = new URL(request.url);
    const path = url.pathname;

    // --- Zapier webhook (no Microsoft session) ---
    if (path === '/api/webhooks/zapier') {
      if (request.method === 'GET') {
        return new Response(mappingGuideHtml(), {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }
      if (request.method === 'POST') {
        return handleZapierWebhook(request, env);
      }
      return json({ error: 'Method not allowed' }, { status: 405 });
    }

    // --- Auth ---

    // --- Outlook sync (secret header; not session auth) ---
    if (path === '/api/sync/outlook' && request.method === 'POST') {
      const secret = env.OUTLOOK_SYNC_SECRET;
      if (!secret) return json({ error: 'OUTLOOK_SYNC_SECRET not configured' }, { status: 503 });
      const hdr = request.headers.get('X-Outlook-Sync-Secret') || '';
      if (hdr !== secret) return json({ error: 'Unauthorized' }, { status: 401 });
      let body;
      try { body = await request.json(); } catch { return json({ error: 'Invalid JSON' }, { status: 400 }); }
      const touches = Array.isArray(body?.touches) ? body.touches : [];
      const events = Array.isArray(body?.events) ? body.events : [];
      const touchResult = touches.length ? await upsertContactTouches(env, touches) : { upserted: 0, matched: {}, total: 0 };
      const eventResult = events.length ? await upsertCalendarEvents(env, events) : { upserted: 0, total: 0 };
      let calendar_closings = null;
      try { calendar_closings = await deriveCalendarClosings(env); } catch (e) { calendar_closings = { error: e && e.message }; }
      return json({ ok: true, touches: touchResult, events: eventResult, calendar_closings });
    }


    // --- Morning external jobs (same secret as Outlook sync; never sends email) ---
    if (path === '/api/sync/smart-alerts' && request.method === 'POST') {
      const secret = env.OUTLOOK_SYNC_SECRET;
      if (!secret) return json({ error: 'OUTLOOK_SYNC_SECRET not configured' }, { status: 503 });
      if (request.headers.get('X-Outlook-Sync-Secret') !== secret) return json({ error: 'Unauthorized' }, { status: 401 });
      let body = {};
      try { body = await request.json(); } catch (_) { body = {}; }
      let alerts = Array.isArray(body.alerts) ? body.alerts.slice() : [];
      let structured = null;
      let calendar_closings = null;
      try { calendar_closings = await deriveCalendarClosings(env); } catch (e) { calendar_closings = { error: e && e.message }; }
      if (body.run_structured) {
        try { structured = await buildStructuredSmartAlerts(env); alerts = alerts.concat(structured); }
        catch (e) { structured = { error: e && e.message }; }
      }
      const prune = Array.isArray(body.prune) ? body.prune.map(String).filter((x) => /^sa:[a-z_]+:$/.test(x)).slice(0, 10) : [];
      const result = await upsertSmartAlerts(env.DB, alerts, { refresh: body.refresh !== false, prune });
      return json({ ok: true, ...result, structured_count: Array.isArray(structured) ? structured.length : 0, structured_error: structured && structured.error ? structured.error : null, calendar_closings });
    }
    if (path === '/api/sync/rates' && request.method === 'POST') {
      const secret = env.OUTLOOK_SYNC_SECRET;
      if (!secret) return json({ error: 'OUTLOOK_SYNC_SECRET not configured' }, { status: 503 });
      if (request.headers.get('X-Outlook-Sync-Secret') !== secret) return json({ error: 'Unauthorized' }, { status: 401 });
      let body = {};
      try { body = await request.json(); } catch (_) { body = {}; }
      if (body.action === 'candidates') return json(await refiCandidates(env));
      if (body.action === 'apply') return json(await applyRefiRun(env, body));
      return json({ error: 'action must be candidates or apply' }, { status: 400 });
    }
    if (path === '/api/sync/birthdays' && request.method === 'POST') {
      const secret = env.OUTLOOK_SYNC_SECRET;
      if (!secret) return json({ error: 'OUTLOOK_SYNC_SECRET not configured' }, { status: 503 });
      if (request.headers.get('X-Outlook-Sync-Secret') !== secret) return json({ error: 'Unauthorized' }, { status: 401 });
      let body = {};
      try { body = await request.json(); } catch (_) { body = {}; }
      const result = await runBirthdaySync(env, { contacts: body.contacts || [] });
      return json({ ok: true, ...result });
    }
    if (path === '/api/sync/post-close' && request.method === 'POST') {
      const secret = env.OUTLOOK_SYNC_SECRET;
      if (!secret) return json({ error: 'OUTLOOK_SYNC_SECRET not configured' }, { status: 503 });
      if (request.headers.get('X-Outlook-Sync-Secret') !== secret) return json({ error: 'Unauthorized' }, { status: 401 });
      const result = await runPostCloseTodos(env, { throttleMinutes: 0 });
      return json({ ok: true, post_close: result });
    }
    if (path === '/api/sync/realtor-updates' && request.method === 'POST') {
      const secret = env.OUTLOOK_SYNC_SECRET;
      if (!secret) return json({ error: 'OUTLOOK_SYNC_SECRET not configured' }, { status: 503 });
      if (request.headers.get('X-Outlook-Sync-Secret') !== secret) return json({ error: 'Unauthorized' }, { status: 401 });
      let body = {};
      try { body = await request.json(); } catch (_) { body = {}; }
      if (body.action === 'candidates') return json(await realtorCandidates(env));
      if (body.action === 'apply') return json(await applyRealtorUpdates(env, body));
      if (body.action === 'milestones') return json(await applyLoanMilestones(env, body));
      return json({ error: 'action must be candidates, apply, or milestones' }, { status: 400 });
    }


    if (path === '/api/auth/config' && request.method === 'GET') {
      return json({
        microsoftConfigured: Boolean(env.AZURE_CLIENT_ID),
        devBypass: env.ENVIRONMENT === 'development' && Boolean(env.DEV_BYPASS_USER),
        allowedEmails: String(env.ALLOWED_EMAILS || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
    }

    // Create Outlook Draft popup: one-time capability URL from POST /api/graph-draft (no session cookie needed in the popup).
    const gdStart = path.match(/^\/api\/graph-draft\/start\/([A-Za-z0-9_-]{10,40})$/);
    if (gdStart && request.method === 'GET') {
      return startGraphDraft(request, env, gdStart[1]);
    }

    if (path === '/api/auth/microsoft/start') {
      return startMicrosoftLogin(request, env);
    }

    if (path === '/api/auth/microsoft/callback' && request.method === 'GET') {
      return handleMicrosoftCallback(request, env);
    }

    if (path === '/api/auth/claim' && request.method === 'POST') {
      return claimLoginTicket(request, env);
    }

    if (path === '/api/auth/establish' && request.method === 'POST') {
      return establishSessionHtml(request, env, renderApp);
    }

    if (path === '/api/auth/dev-bypass' && request.method === 'POST') {
      return handleDevBypassLogin(request, env);
    }

    if (path === '/api/logout' && request.method === 'POST') {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': clearSessionCookieHeader(),
        },
      });
    }

    if (path === '/api/me' && request.method === 'GET') {
      const user = await getSessionUser(request, env);
      if (!user) return json({ error: 'Unauthorized' }, { status: 401 });
      if (
        env.ENVIRONMENT === 'development' &&
        env.DEV_BYPASS_USER &&
        !(request.headers.get('Cookie') || '').includes('mp_session')
      ) {
        const token = await createSessionToken(env.SESSION_SECRET, user);
        return new Response(
          JSON.stringify({ email: user.email, name: user.name, role: user.role }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store',
              'Set-Cookie': sessionCookieHeader(token),
            },
          }
        );
      }
      return json({ email: user.email, name: user.name, role: user.role });
    }

    // --- Authenticated APIs ---
    if (path.startsWith('/api/')) {
      const user = await getSessionUser(request, env);
      const denied = requireUser(user);
      if (denied) return denied;

      if (path.startsWith('/api/crm/')) {
        const crmRes = await handleCrm(request, env, user, url, path);
        if (crmRes) return crmRes;
      }

      if (path === '/api/summary' && request.method === 'GET') {
        return json(await getSummary(env.DB));
      }

      if (path === '/api/weekly-tracker' && request.method === 'GET') {
        return json(await getWeeklyTracker(env, { week: url.searchParams.get('week') }));
      }
      if (path === '/api/weekly-tracker/scorecard' && request.method === 'GET') {
        return json(await getWeeklyScorecard(env, { refresh: url.searchParams.get('refresh') === '1' }));
      }
      if (path === '/api/weekly-tracker/history' && request.method === 'GET') {
        return json(await getWeeklyHistory(env, { weeks: url.searchParams.get('weeks') }));
      }
      if (path === '/api/weekly-tracker/suggestions/deny' && request.method === 'POST') {
        const body = (await readJsonBody(request)) || {};
        const r = await denyWeeklySuggestion(env, body, user);
        if (!r.ok) return json({ error: r.error }, { status: 400 });
        return json(r);
      }
      if (path === '/api/weekly-tracker/suggestions/deny' && request.method === 'DELETE') {
        const body = (await readJsonBody(request)) || {};
        const r = await undenyWeeklySuggestion(env, body);
        if (!r.ok) return json({ error: r.error }, { status: 400 });
        return json(r);
      }
      if (path === '/api/weekly-tracker/goals' && request.method === 'PUT') {
        const body = (await readJsonBody(request)) || {};
        const r = await saveWeeklyGoals(env, body, user);
        if (!r.ok) return json({ error: r.error }, { status: 400 });
        return json(r);
      }
      if (path === '/api/weekly-tracker/entries' && request.method === 'POST') {
        const body = (await readJsonBody(request)) || {};
        if (body.decrement) {
          const r = await decrementWeeklyCell(env, body);
          if (!r.ok) return json({ error: r.error }, { status: r.status || 400 });
          return json(r);
        }
        const r = await addWeeklyEntry(env, body, user);
        if (!r.ok) return json({ error: r.error }, { status: r.status || 400 });
        return json(r, { status: 201 });
      }
      const wtEntry = path.match(/^\/api\/weekly-tracker\/entries\/(\d+)$/);
      if (wtEntry) {
        const eid = Number(wtEntry[1]);
        if (request.method === 'PATCH' || request.method === 'PUT') {
          const body = (await readJsonBody(request)) || {};
          const r = await updateWeeklyEntry(env, eid, body, user);
          if (!r.ok) return json({ error: r.error }, { status: r.status || 400 });
          return json(r);
        }
        if (request.method === 'DELETE') {
          const r = await deleteWeeklyEntry(env, eid, user);
          if (!r.ok) return json({ error: r.error }, { status: r.status || 404 });
          return json(r);
        }
      }

      if (path === '/api/loans' && request.method === 'GET') {
        const tab = url.searchParams.get('tab') || 'applications';
        const q = url.searchParams.get('q') || '';
        if (tab === 'closed') {
          try { await ensureVoucherClosedLoans(env); } catch (_) { /* non-fatal */ }
        }
        const arive = await getLoans(env.DB, { tab, q, limit: tab === 'closed' ? 500 : 200 });
        // CRM filter fields (manual > Arive here; closed rows get voucher values in mergeClosedLoans)
        for (const L of arive.loans || []) Object.assign(L, effectiveTerms(L, null));
        const aliases = await loadPartnerAliases(env.DB);
        for (const L of arive.loans || []) if (L.referral_name) L.referral_name = canonPartner(L.referral_name, aliases);
        if ((tab === 'loan_setup' || tab === 'in_process') && arive && Array.isArray(arive.loans) && arive.loans.length) {
          const sums = await trackerSummaries(env.DB, arive.loans.map((L) => L.id));
          for (const L of arive.loans) L.tracker_summary = sums[L.id] || { done: 0, started: 0, total: 8, done_names: [] };
        }
        // Closed Loans: merge read-only voucher-funded loan-officer loans when VOUCHERS_DB is bound
        if (tab === 'closed' && env.VOUCHERS_DB) {
          const v = await listTeamClosedVoucherLoans(env.VOUCHERS_DB, { q });
          for (const L of v.loans || []) if (L.referral_name) L.referral_name = canonPartner(L.referral_name, aliases);
          // Auto-link closed Arive loans to their voucher on every load (vouchers created later link here)
          const allV = await listTeamVouchersAll(env.VOUCHERS_DB);
          for (const L of allV) if (L.referral_name) L.referral_name = canonPartner(L.referral_name, aliases);
          let auto = { links: await listLoanVoucherLinks(env.DB), status: {}, created: [] };
          try {
            const closedAllForLink = String(q || '').trim() ? ((await getLoans(env.DB, { tab: 'closed', limit: 500 })).loans || []) : (arive.loans || []);
            auto = await autoLinkClosedLoans(env.DB, closedAllForLink, allV);
          } catch (_) { /* fall back to saved links */ }
          try { await attachCalendarClosings(env.DB, arive.loans || []); } catch (_) { /* non-fatal */ }
          const merged = mergeClosedLoans(arive.loans || [], v.loans || [], auto.links, { allVouchers: allV, status: auto.status });
          const deduped = dedupeClosedBoardLoans(merged, auto.links);
          let postClose = null;
          try {
            try { await ensureVoucherClosedLoans(env); } catch (_) { /* non-fatal */ }
            const truthRows = mergeClosedLoans(String(q || '').trim() ? ((await getLoans(env.DB, { tab: 'closed', limit: 500 })).loans || []) : (arive.loans || []), [], auto.links, { allVouchers: allV, status: auto.status });
            postClose = await syncFirstPaymentTodos(env.DB, truthRows);
            try { await setMeta(env.DB, 'post_close_todos_last', new Date().toISOString()); } catch (_) { /* ignore */ }
          } catch (_) { postClose = null; }
          const ariveRows = deduped.loans.filter((x) => x.id && x.source !== 'voucher');
          let voucher_ytd = null;
          try { voucher_ytd = await getTeamVoucherYtd(env.VOUCHERS_DB); } catch (_) { voucher_ytd = null; }
          return json({
            voucher_ytd,
            voucher_linked_count: ariveRows.filter((x) => x.source === 'arive+voucher').length,
            voucher_unlinked_count: ariveRows.filter((x) => x.source !== 'arive+voucher').length,
            auto_linked_now: auto.created.length,
            first_payment_todos_created: postClose && postClose.created ? postClose.created.length : 0,
            ...arive,
            loans: deduped.loans,
            total: deduped.total,
            closed_board_total: deduped.total,
            hidden_stub_count: deduped.hidden_count,
            arive_loan_count: deduped.arive_count,
            stub_loan_count: deduped.stub_count,
            voucher_merged: true,
            voucher_count: (v.loans || []).length,
            arive_count: (arive.loans || []).length,
          });
        }
        return json(arive);
      }

      // Search across ALL board tabs (+ read-only voucher closed loans not already linked to an Arive loan)
      if (path === '/api/loans/search' && request.method === 'GET') {
        const q = url.searchParams.get('q') || '';
        const res = await searchAllLoans(env.DB, q);
        const aliases = await loadPartnerAliases(env.DB);
        for (const L of res.loans) if (L.referral_name) L.referral_name = canonPartner(L.referral_name, aliases);
        let vouchers = [];
        if (env.VOUCHERS_DB && String(q).trim().length >= 2) {
          try {
            const qq = String(q).trim().toLowerCase();
            const v = await listTeamClosedVoucherLoans(env.VOUCHERS_DB, { q, limit: 60 });
            // Borrower-name matches only (the voucher query also matches referral names)
            const vMatch = (v.loans || []).filter((x) => String(x.borrower_name || '').toLowerCase().includes(qq) || String(x.voucher_id) === qq);
            const closedAll = (await getLoans(env.DB, { tab: 'closed', limit: 500 })).loans || [];
            const links = await listLoanVoucherLinks(env.DB);
            // Drop voucher rows already linked to an Arive closed loan (same links as Closed Loans)
            const merged = mergeClosedLoans(closedAll, vMatch, links);
            vouchers = merged.filter((x) => x.source === 'voucher').map((x) => ({ ...x, effective_tab: 'closed', referral_name: canonPartner(x.referral_name, aliases) }));
          } catch (_) { vouchers = []; }
        }
        return json({ q: res.q, loans: [...res.loans, ...vouchers], arive_count: res.loans.length, voucher_count: vouchers.length });
      }

      // Read-only voucher dashboard data (the team loan officer)
      if (path === '/api/vouchers/closed' && request.method === 'GET') {
        if (!env.VOUCHERS_DB) return json({ loans: [], available: false, error: 'VOUCHERS_DB not bound' });
        const q = url.searchParams.get('q') || '';
        const vc = await listTeamClosedVoucherLoans(env.VOUCHERS_DB, { q });
        const aliasesV = await loadPartnerAliases(env.DB);
        for (const L of vc.loans || []) if (L.referral_name) L.referral_name = canonPartner(L.referral_name, aliasesV);
        return json(vc);
      }
      if (path === '/api/vouchers/partners' && request.method === 'GET') {
        if (!env.VOUCHERS_DB) return json({ partners: [], available: false, error: 'VOUCHERS_DB not bound' });
        const q = url.searchParams.get('q') || '';
        // Same partner list as the Partners page: aliases merged, manual partners included, exclusions applied
        const idx = await buildMatchIndex(env);
        const qq = String(q || '').trim().toLowerCase();
        let partners = idx.partners.map((p) => ({
          partner_name: p.name,
          referral_count: p.referral_count || 0,
          closed_count: p.closed_count || 0,
          closed_volume: Number(p.closed_volume) || 0,
          last_closing_date: p.last_closing_date || null,
          last_referral_date: p.last_closing_date || null,
          alias_names: p.alias_names || [],
          is_manual: !!p.is_manual,
          no_follow_up: !!p.no_follow_up,
        }));
        if (qq) partners = partners.filter((p) => [p.partner_name].concat(p.alias_names).join(' ').toLowerCase().includes(qq));
        partners.sort((a, b) => (b.closed_volume - a.closed_volume) || (b.closed_count - a.closed_count) || String(a.partner_name).localeCompare(String(b.partner_name)));
        return json({ partners, count: partners.length, available: true, excluded_filtered: true, aliases_applied: true });
      }

      if (path === '/api/outlook/today' && request.method === 'GET') {
        const feed = await getTodayFeed(env);
        try { feed.voucher_ytd = env.VOUCHERS_DB ? await getTeamVoucherYtd(env.VOUCHERS_DB) : null; } catch (_) { feed.voucher_ytd = null; }
        return json(feed);
      }
      if (path === '/api/outlook/clients' && request.method === 'GET') {
        const q = url.searchParams.get('q') || '';
        return json(await getPastClientsWithTouches(env, { q }));
      }
      if (path === '/api/outlook/partners' && request.method === 'GET') {
        const q = url.searchParams.get('q') || '';
        return json(await getPartnersWithTouches(env, { q }));
      }
      if (path === '/api/outlook/rematch' && request.method === 'POST') {
        const result = await rematchContactTouches(env);
        return json(result);
      }

      // Partner detail: emails + notes (name via query)
      if (path === '/api/partners/emails' && request.method === 'GET') {
        const name = url.searchParams.get('name') || '';
        const limit = url.searchParams.get('limit');
        const offset = url.searchParams.get('offset');
        const result = await getPartnerEmails(env, name, {
          limit: limit != null ? Number(limit) : 10,
          offset: offset != null ? Number(offset) : 0,
        });
        if (result.error) return json({ error: result.error }, { status: 400 });
        return json(result);
      }
      // Partner drawer → Loans: every loan tied to this partner (referral name + aliases), grouped by status
      if (path === '/api/partners/loans' && request.method === 'GET') {
        const result = await getPartnerLoans(env, url.searchParams.get('name') || '');
        if (result.error) return json({ error: result.error }, { status: 400 });
        return json(result);
      }
      if (path === '/api/partners/notes' && request.method === 'GET') {
        const name = url.searchParams.get('name') || '';
        if (!String(name).trim()) return json({ error: 'name required' }, { status: 400 });
        await ensurePartnerNotesTable(env.DB);
        const alN = await loadPartnerAliases(env.DB);
        const cN = canonPartner(name, alN);
        let notesN = await listPartnerNotes(env.DB, cN);
        for (const a of (alN.byCanon[partnerNorm(cN)] || [])) notesN = notesN.concat(await listPartnerNotes(env.DB, a));
        notesN.sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)));
        return json({ partner_name: cN, notes: notesN });
      }
      if (path === '/api/partners/notes' && request.method === 'POST') {
        const body = await readJsonBody(request);
        const result = await addPartnerNote(env.DB, {
          partnerName: canonPartner(body && (body.partner_name || body.partnerName || body.name), await loadPartnerAliases(env.DB)),
          body: body && body.body,
          authorEmail: user.email,
        });
        if (!result.ok) return json({ error: result.error }, { status: 400 });
        return json(result, { status: 201 });
      }

      // Partner contact info (email/phone) + manual partners — company D1 only
      if (path === '/api/partners/contact' && request.method === 'GET') {
        const name = url.searchParams.get('name') || '';
        if (!String(name).trim()) return json({ error: 'name required' }, { status: 400 });
        await ensurePartnerContactsTable(env.DB);
        const cC = canonPartner(name, await loadPartnerAliases(env.DB));
        return json({ partner_name: cC, contact: await getPartnerContact(env.DB, cC) });
      }
      if (path === '/api/partners/contact' && (request.method === 'POST' || request.method === 'PUT')) {
        const body = (await readJsonBody(request)) || {};
        const name = canonPartner(String(body.name || body.partner_name || '').trim(), await loadPartnerAliases(env.DB));
        let renamed = null;
        if (body.old_name || body.company !== undefined) {
          const existing = await getPartnerContact(env.DB, body.old_name || name);
          if (existing && existing.is_manual) {
            const idx = await buildMatchIndex(env);
            const norms = new Set(idx.partners.filter((p) => !p.is_manual).map((p) => partnerNorm(p.name)));
            const r = await updateManualPartner(env.DB, { old_name: existing.name, name: name || existing.name, company: body.company }, user.email, norms);
            if (!r.ok) return json({ error: r.error }, { status: 400 });
            renamed = r.contact;
          }
        }
        const saveName = renamed ? renamed.name : name;
        const result = await savePartnerContact(env.DB, { ...body, name: saveName }, user.email);
        if (!result.ok) return json({ error: result.error }, { status: 400 });
        const matched = await matchPartnerHistory(env.DB, result.contact.name, result.contact.emails);
        return json({ ok: true, contact: result.contact, matched });
      }
      // Logged partner calls / texts (count as touches)
      if (path === '/api/partners/activity' && request.method === 'GET') {
        const name = canonPartner(String(url.searchParams.get('name') || '').trim(), await loadPartnerAliases(env.DB));
        if (!name) return json({ error: 'name required' }, { status: 400 });
        return json({ partner_name: name, activity: await listPartnerActivity(env.DB, name) });
      }
      if (path === '/api/partners/activity' && request.method === 'POST') {
        const body = (await readJsonBody(request)) || {};
        const name = canonPartner(String(body.name || body.partner_name || '').trim(), await loadPartnerAliases(env.DB));
        const r = await addPartnerActivity(env.DB, { partnerName: name, kind: body.kind, date: body.date, note: body.note }, user.email);
        if (!r.ok) return json({ error: r.error }, { status: 400 });
        return json({ ok: true, activity: await listPartnerActivity(env.DB, name) }, { status: 201 });
      }
      const actMatch = path.match(/^\/api\/partners\/activity\/(\d+)$/);
      if (actMatch && request.method === 'DELETE') {
        return json(await deletePartnerActivity(env.DB, actMatch[1]));
      }

      // Per-partner No Follow-Up flag (keeps partner listed + counted, never Going Cold / Today)
      if (path === '/api/partners/follow-up' && (request.method === 'POST' || request.method === 'PUT')) {
        const body = (await readJsonBody(request)) || {};
        const name = canonPartner(String(body.name || body.partner_name || '').trim(), await loadPartnerAliases(env.DB));
        if (!name) return json({ error: 'name required' }, { status: 400 });
        const result = await setPartnerNoFollowUp(env.DB, name, !!body.no_follow_up, user.email);
        if (!result.ok) return json({ error: result.error }, { status: 400 });
        return json({ ok: true, contact: result.contact });
      }
      if (path === '/api/partners' && request.method === 'POST') {
        const body = (await readJsonBody(request)) || {};
        const idx = await buildMatchIndex(env);
        const norms = new Set(idx.partners.filter((p) => !p.is_manual).map((p) => partnerNorm(p.name)));
        const result = await createManualPartner(env.DB, body, user.email, norms);
        if (!result.ok) return json({ error: result.error }, { status: 400 });
        let note = null;
        const notesBody = String(body.notes || '').trim();
        if (notesBody) {
          await ensurePartnerNotesTable(env.DB);
          note = await addPartnerNote(env.DB, { partnerName: result.contact.name, body: notesBody, authorEmail: user.email });
        }
        const matched = await matchPartnerHistory(env.DB, result.contact.name, result.contact.emails);
        return json({ ok: true, contact: result.contact, matched_voucher: result.matched_voucher, note_saved: !!(note && note.ok), matched }, { status: 201 });
      }


      // Partner exclusion list (editable; hides non-partners from Partners / Going Cold)
      if (path === '/api/partner-exclusions' && request.method === 'GET') {
        await seedDefaultPartnerExclusions(env.DB, { createdBy: user.email });
        return json({ exclusions: await listPartnerExclusions(env.DB) });
      }
      if (path === '/api/partner-exclusions' && request.method === 'POST') {
        const body = await readJsonBody(request);
        const result = await addPartnerExclusion(env.DB, {
          name: body && body.name,
          reason: body && body.reason,
          createdBy: user.email,
        });
        if (!result.ok) return json({ error: result.error }, { status: 400 });
        return json(result, { status: 201 });
      }
      const exclMatch = path.match(/^\/api\/partner-exclusions\/(\d+)$/);
      if (exclMatch && request.method === 'DELETE') {
        const result = await deletePartnerExclusion(env.DB, Number(exclMatch[1]));
        if (!result.ok) return json({ error: result.error }, { status: result.error === 'Not found' ? 404 : 400 });
        return json(result);
      }

      // Employee / ignore list: never matched as loan, client, or partner contacts
      if (path === '/api/contact-ignore' && request.method === 'GET') {
        return json({ ignore: await listContactIgnore(env.DB) });
      }
      if (path === '/api/contact-ignore' && request.method === 'POST') {
        const body = (await readJsonBody(request)) || {};
        const result = await addContactIgnore(env.DB, { kind: body.kind, value: body.value, reason: body.reason }, user.email);
        if (!result.ok) return json({ error: result.error }, { status: 400 });
        return json({ ok: true, ignore: await listContactIgnore(env.DB) }, { status: 201 });
      }
      const ignMatch = path.match(/^\/api\/contact-ignore\/(\d+)$/);
      if (ignMatch && request.method === 'DELETE') {
        await removeContactIgnore(env.DB, ignMatch[1]);
        return json({ ok: true });
      }

      // Client type-ahead (pipeline loans + past clients) for to-do tagging
      if (path === '/api/clients/search' && request.method === 'GET') {
        return json(await searchClients(env, url.searchParams.get('q') || ''));
      }

      // To-Dos (persistent team tasks)
      if (path === '/api/todos' && request.method === 'GET') {
        try { await runPostCloseTodos(env, { throttleMinutes: 10 }); } catch (_) { /* non-fatal */ }
        try { await syncBirthdayTodos(env.DB); } catch (_) { /* non-fatal */ }
        const includeDone = url.searchParams.get('include_done') !== '0';
        let smart_alerts = [];
        try { smart_alerts = await listOpenSmartAlerts(env.DB); } catch (_) { smart_alerts = []; }
        let rates = [];
        try { rates = await latestRates(env.DB); } catch (_) { rates = []; }
        let realtor_updates = [];
        let missing_buyer_agents = [];
        try { realtor_updates = await listRealtorUpdates(env.DB); } catch (_) { realtor_updates = []; }
        try { missing_buyer_agents = await listMissingBuyerAgents(env.DB); } catch (_) { missing_buyer_agents = []; }
        return json({ todos: await listTodos(env.DB, { includeDone }), smart_alerts, rates, realtor_updates, missing_buyer_agents });
      }
      if (path === '/api/todos' && request.method === 'POST') {
        const body = await readJsonBody(request);
        const result = await createTodo(env.DB, {
          text: body && body.text,
          owner: body && body.owner,
          due_date: body && (body.due_date || body.dueDate),
          loan_id: body && (body.loan_id || body.loanId),
          client_name: body && (body.client_name || body.clientName),
          client_ref: body && (body.client_ref || body.clientRef),
          created_by: user.email,
        });
        if (!result.ok) return json({ error: result.error }, { status: 400 });
        return json(result, { status: 201 });
      }
      // Remind Me Later (loan person or partner). Creates a dated to-do; never sends anything.
      if (path === '/api/reminders' && request.method === 'POST') {
        const r = await createReminder(env.DB, (await readJsonBody(request)) || {}, user.email);
        if (!r.ok) return json({ error: r.error }, { status: r.error === 'Loan not found' ? 404 : 400 });
        return json(r, { status: 201 });
      }
      const remMatch = path.match(/^\/api\/reminders\/(\d+)$/);
      if (remMatch && request.method === 'PATCH') {
        const r = await updateReminder(env.DB, Number(remMatch[1]), (await readJsonBody(request)) || {});
        if (!r.ok) return json({ error: r.error }, { status: r.error === 'Not found' ? 404 : 400 });
        return json(r);
      }
      if (remMatch && request.method === 'DELETE') {
        const r = await deleteReminder(env.DB, Number(remMatch[1]));
        if (!r.ok) return json({ error: r.error }, { status: 404 });
        return json(r);
      }
      // Loan Updates (Today): last 7 days, newest first, capped; dead loans left out.
      const luNote = path.match(/^\/api\/loan-updates\/note\/(\d+)$/);
      if (luNote && request.method === 'GET') {
        const r = await getLoanUpdateNote(env.DB, Number(luNote[1]));
        return r.ok ? json(r) : json({ error: r.error }, { status: 404 });
      }
      if (path === '/api/loan-updates' && request.method === 'GET') {
        const f = url.searchParams.get('filter');
        return json(await listLoanUpdates(env.DB, { filter: ['stage', 'notes', 'needs', 'emails'].includes(f) ? f : 'all', offset: url.searchParams.get('offset') || 0, limit: 30 }));
      }
      const todoDismiss = path.match(/^\/api\/todos\/(\d+)\/dismiss$/);
      if (todoDismiss && request.method === 'POST') {
        const result = await dismissSmartAlert(env.DB, Number(todoDismiss[1]));
        if (!result.ok) return json({ error: result.error }, { status: 404 });
        return json(result);
      }
      const ruDismiss = path.match(/^\/api\/realtor-updates\/(\d+)\/dismiss$/);
      if (ruDismiss && request.method === 'POST') {
        const result = await dismissRealtorUpdate(env.DB, Number(ruDismiss[1]));
        if (!result.ok) return json({ error: result.error }, { status: 404 });
        return json(result);
      }
      const ruPers = path.match(/^\/api\/realtor-updates\/(\d+)\/personalize$/);
      if (ruPers && request.method === 'POST') {
        const id = Number(ruPers[1]);
        const body = await readJsonBody(request);
        if (body && 'personal_note' in body) {
          const saved = await saveRealtorNote(env.DB, id, body.personal_note, user.email);
          if (!saved.ok) return json({ error: saved.error }, { status: saved.error === 'Draft not found' ? 404 : 400 });
        }
        const draft = await getDraftRow(env.DB, id);
        if (!draft) return json({ error: 'Draft not found' }, { status: 404 });
        const note = (body && body.personal_note != null ? body.personal_note : draft.personal_note) || '';
        if (!String(note).trim()) return json({ error: 'Add a personal note first, then click Personalize.' }, { status: 400 });
        const cap = await bumpRealtorPersonalizeCount(env.DB, id, user.email);
        if (!cap.ok) return json({ error: cap.error }, { status: 429 });
        const first = String(draft.realtor_name || '').trim().split(/\s+/)[0] || '';
        const r = await personalizeRealtorEmail(env.AI, { text: draft.body, notes: note, realtorFirst: first });
        if (!r.ok) return json({ error: r.error, draft: await getDraftRow(env.DB, id) }, { status: 400 });
        return json({ ok: true, text: r.text, model: r.model, warning: r.warning || null, draft: await getDraftRow(env.DB, id), remaining: cap.remaining });
      }
      const ruPatch = path.match(/^\/api\/realtor-updates\/(\d+)$/);
      if (ruPatch && request.method === 'PATCH') {
        const id = Number(ruPatch[1]);
        const body = await readJsonBody(request) || {};
        if ('personal_note' in body) {
          const r = await saveRealtorNote(env.DB, id, body.personal_note, user.email);
          if (!r.ok) return json({ error: r.error }, { status: r.error === 'Draft not found' ? 404 : 400 });
          return json(r);
        }
        if ('use_personalized' in body) {
          const r = await setRealtorUsePersonalized(env.DB, id, { use: !!body.use_personalized, text: body.personalized_body || body.text });
          if (!r.ok) return json({ error: r.error }, { status: r.error === 'Draft not found' ? 404 : 400 });
          return json(r);
        }
        return json({ error: 'Nothing to update' }, { status: 400 });
      }
      const todoMatch = path.match(/^\/api\/todos\/(\d+)(\/toggle)?$/);
      if (todoMatch) {
        const todoId = Number(todoMatch[1]);
        if (todoMatch[2] && request.method === 'POST') {
          const result = await toggleTodo(env.DB, todoId);
          if (!result.ok) return json({ error: result.error }, { status: result.error === 'Not found' ? 404 : 400 });
          await syncPostcloseEntries(env.DB);
          return json(result);
        }
        if (request.method === 'PATCH') {
          const body = await readJsonBody(request);
          const result = await updateTodo(env.DB, todoId, body || {});
          if (!result.ok) return json({ error: result.error }, { status: result.error === 'Not found' ? 404 : 400 });
          await syncPostcloseEntries(env.DB);
          return json(result);
        }
        if (request.method === 'DELETE') {
          const result = await deleteTodo(env.DB, todoId);
          if (!result.ok) return json({ error: result.error }, { status: 404 });
          await syncPostcloseEntries(env.DB);
          return json(result);
        }
      }

      if (path === '/api/pipeline' && request.method === 'GET') {
        const q = url.searchParams.get('q') || '';
        return json(await getPipelineBoard(env.DB, { q }));
      }

      // Manual Add Loan by Arive ID (upsert / undelete stub; no Arive API enrichment)
      if (path === '/api/loans' && request.method === 'POST') {
        const body = await readJsonBody(request);
        const ariveLoanId =
          (body && (body.arive_loan_id || body.ariveLoanId || body.loanId)) || '';
        const result = await addManualLoan(env.DB, {
          ariveLoanId,
          borrowerName: body && (body.borrower_name || body.borrowerName),
          borrowerEmail: body && (body.borrower_email || body.borrowerEmail),
        });
        if (!result.ok) return json({ error: result.error }, { status: 400 });
        // Log a note for audit trail
        if (result.loan && result.loan.id) {
          await addNote(env.DB, {
            loanId: result.loan.id,
            body:
              result.action === 'inserted'
                ? 'Manually added to tracker (stub — Arive Get Loan Details Forbidden; webhooks can enrich later).'
                : 'Manually re-added / updated on tracker (stub refresh).',
            authorEmail: user.email,
            kind: 'system',
          });
        }
        return json(result, { status: result.action === 'inserted' ? 201 : 200 });
      }

      // Servicer directory
      if (path === '/api/servicers' && request.method === 'GET') {
        const servicers = await listServicers(env.DB);
        // Closed-loan lenders (manual > voucher > Arive) with no directory entry
        let missing_lenders = [];
        try {
          const { rows } = await closedRowsWithTruth(env);
          const counts = new Map();
          for (const r of rows) {
            const l = String(r.lender || '').trim();
            if (!l || findServicer(servicers, l)) continue;
            counts.set(l, (counts.get(l) || 0) + 1);
          }
          missing_lenders = [...counts.entries()].map(([lender, count]) => ({ lender, count })).sort((a, b) => b.count - a.count || a.lender.localeCompare(b.lender));
        } catch (_) { missing_lenders = []; }
        return json({ servicers, missing_lenders });
      }
      if (path === '/api/servicers' && (request.method === 'POST' || request.method === 'PUT')) {
        const r = await upsertServicer(env.DB, (await readJsonBody(request)) || {}, user.email);
        if (!r.ok) return json({ error: r.error }, { status: 400 });
        return json({ ok: true, id: r.id, servicers: await listServicers(env.DB) });
      }
      const svDel = path.match(/^\/api\/servicers\/(\d+)$/);
      if (svDel && request.method === 'DELETE') {
        await deleteServicer(env.DB, svDel[1]);
        return json({ ok: true, servicers: await listServicers(env.DB) });
      }

      // Servicing & First Payment (closed loans)
      const svcRoute = path.match(/^\/api\/loans\/(\d+)\/servicing$/);
      if (svcRoute && (request.method === 'PATCH' || request.method === 'POST')) {
        const lid = Number(svcRoute[1]);
        const loan0 = await getLoanById(env.DB, lid);
        if (!loan0) return json({ error: 'Loan not found' }, { status: 404 });
        const body = (await readJsonBody(request)) || {};
        const r = await updateServicing(env.DB, lid, body, user.email);
        if (!r.ok) return json({ error: r.error }, { status: 400 });
        let todos = null;
        try {
          const { rows } = await closedRowsWithTruth(env);
          todos = await syncFirstPaymentTodos(env.DB, rows.filter((x) => Number(x.id) === lid));
        } catch (_) { todos = null; }
        return json({ ok: true, todos });
      }

      // Text Client: log that Messages was opened with a prefilled text (we cannot confirm it was sent).
      // One INSERT…SELECT, no reads beyond the PK lookup, so CPU stays tiny on the Free plan.
      const tsRoute = path.match(/^\/api\/loans\/(\d+)\/text-started$/);
      if (tsRoute && request.method === 'POST') {
        const body = (await readJsonBody(request)) || {};
        const TO = { borrower: 'Borrower', co_borrower: 'Co-Borrower', both: 'Borrower + Co-Borrower (Group)', agent: 'Buyer’s Agent' };
        let to = TO[String(body.to || 'borrower')] || 'Borrower';
        const agentName = String(body.agent_name || '').replace(/[^\w .,'&\-]/g, '').trim().slice(0, 80);
        if (body.to === 'agent' && agentName) to += ' ' + agentName;
        const tpl = String(body.template || '').replace(/[^\w &'\-]/g, '').trim().slice(0, 40);
        const text = 'Text Started In Messages: ' + to + (tpl && tpl !== 'Blank' ? ' · ' + tpl : '') + ' (send not confirmed).';
        const now = new Date().toISOString();
        const r = await env.DB.prepare(
          `INSERT INTO loan_notes (loan_id, arive_loan_id, body, author_email, created_at, kind)
           SELECT id, arive_loan_id, ?, ?, ?, 'email' FROM loans WHERE id = ? AND (deleted_at IS NULL OR trim(deleted_at) = '')`
        ).bind(text, user.email ? String(user.email).toLowerCase() : null, now, Number(tsRoute[1])).run();
        if (!r.meta || !r.meta.changes) return json({ error: 'Loan not found' }, { status: 404 });
        let partner_logged = false;
        if (body.to === 'agent' && body.agent_partner) {
          try { partner_logged = await logAgentPartnerTouch(env.DB, String(body.agent_partner).slice(0, 160), 'text', 'Text Started In Messages (Buyer’s Agent on loan ' + Number(tsRoute[1]) + ')' + (tpl && tpl !== 'Blank' ? ' · ' + tpl : '') + ' (send not confirmed)', user.email ? String(user.email).toLowerCase() : null); } catch (_) { partner_logged = false; }
        }
        return json({ ok: true, last_action: 'Text Started', last_action_at: now, note: text, partner_logged });
      }

      // Write Email: log that Outlook was opened / the email was copied (send not confirmed). One INSERT…SELECT.
      const esRoute = path.match(/^\/api\/loans\/(\d+)\/email-started$/);
      if (esRoute && request.method === 'POST') {
        const body = (await readJsonBody(request)) || {};
        const esSender = body.sender ? resolveSender(user, body.sender) : null;
        if (body.sender && !esSender) return json({ error: 'You can’t write as that sender' }, { status: 403 });
        const r = await logEmailStarted(env.DB, Number(esRoute[1]), { ...body, sender_name: esSender && esSender.email !== String(user.email).toLowerCase() ? esSender.name : '' }, user.email);
        if (!r.ok) return json({ error: r.error }, { status: 404 });
        if (body.to === 'agent' && body.agent_partner) {
          try { r.partner_logged = await logAgentPartnerTouch(env.DB, String(body.agent_partner).slice(0, 160), 'email', r.note.replace(/\(send not confirmed\)\.$/, '') + '(loan ' + Number(esRoute[1]) + ', send not confirmed)', user.email ? String(user.email).toLowerCase() : null); } catch (_) { r.partner_logged = false; }
        }
        return json(r);
      }

      // Broadcast Email (BCC): one batched insert of "Broadcast Started" activity per selected loan / partner.
      if (path === '/api/crm/broadcast-started' && request.method === 'POST') {
        const body = (await readJsonBody(request)) || {};
        const r = await logBroadcastStarted(env.DB, body, user.email);
        if (!r.ok) return json({ error: r.error }, { status: 400 });
        return json(r);
      }

      // Send As: senders this user may write as (assistant: assistant or loan officer; others: themselves) + their signatures.
      if (path === '/api/email/senders' && request.method === 'GET') {
        const list = sendersFor(user);
        const sigs = await getSignatures(env.DB, list.map((x) => x.email));
        return json({
          default: list[0] ? list[0].key : null,
          can_choose: list.length > 1,
          user_email: String(user.email || '').toLowerCase(),
          senders: list.map((x) => ({ key: x.key, email: x.email, name: x.name, first: x.first, closing: x.closing, title: x.title, signature: sigs[x.email] || { html: '', text: '', source: 'none' } })),
        });
      }
      // Edit Signature (only for senders this user may write as)
      if (path === '/api/email/signature' && (request.method === 'PUT' || request.method === 'POST')) {
        const body = (await readJsonBody(request)) || {};
        const snd = resolveSender(user, body.sender);
        if (!snd || !body.sender) return json({ error: 'You can’t edit that signature' }, { status: 403 });
        const r = await saveSignature(env.DB, snd.email, { html: body.html, text: body.text, reset: !!body.reset }, user.email);
        return json({ ...r, sender: snd.key });
      }
      // Create Outlook Draft (Graph): stage only; the popup does the Microsoft consent + draft creation. Never sends.
      if (path === '/api/graph-draft' && request.method === 'POST') {
        const body = (await readJsonBody(request)) || {};
        const r = await stageGraphDraft(env, user, body);
        return json(r.json, { status: r.status });
      }

      // Write Email: AI draft from her rough notes (Workers AI). Returns text only; never sends email.
      if (path === '/api/compose-email' && request.method === 'POST') {
        const body = (await readJsonBody(request)) || {};
        const sender = resolveSender(user, body.sender);
        if (!sender) return json({ error: 'You can’t write as that sender' }, { status: 403 });
        let context = {};
        let personalNotes = '';
        const audience = body.kind === 'partner' ? 'partner' : body.kind === 'agent' ? 'agent' : 'client';
        if (audience === 'agent' && body.loanId) {
          // Buyer's agent about our mutual client: only non-sensitive loan facts (stage, close date, client names); never terms or finances.
          const loan = await getLoanById(env.DB, Number(body.loanId));
          if (!loan) return json({ error: 'Loan not found' }, { status: 404 });
          const ex = body.context && typeof body.context === 'object' ? body.context : {};
          const full = safeLoanContext(loan, { stage_label: ex.stage, closing_date: ex.closing_date });
          context = {};
          for (const k of ['stage', 'where_the_loan_stands', 'closing_date', 'property_location', 'loan_purpose']) if (full[k]) context[k] = full[k];
          if (ex.client) context.mutual_client = String(ex.client).slice(0, 120);
          if (ex.company) context.agent_brokerage = String(ex.company).slice(0, 120);
        } else if (audience === 'client' && body.loanId) {
          const loan = await getLoanById(env.DB, Number(body.loanId));
          if (!loan) return json({ error: 'Loan not found' }, { status: 404 });
          const ex = body.context && typeof body.context === 'object' ? body.context : {};
          // Stage / close date / lender labels come from the UI's resolved values (voucher-aware); everything is clipped.
          context = safeLoanContext(loan, { stage_label: ex.stage, closing_date: ex.closing_date, lender: ex.lender, loan_purpose: ex.loan_purpose });
          if (body.includePersonalNotes) personalNotes = loan.personal_notes || '';
        } else if (audience === 'client' && body.context && typeof body.context === 'object') {
          // Past client with no pipeline loan: voucher-derived values passed from the list (same safe fields only)
          context = safeLoanContext({ property_state: body.context.state }, { closing_date: body.context.closing_date, lender: body.context.lender, loan_purpose: body.context.loan_purpose });
        } else if (audience === 'partner' && body.context && body.context.company) {
          context = { company: String(body.context.company).slice(0, 120) };
        }
        const r = await composeEmailDraft(env.AI, {
          notes: body.notes, subject: body.subject, firstNames: body.firstNames, audience, context, personalNotes, sender,
          docs: Array.isArray(body.docs) ? body.docs : [],
          purpose: ['checkin', 'refi_rate'].includes(body.purpose) ? body.purpose : '',
        });
        if (!r.ok) return json({ error: r.error, quota: !!r.quota }, { status: r.quota ? 429 : 502 });
        return json({ ...r, context_used: Object.keys(context), personal_notes_used: !!personalNotes });
      }

      // Birthday (manual edit; MM-DD-YYYY or YYYY-MM-DD). Blank clears. Never auto-sends.
      const bdayRoute = path.match(/^\/api\/loans\/(\d+)\/birthday$/);
      if (bdayRoute && (request.method === 'PATCH' || request.method === 'PUT' || request.method === 'POST')) {
        const body = (await readJsonBody(request)) || {};
        const person = body.person === 'co_borrower' ? 'co_borrower' : 'borrower';
        const r = await setLoanBirthday(env.DB, Number(bdayRoute[1]), person, body.birthday == null ? '' : body.birthday, 'manual');
        if (!r.ok) return json({ error: r.error }, { status: r.error === 'Loan not found' ? 404 : 400 });
        try { await syncBirthdayTodos(env.DB); } catch (_) {}
        return json(r);
      }

      // Personal Client Notes (manual-only; webhooks never touch loans.personal_notes)
      const pnRoute = path.match(/^\/api\/loans\/(\d+)\/personal-notes$/);
      if (pnRoute && (request.method === 'PATCH' || request.method === 'PUT' || request.method === 'POST')) {
        const body = (await readJsonBody(request)) || {};
        const r = await savePersonalNotes(env.DB, Number(pnRoute[1]), body.personal_notes, user.email);
        if (!r.ok) return json({ error: r.error }, { status: r.error === 'Loan not found' ? 404 : 400 });
        return json(r);
      }

      // AI-personalized post-close email (Workers AI). Returns text only; never sends email.
      const peRoute = path.match(/^\/api\/loans\/(\d+)\/personalize-email$/);
      if (peRoute && request.method === 'POST') {
        const body = (await readJsonBody(request)) || {};
        const templateKey = String(body.templateKey || '');
        const peSender = resolveSender(user, body.sender);
        if (!peSender) return json({ error: 'You can’t write as that sender' }, { status: 403 });
        if (!PERSONALIZE_TEMPLATE_KEYS.includes(templateKey)) return json({ error: 'Unknown templateKey' }, { status: 400 });
        const text = typeof body.text === 'string' ? body.text.slice(0, 12000) : '';
        if (!text.trim()) return json({ error: 'Missing email text' }, { status: 400 });
        const row = await getPersonalNotes(env.DB, Number(peRoute[1]));
        if (!row) return json({ error: 'Loan not found' }, { status: 404 });
        if (!String(row.personal_notes || '').trim()) return json({ error: 'This loan has no personal notes yet' }, { status: 400 });
        const r = await personalizeEmailText(env.AI, {
          text,
          notes: row.personal_notes,
          firstNames: typeof body.firstNames === 'string' ? body.firstNames.slice(0, 200) : '',
          purpose: row.loan_purpose || (templateKey.split('_').pop()),
          templateKey,
          sender: peSender,
        });
        if (!r.ok) return json({ error: r.error }, { status: 502 });
        return json({ ok: true, text: r.text, model: r.model, templateKey, sender: peSender.key, closing: peSender.closing });
      }

      // Manual voucher link for a closed loan (company D1 loan_merges; vouchers DB read-only)
      const vlRoute = path.match(/^\/api\/loans\/(\d+)\/voucher-link$/);
      if (vlRoute) {
        const lid = Number(vlRoute[1]);
        if (request.method === 'GET') {
          const loan = await getLoanById(env.DB, lid);
          if (!loan) return json({ error: 'Loan not found' }, { status: 404 });
          return json({ voucher_link: await loanVoucherLinkInfo(env, loan, { force: true }) });
        }
        if (request.method === 'POST' || request.method === 'PUT') {
          const body = (await readJsonBody(request)) || {};
          const loan = await getLoanById(env.DB, lid);
          if (!loan) return json({ error: 'Loan not found' }, { status: 404 });
          const all = await listTeamVouchersAll(env.VOUCHERS_DB);
          if (!all.some((v) => Number(v.voucher_id) === Number(body.voucher_id))) return json({ error: 'Voucher not found' }, { status: 400 });
          const r = await setManualVoucherLink(env.DB, lid, body.voucher_id, user.email);
          if (!r.ok) return json({ error: r.error }, { status: 400 });
          return json({ ok: true, voucher_link: await loanVoucherLinkInfo(env, loan, { force: true }) });
        }
        if (request.method === 'DELETE') {
          const r = await removeVoucherLink(env.DB, lid, user.email);
          return json(r);
        }
      }

      // /api/loans/:id[/board-tab|/notes|/reminder]
      const loanRoute = path.match(/^\/api\/loans\/(\d+)(?:\/(board-tab|pipeline-stage|notes|reminder|emails|trackers|needs-list|no-realtor))?$/);
      if (loanRoute) {
        const loanId = Number(loanRoute[1]);
        const sub = loanRoute[2] || null;

        if (!sub && request.method === 'GET') {
          const loan = await getLoanById(env.DB, loanId);
          if (!loan) return json({ error: 'Loan not found' }, { status: 404 });
          try { await attachCalendarClosings(env.DB, loan); } catch (_) { /* non-fatal */ }
          if (loan.referral_name) {
            const al = await loadPartnerAliases(env.DB);
            const c = canonPartner(loan.referral_name, al);
            if (c !== loan.referral_name) { loan.referral_name_raw = loan.referral_name; loan.referral_name = c; }
          }
          const notes = await listNotes(env.DB, loanId);
          let voucher_link = null;
          if (env.VOUCHERS_DB && String(await getLoanEffectiveTab(env.DB, loanId) || '') === 'closed') {
            try { voucher_link = await loanVoucherLinkInfo(env, loan); } catch (_) { voucher_link = null; }
          }
          let servicing = null;
          if (String(await getLoanEffectiveTab(env.DB, loanId) || '') === 'closed') {
            const truth = voucher_link && voucher_link.status === 'linked' && voucher_link.voucher
              ? { ...loan, source: 'arive+voucher', closing_date: (voucher_link.display && voucher_link.display.closing_date) || voucher_link.voucher.closing_date }
              : loan;
            const fp = firstPaymentInfo(truth);
            const purpose = (voucher_link && voucher_link.display && voucher_link.display.loan_purpose) || loan.loan_purpose || null;
            let todo = null;
            try { todo = await env.DB.prepare(`SELECT id, due_date, done FROM todos WHERE auto_key = ?`).bind('first_payment:' + loanId).first(); } catch (_) { todo = null; }
            const lender = (voucher_link && voucher_link.status === 'linked' && voucher_link.display && voucher_link.display.lender) || loan.lender || null;
            const dir = findServicer(await listServicers(env.DB), lender);
            servicing = { ...fp, loan_purpose: purpose, lender, ...effectiveServicer(loan, dir), todo: todo || null, steps: POST_CLOSE_STEPS.map((x) => x.kind) };
          }
          let vTerms = null;
          if (voucher_link && voucher_link.status === 'linked' && (voucher_link.display || voucher_link.voucher)) {
            vTerms = { ...(voucher_link.voucher || {}), ...(voucher_link.display || {}) };
          } else if (voucher_link && Array.isArray(voucher_link.candidates)) {
            const stub = /^voucher:(\d+)$/i.exec(String(loan.arive_loan_id || ''));
            const hit = stub && voucher_link.candidates.find((c) => Number(c.voucher_id) === Number(stub[1]));
            const strong = voucher_link.candidates.filter((c) => Number(c.score) >= 3);
            vTerms = hit || (strong.length === 1 ? strong[0] : null);
          }
          Object.assign(loan, effectiveTerms(loan, vTerms));
          loan.construction_detected = isConstructionLoan(loan, vTerms) ? 1 : 0;
          const buyer_agent = await buyerAgentInfo(env.DB, loan);
          const na = await getNoRealtor(env.DB, loan);
          loan.no_realtor = na.no_realtor;
          loan.arive_hint = na.arive_hint;
          buyer_agent.no_realtor = na.no_realtor;
          buyer_agent.arive_hint = na.arive_hint;
          if (loan.needs_list_sent_date) { const nl = await needsListInfo(env.DB, loanId); loan.needs_list_sent_by = nl && nl.by; loan.needs_list_sent_at = nl && nl.at; }
          return json({ loan, notes, voucher_link, servicing, buyer_agent });
        }

        // Needs List Sent date (manual). Blank clears. Writes a loan_events row for Loan Updates.
        if (sub === 'needs-list' && (request.method === 'PATCH' || request.method === 'PUT' || request.method === 'POST')) {
          const body = (await readJsonBody(request)) || {};
          const r = await setNeedsListSent(env.DB, loanId, body.date == null ? '' : body.date, user.email);
          if (!r.ok) return json({ error: r.error }, { status: r.error === 'Loan not found' ? 404 : 400 });
          return json(r);
        }

        // No Realtor (N/A). Separate table; never writes loan_notes / Loan Updates.
        if (sub === 'no-realtor' && (request.method === 'PATCH' || request.method === 'PUT' || request.method === 'POST')) {
          const body = (await readJsonBody(request)) || {};
          const raw = (body && 'no_realtor' in body) ? body.no_realtor : ((body && 'flagged' in body) ? body.flagged : null);
          if (raw == null) return json({ error: 'no_realtor is required' }, { status: 400 });
          const on = raw === true || raw === 1 || raw === '1';
          const r = await setNoRealtor(env.DB, loanId, on, user.email);
          if (!r.ok) return json({ error: r.error }, { status: r.error === 'Loan not found' ? 404 : 400 });
          return json(r);
        }

        if (!sub && request.method === 'PATCH') {
          const body = await readJsonBody(request);
          const coRes = await updateCoBorrowerManual(env.DB, loanId, body || {});
          if (coRes.error) return json({ error: coRes.error }, { status: coRes.error === 'Loan not found' ? 404 : 400 });
          const occRes = await updateOccupancyManual(env.DB, loanId, body || {});
          if (occRes.error) return json({ error: occRes.error }, { status: occRes.error === 'Loan not found' ? 404 : 400 });
          coRes.changes = coRes.changes.concat(occRes.changes);
          const termRes = await updateTermsManual(env.DB, loanId, body || {}, user.email);
          if (termRes.error) return json({ error: termRes.error }, { status: termRes.error === 'Loan not found' ? 404 : 400 });
          coRes.changes = coRes.changes.concat(termRes.changes);
          const baRes = await updateBuyerAgentManual(env.DB, loanId, body || {}, user.email);
          if (baRes.error) return json({ error: baRes.error }, { status: baRes.error === 'Loan not found' ? 404 : 400 });
          coRes.changes = coRes.changes.concat(baRes.changes);
          const result = await updateLoanBorrower(env.DB, loanId, {
            borrowerEmail:
              body && ('borrower_email' in body || 'borrowerEmail' in body)
                ? body.borrower_email ?? body.borrowerEmail
                : undefined,
            borrowerName:
              body && ('borrower_name' in body || 'borrowerName' in body)
                ? body.borrower_name ?? body.borrowerName
                : undefined,
            borrowerPhone:
              body && ('borrower_phone' in body || 'borrowerPhone' in body)
                ? body.borrower_phone ?? body.borrowerPhone
                : undefined,
            referralName:
              body && ('referral_name' in body || 'referralName' in body || 'referral_partner' in body || 'referralPartner' in body)
                ? body.referral_name ?? body.referralName ?? body.referral_partner ?? body.referralPartner
                : undefined,
            estClosingDate:
              body && ('est_closing_date' in body || 'estClosingDate' in body)
                ? body.est_closing_date ?? body.estClosingDate
                : undefined,
            lender: body && 'lender' in body ? body.lender : undefined,
          });
          if (!result.ok) {
            const status = result.error === 'Loan not found' ? 404 : 400;
            return json({ error: result.error }, { status });
          }
          if (coRes.changes.length) {
            result.changes = (result.changes || []).concat(coRes.changes);
            if (result.unchanged) result.unchanged = false;
          }
          // Audit note so Last Action reflects borrower edits
          if (result.changes && result.changes.length) {
            await addNote(env.DB, {
              loanId,
              body: result.changes.join('; ') + '.',
              authorEmail: user.email,
            });
          }
          return json(result);
        }

        if (!sub && request.method === 'DELETE') {
          const result = await softDeleteLoan(env.DB, loanId);
          if (!result.ok) return json({ error: result.error }, { status: 404 });
          return json(result);
        }

        if (sub === 'trackers' && request.method === 'GET') {
          const loan = await getLoanById(env.DB, loanId);
          if (!loan) return json({ error: 'Loan not found' }, { status: 404 });
          return json({ loan_id: loanId, ...(await listTrackers(env.DB, loanId)) });
        }
        if (sub === 'trackers' && (request.method === 'PUT' || request.method === 'POST')) {
          const loan = await getLoanById(env.DB, loanId);
          if (!loan) return json({ error: 'Loan not found' }, { status: 404 });
          const body = (await readJsonBody(request)) || {};
          const result = await saveTrackers(env.DB, loanId, body.trackers || [], user.email);
          if (!result.ok) return json({ error: result.error }, { status: 400 });
          if (result.changes && result.changes.length) {
            await addNote(env.DB, { loanId, body: 'Loan trackers updated: ' + result.changes.join('; ') + '.', authorEmail: user.email, kind: 'tracker' });
          }
          return json(result);
        }

        if (sub === 'board-tab' && request.method === 'PATCH') {
          const body = await readJsonBody(request);
          if (!body || !('board_tab' in body)) {
            return json({ error: 'board_tab required' }, { status: 400 });
          }
          const before = await getLoanById(env.DB, loanId);
          const result = await setBoardTab(env.DB, loanId, body.board_tab);
          if (!result.ok) {
            const status = result.error === 'Invalid board_tab' ? 400 : 404;
            return json({ error: result.error }, { status });
          }
          const oldTab = before ? effectiveBoardTab(before) : null;
          if (oldTab !== result.effective_tab) await recordLoanEvent(env.DB, { loanId, kind: 'board', oldValue: oldTab, newValue: result.effective_tab, source: 'manual', actor: user.email });
          // Audit note so Last Action reflects the board move
          await addNote(env.DB, {
            loanId,
            body: boardMoveNoteBody(result.board_tab),
            authorEmail: user.email,
            kind: 'move',
          });
          return json(result);
        }

        if (sub === 'pipeline-stage' && request.method === 'PATCH') {
          const body = await readJsonBody(request);
          if (!body || !('pipeline_stage' in body || 'pipelineStage' in body)) {
            return json({ error: 'pipeline_stage required' }, { status: 400 });
          }
          const val = 'pipeline_stage' in body ? body.pipeline_stage : body.pipelineStage;
          const result = await setPipelineStage(env.DB, loanId, val);
          if (!result.ok) {
            const status = result.error === 'Invalid pipeline_stage' ? 400 : 404;
            return json({ error: result.error }, { status });
          }
          await addNote(env.DB, {
            loanId,
            body: pipelineMoveNoteBody(result.pipeline_stage),
            authorEmail: user.email,
            kind: 'move',
          });
          return json(result);
        }

        if (sub === 'emails' && request.method === 'GET') {
          const limit = url.searchParams.get('limit');
          const offset = url.searchParams.get('offset');
          const result = await getLoanEmails(env, loanId, {
            limit: limit != null ? Number(limit) : 10,
            offset: offset != null ? Number(offset) : 0,
          });
          if (result.error) {
            const status = result.error === 'Loan not found' ? 404 : 400;
            return json({ error: result.error }, { status });
          }
          return json(result);
        }

        if (sub === 'notes' && request.method === 'GET') {
          const loan = await getLoanById(env.DB, loanId);
          if (!loan) return json({ error: 'Loan not found' }, { status: 404 });
          return json({ notes: await listNotes(env.DB, loanId) });
        }

        if (sub === 'notes' && request.method === 'POST') {
          const body = await readJsonBody(request);
          const result = await addNote(env.DB, {
            loanId,
            body: body && body.body,
            authorEmail: user.email,
            kind: 'note',
          });
          if (!result.ok) {
            const status = result.error === 'Loan not found' ? 404 : 400;
            return json({ error: result.error }, { status });
          }
          return json(result);
        }

        // Application reminder — mailto-first (Graph Mail.Send not in session scopes)
        if (sub === 'reminder' && request.method === 'POST') {
          const body = await readJsonBody(request) || {};
          let loan = await getLoanById(env.DB, loanId);
          if (!loan) return json({ error: 'Loan not found' }, { status: 404 });

          // Optional: save borrower email first
          const emailIn =
            body.borrower_email || body.borrowerEmail || null;
          if (emailIn) {
            const upd = await updateLoanBorrower(env.DB, loanId, {
              borrowerEmail: emailIn,
            });
            if (!upd.ok) return json({ error: upd.error }, { status: 400 });
            loan = upd.loan;
          }

          if (!loan.borrower_email) {
            return json(
              {
                error: 'Borrower email required',
                needs_email: true,
                loan,
              },
              { status: 400 }
            );
          }

          const remSender = resolveSender(user, body.sender);
          if (!remSender) return json({ error: 'You can’t write as that sender' }, { status: 403 });
          const tpl = buildReminderTemplate(loan, remSender);
          // Session OAuth scopes are openid/profile/email/User.Read only — no Mail.Send.
          // Graph send/draft is not available without re-consent; use mailto + confirm.
          const method = 'mailto';
          const confirm = Boolean(body.confirm);

          if (confirm) {
            const how = body.how === 'draft' ? 'as an Outlook draft' : body.how === 'copy' ? 'by copy for Outlook' : 'via mailto';
            const noteBody =
              `Application Reminder drafted ${how} to ${tpl.to}` +
              (remSender.email !== String(user.email).toLowerCase() ? ` as ${remSender.name}` : '') +
              ` (subject: ${tpl.subject}). Nothing is sent by the dashboard.`;
            await addNote(env.DB, {
              loanId,
              body: noteBody,
              authorEmail: user.email,
              kind: 'email',
            });
          }

          return json({
            ok: true,
            method,
            graph_available: false,
            reason:
              'Microsoft session has no Mail.Send scope and access token is not retained. Use mailto or copy the template.',
            mailto_url: tpl.mailto_url,
            to: tpl.to,
            subject: tpl.subject,
            body: tpl.body,
            sender: tpl.sender_key,
            closing: tpl.closing,
            confirmed: confirm,
            loan,
          });
        }

        return json({ error: 'Method not allowed' }, { status: 405 });
      }

      return json({ error: 'Not found' }, { status: 404 });
    }

    // --- Classic UI fallback ---
    if (path === '/classic' || path === '/classic/') {
      return new Response(classicHtml(), {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    // --- Dashboard UI ---
    if (path === '/' || path === '/index.html') {
      const ticket = url.searchParams.get('login_ticket');
      if (ticket) {
        return new Response(renderLoginTicketClaimPage(ticket), {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }
      return new Response(renderApp(), {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    return new Response('Not found', { status: 404 });
  },
};

/** Drawer info: linked voucher (with voucher-as-truth values) or ranked candidates. */
async function loanVoucherLinkInfo(env, loan, { force = false } = {}) {
  if (!env.VOUCHERS_DB) return null;
  const all = await listTeamVouchersAll(env.VOUCHERS_DB);
  const aliases = await loadPartnerAliases(env.DB);
  for (const v of all) if (v.referral_name) v.referral_name = canonPartner(v.referral_name, aliases);
  let state = await loadVoucherLinkState(env.DB);
  let link = state.links.find((l) => Number(l.keep_loan_id) === Number(loan.id));
  if (!link) {
    // Try auto-link now (voucher may have been created since the last Closed Loans load)
    try {
      await autoLinkClosedLoans(env.DB, [loan], all);
      state = await loadVoucherLinkState(env.DB);
      link = state.links.find((l) => Number(l.keep_loan_id) === Number(loan.id));
    } catch (_) { /* ignore */ }
  }
  const shape = (v, s) => ({
    voucher_id: v.voucher_id, borrower_name: v.borrower_name, loan_amount: v.base_loan_amount,
    closing_date: v.closing_date, status: v.status, referral_name: v.referral_name,
    loan_purpose: v.loan_purpose, mortgage_type: v.mortgage_type, date_paid: v.date_paid || null, lender: v.lender || null, occupancy: v.occupancy || null,
    construction_loan: v.construction_loan == null ? null : (Number(v.construction_loan) ? 1 : 0),
    product_type: v.product_type || null,
    score: s ? s.score : null, reasons: s ? s.reasons : [],
  });
  if (link) {
    const v = all.find((x) => Number(x.voucher_id) === Number(link.voucher_id));
    if (v) {
      if (v.occupancy) { try { if (await applyVoucherOccupancy(env.DB, loan.id, v.occupancy)) { const fresh = await getLoanById(env.DB, loan.id); if (fresh) { loan.occupancy_type = fresh.occupancy_type; loan.occupancy_source = fresh.occupancy_source; } } } catch (_) {} }
      const merged = applyVoucherTruth(loan, v, /manual/i.test(link.reason || '') ? 'manual' : 'auto');
      return { status: 'linked', how: merged.voucher_link, reason: link.reason || null, voucher: shape(v), display: {
        loan_amount: merged.base_loan_amount, closing_date: merged.closing_date, referral_name: merged.referral_name,
        loan_purpose: merged.loan_purpose, mortgage_type: merged.mortgage_type,
        lender: merged.lender, lender_source: merged.lender_source, arive_lender: loan.lender || null,
        occupancy_type: merged.occupancy_type, occupancy_source: merged.occupancy_source,
        interest_rate: merged.interest_rate, interest_rate_source: merged.interest_rate_source,
        fico: merged.fico, fico_source: merged.fico_source,
        construction_loan: merged.construction_loan, construction_source: merged.construction_source,
        doctor_loan: merged.doctor_loan, doctor_source: merged.doctor_source,
        state_code: merged.state_code, state_source: merged.state_source, product_type: merged.product_type || null,
        closing_date_source: merged.closing_date_source, closing_date_basis: merged.closing_date_basis,
        arive_loan_amount: loan.base_loan_amount, arive_closing_date: ariveCloseDate(loan), arive_referral_name: loan.referral_name || null,
      } };
    }
  }
  const taken = new Set(state.links.filter((l) => Number(l.keep_loan_id) !== Number(loan.id)).map((l) => Number(l.voucher_id)));
  const ranked = rankCandidates(loan, all, taken, state.rejected).slice(0, 8);
  const strong = ranked.filter((c) => c.s.score >= 3).length;
  return { status: strong ? 'ambiguous' : 'none', candidates: ranked.map((c) => shape(c.v, c.s)) };
}
