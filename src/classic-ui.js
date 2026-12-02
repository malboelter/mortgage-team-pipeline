/** Single-page dashboard HTML for {{TEAM_NAME}} Pipeline. */

export function renderClassicApp() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>{{COMPANY}} — {{TEAM_NAME}} Pipeline</title>
<style>
:root{--navy:#08384F;--navy2:#0b4a66;--accent:#C0E1FC;--accent2:#7EB6D9;--bg:#eef3f7;--surface:#fff;--border:#d5e0ea;--text:#0f2430;--muted:#5a7384;--zebra:#f5f9fc;--shadow:0 1px 3px rgba(8,56,79,.08);--radius:12px;--font:"Segoe UI",system-ui,-apple-system,sans-serif;--danger:#b42318}
*{box-sizing:border-box}html,body{margin:0;padding:0;background:var(--bg);color:var(--text);font-family:var(--font)}
button,input,select,textarea{font:inherit}a{color:var(--navy)}
#gate{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:linear-gradient(160deg,var(--navy),#0a526f 45%,#14637f)}
.gate-card{background:#fff;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.25);padding:36px 32px;width:100%;max-width:420px;text-align:center}
.gate-card .logo{font-size:.75rem;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);font-weight:700}
.gate-card h1{margin:8px 0 6px;font-size:1.35rem;color:var(--navy)}
.gate-card p{color:var(--muted);margin:0 0 22px;font-size:.92rem;line-height:1.45}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:none;border-radius:10px;padding:12px 16px;font-weight:650;cursor:pointer;background:var(--navy);color:#fff;text-decoration:none}
.btn:hover{filter:brightness(1.08)}.btn.ms{width:100%;background:#2f2f2f}.btn.sm{padding:7px 11px;font-size:.85rem}
.btn.secondary{background:#fff;color:var(--text);border:1px solid var(--border)}
.btn.danger{background:var(--danger);color:#fff}
.btn:disabled{opacity:.55;cursor:not-allowed}
.err{color:#b42318;font-size:.88rem;margin-top:12px;min-height:1.2em}
#app{display:none;min-height:100vh;flex-direction:column}
.topbar{background:var(--navy);color:#fff;padding:14px 20px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
.topbar h1{margin:0;font-size:1.05rem;font-weight:700}.topbar .sub{opacity:.8;font-size:.82rem}
.pill{display:inline-flex;gap:6px;background:rgba(192,225,252,.18);border:1px solid rgba(192,225,252,.35);border-radius:999px;padding:4px 10px;font-size:.86rem}
.toolbar{background:var(--surface);border-bottom:1px solid var(--border);padding:10px 18px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;position:sticky;top:0;z-index:5}
.tabs{display:flex;flex-wrap:wrap;gap:6px}
.tabs button{border:1px solid var(--border);background:#fff;color:var(--navy);border-radius:999px;padding:7px 14px;font-size:.82rem;font-weight:700;cursor:pointer}
.tabs button:hover{background:var(--accent)}
.tabs button.active{background:var(--navy);color:#fff;border-color:var(--navy)}
.tabs button .count{display:inline-block;margin-left:6px;background:rgba(255,255,255,.2);border-radius:999px;padding:0 7px;font-size:.75rem}
.tabs button.active .count{background:rgba(192,225,252,.35)}
.toolbar input[type=search]{padding:7px 12px;border:1px solid var(--border);border-radius:8px;min-width:200px}
.main{padding:16px 14px 48px;max-width:1400px;margin:0 auto;width:100%}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:18px}
.card{background:var(--accent);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;box-shadow:var(--shadow);cursor:pointer}
.card .label{background:var(--navy);color:#fff;font-size:.68rem;font-weight:700;text-transform:uppercase;letter-spacing:.03em;padding:8px 10px}
.card .value{font-size:1.45rem;font-weight:750;color:var(--navy);padding:14px 14px 16px;line-height:1}
.card.active{outline:2px solid var(--accent2)}
.panel{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);box-shadow:var(--shadow);overflow:hidden}
.panel .hd{padding:12px 14px;border-bottom:1px solid var(--border);font-weight:700;color:var(--navy);font-size:.95rem;background:linear-gradient(180deg,#f7fbff,#fff);display:flex;justify-content:space-between;gap:8px;align-items:center}
.table-wrap{overflow-x:auto}
table.data{border-collapse:collapse;width:100%;font-size:.82rem}
table.data th,table.data td{padding:8px 10px;text-align:left;border-bottom:1px solid var(--border);white-space:nowrap}
table.data th{background:var(--navy);color:#fff;font-weight:650}
table.data tbody tr:nth-child(even){background:var(--zebra)}
table.data tbody tr:hover{background:#e7f3fc}
table.data tbody tr{cursor:pointer}
table.data td.num{text-align:right;font-variant-numeric:tabular-nums}
table.data td.note-cell{max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--muted);font-size:.78rem}
table.data td.action-cell{max-width:160px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:.78rem}
.empty{padding:36px 20px;text-align:center;color:var(--muted);font-size:.95rem;line-height:1.5}
.muted{color:var(--muted)}.hidden{display:none!important}
.note{font-size:.78rem;color:var(--muted);padding:8px 14px;border-top:1px solid var(--border)}
.link-btn{display:inline-block;padding:4px 10px;border-radius:8px;background:var(--accent);color:var(--navy);font-weight:650;text-decoration:none;font-size:.78rem}
.link-btn:hover{background:var(--accent2);color:#fff}
.icon-btn{display:inline-flex;align-items:center;justify-content:center;padding:4px 10px;border-radius:8px;border:1px solid var(--border);background:#fff;color:var(--navy);font-weight:650;font-size:.78rem;cursor:pointer}
.icon-btn:hover{background:var(--accent)}
/* Modal */
.modal-backdrop{position:fixed;inset:0;background:rgba(8,56,79,.45);z-index:40;display:flex;align-items:flex-start;justify-content:center;padding:24px 12px;overflow-y:auto}
.modal{background:#fff;border-radius:14px;box-shadow:0 16px 48px rgba(0,0,0,.28);width:100%;max-width:640px;margin:auto;border:1px solid var(--border)}
.modal header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:16px 18px;border-bottom:1px solid var(--border);background:linear-gradient(180deg,#f7fbff,#fff)}
.modal header h2{margin:0;font-size:1.1rem;color:var(--navy)}
.modal header .sub{font-size:.82rem;color:var(--muted);margin-top:4px}
.modal .body{padding:16px 18px}
.modal .actions{padding:12px 18px 16px;border-top:1px solid var(--border);display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.dl{display:grid;grid-template-columns:140px 1fr;gap:6px 12px;font-size:.88rem;margin:0 0 14px}
.dl dt{color:var(--muted);font-weight:600}.dl dd{margin:0;word-break:break-word}
.section-title{font-size:.78rem;font-weight:750;text-transform:uppercase;letter-spacing:.04em;color:var(--navy);margin:16px 0 8px}
.notes-list{max-height:200px;overflow-y:auto;border:1px solid var(--border);border-radius:8px;background:#fafcfe}
.notes-list .n{padding:8px 10px;border-bottom:1px solid var(--border);font-size:.84rem}
.notes-list .n:last-child{border-bottom:none}
.notes-list .n .meta{font-size:.72rem;color:var(--muted);margin-bottom:2px}
.note-form{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.note-form textarea{width:100%;min-height:72px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;resize:vertical}
.move-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.move-row select{padding:7px 10px;border:1px solid var(--border);border-radius:8px;min-width:180px}
.badge{display:inline-block;padding:2px 8px;border-radius:999px;background:var(--accent);color:var(--navy);font-size:.72rem;font-weight:700}
.toast{position:fixed;bottom:20px;right:20px;background:var(--navy);color:#fff;padding:10px 16px;border-radius:10px;font-size:.88rem;z-index:50;box-shadow:var(--shadow);opacity:0;transform:translateY(8px);transition:opacity .2s,transform .2s;pointer-events:none}
.toast.show{opacity:1;transform:translateY(0)}

.form-row{display:flex;flex-direction:column;gap:4px;margin-bottom:12px}
.form-row label{font-size:.82rem;font-weight:650;color:var(--navy)}
.form-row input,.form-row textarea{padding:8px 10px;border:1px solid var(--border);border-radius:8px;width:100%}
.form-hint{font-size:.78rem;color:var(--muted);margin:0 0 12px;line-height:1.4}
.template-box{white-space:pre-wrap;font-size:.84rem;background:#fafcfe;border:1px solid var(--border);border-radius:8px;padding:12px;max-height:240px;overflow-y:auto;line-height:1.45}
</style>
</head>
<body>
<div id="gate">
  <div class="gate-card">
    <div class="logo">{{COMPANY}}</div>
    <h1>{{TEAM_NAME}} Pipeline</h1>
    <p>Sign in with your Microsoft work account. Access limited to {{LOA_FIRST}}, {{LO_FIRST}}, and {{PROC_FIRST}}.</p>
    <a class="btn ms" id="msLogin" href="/api/auth/microsoft/start">Sign In With Microsoft</a>
    <button class="btn secondary" id="devBypass" style="width:100%;margin-top:10px;display:none">Dev Bypass Login</button>
    <div class="err" id="gateErr"></div>
  </div>
</div>

<div id="app">
  <header class="topbar">
    <div>
      <h1>{{TEAM_NAME}} Pipeline</h1>
      <div class="sub">{{COMPANY}} · Team Tracker</div>
    </div>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <span class="pill" id="userPill">Signed In</span>
      <button class="btn sm secondary" id="logoutBtn" type="button">Sign Out</button>
    </div>
  </header>

  <div class="toolbar">
    <div class="tabs" id="tabs">
      <button type="button" data-tab="applications" class="active">Applications Sent <span class="count" data-count="applications">0</span></button>
      <button type="button" data-tab="hold">Hold <span class="count" data-count="hold">0</span></button>
      <button type="button" data-tab="refi">Refi Opportunities <span class="count" data-count="refi">0</span></button>
      <button type="button" data-tab="preapprovals">Pre-Approvals <span class="count" data-count="preapprovals">0</span></button>
      <button type="button" data-tab="loan_setup">Loan Setup <span class="count" data-count="loan_setup">0</span></button>
      <button type="button" data-tab="in_process">Loans In Process <span class="count" data-count="in_process">0</span></button>
      <button type="button" data-tab="closed">Closed Loans <span class="count" data-count="closed">0</span></button>
      <button type="button" data-tab="dead">Dead <span class="count" data-count="dead">0</span></button>
      <button type="button" data-tab="referrals">Referral Partners <span class="count" data-count="referrals">0</span></button>
    </div>
    <input type="search" id="searchQ" placeholder="Search Borrower…" autocomplete="off"/>
    <button class="btn sm" type="button" id="addLoanBtn">Add Loan</button>
    <button class="btn sm" type="button" id="refreshBtn">Refresh</button>
  </div>

  <main class="main">
    <div class="cards" id="summaryCards"></div>
    <div class="panel">
      <div class="hd">
        <span id="panelTitle">Applications Sent</span>
        <span class="muted" id="panelMeta"></span>
      </div>
      <div id="panelBody"><div class="empty">Loading…</div></div>
      <div class="note">Only loans where Loan Officer = {{LO_FIRST}}, LOA = {{LOA_FIRST}}, and Processor = {{PROC_FIRST}} are shown. Double-click a row (or Open) for details, notes, and board moves. Dates are MM-DD-YYYY.</div>
    </div>
  </main>
</div>

<div id="modalRoot" class="hidden"></div>
<div id="toast" class="toast" role="status" aria-live="polite"></div>

<script>
(function () {
  var SESSION_KEY = 'mp_session';
  var state = { tab: 'applications', q: '', summary: null, user: null, loansById: {}, detailId: null };

  var TAB_LABELS = {
    applications: 'Applications Sent',
    hold: 'Hold',
    refi: 'Refi Opportunities',
    preapprovals: 'Pre-Approvals',
    loan_setup: 'Loan Setup',
    in_process: 'Loans In Process',
    closed: 'Closed Loans',
    dead: 'Dead',
    referrals: 'Referral Partners'
  };

  var MOVE_OPTIONS = [
    { value: 'applications', label: 'Applications Sent' },
    { value: 'hold', label: 'Hold' },
    { value: 'refi', label: 'Refi Opportunities' },
    { value: 'preapprovals', label: 'Pre-Approvals' },
    { value: 'loan_setup', label: 'Loan Setup' },
    { value: 'in_process', label: 'Loans In Process' },
    { value: 'closed', label: 'Closed Loans' },
    { value: 'dead', label: 'Dead' }
  ];

  var EMPTY_HINTS = {
    hold: 'No Loans On Hold. Move a loan here from its detail panel when it is not searching any time soon.',
    refi: 'No Refi Opportunities Yet. Move a loan here from its detail panel.',
    dead: 'No Dead Loans. Move a loan here from its detail panel to park it off the live board.',
    referrals: null
  };

  function getToken() {
    try { return sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY) || ''; }
    catch (e) { return ''; }
  }
  function setToken(t) {
    try { sessionStorage.setItem(SESSION_KEY, t); } catch (e) {}
    try { localStorage.setItem(SESSION_KEY, t); } catch (e) {}
  }
  function clearToken() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }

  function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ 'Accept': 'application/json' }, opts.headers || {});
    var tok = getToken();
    if (tok) headers['Authorization'] = 'Bearer ' + tok;
    if (opts.body && typeof opts.body === 'string' && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    return fetch(path, Object.assign({}, opts, { credentials: 'same-origin', headers: headers }))
      .then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) {
            var err = new Error((j && j.error) || ('HTTP ' + r.status));
            err.status = r.status;
            throw err;
          }
          return j;
        }).catch(function (e) {
          if (e.status) throw e;
          if (!r.ok) throw new Error('HTTP ' + r.status);
          throw e;
        });
      });
  }

  function titleCaseStage(stage) {
    if (!stage) return '—';
    return String(stage).replace(/_/g, ' ').toLowerCase().replace(/\\b\\w/g, function (c) { return c.toUpperCase(); });
  }

  function formatDate(v) {
    if (!v) return '—';
    var s = String(v).trim();
    // Pure calendar date — keep as written (no TZ shift)
    var dateOnly = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(s);
    if (dateOnly) return dateOnly[2] + '-' + dateOnly[3] + '-' + dateOnly[1];
    var d = new Date(s);
    if (!isNaN(d.getTime())) {
      try {
        var parts = new Intl.DateTimeFormat('en-US', {
          timeZone: 'America/Chicago',
          month: '2-digit',
          day: '2-digit',
          year: 'numeric'
        }).formatToParts(d);
        var mm = '', dd = '', yyyy = '';
        for (var i = 0; i < parts.length; i++) {
          if (parts[i].type === 'month') mm = parts[i].value;
          if (parts[i].type === 'day') dd = parts[i].value;
          if (parts[i].type === 'year') yyyy = parts[i].value;
        }
        if (mm && dd && yyyy) return mm + '-' + dd + '-' + yyyy;
      } catch (e) {}
      var mm2 = String(d.getMonth() + 1).padStart(2, '0');
      var dd2 = String(d.getDate()).padStart(2, '0');
      return mm2 + '-' + dd2 + '-' + d.getFullYear();
    }
    var m = /^(\\d{4})-(\\d{2})-(\\d{2})/.exec(s);
    if (m) return m[2] + '-' + m[3] + '-' + m[1];
    return s;
  }

  function formatMoney(n) {
    if (n == null || n === '' || isNaN(Number(n))) return '—';
    return Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escAttr(s) {
    return esc(s).replace(/'/g, '&#39;');
  }

  function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 2800);
  }

  function showApp() {
    document.getElementById('gate').style.display = 'none';
    document.getElementById('app').style.display = 'flex';
  }
  function showGate(msg) {
    document.getElementById('gate').style.display = 'flex';
    document.getElementById('app').style.display = 'none';
    if (msg) document.getElementById('gateErr').textContent = msg;
  }

  function currentBoardTab(L) {
    var m = String(L.board_tab || '').trim().toLowerCase();
    if (m && TAB_LABELS[m]) return m;
    return null;
  }

  function renderSummary(s) {
    state.summary = s;
    var cards = [
      { key: 'applications', label: 'Applications Sent' },
      { key: 'hold', label: 'Hold' },
      { key: 'refi', label: 'Refi Opportunities' },
      { key: 'preapprovals', label: 'Pre-Approvals' },
      { key: 'loan_setup', label: 'Loan Setup' },
      { key: 'in_process', label: 'Loans In Process' },
      { key: 'closed', label: 'Closed Loans' },
      { key: 'dead', label: 'Dead' },
      { key: 'referrals', label: 'Referral Partners' }
    ];
    var html = cards.map(function (c) {
      var n = (s && s[c.key]) || 0;
      var active = state.tab === c.key ? ' active' : '';
      return '<div class="card' + active + '" data-tab="' + c.key + '"><div class="label">' + esc(c.label) + '</div><div class="value">' + n + '</div></div>';
    }).join('');
    document.getElementById('summaryCards').innerHTML = html;
    document.querySelectorAll('.count[data-count]').forEach(function (el) {
      var k = el.getAttribute('data-count');
      el.textContent = (s && s[k]) || 0;
    });
    document.querySelectorAll('#summaryCards .card').forEach(function (el) {
      el.addEventListener('click', function () { setTab(el.getAttribute('data-tab')); });
    });
    var meta = [];
    if (s && s.total != null) meta.push(s.total + ' Team Loans');
    if (s && s.lastWebhookAt) meta.push('Last Webhook ' + formatDate(s.lastWebhookAt));
    document.getElementById('panelMeta').textContent = meta.join(' · ');
  }

  function previewNote(text) {
    if (!text) return '';
    var t = String(text).replace(/\\s+/g, ' ').trim();
    if (t.length > 60) t = t.slice(0, 57) + '…';
    return t;
  }

  function renderLoans(payload) {
    document.getElementById('panelTitle').textContent = TAB_LABELS[state.tab] || 'Loans';
    var body = document.getElementById('panelBody');
    state.loansById = {};
    if (state.tab === 'referrals') {
      var partners = (payload && payload.partners) || [];
      if (!partners.length) {
        body.innerHTML = '<div class="empty">No Referral Partners Found In Funding Vouchers For {{LO_NAME}}' + (state.q ? ' Matching Your Search' : '') + '.</div>';
        return;
      }
      var prows = partners.map(function (P) {
        return '<tr>' +
          '<td>' + esc(P.partner_name || '—') + '</td>' +
          '<td class="num">' + esc(String(P.referral_count || 0)) + '</td>' +
          '<td class="num">' + esc(String(P.closed_count || 0)) + '</td>' +
          '<td>' + esc(P.last_referral_date ? formatDate(P.last_referral_date) : '—') + '</td>' +
          '</tr>';
      }).join('');
      body.innerHTML = '<div class="table-wrap"><table><thead><tr>' +
        '<th>Partner</th><th class="num">Referrals</th><th class="num">Closed</th><th>Last Referral</th>' +
        '</tr></thead><tbody>' + prows + '</tbody></table></div>' +
        '<p class="hint">From Funding Vouchers (read-only) — {{LO_NAME}} loans.</p>';
      return;
    }
    var loans = (payload && payload.loans) || [];
    loans.forEach(function (L) { if (L.id && L.source !== 'voucher') state.loansById[L.id] = L; });
    if (!loans.length) {
      var hint = EMPTY_HINTS[state.tab];
      var msg = hint || ('No Team-Matched Loans In This Tab' + (state.q ? ' Matching Your Search' : '') + '.');
      body.innerHTML = '<div class="empty">' + msg + '</div>';
      return;
    }
    var rows = loans.map(function (L) {
      var prop = [L.property_address, L.property_city, L.property_state].filter(Boolean).join(', ') || '—';
      var team = [L.lo_name || L.lo_email || '—', L.loa_name || L.loa_email || '—', L.processor_name || L.processor_email || '—'].join(' / ');
      var link = L.deep_link_url
        ? '<a class="link-btn" href="' + esc(L.deep_link_url) + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">Open In Arive</a>'
        : '—';
      var notePrev = previewNote(L.latest_note);
      var manual = currentBoardTab(L);
      var stageCell = manual ? '<span class="badge">' + esc(TAB_LABELS[manual] || manual) + '</span>' : esc(titleCaseStage(L.stage));
      var lastAction = L.last_action || '';
      var lastActionDate = L.last_action_at ? formatDate(L.last_action_at) : '';
      return '<tr data-loan-id="' + L.id + '" tabindex="0" title="Double-click or press Enter to open">' +
        '<td>' + esc(L.borrower_name || '—') + (L.source === 'voucher' ? ' <span class="badge">Voucher</span>' : (L.source === 'arive+voucher' ? ' <span class="badge">Arive+Voucher</span>' : '')) + '</td>' +
        '<td>' + stageCell + '</td>' +
        '<td class="num">' + esc(formatMoney(L.base_loan_amount)) + '</td>' +
        '<td>' + esc(prop) + '</td>' +
        '<td>' + esc(L.referral_name || L.referral_company || '—') + '</td>' +
        '<td class="note-cell" title="' + esc(L.latest_note || '') + '">' + esc(notePrev || '—') + '</td>' +
        '<td class="action-cell" title="' + esc(L.latest_note || lastAction || '') + '">' + esc(lastAction || '—') + '</td>' +
        '<td>' + esc(lastActionDate || '—') + '</td>' +
        '<td>' + esc(formatDate(L.updated_at || L.ingested_at)) + '</td>' +
        '<td>' +
          '<button type="button" class="icon-btn open-loan" data-loan-id="' + L.id + '" aria-label="Open loan details for ' + esc(L.borrower_name || 'borrower') + '">Open</button> ' +
          link +
        '</td>' +
        '</tr>';
    }).join('');
    body.innerHTML = '<div class="table-wrap"><table class="data"><thead><tr>' +
      '<th>Borrower</th><th>Stage</th><th class="num">Loan Amount</th><th>Property</th><th>Referral</th><th>Notes</th><th>Last Action</th><th>Last Action Date</th><th>Updated</th><th>Actions</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function closeModal() {
    state.detailId = null;
    var root = document.getElementById('modalRoot');
    root.classList.add('hidden');
    root.innerHTML = '';
  }


  function openAddLoanModal() {
    var root = document.getElementById('modalRoot');
    root.classList.remove('hidden');
    root.innerHTML =
      '<div class="modal-backdrop" id="modalBackdrop">' +
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="addLoanTitle" style="max-width:480px">' +
      '<header><div><h2 id="addLoanTitle">Add Loan</h2>' +
      '<div class="sub">Enter An Arive Loan ID To Put A Stub On The Board</div></div>' +
      '<button type="button" class="icon-btn" id="modalClose" aria-label="Close">Close</button></header>' +
      '<div class="body">' +
      '<p class="form-hint">Creates (or undeletes) a team loan with {{LO_FIRST}} / {{LOA_FIRST}} / {{PROC_FIRST}} contacts so it shows under Applications Sent. Arive enrichment is unavailable (Get Loan Details Forbidden) — this creates a stub that Zapier webhooks can enrich later.</p>' +
      '<div class="form-row"><label for="addAriveId">Arive Loan ID *</label>' +
      '<input id="addAriveId" type="text" required placeholder="e.g. 12345" autocomplete="off"/></div>' +
      '<div class="form-row"><label for="addBorrowerName">Borrower Name (Optional)</label>' +
      '<input id="addBorrowerName" type="text" placeholder="First Last" autocomplete="off"/></div>' +
      '<div class="form-row"><label for="addBorrowerEmail">Borrower Email (Optional)</label>' +
      '<input id="addBorrowerEmail" type="email" placeholder="borrower@example.com" autocomplete="off"/></div>' +
      '<p class="err" id="addLoanErr" style="min-height:1.2em;margin:0"></p>' +
      '</div>' +
      '<div class="actions">' +
      '<button type="button" class="btn sm" id="addLoanSubmit">Add To Board</button>' +
      '<button type="button" class="btn sm secondary" id="modalClose2">Cancel</button>' +
      '</div></div></div>';
    function close() { closeModal(); }
    document.getElementById('modalClose').onclick = close;
    document.getElementById('modalClose2').onclick = close;
    document.getElementById('modalBackdrop').addEventListener('click', function (ev) {
      if (ev.target.id === 'modalBackdrop') close();
    });
    document.getElementById('addLoanSubmit').onclick = function () {
      var id = (document.getElementById('addAriveId').value || '').trim();
      var err = document.getElementById('addLoanErr');
      err.textContent = '';
      if (!id) { err.textContent = 'Arive Loan ID Is Required'; return; }
      var payload = { arive_loan_id: id };
      var nm = (document.getElementById('addBorrowerName').value || '').trim();
      var em = (document.getElementById('addBorrowerEmail').value || '').trim();
      if (nm) payload.borrower_name = nm;
      if (em) payload.borrower_email = em;
      var btn = document.getElementById('addLoanSubmit');
      btn.disabled = true;
      api('/api/loans', { method: 'POST', body: JSON.stringify(payload) })
        .then(function (res) {
          toast(res.action === 'inserted' ? 'Loan Added To Board' : 'Loan Updated On Board');
          closeModal();
          return refresh().then(function () {
            if (res.loan && res.loan.id) openDetail(res.loan.id);
          });
        })
        .catch(function (e) {
          err.textContent = e.message || 'Add failed';
          btn.disabled = false;
        });
    };
    setTimeout(function () {
      var el = document.getElementById('addAriveId');
      if (el) el.focus();
    }, 50);
  }

  function openReminderFlow(loan) {
    var root = document.getElementById('modalRoot');
    if (!loan.borrower_email) {
      root.classList.remove('hidden');
      root.innerHTML =
        '<div class="modal-backdrop" id="modalBackdrop">' +
        '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="remEmailTitle" style="max-width:480px">' +
        '<header><div><h2 id="remEmailTitle">Borrower Email Needed</h2>' +
        '<div class="sub">' + esc(loan.borrower_name || 'Loan') + ' · Arive ID ' + esc(loan.arive_loan_id || '—') + '</div></div>' +
        '<button type="button" class="icon-btn" id="modalClose" aria-label="Close">Close</button></header>' +
        '<div class="body">' +
        '<p class="form-hint">Enter The Borrower Email To Send An Application Reminder. It Will Be Saved On The Loan.</p>' +
        '<div class="form-row"><label for="remEmail">Borrower Email *</label>' +
        '<input id="remEmail" type="email" required placeholder="borrower@example.com"/></div>' +
        '<p class="err" id="remErr" style="min-height:1.2em;margin:0"></p>' +
        '</div>' +
        '<div class="actions">' +
        '<button type="button" class="btn sm" id="remSaveEmail">Save &amp; Continue</button>' +
        '<button type="button" class="btn sm secondary" id="modalClose2">Cancel</button>' +
        '</div></div></div>';
      document.getElementById('modalClose').onclick = function () { openDetail(loan.id); };
      document.getElementById('modalClose2').onclick = function () { openDetail(loan.id); };
      document.getElementById('modalBackdrop').addEventListener('click', function (ev) {
        if (ev.target.id === 'modalBackdrop') openDetail(loan.id);
      });
      document.getElementById('remSaveEmail').onclick = function () {
        var em = (document.getElementById('remEmail').value || '').trim();
        var err = document.getElementById('remErr');
        if (!em) { err.textContent = 'Email Is Required'; return; }
        api('/api/loans/' + loan.id, {
          method: 'PATCH',
          body: JSON.stringify({ borrower_email: em })
        }).then(function (res) {
          toast('Borrower Email Saved');
          openReminderFlow(res.loan);
        }).catch(function (e) {
          err.textContent = e.message || 'Save failed';
        });
      };
      return;
    }

    // Preview template then mailto
    api('/api/loans/' + loan.id + '/reminder', {
      method: 'POST',
      body: JSON.stringify({})
    }).then(function (res) {
      root.classList.remove('hidden');
      root.innerHTML =
        '<div class="modal-backdrop" id="modalBackdrop">' +
        '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="remTitle">' +
        '<header><div><h2 id="remTitle">Send Application Reminder</h2>' +
        '<div class="sub">To ' + esc(res.to) + ' · Via Mailto (Graph Mail.Send Not Granted)</div></div>' +
        '<button type="button" class="icon-btn" id="modalClose" aria-label="Close">Close</button></header>' +
        '<div class="body">' +
        '<p class="form-hint">Opens Your Email App With This Draft. No Internal Arive Link Is Sent To The Borrower. After You Send (Or Save The Draft), Confirm Below To Log It On The Loan.</p>' +
        '<div class="section-title">Subject</div>' +
        '<div style="font-weight:650;margin-bottom:10px">' + esc(res.subject) + '</div>' +
        '<div class="section-title">Message</div>' +
        '<div class="template-box" id="remBody">' + esc(res.body) + '</div>' +
        '<p class="err" id="remErr" style="min-height:1.2em;margin:8px 0 0"></p>' +
        '</div>' +
        '<div class="actions">' +
        '<button type="button" class="btn sm" id="remOpenMail">Open In Email</button>' +
        '<button type="button" class="btn sm secondary" id="remCopy">Copy Template</button>' +
        '<button type="button" class="btn sm" id="remConfirm">Confirm Drafted / Sent</button>' +
        '<button type="button" class="btn sm secondary" id="modalClose2">Back</button>' +
        '</div></div></div>';
      document.getElementById('modalClose').onclick = function () { openDetail(loan.id); };
      document.getElementById('modalClose2').onclick = function () { openDetail(loan.id); };
      document.getElementById('modalBackdrop').addEventListener('click', function (ev) {
        if (ev.target.id === 'modalBackdrop') openDetail(loan.id);
      });
      document.getElementById('remOpenMail').onclick = function () {
        if (res.mailto_url) window.location.href = res.mailto_url;
        else toast('No Mailto URL');
      };
      document.getElementById('remCopy').onclick = function () {
        var text = 'Subject: ' + res.subject + '\\n\\n' + res.body;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { toast('Template Copied'); })
            .catch(function () { toast('Copy Failed — Select Text Manually'); });
        } else {
          toast('Copy Unavailable — Select Text Manually');
        }
      };
      document.getElementById('remConfirm').onclick = function () {
        var btn = document.getElementById('remConfirm');
        btn.disabled = true;
        api('/api/loans/' + loan.id + '/reminder', {
          method: 'POST',
          body: JSON.stringify({ confirm: true })
        }).then(function () {
          toast('Reminder Logged On Loan');
          loadLoans();
          openDetail(loan.id);
        }).catch(function (e) {
          document.getElementById('remErr').textContent = e.message || 'Log failed';
          btn.disabled = false;
        });
      };
    }).catch(function (e) {
      if (e.message && e.message.indexOf('email') >= 0) {
        openReminderFlow(Object.assign({}, loan, { borrower_email: null }));
        return;
      }
      toast(e.message || 'Reminder Failed');
      openDetail(loan.id);
    });
  }

  function openDetail(loanId) {
    state.detailId = loanId;
    var root = document.getElementById('modalRoot');
    root.classList.remove('hidden');
    root.innerHTML = '<div class="modal-backdrop" id="modalBackdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="detailTitle"><header><div><h2 id="detailTitle">Loading…</h2></div><button type="button" class="icon-btn" id="modalClose" aria-label="Close">Close</button></header><div class="body"><div class="empty">Loading…</div></div></div></div>';
    document.getElementById('modalClose').onclick = closeModal;
    document.getElementById('modalBackdrop').addEventListener('click', function (ev) {
      if (ev.target.id === 'modalBackdrop') closeModal();
    });
    api('/api/loans/' + loanId).then(function (data) {
      renderDetail(data.loan, data.notes || []);
    }).catch(function (e) {
      root.querySelector('.body').innerHTML = '<div class="empty">Failed To Load: ' + esc(e.message) + '</div>';
    });
  }

  function renderDetail(loan, notes) {
    var root = document.getElementById('modalRoot');
    if (!root || state.detailId !== loan.id) return;
    var prop = [loan.property_address, loan.property_city, loan.property_state, loan.property_postal].filter(Boolean).join(', ') || '—';
    var manual = currentBoardTab(loan);
    var selected = manual || '';
    var opts = MOVE_OPTIONS.map(function (o) {
      return '<option value="' + o.value + '"' + (selected === o.value ? ' selected' : '') + '>' + esc(o.label) + '</option>';
    }).join('');
    opts = '<option value="">Auto (Arive Stage → ' + esc(TAB_LABELS[stageGuess(loan.stage)] || 'Applications Sent') + ')</option>' + opts;

    var notesHtml;
    if (!notes.length) {
      notesHtml = '<div class="empty" style="padding:16px">No Notes Yet. Add one for the weekly pipeline meeting.</div>';
    } else {
      notesHtml = '<div class="notes-list">' + notes.map(function (n) {
        return '<div class="n"><div class="meta">' + esc(formatDate(n.created_at)) + ' · ' + esc(n.author_email || '—') + '</div><div>' + esc(n.body) + '</div></div>';
      }).join('') + '</div>';
    }

    var arive = loan.deep_link_url
      ? '<a class="link-btn" href="' + esc(loan.deep_link_url) + '" target="_blank" rel="noopener">Open In Arive</a>'
      : '<span class="muted">No Arive Link</span>';

    root.innerHTML =
      '<div class="modal-backdrop" id="modalBackdrop">' +
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="detailTitle">' +
      '<header><div><h2 id="detailTitle">' + esc(loan.borrower_name || 'Loan Detail') + '</h2>' +
      '<div class="sub">Arive ID ' + esc(loan.arive_loan_id || '—') + (manual ? ' · Manual: ' + esc(TAB_LABELS[manual]) : '') + '</div></div>' +
      '<button type="button" class="icon-btn" id="modalClose" aria-label="Close">Close</button></header>' +
      '<div class="body">' +
      '<div class="section-title" style="margin-top:0">Borrower Contact</div>' +
      '<div class="form-row"><label for="editBorrowerName">Borrower Name</label>' +
      '<input id="editBorrowerName" type="text" autocomplete="name" value="' + escAttr(loan.borrower_name || '') + '"/></div>' +
      '<div class="form-row"><label for="editBorrowerEmail">Borrower Email</label>' +
      '<input id="editBorrowerEmail" type="email" autocomplete="email" value="' + escAttr(loan.borrower_email || '') + '"/></div>' +
      '<div class="form-row"><label for="editBorrowerPhone">Borrower Phone</label>' +
      '<input id="editBorrowerPhone" type="tel" autocomplete="tel" value="' + escAttr(loan.borrower_phone || '') + '"/></div>' +
      '<div class="move-row" style="margin-bottom:14px">' +
      '<button type="button" class="btn sm" id="saveBorrowerBtn">Save Borrower</button>' +
      '<span class="muted" id="borrowerSaveStatus" style="font-size:.82rem"></span>' +
      '</div>' +
      '<dl class="dl">' +
      '<dt>Arive Stage</dt><dd>' + esc(titleCaseStage(loan.stage)) + '</dd>' +
      '<dt>Loan Amount</dt><dd>' + esc(formatMoney(loan.base_loan_amount)) + '</dd>' +
      '<dt>Purpose / Type</dt><dd>' + esc([loan.loan_purpose, loan.mortgage_type].filter(Boolean).join(' · ') || '—') + '</dd>' +
      '<dt>Property</dt><dd>' + esc(prop) + '</dd>' +
      '<dt>Referral</dt><dd>' + esc([loan.referral_name, loan.referral_company].filter(Boolean).join(' · ') || '—') + '</dd>' +
      '<dt>LO / LOA / Processor</dt><dd>' + esc([loan.lo_name || loan.lo_email, loan.loa_name || loan.loa_email, loan.processor_name || loan.processor_email].filter(Boolean).join(' / ') || '—') + '</dd>' +
      '<dt>Updated</dt><dd>' + esc(formatDate(loan.updated_at || loan.ingested_at)) + '</dd>' +
      '<dt>Arive</dt><dd>' + arive + '</dd>' +
      '</dl>' +
      '<div class="section-title">Move Board Tab</div>' +
      '<div class="move-row">' +
      '<select id="boardSelect" aria-label="Board tab">' + opts + '</select>' +
      '<button type="button" class="btn sm" id="moveBtn">Move</button>' +
      '</div>' +
      '<div class="section-title">Pipeline Notes</div>' +
      notesHtml +
      '<div class="note-form">' +
      '<textarea id="noteBody" placeholder="Add a note for the weekly {{LO_FIRST}} / {{LOA_FIRST}} pipeline meeting…" maxlength="4000"></textarea>' +
      '<button type="button" class="btn sm" id="addNoteBtn">Add Note</button>' +
      '</div>' +
      '</div>' +
      '<div class="actions">' +
      '<button type="button" class="btn sm" id="reminderBtn">Send Application Reminder</button>' +
      (manual === 'dead'
        ? ''
        : '<button type="button" class="btn sm danger" id="deadBtn">Move To Dead</button>') +
      '<button type="button" class="btn sm secondary" id="modalClose2">Close</button>' +
      '<span class="muted" id="detailStatus" style="margin-left:auto;font-size:.82rem"></span>' +
      '</div></div></div>';

    document.getElementById('modalClose').onclick = closeModal;
    document.getElementById('modalClose2').onclick = closeModal;
    document.getElementById('modalBackdrop').addEventListener('click', function (ev) {
      if (ev.target.id === 'modalBackdrop') closeModal();
    });

    document.getElementById('moveBtn').onclick = function () {
      var sel = document.getElementById('boardSelect');
      var val = sel.value === '' ? null : sel.value;
      var status = document.getElementById('detailStatus');
      status.textContent = 'Moving…';
      api('/api/loans/' + loan.id + '/board-tab', {
        method: 'PATCH',
        body: JSON.stringify({ board_tab: val })
      }).then(function () {
        toast('Moved To ' + (val ? TAB_LABELS[val] : 'Auto (Arive Stage)'));
        closeModal();
        return refresh();
      }).catch(function (e) {
        status.textContent = e.message || 'Move failed';
      });
    };

    document.getElementById('addNoteBtn').onclick = function () {
      var ta = document.getElementById('noteBody');
      var body = (ta.value || '').trim();
      if (!body) { toast('Enter A Note First'); return; }
      var status = document.getElementById('detailStatus');
      status.textContent = 'Saving Note…';
      api('/api/loans/' + loan.id + '/notes', {
        method: 'POST',
        body: JSON.stringify({ body: body })
      }).then(function () {
        toast('Note Saved');
        return api('/api/loans/' + loan.id).then(function (data) {
          renderDetail(data.loan, data.notes || []);
          return loadLoans();
        });
      }).catch(function (e) {
        status.textContent = e.message || 'Save failed';
      });
    };

    var deadBtn = document.getElementById('deadBtn');
    if (deadBtn) {
      deadBtn.onclick = function () {
        var name = loan.borrower_name || 'this loan';
        if (!confirm('Move "' + name + '" to Dead?\\n\\nIt will only appear on the Dead tab. Zap updates will keep it there until you move it back.')) return;
        var status = document.getElementById('detailStatus');
        status.textContent = 'Moving To Dead…';
        api('/api/loans/' + loan.id + '/board-tab', {
          method: 'PATCH',
          body: JSON.stringify({ board_tab: 'dead' })
        }).then(function () {
          toast('Moved To Dead');
          closeModal();
          return refresh();
        }).catch(function (e) {
          status.textContent = e.message || 'Move failed';
        });
      };
    }
    document.getElementById('reminderBtn').onclick = function () {
      openReminderFlow(loan);
    };

    document.getElementById('saveBorrowerBtn').onclick = function () {
      var nameEl = document.getElementById('editBorrowerName');
      var emailEl = document.getElementById('editBorrowerEmail');
      var phoneEl = document.getElementById('editBorrowerPhone');
      var status = document.getElementById('borrowerSaveStatus');
      var btn = document.getElementById('saveBorrowerBtn');
      var payload = {
        borrower_name: (nameEl.value || '').trim(),
        borrower_email: (emailEl.value || '').trim(),
        borrower_phone: (phoneEl.value || '').trim()
      };
      status.textContent = 'Saving…';
      btn.disabled = true;
      api('/api/loans/' + loan.id, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }).then(function (result) {
        var updated = (result && result.loan) || loan;
        state.loansById[updated.id] = updated;
        toast(result && result.unchanged ? 'No Changes' : 'Borrower Saved');
        status.textContent = result && result.unchanged ? 'No changes' : 'Saved';
        return api('/api/loans/' + loan.id).then(function (data) {
          renderDetail(data.loan, data.notes || []);
          return loadLoans();
        });
      }).catch(function (e) {
        status.textContent = e.message || 'Save failed';
        btn.disabled = false;
      });
    };

  }

  function stageGuess(stage) {
    var s = String(stage || '').trim().toUpperCase().replace(/\\s+/g, '_');
    if (!s) return 'applications';
    if (s === 'PREAPPROVED') return 'preapprovals';
    if (s === 'LOAN_SETUP' || s.indexOf('LOAN_SETUP_') === 0) return 'loan_setup';
    if (['DISCLOSURE_SENT','UNDERWRITING_SUBMITTED','APPROVED_WITH_CONDITION','RE_SUBMITTAL','CLEAR_TO_CLOSE','DOCS_OUT','DOCS_SIGNED','SUSPENDED'].indexOf(s) >= 0) return 'in_process';
    if (['LOAN_FUNDED','BROKER_CHECK_RECEIVED','COMMISSION_PAID'].indexOf(s) >= 0) return 'closed';
    return 'applications';
  }

  function setTab(tab) {
    state.tab = tab;
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    document.querySelectorAll('#summaryCards .card').forEach(function (c) {
      c.classList.toggle('active', c.getAttribute('data-tab') === tab);
    });
    loadLoans();
  }

  function loadSummary() {
    return api('/api/summary').then(renderSummary);
  }

  function loadLoans() {
    var body = document.getElementById('panelBody');
    body.innerHTML = '<div class="empty">Loading…</div>';
    if (state.tab === 'referrals') {
      var pqs = state.q ? ('?q=' + encodeURIComponent(state.q)) : '';
      return api('/api/vouchers/partners' + pqs).then(renderLoans).catch(function (e) {
        body.innerHTML = '<div class="empty">Failed To Load Partners: ' + esc(e.message) + '</div>';
      });
    }
    var qs = '?tab=' + encodeURIComponent(state.tab);
    if (state.q) qs += '&q=' + encodeURIComponent(state.q);
    return api('/api/loans' + qs).then(renderLoans).catch(function (e) {
      body.innerHTML = '<div class="empty">Failed To Load: ' + esc(e.message) + '</div>';
    });
  }

  function refresh() {
    return Promise.all([loadSummary(), loadLoans()]);
  }

  function claimTicket(ticket) {
    return fetch('/api/auth/claim', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket: ticket })
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || 'Claim failed');
        if (j && j.token) setToken(j.token);
        return j;
      });
    });
  }

  function boot() {
    var params = new URLSearchParams(location.search);
    var authErr = params.get('auth_error');
    if (authErr) {
      showGate(authErr);
      history.replaceState({}, '', '/');
    }
    var ticket = params.get('login_ticket');
    if (ticket) {
      history.replaceState({}, '', '/');
      document.getElementById('gateErr').textContent = 'Signing you in…';
      return claimTicket(ticket).then(function () {
        return startSession();
      }).catch(function (e) {
        showGate(e.message || 'Sign-in failed');
      });
    }
    return startSession();
  }

  function startSession() {
    return api('/api/me').then(function (me) {
      state.user = me;
      document.getElementById('userPill').textContent = (me.name || me.email) + ' · ' + me.email;
      showApp();
      return refresh();
    }).catch(function (e) {
      if (e.status === 401) {
        showGate(authErrFromUrl() || '');
        return api('/api/auth/config').then(function (cfg) {
          if (cfg && cfg.devBypass) {
            document.getElementById('devBypass').style.display = 'inline-flex';
          }
          if (!cfg || !cfg.microsoftConfigured) {
            document.getElementById('msLogin').style.opacity = '0.6';
          }
        }).catch(function () {});
      }
      showGate(e.message || 'Unable to load session');
    });
  }

  function authErrFromUrl() {
    try {
      return new URLSearchParams(location.search).get('auth_error') || '';
    } catch (e) { return ''; }
  }

  document.getElementById('tabs').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-tab]');
    if (btn) setTab(btn.getAttribute('data-tab'));
  });

  document.getElementById('panelBody').addEventListener('dblclick', function (ev) {
    var tr = ev.target.closest('tr[data-loan-id]');
    if (tr) openDetail(Number(tr.getAttribute('data-loan-id')));
  });

  document.getElementById('panelBody').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button.open-loan');
    if (btn) {
      ev.preventDefault();
      ev.stopPropagation();
      openDetail(Number(btn.getAttribute('data-loan-id')));
    }
  });

  document.getElementById('panelBody').addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter') return;
    var tr = ev.target.closest('tr[data-loan-id]');
    if (tr) openDetail(Number(tr.getAttribute('data-loan-id')));
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && state.detailId) closeModal();
  });

  var searchTimer = null;
  document.getElementById('searchQ').addEventListener('input', function (ev) {
    clearTimeout(searchTimer);
    var v = ev.target.value;
    searchTimer = setTimeout(function () {
      state.q = v.trim();
      loadLoans();
    }, 250);
  });

  document.getElementById('refreshBtn').addEventListener('click', function () { refresh(); });

  document.getElementById('addLoanBtn').addEventListener('click', function () { openAddLoanModal(); });

  document.getElementById('logoutBtn').addEventListener('click', function () {
    clearToken();
    fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).finally(function () {
      showGate('');
      location.href = '/';
    });
  });

  document.getElementById('devBypass').addEventListener('click', function () {
    fetch('/api/auth/dev-bypass', { method: 'POST', credentials: 'same-origin' })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Bypass failed'); return j; }); })
      .then(function () { return startSession(); })
      .catch(function (e) { document.getElementById('gateErr').textContent = e.message; });
  });

  boot();
})();
</script>
</body>
</html>`;
}
