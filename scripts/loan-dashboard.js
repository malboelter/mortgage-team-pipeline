/* ===== LIVE PIPELINE BOARD (real D1 APIs only — never uses sample data) ===== */
var LIVE_PARTNER_DETAIL = { name: null, emails: [], notes: [], totalEmails: 0, hasMore: false, showAllEmails: false, loading: false };
var LIVE_LOAN_EMAILS = { loanId: null, items: [], total: 0, hasMore: false, loading: false, showAll: false };
var LIVE = {
  boardTab: 'applications',
  q: '',
  summary: null,
  loansById: {},
  detailId: null,
  loaded: false
};

var LIVE_TAB_LABELS = {
  applications: 'Applications Sent',
  hold: 'Hold',
  refi: 'Refi Opportunities',
  preapprovals: 'Pre-Approvals',
  construction: 'Construction Loan',
  loan_setup: 'Loan Setup',
  in_process: 'Loans In Process',
  closed: 'Closed Loans',
  dead: 'Dead',
  referrals: 'Referral Partners'
};


var LIVE_MOVE_OPTIONS = [
  { value: 'applications', label: 'Applications Sent' },
  { value: 'hold', label: 'Hold' },
  { value: 'refi', label: 'Refi Opportunities' },
  { value: 'preapprovals', label: 'Pre-Approvals' },
  { value: 'construction', label: 'Construction Loan' },
  { value: 'loan_setup', label: 'Loan Setup' },
  { value: 'in_process', label: 'Loans In Process' },
  { value: 'closed', label: 'Closed Loans' },
  { value: 'dead', label: 'Dead' }
];

var LIVE_EMPTY_HINTS = {
  hold: 'No Loans On Hold. Move a loan here from its detail panel when it is not searching any time soon.',
  refi: 'No Refi Opportunities Yet. Move a loan here from its detail panel.',
  construction: 'No Construction Loans Yet. Move a loan here from its detail panel when it is a construction loan.',
  dead: 'No Dead Loans. Move a loan here from its detail panel to park it off the live board.',
  referrals: null
};


function livePartnerDatalistHtml() {
  var names = [];
  var seen = Object.create(null);
  var lists = [];
  if (LIVE_OUTLOOK.partners && LIVE_OUTLOOK.partners.partners) lists.push(LIVE_OUTLOOK.partners.partners);
  lists.forEach(function (arr) {
    (arr || []).forEach(function (p) {
      var n = String((p && (p.name || p.partner_name)) || '').trim();
      if (!n) return;
      var k = n.toLowerCase();
      if (seen[k]) return;
      seen[k] = 1;
      names.push(n);
    });
  });
  names.sort(function (a, b) { return a.localeCompare(b); });
  return names.map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join('');
}

/** Clickable referral partner name → Partner drawer (details + Loans By Status). */
function livePartnerLinkHtml(name, fallback) {
  var n = String(name || '').trim();
  if (!n) return esc(fallback || '—');
  return '<button type="button" class="ref-link" data-act="live-partner-open" data-id="' + esc(n) + '" title="View ' + esc(n) + ' · Loans By Status">' + esc(n) + '</button>';
}

function liveTitleCaseStage(stage) {
  if (!stage) return '—';
  return String(stage).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, function (c) { return c.toUpperCase(); });
}

function liveFormatDate(v) {
  if (!v) return '—';
  var s = String(v).trim();
  var dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (dateOnly) return dateOnly[2] + '-' + dateOnly[3] + '-' + dateOnly[1];
  var d = new Date(s);
  if (!isNaN(d.getTime())) {
    try {
      var parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        month: '2-digit', day: '2-digit', year: 'numeric'
      }).formatToParts(d);
      var mm = '', dd = '', yyyy = '';
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === 'month') mm = parts[i].value;
        if (parts[i].type === 'day') dd = parts[i].value;
        if (parts[i].type === 'year') yyyy = parts[i].value;
      }
      if (mm && dd && yyyy) return mm + '-' + dd + '-' + yyyy;
    } catch (e) {}
    return String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '-' + d.getFullYear();
  }
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return m[2] + '-' + m[3] + '-' + m[1];
  return s;
}

function liveFormatMoney(n) {
  if (n == null || n === '' || isNaN(Number(n))) return '—';
  return Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
}

var LIVE_TRACKER_ORDER = [
  ['APPRAISAL', 'Appraisal'], ['HOI', 'HOI'], ['TITLE', 'Title'], ['CD', 'CD Status'],
  ['FUNDING_WIRE', 'Funding Wire'], ['SIGNED_DOCS_WITH_LENDER', 'Final Loan Docs'],
  ['PAYROLL', 'Commissions / Payroll'], ['CLIENT_REVIEW', 'Client Review']
];

function liveTrackerDots(sum) {
  if (!sum) return '';
  var doneSet = {};
  (sum.done_names || []).forEach(function (n) { doneSet[n] = 1; });
  var dots = LIVE_TRACKER_ORDER.map(function (t) {
    return '<i class="' + (doneSet[t[0]] ? 'on' : '') + '" title="' + esc(t[1]) + (doneSet[t[0]] ? ': Done' : '') + '"></i>';
  }).join('');
  return '<span class="lt-dots" title="Loan Trackers: ' + (sum.done || 0) + ' Of ' + (sum.total || 8) + ' Done">' + dots +
    '<b>' + (sum.done || 0) + '/' + (sum.total || 8) + '</b></span>';
}

function liveLoadTrackers(loanId) {
  var box = document.getElementById('liveTrackers');
  if (!box) return;
  api('/api/loans/' + loanId + '/trackers').then(function (d) {
    if (LIVE.detailId !== loanId) return;
    liveRenderTrackers(loanId, d);
  }).catch(function (e) {
    box.innerHTML = '<p class="sub">' + esc(e.message || 'Could Not Load Trackers') + '</p>';
  });
}

function liveRenderTrackers(loanId, d) {
  var box = document.getElementById('liveTrackers');
  if (!box) return;
  var statuses = d.statuses || ['Not Started', 'Ordered', 'In Progress', 'Received', 'Complete', 'N/A'];
  var sum = d.summary || { done: 0, total: 8 };
  var rows = (d.trackers || []).map(function (t) {
    var opts = ['<option value="">—</option>'].concat(statuses.map(function (st) {
      return '<option' + (t.status === st ? ' selected' : '') + '>' + esc(st) + '</option>';
    }));
    if (t.status && statuses.indexOf(t.status) < 0) opts.push('<option selected>' + esc(t.status) + '</option>');
    var src = t.source === 'arive' ? '<span class="pill cl-src" title="From Arive (Zapier)">Arive</span>' : (t.source === 'manual' ? '<span class="pill cl-src" title="Set Manually">Manual</span>' : '');
    return '<div class="lt-row' + (t.done ? ' done' : '') + '" data-tracker="' + esc(t.name) + '">' +
      '<span class="lt-name"><i class="lt-dot' + (t.done ? ' on' : '') + '"></i>' + esc(t.label) + '</span>' +
      '<select class="lt-status" aria-label="' + esc(t.label) + ' Status">' + opts.join('') + '</select>' +
      '<input type="date" class="lt-date" aria-label="' + esc(t.label) + ' Date" value="' + esc(t.date || '') + '"/>' +
      '<span class="lt-src">' + src + '</span>' +
      '</div>';
  }).join('');
  box.innerHTML = '<p class="sub lt-sum">' + (sum.done || 0) + ' Of ' + (sum.total || 8) + ' Done · Arive values fill in via Zapier when mapped; a value set here wins. Clear a row to let Arive fill it.</p>' +
    '<div class="lt-head" aria-hidden="true"><span>Tracker</span><span>Status</span><span>Date</span><span></span></div>' + rows +
    '<div class="acts" style="margin-top:8px"><button type="button" class="btn solid" id="liveSaveTrackers">Save Trackers</button><span class="sub" id="liveTrackersStatus"></span></div>';
  document.getElementById('liveSaveTrackers').onclick = function () {
    var btn = this;
    var status = document.getElementById('liveTrackersStatus');
    var payload = [].slice.call(box.querySelectorAll('.lt-row')).map(function (r) {
      return { name: r.getAttribute('data-tracker'), status: r.querySelector('.lt-status').value, date: r.querySelector('.lt-date').value };
    });
    btn.disabled = true;
    status.textContent = 'Saving…';
    api('/api/loans/' + loanId + '/trackers', { method: 'PUT', body: JSON.stringify({ trackers: payload }) }).then(function (res) {
      toast(res && res.changes && res.changes.length ? 'Trackers Saved' : 'No Changes');
      liveRenderTrackers(loanId, res);
      if (S.tab === 'loans') liveLoadLoans();
    }).catch(function (e) {
      status.textContent = e.message || 'Save failed';
      btn.disabled = false;
    });
  };
}

function liveCloseBasisLabel(src, basis) {
  if (src === 'manual') return 'Manual Est. Closing (overrides voucher)';
  if (basis === 'closing') return 'Funding Voucher Closing Date';
  if (src === 'calendar') return 'Calendar closing event';
  if (src === 'arive') return 'Arive Est. Closing / Funding Date';
  return '';
}
var LIVE_OCC = ['Primary Residence', 'Second Home', 'Investment'];
/** Effective occupancy for a loan (+ linked voucher drawer data): manual > voucher > Arive. */
function liveOccupancy(loan, vl) {
  var d = vl && vl.status === 'linked' && vl.display ? vl.display : null;
  if (d && d.occupancy_type) return { label: d.occupancy_type, source: d.occupancy_source || 'voucher' };
  return { label: (loan && loan.occupancy_type) || '', source: (loan && loan.occupancy_source) || '' };
}
/** Template key for future occupancy-specific wording: 'primary' | 'second-home' | 'investment' | ''. */
function liveOccupancyKey(label) {
  return label === 'Second Home' ? 'second-home' : label === 'Investment' ? 'investment' : label === 'Primary Residence' ? 'primary' : '';
}
function liveSrcTag(src) {
  if (src === 'manual') return ' <span class="pill cl-src">Manual</span>';
  if (src === 'arive') return ' <span class="pill cl-src">Arive</span>';
  if (src === 'voucher') return ' <span class="pill pt-src">Voucher</span>';
  if (src === 'partner') return ' <span class="pill pt-src">Referral Partner</span>';
  return '';
}

function liveCurrentBoardTab(L) {
  var m = String(L.board_tab || '').trim().toLowerCase();
  if (m && LIVE_TAB_LABELS[m]) return m;
  return null;
}

function liveStageGuess(stage) {
  var s = String(stage || '').trim().toUpperCase().replace(/\s+/g, '_');
  if (!s) return 'applications';
  if (s === 'PREAPPROVED') return 'preapprovals';
  if (s === 'LOAN_SETUP' || s.indexOf('LOAN_SETUP_') === 0) return 'loan_setup';
  if (['DISCLOSURE_SENT','UNDERWRITING_SUBMITTED','APPROVED_WITH_CONDITION','RE_SUBMITTAL','CLEAR_TO_CLOSE','DOCS_OUT','DOCS_SIGNED','SUSPENDED'].indexOf(s) >= 0) return 'in_process';
  if (['LOAN_FUNDED','BROKER_CHECK_RECEIVED','COMMISSION_PAID'].indexOf(s) >= 0) return 'closed';
  return 'applications';
}

function livePreviewNote(text) {
  if (!text) return '';
  var t = String(text).replace(/\s+/g, ' ').trim();
  if (t.length > 60) t = t.slice(0, 57) + '…';
  return t;
}

function liveDaysSince(iso) {
  if (!iso) return 999;
  var d = new Date(iso);
  if (isNaN(d.getTime())) return 999;
  var now = new Date();
  return Math.floor((now.getTime() - d.getTime()) / 86400000);
}

function viewLoans() {
  var s = LIVE.summary || {};
  var cards = [
    { key: 'applications', label: 'Applications Sent' },
    { key: 'hold', label: 'Hold' },
    { key: 'refi', label: 'Refi Opportunities' },
    { key: 'preapprovals', label: 'Pre-Approvals' },
    { key: 'construction', label: 'Construction Loan' },
    { key: 'loan_setup', label: 'Loan Setup' },
    { key: 'in_process', label: 'Loans In Process' },
    { key: 'closed', label: 'Closed Loans' },
    { key: 'dead', label: 'Dead' },
    { key: 'referrals', label: 'Referral Partners' }
  ];
  var cardHtml = cards.map(function (c) {
    var n = s[c.key] || 0;
    var on = LIVE.boardTab === c.key ? ' aria-pressed="true"' : ' aria-pressed="false"';
    return '<button type="button" class="ld-card" data-act="live-tab" data-id="' + c.key + '"' + on + '>' +
      '<span class="ld-card-label">' + esc(c.label) + '</span>' +
      '<span class="ld-card-val">' + n + '</span></button>';
  }).join('');

  var chips = cards.map(function (c) {
    var n = s[c.key] || 0;
    return '<button type="button" class="chip" data-act="live-tab" data-id="' + c.key + '" aria-pressed="' + (LIVE.boardTab === c.key) + '">' +
      esc(c.label) + ' ' + n + '</button>';
  }).join('');

  var meta = [];
  if (s.total != null) meta.push(s.total + ' Team Loans');
  if (s.lastWebhookAt) meta.push('Last Webhook ' + liveFormatDate(s.lastWebhookAt));

  var h = '<div class="ld-cards">' + cardHtml + '</div>';
  h += '<div class="ld-toolbar">' +
    '<div class="chips ld-chips" role="group" aria-label="Board tabs">' + chips + '</div>' +
    '<div class="ld-actions">' +
    '<input type="search" id="liveSearch" class="ld-search" placeholder="Search All Loans…" title="Searches every tab: borrower name, email, phone, address, Arive ID" autocomplete="off" value="' + esc(LIVE.q) + '"/>' +
    '<button type="button" class="btn solid" data-act="live-add">Add Loan</button>' +
    '<button type="button" class="btn" data-act="live-refresh">Refresh</button>' +
    '</div></div>';
  h += '<section class="panel ld-panel">' +
    '<div class="panel-h"><h2>' + esc(LIVE_TAB_LABELS[LIVE.boardTab] || 'Loans') + '</h2><span id="livePanelMeta">' + esc(meta.join(' · ')) + '</span></div>' +
    '<div id="livePanelBody"><div class="empty">Loading…</div></div>' +
    '<p class="legend" style="padding:10px 16px 14px">Only loans where Loan Officer = {{LO_FIRST}}, LOA = {{LOA_FIRST}}, and Processor = {{PROC_FIRST}} are shown. Open a row for details, notes, and board moves. Dates are MM-DD-YYYY.</p>' +
    '</section>';
  return h;
}

function liveRenderTable(payload) {
  var body = document.getElementById('livePanelBody');
  if (!body) return;
  LIVE.loansById = {};
  LIVE.tablePayload = payload;
  var lk = crmListKey();
  if (LIVE.boardTab === 'referrals') {
    var partners = (payload && payload.partners) || [];
    if (!partners.length) {
      body.innerHTML = '<div class="empty">No Referral Partners Found In Funding Vouchers For {{LO_NAME}}' + (LIVE.q ? ' Matching Your Search' : '') + '.</div>';
      return;
    }
    body.innerHTML = crmBarHtml(lk) + '<div id="crmResults" data-crm-list="' + esc(lk) + '"></div>' +
      '<p class="legend" style="padding:10px 16px 14px">Funding Vouchers (read-only, {{LO_NAME}} loans) plus partners added here. Duplicate spellings are combined (aliases map alternate spellings to one partner). Broadcast emails use the partner email saved on the Partners page.</p>';
    crmRefresh(lk);
    // Partner emails (for Has Email + Broadcast) come from the Partners list; load it once if needed
    if (!(LIVE_OUTLOOK.partners && LIVE_OUTLOOK.partners.partners)) {
      api('/api/outlook/partners').then(function (d) { LIVE_OUTLOOK.partners = d; CRM.cache = null; if (LIVE.boardTab === 'referrals' && LIVE.tablePayload === payload) crmRebuildBar(lk); }).catch(function () {});
    }
    return;
  }
  var loans = (payload && payload.loans) || [];
  loans.forEach(function (L) { if (L.id && L.source !== 'voucher') LIVE.loansById[L.id] = L; });
  if (!loans.length) {
    var hint = LIVE_EMPTY_HINTS[LIVE.boardTab];
    var msg = hint || ('No Team-Matched Loans In This Tab' + (LIVE.q ? ' Matching Your Search' : '') + '.');
    body.innerHTML = '<div class="empty">' + msg + '</div>';
    return;
  }
  body.innerHTML = (LIVE.boardTab === 'closed' ? liveClosedYtdHtml(payload) : '') + crmBarHtml(lk) + '<div id="crmResults" data-crm-list="' + esc(lk) + '"></div>';
  crmRefresh(lk);
}

/** Filtered board rows → table HTML (called by crmRefresh; filters run client-side on the loaded payload). */
function liveBoardResultsHtml(lk) {
  var payload = LIVE.tablePayload || {};
  var models = crmFiltered(lk);
  var canSel = crmCanBroadcast(lk);
  var cbTh = canSel ? '<th class="crm-cb-cell"><input type="checkbox" class="crm-cb-all" data-crm-list="' + esc(lk) + '" aria-label="Select All Shown"></th>' : '';
  if (LIVE.boardTab === 'referrals') {
    var prows = models.map(function (m) {
      var P = m.raw;
      return '<tr class="partner-row" data-act="live-partner-open" data-id="' + esc(P.partner_name || '') + '" style="cursor:pointer">' +
        (canSel ? crmCbCell(lk, m, 'td') : '') +
        '<td><strong>' + esc(P.partner_name || '—') + '</strong>' + (m.email ? '<span class="sub">' + esc(m.email) + '</span>' : '') + '</td>' +
        '<td class="num">' + esc(String(P.closed_count || 0)) + '</td>' +
        '<td class="num">' + esc(liveFmtClosedVolume(P.closed_volume)) + '</td>' +
        '<td>' + esc(P.last_closing_date || P.last_referral_date ? liveFormatDate(P.last_closing_date || P.last_referral_date) : '—') + '</td>' +
        '</tr>';
    }).join('');
    if (!models.length) return '<div class="empty">No Partners Match These Filters.</div>';
    return '<div class="ld-table-wrap"><table class="ld-table"><thead><tr>' + cbTh +
      '<th>Partner</th><th class="num">Closed</th><th class="num">Closed Volume</th><th>Last Close</th>' +
      '</tr></thead><tbody>' + prows + '</tbody></table></div>';
  }
  if (!models.length) return '<div class="empty">No Loans Match These Filters. <button type="button" class="linkish" data-crm-clear="' + esc(lk) + '">Clear All Filters</button></div>';
  var showCL = LIVE.boardTab === 'loan_setup' || LIVE.boardTab === 'in_process';
  var isClosedTab = LIVE.boardTab === 'closed';
  var closedTotal = models.length;
  var closedMore = false;
  if (isClosedTab && !LIVE.closedShowAll && models.length > LIVE_CLOSED_PAGE) {
    models = models.slice(0, LIVE_CLOSED_PAGE);
    closedMore = true;
  }
  var rows = models.map(function (m) {
    var L = m.raw;
    var prop = [L.property_address, L.property_city, L.property_state].filter(Boolean).join(', ') || '—';
    var link = L.deep_link_url
      ? '<a class="ld-link" href="' + esc(L.deep_link_url) + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">Open In Arive</a>'
      : '—';
    var notePrev = livePreviewNote(L.latest_note);
    var manual = liveCurrentBoardTab(L);
    // Manually moved loans show only the board stage pill; the Manual indicator + Arive stage live in the Open drawer.
    var stageCell = manual
      ? '<span class="pill">' + esc(LIVE_TAB_LABELS[manual] || manual) + '</span>'
      : esc(liveTitleCaseStage(L.stage));
    var canOpen = L.id && L.source !== 'voucher';
    var openAct = canOpen ? (' data-act="live-open" data-id="' + L.id + '" tabindex="0"') : '';
    return '<tr' + openAct + '>' + (canSel ? crmCbCell(lk, m, 'td') : '') +
      '<td>' + (showCL && canOpen
        ? '<button type="button" class="ld-name-link" data-act="live-open" data-id="' + L.id + '" title="Open Loan Details & Trackers">' + esc(liveHouseholdName(L) || '—') + '</button>' + liveTrackerDots(L.tracker_summary)
        : esc(liveHouseholdName(L) || '—')) + liveNeedsListChip(L) + (isClosedTab ? liveVoucherPill(L) : (L.source === 'voucher' ? ' <span class="pill">Voucher</span>' : (L.source === 'arive+voucher' ? ' <span class="pill">Arive+Voucher</span>' : ''))) + '</td>' +
      '<td>' + stageCell + '</td>' +
      '<td class="num">' + esc(liveFormatMoney(L.base_loan_amount)) + '</td>' +
      '<td class="occ-cell" title="' + esc(L.occupancy_type ? L.occupancy_type + (L.occupancy_source ? ' (' + (L.occupancy_source === 'manual' ? 'Manual' : L.occupancy_source === 'voucher' ? 'Funding Voucher' : 'Arive') + ')' : '') : '') + '">' + esc(L.occupancy_type || '—') + '</td>' +
      (isClosedTab ? '<td class="date-cell" title="' + esc(liveCloseBasisLabel(L.closing_date_source, L.closing_date_basis)) + '">' + esc(L.closing_date ? liveFormatDate(String(L.closing_date).slice(0, 10)) : '—') + (L.closing_date && (L.closing_date_source === 'voucher' || L.closing_date_source === 'manual') ? liveSrcTag(L.closing_date_source) : '') + '</td>' +
        '<td class="lender-cell" title="' + esc((L.lender || '') + (L.lender_source === 'voucher' ? ' (Funding Voucher)' : L.lender_source === 'manual' ? ' (Manual)' : '')) + '">' + esc(L.lender || '—') + (L.lender && L.lender_source === 'voucher' ? ' <span class="pill pt-src">Voucher</span>' : '') + '</td>' +
        '<td class="num rate-cell" title="' + esc(L.interest_rate != null ? 'Interest Rate (' + liveSrcLabel(L.interest_rate_source) + ')' : 'No Interest Rate On File') + '">' + esc(liveFmtRate(L.interest_rate)) + (L.interest_rate_source === 'manual' ? liveSrcTag('manual') : '') + '</td>' +
        '<td class="num" title="' + esc(L.fico != null ? 'FICO (' + liveSrcLabel(L.fico_source) + ')' : 'No FICO On File') + '">' + esc(L.fico != null ? String(L.fico) : '—') + (L.fico_source === 'manual' ? liveSrcTag('manual') : '') + '</td>' +
        '<td class="prog-cell">' + liveProgramPills(L) + '</td>' +
        '<td class="na-cell">' + liveNextActionHtml(L.id) + '</td>' : '') +
      (showCL
        ? '<td class="date-cell">' + esc(L.est_closing_date ? liveFormatDate(String(L.est_closing_date).slice(0, 10)) : '—') + '</td>' +
          '<td class="lender-cell" title="' + esc(L.lender || '') + '">' + esc(L.lender || '—') + '</td>'
        : '') +
      '<td class="prop-cell">' + esc(prop) + '</td>' +
      '<td class="ref-cell">' + (L.referral_name ? livePartnerLinkHtml(L.referral_name) : esc(L.referral_company || '—')) + '</td>' +
      '<td class="note-cell" title="' + esc(L.latest_note || '') + '">' + esc(notePrev || '—') + '</td>' +
      '<td class="action-cell" title="' + esc(L.latest_note || L.last_action || '') + '">' + esc(L.last_action || '—') + '</td>' +
      '<td>' + esc(L.last_action_at ? liveFormatDate(L.last_action_at) : '—') + '</td>' +
      '<td>' + esc(liveFormatDate(L.updated_at || L.ingested_at)) + '</td>' +
      '<td class="actions-cell">' + (canOpen ? ('<button type="button" class="btn quiet ld-open" data-act="live-open" data-id="' + L.id + '">Open</button>') : '') +
        (canOpen ? '<button type="button" class="tx-icon-btn we-icon-btn we-row" data-we-loan="' + L.id + '" title="Write Email To ' + esc(liveHouseholdName(L) || 'Client') + (L.borrower_email ? ' · ' + esc(L.borrower_email) : ' (No Email On File Yet)') + '" aria-label="Write Email To ' + esc(liveHouseholdName(L) || 'Client') + '">' + WE_ICON + '</button>' : '') + link + '</td>' +
      '</tr>';
  }).join('');
  var more = (isClosedTab && (closedMore || LIVE.closedShowAll) && closedTotal > LIVE_CLOSED_PAGE)
    ? '<div class="td-more ld-closed-more"><button type="button" class="btn quiet" data-act="live-closed-more">' +
      (LIVE.closedShowAll ? 'Show Less' : ('Show More (' + (closedTotal - LIVE_CLOSED_PAGE) + ' more)')) + '</button></div>'
    : '';
  return '<div class="ld-table-wrap"><table class="ld-table' + (showCL ? ' ld-table-cl' : '') + (isClosedTab ? ' ld-table-closed' : '') + '"><thead><tr>' + cbTh +
    '<th>Borrower</th><th>Stage</th><th class="num">Loan Amount</th><th>Occupancy</th>' + (isClosedTab ? '<th>Close Date</th><th>Lender</th><th class="num">Rate</th><th class="num">FICO</th><th>Program</th><th>Next Action</th>' : '') + (showCL ? '<th>Est. Closing</th><th>Lender</th>' : '') + '<th>Property</th><th>Referral</th><th>Notes</th><th>Last Action</th><th>Last Action Date</th><th>Updated</th><th>Actions</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table></div>' + more;
}

/** Closed Loans header: {{LO_FIRST}}'s YTD closed count + volume from vouchers (source of truth). */
function liveClosedYtdHtml(payload, opts) {
  var y = payload && payload.voucher_ytd;
  if (!y) return '';
  var ytdOnly = !!(opts && opts.ytdOnly);
  var fmtM = function (v) { v = Number(v) || 0; return v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : liveFormatMoney(v); };
  var delta = function (cur, prev, money) {
    if (!prev) return '';
    var pct = Math.round(((cur - prev) / prev) * 100);
    return '<span class="cy-delta ' + (pct >= 0 ? 'up' : 'down') + '">' + (pct >= 0 ? '▲ ' : '▼ ') + Math.abs(pct) + '%</span>';
  };
  var thru = String(y.through || '').slice(5).replace('-', '-');
  var lab = function (d) { var p = String(d || '').split('-'); return p.length === 3 ? p[1] + '-' + p[2] : d; };
  var linked = payload.voucher_linked_count, unl = payload.voucher_unlinked_count;
  return '<div class="cy-wrap' + (ytdOnly ? ' cy-two' : '') + '" role="group" aria-label="Year To Date">' +
    '<div class="cy-card"><span class="cy-k">Closed YTD ' + esc(String(y.year)) + '</span><b>' + esc(String(y.count)) + '</b>' +
      '<span class="cy-sub">vs ' + esc(String(y.prior_count)) + ' Same Period ' + esc(String(y.prior_year)) + ' ' + delta(y.count, y.prior_count) + '</span></div>' +
    '<div class="cy-card"><span class="cy-k">YTD Loan Volume ' + esc(String(y.year)) + '</span><b>' + esc(fmtM(y.volume)) + '</b>' +
      '<span class="cy-sub">vs ' + esc(fmtM(y.prior_volume)) + ' Same Period ' + esc(String(y.prior_year)) + ' ' + delta(y.volume, y.prior_volume) + '</span></div>' +
    (ytdOnly ? '' : '<div class="cy-card"><span class="cy-k">Arive Loans Linked To Vouchers</span><b>' + esc(String(linked != null ? linked : '—')) + '<small> / ' + esc(String((linked || 0) + (unl || 0))) + '</small></b>' +
      '<span class="cy-sub">' + (unl ? esc(String(unl)) + ' Voucher Not Linked' : 'All Linked') + '</span></div>') +
    '<p class="cy-note">{{LO_NAME}} Funding Vouchers (source of truth), closed by voucher close date, 01-01 through ' + esc(lab(y.through)) + ' each year.' +
      (ytdOnly ? '' : ' <button type="button" class="btn quiet sv-manage-btn" data-act="sv-manage">Manage Lenders / Servicers</button>') + '</p>' +
    '</div>';
}



function liveDisplayBday(iso) {
  if (!iso) return '';
  var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? (m[2] + '-' + m[3] + '-' + m[1]) : String(iso);
}
function liveBdayStatus(loan) {
  var parts = [];
  if (loan.borrower_birthday) parts.push('Borrower: ' + liveDisplayBday(loan.borrower_birthday) + (loan.borrower_birthday_source ? ' (' + liveTitleCaseWords(loan.borrower_birthday_source) + ')' : ''));
  if (loan.co_borrower_birthday) parts.push('Co-Borrower: ' + liveDisplayBday(loan.co_borrower_birthday) + (loan.co_borrower_birthday_source ? ' (' + liveTitleCaseWords(loan.co_borrower_birthday_source) + ')' : ''));
  return parts.join(' · ') || 'Not Set — Add Manually Or Via Arive / Outlook Sync';
}

/* ---- Closed-loan action items (post-close to-dos; same records as Today) ---- */
var PC_ACT_ORDER = ['day_after', 'first_payment', 'six_month', 'anniversary', 'birthday'];
var PC_ACT_LABEL = { day_after: 'Day After Email', first_payment: 'First Payment Email', six_month: '6 Month Check-In', anniversary: 'Anniversary', birthday: 'Birthday' };
var PC_ACT_TITLE = { day_after: 'Day After Closing Email / Review Request', first_payment: 'First Payment Email', six_month: '6 Month Check-In', anniversary: 'Year Anniversary', birthday: 'Birthday Email' };
function liveTodayCT() { return liveTodayDayKey(new Date()); }
function liveAnnivYear(t) {
  var m = String(t && t.auto_key || '').match(/:y(\d+)$/);
  if (m) return Number(m[1]);
  return 1;
}
function liveAnnivTitle(t) {
  var y = liveAnnivYear(t);
  return y <= 1 ? '1 Year Anniversary' : (y + ' Year Anniversary');
}
function liveAnnivLabel(t) {
  var y = liveAnnivYear(t);
  return y <= 1 ? 'Anniversary' : (y + ' Yr Anniversary');
}
function liveActTitle(t) {
  if (t.kind === 'anniversary') return liveAnnivTitle(t);
  if (t.kind === 'birthday') return t.text || 'Birthday Email';
  return PC_ACT_TITLE[t.kind] || t.kind;
}
function liveActLabel(t) {
  if (t.kind === 'anniversary') return liveAnnivLabel(t);
  if (t.kind === 'birthday') return 'Birthday';
  return PC_ACT_LABEL[t.kind] || t.kind;
}
function liveLoanActionTodos(loanId) {
  var ids = [Number(loanId)];
  var L = LIVE.loansById && LIVE.loansById[Number(loanId)];
  var alias = L && L.board_alias_loan_ids;
  if (alias && alias.length) alias.forEach(function (id) { if (ids.indexOf(Number(id)) < 0) ids.push(Number(id)); });
  var seen = {};
  return (LIVE_TODOS.items || []).filter(function (t) {
    if (t.dismissed_at || ids.indexOf(Number(t.loan_id)) < 0 || PC_ACT_ORDER.indexOf(t.kind) < 0) return false;
    var k = t.kind === 'anniversary' ? ('anniversary:' + liveAnnivYear(t)) : t.kind;
    if (seen[k]) return false;
    seen[k] = 1;
    return true;
  }).sort(function (a, b) { return PC_ACT_ORDER.indexOf(a.kind) - PC_ACT_ORDER.indexOf(b.kind) || String(a.due_date || '').localeCompare(String(b.due_date || '')); });
}
function liveActState(t) {
  if (Number(t.done)) return 'done';
  var due = t.due_date ? String(t.due_date).slice(0, 10) : '';
  return due && due < liveTodayCT() ? 'overdue' : 'open';
}
function liveActEmailAttrs(t) {
  if (t.kind === 'first_payment') return 'data-act="fp-email-open" data-id="' + t.loan_id + '"';
  if (t.kind === 'birthday') return 'data-act="pc-email-open" data-kind="birthday" data-id="' + t.loan_id + '" data-year="' + esc(String(t.auto_key || '')) + '"';
  if (t.kind === 'anniversary') return 'data-act="pc-email-open" data-kind="anniversary" data-id="' + t.loan_id + '" data-year="' + liveAnnivYear(t) + '"';
  return 'data-act="pc-email-open" data-kind="' + t.kind + '" data-id="' + t.loan_id + '"';
}
function liveNextActionHtml(loanId) {
  var open = liveLoanActionTodos(loanId).filter(function (t) { return !Number(t.done); })
    .sort(function (a, b) { return String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')); });
  if (!LIVE_TODOS.items) return '<span class="sub">…</span>';
  if (!open.length) return '<span class="sub">—</span>';
  var t = open[0], st = liveActState(t), due = t.due_date ? String(t.due_date).slice(5, 10) : '';
  return '<button type="button" class="na-btn na-' + st + '" ' + liveActEmailAttrs(t) + ' title="' + esc(liveActTitle(t) + (t.due_date ? ' · Due ' + liveFormatDate(String(t.due_date).slice(0, 10)) : '')) + '">' +
    esc(liveActLabel(t)) + (due ? ' · ' + (st === 'overdue' ? 'Overdue ' : 'Due ') + esc(due) : '') + '</button>';
}
function liveActionItemsHtml(loanId) {
  var list = liveLoanActionTodos(loanId);
  var h = '<h3>Action Items</h3><div class="act-items" id="liveActItems">';
  if (!LIVE_TODOS.items) return h + '<div class="sub">Loading…</div></div>';
  if (!list.length) return h + '<div class="sub">No Post-Close Action Items For This Loan Yet.</div></div>';
  h += list.map(function (t) {
    var st = liveActState(t);
    return '<div class="act-row act-' + st + '"><label class="act-chk"><input type="checkbox" data-act-toggle="' + t.id + '"' + (st === 'done' ? ' checked' : '') + '/>' +
      '<span class="act-t">' + esc(liveActTitle(t)) + '</span></label>' +
      '<span class="act-due">' + (t.due_date ? esc(liveFormatDate(String(t.due_date).slice(0, 10))) : '—') + '</span>' +
      '<span class="pill act-st act-st-' + st + '">' + (st === 'done' ? 'Done' : st === 'overdue' ? 'Overdue' : 'Open') + '</span>' +
      '<button type="button" class="btn quiet act-email" ' + liveActEmailAttrs(t) + '>Email</button></div>';
  }).join('');
  return h + '</div>';
}
function liveWireActionItems(loanId) {
  var box = document.getElementById('liveActItems');
  if (!box) return;
  box.querySelectorAll('[data-act-toggle]').forEach(function (cb) {
    cb.onchange = function () {
      cb.disabled = true;
      api('/api/todos/' + cb.getAttribute('data-act-toggle') + '/toggle', { method: 'POST' }).then(function () {
        return liveLoadTodos();
      }).then(function () {
        var wrap = document.getElementById('liveActItems');
        if (wrap && wrap.parentNode) { var tmp = document.createElement('div'); tmp.innerHTML = liveActionItemsHtml(loanId); wrap.replaceWith(tmp.querySelector('#liveActItems')); liveWireActionItems(loanId); }
        toast('Action Item Updated');
        if (LIVE.boardTab === 'closed' && LIVE.lastPayload) liveRenderTable(LIVE.lastPayload);
      }).catch(function (e) { cb.disabled = false; toast(e.message || 'Update Failed'); });
    };
  });
}

/* ---- Post-close to-dos: Day After / 6 Month / Anniversary (templates later; never auto-sent) ---- */
var POSTCLOSE_TEMPLATES = /*__POSTCLOSE_TEMPLATES__*/{};
var PC_LINKS = {
  'Google Review Link': '{{GOOGLE_REVIEW_URL}}',
  'Zillow Review Link': '{{ZILLOW_REVIEW_URL}}',
  'Facebook Review Link': '{{FACEBOOK_REVIEW_URL}}'
};
function livePcFill(tpl, household, occupancy) {
  var fn = liveBorrowerFirstNames(household);
  var multi = /&/.test(fn);
  return tpl.replace(/\[First Name(?:\(s\))?\]/g, fn)
    .replace(/\[Occupancy(?: Type)?\]/g, function (m0) { return occupancy || m0; })
    .replace(/\bwith you both\b/g, multi ? 'with you both' : 'with you')
    .replace(/\[(Google|Zillow|Facebook) Review Link\]/gi, function (m0, k) { return PC_LINKS[k.charAt(0).toUpperCase() + k.slice(1).toLowerCase() + ' Review Link'] || m0; });
}
var PC_STEPS = {
  day_after: { chip: 'Day After Email', title: 'Day After Closing Email / Review Request', slot: 'day-after-closing', subject: 'Thank You!' },
  six_month: { chip: '6 Month Check-In', title: '6 Month Check-In', slot: 'six-month-check-in', subject: 'Checking In',
    subjects: { construction: 'How’s Everything Going with the Build?', purchase: 'How’s Everything Going with the House?', refinance: 'Just checking in!' } },
  anniversary: { chip: 'Anniversary', title: 'Year Anniversary', slot: 'year-anniversary', subject: 'Happy Home Loan Anniversary!',
    subjects: { purchase: 'Happy 1 Year Home Anniversary!', refinance: 'It’s Been a Year! Just Checking In' },
    subjectsByYear: {
      1: { purchase: 'Happy 1 Year Home Anniversary!', refinance: 'It’s Been a Year! Just Checking In' },
      2: { purchase: 'Happy 2 Year Home Anniversary!', refinance: 'Two Years In! Just Checking In' },
      3: { purchase: 'Happy 3 Year Home Anniversary!', refinance: 'Three Years In! Just Checking In' },
      4: { purchase: 'Happy 4 Year Home Anniversary!', refinance: 'Four Years In! Just Checking In' },
      5: { purchase: 'Happy Home Anniversary!', refinance: 'Happy Refinance Anniversary!' }
    }
  },
  birthday: { chip: 'Birthday', title: 'Birthday Email', slot: 'birthday', subject: 'Happy Birthday!' }
};
function liveAnnivVariant(year) {
  var n = Number(year) || 1;
  if (n <= 1) return '';
  if (n === 2) return '-y2';
  if (n === 3) return '-y3';
  if (n === 4) return '-y4';
  return ['-y5a', '-y5b', '-y5c'][(n - 5) % 3];
}
function liveOpenPostCloseEmail(kind, loanId, yearOpt) {
  var st = PC_STEPS[kind]; if (!st) return;
  var annYear = kind === 'anniversary' ? (Number(yearOpt) || 1) : 1;
  var title = kind === 'anniversary' ? (annYear <= 1 ? '1 Year Anniversary' : (annYear + ' Year Anniversary')) : st.title;
  var el = document.getElementById('drawer');
  S.drawer = { kind: 'live-pc-email', id: loanId }; LIVE.detailId = loanId;
  el.innerHTML = '<div class="dr-h"><div><h2>' + esc(title) + '</h2><p>Loading…</p></div><button class="btn quiet" data-act="live-close">Close</button></div>';
  el.classList.add('open'); var scrim = document.getElementById('scrim'); if (scrim) scrim.hidden = false;
  Promise.all([api('/api/loans/' + loanId), liveSendAsLoad().catch(function () { return null; })]).then(function (both) {
    var data = both[0];
    var loan = data.loan || {}; var vl = data.voucher_link;
    var pkey = liveFirstPaymentTemplateKey(loan.loan_purpose);
    // 6 Month construction template takes priority over purchase/refinance when the loan is a construction file.
    if (kind === 'six_month' && liveIsConstructionLoan(loan, vl)) pkey = 'construction';
    // Day After, 6 Month and Year Anniversary are split by purpose (like First Payment); birthday is a single template
    var split = kind === 'day_after' || kind === 'six_month' || kind === 'anniversary';
    var slot = st.slot;
    if (kind === 'anniversary') slot = 'year-anniversary' + liveAnnivVariant(annYear);
    var tplKey = kind === 'birthday' ? 'birthday' : (POSTCLOSE_TEMPLATES[slot + '-' + pkey] ? slot + '-' + pkey : (split ? '' : slot));
    var tpl = String(POSTCLOSE_TEMPLATES[tplKey] || '').replace(/\s+$/, '');
    var subjMap = (kind === 'anniversary' && st.subjectsByYear) ? (st.subjectsByYear[Math.min(annYear, 5)] || st.subjectsByYear[5]) : st.subjects;
    var subject = (subjMap && subjMap[pkey]) || st.subject;
    var household = (vl && vl.status === 'linked' && vl.voucher && vl.voucher.borrower_name) || liveHouseholdName(loan);
    var h = '<div id="pcWrap"><div class="dr-h"><div><h2>' + esc(title) + '</h2><p>' + esc(loan.borrower_name || '') + '</p></div><button class="btn quiet" data-act="live-close">Close</button></div>';
    var to = liveToEmails(loan);
    var hasNotes = !!String(loan.personal_notes || '').trim();
    // Personalize (Workers AI): Day After + 6 Month + Year Anniversary (purchase / refinance)
    var aiKey = tpl ? (kind + (tplKey !== st.slot ? '_' + pkey : '')) : '';
    var canAi = !!aiKey && (kind === 'day_after' || kind === 'six_month' || kind === 'anniversary');
    var occ = liveOccupancy(loan, vl).label; // available for future Second Home / Investment wording (liveOccupancyKey)
    // Her template text, with only the sender swaps: team line names + closing (no typed name after it).
    var buildOrig = function (snd) { return liveSenderizeTemplate(livePcFill(tpl, household, occ), snd); };
    if (!tpl) {
      h += '<div class="fp-warn">Template Coming Soon. {{LOA_FIRST}} will send this email’s text; it will appear here automatically once added.</div>';
    } else {
      var filled = buildOrig(liveSendAsCurrent());
      LIVE.pcMail = { original: filled, personalized: null, showing: 'original', subject: subject, to: to };
      h += liveSendAsHtml('pc') +
        '<div class="fp-mail"><div class="fp-hdr">To: <b>' + esc(to || '—') + '</b><br>Subject: <b>' + esc(subject) + '</b>' +
        '<span class="pc-ver" id="pcVer">Original</span></div>' +
        '<div class="fp-body pc-edit" id="pcBody" contenteditable="true" spellcheck="true">' + livePcBodyHtml(filled) + '</div></div>' +
        '<div class="pc-ai-status" id="pcAiStatus" hidden></div>' +
        liveMailActionsHtml('pc',
          (canAi ? '<button type="button" class="btn pc-ai-btn" id="pcPersonalize"' + (hasNotes ? '' : ' disabled title="Add Personal Notes on the loan first"') + '>✨ Personalize</button>' +
            '<button type="button" class="btn quiet" id="pcToggle" hidden>Use Original</button>' : '') +
          '<button type="button" class="btn quiet" id="pcCopyText">Copy Plain Text</button>') +
        '<p class="sub" style="margin:4px 0 0">Nothing is sent automatically.</p>' +
        (canAi && !hasNotes ? '<p class="pc-hint" id="pcNoNotes">Add Personal Notes on the loan (Open Loan → Personal Notes) to personalize this email with AI.</p>' : '') +
        '<p class="pc-hint">You can edit the text above before copying. Copy Email keeps the review link clickable and adds the signature.</p>' +
        liveSigBoxHtml('pc');
    }
    h += '<div class="acts" style="margin-top:14px"><button type="button" class="btn quiet" id="pcBack">Open Loan</button></div></div>';
    el.innerHTML = h;
    document.getElementById('pcBack').onclick = function () { liveOpenDetail(loanId); };
    if (!tpl) return;
    var M = LIVE.pcMail;
    var bodyEl = document.getElementById('pcBody');
    var cur = function () { return livePcReadBody(bodyEl); };
    var pb = document.getElementById('pcPersonalize');
    var tg = document.getElementById('pcToggle');
    var stEl = document.getElementById('pcAiStatus');
    var ver = document.getElementById('pcVer');
    var ma = null;
    var sa = liveSendAsWire(document.getElementById('pcWrap'), 'pc', function (snd, why) {
      if (why) { if (ma) ma.refresh(); return; }
      // Sender switched: rebuild her template for the new sender; an AI version was written for the old sender, so drop it.
      var hadAi = !!M.personalized;
      M.original = buildOrig(snd); M.personalized = null; show('original', true);
      if (pb) pb.textContent = '✨ Personalize';
      stEl.hidden = !hadAi; stEl.className = 'pc-ai-status'; stEl.textContent = hadAi ? 'Switched to ' + snd.first + '. Click Personalize again to write the added sentences in ' + snd.first + '’s voice.' : '';
      toast('Writing As ' + snd.first);
    });
    ma = liveMailActionsWire('pc', sa, function () { return { to: String(M.to || '').split(/\s*,\s*/).filter(Boolean), subject: M.subject, text: cur().raw, loanId: loanId }; }, null);
    document.getElementById('pcCopyText').onclick = function () { var e2 = liveEmailWithSig(cur().raw, sa.sender(), sa.incSig()); liveTxCopy('Subject: ' + M.subject + '\n\n' + e2.text).then(function () { toast('Plain Text Copied'); }); };
    var show = function (which, noSave) {
      // keep manual edits of the version being left
      if (!noSave) { if (M.showing === 'personalized') M.personalized = cur().raw; else M.original = cur().raw; }
      M.showing = which;
      bodyEl.innerHTML = livePcBodyHtml(which === 'personalized' ? M.personalized : M.original);
      if (ver) { ver.textContent = which === 'personalized' ? 'Personalized (AI)' : 'Original'; ver.className = 'pc-ver' + (which === 'personalized' ? ' pc-ver-ai' : ''); }
      if (tg) { tg.hidden = !M.personalized; tg.textContent = which === 'personalized' ? 'Use Original' : 'Use Personalized'; }
      if (ma) ma.refresh();
    };
    bodyEl.addEventListener('input', function () { if (ma) ma.refresh(); });
    if (tg) tg.onclick = function () { show(M.showing === 'personalized' ? 'original' : 'personalized'); };
    if (pb) pb.onclick = function () {
      if (!hasNotes) { toast('Add Personal Notes First'); return; }
      var base = M.showing === 'original' ? cur().raw : M.original;
      var snd = sa.sender();
      pb.disabled = true; pb.textContent = 'Personalizing…'; bodyEl.classList.add('pc-loading');
      stEl.hidden = false; stEl.className = 'pc-ai-status'; stEl.innerHTML = '<span class="pc-spin"></span> Personalizing with AI in ' + esc(snd.first) + '’s voice using the personal notes… (about 5–15 seconds)';
      api('/api/loans/' + loanId + '/personalize-email', { method: 'POST', body: JSON.stringify({ templateKey: aiKey, text: base, firstNames: liveBorrowerFirstNames(household), sender: snd.key }) })
        .then(function (res) {
          M.original = base; M.personalized = res.text; show('personalized', true);
          stEl.className = 'pc-ai-status pc-ai-ok'; stEl.textContent = 'Personalized with AI from the personal notes. Review and edit before copying. Use Original switches back.';
          toast('Email Personalized');
        }).catch(function (e) {
          var msg = (e && e.message) || 'AI request failed';
          if (/Unexpected token|JSON/i.test(msg)) msg = 'AI service error (' + (e.status || 'network') + ')';
          stEl.className = 'pc-ai-status pc-ai-err'; stEl.textContent = 'Could not personalize: ' + msg + '. Showing the original email.';
          if (M.showing === 'personalized') show('original'); else { M.original = base; }
        }).then(function () { pb.disabled = false; pb.textContent = M.personalized ? '✨ Personalize Again' : '✨ Personalize'; bodyEl.classList.remove('pc-loading'); });
    };
  }).catch(function (e) { el.innerHTML = '<div class="dr-h"><div><h2>Error</h2><p>' + esc(e.message) + '</p></div><button class="btn quiet" data-act="live-close">Close</button></div>'; });
}
/** Email text (with [CLICK HERE TO LEAVE A GOOGLE REVIEW] marker) -> preview HTML with the clickable review link. */
function livePcBodyHtml(text) {
  var gUrl = PC_LINKS['Google Review Link'];
  var linkA = '<a href="' + esc(gUrl) + '" data-pc-review="1">CLICK HERE TO LEAVE A GOOGLE REVIEW</a>';
  return esc(String(text || '')).split('[CLICK HERE TO LEAVE A GOOGLE REVIEW]').join(linkA);
}
/** Read the (possibly edited) preview: raw (marker form), text (URL spelled out), html (Outlook paste). */
function livePcReadBody(el) {
  var gUrl = PC_LINKS['Google Review Link'];
  var clone = el.cloneNode(true);
  [].forEach.call(clone.querySelectorAll('a[data-pc-review]'), function (a) { a.replaceWith(document.createTextNode('[CLICK HERE TO LEAVE A GOOGLE REVIEW]')); });
  var raw = livePcNodeText(clone).replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '');
  var linkA = '<a href="' + esc(gUrl) + '">CLICK HERE TO LEAVE A GOOGLE REVIEW</a>';
  return {
    raw: raw,
    text: raw.split('[CLICK HERE TO LEAVE A GOOGLE REVIEW]').join('CLICK HERE TO LEAVE A GOOGLE REVIEW: ' + gUrl),
    html: '<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;white-space:pre-wrap">' + esc(raw).split('[CLICK HERE TO LEAVE A GOOGLE REVIEW]').join(linkA) + '</div>'
  };
}
/** Plain text of a contenteditable tree (handles <br> and <div>/<p> lines that browsers insert on Enter). */
function livePcNodeText(node) {
  var out = '';
  [].forEach.call(node.childNodes, function (n) {
    if (n.nodeType === 3) out += n.nodeValue;
    else if (n.nodeType === 1) {
      var tag = n.tagName;
      if (tag === 'BR') out += '\n';
      else if (tag === 'DIV' || tag === 'P') { if (out && !/\n$/.test(out)) out += '\n'; out += livePcNodeText(n); if (!/\n$/.test(out)) out += '\n'; }
      else out += livePcNodeText(n);
    }
  });
  return out;
}

/* ---- Servicer directory (Manage Servicers) ---- */
var LIVE_SV = { list: null, missing: [], editId: null };
function liveOpenServicers(editId) {
  var el = document.getElementById('drawer');
  S.drawer = { kind: 'live-servicers', id: null };
  LIVE.detailId = 'servicers';
  el.innerHTML = '<div class="dr-h"><div><h2>Lender / Servicer Directory</h2><p>Loading…</p></div><button class="btn quiet" data-act="live-close">Close</button></div>';
  el.classList.add('open');
  var scrim = document.getElementById('scrim'); if (scrim) scrim.hidden = false;
  api('/api/servicers').then(function (res) {
    LIVE_SV.list = res.servicers || []; LIVE_SV.missing = res.missing_lenders || [];
    LIVE_SV.editId = editId === undefined ? null : editId;
    liveRenderServicers();
  }).catch(function (e) { el.innerHTML = '<div class="dr-h"><div><h2>Error</h2><p>' + esc(e.message) + '</p></div><button class="btn quiet" data-act="live-close">Close</button></div>'; });
}
function liveRenderServicers(prefillLender) {
  var el = document.getElementById('drawer');
  var list = LIVE_SV.list || [];
  var ed = LIVE_SV.editId ? list.filter(function (x) { return x.id === LIVE_SV.editId; })[0] : null;
  var f = ed || { lender_name: prefillLender || '' };
  var h = '<div class="dr-h"><div><h2>Lender / Servicer Directory</h2><p>Lender / servicer info by lender. Closed loans fill their lender / servicer fields from here; edits on a loan still win.</p></div><button class="btn quiet" data-act="live-close">Close</button></div>';
  h += '<div class="sv-list">' + (list.length ? list.map(function (x) {
    return '<div class="sv-row"><div class="sv-main"><strong>' + esc(x.lender_name) + '</strong>' + (x.servicer_name && x.servicer_name !== x.lender_name ? ' <span class="sub">→ ' + esc(x.servicer_name) + '</span>' : '') +
      '<span class="sv-meta">' + esc([x.website, x.phone, x.email].filter(Boolean).join(' · ') || 'No Contact Info') + '</span>' +
      (x.mailing_address ? '<span class="sv-meta">' + esc(x.mailing_address) + '</span>' : '') + '</div>' +
      '<button type="button" class="btn quiet" data-sv-edit="' + x.id + '">Edit</button></div>';
  }).join('') : '<div class="empty">No Lenders / Servicers Yet.</div>') + '</div>';
  if (LIVE_SV.missing.length) {
    h += '<p class="sub" style="margin:10px 0 4px">Closed-Loan Lenders Without Lender / Servicer Info:</p><div class="sv-chips">' +
      LIVE_SV.missing.map(function (m) { return '<button type="button" class="pill sv-chip" data-sv-add="' + esc(m.lender) + '">' + esc(m.lender) + ' <span>' + m.count + '</span></button>'; }).join('') + '</div>';
  }
  h += '<h3>' + (ed ? 'Edit ' + esc(ed.lender_name) : 'Add Lender / Servicer') + '</h3><div class="fp-grid">' +
    '<label class="fld"><span>Lender (As On Vouchers) *</span><input type="text" id="svLender" maxlength="160" value="' + esc(f.lender_name || '') + '"/></label>' +
    '<label class="fld"><span>Lender / Servicer</span><input type="text" id="svName" maxlength="160" value="' + esc(f.servicer_name || '') + '"/></label>' +
    '<label class="fld"><span>Website</span><input type="text" id="svWeb" maxlength="300" value="' + esc(f.website || '') + '"/></label>' +
    '<label class="fld"><span>Phone</span><input type="text" id="svPhone" maxlength="60" value="' + esc(f.phone || '') + '"/></label>' +
    '<label class="fld"><span>Email</span><input type="text" id="svEmail" maxlength="200" value="' + esc(f.email || '') + '"/></label>' +
    '<label class="fld"><span>Payment Mailing Address</span><input type="text" id="svAddr" maxlength="300" value="' + esc(f.mailing_address || '') + '"/></label>' +
    '<label class="fld" style="grid-column:1/-1"><span>Other Lender Spellings (Comma-Separated)</span><input type="text" id="svAliases" maxlength="500" value="' + esc(f.aliases || '') + '"/></label>' +
    '<label class="fld" style="grid-column:1/-1"><span>Notes</span><input type="text" id="svNotes" maxlength="1000" value="' + esc(f.notes || '') + '"/></label>' +
    '</div><div class="acts" style="margin-top:8px"><button type="button" class="btn solid" id="svSave">' + (ed ? 'Save Changes' : 'Add Lender / Servicer') + '</button>' +
    (ed ? '<button type="button" class="btn quiet" id="svCancel">Cancel</button><button type="button" class="btn quiet" id="svDelete" style="color:var(--alert)">Delete</button>' : '') +
    '<span class="sub" id="svStatus"></span></div>';
  el.innerHTML = h;
  [].forEach.call(el.querySelectorAll('[data-sv-edit]'), function (b) { b.onclick = function () { LIVE_SV.editId = Number(b.getAttribute('data-sv-edit')); liveRenderServicers(); }; });
  [].forEach.call(el.querySelectorAll('[data-sv-add]'), function (b) { b.onclick = function () { LIVE_SV.editId = null; liveRenderServicers(b.getAttribute('data-sv-add')); var n = document.getElementById('svName'); if (n) n.focus(); }; });
  var c = document.getElementById('svCancel'); if (c) c.onclick = function () { LIVE_SV.editId = null; liveRenderServicers(); };
  var d = document.getElementById('svDelete'); if (d) d.onclick = function () {
    if (!window.confirm('Delete servicer info for ' + ed.lender_name + '? Loans keep any per-loan edits.')) return;
    api('/api/servicers/' + ed.id, { method: 'DELETE' }).then(function (res) { LIVE_SV.list = res.servicers || []; LIVE_SV.editId = null; toast('Lender / Servicer Deleted'); liveOpenServicers(); });
  };
  document.getElementById('svSave').onclick = function () {
    var g = function (id) { return (document.getElementById(id).value || '').trim(); };
    var body = { id: ed ? ed.id : undefined, lender_name: g('svLender'), servicer_name: g('svName'), website: g('svWeb'), phone: g('svPhone'), email: g('svEmail'), mailing_address: g('svAddr'), aliases: g('svAliases'), notes: g('svNotes') };
    var st = document.getElementById('svStatus');
    if (!body.lender_name) { st.textContent = 'Lender Is Required'; return; }
    st.textContent = 'Saving…';
    api('/api/servicers', { method: 'POST', body: JSON.stringify(body) }).then(function () { toast('Lender / Servicer Saved'); liveOpenServicers(); })
      .catch(function (e) { st.textContent = e.message || 'Save Failed'; });
  };
}

/* ---- Post-close: Servicing & First Payment + First Payment Email (never auto-sent) ---- */
var FIRST_PAYMENT_TEMPLATES = /*__FIRST_PAYMENT_TEMPLATES__*/{};
// (FP_SIGNER removed 10-26-2026: closing comes from the Send As sender; no typed name after it)
var FP_SUBJECT = 'Your First Payment Details';

/** "Mark & Abigail Dummerson" -> "Mark & Abigail"; "Testerton, Rufus" -> "Rufus"; "Rufus Testerton" -> "Rufus". */
/** Household display: 'Tim & Sarah Bazworth' or 'Tim Bazworth & Sarah Stubbins' when a co-borrower is on the loan. */
function liveHouseholdName(loan) {
  var b = String((loan && loan.borrower_name) || '').trim();
  var cf = String((loan && loan.co_borrower_first_name) || '').trim();
  if (!cf || /&|\band\b/i.test(b)) return b;
  var cl = String(loan.co_borrower_last_name || '').trim();
  var parts = b.split(/\s+/).filter(Boolean);
  var pf = parts.length > 1 ? parts.slice(0, -1).join(' ') : (parts[0] || '');
  var pl = parts.length > 1 ? parts[parts.length - 1] : '';
  if (!b) return [cf, cl].filter(Boolean).join(' ');
  if (!cl || (pl && cl.toLowerCase() === pl.toLowerCase())) return pf + ' & ' + cf + (pl ? ' ' + pl : '');
  return b + ' & ' + cf + ' ' + cl;
}
function liveToEmails(loan) {
  var out = [];
  [loan && loan.borrower_email, loan && loan.co_borrower_email].forEach(function (e) {
    e = String(e || '').trim();
    if (e && out.map(function (x) { return x.toLowerCase(); }).indexOf(e.toLowerCase()) < 0) out.push(e);
  });
  return out.join(', ');
}
function liveBorrowerFirstNames(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  if (s.indexOf('&') < 0 && s.split(',').length === 2) s = s.split(',')[1].trim() + ' ' + s.split(',')[0].trim();
  var parts = s.split(/\s*(?:&|\band\b)\s*/i).map(function (p) { return p.trim().split(/\s+/).filter(Boolean); }).filter(function (p) { return p.length; });
  if (!parts.length) return s;
  var names = parts.map(function (p, i) {
    if (p.length >= 2) return p.slice(0, -1).join(' ');
    return p.join(' ');
  });
  return names.join(' & ');
}
function liveLongDate(key) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(key || ''));
  if (!m) return '';
  var months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  return months[Number(m[2]) - 1] + ' ' + Number(m[3]) + ', ' + m[1];
}
function liveFirstPaymentTemplateKey(purpose) {
  var p = String(purpose || '').toLowerCase();
  if (/refi/.test(p)) return 'refinance';
  if (/purch/.test(p)) return 'purchase';
  return p ? p.replace(/[^a-z0-9]+/g, '-') : '';
}
/** Keep in sync with loan_terms.js looksLikeConstructionText / isConstructionLoan. */
function liveLooksLikeConstructionText() {
  var t = Array.prototype.slice.call(arguments).filter(function (v) { return v != null && String(v).trim(); }).join(' ').toLowerCase().replace(/[_]+/g, ' ');
  if (!t) return false;
  if (/\bconstruction(?:\s*[-\/to]+\s*perm(?:anent)?)?\b/.test(t)) return true;
  if (/\bone[\s-]*time[\s-]*close\b/.test(t) || /\b1[\s-]*time[\s-]*close\b/.test(t)) return true;
  if (/\blot\s*(?:\/|&|and)\s*build\b/.test(t) || /\blot[\s-]+(?:loan|build)\b/.test(t)) return true;
  return false;
}
function liveVoucherForConstruction(loan, vl) {
  if (!vl) return null;
  if (vl.display || (vl.status === 'linked' && vl.voucher)) return Object.assign({}, vl.voucher || {}, vl.display || {});
  var vid = 0;
  var m = /^voucher:(\d+)$/i.exec(String((loan && loan.arive_loan_id) || ''));
  if (m) vid = Number(m[1]);
  var cands = vl.candidates || [];
  if (vid) {
    for (var i = 0; i < cands.length; i++) if (Number(cands[i].voucher_id) === vid) return cands[i];
  }
  var strong = cands.filter(function (c) { return Number(c.score) >= 3; });
  if (strong.length === 1) return strong[0];
  return null;
}
function liveIsConstructionLoan(loan, vl) {
  if (loan && (loan.construction_detected === 1 || loan.construction_detected === true)) return true;
  if (loan && (loan.construction_detected === 0 || loan.construction_detected === false) && loan.construction_manual != null && String(loan.construction_manual).trim() !== '') {
    return Number(loan.construction_manual) === 1;
  }
  var v = liveVoucherForConstruction(loan, vl);
  if (loan && loan.construction_manual != null && String(loan.construction_manual).trim() !== '') return Number(loan.construction_manual) === 1;
  if (loan && Number(loan.construction_loan) === 1) return true;
  if (v && Number(v.construction_loan) === 1) return true;
  if (loan && String(loan.board_tab || '').toLowerCase() === 'construction') return true;
  return liveLooksLikeConstructionText(
    loan && loan.mortgage_type, loan && loan.loan_purpose, loan && (loan.loan_program || loan.program), loan && loan.product_type,
    v && (v.loan_type || v.mortgage_type), v && v.product_type, v && (v.loan_purpose || v.purchase_refinance)
  );
}
/** Fill template; returns { ok, text, key, missing[], blankServicer[] }. */
function liveBuildFirstPaymentEmail(loan, svc, vl) {
  var purpose = (svc && svc.loan_purpose) || loan.loan_purpose || '';
  var key = liveFirstPaymentTemplateKey(purpose);
  var tpl = FIRST_PAYMENT_TEMPLATES[key];
  var household = (vl && vl.status === 'linked' && vl.voucher && vl.voucher.borrower_name) || liveHouseholdName(loan);
  var vals = {
    'First Name': liveBorrowerFirstNames(household),
    'Payment Date': liveLongDate(svc && svc.first_payment_date),
    'Servicer Name': (svc && svc.servicer_name) || '',
    'Servicer Website': (svc && svc.servicer_website) || '',
    'Servicer Phone': (svc && svc.servicer_phone) || '',
    'Servicer Email': (svc && svc.servicer_email) || '',
    'Servicer Address': (svc && svc.servicer_address) || '',
    'Occupancy Type': liveOccupancy(loan, vl).label,
    'Occupancy': liveOccupancy(loan, vl).label
  };
  var blank = ['Servicer Name', 'Servicer Website', 'Servicer Phone', 'Servicer Email'].filter(function (k) { return !vals[k]; });
  if (!vals['Payment Date']) blank.unshift('Payment Date');
  if (!tpl) return { ok: false, key: key, purpose: purpose, blank: blank, vals: vals };
  var text = tpl.replace(/\s+$/, ''); // closing swapped per sender by the composer (liveSwapClosing); no typed name
  return { ok: true, key: key, purpose: purpose, occupancy: vals['Occupancy Type'], occupancy_key: liveOccupancyKey(vals['Occupancy Type']), blank: blank, vals: vals, tpl: text,
    text: text.replace(/^- [^\n:]+: \[(Payment Date|Servicer Name|Servicer Website|Servicer Phone|Servicer Email|Servicer Address)\][ \t]*\n/gm, function (m0, k) { return vals[k] ? m0 : ''; }).replace(/\[([A-Za-z ]+)\]/g, function (m0, k) { return Object.prototype.hasOwnProperty.call(vals, k) ? (vals[k] || m0) : m0; }) };
}

function liveKeyDatesHtml(loan) {
  var d = function (v) { return v ? esc(liveFormatDate(String(v).slice(0, 10))) : ''; };
  var pair = function (label, a, aL, b, bL) {
    if (!a && !b) return '';
    return '<li><span>' + label + '</span><b>' + [a ? aL + ' ' + d(a) : '', b ? bL + ' ' + d(b) : ''].filter(Boolean).join(' · ') + ' <span class="pill pt-src">Arive</span></b></li>';
  };
  return pair('Appraisal', loan.appraisal_ordered_date, 'Ordered', loan.appraisal_delivery_date, 'Delivered') +
    pair('Title', loan.title_ordered_date, 'Ordered', loan.title_received_date, 'Received') +
    pair('HOI', loan.hoi_ordered_date, 'Ordered', loan.hoi_received_date, 'Received') +
    pair('Initial CD', loan.initial_cd_sent_date, 'Sent', loan.initial_cd_signed_date, 'Signed') +
    pair('Most Recent CD', loan.recent_cd_sent_date, 'Sent', loan.recent_cd_signed_date, 'Signed') +
    pair('Rate Lock', loan.lock_date, 'Locked', loan.lock_expiration_date, 'Expires');
}
function liveFpSourceTag(src) {
  var lab = { manual: 'Manual', arive: 'Arive', computed: 'Computed' }[src] || '';
  return lab ? '<span class="pill fp-src fp-src-' + src + '">' + lab + '</span>' : '';
}
function liveServicerDirNote(svc) {
  var d = svc.servicer_directory;
  var src = svc.servicer_sources || {};
  var manual = Object.keys(src).filter(function (k) { return src[k] === 'manual'; }).length;
  if (d) return '<p class="fp-auto"><span class="pill fp-src fp-src-arive">Directory</span> Lender / Servicer Info From Directory For Lender ' + esc(d.lender_name) + (manual ? ' · ' + manual + ' Field' + (manual === 1 ? '' : 's') + ' Edited For This Loan' : '') + ' · <a href="#" data-act="sv-manage">Manage Lenders / Servicers</a></p>';
  return '<p class="fp-auto">No Lender / Servicer Directory Entry For Lender ' + esc(svc.lender || '—') + '. <a href="#" data-act="sv-manage">Add It In Manage Lenders / Servicers</a> To Fill Every Loan With This Lender.</p>';
}
function liveServicingSectionHtml(loan) {
  var svc = LIVE.servicing && LIVE.servicing.id === loan.id ? LIVE.servicing.data : null;
  if (!svc) return '';
  var h = '<h3>Lender / Servicer &amp; First Payment</h3>';
  h += '<div class="fp-grid">' +
    '<label class="fld"><span>First Payment Date</span><input type="date" id="fpDate" value="' + esc(svc.first_payment_date || '') + '"/></label>' +
    '<label class="fld"><span>Lender / Servicer</span><input type="text" id="fpSvcName" maxlength="160" autocomplete="off" placeholder="e.g. Example Servicing" value="' + esc(svc.servicer_name || '') + '"/></label>' +
    '<label class="fld"><span>Lender / Servicer Website</span><input type="text" id="fpSvcWeb" maxlength="300" autocomplete="off" placeholder="www.example.com" value="' + esc(svc.servicer_website || '') + '"/></label>' +
    '<label class="fld"><span>Lender / Servicer Phone</span><input type="tel" id="fpSvcPhone" maxlength="60" autocomplete="off" placeholder="(800) 555-0100" value="' + esc(svc.servicer_phone || '') + '"/></label>' +
    '<label class="fld"><span>Lender / Servicer Email</span><input type="email" id="fpSvcEmail" maxlength="200" autocomplete="off" placeholder="service@example.com" value="' + esc(svc.servicer_email || '') + '"/></label>' +
    '<label class="fld" style="grid-column:1/-1"><span>Payment Mailing Address</span><input type="text" id="fpSvcAddr" maxlength="300" autocomplete="off" placeholder="P.O. Box …" value="' + esc(svc.servicer_address || '') + '"/></label>' +
    '</div>' + liveServicerDirNote(svc) +
    '<p class="fp-auto">' + liveFpSourceTag(svc.first_payment_source) + ' ' + (svc.first_payment_source === 'manual'
      ? 'Manual Override.' + (svc.first_payment_arive ? ' Arive: ' + esc(liveFormatDate(svc.first_payment_arive)) + '.' : '') + ' Computed: ' + esc(svc.first_payment_computed ? liveFormatDate(svc.first_payment_computed) : '—') + '. Clear The Date And Save To Revert.'
      : svc.first_payment_source === 'arive'
        ? 'From Arive (Zapier).' + (svc.first_payment_computed ? ' Computed Would Be ' + esc(liveFormatDate(svc.first_payment_computed)) + '.' : '') + ' Edit The Date To Override.'
        : 'Computed: 1st Of The Month After The Month Following Close' + (svc.close_date ? ' (Closed ' + esc(liveFormatDate(svc.close_date)) + ')' : ' — No Close Date Yet') + '.') +
    (svc.todo ? ' · To-Do Due ' + esc(liveFormatDate(svc.todo.due_date)) + (Number(svc.todo.done) ? ' (Done)' : '') : '') + '</p>' +
    '<div class="acts" style="margin-top:8px"><button type="button" class="btn solid" id="fpSave">Save Servicing</button>' +
    '<button type="button" class="btn" id="fpEmailBtn">First Payment Email</button><span class="sub" id="fpStatus"></span></div>';
  return h;
}

function liveBindServicingSection(loan) {
  var btn = document.getElementById('fpSave');
  if (btn) btn.onclick = function () {
    var st = document.getElementById('fpStatus');
    var v = function (id) { var x = document.getElementById(id); return x ? x.value.trim() : ''; };
    var fpv = v('fpDate'); var svc0 = (LIVE.servicing && LIVE.servicing.data) || {};
    if (svc0.first_payment_source !== 'manual' && fpv === (svc0.first_payment_date || '')) fpv = undefined;
    // Values equal to the Servicer Directory stay directory-driven (saved blank); only real edits become per-loan overrides.
    var dir = svc0.servicer_directory || {};
    var keep = function (val, dv) { return dv && val === dv ? '' : val; };
    var payload = { first_payment_date: fpv, servicer_name: keep(v('fpSvcName'), dir.servicer_name), servicer_website: keep(v('fpSvcWeb'), dir.website),
      servicer_phone: keep(v('fpSvcPhone'), dir.phone), servicer_email: keep(v('fpSvcEmail'), dir.email), servicer_address: keep(v('fpSvcAddr'), dir.mailing_address) };
    btn.disabled = true; if (st) st.textContent = 'Saving…';
    api('/api/loans/' + loan.id + '/servicing', { method: 'PATCH', body: JSON.stringify(payload) }).then(function () {
      toast('Servicing Saved');
      return api('/api/loans/' + loan.id).then(function (data) {
        LIVE.servicing = { id: loan.id, data: data.servicing || null };
        LIVE.voucherLink = { id: loan.id, data: data.voucher_link || null };
        liveRenderDetail(data.loan, data.notes || [], data.buyer_agent);
        if (typeof liveLoadTodos === 'function') liveLoadTodos();
      });
    }).catch(function (e) { if (st) st.textContent = e.message || 'Save Failed'; btn.disabled = false; });
  };
  var eb = document.getElementById('fpEmailBtn');
  if (eb) eb.onclick = function () { liveOpenFirstPaymentEmail(loan.id, { fromDrawer: true }); };
}

/** Preview the First Payment Email in the drawer. Copy, create an Outlook draft, or open in Outlook (mailto) — never sends. */
function liveOpenFirstPaymentEmail(loanId, opts) {
  opts = opts || {};
  var el = document.getElementById('drawer');
  var scrim = document.getElementById('scrim');
  LIVE.detailId = loanId;
  S.drawer = { kind: 'live-fp-email', id: loanId };
  el.innerHTML = '<div class="dr-h"><div><h2>First Payment Email</h2><p>Loading…</p></div><button class="btn quiet" data-act="live-close">Close</button></div>';
  el.classList.add('open');
  if (scrim) scrim.hidden = false;
  el.scrollTop = 0;
  Promise.all([api('/api/loans/' + loanId), liveSendAsLoad().catch(function () { return null; })]).then(function (both) {
    var data = both[0];
    var loan = data.loan || {};
    var svc = data.servicing || {};
    var e = liveBuildFirstPaymentEmail(loan, svc, data.voucher_link);
    var to = liveToEmails(loan);
    var h = '<div id="fpWrap"><div class="dr-h"><div><h2>First Payment Email</h2><p>' + esc(loan.borrower_name || '') + ' · ' + esc(liveTitleCaseWords(e.purpose || 'Unknown Purpose')) + ' Template</p></div>' +
      '<button class="btn quiet" data-act="live-close">Close</button></div>';
    var textFor = function (snd) { return liveSenderizeTemplate(e.text, snd); };
    var preHtml = function (t) { return esc(t).replace(/\[(Servicer Name|Servicer Website|Servicer Phone|Servicer Email|Servicer Address|Payment Date|First Name)\]/g, '<mark>[$1]</mark>'); };
    if (!e.ok) {
      h += '<div class="fp-warn">' + (e.key === 'purchase' ? 'Purchase Template Coming Soon. {{LOA_FIRST}} will send the purchase version; it will appear here automatically once added.' : 'No Template For Loan Purpose “' + esc(e.purpose || '—') + '” Yet.') + '</div>';
    } else {
      if (e.blank.length) h += '<div class="fp-warn"><b>Missing:</b> ' + esc(e.blank.join(', ')) + '. Fill these in the loan’s Servicing &amp; First Payment section before sending (highlighted below).</div>';
      if (!to) h += '<div class="fp-warn"><b>No Borrower Email</b> on this loan — Open In Outlook will leave the To line blank.</div>';
      h += liveSendAsHtml('fp');
      h += '<div class="fp-mail"><div class="fp-hdr">To: <b>' + esc(to || '—') + '</b><br>Subject: <b>' + esc(FP_SUBJECT) + '</b></div><pre class="fp-body" id="fpPre">' + preHtml(textFor(liveSendAsCurrent())) + '</pre></div>';
      h += liveMailActionsHtml('fp') + '<p class="sub" id="fpCopyStatus" style="margin:4px 0 0">Nothing is sent automatically.</p>' + liveSigBoxHtml('fp');
    }
    h += '<div class="acts" style="margin-top:14px"><button type="button" class="btn quiet" id="fpBack">Open Loan</button></div></div>';
    el.innerHTML = h;
    var bk = document.getElementById('fpBack');
    if (bk) bk.onclick = function () { liveOpenDetail(loanId); };
    if (!e.ok) return;
    var ma = null;
    var sa = liveSendAsWire(document.getElementById('fpWrap'), 'fp', function (snd, why) {
      if (!why) document.getElementById('fpPre').innerHTML = preHtml(textFor(snd));
      if (ma) ma.refresh();
    });
    ma = liveMailActionsWire('fp', sa, function () { return { to: to ? to.split(/\s*,\s*/) : [], subject: FP_SUBJECT, text: textFor(sa.sender()), loanId: loanId }; }, function (how) {
      var s2 = document.getElementById('fpCopyStatus'); if (s2 && how === 'copy') s2.textContent = 'Copied — paste into a new Outlook message.';
    });
  }).catch(function (err) {
    el.innerHTML = '<div class="dr-h"><div><h2>Error</h2><p>' + esc(err.message) + '</p></div><button class="btn quiet" data-act="live-close">Close</button></div>';
  });
}

/** Closed Loans voucher badge: linked voucher, voucher-only row, or "Voucher Not Linked" flag. */
function liveVoucherPill(L) {
  if (L.source === 'voucher') return ' <span class="pill vl-pill" title="Funding Voucher (no Arive loan)">Voucher</span>';
  if (L.source === 'arive+voucher') {
    var t = 'Linked To Voucher #' + L.voucher_id + (L.voucher_link === 'manual' ? ' (Manual)' : ' (Auto)') + ' · Voucher values shown';
    return ' <span class="pill vl-pill vl-ok" title="' + esc(t) + '">Voucher ✓</span>';
  }
  var amb = L.voucher_link_status === 'ambiguous';
  return ' <span class="pill vl-pill vl-miss" title="' + esc(amb ? 'More than one possible voucher — open to pick' : 'No matching voucher yet — links automatically when the voucher is created, or open to pick') + '">Voucher Not Linked</span>';
}

function liveVoucherSectionHtml(loan) {
  var vl = LIVE.voucherLink && LIVE.voucherLink.id === loan.id ? LIVE.voucherLink.data : null;
  if (!vl) return '';
  var h = '<h3>Funding Voucher</h3>';
  if (vl.status === 'linked' && vl.voucher) {
    var v = vl.voucher, d = vl.display || {};
    h += '<p class="sub" style="margin:0 0 6px"><span class="pill vl-pill vl-ok">Voucher #' + esc(String(v.voucher_id)) + '</span> ' +
      esc(vl.how === 'manual' ? 'Linked Manually' : 'Linked Automatically') + (vl.reason && vl.how !== 'manual' ? ' · ' + esc(String(vl.reason).replace(/^Auto:\s*/, 'Matched On ')) : '') + '. Voucher values are the source of truth; Arive fills any gaps.</p>' +
      '<ul class="kv">' +
      '<li><span>Voucher Borrower</span><b>' + esc(v.borrower_name || '—') + '</b></li>' +
      '<li><span>Loan Amount</span><b>' + esc(liveFormatMoney(d.loan_amount)) + (d.arive_loan_amount && Number(d.arive_loan_amount) !== Number(d.loan_amount) ? ' <span class="sub">Arive ' + esc(liveFormatMoney(d.arive_loan_amount)) + '</span>' : '') + '</b></li>' +
      '<li><span>Close Date</span><b>' + esc(d.closing_date ? liveFormatDate(String(d.closing_date).slice(0, 10)) : '—') + '</b></li>' +
      '<li><span>Referral Partner</span><b>' + livePartnerLinkHtml(d.referral_name) + (d.arive_referral_name && d.arive_referral_name !== d.referral_name ? ' <span class="sub">Arive ' + esc(d.arive_referral_name) + '</span>' : '') + '</b></li>' +
      liveKeyDatesHtml(loan) +
    '<li><span>Purpose / Type</span><b>' + esc([d.loan_purpose, d.mortgage_type, d.product_type].filter(Boolean).join(' · ') || '—') + '</b></li>' +
      '<li><span>Interest Rate</span><b>' + esc(liveFmtRate(d.interest_rate)) + (d.interest_rate != null ? liveSrcTag(d.interest_rate_source) : '') + '</b></li>' +
      '<li><span>FICO</span><b>' + esc(d.fico != null ? String(d.fico) : '—') + (d.fico != null ? liveSrcTag(d.fico_source) : '') + '</b></li>' +
      '<li><span>Construction Loan</span><b>' + esc(liveYesNo(d.construction_loan)) + (d.construction_loan != null ? liveSrcTag(d.construction_source) : '') + '</b></li>' +
      '<li><span>Doctor Loan</span><b>' + esc(liveYesNo(d.doctor_loan)) + (d.doctor_loan != null ? liveSrcTag(d.doctor_source) : '') + '</b></li>' +
      '<li><span>State</span><b>' + esc(d.state_code || '—') + (d.state_code ? liveSrcTag(d.state_source) : '') + '</b></li>' +
      '<li><span>Voucher Status</span><b>' + esc(liveTitleCaseWords(v.status || '—')) + (v.date_paid ? ' · Paid ' + esc(liveFormatDate(String(v.date_paid).slice(0, 10))) : '') + '</b></li>' +
      '</ul>' +
      '<div class="acts" style="margin-top:6px"><button type="button" class="btn quiet" id="liveVoucherUnlink">Unlink Voucher</button><span class="sub" id="liveVoucherStatus"></span></div>';
    return h;
  }
  var c = vl.candidates || [];
  h += '<p style="margin:0 0 6px"><span class="pill vl-pill vl-miss">Voucher Not Linked</span> <span class="sub">' +
    esc(vl.status === 'ambiguous' ? 'More than one possible voucher. Pick the right one below.' : 'No confident match yet. It links automatically when the voucher is created, or pick one below.') + '</span></p>';
  if (!c.length) return h + '<p class="sub">No Vouchers With This Borrower Last Name.</p>';
  h += '<div class="vl-cands">' + c.map(function (x) {
    return '<div class="vl-cand"><div><strong>' + esc(x.borrower_name || '—') + '</strong> <span class="sub">#' + esc(String(x.voucher_id)) + '</span>' +
      '<span class="sub">' + esc(liveFormatMoney(x.loan_amount)) + ' · ' + esc(x.closing_date ? liveFormatDate(String(x.closing_date).slice(0, 10)) : 'No Close Date') + ' · ' + esc(liveTitleCaseWords(x.status || '')) + (x.referral_name ? ' · ' + esc(x.referral_name) : '') + '</span>' +
      '<span class="sub">Matches: ' + esc((x.reasons || []).join(', ') || '—') + '</span></div>' +
      '<button type="button" class="btn" data-vl-link="' + esc(String(x.voucher_id)) + '">Link</button></div>';
  }).join('') + '</div><p class="sub" id="liveVoucherStatus"></p>';
  return h;
}

function liveBindVoucherSection(loan) {
  var setAndRender = function (vl) {
    LIVE.voucherLink = { id: loan.id, data: vl };
    return api('/api/loans/' + loan.id).then(function (data) {
      liveRenderDetail(data.loan, data.notes || [], data.buyer_agent);
      if (LIVE.boardTab === 'closed') liveLoadLoans();
    });
  };
  var un = document.getElementById('liveVoucherUnlink');
  if (un) un.onclick = function () {
    var st = document.getElementById('liveVoucherStatus');
    un.disabled = true; if (st) st.textContent = 'Unlinking…';
    api('/api/loans/' + loan.id + '/voucher-link', { method: 'DELETE' }).then(function () {
      toast('Voucher Unlinked');
      return api('/api/loans/' + loan.id + '/voucher-link').then(function (d) { return setAndRender(d.voucher_link); });
    }).catch(function (e) { if (st) st.textContent = e.message || 'Unlink Failed'; un.disabled = false; });
  };
  document.querySelectorAll('[data-vl-link]').forEach(function (b) {
    b.onclick = function () {
      var st = document.getElementById('liveVoucherStatus');
      b.disabled = true; if (st) st.textContent = 'Linking…';
      api('/api/loans/' + loan.id + '/voucher-link', { method: 'POST', body: JSON.stringify({ voucher_id: Number(b.getAttribute('data-vl-link')) }) }).then(function (d) {
        toast('Voucher Linked');
        return setAndRender(d.voucher_link);
      }).catch(function (e) { if (st) st.textContent = e.message || 'Link Failed'; b.disabled = false; });
    };
  });
}

function liveSetPanelTitle(title) {
  var h = document.querySelector('.ld-panel .panel-h h2');
  if (h) h.textContent = title || (LIVE_TAB_LABELS[LIVE.boardTab] || 'Loans');
}

/** Search results across ALL tabs (Arive loans + read-only voucher closed loans). */
function liveRenderSearch(payload) {
  var body = document.getElementById('livePanelBody');
  if (!body) return;
  var loans = (payload && payload.loans) || [];
  liveSetPanelTitle('Search Results · All Tabs');
  var head = '<div class="ld-search-head"><span>' + loans.length + ' Result' + (loans.length === 1 ? '' : 's') + ' For “' + esc(LIVE.q) + '” Across All Tabs</span>' +
    '<button type="button" class="btn quiet" data-act="live-search-clear">Clear Search</button></div>';
  if (!loans.length) {
    body.innerHTML = head + '<div class="empty">No Loans Match “' + esc(LIVE.q) + '” In Any Tab. Search Covers Borrower Name, Email, Phone, Address, And Arive ID.</div>';
    return;
  }
  LIVE.loansById = {};
  var rows = loans.map(function (L) {
    var isV = L.source === 'voucher';
    if (L.id && !isV) LIVE.loansById[L.id] = L;
    var tab = L.effective_tab || 'applications';
    var manual = !isV && liveCurrentBoardTab(L);
    var stage = isV ? 'Closed (Funding Vouchers)' : (manual ? (LIVE_TAB_LABELS[manual] || manual) : liveTitleCaseStage(L.stage));
    var prop = [L.property_address, L.property_city, L.property_state].filter(Boolean).join(', ') || (isV && L.property_state ? L.property_state : '—');
    var contact = [L.borrower_email, L.borrower_phone].filter(Boolean).join(' · ') || '—';
    var link = L.deep_link_url
      ? '<a class="ld-link" href="' + esc(L.deep_link_url) + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">Open In Arive</a>'
      : '';
    var openAct = (!isV && L.id) ? (' data-act="live-open" data-id="' + L.id + '" tabindex="0"') : '';
    return '<tr' + openAct + '>' +
      '<td>' + ((!isV && L.id) ? '<button type="button" class="ld-name-link" data-act="live-open" data-id="' + L.id + '">' + esc(L.borrower_name || '—') + '</button>' : esc(L.borrower_name || '—')) + '</td>' +
      '<td><span class="pill ld-tab-pill">' + esc(LIVE_TAB_LABELS[tab] || tab) + '</span>' + (isV ? ' <span class="pill">Voucher</span>' : '') + '</td>' +
      '<td>' + esc(stage) + '</td>' +
      '<td class="num">' + esc(liveFormatMoney(L.base_loan_amount)) + '</td>' +
      '<td class="prop-cell">' + esc(prop) + '</td>' +
      '<td class="contact-cell" title="' + esc(contact) + '">' + esc(contact) + '</td>' +
      '<td>' + esc(isV ? (L.closing_date ? 'Closed ' + liveFormatDate(L.closing_date) : '—') : (L.arive_loan_id || '—')) + '</td>' +
      '<td class="actions-cell">' + ((!isV && L.id) ? '<button type="button" class="btn quiet ld-open" data-act="live-open" data-id="' + L.id + '">Open</button> ' : '') + link + '</td>' +
      '</tr>';
  }).join('');
  body.innerHTML = head + '<div class="ld-table-wrap"><table class="ld-table ld-table-search"><thead><tr>' +
    '<th>Borrower</th><th>Tab</th><th>Stage</th><th class="num">Loan Amount</th><th>Property</th><th>Email / Phone</th><th>Arive ID</th><th>Actions</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}

function liveLoadSummary() {
  return api('/api/summary').then(function (s) {
    LIVE.summary = s;
    return s;
  });
}

var LIVE_CLOSED_PAGE = 200;
function liveLoadLoans() {
  var body = document.getElementById('livePanelBody');
  if (body) body.innerHTML = '<div class="empty">Loading…</div>';
  if (!LIVE._keepClosedShowAll) LIVE.closedShowAll = false;
  LIVE._keepClosedShowAll = false;
  if (LIVE.boardTab === 'referrals') {
    var pqs = LIVE.q ? ('?q=' + encodeURIComponent(LIVE.q)) : '';
    return api('/api/vouchers/partners' + pqs).then(function (payload) {
      liveRenderTable(payload);
    }).catch(function (e) {
      if (body) body.innerHTML = '<div class="empty">Failed To Load Partners: ' + esc(e.message) + '</div>';
    });
  }
  liveSetPanelTitle(null);
  if (LIVE.q && LIVE.q.length >= 2) {
    return api('/api/loans/search?q=' + encodeURIComponent(LIVE.q)).then(function (payload) {
      liveRenderSearch(payload);
    }).catch(function (e) {
      if (body) body.innerHTML = '<div class="empty">Search Failed: ' + esc(e.message) + '</div>';
    });
  }
  var qs = '?tab=' + encodeURIComponent(LIVE.boardTab);
  if (LIVE.q) qs += '&q=' + encodeURIComponent(LIVE.q);
  return api('/api/loans' + qs).then(function (payload) {
    LIVE.lastPayload = payload;
    liveRenderTable(payload);
    if (LIVE.boardTab === 'closed') liveLoadTodos().then(function () { if (LIVE.boardTab === 'closed' && LIVE.lastPayload === payload) liveRenderTable(payload); });
  }).catch(function (e) {
    if (body) body.innerHTML = '<div class="empty">Failed To Load: ' + esc(e.message) + '</div>';
  });
}

function liveRefresh() {
  return Promise.all([liveLoadSummary(), liveLoadLoans()]).then(function () {
    // Re-render cards/chips with fresh counts if we're still on loans tab
    if (S.tab === 'loans') {
      var q = LIVE.q;
      var bodyHtml = document.getElementById('livePanelBody') ? document.getElementById('livePanelBody').innerHTML : null;
      // Soft-update card counts without full re-render of table
      var s = LIVE.summary || {};
      document.querySelectorAll('.ld-card[data-id], .ld-chips .chip[data-id]').forEach(function (el) {
        var k = el.getAttribute('data-id');
        if (el.classList.contains('ld-card')) {
          var val = el.querySelector('.ld-card-val');
          if (val) val.textContent = s[k] || 0;
          el.setAttribute('aria-pressed', LIVE.boardTab === k ? 'true' : 'false');
        } else {
          el.setAttribute('aria-pressed', LIVE.boardTab === k ? 'true' : 'false');
          el.textContent = (LIVE_TAB_LABELS[k] || k) + ' ' + (s[k] || 0);
        }
      });
      var meta = document.getElementById('livePanelMeta');
      if (meta) {
        var parts = [];
        if (s.total != null) parts.push(s.total + ' Team Loans');
        if (s.lastWebhookAt) parts.push('Last Webhook ' + liveFormatDate(s.lastWebhookAt));
        meta.textContent = parts.join(' · ');
      }
    }
  });
}

function liveEnsureLoaded() {
  var p = LIVE.loaded ? liveRefresh() : (LIVE.loaded = true, liveRefresh());
  return p.then(function () {
    // Refresh navy header count once summary is in
    if (S.tab === 'loans') {
      var head = document.getElementById('head');
      if (head) head.innerHTML = headHTML();
      updateSampleBadge();
    }
  });
}

function liveCloseDrawer() {
  LIVE_PARTNER_DETAIL = { name: null, emails: [], notes: [], totalEmails: 0, hasMore: false, showAllEmails: false, loading: false };
  LIVE_LOAN_EMAILS = { loanId: null, items: [], total: 0, hasMore: false, loading: false, showAll: false };
  LIVE.detailId = null;
  LIVE.backToPartner = null;
  S.drawer = null;
  var el = document.getElementById('drawer');
  if (el) { el.classList.remove('open'); el.classList.remove('dr-wide'); el.innerHTML = ''; }
  var scrim = document.getElementById('scrim');
  if (scrim) scrim.hidden = true;
}

function liveOpenDetail(loanId) {
  LIVE.detailId = loanId;
  lastFocus = document.activeElement;
  S.drawer = { kind: 'live-loan', id: loanId };
  var el = document.getElementById('drawer');
  var scrim = document.getElementById('scrim');
  el.innerHTML = '<div class="dr-h"><div><h2>Loading…</h2></div><button class="btn quiet" data-act="live-close">Close</button></div>';
  el.classList.remove('dr-wide');
  el.classList.add('open');
  if (scrim) scrim.hidden = false;
  el.scrollTop = 0;
  el.focus({ preventScroll: true });
  var partnerPrefetch = (!LIVE_OUTLOOK.partners || !LIVE_OUTLOOK.partners.partners)
    ? api('/api/outlook/partners').then(function (d) { LIVE_OUTLOOK.partners = d; }).catch(function () {})
    : Promise.resolve();
  Promise.all([api('/api/loans/' + loanId), partnerPrefetch]).then(function (results) {
    var data = results[0];
    if (LIVE.detailId !== loanId) return;
    LIVE.voucherLink = { id: loanId, data: data.voucher_link || null };
    LIVE.servicing = { id: loanId, data: data.servicing || null };
    liveRenderDetail(data.loan, data.notes || [], data.buyer_agent);
  }).catch(function (e) {
    el.innerHTML = '<div class="dr-h"><div><h2>Error</h2><p>' + esc(e.message) + '</p></div>' +
      '<button class="btn quiet" data-act="live-close">Close</button></div>';
  });
}

function liveRenderDetail(loan, notes, baInfo) {
  var el = document.getElementById('drawer');
  if (!el || LIVE.detailId !== loan.id) return;
  var prop = [loan.property_address, loan.property_city, loan.property_state, loan.property_postal].filter(Boolean).join(', ') || '—';
  var manual = liveCurrentBoardTab(loan);
  var selected = manual || '';
  var opts = LIVE_MOVE_OPTIONS.map(function (o) {
    return '<option value="' + o.value + '"' + (selected === o.value ? ' selected' : '') + '>' + esc(o.label) + '</option>';
  }).join('');
  opts = '<option value="">Auto (Arive Stage → ' + esc(LIVE_TAB_LABELS[liveStageGuess(loan.stage)] || 'Applications Sent') + ')</option>' + opts;

  var notesHtml;
  if (!notes.length) {
    notesHtml = '<p class="sub">No Notes Yet. Add one for the weekly pipeline meeting.</p>';
  } else {
    notesHtml = '<ul class="notes">' + notes.map(function (n) {
      return '<li>' + esc(n.body) + '<span class="sub">' + esc(liveFormatDate(n.created_at)) + ' · ' + esc(n.author_email || '—') + '</span></li>';
    }).join('') + '</ul>';
  }

  var arive = loan.deep_link_url
    ? '<a class="ld-link" href="' + esc(loan.deep_link_url) + '" target="_blank" rel="noopener">Open In Arive</a>'
    : '<span class="sub">No Arive Link</span>';

  var h = '<div class="dr-h"><div><h2>' + esc(liveHouseholdName(loan) || 'Loan Detail') + '</h2>' +
    '<p>Arive ID ' + esc(loan.arive_loan_id || '—') + (manual ? ' · Manual: ' + esc(LIVE_TAB_LABELS[manual]) : '') + '</p></div>' +
    '<span class="dr-h-btns">' + (LIVE.backToPartner ? '<button class="btn quiet" data-act="live-partner-back" title="Back To ' + esc(LIVE.backToPartner) + '">← ' + esc(LIVE.backToPartner) + '</button>' : '') +
    '<button class="btn quiet" data-act="live-close">Close</button></span></div>';

  var referralVal = loan.referral_name || loan.referral_company || '';
  var hasBEmail = !!String(loan.borrower_email || loan.co_borrower_email || '').trim();
  h += '<div class="acts dr-quick" role="group" aria-label="Contact Actions">' +
    '<button type="button" class="btn solid we-top" id="liveWriteTop" title="Type Your Notes, Draft With AI (Optional), Then Open In Outlook Or Copy. You Press Send.">' + WE_ICON + '&nbsp;Write Email</button>' +
    '<button type="button" class="btn tx-btn" id="liveTextTop" title="Open Messages With A Prefilled Text (You Press Send)">' + TX_ICON + '&nbsp;Text Client</button>' +
    '<button type="button" class="btn" id="liveReminderBtn" title="{{LOA_FIRST}}’s Application Reminder Template">Application Reminder</button>' +
    '<button type="button" class="btn rl-btn" id="liveRemindLaterTop" title="Set A Dated Follow-Up For The Borrower, Co-Borrower Or Buyer’s Agent. It Shows On Today When It’s Due.">' + RL_ICON + '&nbsp;Remind Me Later</button>' +
    '</div>' +
    (hasBEmail ? '' : '<p class="fp-auto dr-quick-note">No Borrower Email Yet · You Can Still Write And Copy An Email, And Type An Address In The Composer</p>');
  h += liveNeedsListHtml(loan);
  h += liveRemindersListHtml({ loanId: loan.id });
  h += '<h3>Personal Notes</h3>' +
    '<p class="sub" style="margin:0 0 6px">Personal client details (e.g. moved here from California, asked about a recast after closing). Separate from loan Notes; never changed by Arive / Zapier. Used as context by Write Email (any stage) and by Personalize on post-close emails.</p>' +
    '<label class="fld"><span>Personal Client Notes</span><textarea id="livePersonalNotes" maxlength="4000" style="min-height:76px" placeholder="e.g. Moved here from California; two kids; asked about a recast after closing">' + esc(loan.personal_notes || '') + '</textarea></label>' +
    '<div class="acts" style="margin-top:6px"><button type="button" class="btn solid" id="liveSavePersonalNotes">Save Personal Notes</button><button type="button" class="btn tx-btn we-btn" id="liveWritePn" title="Open Write Email With Your Personal Notes Included As Context">' + WE_ICON + '&nbsp;Write Email With These Notes</button><span class="sub" id="livePersonalNotesStatus">' +
    (loan.personal_notes_updated_at ? 'Saved ' + esc(liveFormatDate(loan.personal_notes_updated_at)) + (loan.personal_notes_updated_by ? ' · ' + esc(loan.personal_notes_updated_by) : '') : '') + '</span></div>';
  h += '<h3>Birthday</h3>' +
    '<div class="bday-row">' +
    '<label class="fld"><span>Borrower Birthday <span class="sub">(MM-DD-YYYY)</span></span><input type="text" id="liveEditBday" placeholder="MM-DD-YYYY" value="' + esc(liveDisplayBday(loan.borrower_birthday)) + '"/></label>' +
    '<label class="fld"><span>Co-Borrower Birthday</span><input type="text" id="liveEditCoBday" placeholder="MM-DD-YYYY" value="' + esc(liveDisplayBday(loan.co_borrower_birthday)) + '"/></label>' +
    '</div>' +
    '<div class="acts" style="margin-top:6px"><button type="button" class="btn solid" id="liveSaveBday">Save Birthday</button>' +
    '<span class="sub" id="liveBdayStatus">' + esc(liveBdayStatus(loan)) + '</span></div>';
  h += '<h3>Borrower Contact</h3>' +
    '<label class="fld"><span>Borrower Name</span><input type="text" id="liveEditName" autocomplete="name" value="' + esc(loan.borrower_name || '') + '"/></label>' +
    '<div class="tx-phone-row"><label class="fld"><span>Borrower Email</span><input type="email" id="liveEditEmail" autocomplete="email" value="' + esc(loan.borrower_email || '') + '"/></label>' +
    '<button type="button" class="btn tx-btn we-btn" id="liveWriteBtn" title="Write A Custom Email (AI Draft Optional; You Press Send In Outlook)">' + WE_ICON + '&nbsp;Write Email</button></div>' +
    '<div class="tx-phone-row"><label class="fld"><span>Borrower Phone</span><input type="tel" id="liveEditPhone" autocomplete="tel" value="' + esc(loan.borrower_phone || '') + '"/></label>' +
    '<button type="button" class="btn tx-btn" id="liveTextBtn" title="Open Messages With A Prefilled Text (You Press Send)">' + TX_ICON + '&nbsp;Text Client</button></div>' +
    (function () {
      var e = liveE164(loan.borrower_phone);
      if (!String(loan.borrower_phone || '').trim()) return '<p class="fp-auto tx-src">No Borrower Phone Yet · Arive Fills It From <code>borrowerPhone</code>, Or Type One And Save Contact</p>';
      return '<p class="fp-auto tx-src">' + (e ? 'Texts Go To <b>' + esc(e) + '</b>' : '<span style="color:var(--alert)">Not A Valid 10-Digit US Number For Texting</span>') + liveSrcTag(loan.borrower_phone_source === 'manual' ? 'manual' : (loan.borrower_phone_source || 'arive')) + '</p>';
    })() +
    '<div class="fp-grid" style="margin-top:4px">' +
    '<label class="fld"><span>Co-Borrower First Name</span><input type="text" id="liveEditCoFirst" maxlength="200" autocomplete="off" value="' + esc(loan.co_borrower_first_name || '') + '"/></label>' +
    '<label class="fld"><span>Co-Borrower Last Name</span><input type="text" id="liveEditCoLast" maxlength="200" autocomplete="off" value="' + esc(loan.co_borrower_last_name || '') + '"/></label>' +
    '<label class="fld"><span>Co-Borrower Email</span><input type="email" id="liveEditCoEmail" maxlength="200" autocomplete="off" value="' + esc(loan.co_borrower_email || '') + '"/></label>' +
    '<label class="fld"><span>Co-Borrower Phone</span><input type="tel" id="liveEditCoPhone" maxlength="40" autocomplete="off" value="' + esc(loan.co_borrower_phone || '') + '"/></label>' +
    '</div>' + (loan.co_borrower_source ? '<p class="fp-auto">' + liveSrcTag(loan.co_borrower_source) + ' Co-Borrower From ' + (loan.co_borrower_source === 'manual' ? 'Manual Edit' : 'Arive') + '</p>' : '') +
    '<label class="fld"><span>Referral Partner</span><input type="text" id="liveEditReferral" list="liveReferralPartners" autocomplete="off" placeholder="Partner Name" value="' + esc(referralVal) + '"/></label>' +
    '<datalist id="liveReferralPartners">' + livePartnerDatalistHtml() + '</datalist>' +
    (loan.referral_name ? '<p class="fp-auto ref-open">Partner: ' + livePartnerLinkHtml(loan.referral_name) + ' <span class="sub">Opens Their Details And Every Loan Tied To Them, By Status</span></p>' : '') +
    '<div class="acts" style="margin-top:10px"><button type="button" class="btn solid" id="liveSaveBorrower">Save Contact</button><span class="sub" id="liveBorrowerStatus"></span></div>';
  h += liveBuyerAgentHtml(loan, baInfo);
  h += '<h3>Closing &amp; Lender</h3>' +
    '<div class="cl-grid">' +
    '<label class="fld"><span>Est. Closing Date</span><input type="date" id="liveEditClosing" value="' + esc(loan.est_closing_date ? String(loan.est_closing_date).slice(0, 10) : '') + '"/></label>' +
    '<label class="fld"><span>Lender</span><input type="text" id="liveEditLender" maxlength="200" autocomplete="off" placeholder="Lender Name" value="' + esc(loan.lender || '') + '"/></label>' +
    '<label class="fld"><span>Occupancy Type</span><select id="liveEditOccupancy"><option value="">—</option>' + LIVE_OCC.map(function (o) { return '<option' + (loan.occupancy_source === 'manual' && loan.occupancy_type === o ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></label>' +
    '</div>' + (loan.closing_mismatch_hint ? '<p class="sub cal-close-hint" style="margin-top:6px">' + esc(loan.closing_mismatch_hint) + '</p>' : '') +
    (function () { var oc = liveOccupancy(loan, LIVE.voucherLink && LIVE.voucherLink.id === loan.id ? LIVE.voucherLink.data : null); return '<p class="fp-auto">Occupancy: <b>' + esc(oc.label || '—') + '</b>' + liveSrcTag(oc.source) + (oc.source === 'manual' ? '' : ' · Pick a value to override (manual wins over voucher and Arive); choose — to clear a manual value.') + '</p>'; })() +
    '<p class="sub" style="margin-top:4px">Fills from Arive (via Zapier) when mapped; a value saved here wins over Arive' + (liveCurrentBoardTab(loan) === 'closed' || liveStageGuess(loan.stage) === 'closed' ? ' and over the linked Funding Voucher lender' : '') + '. Clear a field to let Arive' + (liveCurrentBoardTab(loan) === 'closed' || liveStageGuess(loan.stage) === 'closed' ? ' / the voucher' : '') + ' fill it again.</p>' +
    '<div class="acts" style="margin-top:8px"><button type="button" class="btn solid" id="liveSaveClosing">Save Closing, Lender &amp; Occupancy</button><span class="sub" id="liveClosingStatus"></span></div>';
  h += liveLoanTermsSectionHtml(loan);
  var trTab = liveCurrentBoardTab(loan) || liveStageGuess(loan.stage);
  var showTrackers = trTab === 'loan_setup' || trTab === 'in_process' || trTab === 'construction';
  if (showTrackers) {
    h += '<h3>Loan Trackers</h3><div id="liveTrackers" class="lt-wrap"><p class="sub">Loading Trackers…</p></div>';
  }

  var vlD = (LIVE.voucherLink && LIVE.voucherLink.id === loan.id && LIVE.voucherLink.data && LIVE.voucherLink.data.status === 'linked') ? (LIVE.voucherLink.data.display || {}) : null;
  h += liveVoucherSectionHtml(loan);
  var isClosedLoan = LIVE.boardTab === 'closed' || /closed|funded/i.test(String(loan.board_tab || loan.stage || '')) || liveLoanActionTodos(loan.id).length;
  if (isClosedLoan) h += liveActionItemsHtml(loan.id);
  h += liveServicingSectionHtml(loan);
  h += '<h3>Loan Details</h3><ul class="kv">' +
    '<li><span>Arive Stage</span><b>' + esc(liveTitleCaseStage(loan.stage)) + '</b></li>' +
    '<li><span>Loan Amount</span><b>' + esc(liveFormatMoney(vlD ? vlD.loan_amount : loan.base_loan_amount)) + (vlD ? ' <span class="pill pt-src">Voucher</span>' : '') + '</b></li>' +
    (vlD ? '<li><span>Close Date</span><b title="' + esc(liveCloseBasisLabel(vlD.closing_date_source || 'voucher', vlD.closing_date_basis)) + '">' + esc(vlD.closing_date ? liveFormatDate(String(vlD.closing_date).slice(0, 10)) : '—') + liveSrcTag(vlD.closing_date_source || 'voucher') + '</b></li>' : '') +
    '<li><span>Est. Closing</span><b>' + (loan.est_closing_date ? esc(liveFormatDate(String(loan.est_closing_date).slice(0, 10))) + liveSrcTag(loan.est_closing_source) : '—') + (loan.resolved_closing_date && loan.resolved_closing_source && loan.resolved_closing_source !== 'manual' && loan.resolved_closing_source !== 'arive' && String(loan.resolved_closing_date).slice(0, 10) !== String(loan.est_closing_date || '').slice(0, 10) ? liveSrcTag(loan.resolved_closing_source) : '') + '</b></li>' +
    (loan.closing_mismatch_hint ? '<li><span></span><b class="cal-close-hint" style="font-weight:500">' + esc(loan.closing_mismatch_hint) + '</b></li>' : '') +
    (vlD && vlD.lender
      ? '<li><span>Lender</span><b>' + esc(vlD.lender) + liveSrcTag(vlD.lender_source) + '</b></li>'
      : '<li><span>Lender</span><b>' + (loan.lender ? esc(loan.lender) + liveSrcTag(loan.lender_source) : '—') + '</b></li>') +
    (function () { var oc = liveOccupancy(loan, LIVE.voucherLink && LIVE.voucherLink.id === loan.id ? LIVE.voucherLink.data : null); return '<li><span>Occupancy</span><b>' + esc(oc.label || '—') + liveSrcTag(oc.source) + '</b></li>'; })() +
    '<li><span>Purpose / Type</span><b>' + esc([loan.loan_purpose, loan.mortgage_type].filter(Boolean).join(' · ') || '—') + '</b></li>' +
    '<li><span>Property</span><b>' + esc(prop) + '</b></li>' +
    '<li><span>LO / LOA / Processor</span><b>' + esc([loan.lo_name || loan.lo_email, loan.loa_name || loan.loa_email, loan.processor_name || loan.processor_email].filter(Boolean).join(' / ') || '—') + '</b></li>' +
    '<li><span>Updated</span><b>' + esc(liveFormatDate(loan.updated_at || loan.ingested_at)) + '</b></li>' +
    '<li><span>Arive</span><b>' + arive + '</b></li>' +
    '</ul>';

  h += '<h3>Move Board Tab</h3><div class="acts" style="align-items:center">' +
    '<select id="liveBoardSelect" aria-label="Board tab" style="flex:1;min-width:0">' + opts + '</select>' +
    '<button type="button" class="btn solid" id="liveMoveBtn">Move</button></div>';

  h += '<h3>Notes</h3>' + notesHtml +
    '<div class="addnote" style="margin-top:8px"><textarea id="liveNoteBody" placeholder="Add a note for the weekly {{LO_FIRST}} / {{LOA_FIRST}} pipeline meeting…" maxlength="4000" style="min-height:72px"></textarea></div>' +
    '<div class="acts"><button type="button" class="btn" id="liveAddNote">Add Note</button></div>';

  h += '<h3>Recent Email</h3><div id="liveLoanEmails" class="live-emails">' + liveLoanEmailsHtml(loan.id) + '</div>';

  var todoDefault = 'Follow Up: ' + (loan.borrower_name || 'Borrower');
  var todoToday = liveTodayDayKey(new Date());
  h += '<div class="acts" style="margin-top:18px">' +
    '<button type="button" class="btn" id="liveAddTodoBtn">Add To-Do</button>' +
    (manual === 'dead' ? '' : '<button type="button" class="btn quiet" id="liveDeadBtn" style="border-color:var(--alert);color:var(--alert)">Move To Dead</button>') +
    '</div>' +
    '<div id="liveTodoForm" class="live-todo-form" hidden>' +
    '<h3 style="margin-top:14px">New To-Do</h3>' +
    '<label class="fld"><span>Task *</span><input type="text" id="liveTodoText" maxlength="500" required value="' + esc(todoDefault) + '"/></label>' +
    '<label class="fld"><span>Due Date</span><input type="date" id="liveTodoDue" value="' + esc(todoToday || '') + '"/></label>' +
    '<label class="fld"><span>Assignee</span><select id="liveTodoOwner" aria-label="Assignee">' +
    '<option value="assistant" selected>{{LOA_FIRST}}</option>' +
    '<option value="officer">{{LO_FIRST}}</option>' +
    '<option value="processor">{{PROC_FIRST}}</option>' +
    '<option value="team">Team</option>' +
    '</select></label>' +
    '<div class="acts" style="margin-top:8px">' +
    '<button type="button" class="btn solid" id="liveTodoSave">Save To-Do</button>' +
    '<button type="button" class="btn quiet" id="liveTodoCancel">Cancel</button>' +
    '<span class="sub" id="liveTodoStatus"></span></div></div>' +
    '<p class="sub" id="liveDetailStatus" style="margin-top:8px"></p>';

  el.innerHTML = h;
  if (isClosedLoan) {
    
  var saveBday = document.getElementById('liveSaveBday');
  if (saveBday) saveBday.onclick = function () {
    saveBday.disabled = true;
    var b = (document.getElementById('liveEditBday') || {}).value || '';
    var c = (document.getElementById('liveEditCoBday') || {}).value || '';
    var status = document.getElementById('liveBdayStatus');
    Promise.all([
      api('/api/loans/' + loan.id + '/birthday', { method: 'PATCH', body: JSON.stringify({ person: 'borrower', birthday: b }) }),
      api('/api/loans/' + loan.id + '/birthday', { method: 'PATCH', body: JSON.stringify({ person: 'co_borrower', birthday: c }) }),
    ]).then(function (both) {
      var rb = both[0], rc = both[1];
      if (rb.birthday !== undefined) { loan.borrower_birthday = rb.birthday || null; loan.borrower_birthday_source = rb.source || (rb.cleared ? null : loan.borrower_birthday_source); }
      if (rc.birthday !== undefined) { loan.co_borrower_birthday = rc.birthday || null; loan.co_borrower_birthday_source = rc.source || (rc.cleared ? null : loan.co_borrower_birthday_source); }
      if (rb.cleared) { loan.borrower_birthday = null; loan.borrower_birthday_source = null; }
      if (rc.cleared) { loan.co_borrower_birthday = null; loan.co_borrower_birthday_source = null; }
      if (status) status.textContent = liveBdayStatus(loan);
      toast('Birthday Saved');
      saveBday.disabled = false;
      liveLoadTodos();
    }).catch(function (e) { saveBday.disabled = false; toast(e.message || 'Save Failed'); });
  };

  if (LIVE_TODOS.items) liveWireActionItems(loan.id);
    else liveLoadTodos().then(function () {
      var wrap = document.getElementById('liveActItems');
      if (!wrap) return;
      var tmp = document.createElement('div'); tmp.innerHTML = liveActionItemsHtml(loan.id); wrap.replaceWith(tmp.querySelector('#liveActItems')); liveWireActionItems(loan.id);
    });
  }

  document.getElementById('liveTextBtn').onclick = function () { liveTextLoan(loan); };
  document.getElementById('liveTextTop').onclick = function () { liveTextLoan(loan); };
  document.getElementById('liveWriteBtn').onclick = function () { liveWriteEmailLoan(loan); };
  document.getElementById('liveWriteTop').onclick = function () { liveWriteEmailLoan(loan); };
  document.getElementById('liveRemindLaterTop').onclick = function () { liveRemindLoan(loan); };
  liveWireNeedsList(loan);
  if (LIVE_TODOS.items) liveWireRemindersList(); else liveLoadTodos().then(function () { if (LIVE.detailId === loan.id) liveRefreshRemindersList(); });
  document.getElementById('liveWritePn').onclick = function () { liveWriteEmailLoan(loan, { includeNotes: true }); };
  document.getElementById('liveSaveBorrower').onclick = function () {
    var status = document.getElementById('liveBorrowerStatus');
    var btn = document.getElementById('liveSaveBorrower');
    var payload = {
      borrower_name: (document.getElementById('liveEditName').value || '').trim(),
      borrower_email: (document.getElementById('liveEditEmail').value || '').trim(),
      borrower_phone: (document.getElementById('liveEditPhone').value || '').trim(),
      referral_name: (document.getElementById('liveEditReferral').value || '').trim(),
      co_borrower_first_name: (document.getElementById('liveEditCoFirst').value || '').trim(),
      co_borrower_last_name: (document.getElementById('liveEditCoLast').value || '').trim(),
      co_borrower_email: (document.getElementById('liveEditCoEmail').value || '').trim(),
      co_borrower_phone: (document.getElementById('liveEditCoPhone').value || '').trim()
    };
    status.textContent = 'Saving…';
    btn.disabled = true;
    api('/api/loans/' + loan.id, { method: 'PATCH', body: JSON.stringify(payload) })
      .then(function (result) {
        toast(result && result.unchanged ? 'No Changes' : 'Contact Saved');
        return api('/api/loans/' + loan.id).then(function (data) {
          liveRenderDetail(data.loan, data.notes || [], data.buyer_agent);
          return liveLoadLoans();
        });
      }).catch(function (e) {
        status.textContent = e.message || 'Save failed';
        btn.disabled = false;
      });
  };

  document.getElementById('liveSavePersonalNotes').onclick = function () {
    var status = document.getElementById('livePersonalNotesStatus');
    var btn = document.getElementById('liveSavePersonalNotes');
    var val = (document.getElementById('livePersonalNotes').value || '').trim();
    status.textContent = 'Saving…'; btn.disabled = true;
    api('/api/loans/' + loan.id + '/personal-notes', { method: 'PATCH', body: JSON.stringify({ personal_notes: val }) })
      .then(function (res) {
        loan.personal_notes = res.personal_notes; loan.personal_notes_updated_at = res.personal_notes_updated_at; loan.personal_notes_updated_by = res.personal_notes_updated_by;
        if (LIVE.loansById && LIVE.loansById[loan.id]) LIVE.loansById[loan.id].personal_notes = res.personal_notes;
        toast(val ? 'Personal Notes Saved' : 'Personal Notes Cleared');
        status.textContent = 'Saved ' + liveFormatDate(res.personal_notes_updated_at || new Date().toISOString());
        btn.disabled = false;
      }).catch(function (e) { status.textContent = e.message || 'Save failed'; btn.disabled = false; });
  };
  if (showTrackers) liveLoadTrackers(loan.id);
  liveBindLoanTerms(loan);
  liveBindBuyerAgent(loan, baInfo);
  liveBindVoucherSection(loan);
  liveBindServicingSection(loan);

  document.getElementById('liveSaveClosing').onclick = function () {
    var status = document.getElementById('liveClosingStatus');
    var btn = document.getElementById('liveSaveClosing');
    var payload = {
      est_closing_date: (document.getElementById('liveEditClosing').value || '').trim(),
      lender: (document.getElementById('liveEditLender').value || '').trim()
    };
    var occSel = document.getElementById('liveEditOccupancy');
    if (occSel && (occSel.value || loan.occupancy_source === 'manual')) payload.occupancy_type = occSel.value;
    status.textContent = 'Saving…';
    btn.disabled = true;
    api('/api/loans/' + loan.id, { method: 'PATCH', body: JSON.stringify(payload) })
      .then(function (result) {
        toast(result && result.unchanged ? 'No Changes' : 'Closing & Lender Saved');
        return api('/api/loans/' + loan.id).then(function (data) {
          liveRenderDetail(data.loan, data.notes || [], data.buyer_agent);
          return liveLoadLoans();
        });
      }).catch(function (e) {
        status.textContent = e.message || 'Save failed';
        btn.disabled = false;
      });
  };

  document.getElementById('liveMoveBtn').onclick = function () {
    var sel = document.getElementById('liveBoardSelect');
    var val = sel.value === '' ? null : sel.value;
    var status = document.getElementById('liveDetailStatus');
    status.textContent = 'Moving…';
    api('/api/loans/' + loan.id + '/board-tab', {
      method: 'PATCH',
      body: JSON.stringify({ board_tab: val })
    }).then(function () {
      toast('Moved To ' + (val ? LIVE_TAB_LABELS[val] : 'Auto (Arive Stage)'));
      liveCloseDrawer();
      return liveRefresh().then(function () {
        if (S.tab === 'loans') render();
      });
    }).catch(function (e) {
      status.textContent = e.message || 'Move failed';
    });
  };

  document.getElementById('liveAddNote').onclick = function () {
    var ta = document.getElementById('liveNoteBody');
    var body = (ta.value || '').trim();
    if (!body) { toast('Enter A Note First'); return; }
    var status = document.getElementById('liveDetailStatus');
    status.textContent = 'Saving Note…';
    api('/api/loans/' + loan.id + '/notes', {
      method: 'POST',
      body: JSON.stringify({ body: body })
    }).then(function () {
      toast('Note Saved');
      return api('/api/loans/' + loan.id).then(function (data) {
        liveRenderDetail(data.loan, data.notes || [], data.buyer_agent);
        return liveLoadLoans();
      });
    }).catch(function (e) {
      status.textContent = e.message || 'Save failed';
    });
  };

  var deadBtn = document.getElementById('liveDeadBtn');
  if (deadBtn) {
    deadBtn.onclick = function () {
      var name = loan.borrower_name || 'this loan';
      if (!confirm('Move "' + name + '" to Dead?\n\nIt will only appear on the Dead tab. Zap updates will keep it there until you move it back.')) return;
      var status = document.getElementById('liveDetailStatus');
      status.textContent = 'Moving To Dead…';
      api('/api/loans/' + loan.id + '/board-tab', {
        method: 'PATCH',
        body: JSON.stringify({ board_tab: 'dead' })
      }).then(function () {
        toast('Moved To Dead');
        liveCloseDrawer();
        return liveRefresh().then(function () { if (S.tab === 'loans') render(); });
      }).catch(function (e) {
        status.textContent = e.message || 'Move failed';
      });
    };
  }

  document.getElementById('liveReminderBtn').onclick = function () {
    liveOpenReminder(loan);
  };

  var addTodoBtn = document.getElementById('liveAddTodoBtn');
  var todoForm = document.getElementById('liveTodoForm');
  var todoSave = document.getElementById('liveTodoSave');
  var todoCancel = document.getElementById('liveTodoCancel');
  if (addTodoBtn && todoForm) {
    addTodoBtn.onclick = function () {
      todoForm.hidden = false;
      addTodoBtn.hidden = true;
      var textEl = document.getElementById('liveTodoText');
      if (textEl) { textEl.focus(); textEl.select(); }
    };
  }
  if (todoCancel && todoForm && addTodoBtn) {
    todoCancel.onclick = function () {
      todoForm.hidden = true;
      addTodoBtn.hidden = false;
      var st = document.getElementById('liveTodoStatus');
      if (st) st.textContent = '';
    };
  }
  if (todoSave && todoForm) {
    todoSave.onclick = function () {
      var textEl = document.getElementById('liveTodoText');
      var dueEl = document.getElementById('liveTodoDue');
      var ownerEl = document.getElementById('liveTodoOwner');
      var st = document.getElementById('liveTodoStatus');
      var text = (textEl && textEl.value || '').trim();
      if (!text) {
        if (st) st.textContent = 'Task Is Required.';
        if (textEl) textEl.focus();
        toast('Enter A Task First');
        return;
      }
      var owner = (ownerEl && ownerEl.value) || 'assistant';
      var due = (dueEl && dueEl.value) || null;
      todoSave.disabled = true;
      if (st) st.textContent = 'Saving…';
      api('/api/todos', {
        method: 'POST',
        body: JSON.stringify({ text: text, owner: owner, due_date: due, loan_id: loan.id })
      }).then(function () {
        toast('To-Do Added');
        todoForm.hidden = true;
        if (addTodoBtn) addTodoBtn.hidden = false;
        if (st) st.textContent = '';
        return liveLoadTodos();
      }).catch(function (e) {
        if (st) st.textContent = e.message || 'Could Not Add To-Do';
        toast(e.message || 'Could Not Add To-Do');
      }).finally(function () { todoSave.disabled = false; });
    };
  }
  liveLoadLoanEmails(loan.id);
}

function liveOpenReminder(loan) {
  var el = document.getElementById('drawer');
  if (!loan.borrower_email) {
    el.innerHTML = '<div class="dr-h"><div><h2>Borrower Email Needed</h2>' +
      '<p>' + esc(loan.borrower_name || 'Loan') + ' · Arive ID ' + esc(loan.arive_loan_id || '—') + '</p></div>' +
      '<button class="btn quiet" data-act="live-open" data-id="' + loan.id + '">Back</button></div>' +
      '<p class="sub">Enter The Borrower Email To Send An Application Reminder. It Will Be Saved On The Loan.</p>' +
      '<label class="fld"><span>Borrower Email *</span><input type="email" id="liveRemEmail" required placeholder="borrower@example.com"/></label>' +
      '<p class="sub alert-t" id="liveRemErr"></p>' +
      '<div class="acts"><button type="button" class="btn solid" id="liveRemSave">Save &amp; Continue</button>' +
      '<button type="button" class="btn quiet" data-act="live-open" data-id="' + loan.id + '">Cancel</button></div>';
    document.getElementById('liveRemSave').onclick = function () {
      var em = (document.getElementById('liveRemEmail').value || '').trim();
      var err = document.getElementById('liveRemErr');
      if (!em) { err.textContent = 'Email Is Required'; return; }
      api('/api/loans/' + loan.id, {
        method: 'PATCH',
        body: JSON.stringify({ borrower_email: em })
      }).then(function (res) {
        toast('Borrower Email Saved');
        liveOpenReminder(res.loan);
      }).catch(function (e) {
        err.textContent = e.message || 'Save failed';
      });
    };
    return;
  }

  var load = function (senderKey) {
    return api('/api/loans/' + loan.id + '/reminder', { method: 'POST', body: JSON.stringify({ sender: senderKey }) });
  };
  liveSendAsLoad().catch(function () { return null; }).then(function () { return load(liveSendAsCurrent().key); }).then(function (res) {
    el.innerHTML = '<div id="remWrap"><div class="dr-h"><div><h2>Send Application Reminder</h2>' +
      '<p>To ' + esc(res.to) + ' · Nothing Is Sent From The Dashboard</p></div>' +
      '<button class="btn quiet" data-act="live-open" data-id="' + loan.id + '">Back</button></div>' +
      liveSendAsHtml('rem') +
      '<p class="sub">Copy it, create an Outlook draft, or open your email app with this draft. After you send (or save the draft), confirm below to log it on the loan.</p>' +
      '<h3>Subject</h3><p style="font-weight:600" id="liveRemSubj">' + esc(res.subject) + '</p>' +
      '<h3>Message</h3><textarea id="liveRemBody" style="min-height:220px">' + esc(res.body) + '</textarea>' +
      '<p class="sub alert-t" id="liveRemErr"></p>' +
      liveMailActionsHtml('rem', '<button type="button" class="btn solid" id="liveRemConfirm">Confirm Drafted / Sent</button>') +
      liveSigBoxHtml('rem') + '</div>';
    var how = 'open';
    var ma = null;
    var sa = liveSendAsWire(document.getElementById('remWrap'), 'rem', function (snd, why) {
      if (why) { if (ma) ma.refresh(); return; }
      load(snd.key).then(function (r2) { res = r2; document.getElementById('liveRemBody').value = r2.body; document.getElementById('liveRemSubj').textContent = r2.subject; if (ma) ma.refresh(); toast('Writing As ' + snd.first); })
        .catch(function (e) { document.getElementById('liveRemErr').textContent = e.message || 'Could not switch sender'; });
    });
    ma = liveMailActionsWire('rem', sa, function () { return { to: res.to ? [res.to] : [], subject: res.subject, text: document.getElementById('liveRemBody').value, loanId: loan.id }; }, function (h2) { how = h2; });
    document.getElementById('liveRemBody').addEventListener('input', function () { ma.refresh(); });
    document.getElementById('liveRemConfirm').onclick = function () {
      var btn = document.getElementById('liveRemConfirm');
      btn.disabled = true;
      api('/api/loans/' + loan.id + '/reminder', {
        method: 'POST',
        body: JSON.stringify({ confirm: true, sender: sa.sender().key, how: how })
      }).then(function () {
        toast('Reminder Logged On Loan');
        liveLoadLoans();
        liveOpenDetail(loan.id);
      }).catch(function (e) {
        document.getElementById('liveRemErr').textContent = e.message || 'Log failed';
        btn.disabled = false;
      });
    };
  }).catch(function (e) {
    if (e.message && e.message.toLowerCase().indexOf('email') >= 0) {
      liveOpenReminder(Object.assign({}, loan, { borrower_email: null }));
      return;
    }
    toast(e.message || 'Reminder Failed');
    liveOpenDetail(loan.id);
  });
}

function liveOpenAddModal() {
  var el = document.getElementById('drawer');
  lastFocus = document.activeElement;
  S.drawer = { kind: 'live-add', id: null };
  LIVE.detailId = 'add';
  el.innerHTML = '<div class="dr-h"><div><h2>Add Loan</h2><p>Enter An Arive Loan ID To Put A Stub On The Board</p></div>' +
    '<button class="btn quiet" data-act="live-close">Close</button></div>' +
    '<p class="sub">Creates (or undeletes) a team loan with {{LO_FIRST}} / {{LOA_FIRST}} / {{PROC_FIRST}} contacts so it shows under Applications Sent. Arive enrichment is unavailable — Zapier webhooks can enrich later.</p>' +
    '<label class="fld"><span>Arive Loan ID *</span><input type="text" id="liveAddId" required placeholder="e.g. 12345" autocomplete="off"/></label>' +
    '<label class="fld"><span>Borrower Name (Optional)</span><input type="text" id="liveAddName" placeholder="First Last" autocomplete="off"/></label>' +
    '<label class="fld"><span>Borrower Email (Optional)</span><input type="email" id="liveAddEmail" placeholder="borrower@example.com" autocomplete="off"/></label>' +
    '<p class="sub alert-t" id="liveAddErr"></p>' +
    '<div class="acts"><button type="button" class="btn solid" id="liveAddSubmit">Add To Board</button>' +
    '<button type="button" class="btn quiet" data-act="live-close">Cancel</button></div>';
  el.classList.add('open');
  document.getElementById('scrim').hidden = false;
  el.focus({ preventScroll: true });
  setTimeout(function () {
    var i = document.getElementById('liveAddId');
    if (i) i.focus();
  }, 50);
  document.getElementById('liveAddSubmit').onclick = function () {
    var id = (document.getElementById('liveAddId').value || '').trim();
    var err = document.getElementById('liveAddErr');
    err.textContent = '';
    if (!id) { err.textContent = 'Arive Loan ID Is Required'; return; }
    var payload = { arive_loan_id: id };
    var nm = (document.getElementById('liveAddName').value || '').trim();
    var em = (document.getElementById('liveAddEmail').value || '').trim();
    if (nm) payload.borrower_name = nm;
    if (em) payload.borrower_email = em;
    var btn = document.getElementById('liveAddSubmit');
    btn.disabled = true;
    api('/api/loans', { method: 'POST', body: JSON.stringify(payload) })
      .then(function (res) {
        toast(res.action === 'inserted' ? 'Loan Added To Board' : 'Loan Updated On Board');
        liveCloseDrawer();
        LIVE.boardTab = 'applications';
        return liveRefresh().then(function () {
          if (S.tab === 'loans') render();
          if (res.loan && res.loan.id) liveOpenDetail(res.loan.id);
        });
      }).catch(function (e) {
        err.textContent = e.message || 'Add failed';
        btn.disabled = false;
      });
  };
}

/** Optional: derive a few Today tasks from live Applications Sent loans (no sample names). */
function liveReminderHints(loans) {
  var out = [];
  (loans || []).forEach(function (L) {
    var days = liveDaysSince(L.last_action_at || L.updated_at || L.ingested_at);
    var last = String(L.last_action || L.latest_note || '').toLowerCase();
    var hadReminder = last.indexOf('reminder') >= 0;
    if (!hadReminder && days >= 3) {
      out.push({
        id: 'live-rem-' + L.id,
        live: true,
        loanId: L.id,
        owner: 'm',
        due: 0,
        title: 'Send Application Reminder',
        flag: days >= 7 ? 'Overdue Follow-Up' : null,
        why: (L.borrower_name || 'Borrower') + ' has been in Applications Sent with no reminder logged for ' + days + ' days.',
        ctx: (L.borrower_name || 'Borrower') + ', Applications Sent'
      });
    }
  });
  return out.slice(0, 8);
}

var LIVE_TODAY_HINTS = [];

function livePrefetchTodayHints() {
  return api('/api/loans?tab=applications').then(function (payload) {
    LIVE_TODAY_HINTS = liveReminderHints(payload.loans || []);
  }).catch(function () {
    LIVE_TODAY_HINTS = [];
  });
}



/* ===== Outlook-backed Today / Past Clients / Partners ===== */
var LIVE_OUTLOOK = { today: null, clients: null, partners: null, loading: false };
var LIVE_TODOS = { items: null, loading: false, showCompleted: false, showMore: false, editingId: null, addClient: null, realtor_updates: [], missing_buyer_agents: [] };
var LIVE_TODAY = { showNext14: false, showAllEvents: false, showAllFollowUps: false, followFilter: 'all', showAllApps: false, showAllPartners: false, showMoreEmail: false };

function liveFmtMoney2(n) {
  if (n == null || n === '') return '—';
  var x = Number(n);
  if (!isFinite(x)) return '—';
  return '$' + Math.round(x).toLocaleString('en-US');
}
/** Closed volume: $4.2M style at/above $1M, else $4,200. */
function liveFmtClosedVolume(n) {
  if (n == null || n === '') return '$0';
  var x = Number(n);
  if (!isFinite(x) || x <= 0) return '$0';
  if (x >= 1000000) {
    var m = x / 1000000;
    var s = (Math.round(m * 10) / 10).toFixed(1);
    if (s.slice(-2) === '.0') s = s.slice(0, -2);
    return '$' + s + 'M';
  }
  return '$' + Math.round(x).toLocaleString('en-US');
}
function livePartnerClosedLabel(p) {
  var n = Number(p && (p.closed_count != null ? p.closed_count : 0)) || 0;
  var vol = liveFmtClosedVolume(p && p.closed_volume);
  var unit = n === 1 ? 'Closed' : 'Closed';
  return n + ' ' + unit + ' · ' + vol;
}
/** Calendar date YYYY-MM-DD in America/Chicago (date-only values kept as-is). */
function liveCTDayKey(v) {
  if (v == null || v === '') return null;
  var s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  var t = v instanceof Date ? v.getTime() : Date.parse(s);
  if (!isFinite(t)) return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  } catch (e) { return new Date(t).toISOString().slice(0, 10); }
}
/** Whole calendar days ago, both dates in America/Chicago. */
function liveDaysAgo(iso) {
  var k = liveCTDayKey(iso);
  if (!k) return null;
  var tk = liveCTDayKey(new Date());
  var n = function (x) { var p = x.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000; };
  return Math.round(n(tk) - n(k));
}
function liveMailboxLabel(m) {
  if (m === 'assistant') return '{{LOA_FIRST}}';
  if (m === 'officer') return '{{LO_FIRST}}';
  return m || '—';
}
/** Format ISO instant as MM-DD-YYYY h:mm AM/PM America/Chicago */

function liveLoanEmailsHtml(loanId) {
  var st = LIVE_LOAN_EMAILS;
  if (st.loading && st.loanId === loanId && !st.items.length) {
    return '<p class="sub">Loading Emails…</p>';
  }
  if (st.loanId !== loanId) {
    return '<p class="sub">Loading Emails…</p>';
  }
  var items = st.items || [];
  if (!items.length) {
    return '<p class="sub">No Matched Emails Yet.</p>';
  }
  var lim = st.showAll ? items.length : Math.min(10, items.length);
  var rows = items.slice(0, lim).map(function (e) {
    var pillClass = e.mailbox === 'officer' ? 'who j' : (e.mailbox === 'assistant' ? 'who m' : 'who b');
    return '<div class="live-email-row">' +
      '<div class="live-email-main">' +
        '<strong class="live-email-subj">' + esc(e.subject || '(No Subject)') + '</strong>' +
        '<span class="sub">' + esc(e.direction_label || 'Email') + ' · ' + esc(liveFmtDateTimeCT(e.occurred_at)) + '</span>' +
      '</div>' +
      '<span class="' + pillClass + '">' + esc(e.mailbox_label || '—') + '</span>' +
    '</div>';
  }).join('');
  var more = '';
  if (!st.showAll && (st.hasMore || items.length > 10 || st.total > lim)) {
    more = '<div class="td-more"><button type="button" class="btn quiet" data-act="live-emails-more">Show More</button></div>';
  }
  return rows + more;
}

function liveLoadLoanEmails(loanId, opts) {
  opts = opts || {};
  var limit = opts.limit || (LIVE_LOAN_EMAILS.showAll && LIVE_LOAN_EMAILS.loanId === loanId ? 50 : 10);
  if (LIVE_LOAN_EMAILS.loanId !== loanId) {
    LIVE_LOAN_EMAILS = { loanId: loanId, items: [], total: 0, hasMore: false, loading: true, showAll: false };
  } else {
    LIVE_LOAN_EMAILS.loading = true;
  }
  var el = document.getElementById('liveLoanEmails');
  if (el && !LIVE_LOAN_EMAILS.items.length) el.innerHTML = '<p class="sub">Loading Emails…</p>';
  return api('/api/loans/' + loanId + '/emails?limit=' + limit).then(function (d) {
    if (LIVE.detailId !== loanId) return;
    LIVE_LOAN_EMAILS.loanId = loanId;
    LIVE_LOAN_EMAILS.items = d.emails || [];
    LIVE_LOAN_EMAILS.total = d.total || 0;
    LIVE_LOAN_EMAILS.hasMore = !!d.has_more;
    LIVE_LOAN_EMAILS.loading = false;
    var box = document.getElementById('liveLoanEmails');
    if (box) box.innerHTML = liveLoanEmailsHtml(loanId);
  }).catch(function (e) {
    if (LIVE.detailId !== loanId) return;
    LIVE_LOAN_EMAILS.loading = false;
    var box = document.getElementById('liveLoanEmails');
    if (box) box.innerHTML = '<p class="sub">Could Not Load Emails.</p>';
  });
}

function liveFmtDateTimeCT(iso) {
  if (!iso) return '—';
  try {
    var d = new Date(iso);
    if (!isFinite(d.getTime())) return esc(String(iso));
    var parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      month: '2-digit', day: '2-digit', year: 'numeric',
      hour: 'numeric', minute: '2-digit', hour12: true
    }).formatToParts(d);
    var get = function (t) { for (var i=0;i<parts.length;i++) if (parts[i].type===t) return parts[i].value; return ''; };
    return get('month') + '-' + get('day') + '-' + get('year') + ' ' + get('hour') + ':' + get('minute') + ' ' + get('dayPeriod');
  } catch (e) {
    return esc(String(iso));
  }
}


function viewLiveToday() {
  var d = LIVE_OUTLOOK.today;
  if (!d) return '<div class="empty">Loading Outlook + Board…</div>';
  var T = LIVE_TODAY;
  var processed = liveTodayProcessEvents(d.events || []);
  var workEvents = processed.filter(function (e) { return e._work; });
  var showEvents = T.showAllEvents ? processed : workEvents;
  var todayKey = liveTodayDayKey(new Date());
  var tomorrowKey = liveTodayDayKey(new Date(Date.now() + 86400000));
  var todayEvs = showEvents.filter(function (e) { return e._day === todayKey; });
  var tomEvs = showEvents.filter(function (e) { return e._day === tomorrowKey; });
  var laterEvs = showEvents.filter(function (e) { return e._day !== todayKey && e._day !== tomorrowKey; });

  var appRows = (d.app_reminders && d.app_reminders.length)
    ? d.app_reminders
    : (d.follow_ups || []).filter(function (f) { return f.kind === 'application'; });
  var partnerRows = (d.stale_partners && d.stale_partners.length)
    ? (d.follow_ups || []).filter(function (f) { return f.kind === 'partner'; })
    : (d.follow_ups || []).filter(function (f) { return f.kind === 'partner'; });
  // Prefer follow_ups partners (have reason/days); fall back to mapping stale_partners
  if (!partnerRows.length && (d.stale_partners || []).length) {
    partnerRows = (d.stale_partners || []).map(function (p) {
      var days = p.days_since != null ? p.days_since : liveDaysAgo(p.last_touch);
      return {
        kind: 'partner',
        name: p.name,
        reason: days != null ? ('No Contact In ' + days + ' Days') : 'No Contact In 45+ Days',
        last_touch: p.last_touch || null,
        last_touch_source: p.last_touch_source || null,
        referral_count: p.referral_count || 0,
        closed_count: p.closed_count,
        closed_volume: p.closed_volume,
        days_since: days
      };
    });
  }
  // Always derive partnerRows from follow_ups when present (has formatted reason)
  var fuPartners = (d.follow_ups || []).filter(function (f) { return f.kind === 'partner'; });
  if (fuPartners.length) partnerRows = fuPartners;
  var fuApps = (d.follow_ups || []).filter(function (f) { return f.kind === 'application'; });
  if (fuApps.length) appRows = fuApps;

  var appsN = appRows.length;
  var coldN = partnerRows.length;
  var followN = appsN + coldN;
  var emailAct = d.email_activity || [];
  var meetTodayN = todayEvs.length;
  var todosAll = (LIVE_TODOS.items || []).filter(function (x) { return x.kind !== 'smart_alert'; });
  var todosOpen = todosAll.filter(function (x) { return !x.done && !x.dismissed_at; });
  var todosDone = todosAll.filter(function (x) { return x.done; });
  var todosN = todosOpen.length;

  var h = '';
  h += '<div class="td-sum">' + liveCountPhrase(meetTodayN, 'Meeting', 'Meetings') + ' Today · ' +
    liveCountPhrase(followN, 'Follow-Up', 'Follow-Ups') + ' · ' +
    liveCountPhrase(todosN, 'To-Do', 'To-Dos') + '</div>';
  h += '<div class="td-stats" role="group" aria-label="Today summary">';
  h += liveTodayStatCard('todos', liveCountLabel(todosN, 'To-Do Open', 'To-Dos Open'), todosN, 'td-scroll', '#td-todos');
  h += liveTodayStatCard('meetings', liveCountLabel(meetTodayN, 'Meeting Today', 'Meetings Today'), meetTodayN, 'td-scroll', '#td-meetings');
  h += liveTodayStatCard('followups', liveCountLabel(followN, 'Follow-Up Due', 'Follow-Ups Due'), followN, 'td-scroll', appsN ? '#td-apps' : '#td-partners');
  h += liveTodayStatCard('apps', liveCountLabel(appsN, 'Application Needing Reminders', 'Applications Needing Reminders'), appsN, 'td-scroll', '#td-apps');
  h += liveTodayStatCard('cold', liveCountLabel(coldN, 'Partner Going Cold', 'Partners Going Cold'), coldN, 'td-scroll', '#td-partners');
  h += '</div>';
  // {{LO_FIRST}}'s YTD closed stats from vouchers (same data/styling as Closed Loans)
  h += liveClosedYtdHtml(d, { ytdOnly: true }).replace('class="cy-wrap', 'class="td-ytd cy-wrap');
  h += liveSmartAlertsHtml();
  h += liveRealtorUpdatesHtml();

  // Two-column layout: main (To-Dos, Follow-Ups, Email) + side (Calendar)
  var main = '';
  var side = '';

  // To-Dos
  main += liveTodosSectionHtml(todosOpen, todosDone, d);

  // Calendar (side column) — day tabs + {{LOA_FIRST}}/{{LO_FIRST}} swim-lane time grid
  var headHtml = h;
  side = liveRatesCardHtml() + liveCalGridHtml(processed, workEvents, showEvents, todosOpen) + liveLoanUpdatesHtml();
  h = '';

  // Follow-ups: two separate compact cards
  h += liveFollowCardHtml('td-apps', 'Applications Needing Reminders', appRows, 'apps', T);
  h += liveFollowCardHtml('td-partners', 'Partners Going Cold', partnerRows, 'partners', T);

  // Email activity — top 5 by default
  h += '<section class="panel td-panel" id="td-email"><div class="panel-h"><h2>Recent Email Activity</h2><span>' +
    liveCountPhrase(emailAct.length, 'Contact', 'Contacts') + '</span></div>';
  if (!emailAct.length) {
    h += '<div class="empty">No Matched Email Touches Yet.</div>';
  } else {
    var eShow = T.showMoreEmail ? emailAct : emailAct.slice(0, 5);
    h += '<div class="td-table-wrap"><table class="td-table"><thead><tr>' +
      '<th>Contact</th><th>Latest Subject</th><th>Last Date</th><th class="num">Emails</th><th>Mailbox</th>' +
      '</tr></thead><tbody>';
    eShow.forEach(function (g) {
      var pills = (g.mailboxes || []).map(function (m) {
        return '<span class="pill">' + esc(liveMailboxLabel(m)) + '</span>';
      }).join(' ');
      h += '<tr>' +
        '<td><strong>' + esc(g.name || '—') + '</strong><span class="sub">' + esc(liveTitleCaseWords(g.match_type || '')) + '</span></td>' +
        '<td class="td-subj">' + esc(liveCleanEmailSubject(g.last_subject || '—')) + '</td>' +
        '<td>' + (g.last_at ? esc(liveFormatDate(g.last_at)) : '—') + '</td>' +
        '<td class="num">' + (g.count || 0) + '</td>' +
        '<td>' + pills + '</td></tr>';
    });
    h += '</tbody></table></div>';
    if (emailAct.length > 5) {
      h += '<div class="td-more"><button type="button" class="btn quiet" data-act="td-toggle-email-more">' +
        (T.showMoreEmail ? 'Show Less' : ('Show More (' + emailAct.length + ')')) + '</button></div>';
    }
  }
  h += '</section>';
  main += h;

  return headHtml + '<div class="td-grid">' +
    '<div class="td-col-main">' + main + '</div>' +
    '<aside class="td-col-side" aria-label="Calendar And Loan Updates">' + side + '</aside>' +
    '</div>' +
    liveMissingBuyerAgentsHtml();
}

function liveCountPhrase(n, one, many) {
  n = Number(n) || 0;
  return n + ' ' + (n === 1 ? one : many);
}

function liveCountLabel(n, one, many) {
  n = Number(n) || 0;
  return n === 1 ? one : many;
}

function liveFollowChip(id, label, n, active) {
  return '<button type="button" class="chip' + (active === id ? ' on' : '') + '" data-act="td-follow-filter" data-id="' + id + '" aria-pressed="' + (active === id) + '">' +
    esc(label) + ' <b>' + (n || 0) + '</b></button>';
}

function liveFollowGroup(domId, title, rows, kind, T) {
  if (!rows.length) {
    return '<div class="td-group" id="' + domId + '"><div class="td-group-h">' + esc(title) + '<span>0</span></div>' +
      '<div class="td-empty">None Right Now</div></div>';
  }
  var showAllKey = kind === 'apps' ? 'showAllApps' : 'showAllPartners';
  var showAll = !!T[showAllKey];
  var fShow = showAll ? rows : rows.slice(0, 10);
  var h = '<div class="td-group" id="' + domId + '"><div class="td-group-h">' + esc(title) + '<span>' + rows.length + '</span></div>';
  h += '<div class="td-table-wrap"><table class="td-table"><thead><tr>';
  if (kind === 'partners') {
    h += '<th>Partner</th><th>Reason</th><th>Last Touch</th><th class="num">Days</th><th>Closed</th>';
  } else {
    h += '<th>Borrower</th><th>Reason</th><th>Last Touch</th><th class="num">Days</th><th></th>';
  }
  h += '</tr></thead><tbody>';
  fShow.forEach(function (f) {
    var days = f.days_since != null ? f.days_since : liveDaysAgo(f.last_touch);
    if (kind === 'partners') {
      h += '<tr>' +
        '<td><strong>' + livePartnerLinkHtml(f.name) + '</strong></td>' +
        '<td>' + esc(f.reason || (days != null ? ('No Contact In ' + days + ' Days') : 'No Contact In 45+ Days')) + '</td>' +
        '<td>' + (f.last_touch ? esc(liveFormatDate(f.last_touch)) : '—') + '</td>' +
        '<td class="num">' + (days != null ? days : '—') + '</td>' +
        '<td>' + esc(livePartnerClosedLabel(f)) + '</td></tr>';
    } else {
      var action = f.loanId
        ? '<button type="button" class="btn quiet" data-act="live-hint-open" data-id="' + f.loanId + '">Open Loan</button>'
        : '<span class="td-muted">—</span>';
      h += '<tr>' +
        '<td><strong>' + esc(f.name || '—') + '</strong></td>' +
        '<td>' + esc(f.reason || 'Application Not Completed') + '</td>' +
        '<td>' + (f.last_touch ? esc(liveFormatDate(f.last_touch)) : '—') + '</td>' +
        '<td class="num">' + (days != null ? days : '—') + '</td>' +
        '<td class="td-actions">' + action + '</td></tr>';
    }
  });
  h += '</tbody></table></div>';
  if (rows.length > 10) {
    h += '<div class="td-more"><button type="button" class="btn quiet" data-act="td-toggle-follow-group" data-id="' + kind + '">' +
      (showAll ? 'Show Less' : ('Show All (' + rows.length + ')')) + '</button></div>';
  }
  h += '</div>';
  return h;
}

function liveFollowCardHtml(domId, title, rows, kind, T) {
  var LIMIT = 5;
  var showAllKey = kind === 'apps' ? 'showAllApps' : 'showAllPartners';
  var showAll = !!T[showAllKey];
  var h = '<section class="panel td-panel td-fu" id="' + domId + '"><div class="panel-h"><h2>' + esc(title) + '</h2><span>' + rows.length + '</span></div>';
  if (!rows.length) return h + '<div class="empty">None Right Now</div></section>';
  var list = showAll ? rows : rows.slice(0, LIMIT);
  h += '<div class="td-fu-list">';
  list.forEach(function (f) {
    var days = f.days_since != null ? f.days_since : liveDaysAgo(f.last_touch);
    var last = f.last_touch ? liveFormatDate(f.last_touch) : '—';
    var name = f.name || '—';
    if (kind === 'apps') {
      var sub = f.reason || 'Application Not Completed';
      var open = f.loanId ? ' role="button" tabindex="0" data-act="live-hint-open" data-id="' + f.loanId + '" title="Open Loan: ' + esc(name) + '"' : '';
      h += '<div class="td-fu-row' + (f.loanId ? ' td-fu-click' : '') + '"' + open + '>' +
        '<div class="td-fu-main"><strong>' + esc(name) + '</strong><span>' + esc(sub) + '</span></div>' +
        '<div class="td-fu-meta"><span>' + esc(last) + (days != null ? ' · ' + liveCountPhrase(days, 'Day', 'Days') : '') + '</span>' +
        (f.loanId ? '<button type="button" class="btn quiet td-fu-btn" data-act="live-hint-open" data-id="' + f.loanId + '">Open Loan</button>' : '') +
        '</div></div>';
    } else {
      var reason = f.reason || (days != null ? ('No Contact In ' + days + ' Days') : 'No Contact In 45+ Days');
      var hasClosed = f.closed_count != null || f.closed_volume != null;
      var srcLbl = f.last_touch_source ? f.last_touch_source + ' ' : '';
      h += '<div class="td-fu-row td-fu-click" role="button" tabindex="0" data-act="td-partner-goto" data-id="' + esc(name) + '" title="Open In Partners: ' + esc(name) + '">' +
        '<div class="td-fu-main"><strong>' + esc(name) + '</strong><span>' + esc(reason) + '</span></div>' +
        '<div class="td-fu-meta">' + (hasClosed ? '<span class="pill td-fu-pill">' + esc(livePartnerClosedLabel(f)) + '</span>' : '') +
        '<span title="Last Touch">' + esc(f.last_touch ? srcLbl + last : 'No Touch') + '</span>' +
        '<button type="button" class="btn quiet td-fu-btn" data-act="sa-cold-write" data-id="' + esc(name) + '" onclick="event.stopPropagation()">Write Email</button></div></div>';
    }
  });
  h += '</div>';
  if (rows.length > LIMIT) {
    h += '<div class="td-more"><button type="button" class="btn quiet" data-act="td-toggle-follow-group" data-id="' + kind + '">' +
      (showAll ? 'Show Less' : ('Show All (' + rows.length + ')')) + '</button></div>';
  }
  return h + '</section>';
}

document.addEventListener('keydown', function (e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  var row = e.target && e.target.classList && e.target.classList.contains('td-fu-click') ? e.target : null;
  if (!row) return;
  e.preventDefault();
  row.click();
});

function liveTodayStatCard(id, label, val, act, dataId) {
  return '<button type="button" class="td-stat" data-act="' + esc(act || 'td-scroll') + '" data-id="' + esc(dataId || '') + '">' +
    '<span class="td-stat-val">' + (val || 0) + '</span>' +
    '<span class="td-stat-label">' + esc(label) + '</span></button>';
}

function liveTitleCaseWords(s) {
  return String(s || '').replace(/_/g, ' ').toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
}

function liveHumanizeStage(stage) {
  return liveTitleCaseWords(String(stage || '').replace(/_/g, ' '));
}

function liveCleanEventTitle(subject) {
  var s = String(subject || '').trim();
  if (!s) return 'Meeting';
  s = s.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/\s*\|\s*{{LO_NAME}}\s*/gi, '').replace(/\s*\|\s*{{LOA_NAME}}\s*/gi, '');
  var parts = s.split('|').map(function (p) { return p.trim(); }).filter(Boolean);
  // Drop codes, owners, and pure street lines
  parts = parts.filter(function (p) {
    if (/^{{LO_FIRST}}\s+{{LO_LAST}}$/i.test(p) || /^{{LOA_FIRST}}\s+{{LOA_LAST}}$/i.test(p)) return false;
    if (/^[A-Z]{2}\d{2,}-\d+$/i.test(p)) return false; // loan-number style codes, e.g. AB2608-2517
    if (/^\d+\s+.+(ave|avenue|st|street|blvd|road|rd|drive|dr|way|ln|lane)\b/i.test(p)) return false;
    return true;
  });
  // Classic "Borrower | Lock Expiration | Owner"
  if (parts.length >= 2) {
    var typeIdx = -1;
    for (var i = 0; i < parts.length; i++) {
      if (/^(lock expiration|closing date|pre-?approval|loan notes|trid|title)$/i.test(parts[i])) { typeIdx = i; break; }
    }
    if (typeIdx >= 0) {
      var type = parts[typeIdx];
      var who = parts.filter(function (_, j) { return j !== typeIdx; }).join(' · ');
      who = who.replace(/\b[A-Z]{2}\d{2,}-\d+\b/g, '').replace(/\s+/g, ' ').trim();
      if (who) return liveTitleCaseWords(type) + ': ' + who;
      return liveTitleCaseWords(type);
    }
  }
  // Appointment codes like "B: Fixtureton" + agent — keep meaningful bits
  var out = parts.join(' · ').replace(/\s*\|\s*/g, ' · ').trim();
  if (!out) out = s;
  if (out.length > 90) out = out.slice(0, 87) + '…';
  return out;
}

function liveCleanLocation(loc, online) {
  if (online) return 'Teams';
  var s = String(loc || '').trim();
  if (!s) return '';
  if (/^(teams|zoom)\b/i.test(s) || /meet\.google|webex|microsoft teams/i.test(s)) return 'Teams';
  if (/^office or phone$/i.test(s)) return 'Office or Phone';
  if (/^united states$/i.test(s)) return '';

  var venue = '';
  var city = '';
  var work = s;

  // "Venue Name (street, City, ST ZIP)"
  var paren = work.match(/^([^(]+)\((.+)\)\s*$/);
  if (paren) {
    venue = paren[1].replace(/,\s*$/, '').trim();
    work = paren[2];
  }

  function extractCity(text) {
    if (!text) return '';
    var m = text.match(/\b([A-Z][a-zA-Z .]+?),\s*[A-Z]{2}\b(?:\s*\d{5})?/);
    if (m) return m[1].replace(/^.*\b(\d+\s+)?/, function () { return m[1]; }).trim();
    // "Blvd. #300 Springfield, MN" without relying on comma before city only
    m = text.match(/\s([A-Z][a-z]+(?:\s[A-Z][a-z]+)?),\s*[A-Z]{2}\b/);
    if (m) return m[1];
    return '';
  }

  if (work.indexOf('|') >= 0) {
    var segs = work.split('|').map(function (p) { return p.trim(); }).filter(Boolean);
    for (var i = 0; i < segs.length; i++) {
      var seg = segs[i];
      if (/^({{LO_FIRST}}|{{LOA_FIRST}}|{{PROC_FIRST}})\b/i.test(seg) && seg.split(/\s+/).length <= 2) continue;
      if (/title (co|company|agency)|escrow|{{COMPANY_RE}}|closing calendar/i.test(seg) && !/^\d/.test(seg)) {
        if (!venue) venue = seg.split(',')[0].trim();
        var c1 = extractCity(seg);
        if (c1) city = c1;
        continue;
      }
      if (/^\d+\s/.test(seg) || /\b(ave|avenue|st|street|blvd|road|rd|drive|dr|way|ln|lane|suite|#\d)/i.test(seg)) {
        var c2 = extractCity(seg);
        if (c2) city = c2;
      } else if (!venue) {
        venue = seg.split(',')[0].trim();
        var c3 = extractCity(seg);
        if (c3) city = c3;
      }
    }
  } else {
    if (!city) city = extractCity(work);
    if (!venue) {
      // "Example Title Co 100 Main St..." or "Example Title Co, 100 Main St..."
      var vm = work.match(/^([A-Za-z][A-Za-z0-9 &.'\/-]*?[A-Za-z])(?=\s+\d|\s*,|\s*\(|$)/);
      if (vm) {
        var cand = vm[1].trim();
        if (!/^(suite|ste|phone|us)$/i.test(cand) && cand.length > 2) venue = cand;
      }
    }
    // "; Closing Calendar" trailing notes — ignore for venue
    if (venue) venue = venue.split(';')[0].trim();
  }

  if (city) city = city.split(';')[0].trim();
  if (venue && /closing calendar/i.test(venue)) venue = '';

  if (venue && city && venue.toLowerCase().indexOf(city.toLowerCase()) < 0) return venue + ', ' + city;
  if (venue) return venue;
  if (city) return city;
  if (s.length > 48) return s.slice(0, 45) + '…';
  return s.split(';')[0].trim();
}

function liveCleanEmailSubject(s) {
  return String(s || '').replace(/^(RE|FW|Fwd):\s*/i, '').trim() || '—';
}

function liveTodayDayKey(d) {
  try {
    var parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
    var get = function (t) { for (var i = 0; i < parts.length; i++) if (parts[i].type === t) return parts[i].value; return ''; };
    return get('year') + '-' + get('month') + '-' + get('day');
  } catch (e) {
    return d.toISOString().slice(0, 10);
  }
}

function liveTodayDayLabel(dayKey) {
  // dayKey YYYY-MM-DD → weekday MM-DD-YYYY in CT
  try {
    var d = new Date(dayKey + 'T12:00:00Z');
    var parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', weekday: 'long', month: '2-digit', day: '2-digit', year: 'numeric' }).formatToParts(d);
    var get = function (t) { for (var i = 0; i < parts.length; i++) if (parts[i].type === t) return parts[i].value; return ''; };
    return get('weekday') + ', ' + get('month') + '-' + get('day') + '-' + get('year');
  } catch (e) {
    return dayKey;
  }
}

function liveIsWorkEvent(e, isAllDay) {
  var s = String(e.subject || '').toLowerCase();
  // All-day / travel / OOO events always show (never counted as hidden personal)
  if (isAllDay || Number(e.is_all_day) === 1 || /^oof$/i.test(e.show_as || '')) return true;
  // Personal / family — hide by default even if a contact matched
  if (/\b(volleyball|softball|baseball|soccer|basketball|football|hockey|dance|therapy|dentist|doctor|school|birthday|homecoming|game@|practice|recital|camp)\b/.test(s)) return false;
  if (e.match_type === 'loan' || e.match_type === 'partner') return true;
  if (Number(e.is_online_meeting)) return true;
  if (/lock expiration|closing date|pre-?approval|pipeline|trid|appraisal|disclosure|funding|loan |team meeting|mortgage|application|closing disclosure|rate talk|underwriting|submit|inspection/.test(s)) return true;
  if (/teams|{{COMPANY_RE}}|zoom/i.test(e.location || '')) return true;
  // Client match alone is not enough (family/friends can false-match)
  if (e.match_type === 'client' && /closing|lock|loan|funding|disclosure|appraisal|pipeline/.test(s)) return true;
  return false;
}

function liveTodayProcessEvents(events) {
  // Dedupe by cleaned title + start day+time; merge owners
  var map = {};
  events.forEach(function (raw) {
    var title = liveCleanEventTitle(raw.subject);
    var start = raw.start_at || '';
    var key = title.toLowerCase() + '|' + start.slice(0, 16);
    var day = '';
    var isAllDay = Number(raw.is_all_day) === 1;
    if (!isAllDay && raw.start_at && raw.end_at) {
      var ms = Date.parse(raw.end_at) - Date.parse(raw.start_at);
      if (ms >= 20 * 3600000) isAllDay = true;
      // midnight UTC all-day style
      if (/T00:00:00/.test(raw.start_at) && ms >= 86400000 - 60000) isAllDay = true;
    }
    if (isAllDay && /T00:00:00/.test(start)) {
      // All-day events are date-only: never convert through a timezone
      day = start.slice(0, 10);
    } else {
      try {
        day = liveTodayDayKey(new Date(start));
      } catch (e) { day = (start || '').slice(0, 10); }
    }
    var work = liveIsWorkEvent(raw, isAllDay);
    if (isAllDay) key = title.toLowerCase() + '|AD|' + start.slice(0, 10) + '|' + String(raw.end_at || '').slice(0, 10);
    if (!map[key]) {
      map[key] = {
        subject: title,
        start_at: raw.start_at,
        end_at: raw.end_at,
        location: liveCleanLocation(raw.location, Number(raw.is_online_meeting)),
        is_online_meeting: Number(raw.is_online_meeting) ? 1 : 0,
        match_type: raw.match_type,
        match_name: raw.match_name,
        match_id: raw.match_id,
        owners: [],
        _day: day,
        _allDay: isAllDay,
        _work: work,
      };
    }
    var row = map[key];
    if (raw.mailbox && row.owners.indexOf(raw.mailbox) < 0) row.owners.push(raw.mailbox);
    if (work) row._work = true;
    if (raw.match_type && !row.match_type) {
      row.match_type = raw.match_type;
      row.match_name = raw.match_name;
      row.match_id = raw.match_id;
    }
    if (Number(raw.is_online_meeting)) {
      row.is_online_meeting = 1;
      if (!row.location) row.location = 'Teams';
    }
  });
  return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
    return (a.start_at || '').localeCompare(b.start_at || '');
  });
}

function liveFmtTimeCT(iso) {
  if (!iso) return '';
  try {
    var d = new Date(iso);
    var parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(d);
    var get = function (t) { for (var i = 0; i < parts.length; i++) if (parts[i].type === t) return parts[i].value; return ''; };
    return get('hour') + ':' + get('minute') + ' ' + get('dayPeriod');
  } catch (e) { return ''; }
}

function liveTodayDayBlock(label, evs, dayKey) {
  var h = '<div class="td-day" data-day="' + esc(dayKey || '') + '"><div class="td-day-h">' + esc(label) + '<span>' + evs.length + '</span></div>';
  if (!evs.length) {
    h += '<div class="td-empty">No Meetings</div></div>';
    return h;
  }
  var allDay = evs.filter(function (e) { return e._allDay; });
  var timed = evs.filter(function (e) { return !e._allDay; });
  if (allDay.length) {
    h += '<div class="td-allday">' + allDay.map(function (e) {
      return '<div class="td-allday-item"><div class="td-allday-top"><span class="td-allday-tag">All Day</span><span class="td-title">' + esc(e.subject) + '</span></div>' +
        '<div class="td-tags">' + liveTodayOwnerPills(e) + liveTodayMatchChip(e) + '</div></div>';
    }).join('') + '</div>';
  }
  timed.forEach(function (e) {
    h += '<div class="td-row">' +
      '<div class="td-time">' + esc(liveFmtTimeCT(e.start_at)) + '</div>' +
      '<div class="td-main"><div class="td-title">' + esc(e.subject) + '</div>' +
      (e.location ? '<div class="td-sub">' + esc(e.location) + '</div>' : '') +
      '<div class="td-tags">' + liveTodayOwnerPills(e) + liveTodayMatchChip(e) + '</div>' +
      '</div>' +
      '</div>';
  });
  h += '</div>';
  return h;
}

function liveTodayOwnerPills(e) {
  return (e.owners || []).map(function (m) {
    return '<span class="pill">' + esc(liveMailboxLabel(m)) + '</span>';
  }).join('');
}

function liveTodayMatchChip(e) {
  if (!e.match_name) return '';
  var label = e.match_type === 'loan' ? 'Loan' : (e.match_type === 'client' ? 'Client' : (e.match_type === 'partner' ? 'Partner' : 'Match'));
  return '<span class="pill td-match">' + esc(label) + ': ' + esc(e.match_name) + '</span>';
}


function liveTodoOwnerLabel(o) {
  if (o === 'assistant') return '{{LOA_FIRST}}';
  if (o === 'officer') return '{{LO_FIRST}}';
  if (o === 'processor') return '{{PROC_FIRST}}';
  if (o === 'team') return 'Team';
  return o || 'Team';
}

function liveTodoOwnerPill(o) {
  var cls = o === 'assistant' ? 'm' : (o === 'officer' ? 'j' : (o === 'processor' ? 'k' : 'b'));
  return '<span class="who ' + cls + '">' + esc(liveTodoOwnerLabel(o)) + '</span>';
}

function liveTodoDueLabel(due) {
  if (!due) return '';
  try {
    var today = liveTodayDayKey(new Date());
    var dueKey = String(due).slice(0, 10);
    // due is YYYY-MM-DD
    var parts = dueKey.split('-');
    var label = parts[1] + '-' + parts[2] + '-' + parts[0];
    if (dueKey < today) return 'Overdue · ' + label;
    if (dueKey === today) return 'Due Today';
    return 'Due ' + label;
  } catch (e) {
    return 'Due ' + due;
  }
}

function liveTodoIsOverdue(due, done) {
  if (done || !due) return false;
  try {
    return String(due).slice(0, 10) < liveTodayDayKey(new Date());
  } catch (e) { return false; }
}

/** Today + 7 days (America/Chicago calendar), YYYY-MM-DD. */
function liveTodoWeekEndKey() {
  var t = liveTodayDayKey(new Date()).split('-').map(Number);
  return new Date(Date.UTC(t[0], t[1] - 1, t[2] + 7)).toISOString().slice(0, 10);
}
/** Open to-do shows in the main list when overdue or due through today+7 (CT); undated = later. */
function liveTodoInWeek(due) {
  if (!due) return false;
  return String(due).slice(0, 10) <= liveTodoWeekEndKey();
}

var SMA_CAT_LABEL = { referral_momentum: 'Referral Momentum', going_cold: 'Going Cold', refi_checkin: 'Refi Check-In', deferred_ask: 'Asked To Reconnect', praise: 'Kind Words', life_event: 'Life Event', unanswered: 'Unanswered', remind_later: 'Reminder', rate_refi: 'Rate Refi', calendar_closing: 'Closing Date' };
var RL_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M5 3 2 6M19 3l3 3"/></svg>';
function liveSmaRoleClass(role) { return role === 'Partner' ? 'partner' : role === 'Past Client' ? 'past' : 'client'; }
function liveSmaPerson(a) {
  var p = a.person || {};
  return { name: p.name || a.loan_name || a.client_name || '', role: p.role || (a.loan_id ? 'Client' : ''), email: p.email || '', loan_id: p.loan_id || a.loan_id || null, partner: p.partner_name || (p.role === 'Partner' ? p.name : '') };
}
function liveSmaHighlight(snip, trig) {
  var s = String(snip || '');
  var t = String(trig || '').trim();
  if (!t) return esc(s);
  var i = s.toLowerCase().indexOf(t.toLowerCase());
  if (i < 0) return esc(s);
  return esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + t.length)) + '</mark>' + esc(s.slice(i + t.length));
}
function liveSmaMailbox(m) { return m === 'officer' ? '{{LO_FIRST}}’s Inbox' : m === 'processor' ? '{{PROC_FIRST}}’s Inbox' : '{{LOA_FIRST}}’s Inbox'; }
function liveSmaSourceHtml(a) {
  var src = a.source, d = a.data || {};
  if (a.alert_category === 'remind_later') {
    return '<div class="sma-src rl-src"><div class="sma-meta">Your Reminder' + (d.set_on ? ' · Set ' + esc(liveFormatDate(d.set_on)) : '') + (d.set_by ? ' By ' + esc(liveLuActor(d.set_by)) : '') + '</div>' +
      '<div class="sma-snip">“' + esc(d.note || a.alert_draft_notes || '') + '”</div></div>';
  }
  if (src && (src.subject || src.snippet)) {
    var who = src.direction === 'out'
      ? 'To ' + esc((src.to && src.to[0]) || '—')
      : 'From ' + esc(src.from_name ? src.from_name + ' <' + src.from_email + '>' : (src.from_email || '—'));
    var link = src.weblink ? ' · <a href="' + esc(src.weblink) + '" target="_blank" rel="noopener">Open In Outlook</a>' : ' · <span title="No Outlook link stored; search Outlook for the subject">Search Outlook For The Subject</span>';
    var subj = src.trigger_in === 'subject' ? liveSmaHighlight(src.subject || '', src.trigger) : esc(src.subject || '(No Subject)');
    var loansHtml = (d.loans && d.loans.length) ? '<div class="sma-meta" style="margin-top:6px">Their Recent Loans</div><ul class="sma-data">' +
      d.loans.map(function (L) { var nm = esc(L.name || 'Loan'); return '<li>' + (L.loan_id ? '<button type="button" class="ld-link" data-act="live-open" data-id="' + Number(L.loan_id) + '">' + nm + '</button>' : nm) + ' · ' + esc(L.label || '') + ' ' + esc(liveFormatDate(L.date || '')) + '</li>'; }).join('') + '</ul>' : '';
    return '<div class="sma-src"><div class="sma-meta">' + who + ' · ' + esc(liveSmaMailbox(src.mailbox)) + ' · ' + esc(liveFormatDate(src.date || '')) + link + '</div>' +
      '<div class="sma-subj">' + subj + '</div>' +
      (src.snippet ? '<div class="sma-snip">“' + (src.trigger_in === 'subject' ? esc(src.snippet) : liveSmaHighlight(src.snippet, src.trigger)) + '”</div>' : '') + loansHtml + '</div>';
  }
  if (d.loans && d.loans.length) {
    return '<div class="sma-src"><div class="sma-meta">' + (a.alert_category === 'referral_momentum' && d.count_14d ? esc(d.count_14d + ' Closing' + (d.count_14d === 1 ? '' : 's') + ' In The Last 14 Days') : 'Loans Involved') +
      (d.last_prior_close ? ' · Previous Closing ' + esc(liveFormatDate(d.last_prior_close)) : '') + '</div><ul class="sma-data">' +
      d.loans.map(function (L) {
        var nm = esc(L.name || 'Loan');
        return '<li>' + (L.loan_id ? '<button type="button" class="ld-link" data-act="live-open" data-id="' + Number(L.loan_id) + '">' + nm + '</button>' : nm) + ' · ' + esc(L.label || '') + ' ' + esc(liveFormatDate(L.date || '')) + '</li>';
      }).join('') + '</ul></div>';
  }
  if (d.kind === 'rate_refi') return liveRateRefiHtml(d);
  if (d.rate) {
    return '<div class="sma-src"><div class="sma-meta">From Funding Voucher</div><div class="sma-snip">Rate <b>' + esc(Number(d.rate).toFixed(3).replace(/0$/, '')) + '%</b>' +
      (d.close_date ? ' · Closed ' + esc(liveFormatDate(d.close_date)) : '') + (d.purpose ? ' · ' + esc(d.purpose) : '') + '</div></div>';
  }
  return '';
}

function liveRrPct(r) { return r == null ? '—' : Number(r).toFixed(3) + '%'; }
function liveRrMoney(n) { return '$' + Math.round(Number(n) || 0).toLocaleString('en-US'); }
/** rate_refi alert body: current vs new rate, price or points, $/mo, breakeven, and the pricing assumptions. */
function liveRateRefiHtml(d) {
  var pts = Number(d.points) || 0;
  var chips = '<div class="rr-grid">' +
    '<div><span>Current Rate</span><b>' + esc(liveRrPct(d.old_rate)) + '</b></div>' +
    '<div><span>New Rate</span><b class="rr-new">' + esc(liveRrPct(d.new_rate)) + '</b></div>' +
    '<div><span>' + (pts > 0 ? 'Points' : 'Price') + '</span><b>' + (pts > 0 ? esc(pts.toFixed(3)) + ' <small>(' + esc(liveRrMoney(d.points_cost)) + ')</small>' : esc(Number(d.price).toFixed(3))) + '</b></div>' +
    '<div><span>Savings</span><b class="rr-save">' + esc(liveRrMoney(d.savings)) + '/Mo</b></div>' +
    '<div><span>Breakeven</span><b>' + (d.breakeven_months != null ? esc(Math.ceil(d.breakeven_months)) + ' Mo' : '—') + '</b></div></div>';
  var meta = esc(d.product || 'Loan') + (d.close_date ? ' · Closed ' + esc(liveFormatDate(d.close_date)) : '') +
    (d.loan_officer ? ' · ' + esc(String(d.loan_officer).split(' ')[0]) + '’s Client' : '') +
    ' · ' + (d.rule === 'points' ? 'Points Rule (Breakeven ≤ 24 Mo)' : 'No Points (Price ≥ ' + (d.min_price != null ? Number(d.min_price).toFixed(2) : '100.00') + ')');
  var assume = 'Pricing assumes FICO ' + esc(d.fico) + (d.fico_assumed ? ' (assumed, none on voucher)' : ' (from voucher)') + ', LTV ' + esc(d.ltv) + '% (no value on file), balance ~' + esc(liveRrMoney(d.balance)) +
    ', ' + esc(liveRrMoney(d.closing_cost)) + ' closing costs, same payoff date. Lender A ' + esc(liveFormatDate(d.sheet_date || '')) + (d.sheet_label ? ' (latest sheet)' : '') +
    (d.lender_b_rate != null ? ' · Lender B par ' + esc(liveRrPct(d.lender_b_rate)) : '') + '.';
  return '<div class="sma-src rr-src"><div class="sma-meta">' + meta + '</div>' + chips + '<div class="rr-assume">' + assume + '</div></div>';
}
/** Today's Rates card: latest Lender A + Lender B rate-sheet pars (an external job POSTs them to /api/sync/rates; see README). */
var RR_PRODUCTS = [['30yr', '30 Yr Conv'], ['15yr', '15 Yr Conv'], ['fha30', '30 Yr FHA'], ['va30', '30 Yr VA']];
function liveRatesCardHtml() {
  var list = LIVE_TODOS.rates || [];
  var H = list.find(function (x) { return x.lender === 'lender_a'; }), N = list.find(function (x) { return x.lender === 'lender_b'; });
  var h = '<section class="panel td-panel rr-card" id="td-rates"><div class="panel-h"><h2>Today’s Rates</h2><span>' +
    (H ? 'Sheet ' + esc(liveFormatDate(H.sheet_date)) + (H.sheet_date !== liveTodayCT() ? ' (Latest)' : '') : 'No Sheet Yet') + '</span></div>';
  if (!H) return h + '<div class="empty">The 10:15 AM Rate Check Adds Today’s Sheet.</div></section>';
  var f = function (p, k) { return p && p[k] != null ? Number(p[k]).toFixed(3) : '—'; };
  h += '<table class="rr-table"><thead><tr><th>Product</th><th title="Lender A, lowest rate at the configured minimum price, before LLPAs">Lender A Min Price</th><th title="Lender A par (100)">Lender A Par</th><th title="Lender B par (100), cross-check">Lender B Par</th></tr></thead><tbody>';
  RR_PRODUCTS.forEach(function (p) {
    var hp = (H.par || {})[p[0]], np = N ? (N.par || {})[p[0]] : null;
    h += '<tr><td>' + p[1] + '</td><td><b>' + f(hp, 'pmin') + '</b></td><td>' + f(hp, 'p100') + '</td><td>' + f(np, 'p100') + '</td></tr>';
  });
  h += '</tbody></table><div class="rr-foot">30-Day Lock · Before LLPAs · Jumbo Not On Either Sheet · <a href="https://www.mortgagenewsdaily.com/mortgage-rates" target="_blank" rel="noopener">MND Daily Index</a></div></section>';
  return h;
}
function liveSmartAlertsHtml() {
  var list = LIVE_TODOS.smart_alerts || [];
  var h = '<section class="panel td-panel sa-panel" id="td-smart-alerts"><div class="panel-h sa-h"><h2>Smart Alerts</h2><span>' +
    (list.length ? (list.length + ' Open') : 'None Right Now') + '</span></div>';
  if (!list.length) {
    h += '<div class="empty">No Smart Alerts Yet. The Morning Sync Adds Ones Worth Acting On.</div></section>';
    return h;
  }
  var today = liveTodayCT();
  h += '<div class="sma-list">';
  list.forEach(function (a) {
    var P = liveSmaPerson(a);
    var cat = SMA_CAT_LABEL[a.alert_category] || liveTitleCaseWords(String(a.alert_category || 'alert').replace(/_/g, ' '));
    var dueK = a.due_date ? String(a.due_date).slice(0, 10) : '';
    var whoAttr = P.role === 'Partner' && P.partner ? ' data-act="live-partner-open" data-id="' + esc(P.partner) + '"' : (P.loan_id ? ' data-act="live-open" data-id="' + Number(P.loan_id) + '"' : '');
    var whoTitle = P.role === 'Partner' ? 'Open Partner' : (P.loan_id ? 'Open Loan' : '');
    h += '<div class="sma-row" data-sa-id="' + a.id + '">' +
      '<div class="sma-main"><div class="sma-top">' +
      (P.name ? '<button type="button" class="sma-who ' + (whoAttr ? 'link' : 'nolink') + '"' + whoAttr + (whoTitle ? ' title="' + whoTitle + '"' : '') + '>' + esc(P.name) + '</button>' : '') +
      (P.role ? '<span class="sma-role ' + liveSmaRoleClass(P.role) + '">' + esc(P.role) + '</span>' : '') +
      (P.email ? '<span class="sma-email">' + esc(P.email) + '</span>' : '') +
      '<span class="pill sma-cat">' + esc(cat) + '</span>' +
      (dueK ? '<span class="sma-due' + (today && dueK < today ? ' over' : '') + '">Due ' + esc(liveFormatDate(dueK)) + '</span>' : '') +
      '</div><div class="sma-text">' + esc(a.alert_category === 'remind_later' ? 'Time for the check-in you planned.' : (a.text || '')) + '</div>' + liveSmaSourceHtml(a) +
      '</div><div class="sma-acts">' +
      '<button type="button" class="btn solid sa-write" data-sa-write="' + a.id + '">Write Email</button>' +
      '<button type="button" class="btn quiet sa-dismiss" data-sa-dismiss="' + a.id + '">Dismiss</button>' +
      '</div></div>';
  });
  h += '</div></section>';
  return h;
}
function liveSmaPrefill(a) {
  var P = liveSmaPerson(a), src = a.source, d = a.data || {};
  var lines = [];
  lines.push('Writing to: ' + (P.name || 'them') + (P.role ? ' (' + P.role + ')' : '') + (P.email ? ' <' + P.email + '>' : ''));
  if (src && src.subject) {
    lines.push('Their email (' + liveFormatDate(src.date || '') + '): "' + src.subject + '"' + (src.snippet ? ': ' + String(src.snippet).replace(/^…|…$/g, '').slice(0, 220) : ''));
  } else if (d.loans && d.loans.length) {
    lines.push('Recent loans: ' + d.loans.map(function (L) { return (L.name || 'Loan') + ' (' + (L.label || '') + ' ' + liveFormatDate(L.date || '') + ')'; }).join(', '));
  } else if (d.kind === 'rate_refi') {
    lines.push('Their loan: ' + (d.product || 'loan') + (d.close_date ? ', closed ' + liveFormatDate(d.close_date) : '') + (/{{LO_FIRST}}/i.test(String(d.loan_officer || '')) ? ' ({{LO_FIRST}}’s client)' : ''));
  } else if (d.rate) {
    lines.push('Their loan: ' + Number(d.rate).toFixed(2) + '% rate' + (d.close_date ? ', closed ' + liveFormatDate(d.close_date) : ''));
  }
  lines.push('Goal: ' + (a.alert_draft_notes || a.text || ''));
  return lines.join('\n');
}
function liveWireSmartAlerts() {
  var box = document.getElementById('td-smart-alerts');
  if (!box) return;
  box.querySelectorAll('[data-sa-dismiss]').forEach(function (b) {
    b.onclick = function () {
      b.disabled = true;
      api('/api/todos/' + b.getAttribute('data-sa-dismiss') + '/dismiss', { method: 'POST' }).then(function () {
        return liveLoadTodos();
      }).then(function () { toast('Alert Dismissed'); if (S.tab === 'today') render(); })
        .catch(function (e) { b.disabled = false; toast(e.message || 'Dismiss Failed'); });
    };
  });
  box.querySelectorAll('[data-sa-write]').forEach(function (b) {
    b.onclick = function () {
      var id = Number(b.getAttribute('data-sa-write'));
      var a = (LIVE_TODOS.smart_alerts || []).find(function (x) { return Number(x.id) === id; });
      if (!a) return;
      if (a.alert_category === 'remind_later') { liveWriteReminderEmail(a); return; }
      var P = liveSmaPerson(a);
      var isPartner = P.role === 'Partner';
      var first = liveBorrowerFirstNames(P.name).split(/\s*&\s*/)[0] || P.name || '';
      var notes = liveSmaPrefill(a);
      liveOpenWriteEmail({
        kind: isPartner ? 'partner' : (P.loan_id ? 'loan' : 'client'),
        loanId: P.loan_id || null,
        partnerName: isPartner ? (P.partner || P.name) : undefined,
        title: 'Write Email',
        subtitle: (P.name || 'Smart Alert') + (P.role ? ' · ' + P.role : '') + ' · ' + (SMA_CAT_LABEL[a.alert_category] || 'Smart Alert'),
        email: P.email || '',
        editableTo: true,
        first: first,
        hasNotes: false,
        context: isPartner ? { company: (a.person && a.person.company) || '' } : { stage: 'Follow-Up' },
        purpose: a.alert_category === 'rate_refi' ? 'refi_rate' : undefined,
      });
      var tries = 0;
      (function fill() {
        var ta = document.getElementById('weNotes');
        if (!ta) { if (++tries < 40) setTimeout(fill, 100); return; }
        if (!ta.value) ta.value = notes;
        ta.focus();
        var subj = document.getElementById('weSubject');
        if (subj && a.alert_category === 'rate_refi' && !subj.value) subj.value = 'Quick Rate Check-In';
        if (subj && a.source && a.source.subject && !subj.value) subj.value = /^re:/i.test(a.source.subject) ? a.source.subject : 'Re: ' + a.source.subject;
      })();
    };
  });
}


function liveRealtorUpdatesHtml() {
  var list = LIVE_TODOS.realtor_updates || [];
  var h = '<section class="panel td-panel ru-panel" id="td-realtor-updates"><div class="panel-h"><h2>Friday Realtor Updates</h2><span>' +
    (list.length ? (list.length + (list.length === 1 ? ' Draft' : ' Drafts')) : 'None Right Now') + '</span></div>';
  if (!list.length) {
    h += '<div class="empty">No Friday realtor drafts yet. The 10:30 AM Friday run adds them here. Nothing is sent.</div></section>';
    return h;
  }
  h += '<div class="ru-list">';
  list.forEach(function (d) {
    var n = d.loan_count || (d.loan_ids && d.loan_ids.length) || 0;
    var confirm = Number(d.needs_confirm) ? '<span class="pill ru-confirm">Realtor from referral partner, please confirm</span>' : '';
    var notePill = (d.personal_note ? '<span class="pill ru-noted">Has a personal note</span>' : '') +
      (Number(d.use_personalized) && d.personalized_body ? '<span class="pill ru-ai">Personalized</span>' : '');
    var files = n === 1 ? '1 file' : (n + ' files');
    h += '<div class="task ru-task" data-ru-id="' + d.id + '">' +
      '<button type="button" class="chk" data-act="ru-dismiss" data-id="' + d.id + '" aria-label="Dismiss draft"><i></i></button>' +
      '<div class="task-b">' +
      '<span class="task-t"><strong>Friday realtor update: ' + esc(d.realtor_name || d.realtor_email || 'Realtor') + '</strong>' +
      '<span class="td-todo-right"><span class="pill">' + esc(files) + '</span>' + confirm + notePill + '</span></span>' +
      '<span class="task-s">' + esc(d.subject || 'Friday Update') + (d.realtor_company ? ' · ' + esc(d.realtor_company) : '') + '</span>' +
      '<div class="acts ru-acts">' +
      '<button type="button" class="btn solid" data-act="ru-copy" data-id="' + d.id + '">Copy Email</button>' +
      '<a class="btn" data-act="ru-outlook" data-id="' + d.id + '" href="mailto:">Open In Outlook</a>' +
      '<button type="button" class="btn quiet" data-act="ru-review" data-id="' + d.id + '">Review</button>' +
      '</div></div></div>';
  });
  h += '</div><p class="sub ru-note">Drafts are from {{LOA_FIRST}}, mention that she is working with {{LO_FIRST}}, and close with “Thank you!” Nothing is auto-sent. Review before you press Send, and switch From to {{LOA_EMAIL}} in Outlook if needed.</p></section>';
  return h;
}

function liveMissingBuyerAgentsHtml() {
  var list = LIVE_TODOS.missing_buyer_agents || [];
  var h = '<section class="panel td-panel ru-missing-panel" id="td-missing-agents"><div class="panel-h"><h2>Missing Buyer’s Agent</h2><span>' +
    (list.length ? (list.length === 1 ? '1 Loan' : (list.length + ' Loans')) : 'All Set') + '</span></div>';
  if (!list.length) {
    h += '<div class="empty">Every in-scope file has a buyer’s agent email or is marked No Realtor (N/A).</div></section>';
    return h;
  }
  h += '<p class="sub ru-note">These in-process, loan setup, construction, and pre-approval files have no buyer’s agent email yet. Open the loan and fill the drawer fields (or Use Referral Partner when it is the realtor). If a file has no realtor, click No Realtor (N/A) to drop it from this list and from Friday updates. You can undo here or uncheck the option in the loan drawer.</p>';
  h += '<ul class="ru-missing">';
  list.forEach(function (l) {
    h += '<li class="ru-missing-row" data-loan-id="' + Number(l.id) + '">' +
      '<span class="ru-missing-main"><button type="button" class="linkish ru-loan" data-act="live-open" data-id="' + Number(l.id) + '">' +
      esc(l.borrower_name || ('Loan #' + l.id)) + '</button>' +
      '<span class="sub"> · ' + esc(l.stage_label || liveTitleCaseStage(l.stage)) + '</span></span>' +
      '<button type="button" class="btn quiet ru-na-btn" data-act="ru-na" data-id="' + Number(l.id) + '">No Realtor (N/A)</button></li>';
  });
  h += '</ul></section>';
  return h;
}

function liveRealtorDraft(id) {
  return (LIVE_TODOS.realtor_updates || []).find(function (x) { return Number(x.id) === Number(id); });
}

function liveRealtorMailto(d) {
  var s = liveSender('assistant') || liveSendAsCurrent();
  var e = liveEmailWithSig(d.body || '', s, liveIncSig());
  return crmMailtoHref(d.realtor_email ? [d.realtor_email] : [], [], d.subject || 'Friday Update', e.text);
}

function liveCopyRealtorDraft(d) {
  var s = liveSender('assistant') || liveSendAsCurrent();
  var e = liveEmailWithSig(d.body || '', s, liveIncSig());
  return liveCopyRich(e.html, e.text).then(function (k) {
    toast(k === 'rich' ? 'Email Copied (Formatted)' : 'Email Copied');
  });
}

function liveOpenRealtorDraft(d) {
  var existing = document.getElementById('ruModal');
  if (existing) existing.remove();
  var s = liveSender('assistant') || liveSendAsCurrent();
  var original = d.body || '';
  var usingAi = !!(Number(d.use_personalized) && d.personalized_body);
  var current = usingAi ? d.personalized_body : original;
  var modal = document.createElement('div');
  modal.id = 'ruModal';
  modal.className = 'modal-back we-back';
  modal.innerHTML = '<div class="modal we-modal ru-modal" role="dialog" aria-labelledby="ruTitle">' +
    '<div class="we-head"><h2 id="ruTitle">Friday Realtor Update</h2>' +
    '<button type="button" class="btn quiet" id="ruClose">Close</button></div>' +
    (Number(d.needs_confirm) ? '<p class="fp-warn">Realtor from referral partner, please confirm</p>' : '') +
    '<p class="sub">From {{LOA_FIRST}} · Mentions she is working with {{LO_FIRST}} · Closing “Thank you!” · Nothing is sent from the dashboard.</p>' +
    '<label class="fld"><span>To</span><input type="text" id="ruTo" value="' + esc(d.realtor_email || '') + '"/></label>' +
    '<label class="fld"><span>Subject</span><input type="text" id="ruSubject" value="' + esc(d.subject || '') + '"/></label>' +
    '<label class="fld"><span>Body <span class="sub" id="ruVer">' + (usingAi ? 'Personalized (AI)' : 'Generated draft') + '</span></span>' +
    '<textarea id="ruBody" rows="14">' + esc(current) + '</textarea></label>' +
    '<div class="ru-note-box">' +
    '<label class="fld"><span>Personal Note</span>' +
    '<textarea id="ruNote" rows="3" maxlength="2000" placeholder="A personal detail to weave in, e.g. you toured homes with them last week, or they asked about a closing-week plan.">' + esc(d.personal_note || '') + '</textarea></label>' +
    '<div class="acts ru-note-acts">' +
    '<button type="button" class="btn quiet" id="ruSaveNote">Save Note</button>' +
    '<button type="button" class="btn solid" id="ruPersonalize">Personalize</button>' +
    '</div>' +
    '<p class="sub ru-ai-status" id="ruAiStatus" hidden></p>' +
    '<div id="ruAiBox" class="ru-ai-box"' + (usingAi ? '' : ' hidden') + '>' +
    '<label class="fld"><span>Personalized Version (editable)</span>' +
    '<textarea id="ruAiBody" rows="10">' + esc(d.personalized_body || '') + '</textarea></label>' +
    '<div class="acts">' +
    '<button type="button" class="btn solid" id="ruUseAi">Use This Version</button>' +
    '<button type="button" class="btn quiet" id="ruRevert">Revert To Original</button>' +
    '</div></div></div>' +
    liveSigBoxHtml('ru') +
    '<div class="acts tx-acts ma-acts">' +
    '<button type="button" class="btn solid" id="ruCopy">Copy Email</button>' +
    '<a class="btn" id="ruMailto" href="mailto:">Open In Outlook</a>' +
    '<button type="button" class="btn quiet" id="ruDismiss" data-id="' + d.id + '">Dismiss</button>' +
    '</div></div>';
  document.body.appendChild(modal);
  liveSigFit(modal);
  var inc = document.getElementById('ruIncSig');
  function payload() {
    return { to: (document.getElementById('ruTo').value || '').split(/\s*,\s*/).filter(Boolean), subject: document.getElementById('ruSubject').value, text: document.getElementById('ruBody').value };
  }
  function setVer(label) {
    var ver = document.getElementById('ruVer');
    if (ver) ver.textContent = label;
  }
  function refreshMailto() {
    var g = payload();
    var e = liveEmailWithSig(g.text, s, !inc || inc.checked);
    var href = crmMailtoHref(g.to, [], g.subject, e.text);
    var a = document.getElementById('ruMailto');
    if (a) { a.setAttribute('href', href); a.title = href.length > CRM_URL_MAX ? 'Long Email: If Outlook Cuts It Off, Use Copy Email' : 'Open A New Outlook Email (You Press Send)'; }
  }
  function status(kind, msg) {
    var el = document.getElementById('ruAiStatus');
    if (!el) return;
    el.hidden = !msg;
    el.className = 'sub ru-ai-status' + (kind ? ' ' + kind : '');
    el.textContent = msg || '';
  }
  function showAiBox(on) {
    var box = document.getElementById('ruAiBox');
    if (box) box.hidden = !on;
  }
  refreshMailto();
  ['ruTo', 'ruSubject', 'ruBody'].forEach(function (id) {
    var el = document.getElementById(id); if (el) el.addEventListener('input', refreshMailto);
  });
  if (inc) inc.addEventListener('change', refreshMailto);
  document.getElementById('ruCopy').onclick = function () {
    var g = payload();
    var e = liveEmailWithSig(g.text, s, !inc || inc.checked);
    liveCopyRich(e.html, e.text).then(function (k) { toast(k === 'rich' ? 'Email Copied (Formatted)' : 'Email Copied'); });
  };
  document.getElementById('ruClose').onclick = function () { modal.remove(); };
  modal.addEventListener('click', function (ev) { if (ev.target === modal) modal.remove(); });
  document.getElementById('ruDismiss').onclick = function () {
    api('/api/realtor-updates/' + d.id + '/dismiss', { method: 'POST' }).then(function () {
      return liveLoadTodos();
    }).then(function () { modal.remove(); toast('Draft Dismissed'); if (S.tab === 'today') render(); })
      .catch(function (e) { toast(e.message || 'Dismiss Failed'); });
  };
  function saveNote() {
    var note = document.getElementById('ruNote').value;
    return api('/api/realtor-updates/' + d.id, { method: 'PATCH', body: JSON.stringify({ personal_note: note }) })
      .then(function (r) {
        if (r && r.draft) d.personal_note = r.draft.personal_note || note;
        toast('Note Saved');
        return r;
      });
  }
  document.getElementById('ruSaveNote').onclick = function () {
    var b = document.getElementById('ruSaveNote');
    b.disabled = true;
    saveNote().catch(function (e) { toast(e.message || 'Could not save note'); }).then(function () { b.disabled = false; });
  };
  var noteEl = document.getElementById('ruNote');
  if (noteEl) noteEl.addEventListener('blur', function () {
    if ((noteEl.value || '').trim() === (d.personal_note || '')) return;
    saveNote().catch(function () {});
  });
  document.getElementById('ruPersonalize').onclick = function () {
    var note = (document.getElementById('ruNote').value || '').trim();
    if (!note) { status('err', 'Add a personal note first, then click Personalize.'); toast('Add a personal note first'); return; }
    var pb = document.getElementById('ruPersonalize');
    pb.disabled = true; pb.textContent = 'Personalizing…';
    status('', 'Personalizing in {{LOA_FIRST}}’s voice. This uses Workers AI and takes a few seconds. Nothing is sent.');
    api('/api/realtor-updates/' + d.id + '/personalize', { method: 'POST', body: JSON.stringify({ personal_note: note }) })
      .then(function (res) {
        d.personal_note = note;
        d.personalized_body = res.text;
        document.getElementById('ruAiBody').value = res.text;
        showAiBox(true);
        status('ok', (res.warning ? res.warning + ' ' : '') + 'Review the personalized version, edit if you want, then Use This Version. Revert To Original keeps the generated draft. Nothing is sent.');
        toast('Email Personalized');
      })
      .catch(function (e) {
        status('err', e.message || 'Could not personalize. Your generated draft is unchanged.');
        toast(e.message || 'Personalize Failed');
      })
      .then(function () { pb.disabled = false; pb.textContent = 'Personalize'; });
  };
  document.getElementById('ruUseAi').onclick = function () {
    var text = document.getElementById('ruAiBody').value;
    var b = document.getElementById('ruUseAi');
    b.disabled = true;
    api('/api/realtor-updates/' + d.id, { method: 'PATCH', body: JSON.stringify({ use_personalized: true, personalized_body: text }) })
      .then(function (r) {
        if (r && r.draft) { d.use_personalized = 1; d.personalized_body = r.draft.personalized_body || text; }
        document.getElementById('ruBody').value = text;
        setVer('Personalized (AI)');
        refreshMailto();
        toast('Using Personalized Version');
      })
      .catch(function (e) { toast(e.message || 'Could not save'); })
      .then(function () { b.disabled = false; });
  };
  document.getElementById('ruRevert').onclick = function () {
    var b = document.getElementById('ruRevert');
    b.disabled = true;
    api('/api/realtor-updates/' + d.id, { method: 'PATCH', body: JSON.stringify({ use_personalized: false }) })
      .then(function () {
        d.use_personalized = 0;
        document.getElementById('ruBody').value = original;
        setVer('Generated draft');
        refreshMailto();
        toast('Reverted To Original');
      })
      .catch(function (e) { toast(e.message || 'Could not revert'); })
      .then(function () { b.disabled = false; });
  };
}

function liveWireRealtorUpdates() {
  var box = document.getElementById('td-realtor-updates');
  if (!box) return;
  box.querySelectorAll('[data-act="ru-review"]').forEach(function (b) {
    b.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); var d = liveRealtorDraft(b.getAttribute('data-id')); if (d) liveOpenRealtorDraft(d); };
  });
  box.querySelectorAll('[data-act="ru-copy"]').forEach(function (b) {
    b.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); var d = liveRealtorDraft(b.getAttribute('data-id')); if (d) liveCopyRealtorDraft(d); };
  });
  box.querySelectorAll('[data-act="ru-outlook"]').forEach(function (a) {
    var d = liveRealtorDraft(a.getAttribute('data-id'));
    if (d) { a.setAttribute('href', liveRealtorMailto(d)); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); }
    a.onclick = function (ev) { ev.stopPropagation(); };
  });
  box.querySelectorAll('[data-act="ru-dismiss"]').forEach(function (b) {
    b.onclick = function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      b.disabled = true;
      api('/api/realtor-updates/' + b.getAttribute('data-id') + '/dismiss', { method: 'POST' }).then(function () {
        return liveLoadTodos();
      }).then(function () { toast('Draft Dismissed'); if (S.tab === 'today') render(); })
        .catch(function (e) { b.disabled = false; toast(e.message || 'Dismiss Failed'); });
    };
  });
}


function liveSetNoRealtor(id, on) {
  return api('/api/loans/' + id + '/no-realtor', { method: 'PATCH', body: JSON.stringify({ no_realtor: on ? 1 : 0 }) });
}

function livePaintMissingNaRow(li, flagged) {
  if (!li) return;
  var id = li.getAttribute('data-loan-id');
  var main = li.querySelector('.ru-missing-main');
  var btn = li.querySelector('[data-act="ru-na"], [data-act="ru-na-undo"]');
  if (flagged) {
    li.classList.add('ru-na-done');
    if (btn) { btn.setAttribute('data-act', 'ru-na-undo'); btn.textContent = 'Undo'; btn.disabled = false; }
    if (main && !li.querySelector('.ru-na-mark')) {
      var mark = document.createElement('span');
      mark.className = 'sub ru-na-mark';
      mark.textContent = ' · Marked N/A';
      main.appendChild(mark);
    }
  } else {
    li.classList.remove('ru-na-done');
    var mark = li.querySelector('.ru-na-mark');
    if (mark) mark.remove();
    if (btn) { btn.setAttribute('data-act', 'ru-na'); btn.textContent = 'No Realtor (N/A)'; btn.disabled = false; }
  }
}

function liveWireMissingAgents() {
  var box = document.getElementById('td-missing-agents');
  if (!box) return;
  box.querySelectorAll('[data-act="ru-na"], [data-act="ru-na-undo"]').forEach(function (b) {
    b.onclick = function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      var id = b.getAttribute('data-id');
      var li = b.closest('.ru-missing-row');
      var undo = b.getAttribute('data-act') === 'ru-na-undo';
      b.disabled = true;
      liveSetNoRealtor(id, !undo).then(function () {
        livePaintMissingNaRow(li, !undo);
        toast(undo ? 'No Realtor Undone' : 'Marked No Realtor (N/A)');
      }).catch(function (e) {
        b.disabled = false;
        toast(e.message || 'Could not update');
      });
    };
  });
}

function liveTodosSectionHtml(openItems, doneItems, feed) {
  var T = LIVE_TODAY;
  var sorted = (openItems || []).slice().sort(function (a, b) {
    var ad = a.due_date || '9999-99-99';
    var bd = b.due_date || '9999-99-99';
    if (ad !== bd) return ad < bd ? -1 : 1;
    return (a.id || 0) - (b.id || 0);
  });
  var h = '<section class="panel td-panel" id="td-todos"><div class="panel-h"><h2>To-Dos</h2><span>' +
    liveCountPhrase(sorted.length, 'Open', 'Open') + '</span></div>';

  // Quick add
  h += '<div class="td-todo-add td-todo-add2">' +
    '<input type="text" id="tdTodoText" maxlength="500" placeholder="Add a to-do…" aria-label="New to-do"/>' +
    '<div class="td-todo-add-row">' +
    '<div class="td-client-pick" id="tdClientPick">' + liveTodoClientPickerInner() + '</div>' +
    '<select id="tdTodoOwner" aria-label="Assignee">' +
    '<option value="assistant">{{LOA_FIRST}}</option><option value="officer">{{LO_FIRST}}</option>' +
    '<option value="processor">{{PROC_FIRST}}</option><option value="team" selected>Team</option></select>' +
    '<input type="date" id="tdTodoDue" aria-label="Due date"/>' +
    '<button type="button" class="btn solid" data-act="td-todo-add">Add</button>' +
    '</div></div>';

  // Suggestion chips removed (10-11-2026); Applications Needing Reminders card covers these.

  if (!sorted.length) {
    h += '<div class="empty">No Open To-Dos. Add One Above.</div>';
  } else {
    var weekItems = sorted.filter(function (t) { return liveTodoInWeek(t.due_date); });
    var laterItems = sorted.filter(function (t) { return !liveTodoInWeek(t.due_date); });
    if (weekItems.length) h += weekItems.map(liveTodoRowHtml).join('');
    else h += '<div class="empty">Nothing Due In The Next 7 Days.</div>';
    if (laterItems.length) {
      if (LIVE_TODOS.showMore) {
        h += '<div class="td-group-h">Later &amp; Undated<span>' + laterItems.length + '</span></div>';
        h += laterItems.map(liveTodoRowHtml).join('');
        h += '<div class="td-more"><button type="button" class="btn quiet" data-act="td-todo-show-more">Show Less</button></div>';
      } else {
        h += '<div class="td-more"><button type="button" class="btn quiet" data-act="td-todo-show-more">Show More (' + laterItems.length + ')</button></div>';
      }
    }
  }

  if ((doneItems || []).length) {
    if (!LIVE_TODOS.showCompleted) {
      h += '<div class="td-more"><button type="button" class="btn quiet" data-act="td-todo-show-done">Show Completed (' + doneItems.length + ')</button></div>';
    } else {
      h += '<div class="td-more"><button type="button" class="btn quiet" data-act="td-todo-show-done">Hide Completed</button></div>';
      h += '<div class="td-group-h">Completed<span>' + doneItems.length + '</span></div>';
      h += doneItems.map(liveTodoRowHtml).join('');
    }
  }
  h += '</section>';
  return h;
}

function liveTodoRowHtml(t) {
  var late = liveTodoIsOverdue(t.due_date, t.done);
  var due = liveTodoDueLabel(t.due_date);
  var loanChip = '';
  if (t.loan_id) {
    // span (not button) — nesting a button inside .task-b breaks the DOM
    loanChip = '<span class="pill td-match" role="link" tabindex="0" data-act="live-hint-open" data-id="' + t.loan_id + '">' +
      esc(t.loan_name || ('Loan #' + t.loan_id)) + '</span>';
  } else if (t.client_name) {
    loanChip = '<span class="pill td-match" role="link" tabindex="0" data-act="td-client-open" data-name="' + esc(t.client_name) + '" title="Past Client">' +
      esc(t.client_name) + '</span>';
  }
  var editing = LIVE_TODOS.editingId === t.id;
  if (editing) {
    return '<div class="task' + (late ? ' late' : '') + (t.done ? ' done' : '') + '">' +
      '<button class="chk" data-act="td-todo-toggle" data-id="' + t.id + '" aria-pressed="' + (!!t.done) + '" aria-label="Done"><i></i></button>' +
      '<div class="task-b td-todo-edit">' +
      '<input type="text" id="tdTodoEditText" value="' + esc(t.text) + '" maxlength="500"/>' +
      '<div class="acts" style="margin-top:8px">' +
      '<button type="button" class="btn solid" data-act="td-todo-save" data-id="' + t.id + '">Save</button>' +
      '<button type="button" class="btn quiet" data-act="td-todo-cancel-edit">Cancel</button>' +
      '<button type="button" class="btn quiet" data-act="td-todo-delete" data-id="' + t.id + '" style="color:var(--alert)">Delete</button>' +
      '</div></div></div>';
  }
  // Meta line: due date only (loan name is in the chip — no duplicate)
  var meta = due ? esc(due) : 'No Due Date';
  return '<div class="task' + (late ? ' late' : '') + (t.done ? ' done' : '') + '">' +
    '<button class="chk" data-act="td-todo-toggle" data-id="' + t.id + '" aria-pressed="' + (!!t.done) + '" aria-label="Done: ' + esc(t.text) + '"><i></i></button>' +
    '<div class="task-b" role="button" tabindex="0" data-act="td-todo-edit" data-id="' + t.id + '">' +
    '<span class="task-t"><strong>' + esc(t.text) + '</strong>' +
    '<span class="td-todo-right">' + (t.kind === 'first_payment' && t.loan_id && !t.done ? '<span class="pill fp-btn" role="button" tabindex="0" data-act="fp-email-open" data-id="' + t.loan_id + '">First Payment Email</span>' : '') +
      (PC_STEPS[t.kind] && t.loan_id && !t.done ? '<span class="pill pc-btn" role="button" tabindex="0" data-act="pc-email-open" data-kind="' + t.kind + '" data-id="' + t.loan_id + '"' + (t.kind === 'anniversary' ? ' data-year="' + liveAnnivYear(t) + '"' : '') + ' title="' + esc((t.kind === 'anniversary' ? liveAnnivTitle(t) : PC_STEPS[t.kind].title) + ' — Email') + '">' + esc(t.kind === 'anniversary' ? liveAnnivLabel(t) : PC_STEPS[t.kind].chip) + '</span>' : '') + loanChip + liveTodoOwnerPill(t.owner) + '</span></span>' +
    '<span class="task-s">' + meta + '</span>' +
    '</div></div>';
}

function liveTodoSuggestions(feed, existing) {
  var out = [];
  var have = {};
  (existing || []).forEach(function (t) {
    if (t.text) have[String(t.text).toLowerCase()] = 1;
  });
  var apps = (feed && feed.app_reminders) || [];
  apps.slice(0, 8).forEach(function (a) {
    var text = 'Application Reminder: ' + (a.name || 'Borrower');
    if (have[text.toLowerCase()]) return;
    out.push({ label: text, text: text, owner: 'assistant', loan_id: a.loanId || a.loan_id || null });
  });
  var partners = (feed && feed.follow_ups || []).filter(function (f) { return f.kind === 'partner'; });
  partners.slice(0, 4).forEach(function (p) {
    var text = 'Check In With ' + (p.name || 'Partner');
    if (have[text.toLowerCase()]) return;
    out.push({ label: text, text: text, owner: 'officer', loan_id: null });
  });
  return out;
}

function liveLoadTodos() {
  if (LIVE_TODOS.loading) return Promise.resolve();
  LIVE_TODOS.loading = true;
  return api('/api/todos').then(function (d) {
    LIVE_TODOS.items = (d && d.todos) || [];
    LIVE_TODOS.smart_alerts = (d && d.smart_alerts) || [];
    LIVE_TODOS.realtor_updates = (d && d.realtor_updates) || [];
    LIVE_TODOS.missing_buyer_agents = (d && d.missing_buyer_agents) || [];
    LIVE_TODOS.rates = (d && d.rates) || [];
  }).catch(function (e) {
    LIVE_TODOS.items = LIVE_TODOS.items || [];
    LIVE_TODOS.smart_alerts = LIVE_TODOS.smart_alerts || [];
    LIVE_TODOS.realtor_updates = LIVE_TODOS.realtor_updates || [];
    LIVE_TODOS.missing_buyer_agents = LIVE_TODOS.missing_buyer_agents || [];
    console.warn('todos load', e);
  }).finally(function () { LIVE_TODOS.loading = false; });
}

function liveRefreshTodosAndRender() {
  return liveLoadTodos().then(function () {
    if (S.tab === 'today') render();
  });
}

function viewLiveClients() {
  var payload = LIVE_OUTLOOK.clients;
  if (!payload) return '<div class="empty">Loading past clients…</div>';
  var list = payload.clients || [];
  var h = '<section class="panel"><div class="panel-h"><h2>Past Clients</h2><span>' + list.length + ' From Vouchers</span></div>' +
    '<p class="legend" style="padding:0 16px 10px">{{LO_NAME}} closed loans from Funding Vouchers (rate, FICO, construction / doctor, state, lender), with last email touch from {{LOA_FIRST}}/{{LO_FIRST}} Outlook (read-only metadata). Emails and phones come from the linked pipeline loan; vouchers have no email column.</p>';
  if (payload.error) h += '<p class="sub" style="padding:0 16px 10px">' + esc(payload.error) + '</p>';
  if (!list.length) return h + '<div class="empty">No closed voucher loans found.</div></section>';
  h += crmBarHtml('clients') + '<div id="crmResults" data-crm-list="clients">' + crmClientsResultsHtml() + '</div>';
  return h + '</section>';
}

function crmClientsResultsHtml() {
  var lk = 'clients';
  var models = crmFiltered(lk);
  var h = '<div class="row pc-row pt-head" aria-hidden="false"><span class="crm-cb-cell"><input type="checkbox" class="crm-cb-all" data-crm-list="clients" aria-label="Select All Shown"></span><span>Client</span><span>Loan</span><span>Rate · FICO</span><span>State · Purpose</span><span>Referral</span><span>Last Email Touch</span></div>';
  if (!models.length) return h + '<div class="empty">No Past Clients Match These Filters. <button type="button" class="linkish" data-crm-clear="clients">Clear All Filters</button></div>';
  return h + models.map(function (m) {
    var c = m.raw;
    var days = liveDaysAgo(c.last_email_touch);
    var tx = (liveE164(c.phone) || liveE164(c.co_phone)) ? ' <button type="button" class="tx-icon-btn" data-tx-client="' + esc(String(c.id)) + '" title="Text ' + esc(c.name || 'Client') + ' · ' + esc(liveFmtPhone(liveE164(c.phone) || liveE164(c.co_phone))) + '" aria-label="Text ' + esc(c.name || 'Client') + '">' + TX_ICON + '</button>' : '';
    var we = m.email ? ' <button type="button" class="tx-icon-btn we-icon-btn" data-we-client="' + esc(String(c.id)) + '" title="Write Email To ' + esc(c.name || 'Client') + ' · ' + esc(m.email) + '" aria-label="Write Email To ' + esc(c.name || 'Client') + '">' + WE_ICON + '</button>' : '';
    return '<div class="row pc-row" data-client-name="' + esc(String(c.name || '').toLowerCase()) + '">' +
      crmCbCell(lk, m, 'span') +
      '<span><strong>' + esc(c.name || '—') + '</strong>' + tx + we + '<span class="sub">Closed ' + esc(c.closing_date ? liveFormatDate(String(c.closing_date).slice(0, 10)) : '—') + '</span>' + (m.email ? '<span class="sub pc-email">' + esc(m.email) + (m.coEmail && m.coEmail.toLowerCase() !== m.email.toLowerCase() ? ' +1' : '') + '</span>' : '') + '</span>' +
      '<span>' + esc(liveFmtMoney2(c.loan_amount)) + '<span class="sub">' + esc([c.lender, c.mortgage_type].filter(Boolean).join(' · ') || '—') + '</span></span>' +
      '<span>' + esc(liveFmtRate(c.interest_rate)) + ' · ' + esc(c.fico != null ? String(c.fico) : '—') + '<span class="sub">' + liveProgramPills(c, true) + '</span></span>' +
      '<span>' + esc(c.state_code || '—') + '<span class="sub">' + esc(c.loan_purpose ? liveTitleCaseWords(c.loan_purpose) : '—') + '</span></span>' +
      '<span>' + livePartnerLinkHtml(c.referral_contact) + '<span class="sub">Referral</span></span>' +
      '<span>' + (c.last_email_touch ? (days + ' Days Ago') : 'No Email Touch') +
      '<span class="sub">' + (c.email_touch_count || 0) + ' matched emails</span></span></div>';
  }).join('');
}


function liveClosePartnerDrawer() {
  LIVE_PARTNER_DETAIL = { name: null, emails: [], notes: [], totalEmails: 0, hasMore: false, showAllEmails: false, loading: false };
  liveCloseDrawer();
}

function liveOpenPartner(name) {
  var partnerName = String(name || '').trim();
  if (!partnerName) return;
  var fromLoan = LIVE.detailId || null;
  LIVE.detailId = null;
  LIVE.backToPartner = null;
  LIVE_PARTNER_DETAIL = { name: partnerName, emails: [], notes: [], totalEmails: 0, hasMore: false, showAllEmails: false, loading: true, fromLoan: fromLoan, loans: null, loansError: null, openGroups: {} };
  var el = document.getElementById('drawer');
  var scrim = document.getElementById('scrim');
  el.innerHTML = '<div class="dr-h"><div><h2>' + esc(partnerName) + '</h2><p>Loading Partner…</p></div><button class="btn quiet" data-act="live-close">Close</button></div>';
  el.classList.add('dr-wide');
  el.classList.add('open');
  if (scrim) scrim.hidden = false;
  el.scrollTop = 0;
  Promise.all([
    api('/api/partners/emails?name=' + encodeURIComponent(partnerName) + '&limit=10'),
    api('/api/partners/notes?name=' + encodeURIComponent(partnerName)),
    api('/api/partners/contact?name=' + encodeURIComponent(partnerName)).catch(function () { return {}; }),
    api('/api/partners/activity?name=' + encodeURIComponent(partnerName)).catch(function () { return {}; }),
    api('/api/partners/loans?name=' + encodeURIComponent(partnerName)).catch(function (e) { return { error: (e && e.message) || 'Could Not Load Loans' }; }),
    // Partner summary (closed volume, last touch) comes from the Partners list; load it when opened from another tab
    (LIVE_OUTLOOK.partners && LIVE_OUTLOOK.partners.partners) ? Promise.resolve() : api('/api/outlook/partners').then(function (d) { LIVE_OUTLOOK.partners = d; }).catch(function () {})
  ]).then(function (results) {
    if (LIVE_PARTNER_DETAIL.name !== partnerName) return;
    var lp = results[4] || {};
    if (lp.error) LIVE_PARTNER_DETAIL.loansError = lp.error; else LIVE_PARTNER_DETAIL.loans = lp;
    LIVE_PARTNER_DETAIL.activity = (results[3] && results[3].activity) || [];
    var emails = results[0] || {};
    var notes = results[1] || {};
    LIVE_PARTNER_DETAIL.emails = emails.emails || [];
    LIVE_PARTNER_DETAIL.totalEmails = emails.total || 0;
    LIVE_PARTNER_DETAIL.hasMore = !!emails.has_more;
    LIVE_PARTNER_DETAIL.notes = notes.notes || [];
    LIVE_PARTNER_DETAIL.contact = (results[2] && results[2].contact) || null;
    LIVE_PARTNER_DETAIL.loading = false;
    // Enrich from partners list if available
    liveRenderPartnerDetail(partnerName, liveFindPartnerSummary(partnerName));
  }).catch(function (e) {
    el.innerHTML = '<div class="dr-h"><div><h2>Error</h2><p>' + esc(e.message) + '</p></div><button class="btn quiet" data-act="live-close">Close</button></div>';
  });
}

function livePartnerEmailsHtml() {
  var st = LIVE_PARTNER_DETAIL;
  var items = st.emails || [];
  if (st.loading && !items.length) return '<p class="sub">Loading Emails…</p>';
  if (!items.length) return '<p class="sub">No Matched Emails Yet.</p>';
  var lim = st.showAllEmails ? items.length : Math.min(10, items.length);
  var rows = items.slice(0, lim).map(function (e) {
    var pillClass = e.mailbox === 'officer' ? 'who j' : (e.mailbox === 'assistant' ? 'who m' : 'who b');
    return '<div class="live-email-row">' +
      '<div class="live-email-main">' +
        '<strong class="live-email-subj">' + esc(e.subject || '(No Subject)') + '</strong>' +
        '<span class="sub">' + esc(e.direction_label || 'Email') + ' · ' + esc(liveFmtDateTimeCT(e.occurred_at)) + '</span>' +
      '</div>' +
      '<span class="' + pillClass + '">' + esc(e.mailbox_label || '—') + '</span>' +
    '</div>';
  }).join('');
  var more = '';
  if (!st.showAllEmails && (st.hasMore || st.totalEmails > 10)) {
    more = '<div class="td-more"><button type="button" class="btn quiet" data-act="live-partner-emails-more">Show More</button></div>';
  }
  return rows + more;
}

function liveRenderPartnerDetail(name, summary) {
  var el = document.getElementById('drawer');
  if (!el || LIVE_PARTNER_DETAIL.name !== name) return;
  var st = LIVE_PARTNER_DETAIL;
  var ct = st.contact || {};
  var sm = summary || {};
  var lastEmail = sm.last_email_touch || (st.emails[0] && st.emails[0].occurred_at) || null;
  var lt = sm.last_touch ? { at: sm.last_touch, src: sm.last_touch_source } : (lastEmail ? { at: lastEmail, src: 'Email' } : (sm.last_closing_date ? { at: sm.last_closing_date, src: 'Close' } : null));
  var days = lt ? liveDaysAgo(lt.at) : null;
  var noFollow = !!(ct.no_follow_up || sm.no_follow_up);
  var status = noFollow ? 'No Follow-Up' : (sm.status || (lt ? (days != null && days > 60 ? 'Going Cold' : 'Active') : 'New Prospect'));
  var isManual = !!(ct.is_manual || sm.is_manual);
  var email = ct.email || sm.email || '';
  var extras = ct.extra_emails || sm.extra_emails || [];
  var phone = ct.phone || sm.phone || '';
  var company = ct.company || sm.company || '';
  var h = '<div class="dr-h"><div><h2>' + esc(name) + '</h2>' +
    '<p>' + esc(status) + (lt ? ' · Last Touch: ' + esc(lt.src || 'Touch') + ' ' + liveFormatDate(lt.at) + (days != null ? ' (' + liveCountPhrase(days, 'Day', 'Days') + ' Ago)' : '') : ' · No Touch Yet') + '</p></div>' +
    '<span class="dr-h-btns">' + (st.fromLoan ? '<button class="btn quiet" data-act="live-loan-back" data-id="' + esc(String(st.fromLoan)) + '">← Back To Loan</button>' : '') +
    '<button class="btn quiet" data-act="live-close">Close</button></span></div>';
  if (!summary && LIVE_OUTLOOK.partners && LIVE_OUTLOOK.partners.partners) h += '<p class="sub pl-notlisted">Not On The Partners List Yet — Loans Below Match This Referral Name.</p>';
  h += '<h3>Summary</h3><ul class="kv">' +
    (company ? '<li><span>Company</span><b>' + esc(company) + '</b></li>' : '') +
    '<li><span>Email</span><b>' + (email ? '<a href="mailto:' + esc(email) + '">' + esc(email) + '</a>' + (extras.length ? ' <span class="sub">+' + extras.length + ' More</span>' : '') + ' <button type="button" class="btn tx-btn tx-sm we-btn" id="lpWriteBtn" title="Write A Custom Email (AI Draft Optional; You Press Send In Outlook)">' + WE_ICON + '&nbsp;Write Email</button>' : '—') + '</b></li>' +
    '<li><span>Phone</span><b>' + (phone ? '<a href="tel:' + esc(String(phone).replace(/[^0-9+]/g, '')) + '">' + esc(phone) + '</a>' : '—') +
      (liveE164(phone) ? ' <button type="button" class="btn tx-btn tx-sm" id="lpTextBtn" title="Open Messages With A Prefilled Text (You Press Send)">' + TX_ICON + '&nbsp;Text</button>' : '') + '</b></li>' +
    '<li><span>Last Touch</span><b>' + (lt ? '<span class="pill pt-src">' + esc(lt.src || 'Touch') + '</span> ' + esc(liveFormatDate(lt.at)) : '—') + '</b></li>' +
    '<li><span>Closed</span><b>' + esc(livePartnerClosedLabel(sm.closed_count != null ? sm : { closed_count: 0, closed_volume: 0 })) + '</b></li>' +
    '<li><span>Last Close</span><b>' + esc(sm.last_closing_date ? liveFormatDate(sm.last_closing_date) : '—') + '</b></li>' +
    '<li><span>Last Email</span><b>' + (lastEmail ? esc(liveFmtDateTimeCT(lastEmail)) : '—') + '</b></li>' +
    '<li><span>Last Meeting</span><b>' + (sm.last_meeting ? esc(liveFmtDateTimeCT(sm.last_meeting)) : '—') + '</b></li>' +
    '<li><span>Last Call / Text</span><b>' + (sm.last_call_text ? esc((sm.last_call_text_kind === 'text' ? 'Text ' : sm.last_call_text_kind === 'email' ? 'Email Started ' : 'Call ') + liveFormatDate(sm.last_call_text)) : '—') + '</b></li>' +
    '<li><span>Matched Emails</span><b>' + (st.totalEmails || (st.emails && st.emails.length) || 0) + '</b></li>' +
    '</ul>';
  h += '<div class="acts dr-quick" role="group" aria-label="Partner Actions"><button type="button" class="btn rl-btn" id="lpRemindBtn" title="Set A Dated Follow-Up For This Partner. It Shows On Today When It’s Due.">' + RL_ICON + '&nbsp;Remind Me Later</button></div>';
  h += liveRemindersListHtml({ partner: name });
  h += '<div id="livePartnerLoans">' + livePartnerLoansHtml() + '</div>';
  h += '<h3>Contact</h3><form id="livePartnerContactForm" class="pt-form" novalidate>' +
    (isManual
      ? '<div class="pt-form2"><label><span>Name <b class="req">*</b></span><input id="lpcName" type="text" maxlength="160" value="' + esc(name) + '"></label>' +
        '<label>Company<input id="lpcCompany" type="text" maxlength="160" value="' + esc(company) + '"></label></div>'
      : '') +
    '<div class="pt-form2"><label>Email<input id="lpcEmail" type="email" maxlength="200" autocomplete="off" placeholder="name@example.com" value="' + esc(email) + '"></label>' +
    '<label>Phone<input id="lpcPhone" type="tel" maxlength="40" autocomplete="off" placeholder="(555) 555-5555" value="' + esc(phone) + '"></label></div>' +
    '<label>Additional Emails <span class="sub">Optional · Comma Separated</span><input id="lpcExtra" type="text" maxlength="600" autocomplete="off" placeholder="other@example.com, assistant@example.com" value="' + esc(extras.join(', ')) + '"></label>' +
    '<div class="acts"><button type="submit" class="btn" id="lpcSave">Save Contact</button></div>' +
    '<p class="sub" id="lpcStatus" role="status">Saved emails are matched against synced {{LOA_FIRST}} + {{LO_FIRST}} email and calendar history.</p>' +
    '</form>';
  h += '<h3>Follow-Ups</h3><label class="pt-nofu-toggle"><input type="checkbox" id="lpcNoFollow"' + (noFollow ? ' checked' : '') + '> No Follow-Up <span class="sub">Keep On Partners List And Referral Picker, But Never Show As Going Cold Or On Today</span></label>' +
    '<p class="sub" id="lpcNoFollowStatus" role="status"></p>';
  function livePaKindLabel(k) {
    if (k === 'text') return 'Text';
    if (k === 'email') return 'Email Started';
    if (k === 'meeting') return 'Meeting';
    if (k === 'card') return 'Thank You Card';
    if (k === 'tracker') return 'Weekly Tracker';
    return 'Call';
  }
  var acts = st.activity || [];
  h += '<h3>Log Call / Text</h3><div class="pa-form">' +
    '<label class="fld"><span>Date</span><input type="date" id="lpaDate" max="' + esc(liveTodayDayKey(new Date())) + '" value="' + esc(liveTodayDayKey(new Date())) + '"></label>' +
    '<label class="fld"><span>Type</span><select id="lpaKind" aria-label="Call or Text"><option value="call">Call</option><option value="text">Text</option></select></label>' +
    '<label class="fld pa-note"><span>Note <span class="sub">Optional</span></span><input type="text" id="lpaNote" maxlength="1000" autocomplete="off" placeholder="What did you talk about?"></label>' +
    '</div><div class="acts" style="margin-top:6px"><button type="button" class="btn solid" id="lpaSave">Log Touch</button><span class="sub" id="lpaStatus" role="status">Counts as a touch for Last Touch and Going Cold.</span></div>';
  h += acts.length
    ? '<ul class="pa-list">' + acts.map(function (a) {
        return '<li><span class="pill pt-src">' + livePaKindLabel(a.kind) + '</span> <b>' + esc(liveFormatDate(a.occurred_on)) + '</b>' +
          (a.note ? ' <span class="pa-n">' + esc(a.note) + '</span>' : '') +
          '<span class="sub">' + esc(a.created_by || '') + '</span>' +
          '<button type="button" class="btn quiet pa-del" data-pa-del="' + esc(String(a.id)) + '" aria-label="Delete logged ' + (a.kind === 'text' ? 'text' : a.kind === 'email' ? 'email' : 'call') + '">Delete</button></li>';
      }).join('') + '</ul>'
    : '<p class="sub">No Calls, Texts Or Emails Logged Yet.</p>';
  h += '<h3>Recent Email</h3><div id="livePartnerEmails" class="live-emails">' + livePartnerEmailsHtml() + '</div>';
  var notes = st.notes || [];
  var notesHtml;
  if (!notes.length) notesHtml = '<p class="sub">No Notes Yet.</p>';
  else {
    notesHtml = '<ul class="notes">' + notes.map(function (n) {
      return '<li>' + esc(n.body) + '<span class="sub">' + esc(liveFormatDate(n.created_at)) + ' · ' + esc(n.author_email || '—') + '</span></li>';
    }).join('') + '</ul>';
  }
  h += '<h3>Notes</h3>' + notesHtml +
    '<div class="addnote" style="margin-top:8px"><textarea id="livePartnerNoteBody" placeholder="Add a note about this partner…" maxlength="4000" style="min-height:72px"></textarea></div>' +
    '<div class="acts"><button type="button" class="btn" id="livePartnerAddNote">Add Note</button></div>' +
    '<p class="sub" id="livePartnerStatus" style="margin-top:8px"></p>';
  el.innerHTML = h;
  liveWirePartnerLoans();
  var _lpt = document.getElementById('lpTextBtn');
  if (_lpt) _lpt.onclick = function () { liveTextPartner(name, phone); };
  var _lpw = document.getElementById('lpWriteBtn');
  if (_lpw) _lpw.onclick = function () { liveWriteEmailPartner(name, email, company); };
  var _lpr = document.getElementById('lpRemindBtn');
  if (_lpr) _lpr.onclick = function () { liveRemindPartner(name, email, company); };
  if (LIVE_TODOS.items) liveWireRemindersList(); else liveLoadTodos().then(function () { if (LIVE_PARTNER_DETAIL.name === name) liveRefreshRemindersList(); });
  var cform = document.getElementById('livePartnerContactForm');
  if (cform) {
    cform.onsubmit = function (ev) {
      ev.preventDefault();
      var val = function (id) { var x = document.getElementById(id); return x ? x.value.trim() : null; };
      var cst = document.getElementById('lpcStatus');
      var btn = document.getElementById('lpcSave');
      var payload = { name: name, email: val('lpcEmail') || '', phone: val('lpcPhone') || '', extra_emails: val('lpcExtra') || '' };
      if (isManual) {
        var nn = val('lpcName');
        if (!nn) { if (cst) cst.textContent = 'Name Is Required'; return; }
        payload.old_name = name;
        payload.name = nn;
        payload.company = val('lpcCompany') || '';
      }
      btn.disabled = true;
      if (cst) cst.textContent = 'Saving…';
      api('/api/partners/contact', { method: 'POST', body: JSON.stringify(payload) }).then(function (r) {
        var m = (r && r.matched) || {};
        var newName = (r && r.contact && r.contact.name) || name;
        toast('Contact Saved' + (m.emails && m.emails.length ? ' · ' + liveCountPhrase(m.touches_found || 0, 'Email', 'Emails') + ' Matched' : ''));
        return liveReloadPartners().then(function () { liveOpenPartner(newName); });
      }).catch(function (e) {
        if (cst) cst.textContent = e.message || 'Save Failed';
        btn.disabled = false;
      });
    };
  }
  var paSave = document.getElementById('lpaSave');
  var paRefresh = function (msg) {
    toast(msg);
    return liveReloadPartners().then(function () { liveOpenPartner(name); });
  };
  if (paSave) {
    paSave.onclick = function () {
      var pst = document.getElementById('lpaStatus');
      var payload = {
        name: name,
        date: (document.getElementById('lpaDate').value || '').trim(),
        kind: document.getElementById('lpaKind').value,
        note: (document.getElementById('lpaNote').value || '').trim()
      };
      if (!payload.date) { if (pst) pst.textContent = 'Pick A Date'; return; }
      paSave.disabled = true;
      if (pst) pst.textContent = 'Saving…';
      api('/api/partners/activity', { method: 'POST', body: JSON.stringify(payload) }).then(function () {
        return paRefresh(payload.kind === 'text' ? 'Text Logged' : 'Call Logged');
      }).catch(function (e) { if (pst) pst.textContent = e.message || 'Save Failed'; paSave.disabled = false; });
    };
  }
  document.querySelectorAll('[data-pa-del]').forEach(function (b) {
    b.onclick = function () {
      if (!window.confirm('Delete This Logged Call / Text?')) return;
      b.disabled = true;
      api('/api/partners/activity/' + b.getAttribute('data-pa-del'), { method: 'DELETE' }).then(function () {
        return paRefresh('Deleted');
      }).catch(function (e) { toast(e.message || 'Delete Failed'); b.disabled = false; });
    };
  });
  var nfBox = document.getElementById('lpcNoFollow');
  if (nfBox) {
    nfBox.onchange = function () {
      var on = !!nfBox.checked;
      var nst = document.getElementById('lpcNoFollowStatus');
      nfBox.disabled = true;
      if (nst) nst.textContent = 'Saving…';
      api('/api/partners/follow-up', { method: 'POST', body: JSON.stringify({ name: name, no_follow_up: on }) }).then(function () {
        toast(on ? 'Follow-Ups Turned Off' : 'Follow-Ups Turned On');
        return liveReloadPartners().then(function () { liveOpenPartner(name); });
      }).catch(function (e) {
        if (nst) nst.textContent = e.message || 'Save Failed';
        nfBox.checked = !on;
        nfBox.disabled = false;
      });
    };
  }
  var addBtn = document.getElementById('livePartnerAddNote');
  if (addBtn) {
    addBtn.onclick = function () {
      var ta = document.getElementById('livePartnerNoteBody');
      var body = (ta && ta.value || '').trim();
      if (!body) { toast('Enter A Note First'); return; }
      var status = document.getElementById('livePartnerStatus');
      if (status) status.textContent = 'Saving Note…';
      addBtn.disabled = true;
      api('/api/partners/notes', {
        method: 'POST',
        body: JSON.stringify({ partner_name: name, body: body })
      }).then(function () {
        toast('Note Saved');
        return api('/api/partners/notes?name=' + encodeURIComponent(name)).then(function (d) {
          LIVE_PARTNER_DETAIL.notes = d.notes || [];
          liveRenderPartnerDetail(name, summary);
        });
      }).catch(function (e) {
        if (status) status.textContent = e.message || 'Save Failed';
        addBtn.disabled = false;
      });
    };
  }
}


/* ---- Partner drawer → Loans By Status ---- */
var PL_ORDER = ['applications', 'preapprovals', 'construction', 'loan_setup', 'in_process', 'closed', 'hold', 'refi', 'dead'];
var PL_LABEL = { applications: 'Applications Sent', preapprovals: 'Pre-Approvals', construction: 'Construction Loan', loan_setup: 'Loan Setup', in_process: 'Loans In Process', closed: 'Closed', hold: 'Hold', refi: 'Refi Opportunities', dead: 'Dead' };
function livePlGroupOpen(g, counts) {
  var st = LIVE_PARTNER_DETAIL;
  if (st.openGroups && Object.prototype.hasOwnProperty.call(st.openGroups, g)) return !!st.openGroups[g];
  if (g === 'dead') return false;
  if (g === 'closed') {
    // Closed starts collapsed when the partner has anything still in motion
    var active = 0;
    PL_ORDER.forEach(function (k) { if (k !== 'closed' && k !== 'dead') active += counts[k] || 0; });
    return active === 0;
  }
  return true;
}
function livePlRowHtml(L) {
  var isV = L.source === 'voucher' || !L.id;
  var stage = L.stage === 'VOUCHER_CLOSED' ? 'Funded' : (L.stage ? liveTitleCaseStage(L.stage) : (PL_LABEL[L.group] || '—'));
  var manual = L.board_tab && String(L.board_tab).trim() ? String(L.board_tab).trim().toLowerCase() : '';
  var stageTitle = manual ? 'Board: ' + (LIVE_TAB_LABELS[manual] || manual) + ' (Manual) · Arive Stage: ' + stage : stage;
  var date = L.date ? liveFormatDate(String(L.date).slice(0, 10)) : '—';
  var dateTitle = L.date ? ((L.date_kind === 'close' ? 'Closing Date' : 'Est. Closing Date') + (L.date_source === 'voucher' ? ' (Funding Voucher)' : L.date_source === 'manual' ? ' (Manual)' : L.date_source === 'arive' ? ' (Arive)' : '')) : '';
  var la = L.last_action || '—';
  var attrs = isV
    ? ' title="Funding Voucher Only — No Arive Loan To Open"'
    : ' role="button" tabindex="0" data-act="live-partner-loan-open" data-id="' + esc(String(L.id)) + '" title="Open Loan Details"';
  return '<div class="pl-row' + (isV ? ' pl-row-v' : ' pl-row-click') + '"' + attrs + '>' +
    '<span class="pl-b"><strong>' + esc(liveHouseholdName(L) || '—') + '</strong>' + (isV ? ' <span class="pill pt-src">Voucher</span>' : '') + '</span>' +
    '<span class="pl-s" title="' + esc(stageTitle) + '">' + esc(stage) + '</span>' +
    '<span>' + esc(L.loan_purpose ? liveTitleCaseWords(L.loan_purpose) : '—') + '</span>' +
    '<span class="pl-l" title="' + esc(L.lender || '') + '">' + esc(L.lender || '—') + '</span>' +
    '<span class="pl-d" title="' + esc(dateTitle) + '">' + esc(date) + '</span>' +
    '<span class="pl-a" title="' + esc(la) + '">' + esc(la) + (L.last_action_at ? '<span class="sub">' + esc(liveFormatDate(L.last_action_at)) + '</span>' : '') + '</span>' +
    '</div>';
}
function livePartnerLoansHtml() {
  var st = LIVE_PARTNER_DETAIL;
  var d = st.loans;
  var h = '<h3 class="pl-h3">Loans' + (d ? ' <span class="pl-total">' + (d.total || 0) + '</span>' : '') + '</h3>';
  if (st.loansError) return h + '<p class="sub">' + esc(st.loansError) + '</p>';
  if (!d) return h + '<p class="sub">Loading Loans…</p>';
  var counts = d.counts || {};
  var loans = d.loans || [];
  if (!loans.length) return h + '<p class="sub">No Loans Tied To This Partner Yet. Loans Link When Their Referral Partner Matches ' + esc((d.match_names || [st.name]).join(' / ')) + '.</p>';
  var present = PL_ORDER.filter(function (g) { return counts[g]; });
  h += '<div class="pl-sum" role="group" aria-label="Loans By Status">' + present.map(function (g) {
    return '<button type="button" class="pl-chip pl-c-' + g + '" data-pl-jump="' + g + '">' + esc(PL_LABEL[g]) + ' <b>' + counts[g] + '</b></button>';
  }).join('') + '</div>';
  if (d.match_names && d.match_names.length > 1) h += '<p class="sub pl-aka">Also Matches: ' + esc(d.match_names.slice(1).join(', ')) + '</p>';
  present.forEach(function (g) {
    var rows = loans.filter(function (L) { return L.group === g; });
    var isClosed = g === 'closed' || g === 'dead';
    h += '<details class="pl-group pl-g-' + g + '" data-pl-group="' + g + '"' + (livePlGroupOpen(g, counts) ? ' open' : '') + '>' +
      '<summary><span class="pl-gname">' + esc(PL_LABEL[g]) + '</span><span class="pl-count">' + rows.length + '</span></summary>' +
      '<div class="pl-table">' +
      '<div class="pl-row pl-head" aria-hidden="true"><span>Borrower</span><span>Stage</span><span>Loan Purpose</span><span>Lender</span><span>' + (g === 'closed' ? 'Closing Date' : (isClosed ? 'Est. / Closing' : 'Est. Closing')) + '</span><span>Last Action</span></div>' +
      rows.map(livePlRowHtml).join('') +
      '</div></details>';
  });
  if (d.voucher_only_count) h += '<p class="sub pl-foot">' + liveCountPhrase(d.voucher_only_count, 'Closed Loan Comes', 'Closed Loans Come') + ' From Funding Vouchers Only (No Arive Loan To Open).</p>';
  return h;
}
function liveWirePartnerLoans() {
  var box = document.getElementById('livePartnerLoans');
  if (!box) return;
  box.querySelectorAll('details[data-pl-group]').forEach(function (dt) {
    dt.addEventListener('toggle', function () {
      LIVE_PARTNER_DETAIL.openGroups = LIVE_PARTNER_DETAIL.openGroups || {};
      LIVE_PARTNER_DETAIL.openGroups[dt.getAttribute('data-pl-group')] = dt.open;
    });
  });
  box.querySelectorAll('[data-pl-jump]').forEach(function (b) {
    b.onclick = function () {
      var dt = box.querySelector('details[data-pl-group="' + b.getAttribute('data-pl-jump') + '"]');
      if (!dt) return;
      dt.open = true;
      dt.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
  });
}
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  var row = e.target && e.target.classList && e.target.classList.contains('pl-row-click') ? e.target : null;
  if (!row) return;
  e.preventDefault();
  row.click();
});

function livePartnerTouchLabel(p) {
  if (!p || !p.last_touch) return 'No Touch Yet';
  var days = liveDaysAgo(p.last_touch);
  return (p.last_touch_source || 'Touch') + ' · ' + liveFormatDate(p.last_touch) + (days != null ? ' (' + liveCountPhrase(days, 'Day', 'Days') + ')' : '');
}

function viewLivePartners() {
  var payload = LIVE_OUTLOOK.partners;
  if (!payload) return '<div class="empty">Loading partners…</div>';
  var list = payload.partners || [];
  var manualN = list.filter(function (p) { return p.is_manual; }).length;
  var h = '<section class="panel"><div class="panel-h"><h2>Referral Partners</h2>' +
    '<span class="pt-h-right"><span>' + list.length + ' Partners' + (manualN ? ' · ' + manualN + ' Added Manually' : '') + '</span>' +
    '<button type="button" class="btn" data-act="live-partner-add">Add Partner</button></span></div>' +
    '<p class="legend" style="padding:0 16px 10px">Partners on {{LO_NAME}} vouchers plus partners you add. Last Touch is the most recent email or meeting (matched on saved partner emails and names, both mailboxes) or closing. No Follow-Up partners still count referrals and volume but never show as Going Cold or on Today.</p>';
  if (payload.error) h += '<p class="sub" style="padding:0 16px 10px">' + esc(payload.error) + '</p>';
  if (!list.length) return h + '<div class="empty">No referral partners found.</div></section>';
  h += crmBarHtml('partners') + '<div id="crmResults" data-crm-list="partners">' + crmPartnersResultsHtml() + '</div>';
  return h + '</section>';
}

function crmPartnersResultsHtml() {
  var models = crmFiltered('partners');
  var h = '<div class="pt-row pt-head crm-pt"><span class="crm-cb-cell"><input type="checkbox" class="crm-cb-all" data-crm-list="partners" aria-label="Select All Shown"></span><span>Partner</span><span>Contact</span><span>Closed</span><span>Last Touch</span><span>Status</span></div>';
  if (!models.length) return h + '<div class="empty">No Partners Match These Filters. <button type="button" class="linkish" data-crm-clear="partners">Clear All Filters</button></div>';
  return h + models.map(function (m) {
    var p = m.raw;
    var alert = p.status === 'Going Cold' ? ' alert' : (p.no_follow_up ? ' pt-nofu' : '');
    var sub = [];
    if (p.company) sub.push(p.company);
    if (p.is_manual) sub.push('Added Manually');
    var contact = (p.email || p.phone)
      ? ((p.email ? '<span class="pt-ct">' + esc(p.email) + (p.extra_emails && p.extra_emails.length ? ' +' + p.extra_emails.length : '') + '</span>' : '') +
         (p.phone ? '<span class="sub">' + esc(p.phone) + '</span>' : ''))
      : '<span class="sub">No Email Saved</span>';
    return '<div role="button" tabindex="0" class="row partner-row pt-row crm-pt" data-act="live-partner-open" data-id="' + esc(p.name || '') + '" data-partner-name="' + esc(String(p.name || '').toLowerCase()) + '">' +
      crmCbCell('partners', m, 'span') +
      '<span class="pt-name"><strong>' + esc(p.name || '—') + '</strong><span class="sub">' + esc(sub.join(' · ') || (p.referral_count ? liveCountPhrase(p.referral_count, 'Referral', 'Referrals') : '')) + '</span></span>' +
      '<span class="pt-contact">' + contact + '</span>' +
      '<span>' + esc(livePartnerClosedLabel(p)) +
      '<span class="sub">' + (p.last_closing_date ? 'Last Close ' + liveFormatDate(p.last_closing_date) : 'No Close Date') + '</span></span>' +
      '<span>' + esc(livePartnerTouchLabel(p)) +
      '<span class="sub">' + liveCountPhrase(p.email_touch_count || 0, 'Matched Email', 'Matched Emails') + (p.meeting_count ? ' · ' + liveCountPhrase(p.meeting_count, 'Meeting', 'Meetings') : '') + '</span></span>' +
      '<span><span class="pill' + alert + '">' + esc(p.status || '') + '</span></span></div>';
  }).join('');
}

function liveFindPartnerSummary(name) {
  var plist = (LIVE_OUTLOOK.partners && LIVE_OUTLOOK.partners.partners) || [];
  var key = String(name || '').toLowerCase();
  for (var i = 0; i < plist.length; i++) {
    if (String(plist[i].name || '').toLowerCase() === key) return plist[i];
  }
  return null;
}

function liveReloadPartners() {
  return api('/api/outlook/partners').then(function (d) {
    LIVE_OUTLOOK.partners = d;
    if (S.tab === 'partners') {
      var v = document.getElementById('view');
      if (v) v.innerHTML = viewLivePartners();
    }
    return d;
  });
}

/** From Today: switch to Partners tab and open that partner's drawer there. */
function liveGotoPartner(name) {
  var partnerName = String(name || '').trim();
  if (!partnerName) return;
  S.tab = 'partners';
  S.openTask = null;
  LIVE_OUTLOOK.partners = null;
  render();
  window.scrollTo(0, 0);
  var tries = 0;
  (function wait() {
    if (!LIVE_OUTLOOK.partners && tries++ < 60) { setTimeout(wait, 120); return; }
    if (S.tab !== 'partners') return;
    var key = partnerName.toLowerCase();
    var row = document.querySelector('[data-partner-name="' + key.replace(/"/g, '\\"') + '"]');
    if (row) {
      row.scrollIntoView({ block: 'center' });
      row.classList.add('td-flash');
      setTimeout(function () { row.classList.remove('td-flash'); }, 2200);
    }
    liveOpenPartner(partnerName);
  })();
}

function liveOpenAddPartner() {
  LIVE.detailId = null;
  LIVE_PARTNER_DETAIL = { name: null, emails: [], notes: [], totalEmails: 0, hasMore: false, showAllEmails: false, loading: false };
  var el = document.getElementById('drawer');
  var scrim = document.getElementById('scrim');
  el.innerHTML = '<div class="dr-h"><div><h2>Add Partner</h2><p>Saved To The Team Pipeline (Not Vouchers)</p></div><button class="btn quiet" data-act="live-close">Close</button></div>' +
    '<form id="livePartnerAddForm" class="pt-form" novalidate>' +
      '<label><span>Name <b class="req">*</b></span><input id="lpaName" type="text" maxlength="160" required autocomplete="off" placeholder="First Last"></label>' +
      '<label>Company<input id="lpaCompany" type="text" maxlength="160" autocomplete="off" placeholder="Brokerage / Firm"></label>' +
      '<label>Email<input id="lpaEmail" type="email" maxlength="200" autocomplete="off" placeholder="name@example.com"></label>' +
      '<label>Phone<input id="lpaPhone" type="tel" maxlength="40" autocomplete="off" placeholder="(555) 555-5555"></label>' +
      '<label>Notes<textarea id="lpaNotes" maxlength="4000" placeholder="How you know them, focus areas…" style="min-height:80px"></textarea></label>' +
      '<div class="acts"><button type="submit" class="btn" id="lpaSave">Save Partner</button><button type="button" class="btn quiet" data-act="live-close">Cancel</button></div>' +
      '<p class="sub" id="lpaStatus" role="status"></p>' +
    '</form>';
  el.classList.add('open');
  if (scrim) scrim.hidden = false;
  el.scrollTop = 0;
  var nm = document.getElementById('lpaName');
  if (nm) setTimeout(function () { nm.focus(); }, 30);
  var form = document.getElementById('livePartnerAddForm');
  form.onsubmit = function (ev) {
    ev.preventDefault();
    var val = function (id) { var x = document.getElementById(id); return x ? x.value.trim() : ''; };
    var status = document.getElementById('lpaStatus');
    var name = val('lpaName');
    if (!name) { if (status) status.textContent = 'Name Is Required'; if (nm) nm.focus(); return; }
    var btn = document.getElementById('lpaSave');
    btn.disabled = true;
    if (status) status.textContent = 'Saving…';
    api('/api/partners', {
      method: 'POST',
      body: JSON.stringify({ name: name, company: val('lpaCompany'), email: val('lpaEmail'), phone: val('lpaPhone'), notes: val('lpaNotes') })
    }).then(function (r) {
      var saved = (r && r.contact && r.contact.name) || name;
      toast(r && r.matched_voucher ? 'Saved · Matched To Vouchers' : 'Partner Added');
      return liveReloadPartners().then(function () { liveOpenPartner(saved); });
    }).catch(function (e) {
      if (status) status.textContent = e.message || 'Save Failed';
      btn.disabled = false;
    });
  };
}

function liveLoadOutlookViews() {
  var needToday = S.tab === 'today';
  var needClients = S.tab === 'clients';
  var needPartners = S.tab === 'partners';
  if (!needToday && !needClients && !needPartners) return Promise.resolve();
  var jobs = [];
  if (needToday) {
    jobs.push(liveLoadTodos());
    jobs.push(api('/api/outlook/today').then(function (d) { LIVE_OUTLOOK.today = d; }).catch(function (e) {
      LIVE_OUTLOOK.today = { calendar_blocked_reason: e.message, events: [], recent_touches: [], stale_partners: [], stale_clients: [], app_reminders: [], touch_stats: [] };
    }));
  }
  if (needClients) {
    jobs.push(api('/api/outlook/clients').then(function (d) { LIVE_OUTLOOK.clients = d; }).catch(function (e) {
      LIVE_OUTLOOK.clients = { clients: [], error: e.message };
    }));
  }
  if (needPartners) {
    jobs.push(api('/api/outlook/partners').then(function (d) { LIVE_OUTLOOK.partners = d; }).catch(function (e) {
      LIVE_OUTLOOK.partners = { partners: [], error: e.message };
    }));
  }
  return Promise.all(jobs).then(function () {
    if (S.tab === 'today') {
      var el = document.getElementById('view');
      if (el) el.innerHTML = viewLiveToday();
      try { liveWireSmartAlerts(); } catch (e) { console.warn('smart alerts wire', e); }
      try { liveWireRealtorUpdates(); } catch (e) { console.warn('realtor updates wire', e); }
      try { liveWireMissingAgents(); } catch (e) { console.warn('missing agents wire', e); }
    } else if (S.tab === 'clients') {
      var el2 = document.getElementById('view');
      if (el2) el2.innerHTML = viewLiveClients();
    } else if (S.tab === 'partners') {
      var el3 = document.getElementById('view');
      if (el3) el3.innerHTML = viewLivePartners();
    }
  });
}

/* ===== Today calendar: day tabs + two swim lanes ({{LOA_FIRST}} / {{LO_FIRST}}) ===== */
var LIVE_CAL_HOUR_PX = 56;

function liveCalAddDaysKey(n) {
  // CT calendar date n days from today (noon anchor avoids DST edges)
  var base = liveTodayDayKey(new Date());
  var d = new Date(base + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function liveCalWeekday(dayKey, len) {
  try {
    return new Date(dayKey + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: len || 'long', timeZone: 'UTC' });
  } catch (e) { return ''; }
}

function liveCalMinsCT(iso) {
  // minutes after midnight CT + CT day key
  var d = new Date(iso);
  var parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  var hh = 0, mm = 0;
  parts.forEach(function (p) { if (p.type === 'hour') hh = Number(p.value) % 24; if (p.type === 'minute') mm = Number(p.value); });
  return { mins: hh * 60 + mm, day: liveTodayDayKey(d) };
}

function liveCalTm(m) {
  m = Math.max(0, Math.min(24 * 60, Math.round(m)));
  var h = Math.floor(m / 60) % 24, mi = m % 60;
  return (((h + 11) % 12) + 1) + ':' + (mi < 10 ? '0' : '') + mi + ' ' + (h < 12 ? 'AM' : 'PM');
}

function liveCalHourLabel(h) {
  var hh = h % 24;
  return (((hh + 11) % 12) + 1) + ' ' + (hh < 12 ? 'AM' : 'PM');
}

function liveCalAddDaysKeyFrom(key, n) {
  var d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
function liveCalWeekdayShort(key) {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(key + 'T12:00:00Z').getUTCDay()];
}
function liveCalAllDayCovers(e, dayKey) {
  if (!e._allDay) return false;
  var startDay = e._day;
  var endDay = (e._allDay && /T00:00:00/.test(e.end_at || '')) ? String(e.end_at).slice(0, 10) : '';
  if (!endDay || endDay <= startDay) return startDay === dayKey;
  return dayKey >= startDay && dayKey < endDay; // end is exclusive
}

function liveCalLane(e) {
  var o = e.owners || [];
  var m = o.indexOf('assistant') >= 0, j = o.indexOf('officer') >= 0;
  if (m && j) return 'b';
  if (j) return 'j';
  return 'm';
}

function liveCalDueCount(dayKey, events, todosOpen, isToday) {
  var n = 0;
  (todosOpen || []).forEach(function (t) {
    var due = t.due_date ? String(t.due_date).slice(0, 10) : '';
    if (!due) return;
    if (due === dayKey || (isToday && due < dayKey)) n++;
  });
  events.forEach(function (e) {
    if (liveCalAllDayCovers(e, dayKey) && /lock expiration|closing date|closing disclosure|pre-?approval exp|appraisal due|funding/i.test(e.subject || '')) n++;
  });
  return n;
}

function liveCalLayout(evs) {
  // evs: [{lane:'m'|'j'|'b', s, e}] sorted by s. Returns boxes {x, left, width} as
  // fractions of the lanes area ({{LOA_FIRST}} = 0–0.5, {{LO_FIRST}} = 0.5–1).
  var ov = function (a, b) { return a.s < b.e && b.s < a.e; };
  var items = [];
  evs.forEach(function (x) {
    if (x.lane !== 'b') { items.push({ x: x, lane: x.lane, s: x.s, e: x.e }); return; }
    var clash = evs.some(function (y) { return y !== x && ov(x, y); });
    if (!clash) items.push({ x: x, lane: 'both', s: x.s, e: x.e });
    else {
      // Shared meeting overlaps something: show it in each lane instead of spanning
      items.push({ x: x, lane: 'm', s: x.s, e: x.e });
      items.push({ x: x, lane: 'j', s: x.s, e: x.e });
    }
  });
  var boxes = [];
  items.filter(function (it) { return it.lane === 'both'; }).forEach(function (it) {
    boxes.push({ x: it.x, left: 0, width: 1 });
  });
  ['m', 'j'].forEach(function (lane) {
    var L = items.filter(function (it) { return it.lane === lane; });
    // clusters of transitively overlapping items
    var clusters = [], cur = null, curEnd = -1;
    L.forEach(function (it) {
      if (!cur || it.s >= curEnd) { cur = []; clusters.push(cur); curEnd = it.e; }
      cur.push(it); curEnd = Math.max(curEnd, it.e);
    });
    clusters.forEach(function (cl) {
      var colEnd = [];
      cl.forEach(function (it) {
        var c = 0;
        while (colEnd[c] != null && colEnd[c] > it.s) c++;
        colEnd[c] = it.e; it.col = c;
      });
      var n = colEnd.length;
      cl.forEach(function (it) {
        // expand right across columns with no overlapping item
        var span = 1;
        for (var c = it.col + 1; c < n; c++) {
          var blocked = cl.some(function (o) { return o !== it && o.col === c && ov(o, it); });
          if (blocked) break;
          span++;
        }
        var base = lane === 'm' ? 0 : 0.5;
        boxes.push({ x: it.x, left: base + it.col / n * 0.5, width: span / n * 0.5 });
      });
    });
  });
  return boxes;
}

function liveCalGridHtml(processed, workEvents, showEvents, todosOpen) {
  var T = LIVE_TODAY;
  var sel = Math.max(0, Math.min(4, Number(T.calDay) || 0));
  var dayKey = liveCalAddDaysKey(sel);
  var todayKey = liveCalAddDaysKey(0);

  var h = '<section class="panel td-panel td-cal cal" id="td-meetings">';
  h += '<div class="panel-h"><h2>Calendar</h2><span>' + esc(liveTodayDayLabel(dayKey)) + '</span></div>';
  h += '<div class="td-cal-body">';

  // Day tabs
  h += '<div class="days td-days" role="group" aria-label="Choose Day">';
  for (var i = 0; i < 5; i++) {
    var k = liveCalAddDaysKey(i);
    var n = liveCalDueCount(k, showEvents, todosOpen, i === 0);
    h += '<button type="button" class="day" data-act="td-cal-day" data-id="' + i + '" aria-pressed="' + (i === sel) + '">' +
      '<b>' + (i === 0 ? 'Today' : esc(liveCalWeekday(k, 'short'))) + '</b>' + k.slice(5, 7) + '-' + k.slice(8, 10) + '<br>' + n + ' Due</button>';
  }
  h += '</div>';

  // All-day bars: lane row above the grid ({{LOA_FIRST}} | {{LO_FIRST}}; shared = spans both)
  var allDay = showEvents.filter(function (e) { return liveCalAllDayCovers(e, dayKey); });
  var adHtml = '', adH = 0;
  if (allDay.length) {
    var laneOrd = { b: 0, m: 1, j: 2 };
    allDay.sort(function (a, b) { return laneOrd[liveCalLane(a)] - laneOrd[liveCalLane(b)] || String(a.subject).localeCompare(String(b.subject)); });
    var nb = 0, nm = 0, nj = 0;
    allDay.forEach(function (e) { var l = liveCalLane(e); if (l === 'b') nb++; else if (l === 'j') nj++; else nm++; });
    var rows = nb + Math.max(nm, nj);
    adH = rows * 38 + 10;
    var rM = nb, rJ = nb, rB = 0;
    adHtml = '<div class="tcal-ad" style="height:' + adH + 'px"><div class="tcal-ad-lbl">All Day</div><div class="tcal-ad-area">' + allDay.map(function (e) {
      var lane = liveCalLane(e);
      var who = (e.owners || []).map(liveMailboxLabel).join(' · ');
      var endKey = /T00:00:00/.test(e.end_at || '') ? String(e.end_at).slice(0, 10) : '';
      var multi = endKey && endKey > e._day && liveCalAddDaysKeyFrom(e._day, 1) < endKey;
      var span = multi ? liveCalWeekdayShort(e._day) + ' ' + e._day.slice(5).replace('-', '/') + ' – ' + liveCalWeekdayShort(liveCalAddDaysKeyFrom(endKey, -1)) + ' ' + liveCalAddDaysKeyFrom(endKey, -1).slice(5).replace('-', '/') : '';
      var loan = e.match_type === 'loan' && e.match_id;
      var cls = 'tcal-adev ad-' + lane + (loan ? ' td-link' : '') + (multi && e._day < dayKey ? ' cont-l' : '') + (multi && liveCalAddDaysKeyFrom(dayKey, 1) < endKey ? ' cont-r' : '');
      var row = lane === 'b' ? rB++ : lane === 'j' ? rJ++ : rM++;
      var pos = 'top:' + (row * 38 + 4) + 'px;left:' + (lane === 'j' ? '50%' : '0') + ';width:calc(' + (lane === 'b' ? '100%' : '50%') + ' - 4px)';
      return '<div class="' + cls + '" style="' + pos + '"' + (loan ? ' role="link" tabindex="0" data-act="live-hint-open" data-id="' + esc(String(e.match_id)) + '"' : '') +
        ' title="' + esc(e.subject + (span ? '\n' + span : '') + (who ? '\n' + who : '')) + '"><span>' + esc(e.subject) + '</span>' + (span ? '<small>' + esc(span) + '</small>' : '') + '</div>';
    }).join('') + '</div></div>';
  }

  // Timed events for this day (CT)
  var timed = [];
  showEvents.forEach(function (e) {
    if (e._allDay || e._day !== dayKey) return;
    var s = liveCalMinsCT(e.start_at);
    var en = e.end_at ? liveCalMinsCT(e.end_at) : { mins: s.mins + 30, day: s.day };
    var eMin = en.day !== s.day ? 24 * 60 : en.mins;
    if (eMin <= s.mins) eMin = s.mins + 15;
    timed.push({ ev: e, lane: liveCalLane(e), s: s.mins, e: eMin });
  });
  timed.sort(function (a, b) { return a.s - b.s || b.e - a.e; });

  var startH = 8, endH = 17;
  timed.forEach(function (t) {
    startH = Math.min(startH, Math.floor(t.s / 60));
    endH = Math.max(endH, Math.ceil(t.e / 60));
  });
  endH = Math.min(24, endH);
  var hours = endH - startH;
  var gridH = hours * LIVE_CAL_HOUR_PX;

  h += '<div class="tcal" style="height:' + (gridH + 40 + adH) + 'px">';
  h += '<div class="tcal-lanes-h"><span class="who m">{{LOA_FIRST}}</span><span class="who j">{{LO_FIRST}}</span></div>' + adHtml;
  h += '<div class="tcal-grid" style="height:' + gridH + 'px">';
  for (var hr = startH; hr <= endH; hr++) {
    var y = (hr - startH) * LIVE_CAL_HOUR_PX;
    h += '<div class="tcal-hr" style="top:' + y + 'px">' + liveCalHourLabel(hr) + '</div>' +
      '<div class="tcal-ln" style="top:' + y + 'px"></div>';
  }
  h += '<div class="tcal-area">';
  liveCalLayout(timed).forEach(function (b) {
    var t = b.x, e = t.ev;
    var top = (t.s - startH * 60) / 60 * LIVE_CAL_HOUR_PX;
    var ht = Math.max(20, (t.e - t.s) / 60 * LIVE_CAL_HOUR_PX - 2);
    var tall = (t.e - t.s) >= 50;
    var timeTxt = liveCalTm(t.s) + ' to ' + liveCalTm(t.e);
    var who = (e.owners || []).map(liveMailboxLabel).join(' · ');
    var tip = e.subject + '\n' + timeTxt + (e.location ? '\n' + e.location : '') + (who ? '\n' + who : '') +
      (e.match_name ? '\n' + (e.match_type === 'loan' ? 'Loan' : e.match_type === 'partner' ? 'Partner' : 'Client') + ': ' + e.match_name : '');
    var loan = e.match_type === 'loan' && e.match_id;
    var tag = loan ? 'button' : 'div';
    h += '<' + tag + (loan ? ' type="button" data-act="live-hint-open" data-id="' + esc(String(e.match_id)) + '"' : '') +
      ' class="ev tcal-ev ' + t.lane + (tall ? ' tall' : '') + (loan ? ' td-link' : '') + '"' +
      ' style="top:' + top.toFixed(1) + 'px;height:' + ht.toFixed(1) + 'px;left:calc(' + (b.left * 100).toFixed(3) + '% + 2px);width:calc(' + (b.width * 100).toFixed(3) + '% - 4px)"' +
      ' title="' + esc(tip) + '">' +
      '<span>' + esc(e.subject) + '</span>' + (tall ? '<small>' + esc(timeTxt) + '</small>' : '') +
      '</' + tag + '>';
  });
  h += '</div>';
  if (dayKey === todayKey) {
    var now = liveCalMinsCT(new Date().toISOString()).mins;
    if (now >= startH * 60 && now <= endH * 60) {
      h += '<div class="nowline tcal-now" style="top:' + ((now - startH * 60) / 60 * LIVE_CAL_HOUR_PX).toFixed(1) + 'px"></div>';
    }
  }
  h += '</div></div>';
  if (!timed.length && !allDay.length) h += '<div class="td-empty tcal-empty">No Work Events On ' + esc(liveCalWeekday(dayKey)) + '</div>';
  h += '</div>';

  // Footer: real note + work/personal filter
  h += '<div class="cal-f td-cal-f"><span>{{LOA_FIRST}} + {{LO_FIRST}} Outlook Calendars · Times In CT</span>' +
    '<span class="td-cal-ctl"><button type="button" class="btn quiet" data-act="td-toggle-work" aria-pressed="' + (!!T.showAllEvents) + '">' +
    (T.showAllEvents ? 'Work Events Only' : 'Show All Events') + '</button>';
  if (!T.showAllEvents && processed.length > workEvents.length) {
    h += '<span class="td-meta">' + liveCountPhrase(processed.length - workEvents.length, 'Personal Hidden', 'Personal Hidden') + '</span>';
  }
  h += '</span></div></section>';
  return h;
}


/* ===== To-Do "Client" type-ahead (pipeline loans + past clients) ===== */
var LIVE_CLIENT_SEARCH = { q: '', results: [], seq: 0, timer: null, open: false, active: 0 };

function liveTodoClientPickerInner() {
  var c = LIVE_TODOS.addClient;
  if (c) {
    return '<span class="pill td-match td-client-chosen" title="' + (c.type === 'loan' ? 'Pipeline Loan' : 'Past Client') + '">' +
      esc(c.name) + '<button type="button" class="td-client-x" data-act="td-client-clear" aria-label="Clear Client">×</button></span>';
  }
  return '<input type="text" id="tdTodoClient" autocomplete="off" placeholder="Client (Optional)" aria-label="Client" aria-autocomplete="list" aria-controls="tdClientMenu"/>' +
    '<div class="td-client-menu" id="tdClientMenu" role="listbox" hidden></div>';
}

function liveTodoClientRefresh(focus) {
  var box = document.getElementById('tdClientPick');
  if (!box) return;
  box.innerHTML = liveTodoClientPickerInner();
  if (focus) { var inp = document.getElementById('tdTodoClient'); if (inp) inp.focus(); }
}

function liveTodoClientMenuRender() {
  var menu = document.getElementById('tdClientMenu');
  if (!menu) return;
  var R = LIVE_CLIENT_SEARCH.results || [];
  if (!LIVE_CLIENT_SEARCH.open || LIVE_CLIENT_SEARCH.q.length < 2) { menu.hidden = true; menu.innerHTML = ''; return; }
  if (!R.length) {
    menu.innerHTML = '<div class="td-client-none">No Matching Clients</div>';
  } else {
    menu.innerHTML = R.map(function (r, i) {
      var sub = r.type === 'loan'
        ? ('Pipeline' + (r.stage ? ' · ' + liveTitleCaseWords(String(r.stage).replace(/_/g, ' ').toLowerCase()) : ''))
        : ('Past Client' + (r.closing_date ? ' · Closed ' + liveFormatDate(r.closing_date) : ''));
      return '<button type="button" role="option" class="td-client-opt' + (i === LIVE_CLIENT_SEARCH.active ? ' on' : '') + '" data-act="td-client-pick" data-idx="' + i + '">' +
        '<strong>' + esc(r.name) + '</strong><span>' + esc(sub) + '</span></button>';
    }).join('');
  }
  menu.hidden = false;
}

function liveTodoClientSearch(q) {
  LIVE_CLIENT_SEARCH.q = q;
  LIVE_CLIENT_SEARCH.open = true;
  LIVE_CLIENT_SEARCH.active = 0;
  if (LIVE_CLIENT_SEARCH.timer) clearTimeout(LIVE_CLIENT_SEARCH.timer);
  if (q.length < 2) { LIVE_CLIENT_SEARCH.results = []; liveTodoClientMenuRender(); return; }
  var seq = ++LIVE_CLIENT_SEARCH.seq;
  LIVE_CLIENT_SEARCH.timer = setTimeout(function () {
    api('/api/clients/search?q=' + encodeURIComponent(q)).then(function (d) {
      if (seq !== LIVE_CLIENT_SEARCH.seq) return;
      LIVE_CLIENT_SEARCH.results = (d && d.results) || [];
      liveTodoClientMenuRender();
    }).catch(function () {});
  }, 200);
}

function liveTodoClientPick(idx) {
  var r = (LIVE_CLIENT_SEARCH.results || [])[idx];
  if (!r) return;
  LIVE_TODOS.addClient = r.type === 'loan'
    ? { type: 'loan', id: r.id, name: r.name }
    : { type: 'client', ref: r.ref, name: r.name };
  LIVE_CLIENT_SEARCH.open = false;
  LIVE_CLIENT_SEARCH.results = [];
  liveTodoClientRefresh(false);
}

function liveOpenPastClient(name) {
  var key = String(name || '').toLowerCase();
  S.tab = 'clients';
  render();
  window.scrollTo(0, 0);
  var tries = 0;
  (function find() {
    var rows = document.querySelectorAll('[data-client-name]');
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute('data-client-name') === key) {
        rows[i].scrollIntoView({ behavior: 'smooth', block: 'center' });
        rows[i].classList.add('td-flash');
        return;
      }
    }
    if (++tries < 40) setTimeout(find, 150);
  })();
}

document.addEventListener('input', function (e) {
  if (e.target && e.target.id === 'tdTodoClient') liveTodoClientSearch(String(e.target.value || '').trim());
});
document.addEventListener('keydown', function (e) {
  if (!e.target || e.target.id !== 'tdTodoClient') return;
  var n = (LIVE_CLIENT_SEARCH.results || []).length;
  if (e.key === 'ArrowDown' && n) { e.preventDefault(); LIVE_CLIENT_SEARCH.active = (LIVE_CLIENT_SEARCH.active + 1) % n; liveTodoClientMenuRender(); }
  else if (e.key === 'ArrowUp' && n) { e.preventDefault(); LIVE_CLIENT_SEARCH.active = (LIVE_CLIENT_SEARCH.active - 1 + n) % n; liveTodoClientMenuRender(); }
  else if (e.key === 'Enter' && n && LIVE_CLIENT_SEARCH.open) { e.preventDefault(); liveTodoClientPick(LIVE_CLIENT_SEARCH.active); }
  else if (e.key === 'Escape') { LIVE_CLIENT_SEARCH.open = false; liveTodoClientMenuRender(); }
});
document.addEventListener('click', function (e) {
  if (!LIVE_CLIENT_SEARCH.open) return;
  if (e.target.closest && e.target.closest('#tdClientPick')) return;
  LIVE_CLIENT_SEARCH.open = false;
  liveTodoClientMenuRender();
});

/* ===== Text Client (sms: deep link → her own Messages app; nothing is ever sent from here) ===== */
var TX_TEMPLATES = [
  { key: 'blank', label: 'Blank', text: '' },
  { key: 'check_in', label: 'Quick Check-In', text: "Hi [First Name], it's {{LOA_FIRST}} with the {{TEAM_NAME}} at {{COMPANY}}. Just checking in, let me know if you have any questions!" },
  { key: 'documents', label: 'Documents Reminder', text: "Hi [First Name], it's {{LOA_FIRST}} with the {{TEAM_NAME}} at {{COMPANY}}. Just a friendly reminder that we're still waiting on a few documents for your loan. Upload them whenever you can, and let me know if you have any questions!" },
  { key: 'congrats', label: 'Closing Congrats', text: "Hi [First Name], congratulations on closing! It's {{LOA_FIRST}} with the {{TEAM_NAME}} at {{COMPANY}}. Thank you so much for trusting us with your loan. Let me know if you ever need anything!" }
];
var TX = null;
/** Any US phone format → E.164 (+1XXXXXXXXXX), or null when it isn't a 10-digit US number. */
function liveE164(raw) {
  var s = String(raw || '').trim();
  if (!s) return null;
  var d = s.replace(/\D/g, '');
  if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1);
  if (d.length !== 10 || /^[01]/.test(d)) return null;
  return '+1' + d;
}
function liveFmtPhone(e164) {
  var d = String(e164 || '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : String(e164 || '');
}
/** sms:+1XXXXXXXXXX?&body=… (iPhone/Mac + Android). alt=true → sms:+1…?body=… fallback. Group = comma-separated numbers. */
function liveSmsHref(numbers, body, alt) {
  var to = (numbers || []).filter(Boolean).join(',');
  var b = String(body || '');
  return 'sms:' + to + (b ? (alt ? '?body=' : '?&body=') + encodeURIComponent(b).replace(/['()*!]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); }) : '');
}
var TX_ICON = '<svg class="tx-ico" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.6 2 11c0 2.4 1.3 4.6 3.4 6.1-.2 1.3-.8 2.6-1.8 3.6 1.9-.1 3.7-.8 5.1-1.9 1 .3 2.1.4 3.3.4 5.5 0 10-3.6 10-8s-4.5-8-10-8z"/></svg>';

/** Recipients for a loan from the drawer inputs (if open) or the loan row. */
function liveTxLoanRecipients(loan) {
  var val = function (id, fb) { var x = document.getElementById(id); return x ? x.value : fb; };
  var bName = String(val('liveEditName', loan.borrower_name) || '').trim();
  var cf = String(val('liveEditCoFirst', loan.co_borrower_first_name) || '').trim();
  var cl = String(val('liveEditCoLast', loan.co_borrower_last_name) || '').trim();
  var bp = liveE164(val('liveEditPhone', loan.borrower_phone));
  var cp = liveE164(val('liveEditCoPhone', loan.co_borrower_phone));
  var household = liveHouseholdName({ borrower_name: bName, co_borrower_first_name: cf, co_borrower_last_name: cl });
  var r = [];
  if (bp) r.push({ key: 'borrower', label: 'Borrower', name: bName.split(/\s*&\s*/)[0] || 'Borrower', first: liveBorrowerFirstNames(bName.split(/\s*&\s*/)[0] || bName), numbers: [bp] });
  if (cp && cp !== bp) r.push({ key: 'co_borrower', label: 'Co-Borrower', name: [cf, cl].filter(Boolean).join(' ') || 'Co-Borrower', first: cf || liveBorrowerFirstNames(cl), numbers: [cp] });
  if (bp && cp && cp !== bp) r.push({ key: 'both', label: 'Both (Group Text)', name: household, first: liveBorrowerFirstNames(household), numbers: [bp, cp] });
  return { recipients: r, household: household, rawBorrower: val('liveEditPhone', loan.borrower_phone), rawCo: val('liveEditCoPhone', loan.co_borrower_phone) };
}

/**
 * ctx: { kind: 'loan'|'partner', loanId, partnerName, title, subtitle, recipients:[{key,label,name,first,numbers}], defaultKey }
 */
function liveOpenTextComposer(ctx) {
  liveCloseTextComposer();
  if (!ctx || !ctx.recipients || !ctx.recipients.length) { toast('No Valid Phone Number To Text'); return; }
  var def = ctx.defaultKey && ctx.recipients.filter(function (r) { return r.key === ctx.defaultKey; })[0] ? ctx.defaultKey : ctx.recipients[0].key;
  var TPLS = ctx.templates || TX_TEMPLATES;
  TX = { ctx: ctx, to: def, tpl: ctx.tpl || 'check_in', edited: false, logged: false };
  var wrap = document.createElement('div');
  wrap.id = 'txModal';
  wrap.className = 'tx-overlay';
  var toHtml = ctx.recipients.length > 1
    ? '<fieldset class="tx-to"><legend>Send To</legend>' + ctx.recipients.map(function (r) {
        return '<label class="tx-to-opt"><input type="radio" name="txTo" value="' + esc(r.key) + '"' + (r.key === def ? ' checked' : '') + '> <b>' + esc(r.label) + '</b> <span class="sub">' + esc(r.numbers.map(liveFmtPhone).join(' + ')) + '</span></label>';
      }).join('') + '<p class="sub tx-grp-note" id="txGrpNote"' + (def === 'both' ? '' : ' hidden') + '>Group texts open as one thread with both numbers. How the group is created can vary by device (iPhone vs Android vs Mac).</p></fieldset>'
    : '<p class="tx-to1">To: <b>' + esc(ctx.recipients[0].name || '') + '</b> <span class="sub" style="display:inline">' + esc(liveFmtPhone(ctx.recipients[0].numbers[0])) + '</span></p>';
  wrap.innerHTML = '<div class="tx-modal" role="dialog" aria-modal="true" aria-labelledby="txTitle">' +
    '<div class="dr-h"><div><h2 id="txTitle">' + esc(ctx.title || 'Text Client') + '</h2><p>' + esc(ctx.subtitle || '') + '</p></div>' +
    '<button type="button" class="btn quiet" id="txClose">Close</button></div>' +
    toHtml +
    '<label class="fld"><span>Template</span><select id="txTpl">' + TPLS.map(function (t) { return '<option value="' + t.key + '"' + (t.key === TX.tpl ? ' selected' : '') + '>' + esc(t.label) + '</option>'; }).join('') + '</select></label>' +
    '<label class="fld"><span>Message <span class="sub" style="display:inline" id="txCount"></span></span><textarea id="txBody" maxlength="1500" rows="5" placeholder="Type Your Text…"></textarea></label>' +
    '<div class="acts tx-acts"><a class="btn solid" id="txOpen" href="sms:">' + TX_ICON + '&nbsp;Open In Messages</a>' +
    '<button type="button" class="btn" id="txCopy">Copy Text</button>' +
    '<button type="button" class="btn quiet" id="txCancel">Cancel</button></div>' +
    '<p class="sub tx-hint">Opens Messages on this iPhone, Mac or Android with the text filled in, sent from your own number. Nothing is sent until you press Send there. Logged as <b>Text Started</b> (we can’t confirm it was sent).</p>' +
    '<p class="sub tx-fallback">Messages Didn’t Open? <a href="sms:" id="txAlt">Try Alternate Link</a> · <button type="button" class="linkish" id="txCopyNum">Copy Number</button></p>' +
    '</div>';
  document.body.appendChild(wrap);
  var body = document.getElementById('txBody');
  function cur() { return TX.ctx.recipients.filter(function (r) { return r.key === TX.to; })[0] || TX.ctx.recipients[0]; }
  function fill() {
    var t = TPLS.filter(function (x) { return x.key === TX.tpl; })[0] || TPLS[0];
    // [First Name] like the email templates (livePcFill): "Jack & Emily" for a group text to both
    var fv = TX.ctx.fillVars || {};
    body.value = t.text.replace(/\[First Name(?:\(s\))?\]/g, cur().first || 'there').replace(/\[(Client)\]/g, function (m, k) { return fv[k] || 'your client'; });
    TX.edited = false; sync();
  }
  function sync() {
    var r = cur();
    document.getElementById('txOpen').setAttribute('href', liveSmsHref(r.numbers, body.value, false));
    document.getElementById('txAlt').setAttribute('href', liveSmsHref(r.numbers, body.value, true));
    document.getElementById('txCount').textContent = '· ' + body.value.length + ' Characters';
    var g = document.getElementById('txGrpNote'); if (g) g.hidden = TX.to !== 'both';
  }
  fill();
  body.addEventListener('input', function () { TX.edited = true; sync(); });
  document.getElementById('txTpl').onchange = function () {
    if (TX.edited && body.value.trim() && !confirm('Replace Your Edited Text With This Template?')) { this.value = TX.tpl; return; }
    TX.tpl = this.value; fill();
  };
  Array.prototype.forEach.call(wrap.querySelectorAll('input[name="txTo"]'), function (rb) {
    rb.onchange = function () { TX.to = rb.value; if (!TX.edited) fill(); else sync(); };
  });
  function logStart() {
    if (TX.logged) return; TX.logged = true;
    var c = TX.ctx; var tplLabel = (TPLS.filter(function (x) { return x.key === TX.tpl; })[0] || {}).label || '';
    var p = c.kind === 'partner'
      ? api('/api/partners/activity', { method: 'POST', body: JSON.stringify({ name: c.partnerName, kind: 'text', date: liveTodayDayKey(new Date()), note: 'Text Started In Messages' + (tplLabel && tplLabel !== 'Blank' ? ' · ' + tplLabel : '') + ' (send not confirmed)' }) })
      : api('/api/loans/' + c.loanId + '/text-started', { method: 'POST', body: JSON.stringify(Object.assign({ to: TX.to, template: tplLabel }, c.logExtra || {})) });
    p.then(function (res) {
      toast('Text Started · Logged ' + liveFormatDate(liveTodayDayKey(new Date())) + (res && res.partner_logged ? ' (Loan + Partner)' : ''));
      if (c.kind === 'loan' && res && LIVE.lastPayload && LIVE.lastPayload.loans) {
        LIVE.lastPayload.loans.forEach(function (l) { if (l.id === c.loanId) { l.last_action = 'Text Started'; l.last_action_at = res.last_action_at; } });
        if (S.tab === 'loans') { try { liveRenderTable(LIVE.lastPayload); } catch (_) {} }
      }
      if (typeof c.onLogged === 'function') c.onLogged(res);
    }).catch(function (e) { TX && (TX.logged = false); toast('Could Not Log Text: ' + (e.message || 'Error')); });
  }
  document.getElementById('txOpen').addEventListener('click', function () { sync(); logStart(); });
  document.getElementById('txAlt').addEventListener('click', function () { sync(); logStart(); });
  document.getElementById('txCopy').onclick = function () {
    liveTxCopy(body.value).then(function () { toast('Text Copied'); });
  };
  document.getElementById('txCopyNum').onclick = function () {
    liveTxCopy(cur().numbers.join(', ')).then(function () { toast('Number Copied'); });
  };
  document.getElementById('txClose').onclick = liveCloseTextComposer;
  document.getElementById('txCancel').onclick = liveCloseTextComposer;
  wrap.addEventListener('mousedown', function (e) { if (e.target === wrap) liveCloseTextComposer(); });
  setTimeout(function () { body.focus(); }, 0);
}
function liveTxCopy(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).catch(function () { return liveTxCopyFallback(text); });
  return Promise.resolve(liveTxCopyFallback(text));
}
function liveTxCopyFallback(text) {
  var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (_) {} ta.remove();
}
function liveCloseTextComposer() {
  var m = document.getElementById('txModal'); if (m) m.remove(); TX = null;
}
window.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && document.getElementById('txModal')) { e.stopImmediatePropagation(); e.preventDefault(); liveCloseTextComposer(); }
}, true);

function liveTextLoan(loan) {
  var info = liveTxLoanRecipients(loan);
  if (!info.recipients.length) {
    toast(String(info.rawBorrower || info.rawCo || '').trim() ? 'Phone Isn’t A Valid 10-Digit US Number' : 'Add A Borrower Phone First');
    return;
  }
  liveOpenTextComposer({
    kind: 'loan', loanId: loan.id, title: 'Text Client', subtitle: info.household || loan.borrower_name || '',
    recipients: info.recipients, defaultKey: 'both',
    onLogged: function () {
      if (LIVE.detailId === loan.id) {
        api('/api/loans/' + loan.id).then(function (d) { if (LIVE.detailId === loan.id) liveRenderDetail(d.loan, d.notes || [], d.buyer_agent); }).catch(function () {});
      }
    }
  });
}
function liveTextPartner(name, phone) {
  var e = liveE164(phone);
  if (!e) { toast(String(phone || '').trim() ? 'Phone Isn’t A Valid 10-Digit US Number' : 'Add A Partner Phone First'); return; }
  liveOpenTextComposer({
    kind: 'partner', partnerName: name, title: 'Text Partner', subtitle: name,
    recipients: [{ key: 'partner', label: 'Partner', name: name, first: liveBorrowerFirstNames(name), numbers: [e] }],
    onLogged: function () { if (LIVE_PARTNER_DETAIL && LIVE_PARTNER_DETAIL.name === name) liveOpenPartner(name); }
  });
}
function liveTextPastClient(c) {
  var bp = liveE164(c.phone), cp = liveE164(c.co_phone);
  var nm = String(c.name || '').trim();
  var r = [];
  var firsts = liveBorrowerFirstNames(nm).split(/\s*&\s*/);
  if (bp) r.push({ key: 'borrower', label: 'Borrower', name: nm, first: firsts[0] || '', numbers: [bp] });
  if (cp && cp !== bp) r.push({ key: 'co_borrower', label: 'Co-Borrower', name: [c.co_first, c.co_last].filter(Boolean).join(' '), first: c.co_first || firsts[1] || '', numbers: [cp] });
  if (bp && cp && cp !== bp) r.push({ key: 'both', label: 'Both (Group Text)', name: nm, first: liveBorrowerFirstNames(nm), numbers: [bp, cp] });
  if (!r.length) { toast('No Valid Phone Number To Text'); return; }
  liveOpenTextComposer({ kind: 'loan', loanId: c.loan_id, title: 'Text Client', subtitle: nm + ' · Past Client', recipients: r, defaultKey: 'both' });
}
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-tx-client]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  var list = (LIVE_OUTLOOK.clients && LIVE_OUTLOOK.clients.clients) || [];
  var c = list.filter(function (x) { return String(x.id) === b.getAttribute('data-tx-client'); })[0];
  if (c) liveTextPastClient(c);
});

/* ===== CRM: List Filters + Select All + Broadcast Email (BCC) + Write Email =====
 * Filtering runs client-side on data each list already loaded (no extra server CPU).
 * Nothing is ever sent from the dashboard: Broadcast opens Outlook (mailto, {{LOA_FIRST}} in To, everyone in BCC)
 * or copies the BCC list; Write Email opens Outlook / copies the email. She presses Send.
 */
var CRM_ME = '{{LOA_EMAIL}}';
var CRM_BATCH = 40;          // max recipients per Outlook link
var CRM_URL_MAX = 2000;      // mailto links get unreliable past ~2,000 characters
var CRM = { st: {}, cache: null, timer: null };
var WE_ICON = '<svg class="tx-ico" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm9 7.2L4.4 7H4v.6l8 5.6 8-5.6V7h-.4L12 12.2z"/></svg>';

function liveFmtRate(n) {
  if (n == null || n === '' || isNaN(Number(n))) return '—';
  return Number(n).toFixed(3) + '%';
}
function liveYesNo(v) { return v === 1 || v === true ? 'Yes' : (v === 0 || v === false ? 'No' : '—'); }
function liveSrcLabel(src) { return src === 'manual' ? 'Manual' : src === 'voucher' ? 'Funding Voucher' : src === 'arive' ? 'Arive' : src === 'board' ? 'Construction Loan Tab' : '—'; }
function liveProgramPills(L, compact) {
  var p = [];
  if (L.construction_loan === 1) p.push('<span class="pill prog-pill" title="Construction Loan (' + esc(liveSrcLabel(L.construction_source)) + ')">Construction</span>');
  if (L.doctor_loan === 1) p.push('<span class="pill prog-pill prog-doc" title="Doctor Loan (' + esc(liveSrcLabel(L.doctor_source)) + ')">Doctor</span>');
  return p.length ? p.join(' ') : (compact ? '' : '—');
}
var CRM_STATES = { alabama:'AL',alaska:'AK',arizona:'AZ',arkansas:'AR',california:'CA',colorado:'CO',connecticut:'CT',delaware:'DE','district of columbia':'DC',florida:'FL',georgia:'GA',hawaii:'HI',idaho:'ID',illinois:'IL',indiana:'IN',iowa:'IA',kansas:'KS',kentucky:'KY',louisiana:'LA',maine:'ME',maryland:'MD',massachusetts:'MA',michigan:'MI',minnesota:'MN',mississippi:'MS',missouri:'MO',montana:'MT',nebraska:'NE',nevada:'NV','new hampshire':'NH','new jersey':'NJ','new mexico':'NM','new york':'NY','north carolina':'NC','north dakota':'ND',ohio:'OH',oklahoma:'OK',oregon:'OR',pennsylvania:'PA','rhode island':'RI','south carolina':'SC','south dakota':'SD',tennessee:'TN',texas:'TX',utah:'UT',vermont:'VT',virginia:'VA',washington:'WA','west virginia':'WV',wisconsin:'WI',wyoming:'WY' };
function crmState2(s) {
  var t = String(s || '').trim();
  if (!t) return '';
  if (/^[A-Za-z]{2}$/.test(t)) return t.toUpperCase();
  return CRM_STATES[t.toLowerCase().replace(/\s+/g, ' ')] || '';
}
function crmTitle(s) { var t = String(s || '').trim(); return t ? liveTitleCaseWords(t.replace(/_/g, ' ').toLowerCase()) : ''; }

/* ---- Filter field definitions ---- */
var CRM_F = {
  q: { type: 'text', label: 'Search' },
  stage: { type: 'multi', label: 'Stage' },
  referral: { type: 'multi', label: 'Referral Partner' },
  state: { type: 'multi', label: 'State' },
  lender: { type: 'multi', label: 'Lender' },
  purpose: { type: 'multi', label: 'Loan Purpose' },
  occupancy: { type: 'multi', label: 'Occupancy' },
  loanType: { type: 'multi', label: 'Loan Type' },
  status: { type: 'multi', label: 'Status' },
  rate: { type: 'range', label: 'Interest Rate', unit: '%', step: '0.125', ph: ['Min %', 'Max %'] },
  fico: { type: 'range', label: 'FICO', step: '1', ph: ['Min', 'Max'] },
  count: { type: 'range', label: 'Number Of Loans', step: '1', ph: ['Min', 'Max'] },
  construction: { type: 'tri', label: 'Construction Loan' },
  doctor: { type: 'tri', label: 'Doctor Loan' },
  hasEmail: { type: 'tri', label: 'Has Email' },
  touch: { type: 'select', label: 'Last Touch', opts: [['', 'Any'], ['cold', 'Going Cold (60+ Days)'], ['d30', 'No Touch In 30+ Days'], ['d90', 'No Touch In 90+ Days'], ['r30', 'Touched In Last 30 Days'], ['never', 'Never Touched']] },
  close: { type: 'date', label: 'Closing Date' }
};
function crmListKey() { return 'board:' + LIVE.boardTab; }
function crmFields(lk) {
  if (lk === 'partners') return ['q', 'status', 'touch', 'count', 'close', 'hasEmail'];
  if (lk === 'board:referrals') return ['q', 'count', 'close', 'hasEmail'];
  if (lk === 'clients') return ['q', 'referral', 'state', 'lender', 'purpose', 'occupancy', 'loanType', 'rate', 'fico', 'construction', 'doctor', 'close', 'hasEmail'];
  return ['q', 'stage', 'referral', 'state', 'lender', 'purpose', 'occupancy', 'loanType', 'rate', 'fico', 'construction', 'doctor', 'close', 'hasEmail'];
}
function crmCloseLabel(lk) {
  if (lk === 'partners' || lk === 'board:referrals') return 'Last Close';
  if (lk === 'board:closed' || lk === 'clients') return 'Closing Date';
  return 'Est. Closing';
}
function crmCanBroadcast(lk) { return lk !== 'board:dead'; }
function crmListLabel(lk) {
  if (lk === 'clients') return 'Past Clients';
  if (lk === 'partners') return 'Referral Partners';
  return LIVE_TAB_LABELS[lk.slice(6)] || 'Pipeline';
}

/* ---- State (filters persisted per list in localStorage; selection in memory) ---- */
function crmSt(lk) {
  if (!CRM.st[lk]) {
    var f = {};
    try { f = JSON.parse(localStorage.getItem('mp_crm_filters_v1:' + lk) || '{}') || {}; } catch (_) { f = {}; }
    CRM.st[lk] = { f: f, sel: {}, includeCo: true };
  }
  return CRM.st[lk];
}
function crmSave(lk) { try { localStorage.setItem('mp_crm_filters_v1:' + lk, JSON.stringify(crmSt(lk).f)); } catch (_) {} }

/* ---- Row models ---- */
function crmSource(lk) {
  if (lk === 'clients') return (LIVE_OUTLOOK.clients && LIVE_OUTLOOK.clients.clients) || [];
  if (lk === 'partners') return (LIVE_OUTLOOK.partners && LIVE_OUTLOOK.partners.partners) || [];
  var p = LIVE.tablePayload || {};
  return lk === 'board:referrals' ? (p.partners || []) : (p.loans || []);
}
function crmModels(lk) {
  var src = crmSource(lk);
  if (CRM.cache && CRM.cache.lk === lk && CRM.cache.src === src && CRM.cache.n === src.length) return CRM.cache.models;
  var models = src.map(function (r, i) { return crmModel(lk, r, i); });
  CRM.cache = { lk: lk, src: src, n: src.length, models: models };
  return models;
}
function crmModel(lk, r, i) {
  var m = { raw: r, i: i };
  if (lk === 'partners' || lk === 'board:referrals') {
    var nm = String((lk === 'partners' ? r.name : r.partner_name) || '').trim();
    var sum = lk === 'partners' ? r : (liveFindPartnerSummary(nm) || {});
    m.key = 'p:' + nm.toLowerCase();
    m.name = nm; m.partnerName = nm;
    m.email = String(sum.email || '').trim(); m.coEmail = '';
    m.company = sum.company || '';
    m.status = lk === 'partners' ? (r.status || '') : (sum.status || '');
    m.count = Number(r.closed_count) || 0;
    m.close = r.last_closing_date ? String(r.last_closing_date).slice(0, 10) : '';
    m.touchDays = sum.last_touch ? liveDaysAgo(sum.last_touch) : null;
    m.text = [nm, m.company, m.email, (r.alias_names || []).join(' ')].join(' ').toLowerCase();
    return m;
  }
  if (lk === 'clients') {
    m.key = 'c:' + r.id;
    m.name = r.name || '';
    m.email = String(r.email || '').trim(); m.coEmail = String(r.co_email || '').trim();
    m.loanId = r.loan_id || null;
    m.rate = r.interest_rate != null ? Number(r.interest_rate) : null;
    m.fico = r.fico != null ? Number(r.fico) : null;
    m.construction = r.construction_loan; m.doctor = r.doctor_loan;
    m.state = r.state_code || '';
    m.lender = r.lender || ''; m.purpose = crmTitle(r.loan_purpose); m.occupancy = r.occupancy_type || '';
    m.loanType = crmTitle(r.mortgage_type); m.referral = r.referral_contact || '';
    m.close = r.closing_date ? String(r.closing_date).slice(0, 10) : '';
    m.text = [m.name, m.email, m.coEmail, m.referral, m.lender, m.state, r.property_city].join(' ').toLowerCase();
    return m;
  }
  var tab = lk.slice(6);
  var manual = liveCurrentBoardTab(r);
  m.key = r.id && r.source !== 'voucher' ? 'l:' + r.id : 'v:' + r.voucher_id;
  m.name = liveHouseholdName(r) || '';
  m.email = String(r.borrower_email || '').trim(); m.coEmail = String(r.co_borrower_email || '').trim();
  m.loanId = r.id && r.source !== 'voucher' ? r.id : null;
  m.rate = r.interest_rate != null ? Number(r.interest_rate) : null;
  m.fico = r.fico != null ? Number(r.fico) : null;
  m.construction = r.construction_loan; m.doctor = r.doctor_loan;
  m.state = r.state_code || crmState2(r.property_state);
  m.lender = r.lender || ''; m.purpose = crmTitle(r.loan_purpose); m.occupancy = r.occupancy_type || '';
  m.loanType = crmTitle(r.mortgage_type); m.referral = r.referral_name || '';
  m.stage = manual ? (LIVE_TAB_LABELS[manual] || manual) : liveTitleCaseStage(r.stage);
  m.close = tab === 'closed' ? (r.closing_date ? String(r.closing_date).slice(0, 10) : '') : (r.est_closing_date ? String(r.est_closing_date).slice(0, 10) : '');
  m.dead = tab === 'dead' || String(r.board_tab || '').toLowerCase() === 'dead';
  m.text = [m.name, m.email, m.coEmail, m.referral, r.referral_company, m.lender, r.property_address, r.property_city, m.state, r.arive_loan_id, r.borrower_phone].join(' ').toLowerCase();
  return m;
}

/* ---- Matching ---- */
function crmActive(f, k) {
  var v = f[k], d = CRM_F[k];
  if (!d || v == null) return false;
  if (d.type === 'multi') return Array.isArray(v) && v.length > 0;
  if (d.type === 'range' || d.type === 'date') return !!(v && ((v.min !== '' && v.min != null) || (v.max !== '' && v.max != null)));
  return String(v) !== '';
}
function crmMatch(m, f, fields) {
  for (var i = 0; i < fields.length; i++) {
    var k = fields[i];
    if (!crmActive(f, k)) continue;
    var d = CRM_F[k], v = f[k];
    if (k === 'q') {
      var toks = String(v).toLowerCase().split(/\s+/).filter(Boolean);
      for (var t = 0; t < toks.length; t++) if (m.text.indexOf(toks[t]) < 0) return false;
    } else if (d.type === 'multi') {
      var val = m[k] == null ? '' : String(m[k]);
      if (v.indexOf(val) < 0) return false;
    } else if (d.type === 'range') {
      var n = m[k];
      if (n == null || isNaN(n)) return false;
      if (v.min !== '' && v.min != null && n < Number(v.min)) return false;
      if (v.max !== '' && v.max != null && n > Number(v.max)) return false;
    } else if (d.type === 'date') {
      var dt = m.close || '';
      if (!dt) return false;
      if (v.min && dt < v.min) return false;
      if (v.max && dt > v.max) return false;
    } else if (k === 'hasEmail') {
      var has = !!(m.email || m.coEmail);
      if ((v === '1') !== has) return false;
    } else if (d.type === 'tri') {
      var yes = m[k] === 1;
      if ((v === '1') !== yes) return false;
    } else if (k === 'touch') {
      var dd = m.touchDays;
      if (v === 'never' && dd != null) return false;
      if (v === 'cold' && !(dd == null || dd > 60)) return false;
      if (v === 'd30' && !(dd == null || dd >= 30)) return false;
      if (v === 'd90' && !(dd == null || dd >= 90)) return false;
      if (v === 'r30' && !(dd != null && dd < 30)) return false;
    }
  }
  return true;
}
function crmFiltered(lk) {
  var st = crmSt(lk), fields = crmFields(lk);
  return crmModels(lk).filter(function (m) { return crmMatch(m, st.f, fields); });
}

/* ---- Filter bar ---- */
function crmRelevant(lk, k, models) {
  var d = CRM_F[k];
  if (k === 'q' || k === 'hasEmail') return true;
  if (crmActive(crmSt(lk).f, k)) return true;
  if (d.type === 'multi') { var seen = {}; var n = 0; for (var i = 0; i < models.length; i++) { var v = models[i][k]; if (v && !seen[v]) { seen[v] = 1; n++; } } return n >= 1 && !(n === 1 && models.every(function (x) { return x[k]; })); }
  if (d.type === 'date') return models.some(function (x) { return x.close; });
  if (k === 'touch') return true;
  if (d.type === 'tri') return models.some(function (x) { return x[k] === 1; });
  return models.some(function (x) { return x[k] != null && !isNaN(x[k]); });
}
function crmOptions(models, k) {
  var c = {}; var blank = 0;
  models.forEach(function (m) { var v = m[k]; if (v) c[v] = (c[v] || 0) + 1; else blank++; });
  var out = Object.keys(c).sort(function (a, b) { return k === 'stage' ? 0 : a.localeCompare(b); }).map(function (v) { return [v, v, c[v]]; });
  if (blank && out.length) out.push(['', '(None)', blank]);
  return out;
}
function crmBarHtml(lk) {
  var st = crmSt(lk), f = st.f, models = crmModels(lk);
  var fields = crmFields(lk).filter(function (k) { return crmRelevant(lk, k, models); });
  var ctl = fields.map(function (k) {
    var d = CRM_F[k], v = f[k];
    if (k === 'q') return '<input type="search" class="crm-q ld-search" data-crm-list="' + esc(lk) + '" data-crm-f="q" placeholder="' + esc(lk === 'partners' || lk === 'board:referrals' ? 'Filter By Name / Company…' : 'Filter This List…') + '" value="' + esc(v || '') + '" autocomplete="off" aria-label="Filter This List">';
    if (d.type === 'multi') {
      var opts = crmOptions(models, k);
      var sel = Array.isArray(v) ? v : [];
      return '<details class="crm-dd" data-crm-dd="' + k + '"><summary>' + esc(d.label) + (sel.length ? ' <b>(' + sel.length + ')</b>' : '') + '</summary><div class="crm-dd-menu">' +
        (opts.length > 8 ? '<input type="search" class="crm-dd-find" placeholder="Find…" aria-label="Find ' + esc(d.label) + '">' : '') +
        opts.map(function (o) {
          return '<label class="crm-dd-opt" data-crm-name="' + esc(String(o[1]).toLowerCase()) + '"><input type="checkbox" data-crm-list="' + esc(lk) + '" data-crm-f="' + k + '" value="' + esc(o[0]) + '"' + (sel.indexOf(o[0]) >= 0 ? ' checked' : '') + '> <span>' + esc(o[1]) + '</span> <i>' + o[2] + '</i></label>';
        }).join('') + '</div></details>';
    }
    if (d.type === 'range') {
      var r = v || {};
      return '<span class="crm-rng"><span>' + esc(d.label) + (d.unit ? ' (' + d.unit + ')' : '') + '</span><input type="number" inputmode="decimal" step="' + d.step + '" data-crm-list="' + esc(lk) + '" data-crm-f="' + k + '" data-crm-b="min" placeholder="' + d.ph[0] + '" value="' + esc(r.min == null ? '' : r.min) + '" aria-label="' + esc(d.label) + ' Minimum"><b>–</b><input type="number" inputmode="decimal" step="' + d.step + '" data-crm-list="' + esc(lk) + '" data-crm-f="' + k + '" data-crm-b="max" placeholder="' + d.ph[1] + '" value="' + esc(r.max == null ? '' : r.max) + '" aria-label="' + esc(d.label) + ' Maximum"></span>';
    }
    if (d.type === 'date') {
      var dr = v || {};
      return '<span class="crm-rng crm-dt"><span>' + esc(crmCloseLabel(lk)) + '</span><input type="date" data-crm-list="' + esc(lk) + '" data-crm-f="close" data-crm-b="min" value="' + esc(dr.min || '') + '" aria-label="' + esc(crmCloseLabel(lk)) + ' From"><b>–</b><input type="date" data-crm-list="' + esc(lk) + '" data-crm-f="close" data-crm-b="max" value="' + esc(dr.max || '') + '" aria-label="' + esc(crmCloseLabel(lk)) + ' To"></span>';
    }
    var o2 = d.type === 'tri' ? [['', 'Any'], ['1', 'Yes'], ['0', 'No']] : d.opts;
    return '<label class="crm-sel"><span>' + esc(d.label) + '</span><select data-crm-list="' + esc(lk) + '" data-crm-f="' + k + '">' + o2.map(function (o) { return '<option value="' + o[0] + '"' + (String(v || '') === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
  }).join('');
  return '<div class="crm-bar" data-crm-list="' + esc(lk) + '"><div class="crm-ctl">' + ctl + '</div><div class="crm-foot" id="crmFoot">' + crmFootHtml(lk) + '</div></div>';
}
function crmChipLabel(lk, k, v) {
  var d = CRM_F[k];
  var fmt = function (x) { return k === 'rate' ? Number(x).toString() + '%' : (d.type === 'date' ? liveFormatDate(x) : String(x)); };
  if (k === 'q') return 'Search: “' + v + '”';
  if (d.type === 'multi') return d.label + ': ' + v.map(function (x) { return x || '(None)'; }).join(', ');
  if (d.type === 'range' || d.type === 'date') {
    var lab = d.type === 'date' ? crmCloseLabel(lk) : d.label;
    var hasMin = v.min !== '' && v.min != null, hasMax = v.max !== '' && v.max != null;
    if (hasMin && hasMax) return lab + ' ' + fmt(v.min) + ' – ' + fmt(v.max);
    return lab + (hasMin ? (d.type === 'date' ? ' From ' : ' ≥ ') + fmt(v.min) : (d.type === 'date' ? ' Through ' : ' ≤ ') + fmt(v.max));
  }
  if (d.type === 'tri') return d.label + ': ' + (v === '1' ? 'Yes' : 'No');
  return d.label + ': ' + ((d.opts.filter(function (o) { return o[0] === v; })[0] || [0, v])[1]);
}
function crmFootHtml(lk) {
  var st = crmSt(lk), f = st.f;
  var all = crmModels(lk), shown = crmFiltered(lk);
  var shownN = shown.length, allN = all.length;
  if (lk === 'board:closed' && !LIVE.closedShowAll && shownN > LIVE_CLOSED_PAGE) shownN = LIVE_CLOSED_PAGE;
  var chips = crmFields(lk).filter(function (k) { return crmActive(f, k); }).map(function (k) {
    return '<span class="crm-chip">' + esc(crmChipLabel(lk, k, f[k])) + '<button type="button" data-crm-chip="' + k + '" data-crm-list="' + esc(lk) + '" aria-label="Remove ' + esc(CRM_F[k].label) + ' Filter">×</button></span>';
  });
  var selN = shown.filter(function (m) { return st.sel[m.key]; }).length;
  var canB = crmCanBroadcast(lk);
  return '<div class="crm-chips">' + (chips.length ? chips.join('') + '<button type="button" class="linkish crm-clear" data-crm-clear="' + esc(lk) + '">Clear All</button>' : '<span class="sub crm-nofilter">No Filters</span>') + '</div>' +
    '<div class="crm-right"><span class="crm-count" id="crmCount">Showing ' + shownN + ' Of ' + allN + '</span>' +
    (canB ? '<span class="crm-selcount' + (selN ? ' on' : '') + '">' + selN + ' Selected</span>' +
      '<button type="button" class="btn solid crm-bc-btn" data-crm-broadcast="' + esc(lk) + '"' + (selN ? '' : ' disabled') + ' title="' + (selN ? 'Open The BCC Email Composer For The Selected Rows' : 'Select Rows (Or Select All) First') + '">' + WE_ICON + '&nbsp;Broadcast Email</button>'
      : '<span class="sub">Dead Loans Are Never Included In Broadcasts</span>') + '</div>';
}
function crmCbCell(lk, m, tag) {
  var on = crmSt(lk).sel[m.key];
  return '<' + tag + ' class="crm-cb-cell"><input type="checkbox" class="crm-cb" data-crm-list="' + esc(lk) + '" data-crm-key="' + esc(m.key) + '"' + (on ? ' checked' : '') + ' aria-label="Select ' + esc(m.name || 'Row') + '"></' + tag + '>';
}
function crmResultsHtml(lk) {
  if (lk === 'clients') return crmClientsResultsHtml();
  if (lk === 'partners') return crmPartnersResultsHtml();
  return liveBoardResultsHtml(lk);
}
/** Re-render only the result rows + footer (the bar's inputs keep focus). */
function crmRefresh(lk) {
  var box = document.querySelector('#crmResults[data-crm-list="' + lk + '"]');
  if (!box) return;
  // Selection only applies to rows currently shown
  var st = crmSt(lk), keep = {};
  crmFiltered(lk).forEach(function (m) { if (st.sel[m.key]) keep[m.key] = 1; });
  st.sel = keep;
  box.innerHTML = crmResultsHtml(lk);
  crmSyncFoot(lk);
}
function crmSyncFoot(lk) {
  var foot = document.querySelector('.crm-bar[data-crm-list="' + lk + '"] .crm-foot');
  if (foot) foot.innerHTML = crmFootHtml(lk);
  var shown = crmFiltered(lk), st = crmSt(lk);
  var n = shown.filter(function (m) { return st.sel[m.key]; }).length;
  document.querySelectorAll('.crm-cb-all[data-crm-list="' + lk + '"]').forEach(function (h) {
    h.checked = n > 0 && n === shown.length; h.indeterminate = n > 0 && n < shown.length;
  });
}
function crmRebuildBar(lk) {
  var bar = document.querySelector('.crm-bar[data-crm-list="' + lk + '"]');
  if (bar) { var tmp = document.createElement('div'); tmp.innerHTML = crmBarHtml(lk); bar.replaceWith(tmp.firstChild); }
  crmRefresh(lk);
}
function crmSetFromInput(el) {
  var lk = el.getAttribute('data-crm-list'), k = el.getAttribute('data-crm-f'), b = el.getAttribute('data-crm-b');
  var st = crmSt(lk), d = CRM_F[k];
  if (!d) return lk;
  if (d.type === 'multi') {
    var cur = Array.isArray(st.f[k]) ? st.f[k].slice() : [];
    var i = cur.indexOf(el.value);
    if (el.checked && i < 0) cur.push(el.value);
    if (!el.checked && i >= 0) cur.splice(i, 1);
    st.f[k] = cur;
    var sum = el.closest('details') && el.closest('details').querySelector('summary');
    if (sum) sum.innerHTML = esc(d.label) + (cur.length ? ' <b>(' + cur.length + ')</b>' : '');
  } else if (b) {
    var r = st.f[k] && typeof st.f[k] === 'object' ? st.f[k] : {};
    r[b] = el.value;
    st.f[k] = r;
  } else st.f[k] = el.value;
  crmSave(lk);
  return lk;
}
document.addEventListener('input', function (e) {
  var el = e.target;
  if (el && el.classList && el.classList.contains('crm-dd-find')) {
    var q = el.value.toLowerCase();
    el.parentNode.querySelectorAll('.crm-dd-opt').forEach(function (o) { o.hidden = q && o.getAttribute('data-crm-name').indexOf(q) < 0; });
    return;
  }
  if (!el || !el.getAttribute || !el.getAttribute('data-crm-f') || el.type === 'checkbox') return;
  var lk = crmSetFromInput(el);
  clearTimeout(CRM.timer);
  CRM.timer = setTimeout(function () { crmRefresh(lk); }, 180);
});
document.addEventListener('change', function (e) {
  var el = e.target;
  if (!el || !el.getAttribute) return;
  if (el.getAttribute('data-crm-f')) {
    if (el.type !== 'checkbox' && el.tagName !== 'SELECT' && el.type !== 'date') return;
    crmRefresh(crmSetFromInput(el));
    return;
  }
  if (el.classList.contains('crm-cb')) {
    var lk = el.getAttribute('data-crm-list'), st = crmSt(lk), key = el.getAttribute('data-crm-key');
    if (el.checked) st.sel[key] = 1; else delete st.sel[key];
    crmSyncFoot(lk);
    return;
  }
  if (el.classList.contains('crm-cb-all')) {
    var lk2 = el.getAttribute('data-crm-list'), st2 = crmSt(lk2);
    crmFiltered(lk2).forEach(function (m) { if (el.checked) st2.sel[m.key] = 1; else delete st2.sel[m.key]; });
    document.querySelectorAll('.crm-cb[data-crm-list="' + lk2 + '"]').forEach(function (c) { c.checked = el.checked; });
    crmSyncFoot(lk2);
  }
});
// Checkbox cells never open the row's drawer (the global [data-act] click handler runs in the bubble phase).
['click', 'dblclick'].forEach(function (type) {
  document.addEventListener(type, function (e) {
    var cell = e.target.closest && e.target.closest('.crm-cb-cell');
    if (!cell) return;
    e.stopPropagation();
    if (type === 'click' && e.target === cell) { var cb = cell.querySelector('input[type=checkbox]'); if (cb) cb.click(); }
  }, true);
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Enter' && e.target && e.target.classList && (e.target.classList.contains('crm-cb') || e.target.classList.contains('crm-cb-all'))) { e.stopPropagation(); e.preventDefault(); e.target.click(); return; }
  // div role=button partner rows: Enter / Space open the drawer like the old <button> rows
  if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('div.partner-row[role="button"]')) { e.preventDefault(); e.target.click(); }
}, true);
document.addEventListener('click', function (e) {
  var t = e.target.closest && e.target.closest('[data-crm-chip],[data-crm-clear],[data-crm-broadcast]');
  if (!t) return;
  e.preventDefault(); e.stopPropagation();
  if (t.hasAttribute('data-crm-broadcast')) { crmOpenBroadcast(t.getAttribute('data-crm-broadcast')); return; }
  var lk = t.getAttribute('data-crm-list') || t.getAttribute('data-crm-clear');
  var st = crmSt(lk);
  if (t.hasAttribute('data-crm-clear')) st.f = {}; else delete st.f[t.getAttribute('data-crm-chip')];
  crmSave(lk);
  crmRebuildBar(lk);
});
// Close an open filter dropdown when clicking elsewhere
document.addEventListener('click', function (e) {
  document.querySelectorAll('details.crm-dd[open]').forEach(function (d) { if (!d.contains(e.target)) d.removeAttribute('open'); });
});

/* ---- Broadcast Email (BCC) ---- */
var BC = null;
function crmEnc(s) { return encodeURIComponent(String(s || '').replace(/\r\n|\r|\n/g, '\r\n')); }
function crmEncAddr(a) { return encodeURIComponent(String(a || '').trim()).replace(/%40/g, '@'); }
/** mailto:<to>?bcc=a@x.com,b@y.com&subject=…&body=… (RFC 6068: commas between addresses, CRLF as %0D%0A). */
function crmMailtoHref(to, bcc, subject, body) {
  var q = [];
  if (bcc && bcc.length) q.push('bcc=' + bcc.map(crmEncAddr).join(','));
  if (subject) q.push('subject=' + crmEnc(subject));
  if (body) q.push('body=' + crmEnc(body));
  return 'mailto:' + [].concat(to || []).map(crmEncAddr).join(',') + (q.length ? '?' + q.join('&') : '');
}
var CRM_EMAIL_RE = /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[A-Za-z]{2,}$/;
/** Recipients for the selected rows: dedupe, optional co-borrower, skip no-email / Dead / team addresses. */
function crmRecipients(models, includeCo) {
  var seen = {}, emails = [], skipped = [], dead = 0, dupes = 0, team = 0, coAdded = 0, invalid = 0;
  var loanIds = [], partners = [];
  models.forEach(function (m) {
    if (m.dead) { dead++; return; }
    var cands = [m.email];
    if (includeCo && m.coEmail) cands.push(m.coEmail);
    var got = 0;
    cands.forEach(function (e, idx) {
      e = String(e || '').trim();
      if (!e) return;
      if (!CRM_EMAIL_RE.test(e)) { invalid++; return; }
      var k = e.toLowerCase();
      if (/@{{INTERNAL_DOMAIN_RE}}$/.test(k)) { team++; return; }
      if (seen[k]) { dupes++; got++; return; }
      seen[k] = 1; emails.push(e); got++;
      if (idx === 1) coAdded++;
    });
    if (!got) skipped.push(m.name || 'Unnamed');
    else {
      if (m.loanId) loanIds.push(m.loanId);
      if (m.partnerName) partners.push(m.partnerName);
    }
  });
  return { emails: emails, skipped: skipped, dead: dead, dupes: dupes, team: team, coAdded: coAdded, invalid: invalid, loanIds: loanIds, partners: partners };
}
/** Split into Outlook-safe batches: ≤ CRM_BATCH recipients and ≤ CRM_URL_MAX characters per link. */
function crmBatches(emails, subject, body) {
  var withBody = crmMailtoHref(CRM_ME, [], subject, body).length;
  // Keep the body in the link only if a full batch (up to CRM_BATCH addresses) still fits under CRM_URL_MAX;
  // otherwise leave it out (Copy Body + paste) instead of splitting into many tiny batches.
  var per = Math.min(emails.length || 1, CRM_BATCH);
  var avg = emails.length ? emails.reduce(function (a, e) { return a + crmEncAddr(e).length + 1; }, 0) / emails.length : 30;
  var bodyInLink = !!body && withBody + 5 + Math.ceil(avg * per) <= CRM_URL_MAX;
  var base = (bodyInLink ? withBody : crmMailtoHref(CRM_ME, [], subject, '').length) + 5; // + "?bcc=" / "&bcc="
  var out = [], cur = [], len = base;
  emails.forEach(function (e) {
    var add = crmEncAddr(e).length + (cur.length ? 1 : 0);
    if (cur.length && (cur.length >= CRM_BATCH || len + add > CRM_URL_MAX)) { out.push(cur); cur = []; len = base; add = crmEncAddr(e).length; }
    cur.push(e); len += add;
  });
  if (cur.length) out.push(cur);
  return { batches: out, bodyInLink: bodyInLink, hrefs: out.map(function (b) { return crmMailtoHref(CRM_ME, b, subject, bodyInLink ? body : ''); }) };
}
function crmOpenBroadcast(lk) {
  var st = crmSt(lk);
  var models = crmFiltered(lk).filter(function (m) { return st.sel[m.key]; });
  if (!models.length) { toast('Select At Least One Row First'); return; }
  var isP = lk === 'partners' || lk === 'board:referrals';
  var go = function () { crmShowBroadcast(lk, models, isP); };
  // Referral Partners board tab: partner emails live on the Partners list
  if (lk === 'board:referrals' && !(LIVE_OUTLOOK.partners && LIVE_OUTLOOK.partners.partners)) {
    api('/api/outlook/partners').then(function (d) { LIVE_OUTLOOK.partners = d; CRM.cache = null; models = crmFiltered(lk).filter(function (m) { return st.sel[m.key]; }); go(); }).catch(function () { go(); });
  } else go();
}
function crmShowBroadcast(lk, models, isP) {
  if (!SENDAS.data && !crmShowBroadcast._tried) { crmShowBroadcast._tried = true; liveSendAsLoad().catch(function () {}).then(function () { crmShowBroadcast(lk, models, isP); }); return; }
  crmCloseBroadcast();
  CRM_ME = liveSendAsCurrent().email || CRM_ME;
  var st = crmSt(lk);
  var hasCo = models.some(function (m) { return m.coEmail; });
  BC = { lk: lk, models: models, includeCo: st.includeCo !== false, logged: false, isP: isP };
  var wrap = document.createElement('div');
  wrap.id = 'bcModal'; wrap.className = 'tx-overlay';
  wrap.innerHTML = '<div class="tx-modal bc-modal" role="dialog" aria-modal="true" aria-labelledby="bcTitle">' +
    '<div class="dr-h"><div><h2 id="bcTitle">Broadcast Email</h2><p>' + esc(crmListLabel(lk)) + ' · ' + models.length + ' Selected · Everyone In BCC</p></div><button type="button" class="btn quiet" id="bcClose">Close</button></div>' +
    liveSendAsHtml('bc') +
    '<div class="bc-sum" id="bcSum"></div>' +
    (hasCo && !isP ? '<label class="tx-to-opt bc-co"><input type="checkbox" id="bcCo"' + (BC.includeCo ? ' checked' : '') + '> <b>Include Co-Borrower Emails</b> <span class="sub">When Known</span></label>' : '') +
    '<label class="fld"><span>Subject</span><input type="text" id="bcSubject" maxlength="200" autocomplete="off" placeholder="e.g. Rates Have Dropped — Worth A Quick Look?"></label>' +
    '<label class="fld"><span>Body <span class="sub" style="display:inline" id="bcCount"></span></span><textarea id="bcBody" rows="8" maxlength="6000" placeholder="Hi there,&#10;&#10;…&#10;&#10;' + esc(liveSendAsCurrent().closing) + '"></textarea></label>' +
    '<p class="bc-note"><b>Same Message For Everyone:</b> it goes out BCC, so the body can’t be personalized per person ([First Name] won’t be filled in). Use a general greeting like “Hi there,”. For a personal note to one client, use Write Email instead.</p>' +
    '<p class="bc-warn" id="bcWarn" hidden></p>' +
    '<h3 class="bc-h">Open In Outlook</h3><div id="bcBatches" class="bc-batches"></div>' +
    '<div class="acts tx-acts"><button type="button" class="btn" id="bcCopyBcc">Copy BCC List</button><button type="button" class="btn quiet" id="bcCopySubj">Copy Subject</button><button type="button" class="btn quiet" id="bcCopyBody">Copy Body</button><button type="button" class="btn ma-draft" id="bcDraft" title="One Draft With Everyone In BCC, In The Send As Mailbox’s Drafts Folder. Never Sends.">' + WE_ICON + '&nbsp;Create Outlook Draft (All In BCC)</button><button type="button" class="btn quiet" id="bcCancel">Cancel</button></div>' +
    liveSigBoxHtml('bc') +
    '<p class="sub tx-hint">Each button opens a new Outlook email with <b id="bcMe">' + esc(CRM_ME) + '</b> in To and the recipients in BCC. Nothing is sent until you press Send in Outlook. Up to ' + CRM_BATCH + ' recipients per email (fewer when needed to keep each link under ' + CRM_URL_MAX.toLocaleString('en-US') + ' characters). Logged as <b>Broadcast Started</b> on each selected ' + (isP ? 'partner' : 'loan') + ' (we can’t confirm it was sent).</p>' +
    '</div>';
  document.body.appendChild(wrap);
  var subj = document.getElementById('bcSubject'), body = document.getElementById('bcBody');
  var sa = liveSendAsWire(wrap, 'bc', function (snd, why) {
    if (!why) {
      CRM_ME = snd.email; var me = document.getElementById('bcMe'); if (me) me.textContent = snd.email;
      body.setAttribute('placeholder', 'Hi there,\n\n…\n\n' + snd.closing);
      if (body.value) body.value = liveSwapClosing(body.value, snd);
      toast('Sending As ' + snd.first);
    }
    sync();
  });
  function fullBody() { return body.value.trim() ? liveEmailWithSig(body.value, sa.sender(), sa.incSig()).text : ''; }
  function sync() {
    var r = crmRecipients(BC.models, BC.includeCo);
    BC.r = r;
    var parts = ['<b>' + r.emails.length + ' Recipient' + (r.emails.length === 1 ? '' : 's') + '</b> From ' + BC.models.length + ' Selected'];
    if (r.coAdded) parts.push(r.coAdded + ' Co-Borrower Email' + (r.coAdded === 1 ? '' : 's') + ' Included');
    if (r.dupes) parts.push(r.dupes + ' Duplicate' + (r.dupes === 1 ? '' : 's') + ' Removed');
    if (r.team) parts.push(r.team + ' Team Address' + (r.team === 1 ? '' : 'es') + ' Left Out');
    if (r.invalid) parts.push(r.invalid + ' Invalid Address' + (r.invalid === 1 ? '' : 'es') + ' Left Out');
    if (r.dead) parts.push(r.dead + ' Dead Loan' + (r.dead === 1 ? '' : 's') + ' Excluded');
    var sk = r.skipped.length ? '<div class="bc-skip"><b>' + r.skipped.length + ' Skipped (No Email On File):</b> ' + esc(r.skipped.slice(0, 12).join(', ')) + (r.skipped.length > 12 ? ' and ' + (r.skipped.length - 12) + ' more' : '') + '</div>' : '';
    document.getElementById('bcSum').innerHTML = '<div>' + parts.join(' · ') + '</div>' + sk;
    var bt = crmBatches(r.emails, subj.value, fullBody());
    BC.bt = bt;
    var n = bt.batches.length;
    document.getElementById('bcBatches').innerHTML = n ? bt.batches.map(function (b, i) {
      return '<div class="bc-batch"><a class="btn solid bc-open" data-bc-i="' + i + '" href="' + esc(bt.hrefs[i]) + '">' + WE_ICON + '&nbsp;' + (n === 1 ? 'Open In Outlook' : 'Open Batch ' + (i + 1) + ' Of ' + n) + '</a>' +
        '<span class="sub">' + b.length + ' Recipient' + (b.length === 1 ? '' : 's') + ' · ' + bt.hrefs[i].length.toLocaleString('en-US') + ' Characters</span>' +
        (n > 1 ? '<button type="button" class="linkish" data-bc-copy="' + i + '">Copy Batch ' + (i + 1) + ' BCC</button>' : '') + '</div>';
    }).join('') : '<p class="sub">No Recipients With An Email Address.</p>';
    var warn = [];
    if (/\[First Name/i.test(body.value) || /\[First Name/i.test(subj.value)) warn.push('[First Name] can’t be filled in for a BCC broadcast; it would go out as typed.');
    if (body.value && !bt.bodyInLink) warn.push('The body is too long to fit in an Outlook link. Each batch opens with To, BCC and Subject; click Copy Body and paste it into each email.');
    var w = document.getElementById('bcWarn'); w.hidden = !warn.length; w.textContent = warn.join(' ');
    document.getElementById('bcCount').textContent = '· ' + body.value.length + ' Characters';
  }
  BC.sync = sync;
  sync();
  subj.addEventListener('input', sync); body.addEventListener('input', sync);
  var co = document.getElementById('bcCo');
  if (co) co.onchange = function () { BC.includeCo = co.checked; st.includeCo = co.checked; sync(); };
  function logStart(how) {
    if (!BC || BC.logged || !BC.r) return;
    var r = BC.r;
    if (!r.loanIds.length && !r.partners.length) return;
    BC.logged = true;
    api('/api/crm/broadcast-started', { method: 'POST', body: JSON.stringify({ loan_ids: r.loanIds, partner_names: r.partners, subject: subj.value, recipients: r.emails.length, batches: BC.bt ? BC.bt.batches.length : 1, how: how }) })
      .then(function (res) {
        toast('Broadcast Started · Logged On ' + ((res.loans_logged || 0) + (res.partners_logged || 0)) + ' ' + (BC && BC.isP ? 'Partner' : 'Loan') + ((res.loans_logged || 0) + (res.partners_logged || 0) === 1 ? '' : 's'));
        if (LIVE.tablePayload && LIVE.tablePayload.loans && res.loans_logged) {
          var ids = {}; r.loanIds.forEach(function (x) { ids[x] = 1; });
          LIVE.tablePayload.loans.forEach(function (l) { if (ids[l.id]) { l.last_action = 'Broadcast Started'; l.last_action_at = res.last_action_at; } });
          if (S.tab === 'loans') { try { crmRefresh(crmListKey()); } catch (_) {} }
        }
      }).catch(function (e) { if (BC) BC.logged = false; toast('Could Not Log Broadcast: ' + (e.message || 'Error')); });
  }
  wrap.addEventListener('click', function (e) {
    var o = e.target.closest('.bc-open');
    if (o) { sync(); var i = Number(o.getAttribute('data-bc-i')); if (BC.bt && BC.bt.hrefs[i]) o.setAttribute('href', BC.bt.hrefs[i]); o.classList.add('bc-done'); logStart('open'); return; }
    var c = e.target.closest('[data-bc-copy]');
    if (c) { var b = BC.bt.batches[Number(c.getAttribute('data-bc-copy'))] || []; liveTxCopy(b.join('; ')).then(function () { toast('Batch BCC Copied (' + b.length + ')'); }); logStart('copy'); }
  });
  document.getElementById('bcCopyBcc').onclick = function () { var all = (BC.r && BC.r.emails) || []; liveTxCopy(all.join('; ')).then(function () { toast('BCC List Copied (' + all.length + ')'); }); logStart('copy'); };
  document.getElementById('bcCopySubj').onclick = function () { liveTxCopy(subj.value).then(function () { toast('Subject Copied'); }); };
  document.getElementById('bcCopyBody').onclick = function () { var e2 = liveEmailWithSig(body.value, sa.sender(), sa.incSig()); liveCopyRich(e2.html, e2.text).then(function () { toast('Body Copied' + (sa.incSig() && sa.sender().signature && sa.sender().signature.html ? ' (With Signature)' : '')); }); };
  document.getElementById('bcDraft').onclick = function () {
    var all = (BC.r && BC.r.emails) || [], s2 = sa.sender();
    if (!all.length) { toast('No Recipients With An Email Address'); return; }
    if (!body.value.trim()) { toast('Write The Body First'); body.focus(); return; }
    if (all.length > 450) { toast('Too Many Recipients For One Draft (Max 450). Use The Batches.'); return; }
    liveCreateGraphDraft({ sender: s2.key, to: [s2.email], bcc: all, subject: subj.value, bodyHtml: '<div style="font-family:Aptos,Calibri,Arial,sans-serif;font-size:11pt;color:#000000;">' + liveEmailBodyHtml(body.value) + '</div>', includeSignature: sa.incSig() }, function () { logStart('draft'); }).catch(function () {});
  };
  document.getElementById('bcClose').onclick = crmCloseBroadcast;
  document.getElementById('bcCancel').onclick = crmCloseBroadcast;
  wrap.addEventListener('mousedown', function (e) { if (e.target === wrap) crmCloseBroadcast(); });
  setTimeout(function () { subj.focus(); }, 0);
}
function crmCloseBroadcast() { var m = document.getElementById('bcModal'); if (m) m.remove(); BC = null; }

/* ---- Send As + signatures (the server enforces who may write as whom; see src/senders.js) ---- */
var SENDAS = { data: null, p: null };
var SENDAS_LS = 'mp_send_as_v1', INCSIG_LS = 'mp_inc_sig_v1';
function liveSendAsLoad(force) {
  if (SENDAS.data && !force) return Promise.resolve(SENDAS.data);
  if (SENDAS.p && !force) return SENDAS.p;
  SENDAS.p = api('/api/email/senders').then(function (d) { SENDAS.data = d; SENDAS.p = null; return d; }, function (e) { SENDAS.p = null; throw e; });
  return SENDAS.p;
}
function liveSendAsList() { return (SENDAS.data && SENDAS.data.senders) || []; }
function liveSender(key) { var l = liveSendAsList(); for (var i = 0; i < l.length; i++) if (l[i].key === key) return l[i]; if (l[0]) return l[0];
  var me = String((typeof AUTH !== 'undefined' && AUTH && AUTH.user && AUTH.user.email) || '').toLowerCase();
  var nm = (typeof AUTH !== 'undefined' && AUTH && AUTH.user && AUTH.user.name) || me;
  return { key: 'self', name: nm, first: String(nm).split(/\s+/)[0], email: me, closing: me === '{{LO_EMAIL}}' ? '{{LO_CLOSING}}' : 'Thank you!', signature: { html: '', text: '' } }; }
function liveSendAsCurrent() {
  var l = liveSendAsList(), saved = '';
  try { saved = localStorage.getItem(SENDAS_LS) || ''; } catch (_) {}
  for (var i = 0; i < l.length; i++) if (l[i].key === saved) return l[i];
  return liveSender(SENDAS.data && SENDAS.data.default);
}
function liveSendAsRemember(key) { try { localStorage.setItem(SENDAS_LS, key); } catch (_) {} }
function liveIncSig() { try { return localStorage.getItem(INCSIG_LS) !== '0'; } catch (_) { return true; } }
function liveIsOtherMailbox(s) { var me = String((typeof AUTH !== 'undefined' && AUTH && AUTH.user && AUTH.user.email) || (SENDAS.data && SENDAS.data.user_email) || '').toLowerCase(); return !!(s && s.email && me && s.email.toLowerCase() !== me); }
/** "Hi … –" + body + closing; templates: swap the team line names for the sender and the closing (no typed name after it). */
function liveTeamNames(key) { return key === 'officer' ? ['{{LOA_FIRST}}', '{{PROC_FIRST}}'] : key === 'processor' ? ['{{LO_FIRST}}', '{{LOA_FIRST}}'] : ['{{LO_FIRST}}', '{{PROC_FIRST}}']; }
function liveSenderizeTemplate(tpl, s) {
  var t = String(tpl || '').replace(/\s+$/, '');
  if (s.key !== 'officer') {
    var n = liveTeamNames(s.key);
    t = t.replace(/\b{{LOA_FIRST}}, {{PROC_FIRST}}, and I\b/g, n[0] + ', ' + n[1] + ', and I')
      .replace(/\b{{LOA_FIRST}}, {{PROC_FIRST}} and I\b/g, n[0] + ', ' + n[1] + ' and I')
      .replace(/\b{{LOA_FIRST}} and {{PROC_FIRST}}\b/g, n[0] + ' and ' + n[1]);
  }
  return liveSwapClosing(t, s);
}
var LIVE_CLOSING_RE = /\n[ \t]*(Cheers,|Thank you!|Thank you,|Thanks!|Thanks,)[ \t]*(\n[ \t]*({{LOA_FIRST}}|{{LO_FIRST}}|{{PROC_FIRST}})( [A-Z][a-z]+)?[ \t]*)?\s*$/;
function liveSwapClosing(text, s) {
  var t = String(text || '').replace(/\s+$/, '');
  if (LIVE_CLOSING_RE.test(t)) return t.replace(LIVE_CLOSING_RE, '\n' + s.closing);
  return t + '\n\n' + s.closing;
}
/** Email text -> Outlook-friendly HTML (paragraphs, "- " bullets, clickable review link and URLs). */
function liveEmailBodyHtml(text) {
  var F = 'font-family:Aptos,Calibri,Arial,sans-serif;font-size:11pt;color:#000000;';
  var gUrl = PC_LINKS['Google Review Link'];
  var inline = function (s) {
    var h = esc(s).replace(/(https?:\/\/[^\s<]+[^\s<.,!?)])/g, '<a href="$1" style="color:#0563C1">$1</a>');
    return h.split('[CLICK HERE TO LEAVE A GOOGLE REVIEW]').join('<a href="' + esc(gUrl) + '" style="color:#0563C1">CLICK HERE TO LEAVE A GOOGLE REVIEW</a>');
  };
  return String(text || '').replace(/\r\n?/g, '\n').replace(/\s+$/, '').split(/\n\s*\n/).map(function (p) {
    var lines = p.split('\n'), out = '', buf = [], ul = [];
    var flushP = function () { if (buf.length) { out += '<p style="margin:0 0 12px 0;' + F + '">' + buf.map(inline).join('<br>') + '</p>'; buf = []; } };
    var flushU = function () { if (ul.length) { out += '<ul style="margin:0 0 12px 0;padding-left:24px;' + F + '">' + ul.map(function (x) { return '<li style="margin:0 0 4px 0;">' + inline(x) + '</li>'; }).join('') + '</ul>'; ul = []; } };
    lines.forEach(function (l) { if (/^\s*[-•*]\s+/.test(l)) { flushP(); ul.push(l.replace(/^\s*[-•*]\s+/, '')); } else { flushU(); buf.push(l); } });
    flushP(); flushU();
    return out;
  }).join('');
}
function liveEmailPlain(text) { var gUrl = PC_LINKS['Google Review Link']; return String(text || '').split('[CLICK HERE TO LEAVE A GOOGLE REVIEW]').join('CLICK HERE TO LEAVE A GOOGLE REVIEW: ' + gUrl); }
/** Full email for Copy Email / mailto: { html, text } with the sender's signature when included. */
function liveEmailWithSig(text, s, incSig) {
  var sig = (s && s.signature) || {};
  var html = '<div style="font-family:Aptos,Calibri,Arial,sans-serif;font-size:11pt;color:#000000;">' + liveEmailBodyHtml(text) + (incSig && sig.html ? '<div><br></div>' + sig.html : '') + '</div>';
  var plain = liveEmailPlain(text) + (incSig && sig.text ? '\n\n' + sig.text : '');
  return { html: html, text: plain };
}
function liveCopyRich(html, text) {
  try {
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      return navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })])
        .then(function () { return 'rich'; }, function () { return liveTxCopy(text).then(function () { return 'plain'; }); });
    }
  } catch (_) {}
  return liveTxCopy(text).then(function () { return 'plain'; });
}
function liveSigFrameHtml(s) {
  var sig = (s && s.signature) || {};
  if (!sig.html) return '<div class="sig-none">No Signature Saved For ' + esc((s && s.first) || 'This Sender') + '. <button type="button" class="linkish" data-sig-edit>Add One</button></div>';
  return '<iframe class="sig-frame" title="Signature Preview" sandbox="allow-same-origin" srcdoc="' + esc('<!DOCTYPE html><html><head><base target="_blank"><style>body{margin:8px 10px;background:#fff}</style></head><body>' + sig.html + '</body></html>') + '"></iframe>';
}
function liveSigFit(root) {
  [].forEach.call((root || document).querySelectorAll('iframe.sig-frame'), function (f) {
    var fit = function () { try { var d = f.contentDocument; if (!d || !d.body) return; d.body.style.zoom = ''; var w = f.clientWidth - 4, sw = d.documentElement.scrollWidth; if (w > 0 && sw > w) d.body.style.zoom = String(Math.max(0.5, w / sw)); f.style.height = Math.min(900, d.documentElement.scrollHeight + 4) + 'px'; } catch (_) {} };
    f.addEventListener('load', function () { fit(); setTimeout(fit, 400); setTimeout(fit, 1500); });
  });
}
/** Send As row (+ From hint) and signature box. idp = element id prefix. */
function liveSendAsHtml(idp) {
  var l = liveSendAsList(), cur = liveSendAsCurrent();
  var h = '<div class="sa-row" id="' + idp + 'Sa">';
  if (l.length > 1) {
    h += '<span class="sa-lab">Send As</span><div class="sa-seg" role="radiogroup" aria-label="Send As">' + l.map(function (s) {
      return '<button type="button" role="radio" class="sa-opt' + (s.key === cur.key ? ' on' : '') + '" aria-checked="' + (s.key === cur.key) + '" data-sa="' + esc(s.key) + '">' + esc(s.name) + '</button>';
    }).join('') + '</div>';
  } else h += '<span class="sa-lab">From</span><b class="sa-one">' + esc(cur.name) + '</b>';
  h += '<span class="sa-from" id="' + idp + 'SaFrom">' + esc(cur.email) + ' · Closing “' + esc(cur.closing) + '”</span></div>';
  h += '<p class="sa-hint" id="' + idp + 'SaHint"' + (liveIsOtherMailbox(cur) ? '' : ' hidden') + '></p>';
  return h;
}
function liveSendAsHintHtml(s) {
  return '<b>Writing As ' + esc(s.first) + ':</b> <b>Create Outlook Draft</b> puts it in ' + esc(s.first) + '’s Drafts with the right From. If you use <b>Open In Outlook</b>, Outlook uses whichever account it has selected, so switch <b>From</b> to <b>' + esc(s.email) + '</b> before you press Send. For <b>Copy Email</b>, paste into a new email from ' + esc(s.first) + '’s account.';
}
function liveSigBoxHtml(idp) {
  var cur = liveSendAsCurrent();
  return '<div class="sig-box"><div class="sig-h"><label class="sig-inc"><input type="checkbox" id="' + idp + 'IncSig"' + (liveIncSig() ? ' checked' : '') + '> <b>Include Signature</b></label>' +
    '<span class="sub" id="' + idp + 'SigWho">' + esc(cur.name) + '’s Signature · Added To Copy Email, Outlook Draft And (Short Text Version) Open In Outlook</span>' +
    '<button type="button" class="linkish" data-sig-edit>Edit Signature</button></div><div class="sig-prev" id="' + idp + 'SigPrev">' + liveSigFrameHtml(cur) + '</div>' +
    '<p class="sub sig-tip">Uncheck if Outlook already adds this signature to new emails, so it isn’t there twice.</p></div>';
}
/** Wire Send As + signature box; onChange(sender) runs after a switch. Returns { sender(), incSig() }. */
function liveSendAsWire(root, idp, onChange) {
  var cur = liveSendAsCurrent();
  var $r = function (id) { return document.getElementById(idp + id); };
  var paint = function () {
    [].forEach.call(root.querySelectorAll('[data-sa]'), function (b) { var on = b.getAttribute('data-sa') === cur.key; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    var fr = $r('SaFrom'); if (fr) fr.textContent = cur.email + ' · Closing “' + cur.closing + '”';
    var hn = $r('SaHint'); if (hn) { hn.hidden = !liveIsOtherMailbox(cur); hn.innerHTML = liveSendAsHintHtml(cur); }
    var who = $r('SigWho'); if (who) who.textContent = cur.name + '’s Signature · Added To Copy Email, Outlook Draft And (Short Text Version) Open In Outlook';
    var pv = $r('SigPrev'); if (pv) { pv.innerHTML = liveSigFrameHtml(cur); liveSigFit(pv); }
  };
  paint();
  root.addEventListener('click', function (e) {
    var b = e.target.closest('[data-sa]');
    if (b && root.contains(b)) { var k = b.getAttribute('data-sa'); if (k === cur.key) return; cur = liveSender(k); liveSendAsRemember(k); paint(); if (onChange) onChange(cur); return; }
    var se = e.target.closest('[data-sig-edit]');
    if (se && root.contains(se)) { e.preventDefault(); liveOpenSigEditor(cur.key, function () { cur = liveSender(cur.key); paint(); if (onChange) onChange(cur, 'sig'); }); }
  });
  var inc = $r('IncSig'); if (inc) inc.addEventListener('change', function () { try { localStorage.setItem(INCSIG_LS, inc.checked ? '1' : '0'); } catch (_) {} if (onChange) onChange(cur, 'inc'); });
  return { sender: function () { return cur; }, incSig: function () { var x = $r('IncSig'); return x ? x.checked : true; } };
}
/** Create Outlook Draft: stage on the server, then a popup does the one-time Microsoft consent + draft. Never sends. */
var LIVE_GD_CB = null;
window.addEventListener('message', function (e) {
  if (e.origin !== location.origin || !e.data || e.data.type !== 'pipeline-graph-draft') return;
  toast(e.data.ok ? 'Outlook Draft Created · Check Drafts' : (e.data.title || 'Draft Not Created'));
  if (e.data.ok && typeof LIVE_GD_CB === 'function') { try { LIVE_GD_CB(e.data); } catch (_) {} LIVE_GD_CB = null; }
});
function liveCreateGraphDraft(o, onDone) {
  var w = window.open('', 'pipelineOutlookDraft', 'width=640,height=720');
  if (w) { try { w.document.write('<p style="font-family:Arial,sans-serif;color:#08384F;padding:24px">Preparing The Outlook Draft…</p>'); } catch (_) {} }
  return api('/api/graph-draft', { method: 'POST', body: JSON.stringify(o) }).then(function (r) {
    LIVE_GD_CB = onDone || null;
    if (w && !w.closed) w.location.href = r.start_url; else window.open(r.start_url, 'pipelineOutlookDraft', 'width=640,height=720');
    return r;
  }).catch(function (e) { if (w && !w.closed) w.close(); toast('Draft Not Created: ' + (e.message || 'Error')); throw e; });
}
/** Edit Signature (HTML + short plain-text version), saved per sender in D1. */
function liveOpenSigEditor(key, onSaved) {
  var s = liveSender(key);
  var old = document.getElementById('sigModal'); if (old) old.remove();
  var wrap = document.createElement('div'); wrap.id = 'sigModal'; wrap.className = 'tx-overlay sig-overlay';
  var sig = s.signature || {};
  wrap.innerHTML = '<div class="tx-modal sig-modal" role="dialog" aria-modal="true" aria-labelledby="sigTitle">' +
    '<div class="dr-h"><div><h2 id="sigTitle">Signature · ' + esc(s.name) + '</h2><p>' + esc(s.email) + ' · ' + (sig.source === 'saved' ? 'Saved ' + esc(liveFormatDate(sig.updated_at || '')) : sig.source === 'default' ? 'Default (Rebuilt From Your Sent Email)' : 'None Yet') + '</p></div><button type="button" class="btn quiet" id="sigClose">Close</button></div>' +
    '<label class="fld"><span>Paste From Outlook <span class="sub" style="display:inline">· Copy Your Signature From A Sent Email And Paste It Here (Fills The HTML Below)</span></span><div class="sig-paste" id="sigPaste" contenteditable="true" aria-label="Paste Signature Here"></div></label>' +
    '<label class="fld"><span>Signature HTML</span><textarea id="sigHtml" rows="7" spellcheck="false" class="mono"></textarea></label>' +
    '<label class="fld"><span>Short Text Version <span class="sub" style="display:inline">· Used By Open In Outlook</span></span><textarea id="sigText" rows="5"></textarea></label>' +
    '<div class="sig-prev" id="sigEdPrev"></div>' +
    '<p class="sub">Images must be https links (pictures embedded in Outlook as attachments can’t be pasted). Leave both boxes empty for no signature.</p>' +
    '<div class="acts tx-acts"><button type="button" class="btn solid" id="sigSave">Save Signature</button><button type="button" class="btn" id="sigReset">Reset To Default</button><button type="button" class="btn quiet" id="sigCancel">Cancel</button><span class="sub" id="sigStatus"></span></div></div>';
  document.body.appendChild(wrap);
  var $s = function (id) { return document.getElementById(id); };
  $s('sigHtml').value = sig.html || ''; $s('sigText').value = sig.text || '';
  var prev = function () { $s('sigEdPrev').innerHTML = liveSigFrameHtml({ first: s.first, signature: { html: $s('sigHtml').value } }); liveSigFit($s('sigEdPrev')); };
  prev();
  $s('sigHtml').addEventListener('input', prev);
  $s('sigPaste').addEventListener('paste', function (e) {
    var cd = e.clipboardData; if (!cd) return;
    var h = cd.getData('text/html'), t = cd.getData('text/plain');
    e.preventDefault();
    if (h) { var m = /<body[^>]*>([\s\S]*)<\/body>/i.exec(h); $s('sigHtml').value = (m ? m[1] : h).replace(/<!--(StartFragment|EndFragment)-->/g, '').trim(); }
    if (t && !$s('sigText').value.trim()) $s('sigText').value = t.trim().split(/\n/).slice(0, 8).join('\n');
    $s('sigPaste').textContent = 'Pasted ✓'; prev();
  });
  var close = function () { wrap.remove(); };
  var save = function (body) {
    $s('sigStatus').textContent = 'Saving…';
    api('/api/email/signature', { method: 'PUT', body: JSON.stringify(body) }).then(function () {
      return liveSendAsLoad(true);
    }).then(function () { toast('Signature Saved'); close(); if (onSaved) onSaved(); })
      .catch(function (e) { $s('sigStatus').textContent = e.message || 'Save Failed'; });
  };
  $s('sigSave').onclick = function () { save({ sender: s.key, html: $s('sigHtml').value, text: $s('sigText').value }); };
  $s('sigReset').onclick = function () { if (window.confirm('Reset ' + s.first + '’s signature to the default?')) save({ sender: s.key, reset: true }); };
  $s('sigClose').onclick = close; $s('sigCancel').onclick = close;
  wrap.addEventListener('mousedown', function (e) { if (e.target === wrap) close(); });
}
/**
 * Shared action buttons for one-recipient composers (post-close, First Payment, Application Reminder).
 * get() -> { to: [..], subject, text (greeting + body + closing) }. log(how) is optional.
 */
function liveMailActionsHtml(idp, extra) {
  return '<div class="acts tx-acts ma-acts"><button type="button" class="btn solid" id="' + idp + 'Copy">Copy Email</button>' +
    '<button type="button" class="btn ma-draft" id="' + idp + 'Draft" title="Puts The Email In The Drafts Folder Of The Send As Mailbox. Never Sends.">' + WE_ICON + '&nbsp;Create Outlook Draft</button>' +
    '<a class="btn" id="' + idp + 'Mailto" href="mailto:">Open In Outlook</a>' + (extra || '') + '</div>';
}
function liveMailActionsWire(idp, sa, get, log) {
  var $m = function (id) { return document.getElementById(idp + id); };
  var mailto = function () { var g = get(); var e = liveEmailWithSig(g.text, sa.sender(), sa.incSig()); var href = crmMailtoHref(g.to || [], [], g.subject, e.text); var a = $m('Mailto'); if (a) { a.setAttribute('href', href); a.title = href.length > CRM_URL_MAX ? 'Long Email: If Outlook Cuts It Off, Use Copy Email Or Create Outlook Draft' : 'Open A New Outlook Email (You Press Send)'; } };
  var a = $m('Mailto');
  if (a) { ['mousedown', 'focus'].forEach(function (ev) { a.addEventListener(ev, mailto); }); a.addEventListener('click', function () { mailto(); if (log) log('open'); }); mailto(); }
  var c = $m('Copy'); if (c) c.onclick = function () { var g = get(); var e = liveEmailWithSig(g.text, sa.sender(), sa.incSig()); liveCopyRich(e.html, e.text).then(function (k) { toast(k === 'rich' ? 'Email Copied (Formatted, With ' + (sa.incSig() && sa.sender().signature && sa.sender().signature.html ? 'Signature' : 'Links') + ')' : 'Email Copied'); }); if (log) log('copy'); };
  var d = $m('Draft'); if (d) d.onclick = function () {
    var g = get(), s = sa.sender();
    liveCreateGraphDraft({ sender: s.key, to: g.to || [], subject: g.subject, bodyHtml: '<div style="font-family:Aptos,Calibri,Arial,sans-serif;font-size:11pt;color:#000000;">' + liveEmailBodyHtml(g.text) + '</div>', includeSignature: sa.incSig(), loanId: g.loanId || null }, function () { if (log) log('draft'); }).catch(function () {});
  };
  return { refresh: mailto };
}

/* ---- Attach Document For AI (text extracted in the browser; never stored, never an email attachment) ---- */
var WE_DOC_MAX = 12000, WE_DOC_FILES = 2;
var PDFJS_VER = '4.10.38';
var PDFJS_P = null;
function liveLoadPdfJs() {
  if (!PDFJS_P) {
    var base = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + PDFJS_VER + '/build/';
    PDFJS_P = import(base + 'pdf.min.mjs').then(function (m) { m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs'; return m; }, function (e) { PDFJS_P = null; throw e; });
  }
  return PDFJS_P;
}
function livePdfText(buf) {
  return liveLoadPdfJs().then(function (pdfjs) {
    return pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise.then(function (doc) {
      var n = Math.min(doc.numPages, 40), out = [], i = 0;
      function next() {
        if (++i > n) return out.join('\n\n');
        return doc.getPage(i).then(function (pg) { return pg.getTextContent(); }).then(function (tc) {
          var line = '', lines = [], lastY = null;
          tc.items.forEach(function (it) { var y = it.transform ? Math.round(it.transform[5]) : null; if (lastY !== null && y !== lastY && line) { lines.push(line); line = ''; } line += (line && !/\s$/.test(line) ? ' ' : '') + (it.str || ''); lastY = y; if (it.hasEOL) { lines.push(line); line = ''; lastY = null; } });
          if (line) lines.push(line);
          out.push(lines.join('\n')); if (out.join('').length > WE_DOC_MAX * 2) return out.join('\n\n');
          return next();
        });
      }
      return next();
    });
  });
}
/** Minimal ZIP reader for .docx: inflate word/document.xml with the browser's DecompressionStream. */
function liveDocxText(buf) {
  var u = new Uint8Array(buf), dv = new DataView(buf);
  var eocd = -1;
  for (var i = u.length - 22; i >= Math.max(0, u.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return Promise.reject(new Error('Not a valid .docx'));
  var cnt = dv.getUint16(eocd + 10, true), off = dv.getUint32(eocd + 16, true), ent = null;
  for (var k = 0; k < cnt && off < u.length; k++) {
    if (dv.getUint32(off, true) !== 0x02014b50) break;
    var method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), nlen = dv.getUint16(off + 28, true), xlen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true), lho = dv.getUint32(off + 42, true);
    var name = new TextDecoder().decode(u.subarray(off + 46, off + 46 + nlen));
    if (name === 'word/document.xml') { ent = { method: method, csize: csize, lho: lho }; break; }
    off += 46 + nlen + xlen + clen;
  }
  if (!ent) return Promise.reject(new Error('No document text in this .docx'));
  var start = ent.lho + 30 + dv.getUint16(ent.lho + 26, true) + dv.getUint16(ent.lho + 28, true);
  var data = u.subarray(start, start + ent.csize);
  var xmlP;
  if (ent.method === 0) xmlP = Promise.resolve(new TextDecoder().decode(data));
  else if (ent.method === 8 && typeof DecompressionStream === 'function') xmlP = new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  else return Promise.reject(new Error('This browser can’t unzip .docx files'));
  return xmlP.then(function (xml) {
    return xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();
  });
}
/** Mask SSNs and long account / card numbers before anything leaves the browser. */
function liveRedact(t) {
  var n = 0;
  var out = String(t || '')
    .replace(/\b\d{3}[- ]\d{2}[- ]\d{4}\b/g, function () { n++; return '[SSN REDACTED]'; })
    .replace(/\b(SSN|social security(?: number| no\.?)?)([:#\s]*)\d{9}\b/gi, function (m, a, b) { n++; return a + b + '[SSN REDACTED]'; })
    .replace(/\b\d(?:[ -]?\d){11,18}\b/g, function (m) { n++; return '[ACCOUNT ENDING ' + m.replace(/\D/g, '').slice(-4) + ']'; })
    .replace(/\b(acct|account|routing|loan)(\s*(?:no\.?|number|#))?([:#\s]*)\d{6,11}\b/gi, function (m, a, b) { n++; return a + (b || '') + ' [NUMBER REDACTED]'; });
  return { text: out, count: n };
}
function liveReadDocForAi(file) {
  var nm = String(file.name || 'Document'), low = nm.toLowerCase(), type = String(file.type || '');
  if (file.size > 15 * 1024 * 1024) return Promise.resolve({ name: nm, error: 'Too big (over 15 MB)' });
  var p;
  if (/\.pdf$/.test(low) || type === 'application/pdf') p = file.arrayBuffer().then(livePdfText);
  else if (/\.docx$/.test(low)) p = file.arrayBuffer().then(liveDocxText);
  else if (/\.(txt|md|csv|text)$/.test(low) || /^text\//.test(type)) p = file.text();
  else if (/^image\//.test(type) || /\.(png|jpe?g|heic|gif|webp)$/.test(low)) return Promise.resolve({ name: nm, error: 'Couldn’t read text from this file. Images need OCR, which isn’t turned on. Type the key details into your notes instead.' });
  else if (/\.doc$/.test(low)) return Promise.resolve({ name: nm, error: 'Old .doc files can’t be read. Save it as .docx or PDF.' });
  else return Promise.resolve({ name: nm, error: 'Unsupported file type. Use PDF, DOCX or TXT.' });
  return p.then(function (raw) {
    var t = String(raw || '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (t.replace(/\s/g, '').length < 20) return { name: nm, error: 'Couldn’t read text from this file. It may be a scanned or image-only PDF. Type the key details into your notes instead.' };
    var r = liveRedact(t);
    return { name: nm, text: r.text, chars: r.text.length, redacted: r.count };
  }, function (e) { return { name: nm, error: 'Couldn’t read this file: ' + ((e && e.message) || 'error') }; });
}
/** Trim the set to WE_DOC_MAX characters in total (first file first). */
function liveDocsPayload(docs) {
  var budget = WE_DOC_MAX, out = [], cut = false;
  (docs || []).forEach(function (d) { if (!d.text || budget <= 0) { if (d.text) cut = true; return; } var t = d.text; if (t.length > budget) { t = t.slice(0, budget); cut = true; } budget -= t.length; out.push({ name: d.name, text: t }); });
  return { docs: out, truncated: cut };
}
function liveDocsHtml() {
  return '<div class="we-docs"><div class="we-docs-h"><label class="btn quiet we-doc-btn" title="PDF, DOCX Or TXT · Up To 2 Files"><input type="file" id="weDocIn" accept=".pdf,.docx,.txt,.md,.csv,application/pdf,text/plain,image/*" multiple hidden>' + WE_CLIP_ICON + '&nbsp;Attach Document For AI</label>' +
    '<span class="we-ns" title="Read In Your Browser For This Draft Only. Not Stored Anywhere.">Not Saved</span></div>' +
    '<div id="weDocChips" class="we-chips"></div>' +
    '<p class="sub we-doc-note">The AI reads the document as background while drafting (for example a condition list, appraisal summary, CD or lender letter). It is <b>not</b> attached to the email and is never stored. To send the file, attach it in Outlook. SSNs and long account numbers are masked before anything is sent to the AI.</p></div>';
}
var WE_CLIP_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>';
/** Wire the doc picker; returns { payload() }. */
function liveDocsWire(onChange) {
  var docs = [];
  var inp = document.getElementById('weDocIn'), chips = document.getElementById('weDocChips');
  function paint() {
    var pl = liveDocsPayload(docs);
    chips.innerHTML = docs.map(function (d, i) {
      var meta = d.busy ? 'Reading…' : d.error ? d.error : (d.chars.toLocaleString('en-US') + ' Characters' + (d.redacted ? ' · ' + d.redacted + ' Masked' : ''));
      return '<span class="we-chip' + (d.error ? ' we-chip-err' : '') + '"><b title="' + esc(d.name) + '">' + esc(d.name.length > 34 ? d.name.slice(0, 31) + '…' : d.name) + '</b><span class="sub">' + esc(meta) + '</span><button type="button" class="we-chip-x" data-doc-x="' + i + '" aria-label="Remove ' + esc(d.name) + '">×</button></span>';
    }).join('') + (pl.truncated ? '<p class="we-doc-warn">Long document: only the first ' + WE_DOC_MAX.toLocaleString('en-US') + ' characters (in total) go to the AI.</p>' : '');
    if (onChange) onChange();
  }
  inp.addEventListener('change', function () {
    var files = [].slice.call(inp.files || []); inp.value = '';
    var room = WE_DOC_FILES - docs.length;
    if (files.length > room) toast('Up To ' + WE_DOC_FILES + ' Files');
    files.slice(0, Math.max(0, room)).forEach(function (f) {
      var d = { name: f.name, busy: true }; docs.push(d); paint();
      liveReadDocForAi(f).then(function (r) { var i = docs.indexOf(d); if (i < 0) return; docs[i] = r; paint(); });
    });
  });
  chips.addEventListener('click', function (e) { var x = e.target.closest('[data-doc-x]'); if (!x) return; docs.splice(Number(x.getAttribute('data-doc-x')), 1); paint(); });
  return { payload: function () { return liveDocsPayload(docs.filter(function (d) { return d.text; })); }, busy: function () { return docs.some(function (d) { return d.busy; }); }, count: function () { return docs.filter(function (d) { return d.text; }).length; } };
}

/* ---- Buyer's Agent (per loan): manual edit wins > Arive > Use Referral Partner ---- */
var AGENT_TX_TEMPLATES = [
  { key: 'update', label: 'Loan Update', text: 'Hi [First Name], quick update on [Client]’s loan: ' },
  { key: 'question', label: 'Quick Question', text: 'Hi [First Name], quick question on [Client]’s file: ' },
  { key: 'closing', label: 'Closing Check-In', text: 'Hi [First Name], checking in on [Client]’s closing. ' },
  { key: 'blank', label: 'Blank', text: '' }
];
function liveBuyerAgentHtml(loan, ba) {
  ba = ba || {};
  var rp = ba.referral_partner;
  var has = !!(loan.buyer_agent_name || loan.buyer_agent_email || loan.buyer_agent_phone || loan.buyer_agent_company);
  var src = loan.buyer_agent_source;
  var srcTxt = src === 'manual' ? 'Manual Edit' : src === 'arive' ? 'Arive' : src === 'partner' ? 'Referral Partner' : '';
  var e164 = liveE164(loan.buyer_agent_phone);
  var noRe = !!(Number(loan.no_realtor) || Number(ba.no_realtor));
  var hint = ba.arive_hint || loan.arive_hint;
  var h = '<h3>Buyer’s Agent</h3><div class="ba-box">' +
    '<label class="ba-na"><input type="checkbox" id="liveBaNoRealtor"' + (noRe ? ' checked' : '') + '/> No Realtor (N/A)</label>' +
    (noRe && hint && (hint.name || hint.email) ? '<p class="fp-warn ba-na-hint">Arive has a buyer’s agent: ' + esc(hint.name || hint.email) + (hint.company ? ' · ' + esc(hint.company) : '') + '. Uncheck No Realtor (N/A) if you want to use them for Friday updates.</p>' : '') +
    '<div class="fp-grid">' +
    '<label class="fld"><span>Agent Name</span><input type="text" id="liveBaName" maxlength="160" autocomplete="off" value="' + esc(loan.buyer_agent_name || '') + '" placeholder="Agent Name"/></label>' +
    '<label class="fld"><span>Brokerage</span><input type="text" id="liveBaCompany" maxlength="160" autocomplete="off" value="' + esc(loan.buyer_agent_company || '') + '" placeholder="Brokerage"/></label>' +
    '<label class="fld"><span>Agent Email</span><input type="email" id="liveBaEmail" maxlength="160" autocomplete="off" value="' + esc(loan.buyer_agent_email || '') + '" placeholder="agent@example.com"/></label>' +
    '<label class="fld"><span>Agent Phone</span><input type="tel" id="liveBaPhone" maxlength="40" autocomplete="off" value="' + esc(loan.buyer_agent_phone ? liveFmtPhone(liveE164(loan.buyer_agent_phone) || loan.buyer_agent_phone) : '') + '" placeholder="(612) 555-0100"/></label>' +
    '</div>' +
    '<div class="acts ba-acts"><button type="button" class="btn tx-btn we-btn" id="liveBaWrite"' + (loan.buyer_agent_email ? '' : ' disabled title="Add The Agent’s Email First"') + '>' + WE_ICON + '&nbsp;Write Email</button>' +
    '<button type="button" class="btn tx-btn" id="liveBaText"' + (e164 ? '' : ' disabled title="Add A 10-Digit Agent Phone First"') + '>' + TX_ICON + '&nbsp;Text</button>' +
    '<button type="button" class="btn solid" id="liveBaSave">Save Agent</button>' +
    (rp && (rp.name || rp.email) && !(has && liveNorm(loan.buyer_agent_name) === liveNorm(rp.name)) ? '<button type="button" class="btn quiet" id="liveBaUseRef" title="Fill From The Referral Partner On This Loan">Use Referral Partner</button>' : '') +
    '<span class="sub" id="liveBaStatus"></span></div>' +
    '<p class="fp-auto">' + (has ? liveSrcTag(src === 'manual' ? 'manual' : (src || 'arive')) + ' From ' + esc(srcTxt || 'Arive') + (ba.agent_partner ? ' · Saved Partner: ' + livePartnerLinkHtml(ba.agent_partner.name) + ' (texts and emails also log on the partner).' : '') : 'No Buyer’s Agent Yet. Arive doesn’t send agent details today' + (rp && rp.name ? '; the referral partner on this loan is <b>' + esc(rp.name) + '</b>' + (rp.email ? ' (' + esc(rp.email) + ')' : '') + '. Click Use Referral Partner if they’re the buyer’s agent' : '') + '.') +
    ' A value you save here wins over Arive.</p></div>';
  return h;
}
function liveNorm(s) { return String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim(); }
function liveBindBuyerAgent(loan, ba) {
  ba = ba || {};
  var $b = function (id) { return document.getElementById(id); };
  var reload = function () { return api('/api/loans/' + loan.id).then(function (d) { if (LIVE.detailId === loan.id) liveRenderDetail(d.loan, d.notes || [], d.buyer_agent); }); };
  var na = $b('liveBaNoRealtor');
  if (na) na.onchange = function () {
    var on = !!na.checked;
    na.disabled = true;
    liveSetNoRealtor(loan.id, on).then(function () {
      toast(on ? 'Marked No Realtor (N/A)' : 'No Realtor Undone');
      return reload();
    }).then(function () { return liveLoadTodos(); }).catch(function (e) {
      na.checked = !on;
      na.disabled = false;
      toast(e.message || 'Could not update');
    });
  };
  if (!$b('liveBaSave')) return;
  var save = function (extra) {
    var st = $b('liveBaStatus'), btn = $b('liveBaSave');
    var payload = Object.assign({ buyer_agent_name: $b('liveBaName').value.trim(), buyer_agent_company: $b('liveBaCompany').value.trim(), buyer_agent_email: $b('liveBaEmail').value.trim(), buyer_agent_phone: $b('liveBaPhone').value.trim() }, extra || {});
    st.textContent = 'Saving…'; btn.disabled = true;
    return api('/api/loans/' + loan.id, { method: 'PATCH', body: JSON.stringify(payload) })
      .then(function () { toast('Buyer’s Agent Saved'); return reload(); })
      .catch(function (e) { st.textContent = e.message || 'Save failed'; btn.disabled = false; });
  };
  $b('liveBaSave').onclick = function () { save(); };
  var ur = $b('liveBaUseRef');
  if (ur) ur.onclick = function () {
    var rp = ba.referral_partner || {};
    $b('liveBaName').value = rp.name || ''; if (rp.email) $b('liveBaEmail').value = rp.email; if (rp.phone) $b('liveBaPhone').value = rp.phone; if (rp.company) $b('liveBaCompany').value = rp.company;
    save({ buyer_agent_source: 'partner' });
  };
  var client = liveHouseholdName(loan) || loan.borrower_name || '';
  var agentFirst = String(loan.buyer_agent_name || '').trim().split(/\s+/)[0] || '';
  var partnerName = ba.agent_partner ? ba.agent_partner.name : '';
  $b('liveBaText').onclick = function () {
    var e = liveE164(loan.buyer_agent_phone); if (!e) { toast('Add A 10-Digit Agent Phone First'); return; }
    liveOpenTextComposer({ kind: 'loan', loanId: loan.id, title: 'Text Buyer’s Agent', subtitle: (loan.buyer_agent_name || 'Agent') + ' · ' + client,
      recipients: [{ key: 'agent', label: 'Buyer’s Agent', name: loan.buyer_agent_name || 'Agent', first: agentFirst, numbers: [e] }],
      templates: AGENT_TX_TEMPLATES, tpl: 'update', fillVars: { Client: liveBorrowerFirstNames(client) || client },
      logExtra: { agent_name: loan.buyer_agent_name || '', agent_partner: partnerName },
      onLogged: function () { reload().catch(function () {}); } });
  };
  $b('liveBaWrite').onclick = function () {
    if (!loan.buyer_agent_email) { toast('Add The Agent’s Email First'); return; }
    var tab = liveCurrentBoardTab(loan) || liveStageGuess(loan.stage);
    liveOpenWriteEmail({ kind: 'agent', loanId: loan.id, title: 'Email Buyer’s Agent', subtitle: (loan.buyer_agent_name || 'Agent') + (loan.buyer_agent_company ? ' · ' + loan.buyer_agent_company : '') + ' · Re: ' + client,
      email: loan.buyer_agent_email, coEmail: '', first: agentFirst, stageLabel: tab === 'closed' ? 'Closed Loans' : (LIVE_TAB_LABELS[tab] || ''),
      agentName: loan.buyer_agent_name || '', agentPartner: partnerName,
      context: { stage: tab === 'closed' ? 'Closed' : (LIVE_TAB_LABELS[tab] || liveTitleCaseStage(loan.stage)), closing_date: loan.est_closing_date || '', client: client, company: loan.buyer_agent_company || '' },
      onLogged: function () { reload().catch(function () {}); } });
  };
}

/* ---- Write Email (free-form, optional AI draft) ---- */
var WE = null;
function liveWriteEmailLoan(loan, opts) {
  opts = opts || {};
  var inDrawer = LIVE.detailId === loan.id && !!document.getElementById('liveEditName');
  var val = function (id, fb) { var x = inDrawer ? document.getElementById(id) : null; return x ? x.value : fb; };
  var bName = String(val('liveEditName', loan.borrower_name) || '').trim();
  var cf = String(val('liveEditCoFirst', loan.co_borrower_first_name) || '').trim();
  var be = String(val('liveEditEmail', loan.borrower_email) || '').trim();
  var ce = String(val('liveEditCoEmail', loan.co_borrower_email) || '').trim();
  // No email is fine: she can draft + copy, or type an address in the composer's To field.
  if (!be && ce) { be = ce; ce = ''; }
  var pnNow = String(val('livePersonalNotes', loan.personal_notes) || '').trim();
  var pnSaved = String(loan.personal_notes || '').trim();
  var vl = LIVE.voucherLink && LIVE.voucherLink.id === loan.id && LIVE.voucherLink.data && LIVE.voucherLink.data.status === 'linked' ? (LIVE.voucherLink.data.display || {}) : null;
  var manual = liveCurrentBoardTab(loan);
  var tab = manual || liveStageGuess(loan.stage);
  liveOpenWriteEmail({
    kind: 'loan', loanId: loan.id, title: 'Write Email', subtitle: liveHouseholdName({ borrower_name: bName, co_borrower_first_name: cf, co_borrower_last_name: val('liveEditCoLast', loan.co_borrower_last_name) }) || bName,
    email: be, coEmail: ce && ce.toLowerCase() !== be.toLowerCase() ? ce : '',
    editableTo: true, savedEmail: String(loan.borrower_email || '').trim(), stageLabel: tab === 'closed' ? 'Closed Loans' : (LIVE_TAB_LABELS[tab] || ''),
    first: liveBorrowerFirstNames(bName.split(/\s*&\s*/)[0] || bName) || '', coFirst: cf,
    hasNotes: !!pnNow, notesDirty: inDrawer && pnNow !== pnSaved, notesText: pnNow, forceNotes: !!opts.includeNotes,
    context: { stage: tab === 'closed' ? 'Closed' : (LIVE_TAB_LABELS[tab] || liveTitleCaseStage(loan.stage)), loan_purpose: (vl && vl.loan_purpose) || loan.loan_purpose || '', lender: (vl && vl.lender) || loan.lender || '', closing_date: tab === 'closed' ? ((vl && vl.closing_date) || loan.est_closing_date || '') : (loan.est_closing_date || '') },
    onNotesSaved: function (res) { loan.personal_notes = res.personal_notes; loan.personal_notes_updated_at = res.personal_notes_updated_at; loan.personal_notes_updated_by = res.personal_notes_updated_by; },
    onLogged: function () { if (LIVE.detailId === loan.id) api('/api/loans/' + loan.id).then(function (d) { if (LIVE.detailId === loan.id) liveRenderDetail(d.loan, d.notes || [], d.buyer_agent); }).catch(function () {}); }
  });
}
function liveWriteEmailPartner(name, email, company) {
  if (!email) { toast('Add A Partner Email First'); return; }
  liveOpenWriteEmail({ kind: 'partner', partnerName: name, title: 'Write Email', subtitle: name + (company ? ' · ' + company : ''), email: email, coEmail: '', first: liveBorrowerFirstNames(name).split(/\s*&\s*/)[0] || name, context: { company: company || '' },
    onLogged: function () { if (LIVE_PARTNER_DETAIL && LIVE_PARTNER_DETAIL.name === name) liveOpenPartner(name); } });
}
function liveWriteEmailPastClient(c) {
  var nm = String(c.name || '').trim();
  var firsts = liveBorrowerFirstNames(nm).split(/\s*&\s*/);
  var e = String(c.email || '').trim(), ce = String(c.co_email || '').trim();
  if (!e && !ce) { toast('No Email On File For This Client'); return; }
  liveOpenWriteEmail({ kind: c.loan_id ? 'loan' : 'client', loanId: c.loan_id || null, title: 'Write Email', subtitle: nm + ' · Past Client',
    email: e || ce, coEmail: e && ce && ce.toLowerCase() !== e.toLowerCase() ? ce : '', first: firsts[0] || '', coFirst: c.co_first || firsts[1] || '',
    hasNotes: false, notesUnknown: !!c.loan_id,
    context: { stage: 'Closed', loan_purpose: c.loan_purpose || '', lender: c.lender || '', closing_date: c.closing_date ? String(c.closing_date).slice(0, 10) : '', state: c.state_code || '' } });
}
function liveOpenWriteEmail(ctx) {
  if (!SENDAS.data && !ctx._saTried) { ctx._saTried = true; liveSendAsLoad().catch(function () {}).then(function () { liveOpenWriteEmail(ctx); }); return; }
  liveCloseWriteEmail();
  WE = { ctx: ctx, includeCo: !!ctx.coEmail, ai: null, mine: false, logged: false, busy: false };
  var wrap = document.createElement('div');
  wrap.id = 'weModal'; wrap.className = 'tx-overlay';
  var notesOpt = ctx.kind === 'loan'
    ? '<label class="tx-to-opt we-pn"><input type="checkbox" id="wePn"' + (ctx.hasNotes ? ' checked' : '') + (ctx.hasNotes || ctx.notesUnknown ? '' : ' disabled') + '> <b>Include Personal Notes As Context</b> <span class="sub">' + (ctx.hasNotes ? (ctx.notesDirty ? 'Your Unsaved Personal Notes Will Be Saved When You Draft' : 'From This Loan’s Personal Notes') : ctx.notesUnknown ? 'If The Linked Loan Has Any' : 'This Loan Has No Personal Notes Yet (Add Them In The Drawer)') + '</span></label>' +
      (ctx.hasNotes && ctx.notesText ? '<p class="we-pn-prev sub" title="' + esc(ctx.notesText) + '">“' + esc(ctx.notesText.length > 140 ? ctx.notesText.slice(0, 137) + '…' : ctx.notesText) + '”</p>' : '')
    : '';
  var toHtml = ctx.editableTo
    ? '<div class="we-to-row"><label class="fld we-to"><span>To</span><input type="email" id="weTo" maxlength="200" autocomplete="off" value="' + esc(ctx.email || '') + '" placeholder="Type The Client’s Email (Optional)"></label></div>' +
      '<label class="tx-to-opt we-save-to" id="weSaveToWrap" hidden><input type="checkbox" id="weSaveTo"> <b>Save To Loan</b> <span class="sub" id="weSaveToSub">Saves This As The Borrower Email (Manual, Arive Won’t Overwrite It)</span></label>' +
      (ctx.email ? '' : '<p class="fp-auto we-noemail" id="weNoEmail">No Borrower Email On File. You Can Still Draft And Use <b>Copy Email</b>, Or Type An Address Above.</p>')
    : '<p class="tx-to1">To: <b>' + esc(ctx.email) + '</b></p>';
  wrap.innerHTML = '<div class="tx-modal we-modal" role="dialog" aria-modal="true" aria-labelledby="weTitle">' +
    '<div class="dr-h"><div><h2 id="weTitle">' + esc(ctx.title || 'Write Email') + '</h2><p>' + esc(ctx.subtitle || '') + (ctx.stageLabel ? ' <span class="pill we-stage">' + esc(ctx.stageLabel) + '</span>' : '') + '</p></div><button type="button" class="btn quiet" id="weClose">Close</button></div>' +
    liveSendAsHtml('we') +
    toHtml +
    (ctx.coEmail ? '<label class="tx-to-opt"><input type="checkbox" id="weCo" checked> <b>Include Co-Borrower</b> <span class="sub">' + esc(ctx.coEmail) + '</span></label>' : '') +
    '<label class="fld"><span>Subject <span class="sub" style="display:inline">· Optional, AI Can Suggest One</span></span><input type="text" id="weSubject" maxlength="200" autocomplete="off" placeholder="Leave Blank To Let AI Suggest"></label>' +
    '<label class="fld"><span>What Do You Want To Say?</span><textarea id="weNotes" rows="4" maxlength="3000" placeholder="Rough notes or bullet points, e.g.&#10;- rates dipped this week&#10;- worth a quick call to look at a refi?&#10;- free Tue or Wed afternoon"></textarea></label>' +
    notesOpt + liveDocsHtml() +
    '<div class="acts tx-acts"><button type="button" class="btn solid pc-ai-btn we-ai" id="weDraft">✨ Draft With AI</button><button type="button" class="btn" id="weMine">Use My Words As-Is</button></div>' +
    '<div class="pc-ai-status" id="weStatus" hidden></div>' +
    '<div id="weOut" hidden><label class="fld"><span>Email <span class="pc-ver" id="weVer"></span> <span class="sub" style="display:inline">· Edit Anything Before Sending</span></span><textarea id="weBody" rows="12" maxlength="8000"></textarea></label>' +
    liveMailActionsHtml('we', '<button type="button" class="btn quiet" id="weRegen" hidden>Regenerate</button><button type="button" class="btn quiet" id="weCopySubj">Copy Subject</button>') +
    liveSigBoxHtml('we') + '</div>' +
    '<p class="sub tx-hint">Nothing is sent from the dashboard. Copy Email pastes the formatted email with your signature; Create Outlook Draft puts it in the Drafts folder; Open In Outlook starts a new email (short text signature). You review it and press Send. Logged as <b>Email Started</b> (we can’t confirm it was sent). Each AI draft uses one of about 100 shared daily AI requests.</p>' +
    '</div>';
  document.body.appendChild(wrap);
  var $w = function (id) { return document.getElementById(id); };
  function greet() {
    var f = ctx.first || '';
    if (WE.includeCo && ctx.coFirst) f = f ? f + ' & ' + ctx.coFirst : ctx.coFirst;
    return 'Hi ' + (f || 'there') + ' –';
  }
  function compose(bodyText) { return greet() + '\n\n' + String(bodyText || '').trim() + '\n\n' + sa.sender().closing; }
  function primaryTo() { var x = $w('weTo'); return String(x ? x.value : ctx.email || '').trim(); }
  function toList() { var t = []; var p = primaryTo(); if (p) t.push(p); if (WE.includeCo && ctx.coEmail && ctx.coEmail.toLowerCase() !== p.toLowerCase()) t.push(ctx.coEmail); return t; }
  function syncSaveTo() {
    var w = $w('weSaveToWrap'); if (!w) return;
    var p = primaryTo(), ok = CRM_EMAIL_RE.test(p);
    var differs = p.toLowerCase() !== String(ctx.savedEmail || '').toLowerCase();
    w.hidden = !(ok && differs && ctx.loanId);
    if (w.hidden) $w('weSaveTo').checked = false;
    $w('weSaveToSub').textContent = ctx.savedEmail ? 'Replaces ' + ctx.savedEmail + ' As The Borrower Email (Manual, Arive Won’t Overwrite It)' : 'Saves This As The Borrower Email (Manual, Arive Won’t Overwrite It)';
    var ne = $w('weNoEmail'); if (ne) ne.hidden = !!p;
  }
  function maybeSaveTo() {
    var cb = $w('weSaveTo'); if (!cb || !cb.checked || !ctx.loanId) return;
    var p = primaryTo(); if (!CRM_EMAIL_RE.test(p) || WE.savedTo === p.toLowerCase()) return;
    WE.savedTo = p.toLowerCase();
    api('/api/loans/' + ctx.loanId, { method: 'PATCH', body: JSON.stringify({ borrower_email: p }) }).then(function () {
      toast('Borrower Email Saved To Loan'); ctx.savedEmail = p; syncSaveTo();
      if (LIVE.loansById && LIVE.loansById[ctx.loanId]) LIVE.loansById[ctx.loanId].borrower_email = p;
      if (typeof ctx.onLogged === 'function') ctx.onLogged();
    }).catch(function (e) { if (WE) WE.savedTo = null; toast('Could Not Save Email: ' + (e.message || 'Error')); });
  }
  var ma = null;
  var sa = liveSendAsWire(wrap, 'we', function (snd, why) {
    if (!why) {
      var b = $w('weBody'); if (b && b.value) b.value = liveSwapClosing(b.value, snd);
      if (WE.ai && !WE.mine && !$w('weOut').hidden) status('', 'Now writing as <b>' + esc(snd.first) + '</b>. The closing was updated; click <b>Regenerate</b> to redraft in ' + esc(snd.first) + '’s voice.');
      toast('Writing As ' + snd.first);
    }
    syncLink();
  });
  ma = liveMailActionsWire('we', sa, function () { return { to: toList(), subject: $w('weSubject').value, text: $w('weBody').value, loanId: ctx.loanId || null }; }, function (how) { maybeSaveTo(); logStart(how); });
  function syncLink() { if (ma) ma.refresh(); }
  function show(bodyText, ver) {
    $w('weOut').hidden = false;
    $w('weBody').value = compose(bodyText);
    $w('weVer').textContent = ver; $w('weVer').className = 'pc-ver' + (ver === 'AI Draft' ? ' pc-ver-ai' : '');
    syncLink();
  }
  function status(kind, html) { var s = $w('weStatus'); s.hidden = !html; s.className = 'pc-ai-status' + (kind ? ' pc-ai-' + kind : ''); s.innerHTML = html || ''; }
  var docsW = liveDocsWire();
  function draft() {
    var notes = $w('weNotes').value.trim();
    if (notes.length < 3) { status('err', 'Write a few words about what you want to say first.'); $w('weNotes').focus(); return; }
    if (WE.busy) return;
    if (docsW.busy()) { status('err', 'Still reading your document. Try again in a second.'); return; }
    var dp = docsW.payload();
    WE.busy = true; $w('weDraft').disabled = true; $w('weRegen').disabled = true;
    status('', '<span class="pc-spin"></span>Drafting Your Email…');
    var pn = $w('wePn');
    var usePn = !!(pn && pn.checked && !pn.disabled);
    var pre = (usePn && ctx.notesDirty && ctx.loanId)
      ? api('/api/loans/' + ctx.loanId + '/personal-notes', { method: 'PATCH', body: JSON.stringify({ personal_notes: ctx.notesText }) }).then(function (res) {
          ctx.notesDirty = false;
          var st = document.getElementById('livePersonalNotesStatus'); if (st && LIVE.detailId === ctx.loanId) st.textContent = 'Saved ' + liveFormatDate(res.personal_notes_updated_at || new Date().toISOString());
          if (LIVE.loansById && LIVE.loansById[ctx.loanId]) LIVE.loansById[ctx.loanId].personal_notes = res.personal_notes;
          if (typeof ctx.onNotesSaved === 'function') ctx.onNotesSaved(res);
        })
      : Promise.resolve();
    pre.then(function () { return api('/api/compose-email', { method: 'POST', body: JSON.stringify({ kind: ctx.kind === 'partner' ? 'partner' : ctx.kind === 'agent' ? 'agent' : 'client', docs: dp.docs, loanId: ctx.loanId || null, notes: notes, subject: $w('weSubject').value.trim(), firstNames: greet().replace(/^Hi\s+|\s+–$/g, ''), sender: sa.sender().key, includePersonalNotes: usePn, context: ctx.context || {}, purpose: ctx.purpose || '' }) }); })
      .then(function (r) {
        WE.ai = r; WE.mine = false;
        if (!$w('weSubject').value.trim() || WE.aiSubject === $w('weSubject').value) { $w('weSubject').value = r.subject || ''; WE.aiSubject = r.subject || ''; }
        show(r.body, 'AI Draft');
        $w('weRegen').hidden = false;
        var chk = (r.check_numbers || []).length ? ' <b>Double-Check:</b> ' + esc(r.check_numbers.join(', ')) + ' ' + (r.check_numbers.length === 1 ? 'isn’t' : 'aren’t') + ' in your notes.' : '';
        status(chk ? 'err' : 'ok', 'Draft Ready. Review and edit it below; it only uses your notes' + (r.personal_notes_used ? ', the personal notes' : '') + (dp.docs.length ? ', your document' + (dp.docs.length > 1 ? 's' : '') + (dp.truncated ? ' (first ' + WE_DOC_MAX.toLocaleString('en-US') + ' characters)' : '') : '') + ' and basic loan details.' + chk + (dp.docs.length ? ' The document wasn’t saved and isn’t attached; attach it in Outlook if you want to send it.' : ''));
      }).catch(function (e) {
        status('err', esc(e.message || 'AI Draft Failed') + ' You can still click <b>Use My Words As-Is</b>.');
      }).then(function () { WE && (WE.busy = false); var d = $w('weDraft'); if (d) d.disabled = false; var g = $w('weRegen'); if (g) g.disabled = false; });
  }
  $w('weDraft').onclick = draft;
  $w('weRegen').onclick = draft;
  $w('weMine').onclick = function () {
    var notes = $w('weNotes').value.trim();
    if (!notes) { status('err', 'Type what you want to say first.'); $w('weNotes').focus(); return; }
    WE.mine = true; show(notes, 'Your Words'); status('', '');
  };
  var co = $w('weCo');
  if (co) co.onchange = function () {
    var old = greet(); WE.includeCo = co.checked; var b = $w('weBody');
    if (b && b.value.indexOf(old) === 0) b.value = greet() + b.value.slice(old.length);
    if (!$w('weOut').hidden) syncLink();
  };
  $w('weSubject').addEventListener('input', function () { if (!$w('weOut').hidden) syncLink(); });
  if ($w('weTo')) { $w('weTo').addEventListener('input', function () { syncSaveTo(); if (!$w('weOut').hidden) syncLink(); }); syncSaveTo(); }
  $w('weBody').addEventListener('input', syncLink);
  function logStart(how) {
    if (WE.logged) return;
    var c = WE.ctx, subjectV = $w('weSubject').value.trim();
    var to = c.kind === 'agent' ? 'agent' : WE.includeCo && c.coEmail ? 'both' : 'borrower';
    var p = null;
    if (c.kind === 'partner') p = api('/api/partners/activity', { method: 'POST', body: JSON.stringify({ name: c.partnerName, kind: 'email', date: liveTodayDayKey(new Date()), note: 'Email Started (' + (how === 'copy' ? 'Copied For Outlook' : how === 'draft' ? 'Outlook Draft Created' : 'Opened In Outlook') + ')' + (liveIsOtherMailbox(sa.sender()) ? ' · As ' + sa.sender().name : '') + (subjectV ? ' · “' + subjectV.slice(0, 100) + '”' : '') + (WE.ai && !WE.mine ? ' · AI Draft' : '') + ' (send not confirmed)' }) });
    else if (c.loanId) p = api('/api/loans/' + c.loanId + '/email-started', { method: 'POST', body: JSON.stringify({ to: to, subject: subjectV, how: how, ai: !!(WE.ai && !WE.mine), sender: sa.sender().key, agent_name: c.agentName || '', agent_partner: c.agentPartner || '' }) });
    if (!p) return;
    WE.logged = true;
    p.then(function (res) {
      toast('Email Started · Logged ' + liveFormatDate(liveTodayDayKey(new Date())) + (res && res.partner_logged ? ' (Loan + Partner)' : ''));
      if (c.kind === 'loan' && res && LIVE.tablePayload && LIVE.tablePayload.loans) {
        LIVE.tablePayload.loans.forEach(function (l) { if (l.id === c.loanId) { l.last_action = 'Email Started'; l.last_action_at = res.last_action_at; } });
      }
      if (typeof c.onLogged === 'function') c.onLogged(res);
    }).catch(function (e) { if (WE) WE.logged = false; toast('Could Not Log Email: ' + (e.message || 'Error')); });
  }
  $w('weCopySubj').onclick = function () { liveTxCopy($w('weSubject').value).then(function () { toast('Subject Copied'); }); };
  $w('weClose').onclick = liveCloseWriteEmail;
  wrap.addEventListener('mousedown', function (e) { if (e.target === wrap) liveCloseWriteEmail(); });
  setTimeout(function () { $w('weNotes').focus(); }, 0);
}
function liveCloseWriteEmail() { var m = document.getElementById('weModal'); if (m) m.remove(); WE = null; }
window.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  if (document.getElementById('weModal')) { e.stopImmediatePropagation(); e.preventDefault(); liveCloseWriteEmail(); return; }
  if (document.getElementById('bcModal')) { e.stopImmediatePropagation(); e.preventDefault(); crmCloseBroadcast(); }
}, true);
// Board row envelope: capture phase so the row's [data-act=live-open] (bubble) never fires.
['click', 'dblclick'].forEach(function (type) {
  document.addEventListener(type, function (e) {
    var b = e.target.closest && e.target.closest('[data-we-loan]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (type !== 'click') return;
    var L = LIVE.loansById && LIVE.loansById[Number(b.getAttribute('data-we-loan'))];
    if (L) liveWriteEmailLoan(L);
  }, true);
});
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-we-client]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  var list = (LIVE_OUTLOOK.clients && LIVE_OUTLOOK.clients.clients) || [];
  var c = list.filter(function (x) { return String(x.id) === b.getAttribute('data-we-client'); })[0];
  if (c) liveWriteEmailPastClient(c);
});

/* ---- Loan drawer: Loan Terms (Rate / FICO / Construction / Doctor; manual > voucher > Arive) ---- */
function liveLoanTermsSectionHtml(loan) {
  var vl = LIVE.voucherLink && LIVE.voucherLink.id === loan.id && LIVE.voucherLink.data && LIVE.voucherLink.data.status === 'linked' ? (LIVE.voucherLink.data.display || {}) : null;
  var d = vl || loan;
  var tri = function (id, cur) { return '<select id="' + id + '"><option value="">—</option><option value="1"' + (cur === 1 ? ' selected' : '') + '>Yes</option><option value="0"' + (cur === 0 ? ' selected' : '') + '>No</option></select>'; };
  var eff = function (label, val, src) { return '<li><span>' + label + '</span><b>' + esc(val) + (val !== '—' ? liveSrcTag(src) : '') + '</b></li>'; };
  return '<h3>Loan Terms</h3><ul class="kv lt-terms">' +
    eff('Interest Rate', liveFmtRate(d.interest_rate), d.interest_rate_source) +
    eff('FICO', d.fico != null ? String(d.fico) : '—', d.fico_source) +
    eff('Construction Loan', liveYesNo(d.construction_loan), d.construction_source) +
    eff('Doctor Loan', liveYesNo(d.doctor_loan), d.doctor_source) +
    '</ul>' +
    '<div class="cl-grid terms-grid">' +
    '<label class="fld"><span>Interest Rate (%)</span><input type="number" step="0.001" min="0" max="20" id="liveEditRate" placeholder="' + esc(d.interest_rate != null && d.interest_rate_source !== 'manual' ? Number(d.interest_rate).toFixed(3) : 'e.g. 6.875') + '" value="' + esc(loan.interest_rate_manual != null ? String(loan.interest_rate_manual) : '') + '"/></label>' +
    '<label class="fld"><span>FICO</span><input type="number" step="1" min="300" max="850" id="liveEditFico" placeholder="' + esc(d.fico != null && d.fico_source !== 'manual' ? String(d.fico) : 'e.g. 760') + '" value="' + esc(loan.fico_manual != null ? String(loan.fico_manual) : '') + '"/></label>' +
    '<label class="fld"><span>Construction Loan</span>' + tri('liveEditConstr', loan.construction_manual != null ? Number(loan.construction_manual) : null) + '</label>' +
    '<label class="fld"><span>Doctor Loan</span>' + tri('liveEditDoctor', loan.doctor_manual != null ? Number(loan.doctor_manual) : null) + '</label>' +
    '</div><p class="sub" style="margin-top:4px">Filled from the linked Funding Voucher once the loan closes (Arive fills rate / FICO if the Zap sends <code>noteRate</code> / <code>estimatedFICO</code>). A value saved here wins; clear it to go back to the voucher.</p>' +
    '<div class="acts" style="margin-top:8px"><button type="button" class="btn solid" id="liveSaveTerms">Save Loan Terms</button><span class="sub" id="liveTermsStatus"></span></div>';
}
function liveBindLoanTerms(loan) {
  var btn = document.getElementById('liveSaveTerms');
  if (!btn) return;
  btn.onclick = function () {
    var st = document.getElementById('liveTermsStatus');
    var payload = {
      interest_rate: document.getElementById('liveEditRate').value.trim(),
      fico: document.getElementById('liveEditFico').value.trim(),
      construction_loan: document.getElementById('liveEditConstr').value,
      doctor_loan: document.getElementById('liveEditDoctor').value
    };
    btn.disabled = true; st.textContent = 'Saving…';
    api('/api/loans/' + loan.id, { method: 'PATCH', body: JSON.stringify(payload) }).then(function (r) {
      toast(r && r.unchanged && !(r.changes && r.changes.length) ? 'No Changes' : 'Loan Terms Saved');
      return api('/api/loans/' + loan.id).then(function (data) { liveRenderDetail(data.loan, data.notes || [], data.buyer_agent); return liveLoadLoans(); });
    }).catch(function (e) { st.textContent = e.message || 'Save failed'; btn.disabled = false; });
  };
}

/* ===== Remind Me Later (loan drawer + partner drawer) =====
 * Saves a dated to-do (kind smart_alert, category remind_later). It shows on Today's Smart Alerts card on its date;
 * Write Email there opens the composer with her note as rough notes (soft check-in rules). Nothing is ever sent. */
var RL_PLACEHOLDER = 'Ed was too busy to write a review after closing, asked to check back in a few weeks.';
function liveRlAddDays(n, months) {
  var k = liveTodayCT(); var p = k.split('-');
  var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  if (months) { var day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + months); var last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(day, last)); }
  else d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function liveRlMdy(k) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(k || '')); return m ? m[2] + '-' + m[3] + '-' + m[1] : ''; }
function liveRlIso(mdy) {
  var s = String(mdy || '').trim(), m = /^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/.exec(s);
  if (!m) { var x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return x ? s : ''; }
  var mm = ('0' + m[1]).slice(-2), dd = ('0' + m[2]).slice(-2);
  var d = new Date(Date.UTC(+m[3], +mm - 1, +dd));
  return (d.getUTCMonth() === +mm - 1 && d.getUTCDate() === +dd) ? m[3] + '-' + mm + '-' + dd : '';
}
function liveRlWeekday(k) { var p = String(k).split('-'); var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); return ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.getUTCDay()] || ''; }
function liveRlMeta(t) { if (t.person || t.data) return { person: t.person || {}, data: t.data || {} }; try { var m = JSON.parse(t.alert_meta || '{}') || {}; return { person: m.person || {}, data: m.data || {} }; } catch (e) { return { person: {}, data: {} }; } }
/** Open reminders for a loan or a partner, from the loaded to-dos (no extra request). */
function liveRemindersFor(opts) {
  return (LIVE_TODOS.items || []).filter(function (t) {
    if (t.kind !== 'smart_alert' || t.alert_category !== 'remind_later' || t.done) return false;
    if (opts.loanId) return Number(t.loan_id) === Number(opts.loanId);
    var p = liveRlMeta(t).person; return !!opts.partner && p.role === 'Partner' && String(p.partner_name || p.name || '').toLowerCase() === String(opts.partner).toLowerCase();
  }).sort(function (a, b) { return String(a.due_date || '').localeCompare(String(b.due_date || '')); });
}
function liveRemindersListHtml(opts) {
  var list = liveRemindersFor(opts);
  var h = '<div class="rl-list" id="liveRlList" data-loan="' + esc(String(opts.loanId || '')) + '" data-partner="' + esc(opts.partner || '') + '">';
  if (!list.length) return h + '</div>';
  var today = liveTodayCT();
  h += '<h3>Reminders</h3>';
  h += list.map(function (t) {
    var m = liveRlMeta(t), due = String(t.due_date || '').slice(0, 10);
    return '<div class="rl-row" data-rl-id="' + t.id + '"><div class="rl-main"><div class="rl-top"><b>' + esc(m.person.name || '') + '</b>' +
      (m.person.role ? ' <span class="sma-role ' + liveSmaRoleClass(m.person.role) + '">' + esc(m.person.role) + '</span>' : '') +
      ' <span class="sma-due' + (due < today ? ' over' : '') + '">' + (due <= today ? 'Due ' : 'On ') + esc(liveRlMdy(due)) + '</span></div>' +
      '<div class="rl-note">' + esc(m.data.note || t.alert_draft_notes || '') + '</div></div>' +
      '<div class="rl-acts"><button type="button" class="btn quiet tx-sm" data-rl-edit="' + t.id + '">Edit Date</button>' +
      '<button type="button" class="btn quiet tx-sm" data-rl-done="' + t.id + '">Mark Done</button>' +
      '<button type="button" class="btn quiet tx-sm rl-del" data-rl-del="' + t.id + '">Delete</button></div></div>';
  }).join('');
  return h + '</div>';
}
function liveRefreshRemindersList() {
  var box = document.getElementById('liveRlList'); if (!box) return;
  var opts = { loanId: box.getAttribute('data-loan') ? Number(box.getAttribute('data-loan')) : null, partner: box.getAttribute('data-partner') || '' };
  var tmp = document.createElement('div'); tmp.innerHTML = liveRemindersListHtml(opts);
  box.replaceWith(tmp.firstChild); liveWireRemindersList();
}
function liveWireRemindersList() {
  var box = document.getElementById('liveRlList'); if (!box) return;
  var after = function (msg) { return liveLoadTodos().then(function () { liveRefreshRemindersList(); toast(msg); if (S.tab === 'today') render(); }); };
  box.querySelectorAll('[data-rl-done]').forEach(function (b) { b.onclick = function () { b.disabled = true; api('/api/reminders/' + b.getAttribute('data-rl-done'), { method: 'PATCH', body: JSON.stringify({ done: true }) }).then(function () { return after('Reminder Marked Done'); }).catch(function (e) { b.disabled = false; toast(e.message || 'Update Failed'); }); }; });
  box.querySelectorAll('[data-rl-del]').forEach(function (b) { b.onclick = function () { if (!confirm('Delete This Reminder?')) return; b.disabled = true; api('/api/reminders/' + b.getAttribute('data-rl-del'), { method: 'DELETE' }).then(function () { return after('Reminder Deleted'); }).catch(function (e) { b.disabled = false; toast(e.message || 'Delete Failed'); }); }; });
  box.querySelectorAll('[data-rl-edit]').forEach(function (b) {
    b.onclick = function () {
      var id = Number(b.getAttribute('data-rl-edit'));
      var t = (LIVE_TODOS.items || []).filter(function (x) { return Number(x.id) === id; })[0]; if (!t) return;
      var m = liveRlMeta(t);
      liveOpenRemindLater({ editId: id, title: 'Edit Reminder', subtitle: (m.person.name || '') + (m.person.role ? ' · ' + m.person.role : ''), due: String(t.due_date || '').slice(0, 10), note: m.data.note || t.alert_draft_notes || '', people: [{ who: m.person.who || 'borrower', label: (m.person.name || 'Them') + (m.person.role ? ' (' + m.person.role + ')' : '') }] });
    };
  });
}
/** People on a loan the reminder can be for. */
function liveRlLoanPeople(loan) {
  var out = [{ who: 'borrower', label: (loan.borrower_name || 'Borrower') + ' (Borrower)' + (loan.borrower_email ? ' · ' + loan.borrower_email : '') }];
  var co = [loan.co_borrower_first_name, loan.co_borrower_last_name].filter(Boolean).join(' ');
  if (co || loan.co_borrower_email) out.push({ who: 'co_borrower', label: (co || 'Co-Borrower') + ' (Co-Borrower)' + (loan.co_borrower_email ? ' · ' + loan.co_borrower_email : '') });
  if (loan.buyer_agent_name || loan.buyer_agent_email) out.push({ who: 'buyer_agent', label: (loan.buyer_agent_name || 'Buyer’s Agent') + ' (Buyer’s Agent)' + (loan.buyer_agent_email ? ' · ' + loan.buyer_agent_email : '') });
  return out;
}
function liveOpenRemindLater(o) {
  var old = document.getElementById('rlModal'); if (old) old.remove();
  var picks = [['1 Week', 7], ['2 Weeks', 14], ['3 Weeks', 21], ['1 Month', 0, 1], ['3 Months', 0, 3]];
  var due = o.due || liveRlAddDays(14);
  var wrap = document.createElement('div'); wrap.id = 'rlModal'; wrap.className = 'tx-overlay';
  wrap.innerHTML = '<div class="tx-modal rl-modal" role="dialog" aria-modal="true" aria-labelledby="rlTitle">' +
    '<div class="dr-h"><div><h2 id="rlTitle">' + esc(o.title || 'Remind Me Later') + '</h2><p>' + esc(o.subtitle || '') + '</p></div><button type="button" class="btn quiet" id="rlClose">Close</button></div>' +
    '<label class="fld"><span>Who It’s For</span><select id="rlWho"' + (o.editId || o.people.length < 2 ? ' disabled' : '') + '>' + o.people.map(function (p) { return '<option value="' + esc(p.who) + '">' + esc(p.label) + '</option>'; }).join('') + '</select></label>' +
    '<div class="fld"><span>Remind Me On</span><div class="rl-picks" role="group" aria-label="Quick Picks">' +
      picks.map(function (p) { var k = liveRlAddDays(p[1], p[2]); return '<button type="button" class="rl-pick' + (k === due ? ' on' : '') + '" data-rl-pick="' + k + '">' + p[0] + '</button>'; }).join('') +
      '<button type="button" class="rl-pick" data-rl-pick="custom">Custom</button></div>' +
    '<div class="rl-date-row"><input type="text" id="rlDate" inputmode="numeric" maxlength="10" placeholder="MM-DD-YYYY" value="' + esc(liveRlMdy(due)) + '" aria-label="Date (MM-DD-YYYY)"><span class="sub" id="rlDateHint"></span></div></div>' +
    '<label class="fld"><span>What To Follow Up On</span><textarea id="rlNote" rows="3" maxlength="1000" placeholder="' + esc(RL_PLACEHOLDER) + '">' + esc(o.note || '') + '</textarea></label>' +
    '<p class="sub rl-help">On that date it shows on Today’s Smart Alerts card. Write Email there opens the composer with this note so the AI can draft a soft check-in. Nothing is sent automatically.</p>' +
    '<div class="acts"><button type="button" class="btn solid" id="rlSave">' + (o.editId ? 'Save Changes' : 'Save Reminder') + '</button><span class="sub" id="rlStatus" role="status"></span></div></div>';
  document.body.appendChild(wrap);
  var $ = function (id) { return document.getElementById(id); };
  var close = function () { wrap.remove(); };
  var hint = function () {
    var k = liveRlIso($('rlDate').value);
    $('rlDateHint').textContent = k ? liveRlWeekday(k) + (k < liveTodayCT() ? ' · In The Past' : '') : 'Use MM-DD-YYYY';
    wrap.querySelectorAll('[data-rl-pick]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-rl-pick') === k); });
  };
  hint();
  $('rlClose').onclick = close;
  wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
  wrap.querySelectorAll('[data-rl-pick]').forEach(function (b) {
    b.onclick = function () { var k = b.getAttribute('data-rl-pick'); if (k === 'custom') { $('rlDate').focus(); $('rlDate').select(); return; } $('rlDate').value = liveRlMdy(k); hint(); };
  });
  $('rlDate').oninput = hint;
  $('rlSave').onclick = function () {
    var k = liveRlIso($('rlDate').value), note = $('rlNote').value.trim(), st = $('rlStatus');
    if (!k) { st.textContent = 'Enter A Date As MM-DD-YYYY'; return; }
    if (k < liveTodayCT()) { st.textContent = 'Pick Today Or A Future Date'; return; }
    if (note.length < 3) { st.textContent = 'Add A Short Note'; return; }
    $('rlSave').disabled = true; st.textContent = 'Saving…';
    var req = o.editId
      ? api('/api/reminders/' + o.editId, { method: 'PATCH', body: JSON.stringify({ due_date: k, note: note }) })
      : api('/api/reminders', { method: 'POST', body: JSON.stringify(Object.assign({ due_date: k, note: note, who: $('rlWho').value }, o.payload || {})) });
    req.then(function () { return liveLoadTodos(); }).then(function () {
      close(); liveRefreshRemindersList(); if (o.onSaved) o.onSaved(); toast((o.editId ? 'Reminder Updated · ' : 'Reminder Set For ') + liveRlMdy(k)); if (S.tab === 'today') render();
    }).catch(function (e) { $('rlSave').disabled = false; st.textContent = e.message || 'Save Failed'; });
  };
  setTimeout(function () { var n = $('rlNote'); if (n && !o.editId) n.focus(); }, 0);
}
function liveRemindLoan(loan) {
  liveOpenRemindLater({ title: 'Remind Me Later', subtitle: liveHouseholdName(loan) || loan.borrower_name || 'Loan', people: liveRlLoanPeople(loan), payload: { loan_id: loan.id } });
}
function liveRemindPartner(name, email, company) {
  liveOpenRemindLater({ title: 'Remind Me Later', subtitle: name + (company ? ' · ' + company : ''), people: [{ who: 'partner', label: name + ' (Partner)' + (email ? ' · ' + email : '') }], payload: { partner_name: name } });
}
/** Smart Alerts card: Write Email for a due reminder (her note as rough notes + soft check-in rules). */
function liveWriteReminderEmail(a) {
  var m = liveRlMeta(a), P = m.person || {}, note = (m.data && m.data.note) || a.alert_draft_notes || '';
  var first = liveBorrowerFirstNames(P.name || '').split(/\s*&\s*/)[0] || P.name || '';
  var kind = P.role === 'Partner' ? 'partner' : P.who === 'buyer_agent' ? 'agent' : (P.loan_id ? 'loan' : 'client');
  liveOpenWriteEmail({
    kind: kind, loanId: P.loan_id || null, partnerName: kind === 'partner' ? (P.partner_name || P.name) : undefined,
    title: 'Write Email', subtitle: (P.name || 'Reminder') + (P.role ? ' · ' + P.role : '') + ' · Reminder',
    email: P.email || '', editableTo: true, savedEmail: P.email || '', first: first, hasNotes: false, notesUnknown: kind === 'loan', purpose: 'checkin',
    context: kind === 'partner' ? { company: P.company || '' } : kind === 'agent' ? { client: P.client || '', company: P.company || '' } : {}
  });
  var tries = 0;
  (function fill() {
    var ta = document.getElementById('weNotes');
    if (!ta) { if (++tries < 40) setTimeout(fill, 100); return; }
    if (!ta.value) ta.value = note;
    var hintEl = document.getElementById('weRlHint');
    if (!hintEl) { var p = document.createElement('p'); p.id = 'weRlHint'; p.className = 'sub rl-we-hint'; p.textContent = 'From Your Reminder · Draft With AI Writes A Soft, Warm Check-In In Your Voice' + (/\breview/i.test(note) ? ' And Won’t Ask For A Review Again' : '') + '.'; ta.parentNode.parentNode.insertBefore(p, ta.parentNode.nextSibling); }
    ta.focus();
  })();
}

/* ===== Loan Updates (Today, below the calendar): last 7 days, newest first; dead loans left out ===== */
var LIVE_LU = { filter: 'all', items: null, more: false, offset: 0, total: null, loading: false, at: 0, err: '' };
var LU_TEAM = { '{{LOA_EMAIL}}': '{{LOA_FIRST}}', '{{LO_EMAIL}}': '{{LO_FIRST}}', '{{PROC_EMAIL}}': '{{PROC_FIRST}}' };
function liveLuActor(a) {
  var s = String(a || '').toLowerCase();
  if (!s || s === 'arive') return 'Arive';
  return LU_TEAM[s] || liveTitleCaseWords(s.split('@')[0].replace(/[._-]+/g, ' '));
}
function liveLuStageLabel(v) {
  var s = String(v || '');
  if (!s) return '—';
  if (LIVE_TAB_LABELS[s.toLowerCase()]) return LIVE_TAB_LABELS[s.toLowerCase()];
  return /^[A-Z_]+$/.test(s) ? liveTitleCaseStage(s) : s;
}
function liveLoadLoanUpdates(reset) {
  if (LIVE_LU.loading) return;
  LIVE_LU.loading = true;
  var off = reset ? 0 : LIVE_LU.offset;
  api('/api/loan-updates?filter=' + encodeURIComponent(LIVE_LU.filter) + '&offset=' + off).then(function (d) {
    var list = (d && d.updates) || [];
    LIVE_LU.items = reset ? list : (LIVE_LU.items || []).concat(list);
    LIVE_LU.more = !!(d && d.more); LIVE_LU.offset = (d && d.next_offset) || 0;
    if (reset && d && d.total != null) LIVE_LU.total = d.total;
    if (reset) LIVE_LU.followups = (d && d.needs_followups) || [];
    LIVE_LU.err = ''; LIVE_LU.at = Date.now();
  }).catch(function (e) { LIVE_LU.err = e.message || 'Could Not Load Updates'; if (reset) LIVE_LU.items = LIVE_LU.items || []; })
    .then(function () { LIVE_LU.loading = false; var el = document.getElementById('td-loan-updates'); if (el) { var t = document.createElement('div'); t.innerHTML = liveLoanUpdatesHtml(); el.replaceWith(t.firstChild); liveLuClampCheck(); } });
}
function liveLoanUpdatesHtml() {
  if ((LIVE_LU.items == null || Date.now() - LIVE_LU.at > 180000) && !LIVE_LU.loading) setTimeout(function () { liveLoadLoanUpdates(true); }, 0);
  var f = LIVE_LU.filter;
  var h = '<section class="panel td-panel lu-panel" id="td-loan-updates"><div class="panel-h"><h2>Loan Updates</h2><span>' +
    (LIVE_LU.total != null ? liveCountPhrase(LIVE_LU.total, 'Update', 'Updates') + ' · Last 7 Days' : 'Last 7 Days') + '</span></div>';
  h += '<div class="lu-filters" role="group" aria-label="Filter Loan Updates">' + [['all', 'All'], ['stage', 'Stage Changes'], ['notes', 'Notes'], ['needs', 'Needs List'], ['emails', 'Emails & Texts']].map(function (x) {
    return '<button type="button" class="lu-f' + (f === x[0] ? ' on' : '') + '" data-act="lu-filter" data-id="' + x[0] + '" aria-pressed="' + (f === x[0]) + '">' + x[1] + '</button>';
  }).join('') + '</div>';
  var list = LIVE_LU.items;
  if (list == null) return h + '<div class="empty">Loading…</div></section>';
  if (LIVE_LU.err && !list.length) return h + '<div class="empty">' + esc(LIVE_LU.err) + '</div></section>';
  h += liveNeedsFollowupsHtml();
  if (!list.length) return h + '<div class="empty">No ' + (f === 'stage' ? 'Stage Changes' : f === 'notes' ? 'Notes' : f === 'needs' ? 'Needs Lists Sent' : f === 'emails' ? 'Emails Or Texts Started' : 'Loan Updates') + ' In The Last 7 Days.</div></section>';
  h += '<ul class="lu-list">' + list.map(liveLuRowHtml).join('') + '</ul>';
  setTimeout(liveLuClampCheck, 0);
  if (LIVE_LU.more) h += '<div class="lu-more"><button type="button" class="btn quiet" data-act="lu-more"' + (LIVE_LU.loading ? ' disabled' : '') + '>' + (LIVE_LU.loading ? 'Loading…' : 'Show More') + '</button></div>';
  return h + '</section>';
}

/* ===== Needs List Sent (drawer field, board chip, Today follow-ups) ===== */
function liveNeedsListChip(L) {
  if (!L || !L.needs_list_sent_date) return '';
  var k = String(L.needs_list_sent_date).slice(0, 10);
  return ' <span class="nl-chip" title="Needs List Sent ' + esc(liveRlMdy(k)) + '">Needs List ' + esc(k.slice(5, 7) + '-' + k.slice(8, 10)) + '</span>';
}
function liveNeedsListStatus(loan) {
  if (!loan.needs_list_sent_date) return 'Not Sent Yet';
  return 'Sent ' + liveRlMdy(loan.needs_list_sent_date) + (loan.needs_list_sent_by ? ' · Set By ' + liveLuActor(loan.needs_list_sent_by) : '') + (loan.needs_list_sent_at ? ' ' + liveFmtDateTimeCT(loan.needs_list_sent_at) + ' CT' : '');
}
function liveNeedsListHtml(loan) {
  var k = loan.needs_list_sent_date ? String(loan.needs_list_sent_date).slice(0, 10) : '';
  return '<div class="nl-box" id="liveNlBox"><div class="nl-head"><b>Needs List Sent</b><span class="sub" id="liveNlStatus">' + esc(liveNeedsListStatus(loan)) + '</span></div>' +
    '<div class="nl-ctrls"><input type="text" id="liveNlDate" inputmode="numeric" maxlength="10" placeholder="MM-DD-YYYY" aria-label="Needs List Sent Date (MM-DD-YYYY)" value="' + esc(liveRlMdy(k)) + '">' +
    '<button type="button" class="btn quiet tx-sm nl-pick" id="liveNlPick" title="Pick A Date" aria-label="Pick A Date">' + NL_CAL_ICON + '</button>' +
    '<input type="date" id="liveNlNative" class="nl-native" tabindex="-1" aria-hidden="true" max="' + esc(liveTodayCT()) + '" value="' + esc(k) + '">' +
    '<button type="button" class="btn solid tx-sm" id="liveNlToday">Today</button>' +
    '<button type="button" class="btn quiet tx-sm" id="liveNlSave">Save</button>' +
    '<button type="button" class="btn quiet tx-sm nl-clear" id="liveNlClear"' + (k ? '' : ' disabled') + '>Clear</button></div></div>';
}
var NL_CAL_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></svg>';
function liveWireNeedsList(loan) {
  var $ = function (id) { return document.getElementById(id); };
  if (!$('liveNlBox')) return;
  var save = function (iso) {
    var st = $('liveNlStatus');
    if (iso === null) { st.textContent = 'Use MM-DD-YYYY'; return; }
    if (iso && iso > liveTodayCT()) { st.textContent = 'Can’t Be A Future Date'; return; }
    ['liveNlToday', 'liveNlSave', 'liveNlClear'].forEach(function (b) { if ($(b)) $(b).disabled = true; });
    st.textContent = 'Saving…';
    api('/api/loans/' + loan.id + '/needs-list', { method: 'PATCH', body: JSON.stringify({ date: iso || '' }) }).then(function (r) {
      loan.needs_list_sent_date = r.needs_list_sent_date || null;
      loan.needs_list_sent_by = r.info && r.info.by; loan.needs_list_sent_at = r.info && r.info.at;
      $('liveNlDate').value = liveRlMdy(loan.needs_list_sent_date || ''); $('liveNlNative').value = loan.needs_list_sent_date || '';
      st.textContent = liveNeedsListStatus(loan);
      toast(loan.needs_list_sent_date ? 'Needs List Sent · ' + liveRlMdy(loan.needs_list_sent_date) : 'Needs List Date Cleared');
      LIVE_LU.at = 0;
      ((LIVE.lastPayload && LIVE.lastPayload.loans) || []).forEach(function (x) { if (x && x.id === loan.id) x.needs_list_sent_date = loan.needs_list_sent_date; });
    }).catch(function (e) { st.textContent = e.message || 'Save Failed'; })
      .then(function () { $('liveNlToday').disabled = false; $('liveNlSave').disabled = false; $('liveNlClear').disabled = !loan.needs_list_sent_date; });
  };
  var typed = function () { var v = $('liveNlDate').value.trim(); return v ? (liveRlIso(v) || null) : ''; };
  $('liveNlToday').onclick = function () { save(liveTodayCT()); };
  $('liveNlSave').onclick = function () { var v = typed(); if (v === '' ) { $('liveNlStatus').textContent = 'Enter A Date Or Use Clear'; return; } save(v); };
  $('liveNlClear').onclick = function () { save(''); };
  $('liveNlDate').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); $('liveNlSave').click(); } };
  $('liveNlPick').onclick = function () { var n = $('liveNlNative'); try { if (n.showPicker) n.showPicker(); else n.click(); } catch (e) { n.focus(); } };
  $('liveNlNative').onchange = function () { var v = $('liveNlNative').value; if (v) { $('liveNlDate').value = liveRlMdy(v); save(v); } };
}
function liveNeedsFollowupsHtml() {
  var list = LIVE_LU.followups || [];
  if (!list.length || LIVE_LU.filter === 'notes') return '';
  var today = liveTodayCT();
  return '<div class="nl-fu"><div class="nl-fu-h">Needs List Sent 5+ Days Ago, No Update</div><ul>' + list.map(function (r) {
    var name = liveHouseholdName({ borrower_name: r.borrower_name, co_borrower_first_name: r.co_first, co_borrower_last_name: r.co_last }) || r.borrower_name || 'Loan';
    var p = String(r.needs_list_sent_date).split('-'), t = today.split('-');
    var days = Math.round((Date.UTC(+t[0], +t[1] - 1, +t[2]) - Date.UTC(+p[0], +p[1] - 1, +p[2])) / 86400000);
    return '<li><button type="button" class="lu-open nl-fu-row" data-act="live-open" data-id="' + Number(r.loan_id) + '" title="Open Loan"><b class="lu-name">' + esc(name) + '</b><span class="lu-meta">Sent ' + esc(liveRlMdy(r.needs_list_sent_date)) + ' · ' + days + ' Days Ago</span></button></li>';
  }).join('') + '</ul></div>';
}

/* Loan Updates rows: every row says what happened (no bare "Note" / "Update" labels). */
var LU_FULL = {};
function liveLuRowHtml(u) {
  var name = liveHouseholdName({ borrower_name: u.borrower_name, co_borrower_first_name: u.co_first, co_borrower_last_name: u.co_last }) || u.borrower_name || 'Loan';
  var who = liveLuActor(u.actor), when = liveFmtDateTimeCT(u.at) + ' CT';
  var head = '', body = '', meta = when;
  if (u.type === 'note') {
    var full = LU_FULL[u.key], txt = full != null ? full : (u.body || '');
    var exp = LIVE_LU.open && LIVE_LU.open[u.key];
    body = '<div class="lu-text' + (exp ? ' open' : '') + '" data-lu-text="' + esc(u.key) + '">' + esc(txt) + (u.truncated && full == null && exp ? '…' : '') + '</div>' +
      '<button type="button" class="lu-toggle" data-act="lu-text" data-id="' + esc(u.key) + '" data-note="' + Number(u.id) + '" data-trunc="' + (u.truncated ? 1 : 0) + '"' + (u.truncated || exp ? '' : ' hidden') + '>' + (exp ? 'Show Less' : 'Show More') + '</button>';
    meta = esc(who) + ' · ' + esc(when);
    return liveLuLi(u, name, '', body, meta, 'note');
  }
  if (u.type === 'stage') {
    var by = ' <span class="lu-by">(' + esc(who) + ')</span>';
    head = u.old_value
      ? esc(liveLuStageLabel(u.old_value)) + ' <span class="lu-arrow" aria-label="to">→</span> <b>' + esc(liveLuStageLabel(u.new_value)) + '</b>' + by
      : 'Moved To <b>' + esc(liveLuStageLabel(u.new_value)) + '</b>' + by;
    return liveLuLi(u, name, head, '', esc(when), 'stage');
  }
  if (u.type === 'new_loan') {
    var bits = [u.new_value || u.current_stage ? liveLuStageLabel(u.new_value || u.current_stage) : '', u.loan_purpose || '', u.referral ? 'Referral: ' + u.referral : ''].filter(Boolean);
    head = '<b>New Loan</b>' + (bits.length ? ' · ' + esc(bits.join(' · ')) : '') + ' <span class="lu-by">(' + esc(who) + ')</span>';
    return liveLuLi(u, name, head, '', esc(when), 'new');
  }
  if (u.type === 'needs_list') {
    head = '<b>Needs List Sent – ' + esc(liveRlMdy(u.new_value)) + '</b> <span class="lu-by">(by ' + esc(who) + ')</span>' + (u.old_value ? ' <span class="sub">· Was ' + esc(liveRlMdy(u.old_value)) + '</span>' : '');
    return liveLuLi(u, name, head, '', esc(when), 'nl');
  }
  // email / text logs and automatic field edits
  var t = u.auto_title || '', d = u.auto_detail || '';
  if (t === 'Loan Details Updated') { head = '<b>' + esc(d) + '</b> <span class="lu-by">(' + esc(who) + ')</span>'; d = ''; }
  else if (t === 'Referral Partner Set') { head = 'Referral Partner <span class="lu-arrow">→</span> <b>' + esc(d) + '</b> <span class="lu-by">(' + esc(who) + ')</span>'; d = ''; }
  else head = '<b>' + esc(t || d) + '</b> <span class="lu-by">(' + esc(who) + ')</span>';
  if (t && d) body = '<div class="lu-detail">' + esc(d) + '</div>';
  return liveLuLi(u, name, head, body, esc(when), u.type === 'email' ? 'email' : 'auto');
}
function liveLuLi(u, name, head, body, meta, cls) {
  return '<li class="lu-row lu-' + cls + '" data-act="live-open" data-id="' + Number(u.loan_id) + '" tabindex="0" title="Open Loan">' +
    '<div class="lu-top"><b class="lu-name">' + esc(name) + '</b></div>' +
    (head ? '<div class="lu-line">' + head + '</div>' : '') + body +
    '<div class="lu-meta">' + meta + '</div></li>';
}
/** Show More only where the 3-line clamp actually hides text (or the server cut it at 500 chars). */
function liveLuClampCheck() {
  document.querySelectorAll('#td-loan-updates [data-lu-text]').forEach(function (el) {
    var b = el.parentNode.querySelector('.lu-toggle'); if (!b) return;
    if (el.classList.contains('open') || b.getAttribute('data-trunc') === '1') { b.hidden = false; return; }
    b.hidden = !(el.scrollHeight > el.clientHeight + 2);
  });
}
function liveLuToggleText(btn) {
  var key = btn.getAttribute('data-id');
  LIVE_LU.open = LIVE_LU.open || {};
  var el = document.querySelector('[data-lu-text="' + (window.CSS && CSS.escape ? CSS.escape(key) : key) + '"]');
  if (!el) return;
  var opening = !el.classList.contains('open');
  var finish = function () { el.classList.toggle('open', opening); LIVE_LU.open[key] = opening; btn.textContent = opening ? 'Show Less' : 'Show More'; btn.hidden = false; };
  if (opening && btn.getAttribute('data-trunc') === '1' && LU_FULL[key] == null) {
    btn.disabled = true; btn.textContent = 'Loading…';
    api('/api/loan-updates/note/' + btn.getAttribute('data-note')).then(function (r) { LU_FULL[key] = (r && r.body) || el.textContent; el.textContent = LU_FULL[key]; finish(); })
      .catch(function (e) { toast(e.message || 'Could Not Load The Full Note'); finish(); }).then(function () { btn.disabled = false; });
    return;
  }
  finish();
}
