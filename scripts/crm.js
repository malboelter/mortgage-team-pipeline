/* ===== CRM tab (10-31-2026): clients, client page, import, smart duplicates. Server: src/clients.js ===== */
/* Wrapped in an IIFE (10-31-2026 hotfix): loan-dashboard.js already has a global CRM (filter bars), crmFiltered and crmTitle.
   Only crmTabView / crmTabEnsure are shared with the shell; build-ui.cjs fails the build on duplicate top-level names. */
var crmTabView, crmTabEnsure;
(function () {
var CRMTAB = { list: null, loading: false, err: '', q: '', sort: 'name', dir: 1, view: 'list', clientId: null, detail: null, dupes: null, dupeStatus: 'open', showAllDupes: false, imp: null, scan: null, merge: null };
var CRM_IMPORT_FIELDS = [
  ['', '— Skip This Column —'], ['name', 'Client Name (Full)'], ['first_name', 'First Name'], ['last_name', 'Last Name'], ['co_borrower', 'Co-Borrower Name'],
  ['email', 'Email'], ['phone', 'Phone'], ['co_borrower_email', 'Co-Borrower Email'], ['co_borrower_phone', 'Co-Borrower Phone'],
  ['address', 'Property Address'], ['city', 'City'], ['state', 'State'], ['postal', 'Zip'], ['birthday', 'Birthday'], ['co_borrower_birthday', 'Co-Borrower Birthday'],
  ['closing_date', 'Closing Date'], ['loan_amount', 'Loan Amount'], ['lender', 'Lender'], ['purpose', 'Purpose'], ['partner', 'Referral Partner'], ['tags', 'Tags'], ['notes', 'Notes']
];
var CRM_GUESS = [
  ['co_borrower_email', /^(co|spouse|partner)[\s_-]*(borrower)?[\s_-]*e-?mail/i], ['co_borrower_phone', /^(co|spouse)[\s_-]*(borrower)?[\s_-]*(phone|cell|mobile)/i],
  ['co_borrower_birthday', /^(co|spouse)[\s_-]*(borrower)?[\s_-]*(birthday|dob|birth)/i], ['co_borrower', /^(co[\s_-]*borrower|co[\s_-]*client|spouse)(\s*name)?$/i],
  ['first_name', /^first(\s*name)?$|^fname$|^given/i], ['last_name', /^last(\s*name)?$|^lname$|^surname/i], ['name', /^(client|borrower|customer|full)?\s*name$|^client$|^borrower$|^customer$/i],
  ['email', /e-?mail/i], ['phone', /phone|cell|mobile|tel/i], ['birthday', /birth|dob|bday/i],
  ['closing_date', /clos(e|ing)|fund(ed|ing)?\s*date|^date$/i], ['loan_amount', /amount|loan\s*amt|balance|^loan$/i], ['lender', /lender|investor|bank/i],
  ['purpose', /purpose|purchase|refi|type/i], ['partner', /referr|partner|realtor|agent|source/i], ['address', /address|street|property/i],
  ['city', /^city$/i], ['state', /^state$|^st$/i], ['postal', /zip|postal/i], ['tags', /tag/i], ['notes', /note|comment|memo/i]
];

function crmFmtDate(v) { var s = String(v || '').slice(0, 10); var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return m ? m[2] + '-' + m[3] + '-' + m[1] : (v ? liveFormatDate(v) : '—'); }
function crmFmtDateTime(v) {
  if (!v) return '';
  var s = String(v); if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s)) s = s.replace(' ', 'T') + 'Z';
  var d = new Date(s); if (isNaN(d.getTime())) return String(v);
  try {
    var p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: '2-digit', day: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit' }).formatToParts(d);
    var g = function (t) { for (var i = 0; i < p.length; i++) if (p[i].type === t) return p[i].value; return ''; };
    return g('month') + '-' + g('day') + '-' + g('year') + ' ' + g('hour') + ':' + g('minute') + ' ' + g('dayPeriod') + ' CT';
  } catch (e) { return String(v); }
}
function crmPlural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
function crmMoney(n) { var x = Number(n); return x > 0 ? '$' + Math.round(x).toLocaleString('en-US') : ''; }
function crmPhone(p) { return p ? liveFmtPhone(p) : ''; }
function crmTabTitle(s) { return String(s || '').toLowerCase().replace(/_/g, ' ').replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }); }
function crmStage(L) {
  if (/^voucher:/.test(L.arive_loan_id || '')) return 'Funded (From Voucher)';
  if (/^import:/.test(L.arive_loan_id || '')) return 'Funded (Imported)';
  return crmTabTitle(L.stage || '');
}
function crmName(c) { return (c && (c.full_name || [c.first_name, c.last_name].filter(Boolean).join(' '))) || 'Client'; }
function crmTagChips(list) { return (list || []).map(function (t) { return '<span class="crmtab-tag' + (t === 'Repeat Client' ? ' rep' : t === 'Active Loan' ? ' act' : '') + '">' + esc(t) + '</span>'; }).join(''); }
function crmPaint() { if (S.tab !== 'crm') return; var v = document.getElementById('view'); if (v) v.innerHTML = viewCrm(); crmAfterPaint(); }

function crmEnsure() {
  if (CRMTAB.view === 'client' && CRMTAB.clientId && !CRMTAB.detail) return crmLoadClient(CRMTAB.clientId);
  if (CRMTAB.view === 'list' && !CRMTAB.list && !CRMTAB.loading) return crmLoadList();
  crmAfterPaint();
}
function crmLoadList() {
  CRMTAB.loading = true; CRMTAB.err = '';
  return Promise.all([api('/api/crm/clients'), api('/api/crm/dupes?status=' + CRMTAB.dupeStatus)]).then(function (r) {
    CRMTAB.list = r[0]; CRMTAB.dupes = r[1].dupes || []; CRMTAB.loading = false; crmPaint();
  }).catch(function (e) { CRMTAB.loading = false; CRMTAB.err = e.message || 'Could Not Load Clients'; crmPaint(); });
}
function crmLoadDupes() {
  return api('/api/crm/dupes?status=' + CRMTAB.dupeStatus).then(function (r) { CRMTAB.dupes = r.dupes || []; crmPaint(); });
}
function crmLoadClient(id) {
  CRMTAB.detail = null; crmPaint();
  return api('/api/crm/clients/' + id).then(function (d) {
    if (d.redirect) { CRMTAB.clientId = d.redirect; return crmLoadClient(d.redirect); }
    CRMTAB.detail = d; crmPaint();
  }).catch(function (e) { CRMTAB.detail = { error: e.message || 'Could Not Load Client' }; crmPaint(); });
}

function viewCrm() {
  if (CRMTAB.view === 'client') return crmClientHTML();
  if (CRMTAB.view === 'import') return crmImportHTML();
  return crmListHTML();
}

/* ---------- List ---------- */
function crmTabFiltered() {
  var rows = (CRMTAB.list && CRMTAB.list.clients) || [];
  var q = CRMTAB.q.trim().toLowerCase(), qd = q.replace(/\D/g, '');
  if (q) rows = rows.filter(function (c) {
    var hay = [crmName(c), c.email, c.partner, (c.tag_list || []).join(' '), c.city, c.state].join(' ').toLowerCase();
    return hay.indexOf(q) >= 0 || (qd.length >= 3 && String(c.phone || '').indexOf(qd) >= 0);
  });
  var k = CRMTAB.sort, d = CRMTAB.dir;
  var val = function (c) {
    if (k === 'name') return (String(c.last_name || '') + ' ' + String(c.first_name || '')).toLowerCase();
    if (k === 'loans') return c.n_loans || 0;
    if (k === 'closed') return c.last_closed || '';
    if (k === 'tags') return (c.tag_list || []).join(',').toLowerCase();
    return String(c[k] || '').toLowerCase();
  };
  return rows.slice().sort(function (a, b) {
    var x = val(a), y = val(b);
    var ex = x === '' || x == null, ey = y === '' || y == null;
    if (ex !== ey) return ex ? 1 : -1;
    return (x < y ? -1 : x > y ? 1 : 0) * d || (a.id - b.id);
  });
}
function crmTableHTML() {
  var rows = crmTabFiltered();
  var th = function (k, label) { var on = CRMTAB.sort === k; return '<th><button type="button" data-crmtab="sort" data-id="' + k + '"' + (on ? ' class="on"' : '') + '>' + label + (on ? (CRMTAB.dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>'; };
  var body = rows.slice(0, 400).map(function (c) {
    return '<tr data-crmtab="open-client" data-id="' + c.id + '" tabindex="0"><td><span class="crmtab-nm">' + esc(crmName(c)) + '</span>' + (c.city || c.state ? '<span class="sub">' + esc([c.city, c.state].filter(Boolean).join(', ')) + '</span>' : '') + '</td>' +
      '<td>' + esc(c.email || '') + '</td><td class="nw">' + esc(crmPhone(c.phone)) + '</td><td class="num">' + (c.n_loans || 0) + '</td>' +
      '<td class="nw">' + (c.last_closed ? crmFmtDate(c.last_closed) : '—') + '</td><td>' + esc(c.partner || '') + '</td><td>' + crmTagChips(c.tag_list) + '</td></tr>';
  }).join('');
  return '<table class="crmtab-table"><thead><tr>' + th('name', 'Name') + th('email', 'Email') + th('phone', 'Phone') + th('loans', '# Loans') + th('closed', 'Last Closed') + th('partner', 'Partner') + th('tags', 'Tags') + '</tr></thead><tbody>' +
    (body || '<tr><td colspan="7" class="empty">No Clients Match</td></tr>') + '</tbody></table>' +
    (rows.length > 400 ? '<p class="sub crmtab-more">Showing 400 Of ' + rows.length + ' — Search To Narrow</p>' : '');
}
function crmListHTML() {
  if (CRMTAB.err) return '<div class="empty">' + esc(CRMTAB.err) + ' <button class="btn quiet" data-crmtab="reload">Try Again</button></div>';
  if (!CRMTAB.list) return '<div class="empty">Loading Clients…</div>';
  var all = CRMTAB.list.clients || [];
  var repeat = all.filter(function (c) { return c.n_loans >= 2; }).length;
  return '<div class="crmtab">' +
    '<div class="crmtab-bar"><input type="search" id="crmQ" class="crmtab-q" placeholder="Search Name, Email, Phone, Partner Or Tag" value="' + esc(CRMTAB.q) + '" aria-label="Search Clients">' +
    '<span class="sub" id="crmCount">' + all.length + ' Clients · ' + repeat + ' Repeat</span><span class="crmtab-sp"></span>' +
    '<button type="button" class="btn quiet" data-crmtab="scan">' + (CRMTAB.scan ? esc(CRMTAB.scan) : 'Rescan Duplicates') + '</button>' +
    '<button type="button" class="btn solid" data-crmtab="import">Import Past Clients</button></div>' +
    crmDupesPanelHTML() +
    '<div class="crmtab-card" id="crmTableWrap">' + crmTableHTML() + '</div></div>';
}

/* ---------- Duplicates ---------- */
function crmSideHTML(c, other) {
  if (!c) return '<div class="crmtab-side">—</div>';
  var diff = function (f) { return other && String(c[f] || '').toLowerCase() !== String(other[f] || '').toLowerCase() ? ' class="df"' : ''; };
  var loans = (c.loans || []).slice(0, 5).map(function (L) {
    return '<li>' + esc(L.loan_purpose || 'Loan') + ' · ' + (L.status === 'closed' ? 'Closed ' + crmFmtDate(L.est_closing_date) : crmTabTitle(L.status)) + (L.property_address ? ' · ' + esc(L.property_address) : '') + '</li>';
  }).join('');
  return '<div class="crmtab-side"><button type="button" class="crmtab-link" data-crmtab="open-client" data-id="' + c.id + '">' + esc(crmName(c)) + '</button>' +
    '<dl><dt>Email</dt><dd' + diff('email') + '>' + esc(c.email || '—') + '</dd><dt>Phone</dt><dd' + diff('phone') + '>' + esc(crmPhone(c.phone) || '—') + '</dd>' +
    '<dt>Address</dt><dd' + diff('address') + '>' + esc([c.address, c.city, c.state].filter(Boolean).join(', ') || '—') + '</dd>' +
    '<dt>Birthday</dt><dd' + diff('birthday') + '>' + (c.birthday ? crmFmtDate(c.birthday) : '—') + '</dd>' +
    '<dt>Loans</dt><dd>' + (c.loans || []).length + '</dd></dl>' + (loans ? '<ul class="crmtab-mini">' + loans + '</ul>' : '') + '</div>';
}
function crmPairHTML(d) {
  return '<div class="crmtab-pair" data-dupe="' + d.id + '"><div class="crmtab-why"><span class="crmtab-score">Match ' + d.score + '%</span>' +
    (d.reasons || []).map(function (r) { return '<span class="crmtab-reason">' + esc(r) + '</span>'; }).join('') + '</div>' +
    '<div class="crmtab-pair-cols">' + crmSideHTML(d.a, d.b) + crmSideHTML(d.b, d.a) + '</div>' +
    '<div class="crmtab-acts"><button type="button" class="btn solid" data-crmtab="merge-open" data-id="' + d.id + '">Merge…</button>' +
    '<button type="button" class="btn quiet" data-crmtab="dupe" data-id="' + d.id + '" data-v="not_dupe">Not A Duplicate</button>' +
    (d.status === 'later' ? '<button type="button" class="btn quiet" data-crmtab="dupe" data-id="' + d.id + '" data-v="open">Move Back To Open</button>'
      : '<button type="button" class="btn quiet" data-crmtab="dupe" data-id="' + d.id + '" data-v="later">Decide Later</button>') + '</div></div>';
}
function crmDupesPanelHTML() {
  var list = CRMTAB.dupes || [];
  var shown = CRMTAB.showAllDupes ? list : list.slice(0, 2);
  var n = CRMTAB.dupeStatus === 'open' ? (CRMTAB.list && CRMTAB.list.open_dupes) || list.length : list.length;
  return '<section class="crmtab-card crmtab-dupes"><div class="crmtab-dh"><h2>Possible Duplicates <span class="crmtab-count">' + n + '</span></h2>' +
    '<div class="crmtab-seg" role="group" aria-label="Duplicate Filter"><button type="button" data-crmtab="dupe-status" data-id="open" aria-pressed="' + (CRMTAB.dupeStatus === 'open') + '">Open</button>' +
    '<button type="button" data-crmtab="dupe-status" data-id="later" aria-pressed="' + (CRMTAB.dupeStatus === 'later') + '">Decide Later</button></div></div>' +
    '<p class="sub">Two client records that may be the same person. Separate loans for one person are not duplicates — they already sit under one client. Nothing merges unless you click Merge.</p>' +
    (list.length ? shown.map(crmPairHTML).join('') : '<p class="crmtab-none">No ' + (CRMTAB.dupeStatus === 'open' ? 'Open' : 'Deferred') + ' Duplicates</p>') +
    (list.length > shown.length ? '<button type="button" class="btn quiet crmtab-all" data-crmtab="dupes-all">Show All ' + list.length + '</button>' : '') +
    (CRMTAB.showAllDupes && list.length > 2 ? '<button type="button" class="btn quiet crmtab-all" data-crmtab="dupes-all">Show Fewer</button>' : '') + '</section>';
}
var CRM_MERGE_FIELDS = [['first_name', 'First Name'], ['last_name', 'Last Name'], ['email', 'Email'], ['phone', 'Phone'], ['address', 'Address'], ['city', 'City'], ['state', 'State'], ['postal', 'Zip'], ['birthday', 'Birthday'], ['tags', 'Tags']];
function crmOpenMerge(d, keep) {
  var a = d.a, b = d.b;
  var keepA = (a.loans || []).length > (b.loans || []).length || ((a.loans || []).length === (b.loans || []).length && a.id < b.id);
  var M = { d: d, keep: keep || (keepA ? 'a' : 'b'), pick: {} };
  CRM_MERGE_FIELDS.forEach(function (f) {
    var k = f[0], va = a[k], vb = b[k], ma = (a.manual_fields || []).indexOf(k) >= 0, mb = (b.manual_fields || []).indexOf(k) >= 0;
    var sv = M.keep === 'a' ? va : vb, ov = M.keep === 'a' ? vb : va, sm = M.keep === 'a' ? ma : mb, om = M.keep === 'a' ? mb : ma;
    var useOther = (!sv && ov) || (ov && om && !sm);
    M.pick[k] = k === 'tags' && va && vb && va !== vb ? 'both' : (useOther ? (M.keep === 'a' ? 'b' : 'a') : M.keep);
  });
  CRMTAB.merge = M; crmRenderMerge();
}
function crmRenderMerge() {
  var M = CRMTAB.merge; if (!M) return;
  var a = M.d.a, b = M.d.b;
  var old = document.getElementById('crmMerge'); if (old) old.remove();
  var cell = function (k, side, v) {
    var man = ((side === 'a' ? a : b).manual_fields || []).indexOf(k) >= 0;
    var shown = k === 'phone' ? crmPhone(v) : k === 'birthday' ? (v ? crmFmtDate(v) : '') : v;
    return '<td><label class="crmtab-pick"><input type="radio" name="mf_' + k + '" value="' + side + '"' + (M.pick[k] === side ? ' checked' : '') + (v ? '' : ' disabled') + '> <span>' + esc(shown || '—') + '</span>' + (man ? ' <em>Edited By Hand</em>' : '') + '</label></td>';
  };
  var rows = CRM_MERGE_FIELDS.map(function (f) {
    var k = f[0];
    return '<tr><th>' + f[1] + '</th>' + cell(k, 'a', a[k]) + cell(k, 'b', b[k]) + '</tr>' +
      (k === 'tags' && a.tags && b.tags && a.tags !== b.tags ? '<tr><th></th><td colspan="2"><label class="crmtab-pick"><input type="radio" name="mf_tags" value="both"' + (M.pick.tags === 'both' ? ' checked' : '') + '> <span>Combine Both</span></label></td></tr>' : '');
  }).join('');
  var lose = M.keep === 'a' ? b : a;
  var w = document.createElement('div'); w.id = 'crmMerge'; w.className = 'tx-overlay';
  w.innerHTML = '<div class="tx-modal crmtab-merge" role="dialog" aria-modal="true" aria-labelledby="crmMT"><div class="dr-h"><div><h2 id="crmMT">Merge Clients</h2><p>Pick the record to keep and the winning value for each field. Hand-edited values are picked first.</p></div><button type="button" class="btn quiet" data-crmtab="merge-close">Close</button></div>' +
    '<table class="crmtab-mt"><thead><tr><th>Keep</th><th><label class="crmtab-pick"><input type="radio" name="mkeep" value="a"' + (M.keep === 'a' ? ' checked' : '') + '> <b>' + esc(crmName(a)) + '</b></label><span class="sub">' + (a.loans || []).length + ' Loans</span></th>' +
    '<th><label class="crmtab-pick"><input type="radio" name="mkeep" value="b"' + (M.keep === 'b' ? ' checked' : '') + '> <b>' + esc(crmName(b)) + '</b></label><span class="sub">' + (b.loans || []).length + ' Loans</span></th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<p class="sub crmtab-mnote">' + ((lose.loans || []).length === 1 ? 'The 1 loan from ' + esc(crmName(lose)) + ' moves' : 'All ' + (lose.loans || []).length + ' loans from ' + esc(crmName(lose)) + ' move') + ' to the kept client, with their funding vouchers, post-close to-dos, reminders and notes. Loans are never merged or deleted. The merge is logged.</p>' +
    '<div class="acts"><button type="button" class="btn solid" data-crmtab="merge-go">Merge Into ' + esc(crmName(M.keep === 'a' ? a : b)) + '</button><span class="sub" id="crmMergeSt" role="status"></span></div></div>';
  document.body.appendChild(w);
  w.addEventListener('change', function (e) {
    var t = e.target; if (!t || t.type !== 'radio') return;
    if (t.name === 'mkeep') { crmOpenMerge(M.d, t.value); return; }
    M.pick[t.name.slice(3)] = t.value;
  });
  w.addEventListener('click', function (e) { if (e.target === w) crmCloseMerge(); });
}
function crmCloseMerge() { var w = document.getElementById('crmMerge'); if (w) w.remove(); CRMTAB.merge = null; }
function crmDoMerge() {
  var M = CRMTAB.merge; if (!M) return;
  var s = M.keep === 'a' ? M.d.a : M.d.b, m = M.keep === 'a' ? M.d.b : M.d.a;
  var choices = {};
  Object.keys(M.pick).forEach(function (k) { var p = M.pick[k]; choices[k] = p === 'both' ? 'both' : (p === M.keep ? 'survivor' : 'merged'); });
  var st = document.getElementById('crmMergeSt'); if (st) st.textContent = 'Merging…';
  api('/api/crm/merge', { method: 'POST', body: JSON.stringify({ survivor_id: s.id, merged_id: m.id, choices: choices, dupe_id: M.d.id }) }).then(function (r) {
    crmCloseMerge();
    toast('Merged · ' + r.moved.loans + ' Loan' + (r.moved.loans === 1 ? '' : 's') + ' Moved To ' + crmName(s));
    CRMTAB.list = null; CRMTAB.detail = null;
    if (CRMTAB.view === 'client') { CRMTAB.clientId = s.id; crmLoadClient(s.id); } else crmLoadList();
  }).catch(function (e) { if (st) st.textContent = e.message || 'Merge Failed'; });
}
function crmRescan() {
  var after = 0, pairs = 0;
  var step = function () {
    CRMTAB.scan = 'Scanning…'; var b = document.querySelector('[data-crmtab="scan"]'); if (b) b.textContent = 'Scanning… ' + pairs + ' Found';
    return api('/api/crm/dupes/scan', { method: 'POST', body: JSON.stringify({ after_id: after }) }).then(function (r) {
      pairs += r.pairs || 0;
      if (r.next_after_id) { after = r.next_after_id; return step(); }
      CRMTAB.scan = null; toast('Duplicate Scan Done'); CRMTAB.list = null; return crmLoadList();
    });
  };
  step().catch(function (e) { CRMTAB.scan = null; toast(e.message || 'Scan Failed'); crmPaint(); });
}

/* ---------- Client Page ---------- */
function crmClientHTML() {
  var d = CRMTAB.detail;
  var back = '<button type="button" class="btn quiet crmtab-back" data-crmtab="back">← All Clients</button>';
  if (!d) return '<div class="crmtab">' + back + '<div class="empty">Loading Client…</div></div>';
  if (d.error) return '<div class="crmtab">' + back + '<div class="empty">' + esc(d.error) + '</div></div>';
  var c = d.client, loans = d.loans || [];
  var closed = loans.filter(function (L) { return L.status === 'closed'; });
  var last = closed.map(function (L) { return String(L.est_closing_date || '').slice(0, 10); }).filter(Boolean).sort().pop();
  var vByLoan = {};
  ((d.vouchers && d.vouchers.linked) || []).forEach(function (v) { (vByLoan[v.loan_id] = vByLoan[v.loan_id] || []).push(v); });
  var nV = ((d.vouchers && d.vouchers.linked) || []).length;
  var f = function (k, label, val, ph, wide) { return '<label class="fld' + (wide ? ' wide' : '') + '"><span>' + label + '</span><input id="crmF_' + k + '" value="' + esc(val || '') + '"' + (ph ? ' placeholder="' + ph + '"' : '') + '></label>'; };
  var contact = '<section class="crmtab-card"><h2>Contact Info</h2><div class="crmtab-form">' +
    f('first_name', 'First Name', c.first_name) + f('last_name', 'Last Name', c.last_name) + f('email', 'Email', c.email, '', true) + f('phone', 'Phone', crmPhone(c.phone)) +
    f('birthday', 'Birthday', c.birthday ? crmFmtDate(c.birthday) : '', 'MM-DD-YYYY') + f('address', 'Address', c.address, '', true) + f('city', 'City', c.city) + f('state', 'State', c.state) + f('postal', 'Zip', c.postal) +
    f('tags', 'Tags (Comma Separated)', c.tags, 'Vip, Investor', true) + '</div>' +
    '<div class="acts"><button type="button" class="btn solid" data-crmtab="save-client">Save Contact Info</button><span class="sub" id="crmSaveSt" role="status"></span></div>' +
    '<p class="sub">A birthday saved here also goes on each of this client’s loans, so the birthday email to-do follows it.</p></section>';
  var dupes = (d.dupes || []).length ? '<section class="crmtab-card crmtab-warn"><h2>Possible Duplicate</h2>' + d.dupes.map(function (x) {
    return '<p><button type="button" class="crmtab-link" data-crmtab="open-client" data-id="' + x.other_id + '">' + esc(x.other_name || 'Client') + '</button> · Match ' + x.score + '% · ' + esc((x.reasons || []).join(', ')) + '</p>';
  }).join('') + '<p class="sub">Review it in Possible Duplicates on the CRM list.</p></section>' : '';
  var todos = (d.todos || []).map(function (t) {
    var lab = t.alert_category === 'remind_later' ? 'Reminder' : crmTabTitle(t.kind || 'To-Do');
    return '<li class="' + (t.done ? 'done' : '') + '"><span class="crmtab-tk">' + esc(lab) + '</span><span class="crmtab-tt">' + esc(t.text) + '</span><span class="sub nw">' + (t.done ? 'Done' : 'Due ' + crmFmtDate(t.due_date)) + '</span></li>';
  }).join('');
  var actions = '<section class="crmtab-card"><div class="crmtab-dh"><h2>Action Items</h2>' + (loans.length ? '<button type="button" class="btn quiet" data-crmtab="remind">Remind Me Later</button>' : '') + '</div>' +
    (todos ? '<ul class="crmtab-todos">' + todos + '</ul>' : '<p class="crmtab-none">No Post-Close To-Dos Or Reminders</p>') +
    '<p class="sub">Day-after, first payment, 6-month, anniversary and birthday to-dos come from each closed loan. Open the loan to write the email.</p></section>';
  var loanCards = loans.map(function (L) {
    var vs = (vByLoan[L.id] || []).map(function (v) {
      return '<div class="crmtab-v"><span class="crmtab-vt">Funding Voucher #' + esc(v.id) + '</span> Closed ' + crmFmtDate(v.closing_date) + (v.loan_amount ? ' · ' + crmMoney(v.loan_amount) : '') + (v.investor ? ' · ' + esc(v.investor) : '') +
        (v.purchase_refinance ? ' · ' + esc(v.purchase_refinance) : '') + (v.status ? ' · ' + esc(crmTabTitle(v.status)) : '') + (v.referral_contact ? '<span class="sub">Referral: ' + esc(v.referral_contact) + '</span>' : '') + '</div>';
    }).join('');
    return '<div class="crmtab-loan"><div class="crmtab-lh"><span class="crmtab-st ' + L.status + '">' + crmTabTitle(L.status) + '</span><b>' + esc(L.loan_purpose || 'Loan') + (L.base_loan_amount ? ' · ' + crmMoney(L.base_loan_amount) : '') + '</b>' +
      '<span class="crmtab-sp"></span><button type="button" class="btn quiet" data-crmtab="open-loan" data-id="' + L.id + '">Open Loan</button></div>' +
      '<dl class="crmtab-ld"><dt>Stage</dt><dd>' + esc(crmStage(L)) + '</dd><dt>Closing</dt><dd>' + (L.est_closing_date ? crmFmtDate(L.est_closing_date) : '—') + '</dd><dt>Lender</dt><dd>' + esc(L.lender || '—') + '</dd>' +
      '<dt>Partner</dt><dd>' + esc(L.referral_name || '—') + '</dd><dt>Role</dt><dd>' + (L.role === 'co_borrower' ? 'Co-Borrower' : 'Borrower') + '</dd><dt>Property</dt><dd>' + esc([L.property_address, L.property_city, L.property_state].filter(Boolean).join(', ') || '—') + '</dd></dl>' +
      (vs ? '<div class="crmtab-vs">' + vs + '</div>' : '') + '</div>';
  }).join('');
  var unl = ((d.vouchers && d.vouchers.unlinked) || []).map(function (v) { return '<li>#' + esc(v.id) + ' · ' + esc(v.borrower) + ' · Closed ' + crmFmtDate(v.closing_date) + (v.loan_amount ? ' · ' + crmMoney(v.loan_amount) : '') + '</li>'; }).join('');
  var loansCard = '<section class="crmtab-card"><div class="crmtab-dh"><h2>Loans <span class="crmtab-count">' + loans.length + '</span></h2><span class="sub">' + nV + ' Funding Voucher' + (nV === 1 ? '' : 's') + ' Linked</span></div>' + (loanCards || '<p class="crmtab-none">No Loans Yet</p>') +
    (unl ? '<div class="crmtab-unl"><b>Other Funding Vouchers With This Name</b><span class="sub">Not linked to any loan. Link one from the loan’s Funding Voucher section if it is this client.</span><ul>' + unl + '</ul></div>' : '') + '</section>';
  var tl = (d.timeline || []).map(crmTimelineItem).join('');
  var timeline = '<section class="crmtab-card"><h2>Notes &amp; History</h2><div class="crmtab-note"><textarea id="crmNote" rows="2" maxlength="4000" placeholder="Add A Client Note"></textarea><button type="button" class="btn solid" data-crmtab="add-note">Save Note</button></div>' +
    (tl ? '<ul class="crmtab-tl">' + tl + '</ul>' : '<p class="crmtab-none">No History Yet</p>') + '</section>';
  return '<div class="crmtab crmtab-client">' + back + '<div class="crmtab-ch"><h2>' + esc(crmName(c)) + '</h2>' + crmTagChips(c.tag_list) +
    '<span class="sub">' + loans.length + ' Loan' + (loans.length === 1 ? '' : 's') + (last ? ' · Last Closed ' + crmFmtDate(last) : '') + (c.source === 'import' ? ' · Imported' : '') + '</span></div>' +
    '<div class="crmtab-grid"><div>' + contact + dupes + actions + '</div><div>' + loansCard + timeline + '</div></div></div>';
}
function crmTimelineItem(t) {
  var label, body = t.body || '';
  if (t.type === 'event:stage') { label = 'Stage Change'; body = crmTabTitle(t.old) + ' → ' + crmTabTitle(t.new); }
  else if (t.type === 'event:board') { label = 'Moved'; body = crmTabTitle(t.old || 'Active') + ' → ' + crmTabTitle(t.new); }
  else if (t.type === 'event:created') { label = 'New Loan'; body = 'Loan created in Arive'; }
  else if (t.type === 'event:needs_list_sent') { label = 'Needs List Sent'; body = t.new ? crmFmtDate(t.new) : ''; }
  else if (t.type === 'event:needs_list_cleared') { label = 'Needs List Cleared'; }
  else if (/^event:/.test(t.type)) { label = crmTabTitle(t.type.slice(6)); body = [t.old, t.new].filter(Boolean).join(' → '); }
  else if (/^client:/.test(t.type)) label = { 'client:note': 'Client Note', 'client:import': 'Imported', 'client:edit': 'Contact Updated', 'client:merge': 'Merged' }[t.type] || 'Client';
  else label = { note: 'Note', edit: 'Loan Edit', email: 'Email', move: 'Moved', tracker: 'Trackers', system: 'System' }[t.type] || crmTabTitle(t.type);
  var by = t.by ? String(t.by).split('@')[0] : '';
  return '<li><div class="crmtab-tlh"><span class="crmtab-tk">' + esc(label) + '</span>' + (t.loan ? '<span class="sub">' + esc(t.loan) + '</span>' : '') + '<span class="crmtab-sp"></span><span class="sub nw">' + esc(crmFmtDateTime(t.at)) + (by ? ' · ' + esc(crmTabTitle(by)) : '') + '</span></div>' +
    (body ? '<div class="crmtab-tlb">' + esc(String(body).slice(0, 600)) + '</div>' : '') + '</li>';
}
function crmSaveClient() {
  var keys = ['first_name', 'last_name', 'email', 'phone', 'birthday', 'address', 'city', 'state', 'postal', 'tags'];
  var body = {}; keys.forEach(function (k) { var el = document.getElementById('crmF_' + k); if (el) body[k] = el.value; });
  if (body.birthday) { var iso = liveRlIso(body.birthday); if (!iso) { document.getElementById('crmSaveSt').textContent = 'Birthday Must Be MM-DD-YYYY'; return; } body.birthday = iso; }
  var st = document.getElementById('crmSaveSt'); st.textContent = 'Saving…';
  api('/api/crm/clients/' + CRMTAB.clientId, { method: 'PATCH', body: JSON.stringify(body) }).then(function (r) {
    toast(r.unchanged ? 'No Changes' : 'Contact Info Saved' + (r.birthday_loans ? ' · Birthday On ' + r.birthday_loans + ' Loan' + (r.birthday_loans === 1 ? '' : 's') : ''));
    CRMTAB.list = null; crmLoadClient(CRMTAB.clientId);
  }).catch(function (e) { st.textContent = e.message || 'Save Failed'; });
}
function crmRemind() {
  var d = CRMTAB.detail; if (!d || !d.loans.length) return;
  var L = d.loans.filter(function (x) { return x.status === 'closed'; })[0] || d.loans[0];
  var who = L.role === 'co_borrower' ? 'co_borrower' : 'borrower';
  liveOpenRemindLater({ title: 'Remind Me Later', subtitle: crmName(d.client), people: [{ who: who, label: crmName(d.client) + ' (Client)' + (d.client.email ? ' · ' + d.client.email : '') }], payload: { loan_id: L.id },
    onSaved: function () { crmLoadClient(CRMTAB.clientId); } });
}

/* ---------- Import ---------- */
function crmParseCsv(text) {
  var rows = [], row = [], cur = '', q = false;
  text = String(text || '').replace(/^\uFEFF/, '');
  var delim = (text.split('\n')[0].match(/\t/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; rows.push(row); row = []; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
}
function crmUnzip(buf) {
  var dv = new DataView(buf), u8 = new Uint8Array(buf), eocd = -1;
  for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return Promise.reject(new Error('Not A Valid XLSX File'));
  var n = dv.getUint16(eocd + 10, true), off = dv.getUint32(eocd + 16, true), files = {};
  var td = new TextDecoder();
  for (var k = 0; k < n; k++) {
    var method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), nl = dv.getUint16(off + 28, true), el = dv.getUint16(off + 30, true), cl = dv.getUint16(off + 32, true), lho = dv.getUint32(off + 42, true);
    var name = td.decode(u8.subarray(off + 46, off + 46 + nl));
    var lnl = dv.getUint16(lho + 26, true), lel = dv.getUint16(lho + 28, true);
    files[name] = { method: method, data: u8.subarray(lho + 30 + lnl + lel, lho + 30 + lnl + lel + csize) };
    off += 46 + nl + el + cl;
  }
  var read = function (name) {
    var f = files[name]; if (!f) return Promise.resolve(null);
    if (f.method === 0) return Promise.resolve(td.decode(f.data));
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('This Browser Cannot Read XLSX — Save As CSV'));
    var ds = new DecompressionStream('deflate-raw');
    return new Response(new Blob([f.data]).stream().pipeThrough(ds)).text();
  };
  return Promise.resolve({ files: files, read: read });
}
function crmParseXlsx(buf) {
  return crmUnzip(buf).then(function (z) {
    return Promise.all([z.read('xl/sharedStrings.xml'), z.read('xl/workbook.xml'), z.read('xl/_rels/workbook.xml.rels')]).then(function (r) {
      var P = new DOMParser(), shared = [];
      if (r[0]) { var sd = P.parseFromString(r[0], 'application/xml'); Array.prototype.forEach.call(sd.getElementsByTagName('si'), function (si) { var t = ''; Array.prototype.forEach.call(si.getElementsByTagName('t'), function (x) { t += x.textContent; }); shared.push(t); }); }
      var sheetPath = 'xl/worksheets/sheet1.xml';
      try {
        var wb = P.parseFromString(r[1], 'application/xml'), first = wb.getElementsByTagName('sheet')[0];
        var rid = first && (first.getAttribute('r:id') || first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
        var rels = P.parseFromString(r[2], 'application/xml');
        Array.prototype.forEach.call(rels.getElementsByTagName('Relationship'), function (x) { if (x.getAttribute('Id') === rid) { var t = x.getAttribute('Target'); sheetPath = t.charAt(0) === '/' ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''); } });
      } catch (e) {}
      return z.read(sheetPath).then(function (xml) {
        if (!xml) throw new Error('No Sheet Found In XLSX');
        var sh = P.parseFromString(xml, 'application/xml'), out = [];
        Array.prototype.forEach.call(sh.getElementsByTagName('row'), function (rw) {
          var row = [];
          Array.prototype.forEach.call(rw.getElementsByTagName('c'), function (c) {
            var ref = c.getAttribute('r') || '', col = 0, m = /^([A-Z]+)/.exec(ref);
            if (m) { for (var i = 0; i < m[1].length; i++) col = col * 26 + (m[1].charCodeAt(i) - 64); col -= 1; } else col = row.length;
            var t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], val = '';
            if (t === 's') val = shared[Number(v && v.textContent)] || '';
            else if (t === 'inlineStr') { var is = c.getElementsByTagName('t'); val = is.length ? is[0].textContent : ''; }
            else val = v ? v.textContent : '';
            row[col] = val;
          });
          for (var j = 0; j < row.length; j++) if (row[j] == null) row[j] = '';
          out.push(row);
        });
        return out.filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
      });
    });
  });
}
function crmGuess(h) {
  var s = String(h || '').trim();
  for (var i = 0; i < CRM_GUESS.length; i++) if (CRM_GUESS[i][1].test(s)) return CRM_GUESS[i][0];
  return '';
}
function crmDateNorm(v) {
  var s = String(v || '').trim(); if (!s) return '';
  if (/^\d{5}(\.\d+)?$/.test(s)) { var d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000); return d.toISOString().slice(0, 10); }
  var m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})$/.exec(s);
  if (m) { var y = m[3].length === 2 ? (Number(m[3]) > 40 ? '19' : '20') + m[3] : m[3]; return y + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2); }
  m = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/.exec(s);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  return s;
}
function crmImpRowData(i) {
  var I = CRMTAB.imp, r = I.rows[i], o = {};
  I.map.forEach(function (f, c) { if (!f) return; var v = String(r[c] == null ? '' : r[c]).trim(); if (!v) return; if (/birthday|closing_date/.test(f)) v = crmDateNorm(v); o[f] = o[f] ? o[f] + ' ' + v : v; });
  return o;
}
function crmImportFile(file) {
  var I = CRMTAB.imp = { step: 'file', filename: file.name, busy: 'Reading ' + file.name + '…' }; crmPaint();
  var p = /\.xlsx$/i.test(file.name) ? file.arrayBuffer().then(crmParseXlsx) : (/\.xls$/i.test(file.name) ? Promise.reject(new Error('Old .xls Files Are Not Supported — Save As .xlsx Or .csv')) : file.text().then(crmParseCsv));
  p.then(function (rows) {
    if (rows.length < 2) throw new Error('No Data Rows Found');
    if (rows.length > 2001) throw new Error('Up To 2,000 Rows Per Import — Split The File');
    I.headers = rows[0].map(function (h, i) { return String(h || '').trim() || 'Column ' + (i + 1); });
    var width = Math.max.apply(null, rows.map(function (r) { return r.length; }));
    while (I.headers.length < width) I.headers.push('Column ' + (I.headers.length + 1));
    I.rows = rows.slice(1);
    var used = {};
    I.map = I.headers.map(function (h) { var g = crmGuess(h); if (g && used[g] && g !== 'notes') g = ''; if (g) used[g] = 1; return g; });
    if (I.map.indexOf('name') >= 0 && I.map.indexOf('first_name') >= 0 && I.map.indexOf('last_name') >= 0) I.map[I.map.indexOf('name')] = '';
    I.step = 'map'; I.busy = ''; crmPaint();
  }).catch(function (e) { I.busy = ''; I.err = e.message || 'Could Not Read File'; crmPaint(); });
}
function crmImportHTML() {
  var I = CRMTAB.imp || { step: 'file' };
  var head = '<div class="crmtab">' + '<button type="button" class="btn quiet crmtab-back" data-crmtab="back">← All Clients</button>' +
    '<div class="crmtab-ch"><h2>Import Past Clients</h2><span class="sub">' + esc(I.filename || 'CSV Or XLSX') + '</span></div>' +
    '<ol class="crmtab-steps">' + [['file', 'Choose File'], ['map', 'Match Columns'], ['preview', 'Preview & Duplicates'], ['done', 'Done']].map(function (s) { return '<li' + (I.step === s[0] ? ' class="on"' : '') + '>' + s[1] + '</li>'; }).join('') + '</ol>';
  if (I.step === 'file') return head + '<section class="crmtab-card crmtab-drop"><h2>Choose A Spreadsheet</h2><p>CSV or Excel (.xlsx), first sheet, one client per row, column names in the first row. The file is read in your browser; rows are sent in small batches only when you click Import.</p>' +
    '<input type="file" id="crmFile" accept=".csv,.tsv,.txt,.xlsx">' + (I.busy ? '<p class="sub">' + esc(I.busy) + '</p>' : '') + (I.err ? '<p class="crmtab-err">' + esc(I.err) + '</p>' : '') +
    '<p class="sub">Columns it understands: ' + CRM_IMPORT_FIELDS.slice(1).map(function (f) { return f[1]; }).join(', ') + '.</p></section></div>';
  if (I.step === 'map') {
    var opts = function (sel) { return CRM_IMPORT_FIELDS.map(function (f) { return '<option value="' + f[0] + '"' + (f[0] === sel ? ' selected' : '') + '>' + esc(f[1]) + '</option>'; }).join(''); };
    var rows = I.headers.map(function (h, c) {
      var samples = I.rows.slice(0, 3).map(function (r) { return r[c]; }).filter(function (x) { return String(x || '').trim(); }).join(' · ');
      return '<tr><td><b>' + esc(h) + '</b></td><td class="sub">' + esc(samples.slice(0, 90)) + '</td><td><select data-crmtab-map="' + c + '">' + opts(I.map[c]) + '</select></td></tr>';
    }).join('');
    var hasName = I.map.indexOf('name') >= 0 || (I.map.indexOf('first_name') >= 0 && I.map.indexOf('last_name') >= 0);
    return head + '<section class="crmtab-card"><h2>Match Columns <span class="crmtab-count">' + I.rows.length + ' Rows</span></h2><p class="sub">Best guesses are filled in. Rows with a Closing Date or loan data (Amount, Lender, Purpose) also get a closed loan record, so anniversary and birthday to-dos work.</p>' +
      '<table class="crmtab-map"><thead><tr><th>Your Column</th><th>Sample Values</th><th>Maps To</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="acts"><button type="button" class="btn solid" data-crmtab="imp-check"' + (hasName ? '' : ' disabled') + '>Preview &amp; Check Duplicates</button><span class="sub" id="crmImpSt">' + (hasName ? '' : 'Map A Client Name, Or First Name And Last Name') + (I.busy ? esc(I.busy) : '') + '</span></div>' +
      (I.err ? '<p class="crmtab-err">' + esc(I.err) + '</p>' : '') + '</section></div>';
  }
  if (I.step === 'preview') {
    var C = I.checked || [];
    var nNew = 0, nLink = 0, nSkip = 0, nLoan = 0, nFlag = 0;
    C.forEach(function (r) { var a = I.actions[r.idx]; if (a.action === 'skip') nSkip++; else { if (/^link:|^auto$/.test(a.action)) nLink++; else nNew++; if (a.create_loan && r.has_loan) nLoan++; } if (r.flags.length) nFlag++; });
    var body = C.map(function (r) {
      var a = I.actions[r.idx], p0 = r.people[0] || { matches: [] };
      var opts2 = (r.sameRow != null ? '<option value="auto"' + (a.action === 'auto' ? ' selected' : '') + '>Same Client As Row ' + (r.sameRow + 2) + '</option>' : '') + '<option value="new"' + (a.action === 'new' ? ' selected' : '') + '>Create New Client</option>' + p0.matches.map(function (m) {
        return '<option value="link:' + m.client_id + '"' + (a.action === 'link:' + m.client_id ? ' selected' : '') + '>Add To ' + esc(m.name) + ' (' + m.n_loans + ' Loan' + (m.n_loans === 1 ? '' : 's') + ')</option>';
      }).join('') + '<option value="skip"' + (a.action === 'skip' ? ' selected' : '') + '>Skip Row</option>';
      var data = r.data;
      var loanTxt = [data.closing_date ? 'Closed ' + crmFmtDate(data.closing_date) : '', data.loan_amount ? crmMoney(String(data.loan_amount).replace(/[$,]/g, '')) : '', data.lender || '', data.purpose || ''].filter(Boolean).join(' · ');
      return '<tr class="' + (a.action === 'skip' ? 'skip' : '') + (r.flags.length ? ' flag' : '') + '"><td class="num">' + (r.idx + 2) + '</td>' +
        '<td><b>' + esc(r.people.map(function (p) { return p.name; }).join(' & ') || '—') + '</b><span class="sub">' + esc([data.email, crmPhone(String(data.phone || '').replace(/\D/g, '')) || data.phone].filter(Boolean).join(' · ')) + '</span></td>' +
        '<td>' + esc(loanTxt || '—') + '</td><td>' + (r.flags.length ? r.flags.map(function (f) { return '<span class="crmtab-flag ' + f[0] + '">' + esc(f[1]) + '</span>'; }).join('') : '<span class="crmtab-ok">New Client</span>') + '</td>' +
        '<td><select data-crmtab-act="' + r.idx + '">' + opts2 + '</select>' + (r.has_loan ? '<label class="crmtab-cb"><input type="checkbox" data-crmtab-loan="' + r.idx + '"' + (a.create_loan ? ' checked' : '') + '> Add Closed Loan</label>' : '') + '</td></tr>';
    }).join('');
    return head + '<section class="crmtab-card"><h2>Preview</h2><div class="crmtab-sum"><span><b>' + C.length + '</b> Rows</span><span><b>' + nNew + '</b> New Clients</span><span><b>' + nLink + '</b> Added To Existing</span><span><b>' + nLoan + '</b> Closed Loans</span><span><b>' + nFlag + '</b> Flagged</span><span><b>' + nSkip + '</b> Skipped</span></div>' +
      '<p class="sub">Flagged rows match a client already in the CRM or another row in this file. Pick Add To an existing client, Create New Client or Skip. Nothing is saved until you click Import.</p>' +
      '<div class="crmtab-pv"><table class="crmtab-table crmtab-ptab"><thead><tr><th>Row</th><th>Client</th><th>Loan</th><th>Duplicate Check</th><th>Action</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="acts"><button type="button" class="btn solid" data-crmtab="imp-commit"' + (I.busy ? ' disabled' : '') + '>Import ' + (C.length - nSkip) + ' Row' + (C.length - nSkip === 1 ? '' : 's') + '</button><button type="button" class="btn quiet" data-crmtab="imp-remap">Back To Columns</button><span class="sub" id="crmImpSt">' + esc(I.busy || '') + '</span></div>' +
      (I.err ? '<p class="crmtab-err">' + esc(I.err) + '</p>' : '') + '</section></div>';
  }
  var R = I.result || {};
  return head + '<section class="crmtab-card"><h2>Import Done</h2><div class="crmtab-sum"><span><b>' + (R.clients || 0) + '</b> New Clients</span><span><b>' + (R.loans || 0) + '</b> Closed Loans Added</span><span><b>' + (R.linked || 0) + '</b> Rows Added To Existing Clients</span><span><b>' + (R.skipped || 0) + '</b> Skipped</span></div>' +
    (R.errors && R.errors.length ? '<p class="crmtab-err">' + esc(R.errors.join(' · ')) + '</p>' : '') +
    '<p class="sub">Imported closed loans are on Closed Loans with Funded (Imported) and get anniversary and birthday to-dos on the next post-close sync. Any new possible duplicates are in Possible Duplicates.</p>' +
    '<div class="acts"><button type="button" class="btn solid" data-crmtab="back">View Clients</button></div></section></div>';
}
function crmImportCheck() {
  var I = CRMTAB.imp; I.err = ''; I.busy = 'Checking 0 Of ' + I.rows.length + '…'; crmPaint();
  var all = I.rows.map(function (_, i) { return { idx: i, data: crmImpRowData(i) }; }).filter(function (r) { return r.data.name || r.data.first_name || r.data.last_name; });
  var out = [], pos = 0;
  var step = function () {
    var chunk = all.slice(pos, pos + 25); if (!chunk.length) return Promise.resolve();
    return api('/api/crm/import/check', { method: 'POST', body: JSON.stringify({ rows: chunk }) }).then(function (r) {
      (r.rows || []).forEach(function (x) { out.push(x); }); pos += 25;
      I.busy = 'Checking ' + Math.min(pos, all.length) + ' Of ' + all.length + '…'; var st = document.getElementById('crmImpSt'); if (st) st.textContent = I.busy;
      return step();
    });
  };
  step().then(function () {
    var dataBy = {}; all.forEach(function (r) { dataBy[r.idx] = r.data; });
    var seen = {}; I.actions = {};
    out.forEach(function (r) {
      r.data = dataBy[r.idx]; r.flags = [];
      var p0 = r.people[0];
      (r.warnings || []).forEach(function (w) { r.flags.push([/Already On File/.test(w) ? 'warn' : 'info', w]); });
      if (p0) {
        var auto = p0.matches.filter(function (m) { return m.auto; })[0];
        if (auto) r.flags.unshift(['match', 'Matches ' + auto.name + ' (' + ({ email: 'Same Email', phone: 'Same Phone' }[auto.auto_how] || 'Same Name + ' + crmTabTitle(String(auto.auto_how || '').replace('name+', ''))) + ')']);
        p0.matches.filter(function (m) { return !m.auto; }).forEach(function (m) { r.flags.push(['dupe', 'Possible Duplicate: ' + m.name + ' · ' + m.reasons.join(', ')]); });
        var ks = [r.data.email && 'e:' + String(r.data.email).toLowerCase(), r.data.phone && String(r.data.phone).replace(/\D/g, '').length >= 10 && 'p:' + String(r.data.phone).replace(/\D/g, '').slice(-10), p0.name && 'n:' + p0.name.toLowerCase()].filter(Boolean);
        var dupRow = null; ks.forEach(function (k) { if (seen[k] != null && dupRow == null) dupRow = seen[k]; });
        if (dupRow != null) { r.flags.push(['dupe', 'Also In Row ' + (dupRow + 2)]); r.sameRow = dupRow; }
        ks.forEach(function (k) { if (seen[k] == null) seen[k] = r.idx; });
      }
      var sug = p0 ? p0.suggestion : 'skip';
      if (r.sameRow != null && sug === 'new') sug = 'auto';
      I.actions[r.idx] = { action: sug, create_loan: !!r.suggest_loan, co_action: r.people[1] ? (r.sameRow != null && r.people[1].suggestion === 'new' ? 'auto' : r.people[1].suggestion) : null };
    });
    I.checked = out; I.step = 'preview'; I.busy = ''; crmPaint();
  }).catch(function (e) { I.busy = ''; I.err = e.message || 'Check Failed'; crmPaint(); });
}
function crmImportCommit() {
  var I = CRMTAB.imp; if (I.busy) return;
  var rows = (I.checked || []).filter(function (r) { return I.actions[r.idx].action !== 'skip'; });
  var R = { clients: 0, loans: 0, linked: 0, skipped: (I.checked || []).length - rows.length, errors: [] };
  I.busy = 'Starting…'; crmPaint();
  api('/api/crm/import/start', { method: 'POST', body: JSON.stringify({ filename: I.filename, row_count: rows.length }) }).then(function (s) {
    var pos = 0;
    var step = function () {
      var chunk = rows.slice(pos, pos + 20); if (!chunk.length) return Promise.resolve();
      var payload = chunk.map(function (r) { var a = I.actions[r.idx]; return { idx: r.idx, data: r.data, action: a.action, co_action: a.co_action, create_loan: !!a.create_loan }; });
      return api('/api/crm/import/commit', { method: 'POST', body: JSON.stringify({ import_id: s.import_id, filename: I.filename, rows: payload }) }).then(function (res) {
        R.clients += res.clients_created || 0; R.loans += res.loans_created || 0;
        (res.results || []).forEach(function (x) { if (x.error) R.errors.push('Row ' + (x.idx + 2) + ': ' + x.error); });
        payload.forEach(function (p) { if (/^link:/.test(p.action)) R.linked++; });
        pos += 20; I.busy = 'Imported ' + Math.min(pos, rows.length) + ' Of ' + rows.length + '…'; var st = document.getElementById('crmImpSt'); if (st) st.textContent = I.busy;
        return step();
      });
    };
    return step();
  }).then(function () { I.result = R; I.step = 'done'; I.busy = ''; CRMTAB.list = null; crmPaint(); })
    .catch(function (e) { I.busy = ''; I.err = (e.message || 'Import Failed') + ' — rows before this point were saved'; crmPaint(); });
}

/* ---------- Events ---------- */
function crmAfterPaint() {
  var q = document.getElementById('crmQ');
  if (q && !q._crm) { q._crm = 1; q.addEventListener('input', function () { CRMTAB.q = q.value; var w = document.getElementById('crmTableWrap'); if (w) w.innerHTML = crmTableHTML(); }); }
  var f = document.getElementById('crmFile');
  if (f && !f._crm) { f._crm = 1; f.addEventListener('change', function () { if (f.files && f.files[0]) crmImportFile(f.files[0]); }); }
}
document.addEventListener('change', function (e) {
  var t = e.target; if (!t || !CRMTAB.imp) return;
  if (t.hasAttribute('data-crmtab-map')) { CRMTAB.imp.map[Number(t.getAttribute('data-crmtab-map'))] = t.value; crmPaint(); }
  else if (t.hasAttribute('data-crmtab-act')) { CRMTAB.imp.actions[t.getAttribute('data-crmtab-act')].action = t.value; crmPaint(); }
  else if (t.hasAttribute('data-crmtab-loan')) { CRMTAB.imp.actions[t.getAttribute('data-crmtab-loan')].create_loan = t.checked; crmPaint(); }
});
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Enter') return; var tr = e.target && e.target.closest && e.target.closest('tr[data-crmtab="open-client"]'); if (tr) tr.click();
});
document.addEventListener('click', function (e) {
  var b = e.target && e.target.closest && e.target.closest('[data-crmtab]'); if (!b) return;
  var act = b.getAttribute('data-crmtab'), id = b.getAttribute('data-id');
  if (act === 'sort') { if (CRMTAB.sort === id) CRMTAB.dir = -CRMTAB.dir; else { CRMTAB.sort = id; CRMTAB.dir = (id === 'loans' || id === 'closed') ? -1 : 1; } var w = document.getElementById('crmTableWrap'); if (w) w.innerHTML = crmTableHTML(); return; }
  if (act === 'open-client') { e.preventDefault(); crmCloseMerge(); CRMTAB.view = 'client'; CRMTAB.clientId = Number(id); CRMTAB.detail = null; crmLoadClient(CRMTAB.clientId); window.scrollTo(0, 0); return; }
  if (act === 'back') { CRMTAB.view = 'list'; CRMTAB.detail = null; CRMTAB.imp = null; if (!CRMTAB.list) crmLoadList(); else crmPaint(); return; }
  if (act === 'reload') { CRMTAB.list = null; crmLoadList(); return; }
  if (act === 'import') { CRMTAB.view = 'import'; CRMTAB.imp = { step: 'file' }; crmPaint(); return; }
  if (act === 'scan') { if (!CRMTAB.scan) crmRescan(); return; }
  if (act === 'dupes-all') { CRMTAB.showAllDupes = !CRMTAB.showAllDupes; crmPaint(); return; }
  if (act === 'dupe-status') { CRMTAB.dupeStatus = id; crmLoadDupes(); return; }
  if (act === 'dupe') {
    b.disabled = true;
    api('/api/crm/dupes/' + id, { method: 'POST', body: JSON.stringify({ decision: b.getAttribute('data-v') }) }).then(function () {
      toast({ not_dupe: 'Marked Not A Duplicate · Won’t Ask Again', later: 'Moved To Decide Later', open: 'Moved Back To Open' }[b.getAttribute('data-v')]);
      CRMTAB.dupes = (CRMTAB.dupes || []).filter(function (d) { return String(d.id) !== String(id); });
      if (CRMTAB.list && CRMTAB.dupeStatus === 'open') CRMTAB.list.open_dupes = Math.max(0, (CRMTAB.list.open_dupes || 1) - 1);
      crmPaint();
    }).catch(function (err) { b.disabled = false; toast(err.message || 'Failed'); });
    return;
  }
  if (act === 'merge-open') { var d = (CRMTAB.dupes || []).filter(function (x) { return String(x.id) === String(id); })[0]; if (d) crmOpenMerge(d); return; }
  if (act === 'merge-close') { crmCloseMerge(); return; }
  if (act === 'merge-go') { b.disabled = true; crmDoMerge(); return; }
  if (act === 'save-client') { crmSaveClient(); return; }
  if (act === 'open-loan') { liveOpenDetail(Number(id)); return; }
  if (act === 'remind') { crmRemind(); return; }
  if (act === 'add-note') {
    var n = document.getElementById('crmNote'); if (!n || !n.value.trim()) return;
    b.disabled = true;
    api('/api/crm/clients/' + CRMTAB.clientId + '/notes', { method: 'POST', body: JSON.stringify({ body: n.value }) }).then(function () { toast('Note Saved'); crmLoadClient(CRMTAB.clientId); })
      .catch(function (err) { b.disabled = false; toast(err.message || 'Save Failed'); });
    return;
  }
  if (act === 'imp-check') { crmImportCheck(); return; }
  if (act === 'imp-remap') { CRMTAB.imp.step = 'map'; crmPaint(); return; }
  if (act === 'imp-commit') { crmImportCommit(); return; }
});
crmTabView = viewCrm;
crmTabEnsure = crmEnsure;
})();
